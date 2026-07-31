import type { ReactNode } from 'react';
import { Plus } from 'lucide-react';
import type { NivelAgua } from '../../lib/fluxo';
import { cn } from '../ui/utils';
import { OndasAgua } from './OndasAgua';
import { useRespiro } from './useRespiro';

export type ReservatorioProps = {
  /** Nome da aba, em caixa alta no overline (ex.: "GASTOS"). */
  titulo: string;
  /** Navegação de período (setas + rótulo do mês), à direita do overline. */
  periodo?: ReactNode;
  /** Número principal já formatado (ex.: "R$ 3.221,94"). */
  valor: string;
  /** Linha de variação abaixo do número (ex.: "▲ +19,2% vs junho"). */
  delta?: ReactNode;
  nivel: NivelAgua;
  /** Rótulo escrito do botão. Genérico ("Adicionar"), nunca o nome da entidade. */
  rotuloBotao: string;
  onAdicionar: () => void;
  /** Conteúdo que se recolhe junto no Respiro (chips de período, filtros). */
  children?: ReactNode;
};

/**
 * Altura que o Reservatório ocupa NO FLUXO do documento. É uma CONSTANTE, e
 * isso não é detalhe de estilo — é o que impede o cartão de tremer.
 *
 * 10px (padding-top) + 148px (cartão expandido) + 6px (padding-bottom).
 */
const ALTURA_RESERVADA = 164;

/** Altura fixa do slot `children` quando expandido. */
const ALTURA_CHILDREN = 44;
/** Espaço entre o cartão e o slot `children`. */
const MARGEM_CHILDREN = 10;
/** Reserva total do slot `children` — derivada das partes, nunca um literal. */
const ALTURA_RESERVADA_CHILDREN = ALTURA_CHILDREN + MARGEM_CHILDREN;

/**
 * O Reservatório: cabeçalho-cartão contendo água cujo NÍVEL é dado real.
 *
 * Ao rolar, ele não some — se transforma: o próprio cartão se estica até as
 * bordas da tela e vira a barra do topo (sem nenhuma camada de vidro fosco
 * atrás; é o cartão que cobre a faixa inteira). A água continua visível na
 * barra compacta, então o nível nunca deixa de ser legível.
 *
 * ## Por que o wrapper tem altura FIXA (e o cartão, não)
 *
 * O Respiro é um laço de realimentação em potencial: o wrapper é `sticky`, ou
 * seja, continua ocupando espaço no fluxo. Se a altura desse espaço variasse
 * com `p`, encolher o cartão encurtaria o DOCUMENTO — e o `overflow-anchor`
 * do Chrome (ligado por padrão) devolve toda variação de altura acima da
 * âncora como variação de `window.scrollY`, que é justamente a entrada de
 * `useRespiro`. O ganho do laço era 116px de documento por 110px de rolagem
 * (`CURSO`): 1,055 — maior que 1 e com sinal invertido, ou seja, um ciclo
 * limite que nunca amortece. Media-se, no Chromium, oscilação perpétua entre
 * `scrollY` 55↔113 com o cartão pulando 48↔98px.
 *
 * Travar a altura do wrapper zera a derivada `∂documento/∂p` e, com ela, o
 * ganho do laço: o cartão compacta VISUALMENTE dentro de uma caixa que o
 * documento enxerga como imóvel. Reduzir o encolhimento para menos de 110px
 * também tiraria o ganho de 1, mas só trocaria a oscilação eterna por uma
 * oscilação amortecida — continuaria tremendo, só que menos. Por isso a
 * altura é constante, não "menor".
 *
 * Consequência: quando compacto, a parte de baixo do wrapper fica transparente
 * sobre o conteúdo. Daí o `pointer-events-none` no wrapper (e `auto` no cartão
 * e no slot `children`) — sem isso a faixa invisível engoliria os cliques da
 * lista.
 */
