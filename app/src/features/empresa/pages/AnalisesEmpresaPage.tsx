import { useMemo } from 'react';
import { GlassCard } from '../../../components/ui';
import { serieMensal } from '../../../lib/agregacao';
import { hojeBrasilISO, inicioDaJanela, periodoAnterior, periodoDoMes } from '../../../lib/format';
import { useEspacoAtivo } from '../../../lib/espacoAtivoContexto';
import { useOrcamentos, useSetores, useTransacoes } from '../../../lib/hooks';
import { montarFatosDoPeriodo } from '../analises/fatosDoPeriodo';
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
  const { ano, mes, periodo } = useMesAtivo();
  const { espacoId } = useEspacoAtivo();

  const anterior = useMemo(() => periodoAnterior(ano, mes), [ano, mes]);
  const periodoAnt = useMemo(() => periodoDoMes(anterior.ano, anterior.mes), [anterior]);
  // Memória de seis meses -- NÃO 12: a janela de 12 é da DRE (Fase C, Task 1).
  const inicioSerie = useMemo(() => inicioDaJanela(ano, mes, 6), [ano, mes]);

  const doMes = useTransacoes({ dataInicio: periodo.dataInicio, dataFim: periodo.dataFim });
  const doAnterior = useTransacoes({ dataInicio: periodoAnt.dataInicio, dataFim: periodoAnt.dataFim });
  const daSerie = useTransacoes({ dataInicio: inicioSerie, dataFim: periodo.dataFim });
  const aPagar = useTransacoes({ tipo: 'saida', efetivada: false });
  const aReceber = useTransacoes({ tipo: 'entrada', efetivada: false });
  const orcamentosQuery = useOrcamentos();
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
    <div className="grid gap-4 p-6 lg:grid-cols-[1fr_380px] lg:p-8">
      {erro ? (
        <p role="alert" className="py-4 text-center text-sm text-negative">
          Não consegui carregar os fatos do período agora. Recarregue a página.
        </p>
      ) : carregando || fatos === null ? (
        <p className="py-4 text-center text-sm text-text-muted">Carregando…</p>
      ) : (
        <PainelDeFatos fatos={fatos} />
      )}

      {/* Coluna da leitura por IA -- placeholder inerte nesta task (Task 4
          conecta a leitura de verdade). Sem botão, sem chamada de rede. */}
      <aside>
        <GlassCard className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold text-text-primary">Leitura</h2>
          <p className="text-sm text-text-secondary">
            A leitura por IA deste período ainda não está ligada aqui.
          </p>
        </GlassCard>
      </aside>
    </div>
  );
}
