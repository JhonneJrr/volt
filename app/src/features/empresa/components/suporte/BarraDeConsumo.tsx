import { consumoDeHoras } from '../../../../lib/suporte';
import type { ConsumoDoPeriodo } from '../../../../lib/services/suporte';

/**
 * A barra do Movidesk (§7.2, T11): franquia, saldo e excedente, em texto e em
 * barra -- centésimos de hora da pura `consumoDeHoras` (T1). Sem chamado com
 * contrato, ou sem período corrente, não há o que mostrar -- `null`, nunca um
 * esqueleto vazio.
 *
 * ── Direção `impeccable` ─────────────────────────────────────────────────
 * Molde do bloco Horas/Pacote de horas da ficha do contrato: `bg-surface-sunken`
 * é o ÚNICO destaque (reforço tipográfico, nenhuma cor nova), a barra em si é
 * `accent-strong` -- a cor de ação do produto, não uma paleta categórica nova.
 */
export function BarraDeConsumo({ consumo }: { consumo: ConsumoDoPeriodo }) {
  if (!consumo.tem_pacote || consumo.periodo_inicio === null || consumo.periodo_inicio === undefined) return null;
  const c = consumoDeHoras({
    franquiaHoras: consumo.franquia_horas ?? 0,
    consumidoHoras: consumo.consumido_horas ?? 0,
    saldoDisponivelHoras: consumo.saldo_disponivel_horas ?? 0,
  });
  const h = (centesimos: number) => (centesimos / 100).toFixed(2).replace('.', ',');
  const periodo = `${consumo.periodo_inicio.split('-').reverse().join('/')} a ${(consumo.periodo_fim ?? '').split('-').reverse().join('/')}`;
  return (
    <div data-testid="suporte-barra-consumo" className="flex flex-col gap-1.5 rounded-glass-sm bg-surface-sunken p-3.5">
      <p className="text-xs font-semibold tracking-wide text-text-muted uppercase">
        Pacote de horas — {periodo}
        {consumo.fechado ? ' (fechado)' : ''}
      </p>
      <div
        role="img"
        aria-label={`${c.percentualDaFranquia}% da franquia consumida`}
        className="h-2 w-full overflow-hidden rounded-full bg-surface"
      >
        <div className="h-2 rounded-full bg-accent-strong transition-[width] duration-[var(--duration-base)] ease-glass" style={{ width: `${c.percentualDaFranquia}%` }} />
      </div>
      <p className="num font-dado text-sm text-text-primary">
        Franquia {h(c.daFranquia)} h · Saldo usado {h(c.doSaldo)} h · Excedente {h(c.excedente)} h
      </p>
    </div>
  );
}
