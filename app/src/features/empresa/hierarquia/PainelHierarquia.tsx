/**
 * A região única do painel (spec A4 do plano "Hierarquia A2: painéis e abas
 * somem", Tarefa 2) — cada borda da grade (coluna de setor, placa de cargo,
 * cartão de pessoa) abre ESTE mesmo componente, sempre no mesmo lugar. Ele
 * NÃO SABE o que mostra: recebe `children` e desenha só a moldura —
 * cabeçalho com título genérico (derivado só do `tipo` da seleção, nunca do
 * nome da entidade), botão de fechar, foco preso, `Esc` fecha, foco volta a
 * quem abriu.
 *
 * ── DUAS FORMAS, UM COMPONENTE (spec 2026-09-24-tela-de-cargo-folha §4) ────
 * O CARGO abre numa FOLHA que sobe de baixo — até 1120px de largura (a largura
 * para a qual a proposta B foi desenhada), altura `100svh − 48px`, cantos
 * arredondados só em cima. Setor e pessoa continuam na GAVETA LATERAL de
 * sempre (`max-w-sm` à direita). É um TESTE do dono (decisão D5): escalar a
 * folha para setor/pessoa é trocar `FORMA_DO_TIPO`, e mais nada.
 *
 * O que as duas formas COMPARTILHAM, sem segunda cópia: foco preso, cessão de
 * teclado ao diálogo mais interno (achado I1), `Esc`, clique no véu, trava de
 * rolagem do `body` e o retorno do foco a quem abriu.
 *
 * ⚠️ Desvio de mercado ASSUMIDO pelo dono (spec §2.2): Material e Primer
 * limitam a folha inferior a 640px no desktop. O caminho de volta, se o teste
 * reprovar, é o padrão Primer (folha só abaixo de 1024px, diálogo centrado
 * acima) — e mora inteiro aqui.
 *
 * ── A DESCIDA ──────────────────────────────────────────────────────────────
 * A folha sobe em `--duration-folha` (400ms, `--ease-glass`) e DESCE em
 * `--duration-folha-saida` (200ms, `--ease-saida`) antes de sair do DOM. Para
 * isso, fechar pelos controles DESTE componente (Fechar, `Esc`, véu) passa por
 * `fechar()`, que marca `saindo` e só chama `aoFechar` quando a transição
 * termina — `transitionend`, ou um tempo-limite de segurança. Quando é o PAI
 * que fecha (ex.: `PainelDeCargo` depois de apagar), a folha some na hora
 * (divergência D-P5 do plano). Com `prefers-reduced-motion`, não há descida.
 *
 * ── ONDE O PAINEL LATERAL VIVE — sobreposto, não espremendo a grade ────────
 * `fixed` à direita, por cima da grade (mesmo padrão de `DrawerDetalhes.tsx`),
 * NÃO um painel que reduz a largura da grade: `GradeHierarquia.tsx:84-85` já
 * embrulha a tabela num `overflow-x-auto` com `min-w-[860px]`, e espremer a
 * grade para caber ~380px ao lado não evitaria rolagem nenhuma
 * (`grade-hierarquia.spec.ts:172-196`).
 *
 * `prefers-reduced-motion`: a entrada usa `transition-transform` disparada por
 * um `useState` que vira `true` um quadro depois do primeiro paint (uma
 * transition não anima a partir do PRIMEIRO valor renderizado), e
 * `motion-reduce:transition-none` a desliga.
 */
import { useEffect, useRef, useState, type ReactNode, type TransitionEvent } from 'react';
import { X } from 'lucide-react';
import { cn } from '../../../components/ui/utils';
import type { UUID } from '../../../types';

export type SelecaoDoPainel =
  | { tipo: 'setor'; id: UUID }
  | { tipo: 'cargo'; id: UUID }
  | { tipo: 'pessoa'; id: UUID }
  | null;

type TipoDaSelecao = Exclude<SelecaoDoPainel, null>['tipo'];

export type FormaDoPainel = 'folha' | 'lateral';

const ROTULO_DO_TIPO: Record<TipoDaSelecao, string> = {
  setor: 'Setor',
  cargo: 'Cargo',
  pessoa: 'Pessoa',
};

/** Qual forma cada seleção abre — decisão D5 do dono: o teste começa só no cargo. */
const FORMA_DO_TIPO: Record<TipoDaSelecao, FormaDoPainel> = {
  setor: 'lateral',
  cargo: 'folha',
  pessoa: 'lateral',
};

/** Espelho em ms de `--duration-folha-saida` (`index.css`). Se o token mudar,
 *  mude aqui — o tempo-limite da descida depende dele. */
const DURACAO_SAIDA_MS = 200;
/** Folga do tempo-limite sobre a duração: o `transitionend` costuma chegar
 *  antes; este é só o seguro para quando ele não chega. */
const FOLGA_SAIDA_MS = 100;

export interface PainelHierarquiaProps {
  selecao: SelecaoDoPainel;
  aoFechar: () => void;
  children: ReactNode;
}

const FOCAVEIS = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

