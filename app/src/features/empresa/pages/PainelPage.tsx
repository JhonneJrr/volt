import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownLeft, ArrowUpRight, CalendarRange, Sparkles } from 'lucide-react';
import { cn, GlassCard } from '../../../components/ui';
import { formatBRL, periodoDoMes } from '../../../lib/format';
import { useTitulosEmAberto, useTransacoes } from '../../../lib/hooks';
import { useEspacoAtivo } from '../../../lib/espacoAtivoContexto';
import { projecaoFimDoMes, resultado, serieMensal } from '../../../lib/agregacao';
import { itensDaFita } from '../../../lib/fitaCaixa';
import { paths } from '../../../routes/paths';
import { useMesAtivo } from '../mesAtivoContexto';
import { useInsightProativo } from '../../consultor/useInsightProativo';
import { useNomeDoEspacoAtivo } from '../../espacos/useNomeDoEspacoAtivo';
import { RioFluxo } from '../components/graficos/RioFluxo';
import { AgendaVencimentos } from '../components/graficos/AgendaVencimentos';
import { FitaCaixa } from '../components/graficos/FitaCaixa';
import { MiniDre } from '../components/paineis/MiniDre';
import { OrcadoCompacto } from '../components/paineis/OrcadoCompacto';
import { GastoPorSetor } from '../components/paineis/GastoPorSetor';
import { RotuloDeMicroprocesso } from '../components/RotuloDeMicroprocesso';

/**
 * Conta de `0` (ou do valor anterior) até `alvoCentavos` via
 * `requestAnimationFrame`, em centavos inteiros (nunca em float, para não
 * arredondar errado no meio da animação). Gateada por
 * `prefers-reduced-motion`: quando ligado, mostra o valor final direto --
 * NUNCA uma animação só mais rápida.
 */
function useContagemAnimada(alvoCentavos: number, pronto: boolean): number {
  const reduceMotion = useMemo(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    [],
  );
  const [exibidoCentavos, setExibidoCentavos] = useState(0);
  const anteriorRef = useRef(0);

  useEffect(() => {
    if (!pronto) return;

    if (reduceMotion) {
      anteriorRef.current = alvoCentavos;
      setExibidoCentavos(alvoCentavos);
      return;
    }

    const de = anteriorRef.current;
    const inicio = performance.now();
    let quadro: number;

    const passo = (agora: number) => {
      const p = Math.min(1, (agora - inicio) / 800);
      const suavizado = 1 - (1 - p) ** 3;
      setExibidoCentavos(Math.round(de + (alvoCentavos - de) * suavizado));
      if (p < 1) {
        quadro = requestAnimationFrame(passo);
      } else {
        anteriorRef.current = alvoCentavos;
      }
    };
    quadro = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(quadro);
  }, [alvoCentavos, pronto, reduceMotion]);

  return exibidoCentavos;
}

/**
 * Painel (microprocesso `12.5`, fluxo de caixa -- ver
 * `docs/MAPA-DE-PROCESSOS.md`): o dashboard que a empresa vê ao entrar no
 * Volt Empresa (Task 7). Hero com o saldo do MÊS ATIVO (contagem animada) e
 * `RioFluxo` ao lado, agenda de vencimentos (`12.1`-`12.3`) e o insight
 * proativo do Consultor (`1.5`) embaixo, e a fita de lançamentos recentes
 * (`13.1`) na base -- reescrita a partir do protótipo v4 aprovado
 * (`.superpowers/brainstorm/prototipo-funcional/index.html`), com os
 * componentes que as Tasks 2 e 6 já deixaram prontos (`useMesAtivo`,
 * `serieMensal`, `RioFluxo`).
 *
 * TRÊS queries de `useTransacoes` e DUAS de `useTitulosEmAberto`, cada uma com seu próprio gate de
 * `isPending`/`isError` -- mesma disciplina do `CartaoTotal` (`DrePage.tsx`)
 * e do Painel anterior: nunca um "R$ 0,00" fabricado enquanto o dado ainda
 * está em voo ou falhou.
 * - `transacoesDoMes`: só o mês ativo -- alimenta o hero e as mini-stats.
 * - `acumuladoAno` (ajustes pós-teste, 02/09): 1º de janeiro do ano ativo até
 *   o fim do mês ativo -- o bloco "Acumulado em {ano}" abaixo de "Saídas do mês".
 * - `janela`: os 6 meses terminando no mês ativo (mês ativo − 5 até o fim do
 *   mês ativo) -- alimenta `RioFluxo` (via `serieMensal`) e `FitaCaixa`.
 * - `aPagar`/`aReceber`: os títulos em aberto de cada tipo (`useTitulosEmAberto`,
 *   T16/0067), com o SALDO já resolvido pela view -- mesclados e ordenados por
 *   `data` para `AgendaVencimentos` e somados por `projecaoFimDoMes`.
 */
