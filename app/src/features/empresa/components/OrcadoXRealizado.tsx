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

  // Apresentação em barras-bala (Task 9): o protótipo mostra UM bloco por
  // CENTRO DE CUSTO, não por linha categoria+centro — puramente uma
  // reagrupagem/soma do que `linhas` (acima) já calculou linha a linha, sem
  // tocar em `itens`/`agregarPorCategoria`/no filtro por `setor_id` (Task 19,
  // não mexer). Soma em CENTAVOS INTEIROS pelo mesmo motivo do comentário
  // logo abaixo, no `.map` das linhas — evita que um centro com duas
  // categorias "empatadas" perca a comparação por erro de ponto flutuante.
  const centros = useMemo(() => {
    const mapa = new Map<UUID | null, { orcadoCent: number; realizadoCent: number }>();
    for (const l of linhas) {
      const atual = mapa.get(l.setorId) ?? { orcadoCent: 0, realizadoCent: 0 };
      atual.orcadoCent += Math.round(l.orcado * 100);
      atual.realizadoCent += Math.round(l.realizado * 100);
      mapa.set(l.setorId, atual);
    }
    return [...mapa.entries()]
      .map(([setorId, v]) => ({ setorId, ...v }))
      .sort((a, b) =>
        nomeDoCentro(a.setorId, setoresQuery.data, setoresQuery.isPending).localeCompare(
          nomeDoCentro(b.setorId, setoresQuery.data, setoresQuery.isPending),
          'pt-BR',
        ),
      );
  }, [linhas, setoresQuery.data, setoresQuery.isPending]);

  const centrosDentroDoOrcado = centros.filter((c) => c.realizadoCent <= c.orcadoCent).length;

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
        <div className="p-5">
          <ul data-testid="lista-orcado-realizado" className="flex flex-col gap-5">
            {centros.map((c) => {
              // Mesma disciplina de `emCentavos` em `lib/agregacao.ts` e do
              // achado Minor 7 da revisão: comparações em CENTAVOS INTEIROS,
              // nunca nos reais já divididos (`l.realizado > l.orcado`
              // direto), para não acender "estourado"/faixa errada por erro
              // de ponto flutuante num centro "empatado" com o teto.
              const nome = nomeDoCentro(c.setorId, setoresQuery.data, setoresQuery.isPending);
              const estourado = c.realizadoCent > c.orcadoCent;
              const emAlerta = !estourado && c.orcadoCent > 0 && c.realizadoCent * 4 >= c.orcadoCent * 3;
              const percentualLargura =
                c.orcadoCent > 0 ? Math.min(c.realizadoCent / c.orcadoCent, 1) * 100 : 0;
              const percentualUsado = c.orcadoCent > 0 ? Math.round((c.realizadoCent / c.orcadoCent) * 100) : 0;
              const gasto = c.realizadoCent / 100;
              const limite = c.orcadoCent / 100;

              return (
                <li key={c.setorId ?? 'sem-centro'} aria-label={nome} className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-sm font-semibold text-text-primary">{nome}</span>
                    <span className="num font-dado text-xs text-text-secondary">
                      <b className="font-semibold text-text-primary">{formatBRL(gasto)}</b> de {formatBRL(limite)}
                    </span>
                  </div>
                  <div
                    aria-hidden
                    className="h-3.5 overflow-hidden rounded-pill border border-border-glass bg-surface-hover"
                  >
                    <div
                      className={cn(
                        'h-full rounded-pill',
                        estourado ? undefined : emAlerta ? 'bg-alerta-soft' : 'bg-accent-soft',
                      )}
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
                  <p className="text-xs text-text-secondary">
                    {estourado ? (
                      <span className="font-semibold text-negative">
                        estourou em {formatBRL(gasto - limite)} ({percentualUsado}%)
                      </span>
                    ) : (
                      <span className={emAlerta ? 'text-alerta' : undefined}>
                        {percentualUsado}% usado — faltam {formatBRL(limite - gasto)} para o teto
                      </span>
                    )}
                  </p>
                </li>
              );
            })}
          </ul>
          <div className="mt-4 flex items-center gap-2 border-t border-border-glass pt-4 text-xs text-text-secondary">
            {centrosDentroDoOrcado} de {centros.length} centros dentro do orçado
          </div>
        </div>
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
