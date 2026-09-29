import { useEffect, useRef, useState } from 'react';
import { Brain, Download, History, Trash2 } from 'lucide-react';
import { cn } from '../../../components/ui';
import { useEspacoAtivo } from '../../../lib/espacoAtivoContexto';
import { hojeLocalISO } from '../../../lib/format';
import { ConfirmDialog } from '../../gastos/components/ConfirmDialog';
import { useConsultor } from '../useConsultor';
import { useInsightProativo } from '../useInsightProativo';
import { chaveDoDia, rotuloDoDia } from '../datasDoChat';
import { conversaParaMarkdown, baixarArquivo } from '../exportar';
import { Composer } from '../components/Composer';
import { Digitando } from '../components/Digitando';
import { DivisorDeDia } from '../components/DivisorDeDia';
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

type ConsultorPageProps = {
  /**
   * `true` SÓ na rota `/empresa/consultor` (Task 18) — a `AppShellEmpresa`
   * não reserva altura nem dá padding ao `<main>` (cada aba dela cuida do
   * próprio: `OrcamentoPage.tsx:32`, `TitulosPage.tsx:31` e
   * `ConferenciaPage.tsx:22` usam `p-6 lg:p-8`), ao contrário do `AppShell`
   * pessoal, cujo `<main>` já reserva `px-4…lg:px-10` e
   * `pb-[calc(7rem+…)] pt-5…lg:pb-10 lg:pt-8` para a bottom nav FIXA
   * (`AppShell.tsx:212-213`) — daí o `h-[calc(100svh-11rem)]`/`lg:h-[calc(100svh-6rem)]`
   * abaixo, calibrado para ESSA casca.
   *
   * NÃO É `useEspacoAtivo().ehPessoal`: um usuário do app pessoal com 2+
   * espaços pode deixar um espaço de EMPRESA ativo (`EspacosCard`, Ajustes)
   * e continuar navegando em `/consultor` sob a casca PESSOAL — `ehPessoal`
   * ficaria `false`, mas quem envolve a página continua sendo o `AppShell`
   * de sempre, com a bottom nav fixa reservando os mesmos 11rem/6rem. Usar
   * `ehPessoal` aqui removeria essa reserva por engano bem nesse caso — que
   * é exatamente o cenário original da dívida do Consultor (`ROADMAP-EMPRESA.md`,
   * "soma caixa de empresa ao pessoal de quem tiver 2+ espaços"). O sinal
   * certo é ONDE a página está montada (a rota, decidida em `router.tsx`),
   * não QUE DADO ela está lendo — por isso é prop explícita, não contexto.
   */
  naCascaDeEmpresa?: boolean;
};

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
export function ConsultorPage({ naCascaDeEmpresa = false }: ConsultorPageProps) {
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

  // Só para os CHIPS de sugestão (Important 2 da revisão) — diferente de
  // `naCascaDeEmpresa` acima (que é sobre a CASCA que envolve a página).
  // Aqui a pergunta é "de quem são os dados desta conversa", não "onde a
  // página está montada": um usuário do app pessoal com 2+ espaços pode
  // deixar um espaço de empresa ATIVO e abrir `/consultor` sob a casca
  // pessoal — `naCascaDeEmpresa` seria `false` ali, mas os chips ainda
  // devem falar de empresa, porque é disso que os dados tratam.
  const { ehPessoal } = useEspacoAtivo();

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
    <div
      className={cn(
        'flex flex-col gap-3',
        naCascaDeEmpresa
          ? // AppShellEmpresa não reserva chrome nenhum: cada aba dá o próprio
            // padding (mesma convenção de OrcamentoPage/TitulosPage/ConferenciaPage,
            // `p-6 lg:p-8`) e uma altura mínima em vez do calc pessoal (que
            // pressupõe a bottom nav FIXA que esta casca não tem — ver o
            // docblock de `ConsultorPageProps.naCascaDeEmpresa` acima). O
            // `min-h-[60vh]` é o mesmo valor que `EstadoDaSecao`/`EstadoEmConstrucao`
            // já usam dentro desta MESMA casca (`AppShellEmpresa.tsx:90`,
            // `EstadoEmConstrucao.tsx:36`).
            'min-h-[60vh] p-6 lg:p-8'
          : 'h-[calc(100svh-11rem)] lg:h-[calc(100svh-6rem)]',
      )}
    >
      <header className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-3">
          {naCascaDeEmpresa ? (
            <h2 className="text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
              Consultor
            </h2>
          ) : (
            <h1 className="text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
              Consultor
            </h1>
          )}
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
          <TelaInicial onSugestao={enviar} desabilitado={enviando} ehEmpresa={!ehPessoal} />
        ) : (
          <div className="flex flex-col gap-3 pb-2">
            {messages.map((mensagem, indice) => {
              const diaAnterior = indice > 0 ? chaveDoDia(messages[indice - 1].criadoEm) : null;
              const diaAtual = chaveDoDia(mensagem.criadoEm);
              const mostrarDivisor = diaAtual !== diaAnterior;
              return (
                <div key={mensagem.id} className="flex flex-col gap-3">
                  {mostrarDivisor ? <DivisorDeDia rotulo={rotuloDoDia(mensagem.criadoEm)} /> : null}
                  <MensagemBolha
                    mensagem={mensagem}
                    ocupado={enviando}
                    onConfirmarProposta={confirmarProposta}
                    onDescartarProposta={descartarProposta}
                  />
                </div>
              );
            })}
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
