import { useCategorias, useTransacoes } from '../../../lib/hooks';
import { useEspacoAtivo } from '../../../lib/espacoAtivoContexto';
import { useMesAtivo } from '../mesAtivoContexto';
import { OrcadoXRealizado } from '../components/OrcadoXRealizado';

/**
 * Orçamento por centro de custo (microprocesso `2.6`, análise orçado ×
 * realizado — ver `docs/MAPA-DE-PROCESSOS.md`) do mês corrente. Aba própria
 * desde a Task 14 — decisão do dono em 23/08, que reverteu o Ruling 12: o
 * controlador havia posto o comparativo dentro da DRE (`2.3`) de madrugada,
 * argumentando que uma nona aba era decisão de produto que não cabia a ele
 * tomar sozinho. O mapa de processos confirma a escolha do dono: `2.6` não
 * pertence ao `2.3`.
 *
 * A busca de transações/categorias é a MESMA que `DrePage` já fazia para o
 * mesmo mês — esta página só move ONDE ela é consumida. A agregação em si
 * continua inteira dentro de `OrcadoXRealizado` (Task 9); esta task não
 * mexeu nela.
 *
 * Fase Metas de receita (02/09, `1.2` metas e budget): a página passou a ter
 * DOIS cartões do mesmo componente — tetos de gasto em cima (o de sempre) e
 * metas de receita embaixo (`lado="receita"`). Mesmas queries; nada novo de
 * banco (`orcamentos.limite` já aceita categoria de receita).
 */
export function OrcamentoPage() {
  const { espacoId } = useEspacoAtivo();
  const { dataInicio, dataFim, rotulo } = useMesAtivo().periodo;
  const { mesReferencia } = useMesAtivo();
  const { data: itens, isPending, isError } = useTransacoes({ dataInicio, dataFim });
  const { data: categorias, isPending: categoriasPending, isError: categoriasError } = useCategorias();

  const comum = {
    espacoId,
    itens: itens ?? [],
    itensPending: isPending,
    itensError: isError,
    categorias,
    categoriasPending,
    categoriasError,
    mesReferencia,
    mesLabel: rotulo,
  };

  return (
    <div className="flex flex-col gap-6 p-6 lg:p-8">
      {/* header removido -- título vem da Topbar (AppShellEmpresa) */}

      <OrcadoXRealizado {...comum} lado="gasto" />
      <OrcadoXRealizado {...comum} lado="receita" />
    </div>
  );
}
