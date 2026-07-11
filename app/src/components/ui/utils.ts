/**
 * Junta classNames condicionalmente, ignorando valores falsy.
 * Utilitário mínimo local — sem dependência de clsx/tailwind-merge.
 */
export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ');
}
