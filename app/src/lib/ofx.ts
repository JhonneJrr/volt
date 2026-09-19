/**
 * LEITOR DE EXTRATO OFX (`12.4` conciliação bancária) — **função pura**:
 * sem `supabase`, sem React, sem relógio próprio. O arquivo é lido **no
 * navegador**, e só as linhas que viram baixa sobem: extrato bancário é o dado
 * mais sensível do produto.
 *
 * 🔴 **1.x é SGML e 2.x é XML, e este arquivo lê os dois.** No 1.x as tags não
 * fecham (`<FITID>123` termina na quebra de linha ou na tag seguinte); no 2.x
 * fecham e há entidades. **Um recorte serve aos dois**: o valor vai do `>` até
 * o primeiro `<` OU o fim da linha, o que vier antes — por isso não existem
 * dois leitores.
 *
 * 🔴 **`FITID` é a chave de dedup.** Entre arquivos quem impõe é
 * `uq_titulo_baixas_fitid` (índice único no banco, `0067`); **dentro do
 * arquivo é esta função**, que mantém a PRIMEIRA ocorrência. Banco que reemite
 * bloco existe. Transação sem `FITID` é recusada — sem ele não há dedup, e
 * aceitar a linha significa aceitar duplicá-la na próxima importação. O
 * descarte da ocorrência repetida é **SILENCIOSO de propósito** (sem warning,
 * sem campo "ignorados" no retorno): reemissão de bloco é operação NORMAL do
 * extrato, não um erro do arquivo — sinalizar como se fosse defeito treinaria
 * quem importa a desconfiar de todo extrato reemitido, que é o caso comum.
 *
 * ⚠️ **Charset é de quem lê o arquivo, não desta função.** O cabeçalho do 1.x
 * pode trazer `CHARSET:1252`; quem converte `File` (bytes) → `string` é a
 * TELA (Onda D), com `new TextDecoder(detectarCharsetOfx(bytes)).decode(bytes)`
 * — `detectarCharsetOfx`, exportada abaixo, lê o cabeçalho (ASCII puro nos
 * dois formatos) e devolve o rótulo certo para o `TextDecoder`. `lerOfx` só
 * recebe texto **já decodificado** (JS `string`, sempre UTF-16 internamente).
 * É o que mantém esta função pura e testável em Node puro sem simular bytes:
 * um `ç` que chega aqui errado ("Ã§" ou "�") é bug de quem leu o `File`, não
 * desta função — ela não tenta adivinhar/corrigir charset.
 *
 * 🔴 **Um arquivo, uma conta.** O tipo `LinhaDeExtrato` não carrega
 * identificador de conta — misturar `STMTRS`/`CCSTMTRS` de contas diferentes
 * no mesmo resultado atribuiria lançamento à conta errada em silêncio. Mais
 * de um bloco de conta no arquivo é recusado (ver `contarContas`).
 *
 * O parser de valor e o validador de calendário são compartilhados com o
 * CSV (lib/valorDeExtrato.ts e lib/dataDeExtrato.ts, T18) -- não existem em
 * duas versões. Esta função só faz o PARSING do texto bruto específico do
 * OFX (TRNAMT sem símbolo de moeda; DTPOSTED em AAAAMMDD sem separador) e
 * traduz o erro genérico do módulo compartilhado para a mensagem de domínio
 * no vocabulário do OFX.
 */

import { validarCalendario, ErroCalendarioInvalido } from './dataDeExtrato';
import { valorDeExtrato, ErroValorInvalido } from './valorDeExtrato';

/** Uma linha de extrato, de qualquer origem (OFX ou CSV). */
export interface LinhaDeExtrato {
  /** OFX: o `FITID` do arquivo. CSV: identidade sintética com prefixo `csv:`. */
  fitid: string;
  /** ISO `YYYY-MM-DD`, o DIA LOCAL do banco (nunca convertido para UTC). */
  data: string;
  /** Em reais. **Positivo = entrada, negativo = saída** — o sinal do banco. */
  valor: number;
  descricao: string;
}

