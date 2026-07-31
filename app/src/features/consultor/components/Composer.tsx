import { useCallback, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Mic, Send } from 'lucide-react';
import { Button } from '../../../components/ui';
import { useDitado } from '../useDitado';

type ComposerProps = {
  onEnviar: (texto: string) => void;
  desabilitado: boolean;
};

/**
 * Campo de composição: textarea que cresce até um limite. Enter envia;
 * Shift+Enter quebra linha. Desabilitado enquanto se aguarda a resposta.
 *
 * DITADO: o botão de microfone só aparece onde o navegador tem a Web Speech API.
 * A fala entra no campo, mas quem envia continua sendo o usuário — dá para
 * corrigir o que o reconhecedor errou antes de mandar.
 */
export function Composer({ onEnviar, desabilitado }: ComposerProps) {
  const [texto, setTexto] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  // O texto que já estava escrito quando o ditado começou. A transcrição chega
  // sempre inteira (a API reenvia a sessão toda), então ela é colada DEPOIS
  // desta base em vez de somada trecho a trecho.
  const baseRef = useRef('');

  const aoTranscrever = useCallback((trecho: string) => {
    const base = baseRef.current;
    setTexto(base && trecho ? `${base} ${trecho}` : base + trecho);
  }, []);

  const ditado = useDitado(aoTranscrever);

  const podeEnviar = texto.trim().length > 0 && !desabilitado;

  function enviar() {
    if (!podeEnviar) return;
    ditado.parar();
    onEnviar(texto);
    setTexto('');
    baseRef.current = '';
    // Devolve o foco ao campo para uma conversa fluida no teclado.
    requestAnimationFrame(() => textareaRef.current?.focus());
  }

  function alternarDitado() {
    if (!ditado.escutando) baseRef.current = texto;
    ditado.alternar();
  }

  function onKeyDown(evento: KeyboardEvent<HTMLTextAreaElement>) {
    if (evento.key === 'Enter' && !evento.shiftKey) {
      evento.preventDefault();
      enviar();
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      {ditado.erro ? (
        <p role="status" className="text-xs text-negative">
          {ditado.erro}
        </p>
      ) : null}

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
          placeholder={ditado.escutando ? 'Ouvindo…' : 'Pergunte algo ou peça um lançamento…'}
          disabled={desabilitado}
          className="max-h-40 min-h-[2.75rem] flex-1 resize-none rounded-control border border-border-glass bg-surface px-4 py-2.5 text-sm text-text-primary placeholder:text-text-muted backdrop-blur-xl outline-none transition-[border-color,box-shadow,background-color] duration-[var(--duration-fast)] ease-glass focus:border-accent focus:bg-surface-strong focus:ring-2 focus:ring-accent/40 disabled:opacity-60"
        />

        {ditado.suportado ? (
          <div className="relative shrink-0">
            {/* A gota tocando a superfície: enquanto escuta, uma onda sai do
                botão. Um elemento, só transform/opacity, aria-hidden. */}
            {ditado.escutando ? <span aria-hidden className="onda-escuta" /> : null}
            <Button
              type="button"
              variant={ditado.escutando ? 'primary' : 'secondary'}
              size="md"
              onClick={alternarDitado}
              disabled={desabilitado}
              aria-pressed={ditado.escutando}
              aria-label={ditado.escutando ? 'Parar de ditar' : 'Ditar mensagem'}
              title={ditado.escutando ? 'Parar de ditar' : 'Ditar mensagem'}
              className="size-11 px-0"
            >
              <Mic size={20} strokeWidth={2} aria-hidden />
            </Button>
          </div>
        ) : null}

        <Button
          type="submit"
          size="md"
          disabled={!podeEnviar}
          aria-label="Enviar mensagem"
          className="size-11 shrink-0 px-0"
        >
          <Send size={20} strokeWidth={2} aria-hidden />
        </Button>
      </form>
    </div>
  );
}
