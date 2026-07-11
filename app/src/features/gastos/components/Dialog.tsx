import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { cn } from '../../../components/ui/utils';

export type DialogProps = {
  open: boolean;
  onClose: () => void;
  titulo: string;
  descricao?: string;
  children: ReactNode;
  /** Rodapé fixo (ações) — fica fora da área de rolagem. */
  footer?: ReactNode;
};

const FOCAVEIS =
  'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])';

/**
 * Modal glass acessível: no mobile sobe como bottom sheet, no desktop centraliza.
 * Cuida de foco (trap + restauração), Escape para fechar, `aria-modal`/`role` e
 * trava o scroll do body enquanto aberto.
 */
export function Dialog({ open, onClose, titulo, descricao, children, footer }: DialogProps) {
  const painelRef = useRef<HTMLDivElement>(null);
  const tituloId = `dialog-titulo-${titulo.replace(/\s+/g, '-').toLowerCase()}`;
  const descricaoId = descricao ? `${tituloId}-desc` : undefined;

  useEffect(() => {
    if (!open) return;

    const anteriormenteFocado = document.activeElement as HTMLElement | null;
    const body = document.body;
    const overflowAnterior = body.style.overflow;
    body.style.overflow = 'hidden';

    // Foca o primeiro campo focável do painel.
    const painel = painelRef.current;
    const primeiro = painel?.querySelector<HTMLElement>(FOCAVEIS);
    primeiro?.focus();

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== 'Tab' || !painel) return;

      const focaveis = Array.from(painel.querySelectorAll<HTMLElement>(FOCAVEIS)).filter(
        (el) => el.offsetParent !== null,
      );
      if (focaveis.length === 0) return;

      const primeiroEl = focaveis[0];
      const ultimoEl = focaveis[focaveis.length - 1];
      const ativo = document.activeElement;

      if (event.shiftKey && ativo === primeiroEl) {
        event.preventDefault();
        ultimoEl.focus();
      } else if (!event.shiftKey && ativo === ultimoEl) {
        event.preventDefault();
        primeiroEl.focus();
      }
    }

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      body.style.overflow = overflowAnterior;
      anteriormenteFocado?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center"
      role="presentation"
    >
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Fechar"
        tabIndex={-1}
        onClick={onClose}
        className="absolute inset-0 cursor-default bg-[rgb(8_10_20/0.45)] backdrop-blur-sm"
      />

      {/* Painel */}
      <div
        ref={painelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={tituloId}
        aria-describedby={descricaoId}
        className={cn(
          'relative z-10 flex max-h-[92svh] w-full flex-col',
          'rounded-t-glass-lg border border-border-glass bg-surface-strong shadow-glass-lg backdrop-blur-2xl',
          'sm:m-4 sm:max-w-md sm:rounded-glass-lg',
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-border-glass p-5">
          <div>
            <h2 id={tituloId} className="text-lg font-bold text-text-primary">
              {titulo}
            </h2>
            {descricao ? (
              <p id={descricaoId} className="mt-0.5 text-sm text-text-secondary">
                {descricao}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className={cn(
              'flex size-9 shrink-0 items-center justify-center rounded-pill text-text-secondary',
              'transition-colors duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover hover:text-text-primary',
              'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
            )}
          >
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden>
              <path
                d="M6 6l12 12M18 6L6 18"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">{children}</div>

        {footer ? <div className="border-t border-border-glass p-5">{footer}</div> : null}
      </div>
    </div>
  );
}
