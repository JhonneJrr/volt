/** @jsxImportSource react */
// Ver o comentário em `movimento.tsx` (D-P6): sem esta anotação, o `.tsx`
// renderiza com o JSX-runtime FALSO do próprio Playwright. `Button` passa a
// ser renderizado em Node pela primeira vez em `EstadoDoCorpo` (Task 16).
import { forwardRef } from 'react';
import type { ButtonHTMLAttributes } from 'react';
import { cn } from './utils';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'lg';

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
};

const base = cn(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap',
  'rounded-control font-medium select-none',
  'transition-[transform,box-shadow,background-color,border-color,color,filter]',
  'duration-[var(--duration-fast)] ease-glass',
  'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
  'disabled:opacity-50 disabled:pointer-events-none',
  'active:scale-[0.97]',
);

const variantClasses: Record<ButtonVariant, string> = {
  // Fundo sólido com a cor de ação — para a ação principal da tela.
  primary: cn(
    'bg-accent-strong text-accent-contrast shadow-accent-glow',
    'hover:brightness-110 hover:shadow-[var(--accent-glow)]',
  ),
  // Vidro com borda — para ações secundárias, sempre visível sobre o canvas.
  secondary: cn(
    'bg-surface border border-border-glass text-text-primary backdrop-blur-xl',
    'hover:bg-surface-hover hover:border-border-glass-strong',
  ),
  // Sem fundo — para ações terciárias / dentro de listas e toolbars.
  ghost: cn(
    'bg-transparent text-text-secondary',
    'hover:bg-surface hover:text-text-primary',
  ),
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'h-9 px-3 text-sm',
  md: 'h-11 px-5 text-sm',
  lg: 'h-12 px-6 text-base',
};

/**
 * Button — três variantes coerentes com o sistema de vidro.
 * `primary` para a ação principal, `secondary` para vidro com borda,
 * `ghost` para ações leves dentro de listas/toolbars.
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = 'primary', size = 'md', fullWidth = false, className, type = 'button', ...props }, ref) => {
    return (
      <button
        ref={ref}
        type={type}
        className={cn(base, variantClasses[variant], sizeClasses[size], fullWidth && 'w-full', className)}
        {...props}
      />
    );
  },
);

Button.displayName = 'Button';
