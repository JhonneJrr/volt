import { Bar, BarChart, CartesianGrid, Rectangle, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { BarShapeProps } from 'recharts';
import { formatBRL, formatBRLCompacto, formatPercent } from '../../../../lib/format';
import { ChartTooltipRow, ChartTooltipShell } from '../../../../components/charts/ChartTooltip';

export interface CascataDreProps {
  receita: number;
  despesa: number;
}

interface DegrauCru {
  nome: string;
  valor: number;
  isTotal?: boolean;
}

interface Degrau extends DegrauCru {
  faixa: [number, number];
}

/**
 * Adapta o padrão oficial de waterfall chart do Recharts
 * (recharts.github.io/en-US/examples/Waterfall) para os TRÊS degraus reais
 * do modelo de dados (`lib/agregacao.ts`, `resultado()`): Receita → Despesas
 * → Resultado. Não existe bucket "custos" separado no banco — só
 * `entrada`/`saida` — então não há um 4º degrau aqui.
 *
 * `faixa: [de, ate]` é o valor que `<Bar dataKey="faixa">` recebe -- o par
 * vira uma barra "flutuante" (de `de` até `ate`) sem precisar calcular
 * posição de pixel à mão: quem faz essa conta é o próprio Recharts, a partir
 * do domínio do eixo Y.
 */
function computeWaterfallData(cru: readonly DegrauCru[]): Degrau[] {
  let corrente = 0;
  return cru.map((d) => {
    let de: number;
    let ate: number;
    if (d.isTotal) {
      de = Math.min(0, d.valor);
      ate = Math.max(0, d.valor);
    } else if (d.valor >= 0) {
      de = corrente;
      ate = corrente + d.valor;
    } else {
      de = corrente + d.valor;
      ate = corrente;
    }
    if (!d.isTotal) corrente += d.valor;
    return { ...d, faixa: [de, ate] };
  });
}

/** Verde pro ganho, vermelho pra perda, indigo pra Receita (não é ganho nem
 * perda -- é a entrada da cascata), positivo/negativo pro Resultado conforme
 * o sinal -- mesma semântica de cor que a versão SVG anterior já usava. */
function corDoDegrau(d: Degrau): string {
  if (d.isTotal) return d.valor >= 0 ? 'var(--color-positive)' : 'var(--color-negative)';
  if (d.nome === 'Receita') return 'var(--color-accent)';
  return 'var(--color-negative)';
}

/**
 * Shape customizado da barra: `BarShapeProps` (não `BarProps`, o tipo das
 * PROPS do componente `<Bar>`) é o que o Recharts de fato passa pra função de
 * `shape` -- x/y/width/height já resolvidos em pixels, mais o `payload` da
 * linha (`Degrau`). Repassar só os campos que o `<Rectangle>` entende evita
 * vazar props internas do Recharts (`tooltipPosition`, `parentViewBox`,
 * `stackedBarStart`…) pra dentro de um atributo DOM inválido.
 */
function BarraDaCascata({ x, y, width, height, payload }: BarShapeProps) {
  const d = payload as Degrau | undefined;
  const cor = d ? corDoDegrau(d) : 'var(--color-accent)';
  return <Rectangle x={x} y={y} width={width} height={height} radius={[6, 6, 6, 6]} fill={cor} />;
}

function TooltipDaCascata({
  active,
  payload,
  receita,
}: {
  active?: boolean;
  payload?: Array<{ payload: Degrau }>;
  receita: number;
}) {
  if (!active || !payload?.length) return null;
  const d = payload[0]!.payload;
  return (
    <ChartTooltipShell>
      <p className="mb-1.5 font-semibold text-text-primary">{d.nome}</p>
      <ChartTooltipRow
        cor={corDoDegrau(d)}
        rotulo="Valor"
        valor={formatBRL(d.valor)}
        secundario={receita > 0 ? `${formatPercent(Math.abs(d.valor) / receita)} da receita` : '—'}
      />
    </ChartTooltipShell>
  );
}

/**
 * Cascata Receita → Despesas → Resultado, com `recharts` (`BarChart` +
 * `Bar dataKey="faixa"`, o padrão oficial de waterfall chart da lib).
 *
 * Substitui a versão anterior em SVG puro (`viewBox` fixo + função `y()` de
 * escala manual) que tinha `overflow-visible` explícito: quando um valor era
 * grande o bastante, o rótulo de texto calculava uma posição fora do
 * `viewBox` e vazava visualmente pra fora do gráfico. `ResponsiveContainer` +
 * margens do `BarChart` fazem essa conta por dentro do próprio SVG -- sem
 * `overflow-visible`, não há como um `<text>` vazar.
 *
 * Recebe `receita`/`despesa` já calculados pela página (`resultado()`, Task
 * 5) -- não faz query própria e não soma nada aqui dentro. O gate de
 * `isPending`/`isError` é responsabilidade de quem chama (`DrePage`): esta
 * função assume que os dois números já são reais e resolvidos.
 */
export function CascataDre({ receita, despesa }: CascataDreProps) {
  const resultadoValor = receita - despesa;
  const dados = computeWaterfallData([
    { nome: 'Receita', valor: receita },
    { nome: 'Despesas', valor: -despesa },
    { nome: 'Resultado', valor: resultadoValor, isTotal: true },
  ]);

  const ariaLabel = `Cascata da DRE: receita de ${formatBRL(receita)}, despesas de ${formatBRL(
    despesa,
  )}, resultado de ${formatBRL(resultadoValor)}.`;

  return (
    <div className="h-[260px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          role="img"
          aria-label={ariaLabel}
          data={dados}
          margin={{ top: 24, right: 12, bottom: 8, left: 46 }}
        >
          <CartesianGrid vertical={false} stroke="var(--color-border-glass)" />
          <XAxis
            dataKey="nome"
            tickLine={false}
            axisLine={false}
            tick={{ fill: 'var(--color-text-secondary)', fontSize: 11 }}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            tickFormatter={(v: number) => formatBRLCompacto(Math.abs(v))}
            tick={{ fill: 'var(--color-text-muted)', fontSize: 9.5 }}
            width={40}
          />
          <Tooltip content={<TooltipDaCascata receita={receita} />} cursor={{ fill: 'var(--color-surface-hover)' }} />
          <Bar dataKey="faixa" shape={BarraDaCascata} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>

      {/* Resumo acessível: leitor de tela lê a tabela, não o SVG do gráfico. */}
      <table className="sr-only" aria-label="Cascata da DRE: receita, despesas e resultado">
        <thead>
          <tr>
            <th>Degrau</th>
            <th>Valor</th>
            <th>% da receita</th>
          </tr>
        </thead>
        <tbody>
          {dados.map((d) => (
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
