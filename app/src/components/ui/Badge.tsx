import type { HTMLAttributes } from 'react';
import { cn } from './utils';

export type BadgeVariant = 'positive' | 'negative' | 'accent' | 'neutral';

export type BadgeProps = HTMLAttributes<HTMLSpanElement> & {
  variant?: BadgeVariant;
};

const variantClasses: Record<BadgeVariant, string> = {
  // Entrada de dinheiro / saldo positivo.
  positive: 'bg-positive-soft text-positive',
  // Saída de dinheiro / gasto — vermelho suave, não estridente.
  negative: 'bg-negative-soft text-negative',
  accent: 'bg-accent-soft text-accent-strong',
  neutral: 'bg-surface text-text-secondary border border-border-glass',
};

/**
 * Badge — pequeno rótulo pill. Uso principal: sinalizar entrada/saída em
 * listas de transações (`positive`/`negative`), categorias (`accent`) ou
 * estados neutros (origem, status).
 */
export function Badge({ variant = 'neutral', className, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-pill px-2.5 py-1 text-xs font-medium',
        variantClasses[variant],
        className,
      )}
      {...props}
    />
  );
}