const BLOCO_TRANSACAO = /<STMTTRN>([\s\S]*?)<\/STMTTRN>/gi;

/** Abertura de bloco de conta — bancária (`STMTRS`) ou de cartão (`CCSTMTRS`). */
const ABERTURA_DE_CONTA = /<(?:STMTRS|CCSTMTRS)>/gi;

/**
 * Lê os BYTES crus do arquivo (antes de qualquer decodificação) e devolve o
 * rótulo de charset certo para `new TextDecoder(rotulo)`. É o que permite a
 * TELA (Onda D) converter `File` → `string` SEM adivinhar: `lerOfx` continua
 * pura e só recebe texto já decodificado (ver docblock do arquivo).
 *
 * Funciona porque o CABEÇALHO em si — as linhas `CHAVE:VALOR` do 1.x, e a
 * declaração `<?xml ... ?>` do 2.x — é sempre ASCII puro nos dois formatos,
 * mesmo quando o CORPO (um `MEMO` acentuado) não é. Por isso dá pra "espiar"
 * o cabeçalho um byte de cada vez (`String.fromCharCode`) sem precisar saber
 * o charset final primeiro.
 *
 * - 2.x: `<?xml ... encoding="X"?>` manda — o valor declarado decide.
 * - 1.x: `CHARSET:1252` → `windows-1252`; `CHARSET:UTF-8` → `utf-8`.
 * - 1.x com `CHARSET:NONE` (ou a chave ausente) e `ENCODING:USASCII`:
 *   **default `windows-1252`**, não `utf-8`. Motivo: bancos brasileiros que
 *   anunciam `ENCODING:USASCII`/`CHARSET:NONE` rotineiramente mandam byte
 *   acentuado fora da faixa ASCII mesmo assim — o cabeçalho MENTE, na
 *   prática. UTF-8 é superconjunto estrito de ASCII nos primeiros 128
 *   códigos: um arquivo genuinamente sem acento decodifica IGUAL nos dois
 *   charsets, então o default só muda o resultado exatamente no caso que
 *   importa (acento em cp1252/latin1) — e windows-1252 é quem acerta esse
 *   caso. Assumir `utf-8` por omissão teria o risco oposto e mais caro:
 *   corromper (caractere de substituição, `�`) o `MEMO` de todo extrato de
 *   banco BR real que mente no cabeçalho, que é o caso comum, não a exceção.
 */
export function detectarCharsetOfx(bytes: Uint8Array): string {
  let cabecalho = '';
  const limite = Math.min(bytes.length, 1024);
  for (let i = 0; i < limite; i++) cabecalho += String.fromCharCode(bytes[i]);

  const declaracaoXml = /<\?xml[^>]*\sencoding=["']([^"']+)["']/i.exec(cabecalho);
  if (declaracaoXml !== null) {
    const rotulo = declaracaoXml[1].toLowerCase();
    if (rotulo === 'utf-8' || rotulo === 'utf8') return 'utf-8';
    if (rotulo.includes('1252')) return 'windows-1252';
    if (rotulo.includes('8859-1') || rotulo === 'latin1') return 'iso-8859-1';
    return rotulo;
  }

  const charsetSgml = /^CHARSET:(.+)$/im.exec(cabecalho);
  const declarado = charsetSgml === null ? null : charsetSgml[1].trim().toUpperCase();
  if (declarado === 'UTF-8' || declarado === 'UTF8') return 'utf-8';
  if (declarado === '1252') return 'windows-1252';

  //  `CHARSET:NONE`/ausente, tipicamente com `ENCODING:USASCII` -- ver
  // docblock desta função para o motivo do default.
  return 'windows-1252';
}

/** Decodifica as cinco entidades do XML. `&amp;` por ÚLTIMO, senão `&amp;lt;` viraria `<`. */
function decodificar(texto: string): string {
  return texto
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_todo, decimal: string) => String.fromCodePoint(Number(decimal)))
    .replace(/&amp;/gi, '&');
}

