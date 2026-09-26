import { useId, useMemo, useState } from 'react';
import { montarSerieDoRio, type PontoMensal } from '../../../../lib/agregacao';
import { formatBRL, formatBRLCompacto } from '../../../../lib/format';
import { ChartTooltipRow, ChartTooltipShell } from '../../../../components/charts/ChartTooltip';

export interface RioFluxoProps {
  serie: PontoMensal[];
  /**
   * Task 7 (forecast aritmético): saldo projetado do MESMO mês do último
   * ponto de `serie` (não um mês novo) -- `entradas`/`saidas` somadas pelo
   * `projecaoFimDoMes` (`lib/agregacao.ts`). Quando presente, desenha um 7º
   * "mês" tracejado que estende o rio -- rótulo em itálico, mesmo nome do
   * mês, para deixar claro que é o MESMO período, só que ainda não fechado.
   * AUSENTE (o padrão): geometria idêntica à de antes desta task -- é o que
   * os specs existentes deste componente provam, sem precisar de edição.
   */
  projecao?: { entradas: number; saidas: number };
}

/* ── geometria fixa do "rio", em unidades do viewBox (portada de
   `desenharRio`, protótipo v4 -- ver .superpowers/brainstorm/prototipo-funcional/index.html) ── */
const W = 760;
const H = 230;
const BASE = 128; // linha de base (saldo zero) -- entrada sobe, saída desce
const MARGEM_ESQ = 52;
const MARGEM_DIR = 8;
const TOPO_MIN = 18; // menor y permitido para o pico de entradas
const RODAPE_MIN = 28; // espaço reservado embaixo p/ rótulo do mês

type Ponto = [number, number];

/** Caminho suavizado por curvas de Bézier -- mesma fórmula do protótipo (`smooth`). */
function suavizar(pts: Ponto[]): string {
  return pts
    .map((p, i) =>
      i === 0
        ? `M${p[0]},${p[1]}`
        : `C${(pts[i - 1]![0] + p[0]) / 2},${pts[i - 1]![1]} ${(pts[i - 1]![0] + p[0]) / 2},${p[1]} ${p[0]},${p[1]}`,
    )
    .join(' ');
}

/** Um "degrau" arredondado (1/2/5 × potência de 10) para as linhas de grade. */
function passoAgradavel(valor: number): number {
  const bruto = valor / 2.4;
  const potencia = 10 ** Math.floor(Math.log10(bruto || 1));
  const normalizado = bruto / potencia;
  const passo = normalizado <= 1 ? 1 : normalizado <= 2 ? 2 : normalizado <= 5 ? 5 : 10;
  return passo * potencia;
}

/**
 * "RioFluxo" -- o gráfico "borboleta" do fluxo de caixa mensal (hero visual do
 * painel da empresa, Task 7): entradas sobem acima da linha de base, saídas
 * descem abaixo, com hachura diagonal no preenchimento e uma linha pontilhada
 * de saldo atravessando os dois. Porta a geometria, a suavização de curva e a
 * hachura de `desenharRio` (protótipo v4, aprovado 10/10 pelo dono) -- só as
 * CORES vêm dos tokens reais do app (`--color-accent`/`--color-negative`), não
 * dos `--indigo`/`--pink` que existem só no protótipo solto.
 *
 * Sem lib de gráfico: SVG puro, escala calculada do valor máximo da série (não
 * um fator fixo como no protótipo, que assumia a faixa de dados dele).
 *
 * Acessibilidade: `role="img"` com `aria-label` descritivo cobre o que a forma
 * do rio comunica; uma tabela `sr-only` (como em `FluxoMensal`) dá ao leitor de
 * tela os valores exatos mês a mês, já que o tooltip em hover é só do mouse.
 */
