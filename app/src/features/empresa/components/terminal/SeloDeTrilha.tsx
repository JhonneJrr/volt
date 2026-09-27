/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import { cn } from '../../../../components/ui';
import { ROTULO_DA_TRILHA } from '../painel/reguaDoHoje';
import type { Trilha } from '../painel/reguaDoHoje';

/**
 * O selo da trilha do Hoje (spec §5.4; B2 "hierarquia antes da leitura"):
 * Atrasado = selo cheio; Em risco = contornado; Na fila = suave. Cantos quase
 * retos (2 px). Trilha que zera SE ACALMA: o selo perde o preenchimento.
 * O contador conta FILAS (D15).
 */
export function SeloDeTrilha({ trilha, filas, calma }: { trilha: Trilha; filas: number; calma: boolean }) {
  const estilo = calma
    ? 'border border-border-glass text-text-muted'
    : trilha === 'atrasado'
      ? 'bg-negative text-accent-contrast'
      : trilha === 'em_risco'
        ? 'border border-alerta text-alerta'
        : 'bg-surface-sunken text-text-secondary';
  return (
    <span className={cn('num font-dado inline-flex items-center gap-2 rounded-[2px] px-2 py-0.5 text-[10px] font-semibold tracking-[0.14em] uppercase', estilo)}>
      {ROTULO_DA_TRILHA[trilha]}
      <span className="tabular-nums">{filas}</span>
    </span>
  );
}
