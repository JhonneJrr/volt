import type { ReactNode } from 'react';

/**
 * Casca visual do tooltip dos gráficos. Recharts renderiza o tooltip por cima
 * de qualquer coisa (inclusive fora do vidro), então usamos uma superfície
 * PRÓPRIA opaca o suficiente para garantir contraste do texto — não confiamos
 * na translucidez do card por baixo.
 */
export function ChartTooltipShell({ children }: { children: ReactNode }) {
  return (
    <div className="pointer-events-none rounded-glass-sm border border-border-glass-strong bg-surface-strong px-3 py-2 text-xs shadow-glass-lg backdrop-blur-xl">
      {children}
    </div>
  );
}

/** Linha "swatch + rótulo + valor" reutilizada dentro dos tooltips. */
export function ChartTooltipRow({
  cor,
  rotulo,
  valor,
  secundario,
}: {
  cor?: string;
  rotulo: string;
  valor: string;
  secundario?: string;
}) {
  return (
    <div className="flex items-center gap-2">
      {cor ? (
        <span
          aria-hidden
          className="size-2.5 shrink-0 rounded-[3px]"
          style={{ backgroundColor: cor }}
        />
      ) : null}
      <span className="text-text-secondary">{rotulo}</span>
      <span className="ml-auto pl-3 font-semibold tabular-nums text-text-primary">{valor}</span>
      {secundario ? (
        <span className="font-medium tabular-nums text-text-muted">{secundario}</span>
      ) : null}
    </div>
  );
}
