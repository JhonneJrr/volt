import { useMemo } from 'react';
import { GlassCard } from '../../../components/ui';
import { cn } from '../../../components/ui/utils';
import { formatBRL } from '../../../lib/format';
import { useCategorias, useTransacoes } from '../../../lib/hooks';
import { agregarPorCategoria, resultado } from '../../../lib/agregacao';
import type { Categoria } from '../../../types';

/** Primeiro e último dia do mês corrente, em `YYYY-MM-DD` local (nunca UTC — a
 * mesma armadilha que `hojeLocalISO`, em `lib/format.ts`, existe para evitar). */
function periodoDoMesCorrente(): { dataInicio: string; dataFim: string; rotulo: string } {
  const hoje = new Date();
  const ano = hoje.getFullYear();
  const mes = hoje.getMonth();
  const pad = (n: number) => String(n).padStart(2, '0');
  const ultimoDia = new Date(ano, mes + 1, 0).getDate();
  const nomeMes = hoje.toLocaleDateString('pt-BR', { month: 'long' });
  return {
    dataInicio: `${ano}-${pad(mes + 1)}-01`,
    dataFim: `${ano}-${pad(mes + 1)}-${pad(ultimoDia)}`,
    rotulo: `${nomeMes.charAt(0).toUpperCase()}${nomeMes.slice(1)} de ${ano}`,
  };
}

/** Nome de exibição da categoria de uma linha da DRE — `null` vira "Sem categoria". */
function nomeDaCategoria(categoriaId: string | null, categorias: Categoria[] | undefined): string {
  if (categoriaId === null) return 'Sem categoria';
  return categorias?.find((c) => c.id === categoriaId)?.nome ?? 'Categoria removida';
}

function ValorComSinal({ valor }: { valor: number }) {
  return <span className={cn('num', valor >= 0 ? 'text-positive' : 'text-negative')}>{formatBRL(valor)}</span>;
}

/**
 * DRE gerencial (microprocesso `2.3`, apuração da DRE gerencial — ver
 * `docs/MAPA-DE-PROCESSOS.md`) do mês corrente: receita, despesa e saldo por
 * categoria. A agregação é a função pura `agregarPorCategoria`/`resultado`
 * (`lib/agregacao.ts`, Task 5) — esta tela só busca as transações do período
 * via `useTransacoes` e desenha o que a função devolve, sem lógica de soma
 * aqui dentro.
 */
export function DrePage() {
  const { dataInicio, dataFim, rotulo } = useMemo(periodoDoMesCorrente, []);
  const { data: itens, isPending, isError } = useTransacoes({ dataInicio, dataFim });
  const { data: categorias } = useCategorias();

  const linhas = useMemo(() => {
    const brutas = agregarPorCategoria(itens ?? []);
    return [...brutas].sort((a, b) => {
      if (a.categoriaId === null) return 1;
      if (b.categoriaId === null) return -1;
      return nomeDaCategoria(a.categoriaId, categorias).localeCompare(nomeDaCategoria(b.categoriaId, categorias), 'pt-BR');
    });
  }, [itens, categorias]);

  const totais = useMemo(() => resultado(itens ?? []), [itens]);

  return (
    <div data-dre className="flex flex-col gap-6 p-6 lg:p-8">
      <header>
        <h1 className="text-xl font-bold text-text-primary">DRE</h1>
        <p className="text-sm text-text-secondary">Resultado gerencial de {rotulo}, por categoria.</p>
      </header>

      <div className="grid gap-4 sm:grid-cols-3">
        <GlassCard className="flex flex-col gap-1.5 p-5">
          <span className="text-sm font-medium text-text-secondary">Receita</span>
          <span data-testid="dre-total-receita" className="num text-2xl font-bold text-text-primary">
            {formatBRL(totais.receita)}
          </span>
        </GlassCard>
        <GlassCard className="flex flex-col gap-1.5 p-5">
          <span className="text-sm font-medium text-text-secondary">Despesa</span>
          <span data-testid="dre-total-despesa" className="num text-2xl font-bold text-text-primary">
            {formatBRL(totais.despesa)}
          </span>
        </GlassCard>
        <GlassCard
          className="flex flex-col gap-1.5 p-5"
          style={{ borderColor: totais.saldo >= 0 ? 'var(--color-positive)' : 'var(--color-negative)' }}
        >
          <span className="text-sm font-medium text-text-secondary">Saldo</span>
          <span
            data-testid="dre-total-saldo"
            className={cn('num text-2xl font-bold', totais.saldo >= 0 ? 'text-positive' : 'text-negative')}
          >
            {formatBRL(totais.saldo)}
          </span>
        </GlassCard>
      </div>

      <GlassCard padding="none" className="overflow-x-auto">
        {isError ? (
          <p role="alert" className="p-5 text-sm text-negative">
            Não consegui carregar agora. Recarregue a página.
          </p>
        ) : isPending ? (
          <div className="h-24 animate-pulse" role="status" aria-live="polite">
            <span className="sr-only">Carregando a DRE…</span>
          </div>
        ) : linhas.length === 0 ? (
          <p className="p-5 text-sm text-text-secondary">Nenhum lançamento em {rotulo}.</p>
        ) : (
          <table data-testid="tabela-dre" className="w-full min-w-[640px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-border-glass text-left text-xs tracking-wide text-text-muted uppercase">
                <th scope="col" className="px-5 py-3 font-semibold">
                  Categoria
                </th>
                <th scope="col" className="px-5 py-3 text-right font-semibold">
                  Receita
                </th>
                <th scope="col" className="px-5 py-3 text-right font-semibold">
                  Despesa
                </th>
                <th scope="col" className="px-5 py-3 text-right font-semibold">
                  Saldo
                </th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((l) => (
                <tr key={l.categoriaId ?? '(sem-categoria)'} className="border-b border-border-glass last:border-0">
                  <td className="px-5 py-3 text-text-primary">{nomeDaCategoria(l.categoriaId, categorias)}</td>
                  <td className="px-5 py-3 text-right">
                    <span className="num text-text-primary">{formatBRL(l.receita)}</span>
                  </td>
                  <td className="px-5 py-3 text-right">
                    <span className="num text-text-primary">{formatBRL(l.despesa)}</span>
                  </td>
                  <td className="px-5 py-3 text-right">
                    <ValorComSinal valor={l.saldo} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </GlassCard>
    </div>
  );
}
