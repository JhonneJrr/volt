/**
 * PARSER DE VALOR MONETARIO COMPARTILHADO (`12.4`) -- OFX (`lib/ofx.ts`, T17) e
 * CSV (`lib/extratoCsv.ts`, T18) usam o MESMO codigo para decidir qual
 * separador e o decimal e qual e o milhar. Extraido de `valorDoOfx` para NAO
 * existir um segundo parser de dinheiro (ruling R1 da Task 18) -- o dia em
 * que OFX e CSV discordassem sobre "1.500,00" seria o dia em que a
 * conciliacao (T19) comparasse valores que nao deveriam ser iguais.
 *
 * `-249.90`, `1500.00`, `1500,00` (virgula decimal, banco que foge do
 * padrao), `1.500,00` (BR: ponto de milhar + virgula decimal) e `1,500.00`
 * (US: virgula de milhar + ponto decimal) dao o MESMO numero -- nunca `1.5`.
 *
 * Regra: havendo so UM tipo de separador, ponto e virgula sao decimais (o
 * comportamento historico do OFX). Havendo os DOIS, o que aparece POR ULTIMO
 * na string e o decimal -- o outro e separador de milhar e e descartado;
 * isso resolve BR e US sem precisar adivinhar o pais do banco.
 *
 * 🔴 LISTA BRANCA (achado da revisao da T17, carregado para a T18 por ordem
 * do orquestrador): sem ela, `Number("1e3")` da `1000` e `Number("0x10")` da
 * `16` -- notacao cientifica e hexadecimal nunca aparecem num extrato
 * bancario real. O texto so pode conter digito, UM sinal inicial opcional
 * (`+` ou `-`), `.`, `,` e espaco; qualquer outro caractere e recusado ANTES
 * de chegar no `Number()`, nunca depois -- um `Number()` que aceitasse e so
 * falhasse silenciosamente na comparacao teria deixado passar exatamente o
 * caso que a lista branca fecha.
 *
 * Arredonda em CENTAVOS (`Math.round(v*100)/100`) para nao carregar erro de
 * ponto flutuante da conversao de string (regra do projeto), e normaliza
 * `-0` para `0` (sinal sem valor nao e "saida de zero reais").
 */

export type MotivoValorInvalido = 'caracteres-nao-permitidos' | 'separador-decimal-repetido' | 'nao-numerico';

/**
 * Erro de DOMINIO do parsing, sem prefixo de contexto (nunca "transacao N"
 * nem "linha N") -- quem chama (`lib/ofx.ts` ou `lib/extratoCsv.ts`) sabe se
 * esta lendo transacao de OFX ou linha de CSV, e traduz `motivo` para a
 * mensagem final. Isso evita que o parser compartilhado precise saber quem
 * o esta chamando.
 */
export class ErroValorInvalido extends Error {
  public readonly motivo: MotivoValorInvalido;
  public readonly bruto: string;

  constructor(motivo: MotivoValorInvalido, bruto: string) {
    super(`Valor invalido (${motivo}): "${bruto}".`);
    this.motivo = motivo;
    this.bruto = bruto;
  }
}

//  Sinal APENAS no inicio (`^[+-]?`); digito, ponto, virgula e espaco em
// qualquer posicao depois. "1e3" e "0x10" caem fora (letras nao estao na
// lista) antes de qualquer tentativa de interpretar o numero.
const LISTA_BRANCA = /^[+-]?[\d.,\s]*$/;

/**
 * Converte o texto bruto de um valor monetario (OFX `TRNAMT`, ou a celula
 * "Valor"/"Debito"/"Credito" de um CSV, ja sem `R$`/parenteses/sinal de
 * cauda -- essa parte e' de cada formato, ver `lib/extratoCsv.ts`) para um
 * numero em reais, com o sinal do banco preservado.
 */
export function valorDeExtrato(bruto: string): number {
  if (!LISTA_BRANCA.test(bruto)) {
    throw new ErroValorInvalido('caracteres-nao-permitidos', bruto);
  }
  //  String vazia (ou só sinal/separador, sem nenhum dígito) passa na lista
  // branca E `Number('')` é `0` (finito) -- sem esta guarda, uma célula de
  // valor EM BRANCO no CSV viraria silenciosamente "zero reais" em vez de
  // recusar a linha. Uma lista vazia silenciosa é exatamente o que a regra
  // de domínio deste módulo proíbe.
  if (!/\d/.test(bruto)) {
    throw new ErroValorInvalido('nao-numerico', bruto);
  }

  const semEspaco = bruto.replace(/\s/g, '');
  const temVirgula = semEspaco.includes(',');
  const temPonto = semEspaco.includes('.');

  let normalizado = semEspaco;
  if (temVirgula && temPonto) {
    const decimalEhVirgula = semEspaco.lastIndexOf(',') > semEspaco.lastIndexOf('.');
    const decimal = decimalEhVirgula ? ',' : '.';
    const milhar = decimalEhVirgula ? '.' : ',';
    const ocorrenciasDoDecimal = semEspaco.split(decimal).length - 1;
    if (ocorrenciasDoDecimal !== 1) {
      throw new ErroValorInvalido('separador-decimal-repetido', bruto);
    }
    normalizado = semEspaco.split(milhar).join('').replace(decimal, '.');
  } else if (temVirgula) {
    normalizado = semEspaco.replace(',', '.');
  }

  const numero = Number(normalizado);
  if (!Number.isFinite(numero)) {
    throw new ErroValorInvalido('nao-numerico', bruto);
  }
  const emReais = Math.round(numero * 100) / 100;
  return Object.is(emReais, -0) ? 0 : emReais;
}
