import { useEffect, useRef } from 'react';
import { useConsultor } from '../useConsultor';
import { Composer } from '../components/Composer';
import { Digitando } from '../components/Digitando';
import { MensagemBolha } from '../components/MensagemBolha';
import { TelaInicial } from '../components/TelaInicial';

/**
 * Aba Consultor IA — chat com um consultor financeiro que responde sobre os
 * dados reais do usuário. Conversa em memória (sem persistir nesta v1). A
 * primeira chamada à Edge Function só acontece quando o usuário envia algo ou
 * toca um chip — nunca automaticamente ao abrir a aba.
 */
export function ConsultorPage() {
  const { messages, enviando, enviar, confirmarProposta, descartarProposta } =
    useConsultor();

  const fimRef = useRef<HTMLDivElement>(null);
  const vazio = messages.length === 0;

  // Auto-scroll para o fim a cada nova mensagem / indicador de digitação.
  useEffect(() => {
    fimRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, enviando]);

  return (
    <div className="flex h-[calc(100svh-11rem)] flex-col gap-4 lg:h-[calc(100svh-6rem)]">
      <header className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h1 className="text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
          Consultor
        </h1>
        <p className="text-xs text-text-muted">
          Uso pessoal e esporádico — há um limite diário de perguntas.
        </p>
      </header>

      {/* Área de mensagens (rolável) */}
      <div
        className="flex flex-1 flex-col overflow-y-auto"
        role="log"
        aria-live="polite"
        aria-label="Conversa com o consultor"
      >
        {vazio ? (
          <TelaInicial onSugestao={enviar} desabilitado={enviando} />
        ) : (
          <div className="flex flex-col gap-3 pb-2">
            {messages.map((mensagem) => (
              <MensagemBolha
                key={mensagem.id}
                mensagem={mensagem}
                ocupado={enviando}
                onConfirmarProposta={confirmarProposta}
                onDescartarProposta={descartarProposta}
              />
            ))}
            {enviando ? <Digitando /> : null}
          </div>
        )}
        <div ref={fimRef} />
      </div>

      {/* Composer fixo na base da área do chat */}
      <div className="shrink-0 pt-1">
        <Composer onEnviar={enviar} desabilitado={enviando} />
      </div>
    </div>
  );
}
