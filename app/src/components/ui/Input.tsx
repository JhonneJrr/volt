import { forwardRef, useId } from 'react';
import type { InputHTMLAttributes, ReactNode } from 'react';
import { cn } from './utils';

export type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  label?: string;
  /** Texto de apoio abaixo do campo (some quando `error` está presente). */
  hint?: string;
  /** Mensagem de erro — também marca o campo com estado inválido. */
  error?: string;
  /** Ícone/prefixo à esquerda (ex: "R$"). */
  leadingSlot?: ReactNode;
};

/**
 * Input de vidro — usado em formulários (lançar gasto, criar meta, login).
 * Contraste garantido: texto sempre em --color-text-primary, nunca some
 * dentro do blur, mesmo com placeholder translúcido.
 */
export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ label, hint, error, leadingSlot, id, className, ...props }, ref) => {
    const generatedId = useId();
    const inputId = id ?? generatedId;
    const errorId = error ? `${inputId}-error` : undefined;
    // O hint só é renderizado quando não há erro (ver ternário abaixo) — o id
    // precisa acompanhar essa mesma condição, senão aria-describedby aponta
    // para um elemento que não existe no DOM.
    const hintId = hint && !error ? `${inputId}-hint` : undefined;

    return (
      <div className="flex flex-col gap-1.5">
        {label && (
          <label htmlFor={inputId} className="text-sm font-medium text-text-secondary">
            {label}
          </label>
        )}

        <div className="relative flex items-center">
          {leadingSlot && (
            <span className="pointer-events-none absolute left-3.5 text-text-muted">{leadingSlot}</span>
          )}

          <input
            ref={ref}
            id={inputId}
            aria-invalid={Boolean(error) || undefined}
            aria-describedby={cn(hintId, errorId) || undefined}
            className={cn(
              'h-11 w-full rounded-control border bg-surface px-4 backdrop-blur-xl',
              'text-text-primary placeholder:text-text-muted',
              'transition-[border-color,box-shadow,background-color] duration-[var(--duration-fast)] ease-glass',
              'outline-none focus:bg-surface-strong focus:ring-2 focus:ring-accent/40',
              error ? 'border-negative focus:border-negative' : 'border-border-glass focus:border-accent',
              leadingSlot ? 'pl-10' : null,
              className,
            )}
            {...props}
          />
        </div>

        {error ? (
          <span id={errorId} className="text-sm text-negative">
            {error}
          </span>
        ) : hint ? (
          <span id={hintId} className="text-sm text-text-muted">
            {hint}
          </span>
        ) : null}
      </div>
    );
  },
);

Input.displayName = 'Input';
