import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { cn } from '../../../../components/ui';
import { formatBRL } from '../../../../lib/format';
import { agregarOrcadoPorCentro, nomeDoCentro } from '../../../../lib/agregacao';
import { useOrcamentos, useSetores } from '../../../../lib/hooks';
import { paths } from '../../../../routes/paths';
import type { Categoria, Transacao, UUID } from '../../../../types';

/**
 * Orçado × realizado COMPACTO (microprocesso `2.6` — ver
 * `docs/MAPA-DE-PROCESSOS.md`) — o resumo do Painel-hub (Onda B, Task 5): no
 * máx. 4 centros de custo (os de MAIOR % usado), barra fina, estouro
 * hachurado em `--negative`, rodapé "N de M dentro do orçado".
 *
 * A soma em si vive em `agregarOrcadoPorCentro` (`lib/agregacao.ts`), a
 * MESMA função que `OrcadoXRealizado` usa (Task 9/19 — decisão do dono, "a
 * soma não pode mudar", não tocar) — extraída de dentro dele por esta task
 * como um MOVE puro, para este cartão reusar sem duplicar a lógica. O
 * CRUD/mutação (criar orçamento) continua só em `OrcadoXRealizado`.
 *
 * MESMAS entradas agregadas de `OrcadoXRealizado`: reusa a query de
 * transações/categorias que a página já tem (`transacoesDoMes` do
 * `PainelPage`) — nenhuma query nova de transações. Busca por conta própria
 * só o que mais NINGUÉM no Painel busca: orçamentos e setores.
 *
 * Ausente (retorna `null`) enquanto os dados estão em voo/falharam, e
 * também quando não há orçamento nenhum para o MÊS ATIVO — não é um estado
 * "vazio" que mereça cartão próprio no hub: a aba Orçamento (`OrcadoXRealizado`)
 * já conta essa história com "Nenhum orçamento definido para {mês}".
 */
export function OrcadoCompacto({
  espacoId,
  itens,
  itensPending,
  itensError,
  // `categorias` (a lista em si) não é usada aqui -- o compacto só mostra
  // CENTRO de custo (via `nomeDoCentro`), nunca categoria; entra no tipo
  // pelas MESMAS entradas de `OrcadoXRealizado` (Step 1 do brief), e o
  // `_` é só pra o lint aceitar o parâmetro que fica sem uso NESTE componente.
  categorias: _categorias,
  categoriasPending,
  categoriasError,
  mesReferencia,
  mesLabel,
}: {
  espacoId: UUID | null;
  itens: Transacao[];
  itensPending: boolean;
  itensError: boolean;
  categorias: Categoria[] | undefined;
  categoriasPending: boolean;
  categoriasError: boolean;
  /** `YYYY-MM` do mês em foco — mesmo formato de `orcamentos.mes_referencia`. */
  mesReferencia: string;
  mesLabel: string;
}) {
  const setoresQuery = useSetores(espacoId);
  const orcamentosQuery = useOrcamentos({ mesReferencia });

  const isPending = itensPending || setoresQuery.isPending || orcamentosQuery.isPending || categoriasPending;
  const isError = itensError || setoresQuery.isError || orcamentosQuery.isError || categoriasError;

  const centros = useMemo(() => {
    if (isPending || isError) return [];
    return agregarOrcadoPorCentro(orcamentosQuery.data ?? [], itens).sort((a, b) =>
      nomeDoCentro(a.setorId, setoresQuery.data, setoresQuery.isPending).localeCompare(
        nomeDoCentro(b.setorId, setoresQuery.data, setoresQuery.isPending),
        'pt-BR',
      ),
    );
  }, [isPending, isError, orcamentosQuery.data, itens, setoresQuery.data, setoresQuery.isPending]);

  if (isPending || isError || centros.length === 0) return null;

  const dentroDoOrcado = centros.filter((c) => c.realizadoCent <= c.orcadoCent).length;

  // Os 4 de MAIOR % usado -- os que mais precisam de atenção agora, não
  // necessariamente os primeiros em ordem alfabética.
  const emDestaque = [...centros]
    .sort((a, b) => {
      const pctA = a.orcadoCent > 0 ? a.realizadoCent / a.orcadoCent : 0;
      const pctB = b.orcadoCent > 0 ? b.realizadoCent / b.orcadoCent : 0;
      return pctB - pctA;
    })
    .slice(0, 4);

  return (
    <Link
      to={paths.empresaOrcamento}
      aria-label={`Orçado por centro de custo, ${mesLabel}: ${dentroDoOrcado} de ${centros.length} centros dentro do orçado. Ver orçamento completo.`}
      data-testid="orcado-compacto"
      className={cn(
        'flex flex-col gap-4 rounded-glass border border-border-glass bg-surface p-6',
        'text-text-primary shadow-boia',
        'transition-[transform,box-shadow,background-color,border-color] duration-[var(--duration-base)] ease-glass',
        'hover:bg-surface-hover hover:border-border-glass-strong hover:shadow-glass-lg hover:-translate-y-0.5',
        'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
        'active:translate-y-0 active:scale-[0.99]',
      )}
    >
      <div className="flex items-center gap-2 font-dado text-[10px] font-semibold tracking-[0.14em] text-text-muted uppercase">
        <span className="text-accent-strong">2.6</span>
        <span>orçado × realizado</span>
        <span aria-hidden className="h-px flex-1 bg-border-glass" />
      </div>

      <ul className="flex flex-col gap-3">
        {emDestaque.map((c) => {
          // Mesma disciplina de `OrcadoXRealizado`: comparação em CENTAVOS
          // INTEIROS, nunca nos reais já divididos.
          const nome = nomeDoCentro(c.setorId, setoresQuery.data, setoresQuery.isPending);
          const estourado = c.realizadoCent > c.orcadoCent;
          const percentualLargura = c.orcadoCent > 0 ? Math.min(c.realizadoCent / c.orcadoCent, 1) * 100 : 0;

          return (
            <li key={c.setorId ?? 'sem-centro'} className="flex flex-col gap-1.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-xs font-medium text-text-primary">{nome}</span>
                <span
                  className={cn(
                    'num font-dado text-[11px]',
                    estourado ? 'font-semibold text-negative' : 'text-text-muted',
                  )}
                >
                  {formatBRL(c.realizadoCent / 100)} de {formatBRL(c.orcadoCent / 100)}
                </span>
              </div>
              <div
                aria-hidden
                className="h-2 overflow-hidden rounded-pill border border-border-glass bg-surface-hover"
              >
                <div
                  className={cn('h-full rounded-pill', estourado ? undefined : 'bg-accent-soft')}
                  style={
                    estourado
                      ? {
                          width: `${percentualLargura}%`,
                          backgroundColor: 'var(--color-negative-soft)',
                          backgroundImage:
                            'repeating-linear-gradient(-45deg, var(--color-negative-soft) 0 6px, var(--color-negative) 6px 8px)',
                        }
                      : { width: `${percentualLargura}%` }
                  }
                />
              </div>
            </li>
          );
        })}
      </ul>

      <p
        data-testid="orcado-compacto-rodape"
        className="border-t border-border-glass pt-3 text-xs text-text-secondary"
      >
        {dentroDoOrcado} de {centros.length} centros dentro do orçado
      </p>
    </Link>
  );
}
