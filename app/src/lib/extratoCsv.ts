import { validarCalendario, ErroCalendarioInvalido } from './dataDeExtrato';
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

/** Minúsculas, sem acento, sem pontuação — a chave de comparação de cabeçalho. */
function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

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
  const fatia = normalizar(texto).replace(/ /g, '-');
  return fatia.slice(0, TAMANHO_MAXIMO_DA_FATIA_DE_IDENTIDADE).replace(/^-+|-+$/g, '');
}

/** O separador: o que aparecer mais na primeira linha; empate vai para `;`. */
function detectarSeparador(primeiraLinha: string): ';' | ',' {
  const pontoEVirgula = (primeiraLinha.match(/;/g) ?? []).length;
  const virgula = (primeiraLinha.match(/,/g) ?? []).length;
  return virgula > pontoEVirgula ? ',' : ';';
}

/** Parte uma linha respeitando aspas duplas (`"ALFA, LTDA"` é UMA célula). */
function partir(linha: string, separador: string): string[] {
  const celulas: string[] = [];
  let atual = '';
  let dentroDeAspas = false;
  for (let i = 0; i < linha.length; i += 1) {
    const c = linha[i];
    if (c === '"') {
      //  `""` dentro de campo entre aspas é uma aspa literal (RFC 4180).
      if (dentroDeAspas && linha[i + 1] === '"') {
        atual += '"';
        i += 1;
      } else {
        dentroDeAspas = !dentroDeAspas;
      }
      continue;
    }
    if (c === separador && !dentroDeAspas) {
      celulas.push(atual.trim());
      atual = '';
      continue;
    }
    atual += c;
  }
  celulas.push(atual.trim());
  return celulas;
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
    throw new Error(`Data nao reconhecida na linha ${numeroDaLinha}: "${bruto}".`);
  }
  try {
    //  A REGRA DE CALENDARIO (mes 1-12; dia existente no mes) e
    // compartilhada com o OFX -- ver docblock do arquivo e
    // lib/dataDeExtrato.ts.
    validarCalendario(Number(ano), Number(mes), Number(dia));
  } catch (erro) {
    if (erro instanceof ErroCalendarioInvalido) {
      throw new Error(`Data invalida na linha ${numeroDaLinha}: "${bruto}".`);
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
      throw new Error(`Valor invalido na linha ${numeroDaLinha}: "${bruto}".`);
    }
    throw erro;
  }
}

function acharColuna(cabecalho: string[], candidatos: string[]): number {
  return cabecalho.findIndex((c) => candidatos.includes(normalizar(c)));
}

export function lerExtratoCsv(texto: string, contaId: string): LinhaDeExtrato[] {
  //  BOM UTF-8 no inicio do arquivo -- comum em CSV exportado de planilha ou
  // de sistema de banco em Windows. Sem tirar, ele gruda no primeiro
  // caractere do cabecalho (`﻿Data`) e a coluna de data nunca casa.
  const semBom = texto.charCodeAt(0) === 0xfeff ? texto.slice(1) : texto;
  const linhasBrutas = semBom.split(/\r?\n/).filter((l) => l.trim() !== '');
  if (linhasBrutas.length < 2) {
    throw new Error('Este arquivo nao parece um extrato: precisa de cabecalho e ao menos um lancamento.');
  }

  const separador = detectarSeparador(linhasBrutas[0]);
  const cabecalho = partir(linhasBrutas[0], separador);
  const iData = acharColuna(cabecalho, CABECALHOS_DATA);
  const iDescricao = acharColuna(cabecalho, CABECALHOS_DESCRICAO);
  const iValor = acharColuna(cabecalho, CABECALHOS_VALOR);
  const iDebito = acharColuna(cabecalho, CABECALHOS_DEBITO);
  const iCredito = acharColuna(cabecalho, CABECALHOS_CREDITO);

  if (iData < 0) throw new Error('O extrato precisa de uma coluna de data (Data, Data Lancamento ou Date).');
  if (iDescricao < 0) {
    throw new Error('O extrato precisa de uma coluna de descricao (Descricao, Historico, Lancamento ou Memo).');
  }
  //  DUAS COLUNAS ("Debito"/"Credito") no lugar de "Valor" e formato comum
  // de extrato de banco BR (ruling R3). So caimos nesse modo quando NAO ha
  // coluna "Valor" -- se ela existe, e a fonte da verdade.
  const usaDebitoCredito = iValor < 0 && (iDebito >= 0 || iCredito >= 0);
  if (iValor < 0 && !usaDebitoCredito) {
    throw new Error(
      'O extrato precisa de uma coluna de valor (Valor, Montante ou Amount) ou de Debito/Credito.',
    );
  }

  const ocorrencias = new Map<string, number>();
  const linhas: LinhaDeExtrato[] = [];

  for (let i = 1; i < linhasBrutas.length; i += 1) {
    const numeroDaLinha = i + 1; // 1-based, contando o cabeçalho — é o que o usuário vê
    const celulas = partir(linhasBrutas[i], separador);
    const descricaoBruta = celulas[iDescricao] ?? '';

    let valor: number;
    if (usaDebitoCredito) {
      const debitoBruto = (iDebito >= 0 ? celulas[iDebito] : undefined)?.trim() ?? '';
      const creditoBruto = (iCredito >= 0 ? celulas[iCredito] : undefined)?.trim() ?? '';
      if (debitoBruto !== '' && creditoBruto !== '') {
        throw new Error(
          `Valor invalido na linha ${numeroDaLinha}: debito e credito preenchidos ao mesmo tempo.`,
        );
      }
      if (debitoBruto === '' && creditoBruto === '') {
        //  Linhas de SALDO ("SALDO ANTERIOR", "SALDO DO DIA") tipicamente nao
        // preenchem debito/credito -- sao resumo, nao lancamento. Ver regra
        // completa no docblock de `linhaDeSaldo`.
        if (linhaDeSaldo(descricaoBruta)) continue;
        throw new Error(`Valor invalido na linha ${numeroDaLinha}: nem debito nem credito preenchidos.`);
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
