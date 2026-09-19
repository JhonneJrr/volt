import { validarCalendario, ErroCalendarioInvalido } from './dataDeExtrato';
import { normalizarDescricao } from './descricaoDeExtrato';
import type { LinhaDeExtrato } from './ofx';
import { valorDeExtrato, ErroValorInvalido } from './valorDeExtrato';

export type { LinhaDeExtrato };

/**
 * LEITOR DE EXTRATO CSV (`12.4`) — **função pura**, irmã de `lib/ofx.ts`.
 *
 * 🔴 **CSV não tem FITID.** A identidade é `(conta, data, valor, descrição)`
 * normalizada, gravada no MESMO campo `fitid` com prefixo **`csv:`** — a tela
 * diz ao usuário que a garantia é mais fraca, sem fingir que é igual (ver o
 * comentário da coluna `titulo_baixas.fitid` na migration `0067`).
 *
 * ⚠️ **Duas linhas idênticas no mesmo arquivo são caso real** (duas tarifas
 * iguais no mesmo dia). A n-ésima repetição ganha sufixo `#n`, então as duas
 * sobrevivem — e reimportar o arquivo produz as MESMAS identidades, porque a
 * ordem do arquivo é estável. É isso que mantém a dedup entre importações
 * (`uq_titulo_baixas_fitid`, no banco).
 *
 * 🔴 **A estabilidade da identidade vale para o CONJUNTO de `fitid`s do
 * arquivo, não para "qual `fitid` cai em qual linha física"** (rodada 1 da
 * revisão). Se o banco reexportar o MESMO período em outra ordem, duas
 * cópias idênticas podem trocar de sufixo entre si (a que era `#1` virar `#2`
 * e vice-versa) — mas como as duas cópias são indistinguíveis (mesma conta,
 * data, valor e descrição), o CONJUNTO `{base, base#2}` que chega no banco é
 * o MESMO, e `uq_titulo_baixas_fitid` vê as mesmas duas baixas de qualquer
 * jeito. A contagem em `ocorrencias` (ver `lerExtratoCsv`) é por CHAVE (a
 * `base`), independente da posição relativa entre grupos DIFERENTES de
 * duplicata no arquivo — só a ordem DENTRO do mesmo grupo de cópias
 * idênticas afeta qual cópia específica ganha `#1` ou `#2`, e como as cópias
 * são indistinguíveis entre si, isso nunca muda o resultado observável (nem
 * duplica, nem perde baixa). Teste com âncora em `extrato-csv.spec.ts`.
 *
 * O CSV brasileiro real varia em TRÊS eixos ao mesmo tempo: separador (`;`
 * ou `,`), decimal (vírgula ou ponto) e data (pt-BR ou ISO) — mais um quarto,
 * a FORMA da coluna de valor (uma "Valor" só, ou "Débito"/"Crédito"
 * separados). O que não for reconhecido é **recusado com mensagem de
 * domínio citando a linha**, nunca ignorado em silêncio.
 *
 * O parser de valor e o validador de calendário são os MESMOS do OFX
 * (`lib/valorDeExtrato.ts` e `lib/dataDeExtrato.ts`, ruling R1 da Task 18) —
 * não existem em duas versões. Só o PARSING do texto bruto (onde fica o
 * separador de milhar/decimal antes de virar número; `dd/mm/aaaa` contra
 * `aaaa-mm-dd`) é específico do CSV.
 *
 * 🔴 A normalização de texto (NFD, minúsculas, colapso de pontuação) que
 * casa cabeçalho E monta a fatia de descrição da identidade também saiu
 * daqui: mora em `lib/descricaoDeExtrato.ts` (ruling 2 da Task 19), porque o
 * DESEMPATE da conciliação (`lib/conciliar.ts`) precisa da MESMA regra para
 * "mesma descrição, escrita diferente" — duas cópias divergiriam sem aviso.
 *
 * 🔴 **A leitura de campo E de registro (linha lógica) acontece na MESMA
 * passada** (`tokenizarRegistros`) — nunca um `split` de linha seguido de um
 * `partir` de célula separados (rodada 1 da revisão: essa era a versão
 * anterior, e ela cortava ao meio uma célula entre aspas com quebra de linha
 * dentro). Ver o docblock de `tokenizarRegistros` para o porquê e para como
 * `numeroDaLinha` (a linha FÍSICA do arquivo, citada em todo erro) se
 * comporta quando um registro ocupa mais de uma linha física.
 */

