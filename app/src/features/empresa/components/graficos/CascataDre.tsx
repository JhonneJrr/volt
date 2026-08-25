import { useEffect, useMemo, useState } from 'react';
import { formatBRL, formatBRLCompacto, formatPercent } from '../../../../lib/format';
import { ChartTooltipRow, ChartTooltipShell } from '../../../../components/charts/ChartTooltip';

export interface CascataDreProps {
  receita: number;
  despesa: number;
}

/* ── geometria fixa da cascata, em unidades do viewBox (adaptada de
   `desenharRio`/DRE cascata do protótipo v4 -- ver
   .superpowers/brainstorm/prototipo-funcional/index.html) ── */
const W = 560;
const H = 260;
const MARGEM_ESQ = 46;
const MARGEM_DIR = 12;
const TOPO_MIN = 30; // espaço p/ rótulo de valor acima da barra mais alta
const RODAPE_MIN = 34; // espaço p/ rótulo de valor + nome do degrau embaixo
const BAR_W = 108;

type Tom = 'accent' | 'negative' | 'positive';

const CORES: Record<Tom, { soft: string; forte: string }> = {
  accent: { soft: 'var(--color-accent-soft)', forte: 'var(--color-accent)' },
  negative: { soft: 'var(--color-negative-soft)', forte: 'var(--color-negative)' },
  positive: { soft: 'var(--color-positive-soft)', forte: 'var(--color-positive)' },
};

interface Degrau {
  nome: string;
  valor: number;
  de: number;
  ate: number;
  tom: Tom;
}

/**
 * Cascata Receita → Despesas → Resultado (SVG puro, sem lib de gráfico).
 *
 * ⚠️ Adaptação honesta: o protótipo v4 (aprovado 10/10 pelo dono) desenha
 * QUATRO degraus -- Receita, Custos, Despesas, Resultado -- porque a maquete
 * inventava uma separação custos/despesas para ilustrar o conceito. O modelo
 * real (`lib/agregacao.ts`, `resultado()`) só tem DOIS grupos de transação --
 * `entrada`/`saida` -- não existe bucket "custos" separado no banco. Esta
 * cascata tem TRÊS degraus (Receita → Despesas → Resultado); não é um bug,
 * é a forma real dos dados. Se um dia o modelo ganhar uma categoria "custo"
 * distinta de "despesa", esta função ganha um 4º degrau.
 *
 * Recebe `receita`/`despesa` já calculados pela página (`resultado()`, Task
 * 5) -- não faz query própria e não soma nada aqui dentro. O gate de
 * `isPending`/`isError` é responsabilidade de quem chama (`DrePage`): esta
 * função assume que os dois números já são reais e resolvidos.
 */