export function Reservatorio({
  titulo,
  periodo,
  valor,
  delta,
  nivel,
  rotuloBotao,
  onAdicionar,
  children,
}: ReservatorioProps) {
  const { progresso: p } = useRespiro();

  return (
    <div
      className="pointer-events-none sticky z-20 top-[57px] lg:top-0 -mx-4 sm:-mx-6 lg:-mx-10"
      style={{
        // `box-sizing: border-box` (preflight do Tailwind) garante que o
        // padding animado abaixo caiba DENTRO desta altura: o total no fluxo
        // não se mexe, por mais que `p` ande.
        height: `${ALTURA_RESERVADA + (children ? ALTURA_RESERVADA_CHILDREN : 0)}px`,
        padding: `${10 - p * 10}px ${16 - p * 16}px ${6 - p * 6}px`,
      }}
    >
      <div
        data-testid="reservatorio"
        className="pointer-events-auto relative overflow-hidden border border-border-glass bg-surface-strong shadow-glass backdrop-blur-[20px]"
        style={{
          height: `${148 - p * 100}px`,
          borderRadius: `${20 - p * 20}px ${20 - p * 20}px ${20 - p * 2}px ${20 - p * 2}px`,
        }}
      >
        <OndasAgua nivel={nivel} />

        {/*
          O único h1 da página não pode viver dentro de um bloco que vira
          `inert`/`aria-hidden` ao rolar (ver abaixo) — senão a página fica
          sem heading na árvore de acessibilidade assim que o Respiro encolhe.
          Este é IRMÃO dos blocos expandido/compacto: sempre presente,
          visualmente oculto (`sr-only`), nome acessível estável.
        */}
        <h1 className="sr-only">{titulo}</h1>

        {/* Estado expandido */}
        <div
          className="relative z-[3] p-3.5"
          style={{ opacity: 1 - Math.min(1, p * 1.6) }}
          aria-hidden={p > 0.6}
          inert={p > 0.6}
        >
          <div className="flex items-center justify-between text-[0.6rem] font-extrabold tracking-[0.14em] text-text-muted">
            {/* Rebaixado de h1 a span: o heading real, sempre acessível, é o
                sr-only acima — dois h1 fariam `getByRole('heading')` falhar
                em modo estrito. */}
            <span className="text-[0.6rem] font-extrabold tracking-[0.14em] text-text-muted">
              {titulo}
            </span>
            {periodo}
          </div>
          <p className="num mt-1 text-[1.75rem] font-bold leading-none tracking-tight text-text-primary">
            {valor}
          </p>
          {delta ? <div className="mt-1 text-[0.6rem] font-extrabold">{delta}</div> : null}
        </div>

        {/*
          Rótulo do nível — sobre a água, sempre escrito (cor não informa sozinha).

          A PLACA por trás não é enfeite: medido no tema claro, branco sobre a
          água do Reservatório (`--agua-1` 0.62 sobre o vidro forte sobre o céu
          da Maré) dá ≈2,4:1 e `text-shadow` não conserta — reprova AA por larga
          margem. Com esta placa de `rgb(23 26 45 / 0.55)` o par vai a ≈6,8:1,
          preservando o branco sobre água que o mockup mostra. É o mesmo remédio
          que o spec §4.3 já escolheu para a pílula do total do dia.
        */}
        {/*
          `max-w-[calc(100%-140px)]`: o botão "Adicionar" é `absolute right-2.5`
          com `z-[6]`, MAIOR que o `z-[3]` daqui — então, sem teto de largura, o
          rótulo passa por baixo dele e o texto some cortado. Foi o que aconteceu
          em aparelho real (Galaxy A57, 2026-07-31): "Defina orçamentos para
          acompanhar o níve|". Os 140px reservam os ~10px da borda direita mais a
          largura do botão expandido; o texto quebra em duas linhas quando não
          couber, e a pílula continua se ajustando ao conteúdo nos rótulos curtos.
          Duas linhas não ameaçam a invariante de altura: este `<p>` é `absolute`,
          logo não contribui para o fluxo.
        */}
        <p
          data-rotulo-nivel
          className="absolute bottom-2 left-3.5 z-[3] max-w-[calc(100%-140px)] rounded-pill px-2 py-0.5 text-[0.625rem] font-extrabold leading-tight"
          style={{
            color: 'var(--agua-rotulo)',
            textShadow: 'var(--agua-rotulo-sombra)',
            backgroundColor: 'rgb(23 26 45 / 0.55)',
            opacity: 1 - Math.min(1, p * 1.6),
          }}
          aria-hidden={p > 0.6}
        >
          {nivel.rotulo}
        </p>

        {/* Estado compacto */}
        <div
          className="pointer-events-none absolute inset-0 z-[4] flex items-center gap-2 pl-4"
          style={{
            opacity: Math.max(0, p * 1.8 - 0.8),
            color: 'var(--agua-rotulo)',
            textShadow: 'var(--agua-rotulo-sombra)',
            // Reserva o espaço do botão encolhido (right-2.5 = 10px + largura
            // dinâmica dele + respiro de 8px) — sem isso, o VALOR (à direita,
            // por `ml-auto`) fica por baixo do botão no fim da transição
            // (achado da Tarefa 11, pendência deixada pela Tarefa 4).
            paddingRight: `${10 + (108 - p * 78) + 8}px`,
          }}
          aria-hidden={p <= 0.6}
        >
          <span className="text-[0.625rem] font-extrabold tracking-[0.08em]">{titulo}</span>
          <span className="min-w-0 flex-1 truncate text-[0.62rem] font-bold opacity-90">{nivel.rotulo}</span>
          <span className="ml-auto font-display text-sm font-bold tabular-nums">{valor}</span>
        </div>

        {/* Botão com RÓTULO ESCRITO — encolhe para círculo, nome acessível estável */}
        <button
          type="button"
          onClick={onAdicionar}
          aria-label={rotuloBotao}
          className={cn(
            'absolute bottom-2.5 right-2.5 z-[6] flex items-center justify-center gap-1.5 overflow-hidden',
            'whitespace-nowrap rounded-pill bg-accent-strong text-accent-contrast shadow-accent-glow',
            'transition-transform duration-[var(--duration-fast)] ease-glass active:scale-90',
            'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
          )}
          style={{ height: `${38 - p * 8}px`, width: `${108 - p * 78}px`, bottom: `${10 - p * 3}px` }}
        >
          <Plus size={16} strokeWidth={2.75} aria-hidden className="shrink-0" />
          <span
            className="text-[0.72rem] font-extrabold"
            style={{ opacity: 1 - Math.min(1, p * 2.2) }}
          >
            {rotuloBotao}
          </span>
        </button>
      </div>

      {children ? (
        <div
          className="overflow-hidden"
          style={{
            opacity: 1 - Math.min(1, p * 1.8),
            // Altura FIXA (não `max-height`): é o que torna
            // `ALTURA_RESERVADA_CHILDREN` uma constante exata — com um teto
            // elástico, um filho mais baixo faria a reserva sobrar.
            height: `${ALTURA_CHILDREN - p * ALTURA_CHILDREN}px`,
            marginTop: `${MARGEM_CHILDREN - p * MARGEM_CHILDREN}px`,
            pointerEvents: p > 0.5 ? 'none' : 'auto',
          }}
          inert={p > 0.5}
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}
