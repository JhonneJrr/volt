/**
 * VALIDADOR DE CALENDARIO COMPARTILHADO (`12.4`) -- OFX (`lib/ofx.ts`, T17) e
 * CSV (`lib/extratoCsv.ts`, T18) usam a MESMA regra para decidir se um
 * ano/mes/dia existe de verdade. Extraido de `dataDoOfx` (ruling R1 da
 * Task 18: "faça o mesmo com a data"). O PARSING do texto bruto continua
 * local a cada formato -- AAAAMMDD sem separador no OFX (`DTPOSTED`, com
 * hora e fuso opcionais entre colchetes) contra `dd/mm/aaaa` ou
 * `aaaa-mm-dd` no CSV -- porque os formatos sao mesmo diferentes; so a
 * pergunta "esse dia existe nesse mes desse ano" (mes 1-12; dia existente no
 * mes, incluindo o 29/02 de ano bissexto) e comum aos dois.
 *
 * `Date.UTC` entra so como CALCULADORA do ultimo dia do mes -- nao converte
 * nenhum instante para UTC. Nao ha hora nem fuso aqui, so ano/mes/dia; a
 * responsabilidade de nao deslocar o DIA LOCAL do banco e de quem monta o
 * `dd/mm/aaaa` a partir do texto (ver `lib/ofx.ts` e `lib/extratoCsv.ts`).
 */

export type MotivoDataInvalida = 'mes-invalido' | 'dia-invalido';

/**
 * Erro de DOMINIO da validacao de calendario, sem prefixo de contexto (nunca
 * "transacao N" nem "linha N") -- quem chama traduz `motivo` para a
 * mensagem final, do jeito que ja fazia `dataDoOfx`.
 */
export class ErroCalendarioInvalido extends Error {
  public readonly motivo: MotivoDataInvalida;
  public readonly ano: number;
  public readonly mes: number;
  public readonly dia: number;

  constructor(motivo: MotivoDataInvalida, ano: number, mes: number, dia: number) {
    super(`Data invalida (${motivo}): ${String(ano).padStart(4, '0')}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}.`);
    this.motivo = motivo;
    this.ano = ano;
    this.mes = mes;
    this.dia = dia;
  }
}

/** Lanca `ErroCalendarioInvalido` se `ano-mes-dia` nao existir no calendario. */
export function validarCalendario(ano: number, mes: number, dia: number): void {
  if (mes < 1 || mes > 12) {
    throw new ErroCalendarioInvalido('mes-invalido', ano, mes, dia);
  }
  //  Dia 0 do mes seguinte (indice 0-based `mes`, que aponta pro mes
  // SEGUINTE ao 1-based `mes`) e o ultimo dia do mes procurado -- truque
  // padrao de calendario, sem envolver hora/fuso.
  const ultimoDiaDoMes = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  if (dia < 1 || dia > ultimoDiaDoMes) {
    throw new ErroCalendarioInvalido('dia-invalido', ano, mes, dia);
  }
}