export function CascataDre({ receita, despesa }: CascataDreProps) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [pronto, setPronto] = useState(false);

  const reduceMotion =
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    if (reduceMotion) {
      setPronto(true);
      return;
    }
    // dupla rAF (mesma técnica do protótipo): garante que o navegador já
    // pintou o estado "de fora" (opacity 0 / deslocado) antes de disparar a
    // transição para o estado final -- sem isso, o navegador às vezes
    // colapsa os dois estados no mesmo frame e a barra "nasce" pronta.
    let quadro2 = 0;
    const quadro1 = requestAnimationFrame(() => {
      quadro2 = requestAnimationFrame(() => setPronto(true));
    });
    return () => {
      cancelAnimationFrame(quadro1);
      cancelAnimationFrame(quadro2);
    };
  }, [reduceMotion]);

  const resultadoValor = receita - despesa;

  const degraus: Degrau[] = useMemo(
    () => [
      { nome: 'Receita', valor: receita, de: 0, ate: receita, tom: 'accent' },
      { nome: 'Despesas', valor: -despesa, de: receita, ate: resultadoValor, tom: 'negative' },
      {
        nome: 'Resultado',
        valor: resultadoValor,
        de: 0,
        ate: resultadoValor,
        tom: resultadoValor >= 0 ? 'positive' : 'negative',
      },
    ],
    [receita, despesa, resultadoValor],
  );

  const { maxNeg, scale, base, gridlines } = useMemo(() => {
    const maxPos = Math.max(receita, resultadoValor, 0);
    const maxNeg = Math.max(0, -resultadoValor);
    const alturaDisponivel = H - TOPO_MIN - RODAPE_MIN;
    const faixa = maxPos + maxNeg || 1;
    const scale = alturaDisponivel / faixa;
    const base = TOPO_MIN + maxPos * scale;

    const gridMax = Math.max(maxPos, 1);
    const gridlines = [0, gridMax / 2, gridMax].map((v) => ({
      y: base - v * scale,
      rotulo: formatBRLCompacto(v),
    }));

    return { maxPos, maxNeg, scale, base, gridlines };
  }, [receita, resultadoValor]);

  const y = (v: number) => base - v * scale;

  const n = degraus.length;
  const slot = (W - MARGEM_ESQ - MARGEM_DIR) / n;
  const X = (i: number) => MARGEM_ESQ + slot * i + (slot - BAR_W) / 2;

  const labelY = Math.min(H - 8, base + maxNeg * scale + 24);

  const ariaLabel = `Cascata da DRE: receita de ${formatBRL(receita)}, despesas de ${formatBRL(
    despesa,
  )}, resultado de ${formatBRL(resultadoValor)}.`;

  const hovered = hoverIndex !== null ? degraus[hoverIndex] : undefined;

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
        {/* eixo: gridlines em 0 / metade / máximo */}
        {gridlines.map((g, i) => (
          <g key={i}>
            <line
              x1={MARGEM_ESQ - 6}
              y1={g.y}
              x2={W - MARGEM_DIR}
              y2={g.y}
              stroke="var(--color-border-glass)"
              strokeWidth={i === 0 ? 1.5 : 1}
              strokeDasharray={i === 0 ? undefined : '3 5'}
            />
            <text x={MARGEM_ESQ - 10} y={g.y + 3} fontSize="9.5" fill="var(--color-text-muted)" textAnchor="end">
              {g.rotulo}
            </text>
          </g>
        ))}

        {/* fios tracejados ligando o fim de um degrau ao início do próximo */}
        {degraus.slice(0, -1).map((d, i) => (
          <line
            key={`elo-${i}`}
            x1={X(i) + BAR_W}
            y1={y(d.ate)}
            x2={X(i + 1)}
            y2={y(d.ate)}
            stroke="var(--color-text-muted)"
            strokeWidth="1.5"
            strokeDasharray="4 4"
            opacity=".45"
          />
        ))}

        {degraus.map((d, i) => {
          const cor = CORES[d.tom];
          const topo = y(Math.max(d.de, d.ate));
          const altura = Math.max(0, Math.abs(y(d.de) - y(d.ate)));
          const x = X(i);
          const negativo = d.valor < 0;
          const estiloBarra = reduceMotion
            ? undefined
            : {
                opacity: pronto ? 1 : 0,
                transform: pronto ? 'none' : 'translateY(10px)',
                transition: 'opacity .5s ease, transform .6s cubic-bezier(.16,1,.3,1)',
                transitionDelay: `${0.15 + i * 0.15}s`,
              };

          return (
            <g key={d.nome} style={estiloBarra}>
              <rect x={x} y={topo} width={BAR_W} height={altura} rx="9" fill={cor.soft} stroke={cor.forte} strokeWidth="1" />
              <rect x={x} y={topo} width={BAR_W} height="3" rx="1.5" fill={cor.forte} />
              <text
                x={x + BAR_W / 2}
                y={topo - 8}
                className="font-dado"
                fontSize="12"
                fontWeight="700"
                fill={cor.forte}
                textAnchor="middle"
              >
                {negativo ? '−' : ''}
                {formatBRLCompacto(Math.abs(d.valor))}
              </text>
              <text
                x={x + BAR_W / 2}
                y={labelY}
                fontSize="11"
                fill="var(--color-text-secondary)"
                textAnchor="middle"
                fontWeight={i === n - 1 ? '700' : undefined}
              >
                {d.nome}
              </text>
              {/* zona de hover invisível, cobre a coluna inteira do degrau */}
              <rect
                x={x - 8}
                y={0}
                width={BAR_W + 16}
                height={H}
                fill="transparent"
                onMouseEnter={() => setHoverIndex(i)}
                onMouseLeave={() => setHoverIndex((atual) => (atual === i ? null : atual))}
              />
            </g>
          );
        })}
      </svg>

      {hovered && (
        <div
          className="pointer-events-none absolute z-10"
          style={{
            left: `${((X(degraus.indexOf(hovered)) + BAR_W / 2) / W) * 100}%`,
            top: `${(Math.min(y(hovered.de), y(hovered.ate)) / H) * 100}%`,
            transform: 'translate(-50%, -110%)',
          }}
        >
          <ChartTooltipShell>
            <p className="mb-1.5 font-semibold text-text-primary">{hovered.nome}</p>
            <ChartTooltipRow
              cor={CORES[hovered.tom].forte}
              rotulo="Valor"
              valor={formatBRL(hovered.valor)}
              secundario={receita > 0 ? `${formatPercent(Math.abs(hovered.valor) / receita)} da receita` : '—'}
            />
          </ChartTooltipShell>
        </div>
      )}

      {/* Resumo acessível: leitor de tela lê a tabela, não o desenho da cascata. */}
      <table className="sr-only" aria-label="Cascata da DRE: receita, despesas e resultado">
        <thead>
          <tr>
            <th>Degrau</th>
            <th>Valor</th>
            <th>% da receita</th>
          </tr>
        </thead>
        <tbody>
          {degraus.map((d) => (
            <tr key={d.nome}>
              <td>{d.nome}</td>
              <td>{formatBRL(d.valor)}</td>
              <td>{receita > 0 ? formatPercent(Math.abs(d.valor) / receita) : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
