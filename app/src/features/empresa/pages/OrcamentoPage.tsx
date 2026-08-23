import { useMemo } from 'react';
import { periodoDoMesCorrente } from '../../../lib/format';
import { useCategorias, useTransacoes } from '../../../lib/hooks';
import { useEspacoAtivo } from '../../../lib/espacoAtivoContexto';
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
 */
export function OrcamentoPage() {
  const { espacoId } = useEspacoAtivo();
  const { dataInicio, dataFim, rotulo } = useMemo(periodoDoMesCorrente, []);
  const { data: itens, isPending, isError } = useTransacoes({ dataInicio, dataFim });
  const { data: categorias, isPending: categoriasPending, isError: categoriasError } = useCategorias();

  // `mes_referencia` dos orçamentos é `YYYY-MM`; `dataInicio` já começa com
  // isso (`YYYY-MM-01`), então um `slice` evita recalcular o mês duas vezes.
  const mesReferencia = dataInicio.slice(0, 7);

  return (
    <div className="flex flex-col gap-6 p-6 lg:p-8">
      <header>
        <h1 className="text-xl font-bold text-text-primary">Orçamento</h1>
        <p className="text-sm text-text-secondary">Orçado × realizado por centro de custo em {rotulo}.</p>
      </header>

      <OrcadoXRealizado
        espacoId={espacoId}
        itens={itens ?? []}
        itensPending={isPending}
        itensError={isError}
        categorias={categorias}
        categoriasPending={categoriasPending}
        categoriasError={categoriasError}
        mesReferencia={mesReferencia}
        mesLabel={rotulo}
      />
    </div>
  );
}