/**
 * O valor de uma tag, no recorte que serve a SGML e a XML ao mesmo tempo: vai
 * do `>` até o primeiro `<` seguinte (tag de fechamento do 2.x OU a tag
 * seguinte do 1.x sem fechar, mesmo na mesma linha) OU até a quebra de linha,
 * o que vier antes.
 */
function campo(bloco: string, nome: string): string | null {
  const achado = new RegExp(`<${nome}>([^<\\r\\n]*)`, 'i').exec(bloco);
  if (achado === null) return null;
  const valor = decodificar(achado[1]).trim();
  return valor === '' ? null : valor;
}

/**
 * `20260903120000[-3:BRT]` → `2026-09-03`. Só os oito primeiros dígitos
 * (AAAAMMDD) importam — hora e fuso são DESCARTADOS de propósito. A data do
 * lançamento é o DIA LOCAL do banco: converter para UTC deslocaria o dia (uma
 * transação às 23h em `-3` viraria o dia seguinte em UTC), e o banco já
 * informa o dia que ELE considera correto.
 *
 * O mês e o dia são validados contra o CALENDÁRIO (mês 1–12; dia existente
 * no mês, incluindo o 29/02 de ano bissexto) — `20260231` (fevereiro não tem
 * 31 dias) é recusado, não vira uma string ISO com data impossível. A conta
 * de dias-no-mês usa `Date.UTC` só como CALCULADORA de calendário (saber
 * quantos dias fevereiro de um ano tem); isso não é a mesma coisa que
 * converter o instante da transação para UTC — nenhuma hora ou fuso entra
 * nessa conta.
 */
function dataDoOfx(bruto: string, indice: number): string {
  const digitos = bruto.replace(/\D/g, '').slice(0, 8);
  if (digitos.length !== 8) {
    throw new Error(`A transação ${indice + 1} do extrato tem DTPOSTED inválido: "${bruto}".`);
  }
  const ano = Number(digitos.slice(0, 4));
  const mes = Number(digitos.slice(4, 6));
  const dia = Number(digitos.slice(6, 8));
  try {
    //  A REGRA DE CALENDARIO (mes 1-12; dia existente no mes) e compartilhada
    // com o CSV -- ver docblock do arquivo e lib/dataDeExtrato.ts.
    validarCalendario(ano, mes, dia);
  } catch (erro) {
    if (erro instanceof ErroCalendarioInvalido && erro.motivo === 'mes-invalido') {
      throw new Error(`A transação ${indice + 1} do extrato tem DTPOSTED com mês inválido: "${bruto}".`);
    }
    if (erro instanceof ErroCalendarioInvalido && erro.motivo === 'dia-invalido') {
      throw new Error(
        `A transação ${indice + 1} do extrato tem DTPOSTED com dia inválido para o mês: "${bruto}".`,
      );
    }
    throw erro;
  }
  return `${digitos.slice(0, 4)}-${digitos.slice(4, 6)}-${digitos.slice(6, 8)}`;
}

/**
 * `-249.90`, `1500.00`, `1500,00` (vírgula decimal, banco que foge do
 * padrão), `1.500,00` (BR: ponto de milhar + vírgula decimal) e `1,500.00`
 * (US: vírgula de milhar + ponto decimal) dão o mesmo número — nunca `1.5`.
 *
 * Regra: havendo só UM tipo de separador, mantém o comportamento histórico
 * do OFX — ponto é sempre decimal (padrão do formato); vírgula sozinha
 * também é decimal (extensão já suportada antes desta função ganhar o caso
 * dos dois juntos). Havendo os DOIS tipos, o que aparece POR ÚLTIMO na
 * string é o decimal — o outro é separador de milhar e é descartado; isso
 * resolve BR e US sem ambiguidade, sem precisar adivinhar o país do banco.
 *
 * Recusa (erro de domínio) formato impossível: o separador eleito como
 * decimal aparecendo mais de uma vez (ex. `1.500.00,00,0`, onde a vírgula
 * "decimal" aparece duas vezes) ou qualquer resultado que não vira número
 * finito.
 *
 * Arredonda em CENTAVOS (`Math.round(v*100)/100`) para não carregar erro de
 * ponto flutuante da conversão de string, como a regra do projeto manda, e
 * normaliza `-0` para `0` (sinal sem valor não é "saída de zero reais").
 */
