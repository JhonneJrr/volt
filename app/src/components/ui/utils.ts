/**
 * Junta classNames condicionalmente, ignorando valores falsy.
 * Utilitário mínimo local — sem dependência de clsx/tailwind-merge.
 */
export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ');
}

/**
 * Mesmo vidro dos campos de texto (`Input`), mas para `<select>` nativo — não
 * há componente `Select` no design system. Extraído na revisão da Task 11
 * (Minor 5): antes disso a mesma string vivia duplicada em
 * `AddOrcamentoDialog.tsx` e `AddMetaDialog.tsx`.
 */
export const CLASSE_SELECT_VIDRO = cn(
  'h-11 w-full rounded-control border border-border-glass bg-surface px-4 backdrop-blur-xl',
  'text-text-primary transition-[border-color,box-shadow,background-color]',
  'duration-[var(--duration-fast)] ease-glass',
  'outline-none focus:border-accent focus:bg-surface-strong focus:ring-2 focus:ring-accent/40',
);
