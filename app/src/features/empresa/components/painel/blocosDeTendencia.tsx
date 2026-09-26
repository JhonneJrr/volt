import { useMemo } from 'react';
import { CalendarRange } from 'lucide-react';
import { cn } from '../../../../components/ui';
import { formatBRL, periodoDoMes } from '../../../../lib/format';
import { projecaoFimDoMes, resultado, serieMensal } from '../../../../lib/agregacao';
import { useTitulosEmAberto, useTransacoes } from '../../../../lib/hooks';
import { RioFluxo } from '../graficos/RioFluxo';
import type { PeriodoDoMes } from '../../../../lib/format';

/**
 * Os dois blocos do Painel que dependem de `ver_dre_analises` (1.5, 2.3-2.5).
 *
 * 🔴 SAO COMPONENTES PELO MESMO MOTIVO DE `blocosDeCaixa`: cada um tem a sua
 * `useTransacoes` com JANELA PROPRIA (o acumulado cobre até 12 meses; a série
 * cobre 6), e hook não se chama condicionalmente.
 */

/** "Acumulado em {ano} (jan–{mesCurto})", na coluna esquerda do hero. */
export function AcumuladoDoAno({
  ano,
  mesCurto,
  periodo,
}: {
  ano: number;
  mesCurto: string;
  periodo: PeriodoDoMes;
}) {
  const query = useTransacoes({
    dataInicio: periodoDoMes(ano, 1).dataInicio,
    dataFim: periodo.dataFim,
  });
  const apurado = useMemo(() => resultado(query.data ?? []), [query.data]);
  const resolvido = !query.isPending && !query.isError;
  return (
    <div data-testid="painel-acumulado-ano" className="flex items-center gap-3 border-t border-border-glass pt-3">
      <span
        aria-hidden
        className="flex size-9 shrink-0 items-center justify-center rounded-glass-sm bg-accent-soft text-accent-strong"
      >
        <CalendarRange size={16} strokeWidth={2} />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="text-xs text-text-muted">
          Acumulado em {ano} (jan–{mesCurto})
        </span>
        <span
          data-testid="painel-acumulado-ano-saldo"
          className={cn(
            'num font-dado text-sm font-semibold',
            resolvido ? (apurado.saldo >= 0 ? 'text-positive' : 'text-negative') : 'text-text-primary',
          )}
        >
          {resolvido ? formatBRL(apurado.saldo) : '—'}
        </span>
        {resolvido ? (
          <span className="num font-dado text-[11px] text-text-muted">
            entradas {formatBRL(apurado.receita)} · saídas {formatBRL(apurado.despesa)}
          </span>
        ) : null}
      </span>
    </div>
  );
}

/**
 * O 7º ponto tracejado (projetado) do rio — igual ao que `PainelPage.tsx`
 * montava antes (`:143-168` e `:322-332`), só que num COMPONENTE PRÓPRIO: mesma
 * disciplina de `ProjecaoDoHero` (`blocosDeCaixa.tsx`), hook não se chama
 * condicionalmente, e este só monta quando `RioDoPainel` já decidiu que
 * `podeVerContas` é `true` — assim quem não tem `ver_contas` nunca dispara
 * `useTitulosEmAberto`.
 *
 * ⚠️ As duas consultas daqui têm a MESMA `queryKey` das de `ProjecaoDoHero` —
 * o TanStack Query serve do cache, não dobra a requisição mesmo com os dois
 * blocos montados ao mesmo tempo (o mesmo argumento de `AnalisesEmpresaPage`,
 * `:30-33`).
 */
function RioComProjecao({
  serie,
  saldo,
  saldoResolvido,
  periodo,
}: {
  serie: ReturnType<typeof serieMensal>;
  saldo: number;
  saldoResolvido: boolean;
  periodo: PeriodoDoMes;
}) {
  const aPagar = useTitulosEmAberto('saida');
  const aReceber = useTitulosEmAberto('entrada');
  const titulos = useMemo(() => {
    const itens = [...(aPagar.data ?? []), ...(aReceber.data ?? [])];
    return itens.sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));
  }, [aPagar.data, aReceber.data]);
  const titulosCarregando = aPagar.isPending || aReceber.isPending;
  const titulosComErro = aPagar.isError || aReceber.isError;
  const projecaoResolvida = saldoResolvido && !titulosCarregando && !titulosComErro;
  const projecao = useMemo(
    () => projecaoFimDoMes(titulos, saldo, periodo.dataInicio, periodo.dataFim),
    [titulos, saldo, periodo.dataInicio, periodo.dataFim],
  );
  // Último ponto REAL da série (o mês ativo) -- base para o 7º ponto: ele
  // precisa representar a MESMA coisa que o hero mostra em "projetado p/ fim
  // do mês" (saldo atual + carryover), não só o carryover isolado.
  const ultimoPontoReal = serie.at(-1);
  return (
    <RioFluxo
      serie={serie}
      projecao={
        projecaoResolvida && (projecao.aReceber !== 0 || projecao.aPagar !== 0) && ultimoPontoReal
          ? {
              entradas: ultimoPontoReal.entradas + projecao.aReceber,
              saidas: ultimoPontoReal.saidas + projecao.aPagar,
            }
          : undefined
      }
    />
  );
}

/**
 * O rio de fluxo de caixa (janela de 6 meses), na coluna direita do hero.
 *
 * `podeVerContas` vem de `podeVerModulo(vinculo, 'contas')` (Task 1), lido
 * uma vez na `PainelPage`. Com ele, o rio ganha o 7º ponto projetado — sem
 * ele, mostra só os seis pontos reais, sem consulta de títulos e sem zero
 * fabricado.
 */
export function RioDoPainel({
  ano,
  mesAtivo,
  inicioJanela,
  periodo,
  podeVerContas,
  saldo,
  saldoResolvido,
}: {
  ano: number;
  mesAtivo: number;
  inicioJanela: string;
  periodo: PeriodoDoMes;
  podeVerContas: boolean;
  saldo: number;
  saldoResolvido: boolean;
}) {
  const janela = useTransacoes({ dataInicio: inicioJanela, dataFim: periodo.dataFim });
  const serie = useMemo(
    () => serieMensal(janela.data ?? [], { ano, mes: mesAtivo }),
    [janela.data, ano, mesAtivo],
  );
  if (janela.isError) {
    return (
      <p className="flex min-h-[180px] items-center justify-center text-center text-sm text-text-muted">
        Não consegui carregar o gráfico agora.
      </p>
    );
  }
  if (janela.isPending) {
    return (
      <p className="flex min-h-[180px] items-center justify-center text-center text-sm text-text-muted">
        Carregando o gráfico…
      </p>
    );
  }
  return podeVerContas ? (
    <RioComProjecao serie={serie} saldo={saldo} saldoResolvido={saldoResolvido} periodo={periodo} />
  ) : (
    <RioFluxo serie={serie} />
  );
}
