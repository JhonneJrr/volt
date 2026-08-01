import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { GlassCard, Icone } from '../../../components/ui';
import { formatBRL, formatPercent } from '../../../lib/format';
import { useAtivos, useCotacoes } from '../../../lib/hooks';
import { centavosParaReais, totaisDaCarteira } from '../../../lib/investimentos';
import { paths } from '../../../routes/paths';

/**
 * Ponto de entrada dos investimentos DENTRO da Carteira — o plano B da Fase 7b.
 *
 * O spec da 7b (premissa 3) previa uma sexta aba na barra e amarrava a decisão a
 * um portão medido: sem overflow horizontal a 320px. O teste mediu e reprovou (a
 * 6ª aba termina em x = 348,28 — 28,3px fora da tela — e o alvo tocável visível
 * cai para ~32px, abaixo do piso de 44px),
 * então a barra voltou a ter cinco itens e a rota `/investir` passou a ser
 * alcançada por aqui. Ver o comentário em `routes/AppShell.tsx`.
 *
 * TRÊS REGRAS que este card existe para cumprir:
 *
 * 1. **É um link de verdade** (`<Link>` → `<a href="/investir">`), não um `div`
 *    com `onClick`: sendo a ÚNICA porta para a tela, ela precisa ser alcançável
 *    por teclado (Tab + Enter), abrir em nova aba e ter foco visível.
 * 2. **Não inventa medidor.** Sem cotação para nenhum ativo, o número exibido é
 *    o INVESTIDO e a razão vem escrita — um "valor atual" igual ao investido
 *    leria como "empatou no mercado", que é falso.
 * 3. **Dados próprios, não do seam da Carteira.** `useCarteiraData` é sobre
 *    contas/transações e é recarregado pelo cursor de mês; a posição da carteira
 *    de investimentos não depende do mês nenhum. Buscar aqui evita acoplar as
 *    duas telas e mantém `lib/hooks` como a única porta ao backend.
 */
export function CardInvestimentos() {
  const ativosQuery = useAtivos();
  const ativos = useMemo(() => ativosQuery.data ?? [], [ativosQuery.data]);
  const cotacoesQuery = useCotacoes(ativos);

  // Somas em CENTAVOS INTEIROS (lib/investimentos), como no resto do app.
  const totais = useMemo(
    () => totaisDaCarteira(ativos, cotacoesQuery.data?.precos),
    [ativos, cotacoesQuery.data?.precos],
  );

  const carregando = ativosQuery.isLoading;
  const semAtivos = ativos.length === 0;
  const todosSemCotacao =
    totais.quantidadeDeAtivos > 0 && totais.semCotacao.length === totais.quantidadeDeAtivos;

  const investido = centavosParaReais(totais.investidoCentavos);
  const atual = centavosParaReais(totais.atualCentavos);
  const resultado = centavosParaReais(totais.resultadoCentavos);

  const ganhou = totais.resultadoCentavos > 0;
  const perdeu = totais.resultadoCentavos < 0;
  const rotuloResultado = ganhou ? 'Lucro' : perdeu ? 'Prejuízo' : 'No zero a zero';

  // Sem cotação nenhuma, o número-síntese é o INVESTIDO (regra 2 acima).
  const rotuloValor = todosSemCotacao ? 'Investido' : 'Valor atual';
  const valorPrincipal = formatBRL(todosSemCotacao ? investido : atual);

  const contagem =
    totais.quantidadeDeAtivos === 1 ? '1 ativo na carteira' : `${totais.quantidadeDeAtivos} ativos na carteira`;

  // Nome acessível do link. Começa por "Investimentos" — o mesmo texto visível —
  // para não quebrar o "rótulo no nome" (WCAG 2.5.3) de quem comanda por voz.
  const nomeAcessivel = semAtivos
    ? 'Investimentos: acompanhe seus investimentos. Abrir a carteira de investimentos.'
    : todosSemCotacao
      ? `Investimentos: investido ${valorPrincipal}, cotação indisponível. Abrir a carteira de investimentos.`
      : `Investimentos: valor atual ${valorPrincipal}, ${rotuloResultado.toLowerCase()} de ${formatBRL(
          Math.abs(resultado),
        )}. Abrir a carteira de investimentos.`;

  return (
    <Link
      to={paths.investir}
      aria-label={nomeAcessivel}
      data-card-investimentos
      className="block rounded-glass focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
    >
      <GlassCard interactive className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <span
            aria-hidden
            className="flex size-11 shrink-0 items-center justify-center rounded-glass-sm bg-accent-soft text-accent-strong"
          >
            <Icone nome="trending-up" size={22} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold text-text-primary">Investimentos</h2>
            <p className="truncate text-xs text-text-muted">
              {semAtivos ? 'Ações, FIIs e cripto num lugar só' : contagem}
            </p>
          </div>
          <ChevronRight size={20} strokeWidth={2} aria-hidden className="shrink-0 text-text-muted" />
        </div>

        {carregando ? (
          <div className="border-t border-border-glass pt-3" role="status" aria-live="polite">
            <span className="sr-only">Carregando investimentos…</span>
            <div aria-hidden className="h-8 w-40 animate-pulse rounded-glass-sm bg-surface-hover" />
          </div>
        ) : semAtivos ? (
          <p className="border-t border-border-glass pt-3 text-sm text-text-secondary">
            Acompanhe seus investimentos: adicione um ativo e a cotação chega sozinha.
          </p>
        ) : (
          <div className="flex flex-col gap-0.5 border-t border-border-glass pt-3">
            <span className="text-xs text-text-secondary">{rotuloValor}</span>
            <p className="num text-2xl font-bold leading-tight text-text-primary">
              {valorPrincipal}
            </p>
            {todosSemCotacao ? (
              // A ausência vem ESCRITA: nada de percentual nem de "no zero a
              // zero" quando não houve preço de mercado nenhum.
              <p className="text-sm text-text-secondary">
                <strong className="font-semibold text-text-primary">Cotação indisponível</strong> —
                valor pelo preço médio que você informou.
              </p>
            ) : (
              <p
                className={
                  'text-sm font-semibold ' +
                  (ganhou ? 'text-positive' : perdeu ? 'text-negative' : 'text-text-secondary')
                }
              >
                {/* Cor é reforço, nunca o portador único: a palavra vem junto. */}
                {ganhou ? '▲' : perdeu ? '▼' : '—'} {rotuloResultado} de{' '}
                <span className="tabular-nums">{formatBRL(Math.abs(resultado))}</span> (
                {formatPercent(totais.resultadoPct, { base100: true, sinal: true })})
              </p>
            )}
            {!todosSemCotacao && totais.cotacaoAusente ? (
              <p className="text-xs text-text-muted">
                {totais.semCotacao.length === 1
                  ? `${totais.semCotacao.join(', ')} ficou sem cotação e entra pelo preço médio — o total é parcial.`
                  : `${totais.semCotacao.join(', ')} ficaram sem cotação e entram pelo preço médio — o total é parcial.`}
              </p>
            ) : null}
          </div>
        )}
      </GlassCard>
    </Link>
  );
}