const CABECALHOS_DATA = ['data', 'data lancamento', 'data do lancamento', 'data movimento', 'date'];
const CABECALHOS_DESCRICAO = [
  'descricao',
  'historico',
  'lancamento',
  'memo',
  'description',
  'detalhe',
  'detalhes',
];
const CABECALHOS_VALOR = ['valor', 'valor r', 'montante', 'amount', 'value'];
const CABECALHOS_DEBITO = ['debito', 'valor debito', 'saida', 'valor saida'];
const CABECALHOS_CREDITO = ['credito', 'valor credito', 'entrada', 'valor entrada'];

//  Uma linha de SALDO ("SALDO ANTERIOR", "SALDO DO DIA") não é um
// lançamento -- ver a regra completa no docblock de `linhaDeSaldo` abaixo.
const DESCRICAO_DE_SALDO = /^saldo\b/i;

//  Tamanho razoável para a FATIA de descrição que entra na identidade. O
// `fitid` é `text` no banco (0067:70) -- sem limite de tipo -- mas um
// identificador gigante ainda é ruim: o índice único `uq_titulo_baixas_fitid`
// é btree, e um índice btree recusa entrada maior que ~1/3 de uma página
// (tipicamente ~2704 bytes) com erro de banco, não de domínio; e um `fitid`
// de centenas de caracteres é ilegível em log/depuração. 80 caracteres é
// generoso para qualquer descrição de lançamento real e fica MUITO abaixo do
// limite do índice, mesmo somado ao resto da chave.
const TAMANHO_MAXIMO_DA_FATIA_DE_IDENTIDADE = 80;

/**
 * A mesma normalização de cabeçalho, com hífen no lugar do espaço e cortada
 * num tamanho razoável — a parte da identidade sintética que vem da
 * descrição.
 *
 * 🔴 **De propósito, "TED RECEBIDA JOSÉ" e "TED RECEBIDA JOSE" geram a MESMA
 * identidade** (ruling R2): o mesmo arquivo pode chegar em cp1252 (acento
 * decodificado certo) ou ter sido re-exportado sem acento por outro sistema,
 * e a identidade tem que ser ESTÁVEL para a mesma transação em qualquer dos
 * dois casos — senão a dedup entre importações (que compara o `fitid` ao
 * inteiro, no banco) trataria a mesma tarifa como duas.
 *
 * O corte em `TAMANHO_MAXIMO_DA_FATIA_DE_IDENTIDADE` é DETERMINÍSTICO
 * (sempre os primeiros N caracteres da fatia já normalizada, com qualquer
 * hífen de borda removido) — reimportar o mesmo arquivo corta a mesma
 * descrição do mesmo jeito, então a identidade continua estável.
 */
function normalizarParaIdentidade(texto: string): string {
  const fatia = normalizarDescricao(texto).replace(/ /g, '-');
  return fatia.slice(0, TAMANHO_MAXIMO_DA_FATIA_DE_IDENTIDADE).replace(/^-+|-+$/g, '');
}

/**
 * O separador: o que aparecer mais na PRIMEIRA LINHA FÍSICA, ignorando o que
 * estiver DENTRO de aspas — sem isso, um cabeçalho com um campo entre aspas
 * cheio de vírgulas (`Data;"Descricao, com, virgulas";Valor`) contaria essas
 * vírgulas como se fossem separador e escolheria `,` errado, mesmo o
 * separador real sendo `;`. Empate vai para `;`.
 */
