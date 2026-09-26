import { GlassCard } from '../../../../components/ui';
import { formatBRL } from '../../../../lib/format';
import { projecaoFimDoMes } from '../../../../lib/agregacao';
import { useTitulosEmAberto } from '../../../../lib/hooks';
import { cn } from '../../../../components/ui';
import { AgendaVencimentos } from '../graficos/AgendaVencimentos';
import { RotuloDeMicroprocesso } from '../RotuloDeMicroprocesso';
import type { PeriodoDoMes } from '../../../../lib/format';

/**
 * Os dois blocos do Painel que dependem de `ver_contas` (12.1-12.3).
 *
 * 🔴 ELES SAO COMPONENTES, E NAO UM `&&` DENTRO DA `PainelPage`, porque hook nao
 * se chama condicionalmente. Com `useTitulosEmAberto` na pagina, a consulta
 * sairia mesmo para quem nao tem o verbo, voltaria `[]` (a policy da 0071
 * recorta) e a tela pintaria "R$ 0,00 a pagar" como FATO. Zero fabricado e pior
 * que bloco ausente.
 *
 * ⚠️ Os dois chamam `useTitulosEmAberto` e isso NAO e duas requisicoes: a
 * `queryKey` e a mesma, e o TanStack Query serve do cache -- o mesmo argumento
 * que `AnalisesEmpresaPage` ja registra.
 */
function useTitulosDoPainel() {
  const aPagar = useTitulosEmAberto('saida');
  const aReceber = useTitulosEmAberto('entrada');
  const titulos = [...(aPagar.data ?? []), ...(aReceber.data ?? [])]
    .sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));
  return {
    titulos,
    carregando: aPagar.isPending || aReceber.isPending,
    comErro: aPagar.isError || aReceber.isError,
  };
}

/**
 * A linha "projetado p/ fim do mês" do hero. Só aparece quando o saldo E os
 * títulos resolveram — senão seria um número calculado com dado incompleto.
 */
export function ProjecaoDoHero({
  saldo,
  saldoResolvido,
  periodo,
}: {
  saldo: number;
  saldoResolvido: boolean;
  periodo: PeriodoDoMes;
}) {
  const { titulos, carregando, comErro } = useTitulosDoPainel();
  if (!saldoResolvido || carregando || comErro) return null;
  const projecao = projecaoFimDoMes(titulos, saldo, periodo.dataInicio, periodo.dataFim);
  return (
    <p
      className="mt-0.5 font-dado text-xs text-text-secondary"
      title="saldo atual + pendências de meses anteriores"
      aria-label={`Projetado para o fim do mês: ${formatBRL(projecao.saldoProjetado)}. Cálculo: saldo atual mais pendências de meses anteriores ainda não efetivadas.`}
    >
      projetado p/ fim do mês:{' '}
      <span
        className={cn('num font-semibold', projecao.saldoProjetado >= 0 ? 'text-positive' : 'text-negative')}
      >
        {formatBRL(projecao.saldoProjetado)}
      </span>
    </p>
  );
}

/** O cartão "vencimentos" (12.1–12.3). */
export function AgendaDoPainel() {
  const { titulos, carregando, comErro } = useTitulosDoPainel();
  return (
    <GlassCard className="cartao-terminal flex flex-col gap-4">
      <RotuloDeMicroprocesso codigo="12.1–12.3" texto="vencimentos" />
      {comErro ? (
        <p className="text-sm text-text-muted">Não consegui carregar os títulos agora.</p>
      ) : carregando ? (
        <p className="text-sm text-text-muted">Carregando…</p>
      ) : (
        <AgendaVencimentos titulos={titulos} />
      )}
    </GlassCard>
  );
}