function valorDoOfx(bruto: string, indice: number): number {
  try {
    //  O PARSER (formato BR/US, lista branca, arredondamento em centavos, -0)
    // e compartilhado com o CSV -- ver docblock do arquivo e
    // lib/valorDeExtrato.ts.
    return valorDeExtrato(bruto);
  } catch (erro) {
    if (erro instanceof ErroValorInvalido && erro.motivo === 'separador-decimal-repetido') {
      throw new Error(
        `A transação ${indice + 1} do extrato tem TRNAMT em formato impossível (mais de um separador decimal): "${bruto}".`,
      );
    }
    if (erro instanceof ErroValorInvalido) {
      throw new Error(`A transação ${indice + 1} do extrato tem TRNAMT inválido: "${bruto}".`);
    }
    throw erro;
  }
}

/**
 * Lê um extrato OFX e devolve as linhas, **já deduplicadas por `FITID`**.
 *
 * Recusa com mensagem de DOMÍNIO (nunca `undefined`/lista vazia silenciosa)
 * quando: o arquivo não tem transação nenhuma; uma transação não tem `FITID`;
 * uma transação não tem `DTPOSTED`/`TRNAMT` ou eles são inválidos; ou o
 * arquivo mistura mais de uma conta (`STMTRS`/`CCSTMTRS`).
 */
export function lerOfx(texto: string): LinhaDeExtrato[] {
  const blocos = [...texto.matchAll(BLOCO_TRANSACAO)].map((m) => m[1]);
  if (blocos.length === 0) {
    throw new Error('Este arquivo não parece um extrato OFX: nenhuma transação (<STMTTRN>) foi encontrada.');
  }

  const contas = texto.match(ABERTURA_DE_CONTA)?.length ?? 0;
  if (contas > 1) {
    throw new Error(
      `Este extrato tem ${contas} contas (STMTRS/CCSTMTRS) no mesmo arquivo -- importe uma conta por vez.`,
    );
  }

  const vistos = new Set<string>();
  const linhas: LinhaDeExtrato[] = [];

  blocos.forEach((bloco, indice) => {
    const fitid = campo(bloco, 'FITID');
    if (fitid === null) {
      throw new Error(
        `A transação ${indice + 1} do extrato não tem FITID -- sem ele não há como evitar importar a mesma linha duas vezes.`,
      );
    }
    //  DEDUP DENTRO DO ARQUIVO: a PRIMEIRA ocorrência vence. Entre arquivos
    // quem impede é `uq_titulo_baixas_fitid`, no banco.
    if (vistos.has(fitid)) return;
    vistos.add(fitid);

    const dtposted = campo(bloco, 'DTPOSTED');
    const trnamt = campo(bloco, 'TRNAMT');
    if (dtposted === null || trnamt === null) {
      throw new Error(`A transação ${indice + 1} do extrato não tem data ou valor.`);
    }

    linhas.push({
      fitid,
      data: dataDoOfx(dtposted, indice),
      valor: valorDoOfx(trnamt, indice),
      //  `MEMO` é o texto do lançamento; `NAME` é a alternativa do padrão
      // quando o banco não manda `MEMO`. Sem os dois, string vazia — descrição
      // não é chave de nada (T19 não casa por descrição).
      descricao: campo(bloco, 'MEMO') ?? campo(bloco, 'NAME') ?? '',
    });
  });

  return linhas;
}