function detectarSeparador(texto: string): ';' | ',' {
  let pontoEVirgula = 0;
  let virgula = 0;
  let dentroDeAspas = false;
  for (let i = 0; i < texto.length; i += 1) {
    const c = texto[i];
    if (c === '"') {
      if (dentroDeAspas && texto[i + 1] === '"') {
        i += 1;
      } else {
        dentroDeAspas = !dentroDeAspas;
      }
      continue;
    }
    if (!dentroDeAspas && (c === '\n' || c === '\r')) break; // fim da 1a linha fisica
    if (dentroDeAspas) continue;
    if (c === ';') pontoEVirgula += 1;
    if (c === ',') virgula += 1;
  }
  return virgula > pontoEVirgula ? ',' : ';';
}

/** Um registro (linha logica) do CSV, com a linha FISICA onde ele comeca. */
interface RegistroCsv {
  celulas: string[];
  /** 1-based, a linha do ARQUIVO (não a linha do registro) onde ele começa. */
  numeroDaLinha: number;
}

/**
 * Tokeniza o texto INTEIRO numa passada só, respeitando aspas duplas
 * (RFC 4180): separa CAMPOS (pelo separador) e REGISTROS (pela quebra de
 * linha) ao mesmo tempo, porque os dois só podem ser decididos sabendo se o
 * caractere está ou não dentro de aspas.
 *
 * 🔴 **Uma célula entre aspas pode conter quebra de linha** (`"TED
 * RECEBIDA\nCLIENTE ALFA"` é UMA célula, UM registro) — dividir o texto em
 * linhas ANTES de olhar as aspas (como a versão anterior desta função fazia)
 * cortava essa célula em dois registros e o segundo pedaço virava uma "linha"
 * sem as outras colunas, com erro enganoso (`Valor invalido: ""`). Por isso
 * separador de CAMPO e de REGISTRO são decididos na MESMA passada por cima do
 * texto inteiro, nunca em duas passadas (primeiro `split` de linha, depois
 * `partir` de célula).
 *
 * `\r\n` e `\n` são aceitos como quebra de registro (fora de aspas) e como
 * conteúdo de célula (dentro de aspas) — `\r\n` conta como UMA quebra, não
 * duas. `""` dentro de campo entre aspas é uma aspa literal.
 *
 * `numeroDaLinha` de cada registro é a linha FÍSICA do ARQUIVO onde o
 * registro COMEÇA — não o índice do registro. Um registro cuja célula tem
 * quebra de linha embutida ocupa MAIS de uma linha física; o próximo
 * registro começa depois dela, então sua `numeroDaLinha` pula o tanto de
 * linhas físicas que o registro anterior consumiu. É isso que faz a
 * mensagem de erro citar a linha que o usuário vê de verdade se abrir o
 * arquivo num editor de texto, não uma contagem de registros que dessincroniza
 * assim que uma célula tem quebra de linha dentro.
 *
 * Aspas abertas que nunca fecham (arquivo termina com `dentroDeAspas`
 * ainda `true`) são um erro de domínio citando a linha física onde ESSE
 * registro (o que ficou pendurado) começou.
 */
