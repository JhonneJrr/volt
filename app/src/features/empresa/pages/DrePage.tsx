import { useMemo } from 'react';
import { TrendingDown, TrendingUp } from 'lucide-react';
import { GlassCard } from '../../../components/ui';
import { cn } from '../../../components/ui/utils';
import { formatBRL, formatPercent } from '../../../lib/format';
import { useMesAtivo } from '../mesAtivoContexto';
import { useCategorias, useTransacoes } from '../../../lib/hooks';
import { agregarPorCategoria, nomeDaCategoria, resultado } from '../../../lib/agregacao';
import { CascataDre } from '../components/graficos/CascataDre';

function ValorComSinal({ valor }: { valor: number }) {
  return <span className={cn('num', valor >= 0 ? 'text-positive' : 'text-negative')}>{formatBRL(valor)}</span>;
}

/**
 * Rótulo pequeno "código do microprocesso · nome" -- mesmo padrão que
 * `PainelPage.tsx`/`PendenciasPage.tsx` já usam, reaproveitado aqui para a
 * seção da cascata.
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
  const { dataInicio, dataFim, rotulo } = useMesAtivo().periodo;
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
  const dadosResolvidos = !isPending && !isError;
  const margem = totais.receita > 0 ? formatPercent(totais.saldo / totais.receita) : '—';

  return (
    <div data-dre className="flex flex-col gap-6 p-6 lg:p-8">
      <header>
        <h1 className="text-xl font-bold text-text-primary">DRE</h1>
        <p className="text-sm text-text-secondary">Resultado gerencial de {rotulo}, por categoria.</p>
        <p className="font-dado text-[10px] font-semibold tracking-[0.14em] text-text-muted uppercase">apurar</p>
      </header>

      {/*
       * Cascata SÓ renderiza quando `itens` já resolveu (não durante
       * `isPending`/`isError`) -- mesma disciplina dos 3 cartões abaixo e da
       * tabela por categoria. O bug corrigido na Task 7 (`RioFluxo`/
       * `FitaCaixa` desenhando dado fabricado enquanto a query ainda estava
       * `isPending`, travados só por `isError`) não se repete aqui: a
       * cascata recebe números já calculados por `resultado()`, mas o gate
       * é de quem chama, não do componente -- e este `dadosResolvidos`
       * cobre os dois casos (carregando E erro), não só o erro.
       */}
      {dadosResolvidos && (
        <GlassCard className="flex flex-col gap-4 p-5" data-testid="dre-secao-cascata">
          <Eyebrow codigo="2.3" texto="dre gerencial" />
          <CascataDre receita={totais.receita} despesa={totais.despesa} />
          <div className="flex items-center gap-2 border-t border-border-glass pt-3 text-sm text-text-secondary">
            {totais.saldo >= 0 ? (
              <TrendingUp aria-hidden className="size-4 text-positive" />
            ) : (
              <TrendingDown aria-hidden className="size-4 text-negative" />
            )}
            <span>
              Margem líquida{' '}
              <span
                data-testid="dre-margem-liquida"
                className={cn('num font-semibold', totais.receita > 0 && (totais.saldo >= 0 ? 'text-positive' : 'text-negative'))}
              >
                {margem}
              </span>
            </span>
          </div>
        </GlassCard>
      )}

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

      <GlassCard padding="none" className="overflow-x-auto" data-testid="dre-secao-tabela">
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
