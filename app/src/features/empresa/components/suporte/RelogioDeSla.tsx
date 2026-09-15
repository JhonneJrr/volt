import { cn } from '../../../../components/ui';
import { ROTULO_ESTADO_SLA, type EstadoDeSla } from '../../../../lib/suporte';

/**
 * Um relógio de SLA (§6.4, §9.1, T10) — a ÚNICA ousadia visual da fila
 * (direção `impeccable`): TEXTO sempre, cor só como reforço — nunca só cor
 * (dívida 53, global constraint). O chip `bg-surface-sunken` + tipografia
 * mais forte que o resto da linha é o que separa os dois relógios do resto,
 * sem nenhum token de cor novo.
 */
export function RelogioDeSla({
  rotulo,
  estado,
  venceEm,
  testId,
}: {
  rotulo: string;
  estado: EstadoDeSla | null;
  venceEm: string;
  testId: string;
}) {
  const quando = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(venceEm));
  return (
    <span
      data-testid={testId}
      data-estado={estado ?? 'sem-relogio'}
      className="flex min-w-32 flex-col gap-0.5 rounded-glass-sm bg-surface-sunken px-2.5 py-1.5"
    >
      <span className="text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase">{rotulo}</span>
      <span
        className={cn(
          'text-sm font-bold',
          estado === 'estourado' && 'text-negative',
          estado === 'em_risco' && 'text-warning',
          estado !== 'estourado' && estado !== 'em_risco' && 'text-text-primary',
        )}
      >
        {estado === null ? '—' : ROTULO_ESTADO_SLA[estado]}
      </span>
      <span className="num font-dado text-xs text-text-secondary">{quando}</span>
    </span>
  );
}
