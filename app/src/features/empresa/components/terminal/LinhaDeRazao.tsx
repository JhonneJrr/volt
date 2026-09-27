/** @jsxImportSource react */
// Ver o comentário em `components/ui/movimento.tsx` (D-P6): sem esta
// anotação, o `.tsx` renderiza com o JSX-runtime FALSO do próprio Playwright.
import type { ReactNode } from 'react';

/**
 * A linha de razão (spec §8.4): `(b) RECEITA ······ ▲ 3,1% R$ …` — rótulo em
 * mono maiúsculo indexado, fio pontilhado, variação e valor. É também a
 * alternativa textual dos gráficos (§8.6).
 */
export function LinhaDeRazao({
  indice,
  rotulo,
  valor,
  variacao,
  deHoje,
  testId,
}: {
  indice: string;
  rotulo: string;
  valor: ReactNode;
  variacao?: ReactNode;
  deHoje?: ReactNode;
  testId?: string;
}) {
  return (
    <div data-testid={testId} className="num font-dado flex min-h-6 items-baseline gap-2 text-xs">
      <span className="text-text-muted">({indice})</span>
      <span className="tracking-[0.12em] text-text-secondary uppercase">{rotulo}</span>
      {deHoje}
      <span aria-hidden="true" className="min-w-4 flex-1 translate-y-[-3px] border-b border-dotted border-border-glass-strong" />
      {variacao}
      <span className="font-semibold text-text-primary">{valor}</span>
    </div>
  );
}
