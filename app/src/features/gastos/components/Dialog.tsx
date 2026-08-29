import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { cn } from '../../../components/ui/utils';

export type DialogProps = {
  open: boolean;
  onClose: () => void;
  titulo: string;
  descricao?: string;
  children: ReactNode;
  /** Rodapé fixo (ações) — fica fora da área de rolagem. */
  footer?: ReactNode;
  /**
   * Largura máxima do painel no desktop. `md` (448px) é o padrão histórico de
   * todos os diálogos do app; `lg` (512px) existe para o diálogo de criar
   * cargo, cujo canvas (`CriarCargo.dc.html`) mede 512px e põe as permissões
   * em DUAS colunas — que não cabem em 448.
   *
   * É um enum, e não um `className` solto, de propósito: `cn()` deste projeto
   * é `join(' ')` puro, então uma classe passada por fora não venceria o
   * `sm:max-w-md` da base de forma previsível (quem ganha é a ordem NA FOLHA
   * de estilo, não a ordem no atributo). A escolha tem de ser feita aqui.
   */
  largura?: 'md' | 'lg';
};

const FOCAVEIS =
  'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])';

/**
 * Modal glass acessível: no mobile sobe como bottom sheet, no desktop centraliza.
 * Cuida de foco (trap + restauração), Escape para fechar, `aria-modal`/`role` e
 * trava o scroll do body enquanto aberto.
 */
export function Dialog({
  open,
  onClose,
  titulo,
  descricao,
  children,
  footer,
  largura = 'md',
}: DialogProps) {
  const painelRef = useRef<HTMLDivElement>(null);
  const tituloId = `dialog-titulo-${titulo.replace(/\s+/g, '-').toLowerCase()}`;
  const descricaoId = descricao ? `${tituloId}-desc` : undefined;

  // `onClose` costuma mudar de identidade a cada render do modal (é redefinido no
  // pai). Guardá-lo num ref permite que o effect de foco dependa SÓ de `open` — sem
  // isso, o effect re-rodava a cada tecla e roubava o foco do campo para o botão X
  // (bug do "só dá pra digitar letra por letra").
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;

    const anteriormenteFocado = document.activeElement as HTMLElement | null;
    const body = document.body;
    const overflowAnterior = body.style.overflow;
    body.style.overflow = 'hidden';

    // Foca o primeiro campo focável do painel — ou o que o conteúdo marcar
    // como `data-foco-inicial`. Sem essa preferência o primeiro focável é
    // SEMPRE o "Fechar" do cabeçalho (ele vem antes de `children` no DOM), e
    // um diálogo de formulário abre com o foco no botão de desistir. O canvas
    // de criar cargo pede o campo de nome em foco ao abrir; um `autoFocus` no
    // conteúdo não resolveria, porque este efeito roda DEPOIS dos efeitos dos
    // filhos e roubaria o foco de volta.
    const painel = painelRef.current;
    const preferido = painel?.querySelector<HTMLElement>('[data-foco-inicial]');
    const primeiro = preferido ?? painel?.querySelector<HTMLElement>(FOCAVEIS);
    primeiro?.focus();

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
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
  }, [open]);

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
          'sm:m-4 sm:rounded-glass-lg',
          largura === 'lg' ? 'sm:max-w-lg' : 'sm:max-w-md',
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
            <X size={18} strokeWidth={2} aria-hidden />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">{children}</div>

        {footer ? <div className="border-t border-border-glass p-5">{footer}</div> : null}
      </div>
    </div>
  );
}
