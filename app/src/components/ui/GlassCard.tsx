import { forwardRef } from 'react';
import type { HTMLAttributes } from 'react';
import { cn } from './utils';

export type GlassCardProps = HTMLAttributes<HTMLDivElement> & {
  /** Usa a superfície mais opaca (--color-surface-strong). Ideal para
   * modais, painéis de destaque ou cards sobre fundos muito "ocupados". */
  strong?: boolean;
  /** Padding interno do card. */
  padding?: 'none' | 'sm' | 'md' | 'lg';
  /** Ativa hover/focus de card clicável (lift + brilho). Combine com
   * onClick ou role="button" no elemento pai quando fizer sentido. */
  interactive?: boolean;
};

const paddingMap: Record<NonNullable<GlassCardProps['padding']>, string> = {
  none: '',
  sm: 'p-4',
  md: 'p-6',
  lg: 'p-8',
};

/**
 * GlassCard — a superfície de vidro fundamental do design system.
 * `backdrop-blur` + fundo translúcido + borda luminosa sutil + sombra suave.
 * Base de qualquer bloco de conteúdo no app (listas, resumos, formulários).
 */
export const GlassCard = forwardRef<HTMLDivElement, GlassCardProps>(
  ({ strong = false, padding = 'md', interactive = false, className, children, ...props }, ref) => {
    return (
      <div
        ref={ref}
        className={cn(
          'relative rounded-glass border border-border-glass backdrop-blur-xl',
          'text-text-primary shadow-glass',
          strong ? 'bg-surface-strong' : 'bg-surface',
          paddingMap[padding],
          'transition-[transform,box-shadow,background-color,border-color]',
          'duration-[var(--duration-base)] ease-glass',
          interactive &&
            cn(
              'cursor-pointer',
              'hover:bg-surface-hover hover:border-border-glass-strong hover:shadow-glass-lg hover:-translate-y-0.5',
              'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
              'active:translate-y-0 active:scale-[0.99]',
            ),
          className,
        )}
        {...props}
      >
        {children}
      </div>
    );
  },
);

GlassCard.displayName = 'GlassCard';
