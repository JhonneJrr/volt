/**
 * O CICLO ABERTO DO CARTÃO — em qual mês perguntar a `ciclo_do_cartao` (T22,
 * bloco 6 da tela de Contas). **Módulo puro**: não calcula dia de ciclo
 * nenhum; só escolhe entre as datas que o BANCO devolveu (ruling R1).
 *
 * A regra é a de `gerar_fatura_de_cartao` (0068, bloco 7), escrita para não
 * admitir duas leituras:
 *
 * - **Fechamento do ciclo aberto** = o menor fechamento que é `>= hoje`. A
 *   janela de uma fatura é `(fechamento anterior, fechamento]`: a compra de
 *   hoje cai no ciclo cujo fechamento é hoje ou depois. Por isso se pergunta
 *   `ciclo_do_cartao(dia_fechamento, hoje)`; se ele já passou, o do mês
 *   seguinte.
 * - **Vencimento** = `ciclo_do_cartao(dia_vencimento, fechamento)`; se não cai
 *   DEPOIS do fechamento, o do mês seguinte — o `if v_vencimento <=
 *   v_fechamento` literal da função do banco.
 *
 * A paridade (hoje em qualquer ponto do mês, dias baixos e altos, fevereiro)
 * está em `tests/ciclo-aberto-paridade.spec.ts`, contra a função SQL real.
 */

const DATA_ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

/** O dia 1 do mês SEGUINTE a `dataISO` — a referência para perguntar ao banco o ciclo do próximo mês. */
export function primeiroDiaDoMesSeguinte(dataISO: string): string {
  const m = DATA_ISO.exec(dataISO);
  if (m === null) throw new Error(`data invalida: "${dataISO}"`);
  let ano = Number(m[1]);
  let mes = Number(m[2]) + 1;
  if (mes > 12) {
    mes = 1;
    ano += 1;
  }
  return `${String(ano).padStart(4, '0')}-${String(mes).padStart(2, '0')}-01`;
}

/** O fechamento do ciclo aberto: o deste mês se ainda não passou, senão o do próximo. */
export function escolherFechamento(hoje: string, fechamentoNoMes: string, fechamentoNoMesSeguinte: string): string {
  return fechamentoNoMes >= hoje ? fechamentoNoMes : fechamentoNoMesSeguinte;
}

/** O vencimento: o do mês do fechamento se cair DEPOIS dele, senão o do mês seguinte. */
export function escolherVencimento(
  fechamento: string,
  vencimentoNoMes: string,
  vencimentoNoMesSeguinte: string,
): string {
  return vencimentoNoMes > fechamento ? vencimentoNoMes : vencimentoNoMesSeguinte;
}

/** O dia 1 do mês ANTERIOR a `dataISO` — a referência para perguntar ao banco o fechamento do mês passado. */
export function primeiroDiaDoMesAnterior(dataISO: string): string {
  const m = DATA_ISO.exec(dataISO);
  if (m === null) throw new Error(`data invalida: "${dataISO}"`);
  let ano = Number(m[1]);
  let mes = Number(m[2]) - 1;
  if (mes < 1) {
    mes = 12;
    ano -= 1;
  }
  return `${String(ano).padStart(4, '0')}-${String(mes).padStart(2, '0')}-01`;
}

/**
 * T22 rodada 1 (C1) — o ÚLTIMO CICLO FECHADO: o maior fechamento ESTRITAMENTE
 * antes de hoje. No próprio dia do fechamento o ciclo ainda está aberto (a
 * janela é `(anterior, fechamento]`, e a compra de hoje ainda entra nele).
 *
 * É a `p_referencia` que a tela manda a `gerar_fatura_de_cartao` — nunca
 * hoje: com hoje antes do dia de fechamento, a RPC geraria o ciclo EM CURSO,
 * uma fatura parcial que, paga, faria as compras até o fechamento sumirem das
 * duas faturas (a atual e a seguinte).
 */
export function escolherUltimoFechamento(hoje: string, fechamentoNoMes: string, fechamentoNoMesAnterior: string): string {
  return fechamentoNoMes < hoje ? fechamentoNoMes : fechamentoNoMesAnterior;
}

/**
 * T22 rodada 2 — a fatura JÁ EMITIDA que se SOBREPÕE ao último ciclo fechado
 * sem ter o mesmo fechamento. Acontece quando o dia de fechamento do cartão
 * muda: a fatura antiga (fechou no dia velho) cobre parte da janela nova
 * `(anteriorDoUltimo, ultimo]`, e gerar o ciclo novo cobraria as mesmas
 * compras duas vezes.
 *
 * Sobrepõe quando o fechamento dela cai DENTRO da janela nova, ou quando ela
 * fecha DEPOIS do último fechamento mas a janela dela (que começa, no máximo,
 * no dia 1 do mês anterior ao fechamento dela) pode alcançar o último
 * fechamento — regra conservadora: na dúvida, bloqueia e manda conferir.
 * A fatura com fechamento IGUAL ao último não é sobreposição: é a própria.
 */
export function faturaSobrepostaAoCiclo<T extends { fechamento: string }>(
  faturas: ReadonlyArray<T>,
  ultimo: string,
  anteriorDoUltimo: string,
): T | null {
  for (const f of faturas) {
    if (f.fechamento === ultimo) continue;
    const dentro = f.fechamento > anteriorDoUltimo && f.fechamento < ultimo;
    const alcanca = f.fechamento > ultimo && primeiroDiaDoMesAnterior(f.fechamento) <= ultimo;
    if (dentro || alcanca) return f;
  }
  return null;
}