function tokenizarRegistros(texto: string, separador: string): RegistroCsv[] {
  const registros: RegistroCsv[] = [];
  let celulasAtual: string[] = [];
  let atual = '';
  let dentroDeAspas = false;
  let linhaAtual = 1;
  let linhaDoRegistro = 1;

  const fecharCelula = (): void => {
    celulasAtual.push(atual.trim());
    atual = '';
  };
  const fecharRegistro = (): void => {
    fecharCelula();
    registros.push({ celulas: celulasAtual, numeroDaLinha: linhaDoRegistro });
    celulasAtual = [];
  };

  for (let i = 0; i < texto.length; i += 1) {
    const c = texto[i];

    if (c === '"') {
      //  `""` dentro de campo entre aspas é uma aspa literal (RFC 4180).
      if (dentroDeAspas && texto[i + 1] === '"') {
        atual += '"';
        i += 1;
      } else {
        dentroDeAspas = !dentroDeAspas;
      }
      continue;
    }

    if (c === separador && !dentroDeAspas) {
      fecharCelula();
      continue;
    }

    if ((c === '\n' || c === '\r') && !dentroDeAspas) {
      //  FIM DE REGISTRO -- so fora de aspas. `\r\n` conta como UMA quebra.
      if (c === '\r' && texto[i + 1] === '\n') i += 1;
      fecharRegistro();
      linhaAtual += 1;
      linhaDoRegistro = linhaAtual;
      continue;
    }

    //  A partir daqui, `dentroDeAspas` e sempre `true` (o `\n`/`\r` fora de
    // aspas ja foi tratado acima) -- uma quebra de linha DENTRO de aspas faz
    // parte da CELULA, mas ainda conta como linha fisica do arquivo.
    if (c === '\n') {
      atual += c;
      linhaAtual += 1;
      continue;
    }
    if (c === '\r') {
      if (texto[i + 1] === '\n') {
        atual += '\r\n';
        i += 1;
      } else {
        atual += c;
      }
      linhaAtual += 1;
      continue;
    }

    atual += c;
  }

  if (dentroDeAspas) {
    throw new Error(`Aspas não fechadas na linha ${linhaDoRegistro}.`);
  }
  //  Ultimo registro, se o arquivo nao terminou em quebra de linha (senao
  // `fecharRegistro` ja cuidou dele no loop e aqui sobra tudo vazio).
  if (atual !== '' || celulasAtual.length > 0) {
    fecharRegistro();
  }

  return registros;
}

/** `03/09/2026`, `03/09/26` e `2026-09-03` → `2026-09-03`. */
function dataDoCsv(bruto: string, numeroDaLinha: number): string {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(bruto);
  const ptBr = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(bruto);
  let ano = '';
  let mes = '';
  let dia = '';
  if (iso !== null) {
    [, ano, mes, dia] = iso;
  } else if (ptBr !== null) {
    dia = ptBr[1].padStart(2, '0');
    mes = ptBr[2].padStart(2, '0');
    ano = ptBr[3].length === 2 ? `20${ptBr[3]}` : ptBr[3];
  } else {
    throw new Error(`Data não reconhecida na linha ${numeroDaLinha}: "${bruto}".`);
  }
  try {
    //  A REGRA DE CALENDARIO (mes 1-12; dia existente no mes) e
    // compartilhada com o OFX -- ver docblock do arquivo e
    // lib/dataDeExtrato.ts.
    validarCalendario(Number(ano), Number(mes), Number(dia));
  } catch (erro) {
    if (erro instanceof ErroCalendarioInvalido) {
      throw new Error(`Data inválida na linha ${numeroDaLinha}: "${bruto}".`);
    }
    throw erro;
  }
  return `${ano}-${mes}-${dia}`;
}

/**
 * `1.500,00`, `1500.00`, `R$ 45,00`, `(45,00)` e `45,00-` → número, com o
 * sinal certo. O núcleo (qual separador é decimal, lista branca,
 * arredondamento em centavos) é o MESMO módulo do OFX
 * (`lib/valorDeExtrato.ts`) — aqui só ficam as marcas que só aparecem em CSV
 * de banco brasileiro: símbolo de moeda e as duas formas de negativo que o
 * OFX nunca usa (parênteses contábeis e sinal de cauda).
 */
function valorDoCsv(bruto: string, numeroDaLinha: number): number {
  let texto = bruto.trim().replace(/R\$/gi, '').replace(/\s/g, '');
  let negativo = false;
  if (/^\(.+\)$/.test(texto)) {
    negativo = true;
    texto = texto.slice(1, -1);
  }
  if (texto.endsWith('-')) {
    negativo = true;
    texto = texto.slice(0, -1);
  }
  try {
    const numero = valorDeExtrato(texto);
    return negativo ? -Math.abs(numero) : numero;
  } catch (erro) {
    if (erro instanceof ErroValorInvalido) {
      throw new Error(`Valor inválido na linha ${numeroDaLinha}: "${bruto}".`);
    }
    throw erro;
  }
}

