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
 *
 * `disabled:opacity-50` foi acrescentado na rodada 2 (achado da própria
 * `frontend-design`, rodada de correção): é a MESMA convenção de estado
 * desabilitado que `Button.tsx` já usa (`disabled:opacity-50
 * disabled:pointer-events-none`) — sem ela, o `<select>` de
 * `AddMetaDialog` (que agora desabilita durante carregamento/erro do
 * centro/responsável) não dava pista visual nenhuma além do texto da opção.
 * Dormente em `AddOrcamentoDialog`: aquele `<select>` nunca recebe
 * `disabled` (a tela trava o BOTÃO que abre o diálogo, não o campo).
 */
export const CLASSE_SELECT_VIDRO = cn(
  'h-11 w-full rounded-control border border-border-glass bg-surface px-4 backdrop-blur-xl',
  'text-text-primary transition-[border-color,box-shadow,background-color]',
  'duration-[var(--duration-fast)] ease-glass',
  'outline-none focus:border-accent focus:bg-surface-strong focus:ring-2 focus:ring-accent/40',
  'disabled:opacity-50 disabled:pointer-events-none',
);
