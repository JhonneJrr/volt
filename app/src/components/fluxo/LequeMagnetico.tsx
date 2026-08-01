import {
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { Plus } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import {
  anguloDoPonteiro,
  caminhoDoSetor,
  centroDaFatia,
  fatiaSelecionada,
  limitesDaFatia,
} from '../../lib/leque';
import { cn } from '../ui/utils';

export type AcaoLeque = {
  id: string;
  /** Texto lido e exibido. É o nome acessível do destino, e o título do letreiro. */
  rotulo: string;
  /** Segunda linha do letreiro ("abre o formulário de gasto"). */
  dica: string;
  /** Componente do ícone: o Leme o desenha em 22px (anel principal) e 16px (secundário). */
  Icone: LucideIcon;
  onExecutar: () => void;
};

/**
 * ÂNCORA DO DISCO — a conta que não pode divergir da conta da detecção.
 *
 * O SVG é 260×260 com o centro em (216, 216). Posicionado com `right: 0` e
 * `bottom: calc(5rem + env(safe-area-inset-bottom))`:
 *   centro, da direita = 260 − 216 = 44px  → e o FAB: right-4 (16) + 28 = 44px ✓
 *   centro, da base    = 5rem + safe + (260 − 216) = 80 + 44 = 124px + safe
 *                        e o FAB: 6rem + safe + 28 = 96 + 28 = 124px + safe ✓
 * Se as duas contas divergirem, o usuário mira numa fatia e dispara outra.
 */
const LADO_LEME = 260;
const CENTRO_LEME = 216;

/** Anel principal: fatias grandes, só de ícone. */
const R1_PRINCIPAL = 64;
const R2_PRINCIPAL = 170;
const R_ICONE_PRINCIPAL = 118;
const TAMANHO_ICONE_PRINCIPAL = 22;

/** Anel secundário: faixa externa fina, revelada por permanência. */
const R1_SECUNDARIO = 176;
const R2_SECUNDARIO = 204;
const R_ICONE_SECUNDARIO = 190;
const TAMANHO_ICONE_SECUNDARIO = 16;

/** Meio do vão entre os anéis (170 e 176): daqui para fora a mira é do externo. */
const LIMITE_ENTRE_ANEIS = 173;

/** Deslocamento mínimo para o gesto virar "arrastar" em vez de "tocar". */
const LIMIAR_ARRASTO = 12;
/** Permanência (ms) que revela o anel secundário. Só afeta quem procura mais opções. */
const MS_ANEL_SECUNDARIO = 350;
/**
 * Janela (ms) em que o `click` de compatibilidade do toque ainda pode chegar.
 * No Chrome do Android ele vem quase junto do `pointerup`; a folga é para o
 * caso de o navegador atrasar, e o escudo se desarma sozinho ao expirar para
 * nunca engolir um clique legítimo posterior.
 */
const MS_ESCUDO_CLIQUE = 400;
/**
 * Janela (ms) do toque duplo na ação padrão: o toque-seco espera por um
 * segundo toque antes de disparar `acao.onExecutar()`; dentro da janela,
 * dispara `aoToqueDuplo` em vez disso. Arrasto e teclado nunca esperam.
 */
const MS_TOQUE_DUPLO = 300;

type Mira = { anel: 'principal' | 'secundario'; indice: number };

/**
 * Escudo contra o "clique fantasma" — estado de MÓDULO, de propósito.
 *
 * `preventDefault()` no `pointerdown` suprime os eventos de mouse de
 * compatibilidade, mas a spec de Pointer Events EXCLUI `click` dessa supressão.
 * O `click` do ponteiro é despachado depois do `pointerup` e seu alvo é
 * decidido por hit-test na posição do dedo NO MOMENTO do despacho — quando o
 * diálogo que acabamos de abrir já montou debaixo do dedo. Medido: um toque no
 * FAB dispara `click detail=1` com alvo `<input type=date>`, e o Android abre o
 * calendário. O escudo intercepta esse clique na fase de CAPTURA do `document`,
 * antes da delegação do React (que escuta no container da raiz, mais abaixo na
 * árvore), e o descarta.
 *
 * Por que fora do componente: toda `acaoRemota` NAVEGA, e a navegação desmonta
 * o leque de origem. Enquanto este estado morava em `useRef`, o cleanup de
 * desmontagem removia o ouvinte — e o fantasma chegava desprotegido na página
 * de destino, que acabara de montar um diálogo por `useAberturaPorRota`. Ou
 * seja: a proteção dependia de o `click` vencer uma corrida contra o commit do
 * React. Medido no Chromium: escudo armado em t=230ms, desmonte em t=287ms,
 * clique em t=382ms passando direto. No escopo do módulo o escudo sobrevive ao
 * desmonte, e quem garante a limpeza é o próprio timeout de
 * `MS_ESCUDO_CLIQUE` — que não depende de componente nenhum estar montado.
 *
 * É seguro haver um só par por documento: existe no máximo um gesto de leque
 * em andamento (o `pointerup` de um gesto sempre precede o `pointerdown` do
 * seguinte), e `armarEscudo` desarma antes de armar.
 */
let escudoAtivo: ((evento: MouseEvent) => void) | null = null;
let timerEscudo: number | null = null;

function desarmarEscudo() {
  if (escudoAtivo !== null) {
    document.removeEventListener('click', escudoAtivo, true);
    escudoAtivo = null;
  }
  if (timerEscudo !== null) {
    window.clearTimeout(timerEscudo);
    timerEscudo = null;
  }
}

/**
 * Arma o escudo para o próximo `click`.
 *
 * Só é chamado no caminho de PONTEIRO: teclado e leitor de tela ativam via
 * `click` com `detail === 0` sem nenhum `pointerup`, então nunca encostam nele.
 */
function armarEscudo() {
  desarmarEscudo();
  const engolir = (evento: MouseEvent) => {
    // Cliques sintéticos (input.click() da câmera da nota) não são o clique
    // fantasma que este escudo existe para matar — o fantasma do navegador é
    // isTrusted; o programático nunca é. Deixar passar SEM desarmar.
    //
    // SEM `once` aqui, de propósito: `once: true` remove o listener ANTES de
    // invocar o callback, então o `return` da guarda acima NÃO impede o
    // consumo — o clique sintético da câmera "queimaria" o escudo mesmo sem
    // ser o fantasma, e o clique fantasma CONFIÁVEL do mesmo gesto (que ainda
    // está por vir, ex.: o do segundo toque no toque duplo, depois do
    // `.click()` síncrono que abre a câmera) passaria desprotegido. Quem faz
    // o papel do `once` agora é a chamada explícita a `desarmarEscudo()`
    // abaixo — só roda quando o clique É de fato o fantasma (isTrusted), e é
    // exatamente por isso que o desarme fica condicionado à confiança do
    // evento, e não automático.
    if (!evento.isTrusted) return;
    evento.preventDefault();
    evento.stopPropagation();
    desarmarEscudo();
  };
  escudoAtivo = engolir;
  document.addEventListener('click', engolir, { capture: true });
  timerEscudo = window.setTimeout(desarmarEscudo, MS_ESCUDO_CLIQUE);
}

/**
 * Uma fatia do Leme: o setor sólido + o ícone no meio dele.
 *
 * Nada aqui é interativo (`pointer-events: none` vem do contêiner): o setor
 * DESENHADO é exatamente o setor que `fatiaSelecionada` escolhe, e a seleção é
 * só por ÂNGULO a partir do centro do FAB. Ver §4.4.2 do spec.
 */
function FatiaLeme({
  acao,
  indice,
  total,
  r1,
  r2,
  raioIcone,
  tamanhoIcone,
  ativa,
}: {
  acao: AcaoLeque;
  indice: number;
  total: number;
  r1: number;
  r2: number;
  raioIcone: number;
  tamanhoIcone: number;
  ativa: boolean;
}) {
  const { inicio, fim } = limitesDaFatia(indice, total);
  const centro = centroDaFatia(indice, total, raioIcone);
  const meio = tamanhoIcone / 2;
  return (
    <g style={{ color: ativa ? 'var(--accent-contrast)' : 'var(--text-primary)' }}>
      <path
        d={caminhoDoSetor(r1, r2, inicio, fim, CENTRO_LEME, CENTRO_LEME)}
        fill={ativa ? 'var(--accent-strong)' : 'var(--glass-bg-strong)'}
        stroke="var(--glass-border-strong)"
        strokeWidth={1}
        className="transition-[fill] duration-[var(--duration-fast)] ease-glass motion-reduce:transition-none"
      />
      <g
        transform={`translate(${CENTRO_LEME + centro.x - meio} ${CENTRO_LEME + centro.y - meio})`}
      >
        <acao.Icone size={tamanhoIcone} strokeWidth={2} aria-hidden />
      </g>
    </g>
  );
}

/**
 * O Leque Magnético: um controle, três gestos, sem temporizador no caminho comum.
 *
 * - Toque seco → dispara a ação padrão (a primeira de `acoes`).
 * - Arrastar → seleciona pelo ÂNGULO do setor sob o polegar (não pela distância
 *   dentro do anel; a distância só escolhe QUAL anel) e
 *   dispara ao soltar; soltar fora do arco cancela.
 * - Segurar parado → revela `acoesSecundarias` num anel externo. Soltar sem ter
 *   arrastado, com o anel aberto, CANCELA — quem segurou estava explorando
 *   opções, não pedindo a ação padrão.
 *
 * Acessibilidade: o botão também responde a teclado e leitor de tela, que
 * ativam sem nenhum evento de ponteiro (ver `aoClicar`) — e por esse caminho
 * disparam SEMPRE a ação padrão, `acoes[0]`. Ou seja: só a ação padrão (índice
 * 0) é alcançável sem gesto por aqui. As demais fatias — inclusive 'Fotografar
 * nota' — são atalhos de GESTO de toque, e o Leme inteiro é `sm:hidden`, então
 * existem só no mobile: o gesto é o ÚNICO caminho para elas por este componente.
 */
export function LequeMagnetico({
  acoes,
  acoesSecundarias = [],
  aoToqueDuplo,
}: {
  acoes: AcaoLeque[];
  acoesSecundarias?: AcaoLeque[];
  aoToqueDuplo?: () => void;
}) {
  const [aberto, definirAberto] = useState(false);
  const [mostrarSecundario, definirMostrarSecundario] = useState(false);
  const [mira, definirMira] = useState<Mira | null>(null);
  // Espelho de EXIBIÇÃO de `arrastou.current`, só para o letreiro: o ref não
  // re-renderiza, e o letreiro precisa distinguir "ainda não arrastou" (promete
  // a ação padrão) de "arrastou para a zona morta / fora do arco" (soltar
  // cancela). A decisão de disparo em `aoSoltar` continua no ref — depender do
  // estado criaria uma corrida entre o `pointerup` e o commit do React.
  const [arrastando, definirArrastando] = useState(false);
  const arrastou = useRef(false);
  const origem = useRef({ x: 0, y: 0 });
  const centro = useRef({ x: 0, y: 0 });
  const timerSecundario = useRef<number | null>(null);
  const timerToqueDuplo = useRef<ReturnType<typeof setTimeout> | null>(null);
  const botao = useRef<HTMLButtonElement>(null);

  // O cross-tab desmonta esta página a qualquer momento (é o próprio botão
  // que navega); sem isto, um gesto em andamento deixa um timeout pendente
  // tentando `setState` num componente já desmontado. O escudo de clique NÃO
  // entra aqui de propósito — ele precisa justamente sobreviver ao desmonte
  // (ver o bloco no escopo do módulo); quem o limpa é o timeout dele.
  useEffect(
    () => () => {
      if (timerSecundario.current !== null) window.clearTimeout(timerSecundario.current);
    },
    [],
  );
  useEffect(
    () => () => {
      if (timerToqueDuplo.current !== null) clearTimeout(timerToqueDuplo.current);
    },
    [],
  );

  function limpar() {
    if (timerSecundario.current !== null) {
      window.clearTimeout(timerSecundario.current);
      timerSecundario.current = null;
    }
    definirAberto(false);
    definirMostrarSecundario(false);
    definirMira(null);
    definirArrastando(false);
    arrastou.current = false;
  }

  function aoPressionar(e: ReactPointerEvent<HTMLButtonElement>) {
    e.preventDefault();
    botao.current?.setPointerCapture(e.pointerId);
    const r = botao.current?.getBoundingClientRect();
    if (r) centro.current = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    origem.current = { x: e.clientX, y: e.clientY };
    arrastou.current = false;
    definirAberto(true);
    if (acoesSecundarias.length > 0) {
      timerSecundario.current = window.setTimeout(() => {
        if (!arrastou.current) definirMostrarSecundario(true);
      }, MS_ANEL_SECUNDARIO);
    }
  }

  function aoMover(e: ReactPointerEvent<HTMLButtonElement>) {
    if (!aberto) return;
    const dx = e.clientX - origem.current.x;
    const dy = e.clientY - origem.current.y;
    if (!arrastou.current && Math.hypot(dx, dy) > LIMIAR_ARRASTO) {
      arrastou.current = true;
      // Um ÚNICO setState por gesto, aqui na travessia do limiar — nunca por
      // quadro de `pointermove` (seria re-render a 60 Hz).
      definirArrastando(true);
    }
    if (!arrastou.current) return;
    const vx = e.clientX - centro.current.x;
    const vy = e.clientY - centro.current.y;
    const distancia = Math.hypot(vx, vy);
    const angulo = anguloDoPonteiro(vx, vy);
    // Escolhe o ANEL pela distância; a fatia, sempre pelo ângulo.
    const noExterno =
      mostrarSecundario && acoesSecundarias.length > 0 && distancia >= LIMITE_ENTRE_ANEIS;
    const lista = noExterno ? acoesSecundarias : acoes;
    const indice = fatiaSelecionada(angulo, distancia, lista.length);
    definirMira(indice === null ? null : { anel: noExterno ? 'secundario' : 'principal', indice });
  }

  function aoSoltar() {
    if (!aberto) return;
    // Antes de QUALQUER coisa: todo fim de gesto por ponteiro gera um `click`
    // de compatibilidade que será hit-testado num layout que este mesmo
    // `pointerup` está prestes a mudar (o diálogo que monta sob o dedo, ou o
    // véu do leque que some). Vale para toque seco e para seleção por
    // arrasto, e também quando o gesto é cancelado — em todos os casos o
    // clique cairia num alvo que o usuário nunca mirou.
    armarEscudo();
    // Segurar parado abriu o anel secundário: soltar SEM ter arrastado é
    // desistência, nunca a ação padrão — senão explorar as opções cria coisa.
    const desistiu = !arrastou.current && mostrarSecundario;
    const alvo: Mira | null = desistiu
      ? null
      : arrastou.current
        ? mira
        : { anel: 'principal', indice: 0 };
    const lista = alvo?.anel === 'secundario' ? acoesSecundarias : acoes;
    const acao = alvo === null ? null : lista[alvo.indice];
    const eraArrasto = arrastou.current; // ANTES do limpar(), que o reseta
    limpar();
    // Toque duplo (só onde a prop existe): o toque-seco na ação padrão espera
    // MS_TOQUE_DUPLO por um segundo toque; o arrasto e o teclado NÃO esperam.
    const foiToqueSeco = alvo !== null && !eraArrasto && alvo.indice === 0 && alvo.anel === 'principal';
    if (aoToqueDuplo && foiToqueSeco) {
      if (timerToqueDuplo.current !== null) {
        clearTimeout(timerToqueDuplo.current);
        timerToqueDuplo.current = null;
        aoToqueDuplo();
        return;
      }
      timerToqueDuplo.current = setTimeout(() => {
        timerToqueDuplo.current = null;
        acao?.onExecutar();
      }, MS_TOQUE_DUPLO);
      return;
    }
    // Caminho não-toque-seco com timer pendente (tap e depois arrasto em
    // <300ms): cancelar o timer para não disparar as DUAS ações.
    if (timerToqueDuplo.current !== null) {
      clearTimeout(timerToqueDuplo.current);
      timerToqueDuplo.current = null;
    }
    acao?.onExecutar();
  }

  function aoClicar(e: ReactMouseEvent<HTMLButtonElement>) {
    // Teclado (Enter/Espaço) e leitores de tela ativam o botão SEM eventos de
    // ponteiro: o navegador dispara `click` com `detail === 0`. Esse é o único
    // caso tratado aqui — no caminho de ponteiro quem dispara é `aoSoltar`, e
    // o `click` que viria depois dele nem chega até aqui (o escudo o descarta
    // na captura do `document`). A guarda continua como segunda linha: se o
    // escudo expirar antes de o clique chegar, `detail >= 1` o barra.
    if (e.detail !== 0) return;
    acoes[0]?.onExecutar();
  }

  // O letreiro nasce já preenchido com a ação padrão no instante em que o leque
  // abre — nunca vazio. Mas `mira === null` promete a ação padrão SÓ enquanto
  // soltar de fato a dispararia: depois do limiar de arrasto (zona morta ou
  // fora do arco) e também com o anel secundário aberto sem arrasto (o caminho
  // `desistiu` de `aoSoltar`), soltar CANCELA — e o letreiro diz isso, em vez
  // de prometer o que não vai disparar. `mostrarSecundario` já é estado, então
  // a troca do letreiro na abertura do anel não custa nenhum setState novo.
  // O tipo é explícito porque o acesso indexado mente sem
  // `noUncheckedIndexedAccess`: com `acoes` vazio (o FAB já se defende disso no
  // `aria-label`), `acaoMirada` é `undefined` e o letreiro simplesmente não abre.
  const listaMirada = mira?.anel === 'secundario' ? acoesSecundarias : acoes;
  const acaoMirada: AcaoLeque | undefined = mira === null ? acoes[0] : listaMirada[mira.indice];
  const cancelando = (arrastando || mostrarSecundario) && mira === null;
  const letreiro = cancelando
    ? { rotulo: 'Solte para cancelar', dica: 'nenhuma ação será disparada' }
    : acaoMirada !== undefined
      ? { rotulo: acaoMirada.rotulo, dica: acaoMirada.dica }
      : null;

  return (
    <>
      {aberto ? (
        <div
          aria-hidden
          className="fixed inset-0 z-40 bg-[rgb(18_16_34/0.38)] backdrop-blur-[3px] sm:hidden"
        />
      ) : null}

      {aberto && letreiro !== null ? (
        <div
          aria-hidden
          data-leme-letreiro
          className={cn(
            'fixed right-4 z-[46] max-w-[min(320px,calc(100vw_-_32px))] sm:hidden',
            'rounded-glass-sm border border-border-glass-strong bg-surface-strong px-4 py-3',
            'text-right shadow-glass backdrop-blur-[16px]',
          )}
          style={{ bottom: 'calc(21.5rem + env(safe-area-inset-bottom))' }}
        >
          {/*
            `aria-hidden` e SEM `aria-live` (o mockup usa `aria-live="polite"`):
            o Leme inteiro é uma camada de ponteiro que leitor de tela não
            alcança, e uma região viva aqui só produziria tempestade de anúncios
            durante o arrasto. O nome de cada ação continua exposto pelo
            `aria-label` do FAB e pelas telas de origem.
          */}
          <p className="num text-xl font-bold leading-tight tracking-tight text-text-primary">
            {letreiro.rotulo}
          </p>
          <p className="mt-0.5 text-[0.72rem] font-semibold text-text-secondary">
            {letreiro.dica}
          </p>
        </div>
      ) : null}

      {aberto ? (
        <div
          aria-hidden
          data-leme
          className="pointer-events-none fixed right-0 z-[45] sm:hidden"
          style={{
            width: `${LADO_LEME}px`,
            height: `${LADO_LEME}px`,
            bottom: 'calc(5rem + env(safe-area-inset-bottom))',
          }}
        >
          <svg viewBox={`0 0 ${LADO_LEME} ${LADO_LEME}`} className="block h-full w-full">
            {acoes.map((acao, i) => (
              <FatiaLeme
                key={acao.id}
                acao={acao}
                indice={i}
                total={acoes.length}
                r1={R1_PRINCIPAL}
                r2={R2_PRINCIPAL}
                raioIcone={R_ICONE_PRINCIPAL}
                tamanhoIcone={TAMANHO_ICONE_PRINCIPAL}
                ativa={mira?.anel === 'principal' && mira.indice === i}
              />
            ))}
            {mostrarSecundario
              ? acoesSecundarias.map((acao, i) => (
                  <FatiaLeme
                    key={acao.id}
                    acao={acao}
                    indice={i}
                    total={acoesSecundarias.length}
                    r1={R1_SECUNDARIO}
                    r2={R2_SECUNDARIO}
                    raioIcone={R_ICONE_SECUNDARIO}
                    tamanhoIcone={TAMANHO_ICONE_SECUNDARIO}
                    ativa={mira?.anel === 'secundario' && mira.indice === i}
                  />
                ))
              : null}
          </svg>
        </div>
      ) : null}

      <button
        ref={botao}
        type="button"
        onPointerDown={aoPressionar}
        onPointerMove={aoMover}
        onPointerUp={aoSoltar}
        onPointerCancel={limpar}
        onClick={aoClicar}
        aria-label={acoes[0]?.rotulo ?? 'Adicionar'}
        className={cn(
          'fixed bottom-[calc(6rem_+_env(safe-area-inset-bottom))] right-4 z-50 flex size-14 touch-none',
          'items-center justify-center rounded-pill bg-accent-strong text-accent-contrast shadow-accent-glow',
          'transition-transform duration-[var(--duration-fast)] ease-glass active:scale-95',
          'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2 sm:hidden',
        )}
      >
        <Plus size={26} strokeWidth={2.5} aria-hidden />
      </button>
    </>
  );
}