export function PainelPage() {
  const { ano, mes: mesAtivo, periodo, mesReferencia } = useMesAtivo();
  const { espacoId } = useEspacoAtivo();
  const nomeDoEspaco = useNomeDoEspacoAtivo();

  // Início da janela de 6 meses: primeiro dia de (mês ativo − 5), normalizado
  // com `Date` (nunca `mes - 5` cru, que vira 0/negativo perto da virada de
  // ano) -- mesma técnica que `serieMensal` já usa internamente.
  const inicioJanela = useMemo(() => {
    const d = new Date(ano, mesAtivo - 1 - 5, 1);
    return periodoDoMes(d.getFullYear(), d.getMonth() + 1).dataInicio;
  }, [ano, mesAtivo]);

  const transacoesDoMes = useTransacoes({ dataInicio: periodo.dataInicio, dataFim: periodo.dataFim });
  const janela = useTransacoes({ dataInicio: inicioJanela, dataFim: periodo.dataFim });
  //  0067 (T16): a projeção e a agenda somam SALDO, não valor de face --
  // `useTitulosEmAberto` devolve o título com o saldo já resolvido pela view
  // `titulos_em_aberto` (`services/titulos.ts`), já sem efetivada e sem perna
  // de transferência. `useTransacoes({ efetivada: false })` NÃO serve mais
  // aqui: `Transacao` não carrega a baixa, e o total sairia `NaN`.
  const aPagar = useTitulosEmAberto('saida');
  const aReceber = useTitulosEmAberto('entrada');
  // Ajustes pós-teste (02/09), item D: QUINTA query -- 1º de janeiro do ano
  // ativo até o fim do mês ativo, para o bloco "Acumulado em {ano}" do hero.
  // Não reaproveita `janela` de propósito: ela cobre 6 meses e um ano tem
  // até 12. Mesmo gate `isPending`/`isError` das outras quatro.
  const acumuladoAno = useTransacoes({ dataInicio: periodoDoMes(ano, 1).dataInicio, dataFim: periodo.dataFim });

  const { receita, despesa, saldo } = useMemo(
    () => resultado(transacoesDoMes.data ?? []),
    [transacoesDoMes.data],
  );
  const anoApurado = useMemo(() => resultado(acumuladoAno.data ?? []), [acumuladoAno.data]);
  const anoResolvido = !acumuladoAno.isPending && !acumuladoAno.isError;
  // "jan–ago": três letras do mês ativo, em minúsculas, a partir do rótulo
  // que `periodoDoMes` já monta ("Agosto de 2026").
  const mesCurto = periodo.rotulo.slice(0, 3).toLowerCase();
  const heroResolvido = !transacoesDoMes.isPending && !transacoesDoMes.isError;
  const heroCentavos = useContagemAnimada(Math.round(saldo * 100), heroResolvido);

  const serie = useMemo(
    () => serieMensal(janela.data ?? [], { ano, mes: mesAtivo }),
    [janela.data, ano, mesAtivo],
  );
  // Último ponto REAL da série (o mês ativo) -- base para o 7º ponto
  // (projetado) do `RioFluxo`: ele precisa representar a MESMA coisa que o
  // hero mostra em "projetado p/ fim do mês" (saldo atual + carryover), não
  // só o carryover isolado -- senão o ponto tracejado mostra R$0,00 quando
  // não há pendência de mês anterior, enquanto o hero ao lado mostra um
  // projetado real (achado #1 da revisão final).
  const ultimoPontoReal = serie.at(-1);

  const titulos = useMemo(() => {
    const itens = [...(aPagar.data ?? []), ...(aReceber.data ?? [])];
    return itens.sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));
  }, [aPagar.data, aReceber.data]);
  const titulosCarregando = aPagar.isPending || aReceber.isPending;
  const titulosComErro = aPagar.isError || aReceber.isError;

  // Forecast aritmético (Task 7, spec §6 decisão h): saldo atual + pendências
  // de meses ANTERIORES ao ativo, sem prometer certeza -- por isso o rótulo
  // diz "projetado". Reusa `titulos`, o MESMO array que já alimenta a
  // `AgendaVencimentos` (nenhuma query nova). Só mostra quando o saldo E os
  // títulos já resolveram -- senão seria um número calculado com dado
  // incompleto (ex.: `titulos` ainda vazio por estar em voo).
  //
  // `dataInicio` entra na chamada para `projecaoFimDoMes` NÃO ignorar (bug
  // corrigido nesta rodada): `transacoesDoMes`, que alimenta `saldo`, busca
  // por `dataInicio..dataFim` sem filtrar `efetivada` -- então uma pendência
  // datada dentro do mês ativo já está somada em `saldo`. Sem esse corte,
  // `projecaoFimDoMes` a somaria de novo (dupla contagem). Só pendências de
  // `data < periodo.dataInicio` (dívida/crédito carregado de meses
  // anteriores) entram na projeção.
  const projecao = useMemo(
    () => projecaoFimDoMes(titulos, saldo, periodo.dataInicio, periodo.dataFim),
    [titulos, saldo, periodo.dataInicio, periodo.dataFim],
  );
  const projecaoResolvida = heroResolvido && !titulosCarregando && !titulosComErro;

  // Fase FitaCaixa (02/09): a fita mostra o MÊS ATIVO (a mesma
  // `transacoesDoMes` do hero -- nenhuma query nova), até 40 itens, do
  // registrado mais recente ao mais antigo. Antes eram os 8 últimos da janela
  // de 6 meses.
  const fitaItens = useMemo(() => itensDaFita(transacoesDoMes.data ?? []), [transacoesDoMes.data]);

  const { insight } = useInsightProativo();

  const algumErro =
    transacoesDoMes.isError || janela.isError || aPagar.isError || aReceber.isError || acumuladoAno.isError;

  return (
    <div data-painel className="flex flex-col gap-6 p-6 lg:p-8">
      {/* header removido -- título vem da Topbar (AppShellEmpresa) */}

      {/* Barra de status técnica (Fase C, Task 6) -- espaço · período ativo ·
          contagem de lançamentos do mês, no vocabulário de terminal financeiro. */}
      <div
        data-testid="barra-de-status"
        className="num font-dado flex flex-wrap items-center gap-3 border-y border-border-glass py-1.5 text-[9.5px] uppercase tracking-[0.14em] text-text-muted"
      >
        <span>{nomeDoEspaco ?? 'Empresa'}</span>
        <span aria-hidden>·</span>
        <span>{periodo.rotulo}</span>
        <span aria-hidden>·</span>
        <span>
          {transacoesDoMes.data?.length ?? 0} lançamento{(transacoesDoMes.data?.length ?? 0) === 1 ? '' : 's'}
        </span>
      </div>

      {algumErro ? (
        <p role="alert" className="text-sm text-negative">
          Não consegui carregar tudo agora. Recarregue a página.
        </p>
      ) : null}

      {/* Hero (saldo do mês ativo) + rio de fluxo de caixa */}
      <GlassCard className="cartao-terminal flex flex-col gap-6 lg:flex-row lg:items-stretch">
        <div className="flex flex-col gap-5 lg:w-[280px] lg:shrink-0">
          <RotuloDeMicroprocesso codigo="12.5" texto="fluxo de caixa" />

          <div>
            <p
              data-testid="painel-saldo-mes"
              className="num font-numero text-4xl font-bold leading-tight text-text-primary"
            >
              {heroResolvido ? formatBRL(heroCentavos / 100) : '—'}
            </p>
            <p className="mt-1 text-sm text-text-secondary">Saldo de {periodo.rotulo}</p>
            {projecaoResolvida ? (
              <p
                className="mt-0.5 font-dado text-xs text-text-secondary"
                title="saldo atual + pendências de meses anteriores"
                aria-label={`Projetado para o fim do mês: ${formatBRL(projecao.saldoProjetado)}. Cálculo: saldo atual mais pendências de meses anteriores ainda não efetivadas.`}
              >
                projetado p/ fim do mês:{' '}
                <span
                  className={cn(
                    'num font-semibold',
                    projecao.saldoProjetado >= 0 ? 'text-positive' : 'text-negative',
                  )}
                >
                  {formatBRL(projecao.saldoProjetado)}
                </span>
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-3">
              <span
                aria-hidden
                className="flex size-9 shrink-0 items-center justify-center rounded-glass-sm bg-accent-soft text-accent-strong"
              >
                <ArrowDownLeft size={16} strokeWidth={2} />
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="text-xs text-text-muted">Entradas do mês</span>
                <span
                  data-testid="painel-entradas-mes"
                  className="num font-dado text-sm font-semibold text-positive"
                >
                  {heroResolvido ? formatBRL(receita) : '—'}
                </span>
              </span>
            </div>
            <div className="flex items-center gap-3">
              <span
                aria-hidden
                className="flex size-9 shrink-0 items-center justify-center rounded-glass-sm bg-negative-soft text-negative"
              >
                <ArrowUpRight size={16} strokeWidth={2} />
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="text-xs text-text-muted">Saídas do mês</span>
                <span
                  data-testid="painel-saidas-mes"
                  className="num font-dado text-sm font-semibold text-negative"
                >
                  {heroResolvido ? formatBRL(despesa) : '—'}
                </span>
              </span>
            </div>
            {/* Acumulado do ano (ajustes pós-teste, item D). O filete acima
                não é enfeite: as duas linhas de cima falam do MÊS, esta fala
                do ANO -- a régua marca a troca de escopo. Mesmo desenho das
                linhas acima (ícone 36px + rótulo + valor); a linha secundária
                abre a soma em entradas/saídas, para o saldo não ser um número
                sem origem. */}
            <div
              data-testid="painel-acumulado-ano"
              className="flex items-center gap-3 border-t border-border-glass pt-3"
            >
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
                    anoResolvido ? (anoApurado.saldo >= 0 ? 'text-positive' : 'text-negative') : 'text-text-primary',
                  )}
                >
                  {anoResolvido ? formatBRL(anoApurado.saldo) : '—'}
                </span>
                {anoResolvido ? (
                  <span className="num font-dado text-[11px] text-text-muted">
                    entradas {formatBRL(anoApurado.receita)} · saídas {formatBRL(anoApurado.despesa)}
                  </span>
                ) : null}
              </span>
            </div>
          </div>
        </div>

        <div className="min-w-0 flex-1">
          {janela.isError ? (
            <p className="flex min-h-[180px] items-center justify-center text-center text-sm text-text-muted">
              Não consegui carregar o gráfico agora.
            </p>
          ) : janela.isPending ? (
            <p className="flex min-h-[180px] items-center justify-center text-center text-sm text-text-muted">
              Carregando o gráfico…
            </p>
          ) : (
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
          )}
        </div>
      </GlassCard>

      {/* Mini-DRE (2.3) e orçado × realizado compacto (2.6) -- Painel-hub etapa 1 (Onda B, Task 5) */}
      <div className="grid gap-4 md:grid-cols-2">
        {/* Mesma disciplina do hero: `MiniDre` só recebe as transações quando
            `transacoesDoMes` resolveu -- nunca "R$ 0,00" fabricado com o array
            vazio de um `?? []` enquanto a query está em voo ou falhou. */}
        {transacoesDoMes.isError ? (
          <GlassCard className="flex min-h-[140px] items-center justify-center text-center text-sm text-text-muted">
            Não consegui carregar o resultado do mês agora.
          </GlassCard>
        ) : transacoesDoMes.isPending ? (
          <GlassCard className="flex min-h-[140px] items-center justify-center text-center text-sm text-text-muted">
            Carregando…
          </GlassCard>
        ) : (
          <MiniDre transacoes={transacoesDoMes.data ?? []} />
        )}
        <OrcadoCompacto
          espacoId={espacoId}
          itens={transacoesDoMes.data ?? []}
          itensPending={transacoesDoMes.isPending}
          itensError={transacoesDoMes.isError}
          mesReferencia={mesReferencia}
          mesLabel={periodo.rotulo}
        />
      </div>

      {/* Gasto por setor (2.4) e o vazio que explica o recorte -- Painel-hub etapa 2 (Onda B, Task 6) */}
      <GastoPorSetor
        espacoId={espacoId}
        itens={transacoesDoMes.data ?? []}
        itensPending={transacoesDoMes.isPending}
        itensError={transacoesDoMes.isError}
        mesLabel={periodo.rotulo}
      />

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Agenda de vencimentos */}
        <GlassCard className="cartao-terminal flex flex-col gap-4">
          <RotuloDeMicroprocesso codigo="12.1–12.3" texto="vencimentos" />
          {titulosComErro ? (
            <p className="text-sm text-text-muted">Não consegui carregar os títulos agora.</p>
          ) : titulosCarregando ? (
            <p className="text-sm text-text-muted">Carregando…</p>
          ) : (
            <AgendaVencimentos titulos={titulos} />
          )}
        </GlassCard>

        {/* Consultor */}
        <GlassCard className="cartao-terminal flex flex-col gap-4">
          <RotuloDeMicroprocesso codigo="1.5" texto="consultor" />

          <div className="flex items-center gap-3">
            <span
              aria-hidden
              className="flex size-9 shrink-0 items-center justify-center rounded-glass-sm bg-accent-soft text-accent-strong"
            >
              <Sparkles size={18} strokeWidth={2} />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-text-primary">Consultor Volt</h2>
              <p className="text-xs text-text-muted">{insight ? 'Insight do dia' : 'Sempre disponível'}</p>
            </div>
          </div>

          <p className="text-sm text-text-secondary">
            {insight
              ? insight.texto
              : 'Pergunte ao Consultor sobre o fluxo de caixa, as pendências ou o orçamento do mês.'}
          </p>

          <div className="flex flex-wrap gap-2">
            <Link
              to={paths.empresaConsultor}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-pill bg-accent-soft px-3.5 text-xs font-medium text-accent-strong transition-colors duration-[var(--duration-fast)] ease-glass hover:brightness-105 focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
            >
              {insight ? 'Perguntar sobre isso' : 'Abrir o Consultor'}
            </Link>
            <Link
              to={paths.empresaAnalises}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-pill border border-border-glass px-3.5 text-xs font-medium text-text-secondary transition-colors duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
            >
              Ver a leitura do mês
            </Link>
          </div>
        </GlassCard>
      </div>

      {/* Fita de caixa: últimos lançamentos */}
      <div className="flex flex-col gap-3">
        <RotuloDeMicroprocesso codigo="13.1" texto="lançamentos" />
        {transacoesDoMes.isError ? (
          <p className="rounded-glass border-y-2 border-dashed border-border-glass bg-surface px-4 py-3 text-center text-sm text-text-muted">
            Não consegui carregar os lançamentos agora.
          </p>
        ) : transacoesDoMes.isPending ? (
          <p className="rounded-glass border-y-2 border-dashed border-border-glass bg-surface px-4 py-3 text-center text-sm text-text-muted">
            Carregando…
          </p>
        ) : (
          <FitaCaixa itens={fitaItens} />
        )}
      </div>
    </div>
  );
}
