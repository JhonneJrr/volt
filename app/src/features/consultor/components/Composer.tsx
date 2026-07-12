import { useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Button } from '../../../components/ui';

type ComposerProps = {
  onEnviar: (texto: string) => void;
  desabilitado: boolean;
};

function IconeEnviar() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden>
      <path
        d="M4 12l16-8-6 16-3-7-7-1z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Campo de composição: textarea que cresce até um limite. Enter envia;
 * Shift+Enter quebra linha. Desabilitado enquanto se aguarda a resposta.
 */
export function Composer({ onEnviar, desabilitado }: ComposerProps) {
  const [texto, setTexto] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const podeEnviar = texto.trim().length > 0 && !desabilitado;

  function enviar() {
    if (!podeEnviar) return;
    onEnviar(texto);
    setTexto('');
    // Devolve o foco ao campo para uma conversa fluida no teclado.
    requestAnimationFrame(() => textareaRef.current?.focus());
  }

  function onKeyDown(evento: KeyboardEvent<HTMLTextAreaElement>) {
    if (evento.key === 'Enter' && !evento.shiftKey) {
      evento.preventDefault();
      enviar();
    }
  }

  return (
    <form
      className="flex items-end gap-2"
      onSubmit={(evento) => {
        evento.preventDefault();
        enviar();
      }}
    >
      <label htmlFor="consultor-input" className="sr-only">
        Escreva sua mensagem para o consultor
      </label>
      <textarea
        id="consultor-input"
        ref={textareaRef}
        value={texto}
        onChange={(evento) => setTexto(evento.target.value)}
        onKeyDown={onKeyDown}
        rows={1}
        placeholder="Pergunte algo ou peça um lançamento…"
        disabled={desabilitado}
        className="max-h-40 min-h-[2.75rem] flex-1 resize-none rounded-control border border-border-glass bg-surface px-4 py-2.5 text-sm text-text-primary placeholder:text-text-muted backdrop-blur-xl outline-none transition-[border-color,box-shadow,background-color] duration-[var(--duration-fast)] ease-glass focus:border-accent focus:bg-surface-strong focus:ring-2 focus:ring-accent/40 disabled:opacity-60"
      />
      <Button
        type="submit"
        size="md"
        disabled={!podeEnviar}
        aria-label="Enviar mensagem"
        className="size-11 shrink-0 px-0"
      >
        <IconeEnviar />
      </Button>
    </form>
  );
}
