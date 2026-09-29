/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import { cn } from '../../../../components/ui';
import type { CelulaDoPlacar, Trilha } from './reguaDoHoje';

const NIVEL: Readonly<Record<Trilha, 1 | 2 | 3>> = { atrasado: 1, em_risco: 2, na_fila: 3 };

/**
 * O placar "zerar a faixa" (B2, canvas `Main.dc.html` 1 "Topo e Hoje", `<div
 * class="placar">`; CSS `proposta-B2.html:193-205`; D21): o rótulo, uma célula por
 * fila (7x15, na cor da trilha; verde quando zerada) e "x de y filas
 * resolvidas".
 */
export function PlacarDoHoje({ resolvidas, total, celulas }: { resolvidas: number; total: number; celulas: readonly CelulaDoPlacar[] }) {
  if (total === 0) return null;
  return (
    <div data-placar className="placar">
      <span className="placar-rot" aria-hidden="true">
        Zerar a faixa
      </span>
      <ol aria-hidden="true">
        {celulas.map((c) => (
          <li key={c.id} data-celula={c.id} data-n={NIVEL[c.trilha]} data-zerada={c.zerada || undefined} className={cn(c.zerada && 'feito')}>
            <i />
          </li>
        ))}
      </ol>
      <span className="placar-n">
        <span className="odo">{resolvidas}</span> de <span className="odo">{total}</span> filas resolvidas
      </span>
    </div>
  );
}