export function RioFluxo({ serie, projecao }: RioFluxoProps) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  const reduceMotion =
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // AUSENTE `projecao` => `serieRender` É o mesmo array `serie` de sempre --
  // nenhuma linha abaixo muda de valor, é o que garante o SVG idêntico.
  const serieRender: PontoMensal[] = montarSerieDoRio(serie, projecao ?? null);
  const emProjecao = serieRender !== serie;
  const idxProjecao = serieRender.length - 1;

  const n = serieRender.length;
  const espacamento = n > 1 ? (W - MARGEM_ESQ - MARGEM_DIR) / (n - 1) : 0;
  const X = (i: number) => MARGEM_ESQ + i * espacamento;

  const { pe, ps, net, gridlines, hatchOpacity } = useMemo(() => {
    const valorMax = Math.max(1, ...serieRender.flatMap((p) => [p.entradas, p.saidas]));
    const maxAltura = BASE - TOPO_MIN;
    const maxProfundidade = H - RODAPE_MIN - BASE;
    // 15% de folga acima do maior valor, para o pico não colar no topo/rodapé.
    const escala = Math.min(maxAltura, maxProfundidade) / (valorMax * 1.15);

    const pe: Ponto[] = serieRender.map((p, i) => [X(i), BASE - p.entradas * escala]);
    const ps: Ponto[] = serieRender.map((p, i) => [X(i), BASE + p.saidas * escala]);
    const net: Ponto[] = serieRender.map((p, i) => [X(i), BASE - (p.entradas - p.saidas) * escala]);

    const passo = passoAgradavel(valorMax);
    const gridlines = [passo, passo * 2].flatMap((tick) => [
      { y: BASE - tick * escala, rotulo: `+${formatBRLCompacto(tick)}` },
      { y: BASE + tick * escala, rotulo: `-${formatBRLCompacto(tick)}` },
    ]);

    return { pe, ps, net, gridlines, hatchOpacity: 0.14 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serieRender, espacamento]);

  if (serie.length === 0) {
    return (
      <div className="flex min-h-[180px] flex-col items-center justify-center gap-2 text-center">
        <p className="text-sm font-medium text-text-primary">Sem período para desenhar o rio</p>
        <p className="text-xs text-text-muted">A série mensal veio vazia.</p>
      </div>
    );
  }

  const areaE = `${suavizar(pe)} L${X(n - 1)},${BASE} L${X(0)},${BASE} Z`;
  const areaS = `${suavizar(ps)} L${X(n - 1)},${BASE} L${X(0)},${BASE} Z`;

  // Linhas de entrada/saída/saldo: quando há projeção, o ÚLTIMO trecho (do
  // penúltimo ao 7º ponto) sai num `<path>` separado e tracejado -- o resto
  // (`*Reais`) é IDÊNTICO ao `d={suavizar(pe)}` de sempre. Sem `projecao`,
  // `*Reais` é a lista inteira e `*Proj` fica vazia: zero diferença no SVG.
  const peReais = emProjecao ? pe.slice(0, -1) : pe;
  const peProj = emProjecao ? pe.slice(-2) : [];
  const psReais = emProjecao ? ps.slice(0, -1) : ps;
  const psProj = emProjecao ? ps.slice(-2) : [];
  const netReais = emProjecao ? net.slice(0, -1) : net;
  const netProj = emProjecao ? net.slice(-2) : [];

  const primeiroRotulo = serieRender[0]?.rotulo ?? '';
  const ultimoRotulo = serieRender.at(-1)?.rotulo ?? '';
  const ariaLabel = `Fluxo de caixa mensal: entradas e saídas de ${primeiroRotulo} a ${ultimoRotulo}, com a linha de saldo entre elas.${
    emProjecao ? ' O último mês inclui um trecho projetado até o fim do período, sem certeza garantida.' : ''
  }`;

  const hovered = hoverIndex !== null ? serieRender[hoverIndex] : undefined;
  const hoveredNet = hoverIndex !== null ? net[hoverIndex] : undefined;

  return (
    <div className="relative w-full" style={{ aspectRatio: `${W} / ${H}` }}>
      <svg
        role="img"
        aria-label={ariaLabel}
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        height="100%"
        className="overflow-visible"
      >
        <defs>
          <linearGradient id={`gE-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-accent)" stopOpacity=".34" />
            <stop offset="100%" stopColor="var(--color-accent)" stopOpacity=".03" />
          </linearGradient>
          <linearGradient id={`gS-${uid}`} x1="0" y1="1" x2="0" y2="0">
            <stop offset="0%" stopColor="var(--color-negative)" stopOpacity=".3" />
            <stop offset="100%" stopColor="var(--color-negative)" stopOpacity=".03" />
          </linearGradient>
          <pattern
            id={`hatE-${uid}`}
            patternUnits="userSpaceOnUse"
            width="7"
            height="7"
            patternTransform="rotate(45)"
          >
            <line x1="0" y1="0" x2="0" y2="7" stroke="var(--color-accent)" strokeWidth="1" opacity={hatchOpacity} />
          </pattern>
          <pattern
            id={`hatS-${uid}`}
            patternUnits="userSpaceOnUse"
            width="7"
            height="7"
            patternTransform="rotate(-45)"
          >
            <line x1="0" y1="0" x2="0" y2="7" stroke="var(--color-negative)" strokeWidth="1" opacity={hatchOpacity} />
          </pattern>
        </defs>

        {/* grade horizontal, com escala tirada do maior valor da série */}
        {gridlines.map((g, i) => (
          <g key={i}>
            <line
              x1={MARGEM_ESQ - 6}
              y1={g.y}
              x2={W - MARGEM_DIR}
              y2={g.y}
              stroke="var(--color-border-glass)"
              strokeDasharray="3 5"
            />
            <text x={MARGEM_ESQ - 10} y={g.y + 3} fontSize="9.5" fill="var(--color-text-muted)" textAnchor="end">
              {g.rotulo}
            </text>
          </g>
        ))}

        {/* entradas: preenchimento + hachura + linha */}
        <path d={areaE} fill={`url(#gE-${uid})`} />
        <path d={areaE} fill={`url(#hatE-${uid})`} />
        <path
          id={`linhaE-${uid}`}
          d={suavizar(peReais)}
          fill="none"
          stroke="var(--color-accent)"
          strokeWidth="2.5"
        />
        {emProjecao && (
          <path
            d={suavizar(peProj)}
            fill="none"
            stroke="var(--color-accent)"
            strokeWidth="2.5"
            strokeDasharray="5 4"
          />
        )}

        {/* saídas: preenchimento + hachura + linha */}
        <path d={areaS} fill={`url(#gS-${uid})`} />
        <path d={areaS} fill={`url(#hatS-${uid})`} />
        <path
          id={`linhaS-${uid}`}
          d={suavizar(psReais)}
          fill="none"
          stroke="var(--color-negative)"
          strokeWidth="2.5"
        />
        {emProjecao && (
          <path
            d={suavizar(psProj)}
            fill="none"
            stroke="var(--color-negative)"
            strokeWidth="2.5"
            strokeDasharray="5 4"
          />
        )}

        {/* linha de base (saldo zero) */}
        <line
          x1={MARGEM_ESQ - 6}
          y1={BASE}
          x2={W - MARGEM_DIR}
          y2={BASE}
          stroke="var(--color-text-muted)"
          strokeWidth="1.5"
          opacity=".4"
        />

        {/* saldo: halo + linha pontilhada + pontos */}
        <path
          d={suavizar(netReais)}
          fill="none"
          stroke="var(--color-surface)"
          strokeWidth="6"
          strokeLinecap="round"
        />
        <path
          d={suavizar(netReais)}
          fill="none"
          stroke="var(--color-text-primary)"
          strokeWidth="2"
          strokeDasharray="1 6"
          strokeLinecap="round"
        />
        {emProjecao && (
          <>
            <path
              d={suavizar(netProj)}
              fill="none"
              stroke="var(--color-surface)"
              strokeWidth="6"
              strokeLinecap="round"
            />
            <path
              d={suavizar(netProj)}
              fill="none"
              stroke="var(--color-text-primary)"
              strokeWidth="2"
              strokeDasharray="1 6"
              strokeLinecap="round"
              opacity=".7"
            />
          </>
        )}
        {net.map((p, i) => (
          <circle
            key={i}
            cx={p[0]}
            cy={p[1]}
            r="3.5"
            fill="var(--color-text-primary)"
            stroke="var(--color-surface)"
            strokeWidth="2"
          />
        ))}

        {/* rótulos dos meses -- o do 7º ponto (projeção) vem em itálico, para
            deixar claro que é o MESMO mês do vizinho, ainda não fechado. */}
        {serieRender.map((p, i) => (
          <text
            key={p.mesRef}
            x={X(i)}
            y={H - 6}
            fontSize="10.5"
            fill="var(--color-text-muted)"
            textAnchor="middle"
            className={emProjecao && i === idxProjecao ? 'capitalize italic' : 'capitalize'}
          >
            {p.rotulo}
          </text>
        ))}

        {/* correnteza: partículas fluindo pelas linhas -- ausentes de verdade
            (não só pausadas) quando o usuário pede menos movimento. */}
        {!reduceMotion && (
          <>
            {[0, 1, 2].map((k) => (
              <circle key={`e${k}`} r="2.4" fill="var(--color-accent)" opacity=".55">
                <animateMotion dur={`${6.5 + k}s`} repeatCount="indefinite" begin={`${-k * 2.4}s`}>
                  <mpath href={`#linhaE-${uid}`} />
                </animateMotion>
              </circle>
            ))}
            {[0, 1].map((k) => (
              <circle key={`s${k}`} r="2.2" fill="var(--color-negative)" opacity=".5">
                <animateMotion dur={`${7.5 + k}s`} repeatCount="indefinite" begin={`${-k * 3.1}s`}>
                  <mpath href={`#linhaS-${uid}`} />
                </animateMotion>
              </circle>
            ))}
          </>
        )}

        {/* destaque do mês em hover */}
        {hoverIndex !== null && (
          <rect
            aria-hidden
            x={X(hoverIndex) - espacamento / 2}
            y={12}
            width={espacamento || W}
            height={H - 36}
            rx="10"
            fill="var(--color-accent)"
            opacity="0.06"
          />
        )}

        {/* zonas de hover (invisíveis, uma por mês) */}
        {serieRender.map((p, i) => (
          <rect
            key={p.mesRef}
            x={X(i) - espacamento / 2}
            y={0}
            width={espacamento || W}
            height={H}
            fill="transparent"
            onMouseEnter={() => setHoverIndex(i)}
            onMouseLeave={() => setHoverIndex((atual) => (atual === i ? null : atual))}
          />
        ))}
      </svg>

      {hovered && hoveredNet && (
        <div
          className="pointer-events-none absolute z-10"
          style={{
            left: `${(hoveredNet[0] / W) * 100}%`,
            top: `${(hoveredNet[1] / H) * 100}%`,
            transform: 'translate(-50%, -120%)',
          }}
        >
          <ChartTooltipShell>
            <p className="mb-1.5 font-semibold text-text-primary capitalize">
              {hovered.rotulo}
              {emProjecao && hoverIndex === idxProjecao ? ' (projetado)' : ''}
            </p>
            <div className="space-y-1">
              <ChartTooltipRow cor="var(--color-accent)" rotulo="Entradas" valor={formatBRL(hovered.entradas)} />
              <ChartTooltipRow cor="var(--color-negative)" rotulo="Saídas" valor={formatBRL(hovered.saidas)} />
              <div className="mt-1 border-t border-border-glass pt-1">
                <ChartTooltipRow rotulo="Saldo" valor={formatBRL(hovered.entradas - hovered.saidas)} />
              </div>
            </div>
          </ChartTooltipShell>
        </div>
      )}

      {/* Resumo acessível: leitor de tela lê a tabela, não o desenho do rio. */}
      <table className="sr-only" aria-label="Fluxo de caixa mensal, entradas, saídas e saldo">
        <thead>
          <tr>
            <th>Mês</th>
            <th>Entradas</th>
            <th>Saídas</th>
            <th>Saldo</th>
          </tr>
        </thead>
        <tbody>
          {serieRender.map((p, i) => (
            <tr key={p.mesRef}>
              <td>
                {p.rotulo}
                {emProjecao && i === idxProjecao ? ' (projetado)' : ''}
              </td>
              <td>{formatBRL(p.entradas)}</td>
              <td>{formatBRL(p.saidas)}</td>
              <td>{formatBRL(p.entradas - p.saidas)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
