import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { cn } from '../../../../components/ui';
import { ChartTooltipRow, ChartTooltipShell } from '../../../../components/charts/ChartTooltip';
import { formatBRL } from '../../../../lib/format';
import { gastoPorSetor } from '../../../../lib/agregacao';
import type { Setor } from '../../../../lib/services/hierarquia';
import { useMeuVinculo, useSetores } from '../../../../lib/hooks';
import { paths } from '../../../../routes/paths';
import { EstadoVazioRecorte } from '../EstadoVazioRecorte';
import type { Transacao, UUID } from '../../../../types';

/**
 * Nome de exibição de um setor NESTE bloco — irmã de `nomeDoCentro`
 * (`lib/agregacao.ts`), mas com um rótulo DIFERENTE para o balde nulo: "Sem
 * setor", não "Sem centro definido". São o mesmo dado (`setor_id`), mas
 * `OrcadoCompacto` fala de CENTRO DE CUSTO (o vocabulário do orçamento,
 * microprocesso `2.6`) e este bloco fala de SETOR (o vocabulário da
 * Análises, microprocesso `2.4`) — o brief da Task 6 pede o termo próprio
 * desta tela, não o herdado do orçamento.
 */
function nomeDoSetor(setorId: UUID | null, setores: Setor[] | undefined, setoresPending: boolean): string {
  if (setorId === null) return 'Sem setor';
  if (setoresPending) return 'Carregando…';
  return setores?.find((s) => s.id === setorId)?.nome ?? 'Setor removido';
}

/** Uma linha já pronta para o `BarChart`: nome do setor + valor + % do total. */
interface LinhaGrafico {
  setorId: UUID | null;
  nome: string;
  valor: number;
  percentual: number;
}

/**
 * Tooltip do `BarChart` -- mesmo padrão de `TooltipDaCascata`
 * (`CascataDre.tsx`, Tarefa 4): `ChartTooltipShell`/`ChartTooltipRow`
 * reusados, não uma casca própria reinventada.
 */
function TooltipDoSetor({ active, payload }: { active?: boolean; payload?: Array<{ payload: LinhaGrafico }> }) {
  if (!active || !payload?.length) return null;
  const l = payload[0]!.payload;
  return (
    <ChartTooltipShell>
      <p className="mb-1.5 font-semibold text-text-primary">{l.nome}</p>
      <ChartTooltipRow rotulo="Valor" valor={formatBRL(l.valor)} secundario={`${l.percentual.toFixed(0)}%`} />
    </ChartTooltipShell>
  );
}

/**
 * Rótulo pequeno "código do microprocesso · nome" -- mesmo padrão de
 * `PainelPage.tsx`/`OrcadoCompacto.tsx`.
 */
function Eyebrow({ codigo, texto }: { codigo: string; texto: string }) {
  return (
    <div className="flex items-center gap-2 font-dado text-[10px] font-semibold tracking-[0.14em] text-text-muted uppercase">
      <span className="text-accent-strong">{codigo}</span>
      <span>{texto}</span>
      <span aria-hidden className="h-px flex-1 bg-border-glass" />
    </div>
  );
}

/**
 * Gasto por setor (microprocesso `2.4` — ver `docs/MAPA-DE-PROCESSOS.md`) —
 * a segunda etapa do Painel-hub (Onda B, Task 6): barras horizontais do %
 * que cada setor consumiu do total de SAÍDAS do mês, com o balde "Sem
 * setor" para o que não tem centro atribuído.
 *
 * A soma vem de `gastoPorSetor` (`lib/agregacao.ts`), função pura — mesma
 * disciplina de `OrcadoCompacto`/`agregarOrcadoPorCentro`: nenhuma query de
 * transação própria, reusa `itens` que o `PainelPage` já buscou. Busca por
 * conta própria só o que mais ninguém no Painel busca: nomes de setor
 * (`useSetores`) e o PRÓPRIO vínculo de quem olha (`useMeuVinculo`).
 *
 * ── A honestidade do recorte (achado A2) ────────────────────────────────────
 * O RLS já filtrou `itens` ANTES de chegar aqui: um cargo com `escopo: 'setor'`
 * só recebe as transações do próprio setor. Sem dizer isso na tela, "só
 * aparece um setor" e "vazio" ficam indistinguíveis de "a empresa realmente só
 * tem um setor" ou "não houve gasto nenhum" — mentiras por omissão. Por isso,
 * quando `useMeuVinculo` confirma `escopo === 'setor'`, o rodapé conta essa
 * história ("você vê o setor X"), e o vazio usa `EstadoVazioRecorte` com o
 * mesmo nome — a mesma explicação nos dois estados, cheio ou vazio.
 *
 * Ao contrário de `OrcadoCompacto` (que SOME quando não há orçamento — a aba
 * Orçamento já conta aquela história), este bloco NUNCA desaparece: o vazio
 * É o conteúdo que ele existe para mostrar.
 */
