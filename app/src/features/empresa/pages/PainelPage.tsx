import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import { GlassCard } from '../../../components/ui';
import { formatBRL, periodoDoMes } from '../../../lib/format';
import { useMeuVinculo, useTransacoes } from '../../../lib/hooks';
import { useEspacoAtivo } from '../../../lib/espacoAtivoContexto';
import { resultado } from '../../../lib/agregacao';
import { podeVerModulo } from '../../../lib/permissoes';
import { itensDaFita } from '../../../lib/fitaCaixa';
import { paths } from '../../../routes/paths';
import { useMesAtivo } from '../mesAtivoContexto';
import { useNomeDoEspacoAtivo } from '../../espacos/useNomeDoEspacoAtivo';
import { FitaCaixa } from '../components/graficos/FitaCaixa';
import { MiniDre } from '../components/paineis/MiniDre';
import { OrcadoCompacto } from '../components/paineis/OrcadoCompacto';
import { GastoPorSetor } from '../components/paineis/GastoPorSetor';
import { RotuloDeMicroprocesso } from '../components/RotuloDeMicroprocesso';
import { ProjecaoDoHero, AgendaDoPainel } from '../components/painel/blocosDeCaixa';
import { AcumuladoDoAno, RioDoPainel } from '../components/painel/blocosDeTendencia';
import { BlocoDoConsultor } from '../components/painel/BlocoDoConsultor';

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
 * Volt Empresa. Hero com o saldo do MÊS ATIVO (contagem animada, incondicional
 * -- D2), reescrita a partir do protótipo v4 aprovado
 * (`.superpowers/brainstorm/prototipo-funcional/index.html`).
 *
 * 🔴 Fase Hierarquia (D2, Task 10): o Painel é visível a TODOS, e some BLOCO A
 * BLOCO -- cada bloco atrás do `ver_<modulo>` que o mapa módulo × verbos exige
 * (`lib/permissoes.ts`). Bloco escondido NÃO MONTA: os que dependem de
 * `ver_contas`/`ver_dre_analises`/`usar_consultor` viraram componentes próprios
 * em `components/painel/` (`blocosDeCaixa.tsx`, `blocosDeTendencia.tsx`,
 * `BlocoDoConsultor.tsx`) -- hook não se chama condicionalmente, então só o
 * COMPONENTE some, nunca um `&&` em volta de um hook já disparado. Um zero
 * fabricado seria pior que um bloco ausente (mesma disciplina que o docblock
 * de `MiniDre`, abaixo, já registrava para o estado em voo).
 *
 * `transacoesDoMes` fica NESTA página: o hero de saldo é incondicional e
 * depende dela; `MiniDre`, `GastoPorSetor` e `FitaCaixa` reusam o MESMO array
 * (sem consulta nova) atrás de um `&&` comum.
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

  const { receita, despesa, saldo } = useMemo(
    () => resultado(transacoesDoMes.data ?? []),
    [transacoesDoMes.data],
  );
  // "jan–ago": três letras do mês ativo, em minúsculas, a partir do rótulo
  // que `periodoDoMes` já monta ("Agosto de 2026").
  const mesCurto = periodo.rotulo.slice(0, 3).toLowerCase();
  const heroResolvido = !transacoesDoMes.isPending && !transacoesDoMes.isError;
  const heroCentavos = useContagemAnimada(Math.round(saldo * 100), heroResolvido);

  // Fase FitaCaixa (02/09): a fita mostra o MÊS ATIVO (a mesma
  // `transacoesDoMes` do hero -- nenhuma query nova), até 40 itens, do
  // registrado mais recente ao mais antigo. Antes eram os 8 últimos da janela
  // de 6 meses.
  const fitaItens = useMemo(() => itensDaFita(transacoesDoMes.data ?? []), [transacoesDoMes.data]);

  // 🔴 `isPending` ENTRA AQUI, E ELE É A DIFERENÇA ENTRE "ainda não sei" E "não
  // pode". MEDIDO em 22/09: `useMeuVinculo` devolve `{ vinculo: null,
  // isPending: true }` enquanto as três consultas voam
  // (`app/src/lib/hooks/useMeuVinculo.ts:114-118`). Sem tratar isso, os quatro
  // predicados nascem `false` em TODA entrada no Painel -- inclusive a do dono
  // --, `painelEnxuto` nasce `true`, e o atalho "Lançar" PISCA para todo mundo
  // antes de os blocos aparecerem. É o mesmo defeito que a Task 1 blindou em
  // `podeVerModulo` para o módulo base, do outro lado.
  const { vinculo, isPending: vinculoPendente } = useMeuVinculo();
  const veContas = !vinculoPendente && podeVerModulo(vinculo, 'contas');
  const veTendencia = !vinculoPendente && podeVerModulo(vinculo, 'dre_analises');
  const veOrcamento = !vinculoPendente && podeVerModulo(vinculo, 'orcamento');
  const veConsultor = !vinculoPendente && podeVerModulo(vinculo, 'consultor');
  // D2: sem NENHUM dos quatro, o Painel fica só com o hero -- e aí o atalho
  // "Lançar" é o que impede uma tela que não oferece nada para fazer.
  //
  // ⚠️ `vinculoPendente` na PRIMEIRA perna: enquanto o vínculo voa, o Painel
  // NÃO é enxuto nem cheio -- ele não monta bloco nenhum E não mostra o
  // atalho. O hero de saldo, que é incondicional (D2), continua montado; é
  // ele que segura a tela nesse intervalo.
  const painelEnxuto =
    !vinculoPendente && !veContas && !veTendencia && !veOrcamento && !veConsultor;

  const algumErro = transacoesDoMes.isError;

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
            {veContas ? (
              <ProjecaoDoHero saldo={saldo} saldoResolvido={heroResolvido} periodo={periodo} />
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
            {veTendencia ? (
              <AcumuladoDoAno ano={ano} mesCurto={mesCurto} periodo={periodo} />
            ) : null}
            {painelEnxuto ? (
              <Link
                to={paths.empresaLancamentos}
                className="inline-flex min-h-11 items-center gap-1.5 self-start rounded-pill bg-accent-soft px-3.5 text-xs font-medium text-accent-strong transition-colors duration-[var(--duration-fast)] ease-glass hover:brightness-105 focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
              >
                Lançar
              </Link>
            ) : null}
          </div>
        </div>

        {veTendencia ? (
          <div className="min-w-0 flex-1">
            <RioDoPainel
              ano={ano}
              mesAtivo={mesAtivo}
              inicioJanela={inicioJanela}
              periodo={periodo}
              podeVerContas={veContas}
              saldo={saldo}
              saldoResolvido={heroResolvido}
            />
          </div>
        ) : null}
      </GlassCard>

      {/* Mini-DRE (2.3), orçado × realizado compacto (2.6) e o link para a
          leitura do mês -- Painel-hub etapa 1 (Onda B, Task 5), agora atrás
          de `ver_dre_analises`/`ver_orcamento` (Task 10, D2). */}
      {veTendencia || veOrcamento ? (
        <div className="grid gap-4 md:grid-cols-2">
          {/* Mesma disciplina do hero: `MiniDre` só recebe as transações quando
              `transacoesDoMes` resolveu -- nunca "R$ 0,00" fabricado com o array
              vazio de um `?? []` enquanto a query está em voo ou falhou. */}
          {veTendencia ? (
            transacoesDoMes.isError ? (
              <GlassCard className="flex min-h-[140px] items-center justify-center text-center text-sm text-text-muted">
                Não consegui carregar o resultado do mês agora.
              </GlassCard>
            ) : transacoesDoMes.isPending ? (
              <GlassCard className="flex min-h-[140px] items-center justify-center text-center text-sm text-text-muted">
                Carregando…
              </GlassCard>
            ) : (
              <MiniDre transacoes={transacoesDoMes.data ?? []} />
            )
          ) : null}
          {veOrcamento ? (
            <OrcadoCompacto
              espacoId={espacoId}
              itens={transacoesDoMes.data ?? []}
              itensPending={transacoesDoMes.isPending}
              itensError={transacoesDoMes.isError}
              mesReferencia={mesReferencia}
              mesLabel={periodo.rotulo}
            />
          ) : null}
        </div>
      ) : null}

      {/* Gasto por setor (2.4) e o vazio que explica o recorte -- Painel-hub etapa 2 (Onda B, Task 6) */}
      {veTendencia ? (
        <GastoPorSetor
          espacoId={espacoId}
          itens={transacoesDoMes.data ?? []}
          itensPending={transacoesDoMes.isPending}
          itensError={transacoesDoMes.isError}
          mesLabel={periodo.rotulo}
        />
      ) : null}

      {veTendencia ? (
        <Link
          to={paths.empresaAnalises}
          className="inline-flex min-h-11 w-fit items-center gap-1.5 rounded-pill border border-border-glass px-3.5 text-xs font-medium text-text-secondary transition-colors duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
        >
          Ver a leitura do mês
        </Link>
      ) : null}

      {veContas || veConsultor ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {veContas ? <AgendaDoPainel /> : null}
          {veConsultor ? <BlocoDoConsultor /> : null}
        </div>
      ) : null}

      {/* Fita de caixa: últimos lançamentos */}
      {veTendencia ? (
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
      ) : null}
    </div>
  );
}
