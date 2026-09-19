import type { DataISO } from '../types';

/** As três janelas do extrato da conta (T21, bloco 3, `12.4`). */
export type PeriodoDoExtrato = 'mes' | '90dias' | 'ano';

export const OPCOES_DE_PERIODO: { id: PeriodoDoExtrato; rotulo: string }[] = [
  { id: 'mes', rotulo: 'Este mês' },
  { id: '90dias', rotulo: 'Últimos 90 dias' },
  { id: 'ano', rotulo: 'Este ano' },
];

/**
 * A janela de datas (`dataInicio`/`dataFim` de `FiltroTransacoes`) de um
 * período do extrato, a partir de `hojeISO` — o "hoje" do calendário
 * brasileiro (`hojeBrasilISO()`), nunca `new Date()` cru, que é o fuso de
 * quem olha a tela.
 *
 * Função PURA: a aritmética de dias roda em UTC sobre as partes da data
 * (`Date.UTC`), então o fuso da máquina não entra em conta nenhuma.
 *
 * "Este mês" e "Este ano" vão até o FIM da janela (o extrato mostra também o
 * pendente agendado nela); "Últimos 90 dias" termina hoje.
 */
export function janelaDoPeriodo(periodo: PeriodoDoExtrato, hojeISO: DataISO): { dataInicio: DataISO; dataFim: DataISO } {
  const [ano, mes, dia] = hojeISO.split('-').map(Number);
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  if (periodo === 'mes') {
    return { dataInicio: iso(new Date(Date.UTC(ano, mes - 1, 1))), dataFim: iso(new Date(Date.UTC(ano, mes, 0))) };
  }
  if (periodo === 'ano') {
    return { dataInicio: `${ano}-01-01`, dataFim: `${ano}-12-31` };
  }
  return { dataInicio: iso(new Date(Date.UTC(ano, mes - 1, dia - 90))), dataFim: hojeISO };
}