function acharColuna(cabecalho: string[], candidatos: string[]): number {
  return cabecalho.findIndex((c) => candidatos.includes(normalizarDescricao(c)));
}

export function lerExtratoCsv(texto: string, contaId: string): LinhaDeExtrato[] {
  //  BOM UTF-8 no inicio do arquivo -- comum em CSV exportado de planilha ou
  // de sistema de banco em Windows. Sem tirar, ele gruda no primeiro
  // caractere do cabecalho (`﻿Data`) e a coluna de data nunca casa.
  const semBom = texto.charCodeAt(0) === 0xfeff ? texto.slice(1) : texto;
  const separador = detectarSeparador(semBom);
  //  Uma "linha em branco" fisica (nada entre duas quebras) tokeniza como um
  // registro de UMA celula vazia -- e descartada aqui, do mesmo jeito que o
  // `.filter((l) => l.trim() !== '')` fazia antes de existir o tokenizador
  // unico. Um registro com varias celulas, todas vazias (ex. `;;`), NAO e
  // uma linha em branco de verdade e passa adiante.
  const registros = tokenizarRegistros(semBom, separador).filter(
    (r) => !(r.celulas.length === 1 && r.celulas[0] === ''),
  );
  if (registros.length < 2) {
    throw new Error('Este arquivo não parece um extrato: precisa de cabeçalho e ao menos um lançamento.');
  }

  const cabecalho = registros[0].celulas;
  const iData = acharColuna(cabecalho, CABECALHOS_DATA);
  const iDescricao = acharColuna(cabecalho, CABECALHOS_DESCRICAO);
  const iValor = acharColuna(cabecalho, CABECALHOS_VALOR);
  const iDebito = acharColuna(cabecalho, CABECALHOS_DEBITO);
  const iCredito = acharColuna(cabecalho, CABECALHOS_CREDITO);

  if (iData < 0) throw new Error('O extrato precisa de uma coluna de data (Data, Data Lançamento ou Date).');
  if (iDescricao < 0) {
    throw new Error('O extrato precisa de uma coluna de descrição (Descrição, Histórico, Lançamento ou Memo).');
  }
  //  DUAS COLUNAS ("Debito"/"Credito") no lugar de "Valor" e formato comum
  // de extrato de banco BR (ruling R3). So caimos nesse modo quando NAO ha
  // coluna "Valor" -- se ela existe, e a fonte da verdade.
  const usaDebitoCredito = iValor < 0 && (iDebito >= 0 || iCredito >= 0);
  if (iValor < 0 && !usaDebitoCredito) {
    throw new Error(
      'O extrato precisa de uma coluna de valor (Valor, Montante ou Amount) ou de Débito/Crédito.',
    );
  }

  const ocorrencias = new Map<string, number>();
  const linhas: LinhaDeExtrato[] = [];

  for (let i = 1; i < registros.length; i += 1) {
    //  `numeroDaLinha` e a linha FISICA do arquivo onde o REGISTRO comeca
    // (ver docblock de `tokenizarRegistros`) -- nao o indice `i` do laco. Um
    // registro anterior com quebra de linha dentro de aspas pode ter
    // consumido mais de uma linha fisica; esta linha reflete isso.
    const { celulas, numeroDaLinha } = registros[i];
    const descricaoBruta = celulas[iDescricao] ?? '';

    let valor: number;
    if (usaDebitoCredito) {
      const debitoBruto = (iDebito >= 0 ? celulas[iDebito] : undefined)?.trim() ?? '';
      const creditoBruto = (iCredito >= 0 ? celulas[iCredito] : undefined)?.trim() ?? '';
      if (debitoBruto !== '' && creditoBruto !== '') {
        throw new Error(
          `Valor inválido na linha ${numeroDaLinha}: débito e crédito preenchidos ao mesmo tempo.`,
        );
      }
      if (debitoBruto === '' && creditoBruto === '') {
        //  Linhas de SALDO ("SALDO ANTERIOR", "SALDO DO DIA") tipicamente nao
        // preenchem debito/credito -- sao resumo, nao lancamento. Ver regra
        // completa no docblock de `linhaDeSaldo`.
        if (linhaDeSaldo(descricaoBruta)) continue;
        throw new Error(`Valor inválido na linha ${numeroDaLinha}: nem débito nem crédito preenchidos.`);
      }
      valor =
        debitoBruto !== ''
          ? -Math.abs(valorDoCsv(debitoBruto, numeroDaLinha))
          : Math.abs(valorDoCsv(creditoBruto, numeroDaLinha));
    } else {
      const valorBruto = (celulas[iValor] ?? '').trim();
      if (valorBruto === '' && linhaDeSaldo(descricaoBruta)) continue;
      valor = valorDoCsv(celulas[iValor] ?? '', numeroDaLinha);
    }

    const data = dataDoCsv(celulas[iData] ?? '', numeroDaLinha);
    const descricao = descricaoBruta;

    //  A IDENTIDADE SINTETICA. Centavos inteiros (nunca float na chave) e
    // descrição normalizada: `TARIFA  MENSAL` e `Tarifa Mensal` são a MESMA
    // linha para o banco, e tratá-las como duas duplicaria a baixa.
    const base = `csv:${contaId}:${data}:${Math.round(valor * 100)}:${normalizarParaIdentidade(descricao)}`;
    const vezes = (ocorrencias.get(base) ?? 0) + 1;
    ocorrencias.set(base, vezes);

    linhas.push({
      //  Repetição LEGÍTIMA dentro do arquivo (duas tarifas iguais no mesmo
      // dia) ganha sufixo — sem ele o índice único do banco recusaria a
      // segunda, e uma linha real sumiria.
      fitid: vezes === 1 ? base : `${base}#${vezes}`,
      data,
      valor,
      descricao,
    });
  }

  return linhas;
}

