import { TriangleAlert } from 'lucide-react';
import { cn } from '../../../components/ui';
import type { ChatMessage } from '../types';
import { PropostaCard } from './PropostaCard';

type MensagemBolhaProps = {
  mensagem: ChatMessage;
  onConfirmarProposta: (mensagemId: string, propostaId: string) => void;
  onDescartarProposta: (mensagemId: string, propostaId: string) => void;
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
  // Propostas de tipo que esta versão não conhece ficam no array (para a
  // regravação não apagá-las do banco), mas não têm card para renderizar.
  const visiveis = (mensagem.propostas ?? []).filter((p) => !p.desconhecida);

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

      {!ehUsuario && visiveis.length ? (
        <div className="flex w-full max-w-[85%] flex-col gap-2 sm:max-w-[75%]">
          {visiveis.map((p) => (
            <PropostaCard
              key={p.id}
              proposta={p.proposta}
              status={p.status === 'pendente' ? undefined : p.status}
              ocupado={ocupado}
              onConfirmar={() => onConfirmarProposta(mensagem.id, p.id)}
              onDescartar={() => onDescartarProposta(mensagem.id, p.id)}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}