export function GastoPorSetor({
  espacoId,
  itens,
  itensPending,
  itensError,
  mesLabel,
}: {
  espacoId: UUID | null;
  itens: Transacao[];
  itensPending: boolean;
  itensError: boolean;
  /** `mes.rotulo` do mês em foco -- só para o `aria-label`, mesmo padrão de `OrcadoCompacto`. */
  mesLabel: string;
}) {
  const setoresQuery = useSetores(espacoId);
  const { vinculo, isPending: vinculoPending } = useMeuVinculo();

  const isPending = itensPending || setoresQuery.isPending || vinculoPending;
  const isError = itensError || setoresQuery.isError;

  const linhas = useMemo(() => {
    if (isPending || isError) return [];
    return gastoPorSetor(itens);
  }, [isPending, isError, itens]);

  const totalCent = useMemo(
    () => linhas.reduce((acc, l) => acc + Math.round(l.total * 100), 0),
    [linhas],
  );

  const linhasGrafico = useMemo<LinhaGrafico[]>(
    () =>
      linhas.map((l) => {
        const centavos = Math.round(l.total * 100);
        return {
          setorId: l.setorId,
          nome: nomeDoSetor(l.setorId, setoresQuery.data, setoresQuery.isPending),
          valor: l.total,
          percentual: totalCent > 0 ? (centavos / totalCent) * 100 : 0,
        };
      }),
    [linhas, setoresQuery.data, setoresQuery.isPending, totalCent],
  );

  // Escopo `'setor'` é o único que RECORTA a leitura por setor -- `'tudo'`
  // enxerga a empresa inteira e `'proprios'` recorta por AUTOR, não por
  // setor, então nenhum dos dois justifica o rodapé "você vê o setor X".
  const vejoUmSoSetor = vinculo !== null && vinculo.escopo === 'setor' && vinculo.setorNome !== null;
  const meuSetorNome = vejoUmSoSetor ? vinculo.setorNome : null;

  return (
    <Link
      to={paths.empresaDre}
      aria-label={`Gasto por setor, ${mesLabel}. Ver DRE completa.`}
      data-testid="gasto-por-setor"
      className={cn(
        'flex flex-col gap-4 rounded-glass border border-border-glass bg-surface p-6',
        'text-text-primary shadow-boia',
        'transition-[transform,box-shadow,background-color,border-color] duration-[var(--duration-base)] ease-glass',
        'motion-reduce:transition-none',
        'hover:bg-surface-hover hover:border-border-glass-strong hover:shadow-glass-lg hover:-translate-y-0.5',
        'motion-reduce:hover:translate-y-0',
        'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
        'active:translate-y-0 active:scale-[0.99]',
      )}
    >
      <Eyebrow codigo="2.4" texto="por setor" />

      {isError ? (
        <p className="py-4 text-center text-sm text-text-muted">Não consegui carregar os setores agora.</p>
      ) : isPending ? (
        <p className="py-4 text-center text-sm text-text-muted">Carregando…</p>
      ) : linhas.length === 0 ? (
        <EstadoVazioRecorte setorNome={meuSetorNome} mensagem="Nenhuma saída lançada neste mês." />
      ) : (
        <>
          <div style={{ height: `${Math.max(180, linhasGrafico.length * 40)}px` }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                layout="vertical"
                data={linhasGrafico}
                margin={{ top: 4, right: 16, bottom: 4, left: 4 }}
              >
                <XAxis type="number" hide domain={[0, 'dataMax']} />
                <YAxis
                  type="category"
                  dataKey="nome"
                  width={110}
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: 'var(--color-text-primary)', fontSize: 11 }}
                />
                <Tooltip cursor={{ fill: 'var(--color-surface-hover)' }} content={<TooltipDoSetor />} />
                <Bar dataKey="valor" radius={[0, 6, 6, 0]} isAnimationActive={false}>
                  {linhasGrafico.map((l) => (
                    <Cell
                      key={l.setorId ?? 'sem-setor'}
                      fill="var(--color-accent-soft)"
                      stroke="var(--color-accent)"
                      strokeWidth={1}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Resumo acessível: leitor de tela lê a tabela, não o SVG do
              gráfico -- o tooltip do recharts não é navegável por teclado, e
              este bloco antes mostrava todos os valores sempre visíveis
              (mesmo padrão de `CascataDre.tsx`, Tarefa 4). */}
          <table className="sr-only" aria-label="Gasto por setor, valores e percentual do total">
            <thead>
              <tr>
                <th>Setor</th>
                <th>Valor</th>
                <th>% do total</th>
              </tr>
            </thead>
            <tbody>
              {linhasGrafico.map((l) => (
                <tr key={l.setorId ?? 'sem-setor'}>
                  <td>{l.nome}</td>
                  <td>{formatBRL(l.valor)}</td>
                  <td>{l.percentual.toFixed(0)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {vejoUmSoSetor && (
        <p
          data-testid="gasto-por-setor-rodape"
          className="border-t border-border-glass pt-3 text-xs text-text-secondary"
        >
          Você vê o setor {meuSetorNome}
        </p>
      )}

      {/* Rótulo de destino (achado A-3, Task 5): "Ver na DRE", não "Ver a
          matriz" -- o deep link `?visao=matriz` foi considerado e REJEITADO
          (sobrescreveria a memória de visão que `visaoDaDre.ts` guarda em
          `localStorage`). Redundante com o `aria-label` acima -- `aria-hidden`
          para o leitor de tela não ouvir duas vezes. */}
      <p
        data-testid="destino-do-cartao"
        aria-hidden
        className="text-right font-dado text-[10px] font-semibold tracking-[0.14em] text-accent-strong uppercase"
      >
        Ver na DRE →
      </p>
    </Link>
  );
}