/**
 * Uma linha de SALDO ("SALDO ANTERIOR", "SALDO DO DIA") em extrato BR real
 * não é um lançamento — é um resumo que o banco intercala entre transações.
 * O brief desta tarefa não previa esse formato (ruling R3 pede que, nesse
 * caso, a regra fique a mais estreita possível — "não invente mais do que
 * isso"): esta função só reconhece a linha como saldo quando as DUAS
 * condições valem ao mesmo tempo —
 *
 * 1. a descrição casa com `/^saldo\b/i` (`SALDO ANTERIOR`, `SALDO DO DIA`,
 *    `Saldo em 05/09` — mas NÃO `SALDO DEVEDOR - JUROS`, que tem "saldo" fora
 *    do início, então não casa aqui, mas casaria se alguém ampliasse o regex
 *    sem cuidado — por isso o `\b` e a âncora `^`);
 * 2. **e** a célula de valor não parece uma transação: nas colunas
 *    Débito/Crédito, as DUAS vêm vazias (uma linha de saldo real não é nem
 *    débito nem crédito); numa coluna "Valor" única, ela também vem vazia.
 *
 * Isso é DELIBERADAMENTE estreito: um "SALDO" com valor preenchido não é
 * reconhecido por esta função e cai no erro de domínio normal — o chamador
 * decide antes de chegar aqui (ver os dois pontos de chamada em
 * `lerExtratoCsv`), então esta função só precisa responder "a descrição bate
 * com o padrão de saldo?".
 */
function linhaDeSaldo(descricao: string): boolean {
  return DESCRICAO_DE_SALDO.test(descricao.trim());
}
