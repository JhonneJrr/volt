import { useMemo } from 'react';
import { serieMensal } from '../../../lib/agregacao';
import { hojeBrasilISO, inicioDaJanela, periodoAnterior, periodoDoMes } from '../../../lib/format';
import { useEspacoAtivo } from '../../../lib/espacoAtivoContexto';
import { useOrcamentos, useSetores, useTitulosEmAberto, useTransacoes } from '../../../lib/hooks';
import { useNomeDoEspacoAtivo } from '../../espacos/useNomeDoEspacoAtivo';
import { montarFatosDoPeriodo } from '../analises/fatosDoPeriodo';
import { LeituraDaIA } from '../analises/LeituraDaIA';
import { PainelDeFatos } from '../analises/PainelDeFatos';
import { useMesAtivo } from '../mesAtivoContexto';
import type { UUID } from '../../../types';

/**
 * Análises (microprocessos `1.5`, `2.4`, `2.6`, `12.1–12.3`, `2.5` — ver
 * `docs/MAPA-DE-PROCESSOS.md`): Fase C, Task 3 — reescrita completa que mata
 * os quatro defeitos do D1.
 *
 * - **D1.1** — a tela agora ANCORA no MÊS ATIVO (`useMesAtivo`), não no
 *   relógio real: navegar para julho em Lançamentos e abrir Análises mostra
 *   julho, não "hoje".
 * - **D1.2** — a série mensal é a MESMA de `lib/agregacao.serieMensal` que a
 *   DRE/Painel já usam. `lib/analisesEmpresa.ts` (a segunda `serieMensal` do
 *   produto) está morto.
 * - **D1.3** — orçado × realizado usa `agregarOrcadoPorCentro`, a mesma conta
 *   da aba Orçamento (casa setor E categoria) — não a soma bruta antiga.
 * - **D1.4** — os cinco blocos declaram o código de microprocesso que
 *   efetivamente calculam; `2.5` agora carrega `projecaoFimDoMes`, o único
 *   forecast real do produto (spec D5).
 *
 * **As consultas são de graça:** as `queryKey` daqui são EXATAMENTE as que
 * `PainelPage`/`DrePage` já usam (mês ativo, mês anterior, janela de 6
 * meses, pendentes a pagar/a receber, orçamentos) — o TanStack Query serve
 * do cache, nenhuma consulta nova nasce.
 *
 * `montarFatosDoPeriodo` (Task 2) é o único caminho de número: esta página só
 * busca e delega. `PainelDeFatos` (Task 3) só desenha o que `fatos` devolve.
 *
 * Os TRÊS ESTADOS (erro → carregando → conteúdo) são decididos UMA VEZ aqui,
 * antes de montar `PainelDeFatos` — achado da Task 16: sem isto, uma falha
 * de rede cai em `itens = []` e a tela pinta uma apuração zerada
 * REAL-PARECENDO em vez de dizer que falhou.
 */
