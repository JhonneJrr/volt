import { useEffect, useRef, useState } from 'react';
import { Brain, Download, History, Trash2 } from 'lucide-react';
import { cn } from '../../../components/ui';
import { hojeLocalISO } from '../../../lib/format';
import { ConfirmDialog } from '../../gastos/components/ConfirmDialog';
import { useConsultor } from '../useConsultor';
import { useInsightProativo } from '../useInsightProativo';
import { conversaParaMarkdown, baixarArquivo } from '../exportar';
import { Composer } from '../components/Composer';
import { Digitando } from '../components/Digitando';
import { InsightProativo } from '../components/InsightProativo';
import { MemoriasDialog } from '../components/MemoriasDialog';
import { MensagemBolha } from '../components/MensagemBolha';
import { TelaInicial } from '../components/TelaInicial';

/** Botão de ícone do cabeçalho (exportar/apagar). */
function BotaoIcone({
  label,
  onClick,
  disabled,
  tom = 'neutro',
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  tom?: 'neutro' | 'negativo';
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={cn(
        'flex size-9 shrink-0 items-center justify-center rounded-pill',
        'transition-colors duration-[var(--duration-fast)] ease-glass',
        'focus-visible:outline-2 focus-visible:outline-offset-2',
        'disabled:pointer-events-none disabled:opacity-40',
        tom === 'negativo'
          ? 'text-text-secondary hover:bg-negative-soft hover:text-negative focus-visible:outline-negative'
          : 'text-text-secondary hover:bg-surface-hover hover:text-text-primary focus-visible:outline-accent',
      )}
    >
      {children}
    </button>
  );
}

/**
 * Aba Consultor IA — chat com um consultor financeiro sobre os dados reais do
 * usuário. A conversa é PERSISTIDA (sobrevive a reload/troca de aba). O
 * cabeçalho traz: toggle de histórico antigo, memórias, exportar em .md, apagar
 * conversa e um indicador de uso de contexto.
 *
 * PROATIVIDADE (Fase 5): ao abrir a aba, um insight DETERMINÍSTICO pode aparecer
 * acima da conversa (`useInsightProativo`) — ele é montado com os dados reais e
 * NÃO chama o modelo. A primeira chamada à IA continua só acontecendo quando o
 * usuário envia algo (ou toca "Perguntar sobre isso") — nunca sozinha ao abrir.
 */
export function ConsultorPage() {
  const {
    messages,
    enviando,
    usoContexto,
    permiteHistorico,
    temConversa,
    enviar,
    confirmarProposta,
    descartarProposta,
    apagarConversaAtual,
    alternarHistorico,
  } = useConsultor();

  const { insight, dispensar } = useInsightProativo();

  const fimRef = useRef<HTMLDivElement>(null);
  const [confirmarApagar, setConfirmarApagar] = useState(false);
  const [memoriasAberto, setMemoriasAberto] = useState(false);
  const vazio = messages.length === 0;
  const contextoPct = Math.round(usoContexto * 100);
  const contextoCheio = usoContexto >= 1;

  // Auto-scroll para o fim a cada nova mensagem / indicador de digitação.
  useEffect(() => {
    fimRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, enviando]);

  function exportar() {
    baixarArquivo(`consultor-${hojeLocalISO()}.md`, conversaParaMarkdown(messages));
  }

  return (
    <div className="flex h-[calc(100svh-11rem)] flex-col gap-3 lg:h-[calc(100svh-6rem)]">
      <header className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
            Consultor
          </h1>
          <div className="flex items-center gap-1">
            <button
              type="button"
              role="switch"
              aria-checked={permiteHistorico}
              onClick={() => alternarHistorico(!permiteHistorico)}
              title={
                permiteHistorico
                  ? 'A IA pode consultar o histórico antigo desta conversa'
                  : 'A IA NÃO vai consultar o histórico antigo'
              }
              className={cn(
                'flex h-9 items-center gap-1.5 rounded-pill border px-3 text-xs font-medium',
                'transition-colors duration-[var(--duration-fast)] ease-glass',
                'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
                permiteHistorico
                  ? 'border-accent bg-accent-soft text-accent-strong'
                  : 'border-border-glass bg-surface text-text-muted hover:bg-surface-hover',
              )}
            >
              <History size={15} strokeWidth={2} aria-hidden />
              Histórico
            </button>
            <BotaoIcone label="Memórias do consultor" onClick={() => setMemoriasAberto(true)}>
              <Brain size={18} strokeWidth={2} aria-hidden />
            </BotaoIcone>
            <BotaoIcone label="Exportar conversa (.md)" onClick={exportar} disabled={vazio}>
              <Download size={18} strokeWidth={2} aria-hidden />
            </BotaoIcone>
            <BotaoIcone
              label="Apagar conversa"
              onClick={() => setConfirmarApagar(true)}
              disabled={!temConversa}
              tom="negativo"
            >
              <Trash2 size={18} strokeWidth={2} aria-hidden />
            </BotaoIcone>
          </div>
        </div>

        {!vazio ? (
          <div className="flex items-center gap-2 text-[0.7rem] text-text-muted">
            <div className="h-1.5 w-24 overflow-hidden rounded-pill bg-surface">
              <div
                className={cn(
                  'h-full rounded-pill transition-[width,background-color] duration-[var(--duration-base)]',
                  contextoCheio ? 'bg-negative' : 'bg-accent',
                )}
                style={{ width: `${Math.max(contextoPct, 4)}%` }}
              />
            </div>
            <span>
              {contextoCheio
                ? 'Contexto cheio — mensagens antigas ficam salvas, mas a IA usa a tool de histórico pra alcançá-las.'
                : `Contexto ${contextoPct}%`}
            </span>
          </div>
        ) : (
          <p className="text-xs text-text-muted">
            Uso pessoal e esporádico — há um limite diário de perguntas.
          </p>
        )}
      </header>

      {/* Insight proativo (Fase 5): determinístico, aparece acima da conversa ao abrir. */}
      {insight ? (
        <InsightProativo
          texto={insight.texto}
          icone={insight.dados.icone}
          tom={insight.dados.tom}
          acaoChat={insight.acaoChat}
          onDispensar={dispensar}
          onPerguntar={(texto) => void enviar(texto)}
        />
      ) : null}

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

      <MemoriasDialog open={memoriasAberto} onClose={() => setMemoriasAberto(false)} />

      <ConfirmDialog
        open={confirmarApagar}
        onClose={() => setConfirmarApagar(false)}
        onConfirm={() => {
          setConfirmarApagar(false);
          void apagarConversaAtual();
        }}
        titulo="Apagar esta conversa?"
        descricao="Isso remove permanentemente todo o histórico desta conversa com o consultor. Não dá para desfazer."
        confirmLabel="Apagar conversa"
      />
    </div>
  );
}
