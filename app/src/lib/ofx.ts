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
 * aceitar a linha significa aceitar duplicá-la na próxima importação.
 *
 * ⚠️ **Charset é de quem lê o arquivo, não desta função.** O cabeçalho do 1.x
 * pode trazer `CHARSET:1252`; quem converte `File` (bytes) → `string` é a
 * TELA (Onda D), com `new TextDecoder(charsetDoCabecalho).decode(bytes)` —
 * `lerOfx` só recebe texto **já decodificado** (JS `string`, sempre UTF-16
 * internamente). É o que mantém esta função pura e testável em Node puro sem
 * simular bytes: um `ç` que chega aqui errado ("Ã§" ou "�") é bug de quem leu
 * o `File`, não desta função — ela não tenta adivinhar/corrigir charset.
 *
 * 🔴 **Um arquivo, uma conta.** O tipo `LinhaDeExtrato` não carrega
 * identificador de conta — misturar `STMTRS`/`CCSTMTRS` de contas diferentes
 * no mesmo resultado atribuiria lançamento à conta errada em silêncio. Mais
 * de um bloco de conta no arquivo é recusado (ver `contarContas`).
 */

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
 */
function dataDoOfx(bruto: string, indice: number): string {
  const digitos = bruto.replace(/\D/g, '').slice(0, 8);
  if (digitos.length !== 8) {
    throw new Error(`A transacao ${indice + 1} do extrato tem DTPOSTED invalido: "${bruto}".`);
  }
  return `${digitos.slice(0, 4)}-${digitos.slice(4, 6)}-${digitos.slice(6, 8)}`;
}

/**
 * `-249.90`, `1500.00`, `1500,00` (vírgula decimal) e `1.500,00` (formato
 * BR completo, ponto de milhar + vírgula decimal) dão o mesmo número — nunca
 * `1.5`. Regra: havendo vírgula E ponto, o ponto é separador de milhar (é
 * descartado) e a vírgula é o decimal; havendo só vírgula, ela é o decimal.
 * Arredonda em CENTAVOS (`Math.round(v*100)/100`) para não carregar erro de
 * ponto flutuante da conversão de string, como a regra do projeto manda.
 */
function valorDoOfx(bruto: string, indice: number): number {
  const semEspaco = bruto.replace(/\s/g, '');
  const temVirgula = semEspaco.includes(',');
  const temPonto = semEspaco.includes('.');
  const normalizado =
    temVirgula && temPonto
      ? semEspaco.replace(/\./g, '').replace(',', '.')
      : temVirgula
        ? semEspaco.replace(',', '.')
        : semEspaco;
  const numero = Number(normalizado);
  if (!Number.isFinite(numero)) {
    throw new Error(`A transacao ${indice + 1} do extrato tem TRNAMT invalido: "${bruto}".`);
  }
  return Math.round(numero * 100) / 100;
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
    throw new Error('Este arquivo nao parece um extrato OFX: nenhuma transacao (<STMTTRN>) foi encontrada.');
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
        `A transacao ${indice + 1} do extrato nao tem FITID -- sem ele nao ha como evitar importar a mesma linha duas vezes.`,
      );
    }
    //  DEDUP DENTRO DO ARQUIVO: a PRIMEIRA ocorrência vence. Entre arquivos
    // quem impede é `uq_titulo_baixas_fitid`, no banco.
    if (vistos.has(fitid)) return;
    vistos.add(fitid);

    const dtposted = campo(bloco, 'DTPOSTED');
    const trnamt = campo(bloco, 'TRNAMT');
    if (dtposted === null || trnamt === null) {
      throw new Error(`A transacao ${indice + 1} do extrato nao tem data ou valor.`);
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