function prefereMenosMovimento(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Termina a descida UMA vez só — o `transitionend` e o tempo-limite podem
 *  chegar os dois. */
function concluirSaida(saindoRef: { current: boolean }, aoFecharRef: { current: () => void }) {
  if (!saindoRef.current) return;
  saindoRef.current = false;
  aoFecharRef.current();
}

export function PainelHierarquia({ selecao, aoFechar, children }: PainelHierarquiaProps) {
  const painelRef = useRef<HTMLDivElement>(null);
  const aberto = selecao !== null;
  const forma: FormaDoPainel = selecao === null ? 'lateral' : FORMA_DO_TIPO[selecao.tipo];
  const folha = forma === 'folha';

  // `aoFechar` é redefinida a cada render do pai — guardar num ref permite que
  // os efeitos abaixo dependam só de `aberto`.
  const aoFecharRef = useRef(aoFechar);
  aoFecharRef.current = aoFechar;

  const [entrouNaTela, setEntrouNaTela] = useState(false);
  useEffect(() => {
    if (!aberto) {
      setEntrouNaTela(false);
      return;
    }
    const quadro = requestAnimationFrame(() => setEntrouNaTela(true));
    return () => cancelAnimationFrame(quadro);
  }, [aberto]);

  // A descida. `saindoRef` é a trava contra o segundo `Esc`/clique; o estado
  // `saindo` é o que o CSS lê.
  const [saindo, setSaindo] = useState(false);
  const saindoRef = useRef(false);
  useEffect(() => {
    if (aberto) return;
    saindoRef.current = false;
    setSaindo(false);
  }, [aberto]);

  useEffect(() => {
    if (!saindo) return;
    const limite = window.setTimeout(
      () => concluirSaida(saindoRef, aoFecharRef),
      DURACAO_SAIDA_MS + FOLGA_SAIDA_MS,
    );
    return () => window.clearTimeout(limite);
  }, [saindo]);

  function fechar() {
    if (forma !== 'folha' || prefereMenosMovimento()) {
      aoFecharRef.current();
      return;
    }
    if (saindoRef.current) return;
    saindoRef.current = true;
    setSaindo(true);
  }
  const fecharRef = useRef(fechar);
  fecharRef.current = fechar;

  function aoTerminarTransicao(evento: TransitionEvent<HTMLDivElement>) {
    if (evento.target !== evento.currentTarget) return;
    if (evento.propertyName !== 'translate' && evento.propertyName !== 'transform') return;
    concluirSaida(saindoRef, aoFecharRef);
  }

  useEffect(() => {
    if (!aberto) return;

    const anteriormenteFocado = document.activeElement as HTMLElement | null;
    const body = document.body;
    const overflowAnterior = body.style.overflow;
    body.style.overflow = 'hidden';

    const painel = painelRef.current;
    const primeiro = painel?.querySelector<HTMLElement>(FOCAVEIS);
    primeiro?.focus();

    function aoTeclar(evento: KeyboardEvent) {
      // Cede para um diálogo mais interno (achado I1 da revisão da Tarefa 3):
      // `ConfirmDialog` renderiza DENTRO de `painelRef`, com o próprio
      // listener. Se o `role="dialog"` mais profundo do documento não é ESTE
      // painel, só ele decide o que a tecla faz.
      const dialogos = document.querySelectorAll('[role="dialog"]');
      if (dialogos.length > 0 && dialogos[dialogos.length - 1] !== painel) return;

      if (evento.key === 'Escape') {
        evento.preventDefault();
        fecharRef.current();
        return;
      }
      if (evento.key !== 'Tab' || !painel) return;
      const focaveis = Array.from(painel.querySelectorAll<HTMLElement>(FOCAVEIS));
      if (focaveis.length === 0) return;
      const primeiroEl = focaveis[0];
      const ultimoEl = focaveis[focaveis.length - 1];
      const ativo = document.activeElement;
      if (evento.shiftKey && ativo === primeiroEl) {
        evento.preventDefault();
        ultimoEl.focus();
      } else if (!evento.shiftKey && ativo === ultimoEl) {
        evento.preventDefault();
        primeiroEl.focus();
      }
    }

    document.addEventListener('keydown', aoTeclar);
    return () => {
      document.removeEventListener('keydown', aoTeclar);
      body.style.overflow = overflowAnterior;
      // Sem isto, fechar larga o foco solto no `<body>`. `?.focus?.()` porque
      // o elemento pode ter saído do DOM entre abrir e fechar.
      anteriormenteFocado?.focus?.();
    };
  }, [aberto]);

  if (!selecao) return null;

  const titulo = ROTULO_DO_TIPO[selecao.tipo];
  const visivel = entrouNaTela && !saindo;

  return (
    <div
      className={cn('fixed inset-0 z-50 flex', folha ? 'items-end justify-center' : 'justify-end')}
      role="presentation"
    >
      {/* Véu — clique fecha. Na folha, é ele que ocupa a faixa de 48px do topo. */}
      <button
        type="button"
        aria-label={`Fechar painel de ${titulo.toLowerCase()}`}
        tabIndex={-1}
        onClick={fechar}
        className={cn(
          'absolute inset-0 cursor-default bg-[rgb(8_10_20/0.45)] backdrop-blur-sm',
          'transition-opacity ease-glass motion-reduce:transition-none',
          folha && saindo ? 'duration-[var(--duration-folha-saida)]' : 'duration-[var(--duration-slow)]',
          visivel ? 'opacity-100' : 'opacity-0',
        )}
      />
      <div
        ref={painelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="painel-hierarquia-titulo"
        data-painel-hierarquia
        data-forma={forma}
        data-saindo={saindo ? 'true' : undefined}
        onTransitionEnd={aoTerminarTransicao}
        className={cn(
          'relative z-10 flex w-full flex-col',
          'bg-surface-strong shadow-glass-lg backdrop-blur-2xl',
          'transition-transform motion-reduce:transition-none',
          folha
            ? cn(
                'h-[calc(100svh-48px)] max-w-[1120px] overflow-hidden rounded-t-glass border-x border-t border-border-glass',
                saindo ? 'duration-[var(--duration-folha-saida)] ease-saida' : 'duration-[var(--duration-folha)] ease-glass',
                visivel ? 'translate-y-0' : 'translate-y-full',
              )
            : cn(
                'h-full max-w-sm overflow-y-auto border-l border-border-glass',
                'duration-[var(--duration-slow)] ease-glass',
                entrouNaTela ? 'translate-x-0' : 'translate-x-full',
              ),
        )}
      >
        {folha ? (
          // O miolo que ROLA na folha — sem padding próprio no contêiner, para
          // o rodapé `sticky bottom-0` do `EditorDeCargo` encostar na borda de
          // baixo (o padding fica nos filhos, como na forma lateral).
          //
          // `scroll-padding-bottom` (achado da Tarefa 7, piso de UI): o rodapé
          // fixo fica ENCIMA do conteúdo o tempo todo que houver rolagem (é o
          // `bg-surface-strong` dele que existe pra isso, ver o comentário no
          // `EditorDeCargo`) -- sem a reserva, rolar um módulo de baixo para a
          // vista (`scrollIntoView`, inclusive o `Tab` do teclado) para exatamente
          // atrás dos botões, ilegível e sem clique. 11rem cobre o rodapé mais
          // alto possível (Salvar/Duplicar + erro de salvar + Apagar cargo +
          // erro de apagar), medido em ~117px no caso comum.
          //
          // ── A5 (onda final) — o cabeçalho mora AQUI DENTRO, `sticky top-0` ──
          // Antes o cabeçalho ficava FORA do miolo que rola, e na visão
          // só-leitura o único focável era "Fechar": `Tab` nunca chegava ao
          // conteúdo, e as setas não rolavam nada (nenhum ancestral focado
          // rolava). Um cargo com muitos verbos passava da altura do miolo a
          // 1280×720 e ficava inalcançável por teclado. `sticky top-0` com
          // fundo opaco (o mesmo `bg-surface-strong` do painel) e `z-10`
          // mantém o "topo fixo" visual (spec §4.3) mesmo virando o primeiro
          // filho da área de rolagem; `scroll-padding-top` evita que
          // `Shift+Tab` pare um item ATRÁS dele.
          <div
            data-miolo-da-folha
            className="min-h-0 flex-1 overflow-y-auto [scroll-padding-bottom:11rem] [scroll-padding-top:5.5rem]"
          >
            <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-border-glass bg-surface-strong p-5">
              <h2 id="painel-hierarquia-titulo" className="text-lg font-bold text-text-primary">
                {titulo}
              </h2>
              {/* Rótulo em TEXTO, não só ícone (spec A3). */}
              <button
                type="button"
                onClick={fechar}
                className={cn(
                  'flex min-h-11 shrink-0 items-center gap-1.5 rounded-pill px-3 text-sm font-semibold text-text-secondary',
                  'transition-colors duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover hover:text-text-primary',
                  'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
                )}
              >
                <X size={16} strokeWidth={2} aria-hidden />
                Fechar
              </button>
            </div>
            <div className="flex flex-col gap-4 p-5">{children}</div>
          </div>
        ) : (
          <>
            <div className="flex items-start justify-between gap-4 border-b border-border-glass p-5">
              <h2 id="painel-hierarquia-titulo" className="text-lg font-bold text-text-primary">
                {titulo}
              </h2>
              {/* Rótulo em TEXTO, não só ícone (spec A3). */}
              <button
                type="button"
                onClick={fechar}
                className={cn(
                  'flex min-h-11 shrink-0 items-center gap-1.5 rounded-pill px-3 text-sm font-semibold text-text-secondary',
                  'transition-colors duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover hover:text-text-primary',
                  'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
                )}
              >
                <X size={16} strokeWidth={2} aria-hidden />
                Fechar
              </button>
            </div>
            <div className="flex flex-1 flex-col gap-4 p-5">{children}</div>
          </>
        )}
      </div>
    </div>
  );
}
