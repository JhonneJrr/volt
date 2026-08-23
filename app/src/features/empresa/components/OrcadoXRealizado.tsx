import { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { Button, GlassCard, cn } from '../../../components/ui';
import { formatBRL } from '../../../lib/format';
import { agregarPorCategoria, nomeDaCategoria, nomeDoCentro } from '../../../lib/agregacao';
import { useCriarOrcamento, useOrcamentos, useSetores } from '../../../lib/hooks';
import type { Categoria, Transacao, UUID } from '../../../types';
import { AddOrcamentoDialog } from '../../gastos/components/AddOrcamentoDialog';
import type { OrcamentoFormValue } from '../../gastos/components/AddOrcamentoDialog';

/**
 * Orçado × realizado por centro de custo (microprocesso `2.6`, ver
 * `docs/MAPA-DE-PROCESSOS.md`) — aba própria (`OrcamentoPage`, Task 14).
 *
 * ⚠️ Morou dentro da aba DRE até a Task 14 (Ruling 12 do controlador: o
 * comparativo mora na mesma família do 2.3, DRE gerencial, que já agrega por
 * categoria e período; não ganharia aba própria). O dono reverteu essa
 * decisão em 23/08 — o mapa de processos confirma que `2.6` não pertence ao
 * `2.3`. Este componente não mudou de comportamento, só de quem o renderiza.
 *
 * Cada LINHA é um orçamento (categoria + setor + mês, migration 0037). O
 * realizado da linha filtra as transações do período PELO MESMO setor e
 * reusa `agregarPorCategoria` (Task 5) para achar a despesa daquela
 * categoria — a mesma função que a DRE usa, só que sobre uma fatia menor.
 */
export function OrcadoXRealizado({
  espacoId,
  itens,
  itensPending,
  itensError,
  categorias,
  categoriasPending,
  categoriasError,
  mesReferencia,
  mesLabel,
}: {
  espacoId: UUID | null;
  /**
   * Transações do mês em foco, no MESMO formato que `DrePage` já busca —
   * `OrcamentoPage` (Task 14) faz sua própria `useTransacoes` para o mesmo
   * período; o React Query dedupe pela `queryKey` quando as duas abas foram
   * visitadas na mesma sessão, mas isto não é mais "nenhuma consulta extra"
   * garantida (era, quando as duas viviam na mesma página).
   */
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
  const criarOrcamento = useCriarOrcamento();
  const [dialogAberto, setDialogAberto] = useState(false);

  const isPending = itensPending || setoresQuery.isPending || orcamentosQuery.isPending;
  const isError = itensError || setoresQuery.isError || orcamentosQuery.isError;

  // "Definir orçamento" abre o AddOrcamentoDialog com `categoriasDeDespesa`
  // (abaixo) — que fica `[]` enquanto `categorias` está em voo OU falhou.
  // `[]` categorias faz o diálogo achar que "todas já têm orçamento" e
  // escrever isso na tela (`AddOrcamentoDialog.tsx`, ramo `semCategorias`) —
  // um fato FALSO, não um estado vazio genuíno. O botão trava até os quatro
  // dados que o diálogo consome (itens/setores/orçamentos/categorias)
  // resolverem sem erro (achado Important 2 da revisão).
  const botaoDesabilitado = isPending || isError || categoriasPending || categoriasError;

  const linhas = useMemo(() => {
    const orcamentos = orcamentosQuery.data ?? [];
    const brutas = orcamentos.map((orc) => {
      // Só as transações do MESMO centro de custo do orçamento — sem isto, o
      // gasto de um setor vazaria para o comparativo de outro.
      const doCentro = itens.filter((t) => t.setor_id === orc.setor_id);
      const agregado = agregarPorCategoria(doCentro).find((l) => l.categoriaId === orc.categoria_id);
      return {
        id: orc.id,
        setorId: orc.setor_id,
        categoriaId: orc.categoria_id,
        orcado: orc.limite,
        realizado: agregado?.despesa ?? 0,
      };
    });
    return brutas.sort((a, b) => {
      const centroA = nomeDoCentro(a.setorId, setoresQuery.data, setoresQuery.isPending);
      const centroB = nomeDoCentro(b.setorId, setoresQuery.data, setoresQuery.isPending);
      if (centroA !== centroB) return centroA.localeCompare(centroB, 'pt-BR');
      return nomeDaCategoria(a.categoriaId, categorias, categoriasPending).localeCompare(
        nomeDaCategoria(b.categoriaId, categorias, categoriasPending),
        'pt-BR',
      );
    });
  }, [orcamentosQuery.data, itens, setoresQuery.data, setoresQuery.isPending, categorias, categoriasPending]);

  // Todas as categorias de despesa: o formulário não pré-filtra por "já tem
  // orçamento", porque agora a mesma categoria pode ter um orçamento por
  // centro — checar "já orçada" exigiria saber o centro ANTES de abrir o
  // formulário. Uma tentativa duplicada (mesma categoria+centro+mês) é
  // recusada pelo banco (UNIQUE da 0037); não é um caminho comum.
  const categoriasDeDespesa = useMemo(
    () => (categorias ?? []).filter((c) => c.tipo === 'despesa'),
    [categorias],
  );

  function handleSalvar(input: OrcamentoFormValue) {
    criarOrcamento.mutate({
      categoria_id: input.categoria_id,
      limite: input.limite,
      mes_referencia: mesReferencia,
      setor_id: input.setor_id,
    });
    setDialogAberto(false);
  }

  return (
    <GlassCard padding="none" className="overflow-x-auto" data-testid="orcado-realizado">
      <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-border-glass p-5">
        <div>
          <h2 className="text-lg font-semibold text-text-primary">Orçamento por centro de custo</h2>
          <p className="text-sm text-text-secondary">Orçado × realizado em {mesLabel}.</p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          disabled={botaoDesabilitado}
          onClick={() => setDialogAberto(true)}
        >
          <Plus size={16} strokeWidth={2.5} aria-hidden />
          Definir orçamento
        </Button>
      </div>

      {isError ? (
        <p role="alert" className="p-5 text-sm text-negative">
          Não consegui carregar o orçamento por centro de custo agora. Recarregue a página.
        </p>
      ) : isPending ? (
        <div className="h-24 animate-pulse" role="status" aria-live="polite">
          <span className="sr-only">Carregando o orçamento por centro de custo…</span>
        </div>
      ) : linhas.length === 0 ? (
        <p className="p-5 text-sm text-text-secondary">Nenhum orçamento definido para {mesLabel}.</p>
      ) : (
        <table data-testid="tabela-orcado-realizado" className="w-full min-w-[640px] border-collapse text-sm">
          <thead>
            <tr className="border-b border-border-glass text-left text-xs tracking-wide text-text-muted uppercase">
              <th scope="col" className="px-5 py-3 font-semibold">
                Centro de custo
              </th>
              <th scope="col" className="px-5 py-3 font-semibold">
                Categoria
              </th>
              <th scope="col" className="px-5 py-3 text-right font-semibold">
                Orçado
              </th>
              <th scope="col" className="px-5 py-3 text-right font-semibold">
                Realizado
              </th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => {
              // Comparação em CENTAVOS INTEIROS (não `l.realizado > l.orcado`
              // direto): `realizado` sai de `agregarPorCategoria` já dividido
              // por 100, e um realizado matematicamente IGUAL ao orçado pode
              // acender "estourado" por erro de ponto flutuante de 1e-13
              // (achado Minor 7 da revisão). Mesma disciplina de
              // `emCentavos` em `lib/agregacao.ts`.
              const estourado = Math.round(l.realizado * 100) > Math.round(l.orcado * 100);
              const percentual = l.orcado > 0 ? Math.min(l.realizado / l.orcado, 1) : 0;
              return (
                <tr key={l.id} className="border-b border-border-glass last:border-0">
                  <td className="px-5 py-3 text-text-primary">
                    {nomeDoCentro(l.setorId, setoresQuery.data, setoresQuery.isPending)}
                  </td>
                  <td className="px-5 py-3 text-text-primary">
                    {nomeDaCategoria(l.categoriaId, categorias, categoriasPending)}
                  </td>
                  <td className="px-5 py-3 text-right">
                    <span className="num text-text-primary">{formatBRL(l.orcado)}</span>
                  </td>
                  <td className="px-5 py-3 text-right">
                    <div className="flex flex-col items-end gap-1">
                      <span className={cn('num', estourado ? 'text-negative' : 'text-text-primary')}>
                        {formatBRL(l.realizado)}
                      </span>
                      {/* Decorativo: o valor já está no texto acima. */}
                      <div aria-hidden className="h-1.5 w-20 overflow-hidden rounded-pill bg-surface-hover">
                        <div
                          className={cn('h-full rounded-pill', estourado ? 'bg-negative' : 'bg-accent')}
                          style={{ width: `${percentual * 100}%` }}
                        />
                      </div>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      <AddOrcamentoDialog
        open={dialogAberto}
        onClose={() => setDialogAberto(false)}
        onSalvar={handleSalvar}
        categoriasDisponiveis={categoriasDeDespesa}
        setoresDisponiveis={setoresQuery.data ?? []}
        mesLabel={mesLabel}
      />
    </GlassCard>
  );
}
