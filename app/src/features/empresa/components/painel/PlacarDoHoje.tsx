/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import { cn } from '../../../../components/ui';
import type { CelulaDoPlacar, Trilha } from './reguaDoHoje';

const COR: Readonly<Record<Trilha, string>> = {
  atrasado: 'bg-negative',
  em_risco: 'bg-alerta',
  na_fila: 'bg-text-muted',
};

/** O placar "zerar a faixa" (D21): x de y filas resolvidas hoje, uma célula por fila na cor da trilha. */
export function PlacarDoHoje({ resolvidas, total, celulas }: { resolvidas: number; total: number; celulas: readonly CelulaDoPlacar[] }) {
  if (total === 0) return null;
  return (
    <div data-placar className="flex items-center gap-3">
      <span className="num font-dado text-[11px] text-text-secondary">
        {resolvidas} de {total} filas resolvidas
      </span>
      <span aria-hidden="true" className="flex gap-1">
        {celulas.map((c) => (
          <span
            key={c.id}
            data-celula={c.id}
            data-zerada={c.zerada || undefined}
            className={cn('size-2.5 rounded-[2px] border border-border-glass-strong', c.zerada ? 'bg-positive' : COR[c.trilha], !c.zerada && 'opacity-40')}
          />
        ))}
      </span>
    </div>
  );
}
