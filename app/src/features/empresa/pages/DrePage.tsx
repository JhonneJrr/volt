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

/**
 * Nome de exibição da categoria de uma linha da DRE — `null` vira "Sem
 * categoria". `categoriasPending` é o `isPending` de uma query SEPARADA
 * (`useCategorias`, não `useTransacoes`): sem checá-lo, o `??` do fallback
 * dispara enquanto a lista ainda está em voo e escreve "Categoria removida"
 * sobre uma categoria que existe perfeitamente — só ainda não chegou.
 */
function nomeDaCategoria(
  categoriaId: string | null,
  categorias: Categoria[] | undefined,
  categoriasPending: boolean,
): string {
  if (categoriaId === null) return 'Sem categoria';
  if (categoriasPending) return 'Carregando…';
  return categorias?.find((c) => c.id === categoriaId)?.nome ?? 'Categoria removida';
}

function ValorComSinal({ valor }: { valor: number }) {
  return <span className={cn('num', valor >= 0 ? 'text-positive' : 'text-negative')}>{formatBRL(valor)}</span>;
}

/**
 * Um dos 3 cartões do cabeçalho (Receita/Despesa/Saldo). Gateado nos MESMOS
 * `isPending`/`isError` que a tabela abaixo já usa. Antes, os três cartões
 * desenhavam `resultado(itens ?? [])` incondicionalmente: durante a carga —
 * e pior, durante um erro de carga — o cabeçalho mostrava "R$ 0,00" como se
 * fosse o resultado real e resolvido, indefinidamente no caso de erro.
 */
function CartaoTotal({
  label,
  testId,
  valor,
  isPending,
  isError,
  corPorSinal = false,
}: {
  label: string;
  testId: string;
  valor: number;
  isPending: boolean;
  isError: boolean;
  /** Cartão Saldo: borda e texto tingidos pelo sinal do valor, mas só quando resolvido. */
  corPorSinal?: boolean;
}) {
  const resolvido = !isPending && !isError;
  const positivo = valor >= 0;
  return (
    <GlassCard
      className="flex flex-col gap-1.5 p-5"
      style={
        resolvido && corPorSinal
          ? { borderColor: positivo ? 'var(--color-positive)' : 'var(--color-negative)' }
          : undefined
      }
    >
      <span className="text-sm font-medium text-text-secondary">{label}</span>
      {isError ? (
        <span className="text-sm text-negative">Não consegui carregar</span>
      ) : isPending ? (
        <span aria-hidden="true" className="num text-2xl font-bold text-text-muted">
          —
        </span>
      ) : (
        <span
          data-testid={testId}
          className={cn(
            'num text-2xl font-bold',
            corPorSinal ? (positivo ? 'text-positive' : 'text-negative') : 'text-text-primary',
          )}
        >
          {formatBRL(valor)}
        </span>
      )}
    </GlassCard>
  );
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
  const { data: categorias, isPending: categoriasPending } = useCategorias();

  const linhas = useMemo(() => {
    const brutas = agregarPorCategoria(itens ?? []);
    return [...brutas].sort((a, b) => {
      if (a.categoriaId === null) return 1;
      if (b.categoriaId === null) return -1;
      return nomeDaCategoria(a.categoriaId, categorias, categoriasPending).localeCompare(
        nomeDaCategoria(b.categoriaId, categorias, categoriasPending),
        'pt-BR',
      );
    });
  }, [itens, categorias, categoriasPending]);

  const totais = useMemo(() => resultado(itens ?? []), [itens]);

  return (
    <div data-dre className="flex flex-col gap-6 p-6 lg:p-8">
      <header>
        <h1 className="text-xl font-bold text-text-primary">DRE</h1>
        <p className="text-sm text-text-secondary">Resultado gerencial de {rotulo}, por categoria.</p>
      </header>

      <div className="grid gap-4 sm:grid-cols-3">
        <CartaoTotal label="Receita" testId="dre-total-receita" valor={totais.receita} isPending={isPending} isError={isError} />
        <CartaoTotal label="Despesa" testId="dre-total-despesa" valor={totais.despesa} isPending={isPending} isError={isError} />
        <CartaoTotal
          label="Saldo"
          testId="dre-total-saldo"
          valor={totais.saldo}
          isPending={isPending}
          isError={isError}
          corPorSinal
        />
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
                  <td className="px-5 py-3 text-text-primary">
                    {nomeDaCategoria(l.categoriaId, categorias, categoriasPending)}
                  </td>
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