export function AnalisesEmpresaPage() {
  const { ano, mes, periodo, mesReferencia } = useMesAtivo();
  const { espacoId } = useEspacoAtivo();
  const nomeDoEspaco = useNomeDoEspacoAtivo();

  const anterior = useMemo(() => periodoAnterior(ano, mes), [ano, mes]);
  const periodoAnt = useMemo(() => periodoDoMes(anterior.ano, anterior.mes), [anterior]);
  // Memória de seis meses -- NÃO 12: a janela de 12 é da DRE (Fase C, Task 1).
  const inicioSerie = useMemo(() => inicioDaJanela(ano, mes, 6), [ano, mes]);

  const doMes = useTransacoes({ dataInicio: periodo.dataInicio, dataFim: periodo.dataFim });
  const doAnterior = useTransacoes({ dataInicio: periodoAnt.dataInicio, dataFim: periodoAnt.dataFim });
  const daSerie = useTransacoes({ dataInicio: inicioSerie, dataFim: periodo.dataFim });
  //  T16 (0067): aging e projeção somam SALDO -- a linha da view
  // `titulos_em_aberto` traz o saldo pronto; `Transacao` não carrega a baixa.
  const aPagar = useTitulosEmAberto('saida');
  const aReceber = useTitulosEmAberto('entrada');
  // Achado 1 da revisão final: sem o filtro, `listarOrcamentos` devolve TODAS
  // as linhas do espaço (todos os meses), e `agregarOrcadoPorCentro` somava o
  // `limite` de cada uma -- o orçado inflava por qualquer mês com orçamento
  // cadastrado, não só o mês ativo. Mesmo padrão de `OrcadoCompacto.tsx`.
  const orcamentosQuery = useOrcamentos({ mesReferencia });
  const setoresQuery = useSetores(espacoId);

  const erro =
    doMes.isError ||
    doAnterior.isError ||
    daSerie.isError ||
    aPagar.isError ||
    aReceber.isError ||
    orcamentosQuery.isError ||
    setoresQuery.isError;
  const carregando =
    !erro &&
    (doMes.isPending ||
      doAnterior.isPending ||
      daSerie.isPending ||
      aPagar.isPending ||
      aReceber.isPending ||
      orcamentosQuery.isPending ||
      setoresQuery.isPending);

  const nomeDoSetor = useMemo(() => {
    const setores = setoresQuery.data;
    return (setorId: UUID | null): string =>
      setorId === null ? 'Sem setor' : (setores?.find((s) => s.id === setorId)?.nome ?? 'Setor removido');
  }, [setoresQuery.data]);

  const pendentes = useMemo(() => [...(aPagar.data ?? []), ...(aReceber.data ?? [])], [aPagar.data, aReceber.data]);
  const serie = useMemo(() => serieMensal(daSerie.data ?? [], { ano, mes }, 6), [daSerie.data, ano, mes]);

  // `periodoAnt.rotulo` é "Julho de 2026"; a frase de variação do veredito
  // quer só o nome do mês, minúsculo -- mesmo recorte de `DrePage.tsx`
  // (`rotuloAnteriorCurto`).
  const rotuloAnteriorCurto = periodoAnt.rotulo.split(' de ')[0]?.toLowerCase() ?? periodoAnt.rotulo;

  const fatos = useMemo(() => {
    if (erro || carregando) return null;
    return montarFatosDoPeriodo({
      rotuloPeriodo: periodo.rotulo,
      rotuloAnterior: rotuloAnteriorCurto,
      itens: doMes.data ?? [],
      itensAnteriores: doAnterior.data ?? [],
      pendentes,
      orcamentos: orcamentosQuery.data ?? [],
      serie,
      nomeDoSetor,
      dataInicio: periodo.dataInicio,
      dataFim: periodo.dataFim,
      hojeISO: hojeBrasilISO(),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- doMes.data/doAnterior.data/orcamentosQuery.data já cobrem erro/carregando (derivados dos mesmos objetos de query)
  }, [erro, carregando, periodo, rotuloAnteriorCurto, doMes.data, doAnterior.data, pendentes, orcamentosQuery.data, serie, nomeDoSetor]);

  return (
    <div className="flex flex-col gap-4 p-6 lg:p-8">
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
          {doMes.data?.length ?? 0} lançamento{(doMes.data?.length ?? 0) === 1 ? '' : 's'}
        </span>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        {erro ? (
          <p role="alert" className="py-4 text-center text-sm text-negative">
            Não consegui carregar os fatos do período agora. Recarregue a página.
          </p>
        ) : carregando || fatos === null ? (
          <p className="py-4 text-center text-sm text-text-muted">Carregando…</p>
        ) : (
          <PainelDeFatos fatos={fatos} />
        )}

        {/* Coluna da leitura por IA -- Task 4: geração SOB DEMANDA (spec D4),
            nenhuma chamada acontece ao abrir a aba. `fatos` chega possivelmente
            `null` (consultas ainda em voo); `LeituraDaIA` já trata isso. */}
        <aside>
          <LeituraDaIA fatos={fatos} />
        </aside>
      </div>
    </div>
  );
}
