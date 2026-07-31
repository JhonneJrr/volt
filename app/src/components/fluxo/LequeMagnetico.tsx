import {
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { Plus } from 'lucide-react';
import { anguloDoPonteiro, centroDaFatia, fatiaSelecionada } from '../../lib/leque';
import { cn } from '../ui/utils';

export type AcaoLeque = {
  id: string;
  /** Texto lido e exibido. É o nome acessível do destino. */
  rotulo: string;
  icone: ReactNode;
  onExecutar: () => void;
};

/** Raio do anel principal, em px — alcance confortável do polegar. */
const RAIO = 104;
/** Raio do anel secundário: por FORA do principal, como pede o spec §2.2. */
const RAIO_SECUNDARIO = 168;
/** A partir desta distância a mira passa a valer para o anel de fora. */
const LIMITE_ENTRE_ANEIS = 140;
/** Metade do lado da bolha (`size-11` = 44px). */
const RAIO_BOLHA = 22;
/** Centro do FAB medido da DIREITA: `right-4` (16px) + metade do `size-14` (28px). */
const CENTRO_DIREITA = 44;
/** Parte em px do centro do FAB medido da BASE (o resto é `6rem` + safe-area). */
const CENTRO_BASE_PX = 28;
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
    evento.preventDefault();
    evento.stopPropagation();
    desarmarEscudo();
  };
  escudoAtivo = engolir;
  document.addEventListener('click', engolir, { capture: true, once: true });
  timerEscudo = window.setTimeout(desarmarEscudo, MS_ESCUDO_CLIQUE);
}

/**
 * Uma bolha do leque.
 *
 * A âncora é derivada do CENTRO REAL do FAB — que é o mesmo ponto que
 * `getBoundingClientRect()` devolve para a detecção por ângulo. Se as duas
 * contas divergirem, o usuário mira numa bolha e seleciona outra.
 *
 * centro do FAB, da direita = 16px (right-4) + 28px (metade do size-14) = 44px
 * centro do FAB, da base    = 6rem + env(safe-area-inset-bottom) + 28px
 * borda da bolha = centro do FAB + deslocamento − 22px (metade do size-11)
 */
function BolhaLeque({
  acao,
  pos,
  ativa,
}: {
  acao: AcaoLeque;
  pos: { x: number; y: number };
  ativa: boolean;
}) {
  return (
    <div
      aria-hidden
      className={cn(
        'fixed z-[45] flex size-11 items-center justify-center rounded-pill border sm:hidden',
        'transition-transform duration-[var(--duration-base)] ease-glass motion-reduce:transition-none',
        ativa
          ? 'border-transparent bg-accent-strong text-accent-contrast'
          : 'border-border-glass bg-surface-strong text-text-primary',
      )}
      style={{
        right: `calc(${CENTRO_DIREITA - RAIO_BOLHA}px + ${-pos.x}px)`,
        bottom: `calc(6rem + env(safe-area-inset-bottom) + ${CENTRO_BASE_PX - RAIO_BOLHA}px + ${-pos.y}px)`,
        transform: ativa ? 'scale(1.3)' : 'scale(1)',
        boxShadow: ativa ? 'var(--accent-glow)' : 'var(--glass-shadow-sm)',
      }}
    >
      {acao.icone}
      <span
        className={cn(
          'pointer-events-none absolute bottom-full mb-1.5 whitespace-nowrap rounded-pill px-2 py-1',
          'bg-[rgb(30_28_52/0.94)] text-[0.62rem] font-bold text-white',
        )}
        style={{ fontSize: ativa ? '0.72rem' : '0.62rem' }}
      >
        {acao.rotulo}
      </span>
    </div>
  );
}

/**
 * O Leque Magnético: um controle, três gestos, sem temporizador no caminho comum.
 *
 * - Toque seco → dispara a ação padrão (a primeira de `acoes`).
 * - Arrastar → seleciona pelo ÂNGULO (não pela distância dentro do anel) e
 *   dispara ao soltar; soltar fora do arco cancela.
 * - Segurar parado → revela `acoesSecundarias` num anel externo. Soltar sem ter
 *   arrastado, com o anel aberto, CANCELA — quem segurou estava explorando
 *   opções, não pedindo a ação padrão.
 *
 * Acessibilidade: o botão também responde a teclado e leitor de tela, que
 * ativam sem nenhum evento de ponteiro (ver `aoClicar`). Além disso, toda ação
 * daqui é alcançável sem gesto — pelo botão do Reservatório ou pela tela de
 * origem. O gesto é atalho, nunca requisito.
 */
export function LequeMagnetico({
  acoes,
  acoesSecundarias = [],
}: {
  acoes: AcaoLeque[];
  acoesSecundarias?: AcaoLeque[];
}) {
  const [aberto, definirAberto] = useState(false);
  const [mostrarSecundario, definirMostrarSecundario] = useState(false);
  const [mira, definirMira] = useState<Mira | null>(null);
  const arrastou = useRef(false);
  const origem = useRef({ x: 0, y: 0 });
  const centro = useRef({ x: 0, y: 0 });
  const timerSecundario = useRef<number | null>(null);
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

  function limpar() {
    if (timerSecundario.current !== null) {
      window.clearTimeout(timerSecundario.current);
      timerSecundario.current = null;
    }
    definirAberto(false);
    definirMostrarSecundario(false);
    definirMira(null);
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
    if (!arrastou.current && Math.hypot(dx, dy) > LIMIAR_ARRASTO) arrastou.current = true;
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
    limpar();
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

  return (
    <>
      {aberto ? (
        <div
          aria-hidden
          className="fixed inset-0 z-40 bg-[rgb(18_16_34/0.38)] backdrop-blur-[3px] sm:hidden"
        />
      ) : null}

      {aberto
        ? acoes.map((acao, i) => (
            <BolhaLeque
              key={acao.id}
              acao={acao}
              pos={centroDaFatia(i, acoes.length, RAIO)}
              ativa={mira?.anel === 'principal' && mira.indice === i}
            />
          ))
        : null}

      {aberto && mostrarSecundario
        ? acoesSecundarias.map((acao, i) => (
            <BolhaLeque
              key={acao.id}
              acao={acao}
              pos={centroDaFatia(i, acoesSecundarias.length, RAIO_SECUNDARIO)}
              ativa={mira?.anel === 'secundario' && mira.indice === i}
            />
          ))
        : null}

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
