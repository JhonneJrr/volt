import { TriangleAlert } from 'lucide-react';
import { cn } from '../../../components/ui';
import type { ChatMessage } from '../types';
import { PropostaCard } from './PropostaCard';

type MensagemBolhaProps = {
  mensagem: ChatMessage;
  onConfirmarProposta: (id: string) => void;
  onDescartarProposta: (id: string) => void;
  ocupado: boolean;
};

/**
 * Uma bolha da conversa. Usuário à direita (accent); assistente à esquerda
 * (vidro); `aviso` é uma bolha discreta de alerta (erro/limite do backend),
 * centralizada e com tom neutro para não parecer resposta do consultor.
 */
export function MensagemBolha({
  mensagem,
  onConfirmarProposta,
  onDescartarProposta,
  ocupado,
}: MensagemBolhaProps) {
  if (mensagem.role === 'aviso') {
    return (
      <div className="flex justify-center px-2" role="status">
        <p className="flex max-w-[90%] items-center justify-center gap-1.5 rounded-glass border border-border-glass bg-surface px-3.5 py-2 text-center text-xs text-text-secondary backdrop-blur-xl">
          <TriangleAlert size={14} strokeWidth={2} aria-hidden className="shrink-0" />
          {mensagem.content}
        </p>
      </div>
    );
  }

  const ehUsuario = mensagem.role === 'user';

  return (
    <div className={cn('flex flex-col', ehUsuario ? 'items-end' : 'items-start')}>
      <div
        className={cn(
          'max-w-[85%] whitespace-pre-wrap break-words rounded-glass px-4 py-2.5 text-sm leading-relaxed sm:max-w-[75%]',
          ehUsuario
            ? 'bg-accent-strong text-accent-contrast shadow-accent-glow'
            : 'border border-border-glass bg-surface text-text-primary backdrop-blur-xl',
        )}
      >
        {mensagem.content}
      </div>

      {mensagem.proposta && !ehUsuario ? (
        <div className="w-full max-w-[85%] sm:max-w-[75%]">
          <PropostaCard
            proposta={mensagem.proposta}
            status={mensagem.propostaStatus}
            ocupado={ocupado}
            onConfirmar={() => onConfirmarProposta(mensagem.id)}
            onDescartar={() => onDescartarProposta(mensagem.id)}
          />
        </div>
      ) : null}
    </div>
  );
}
