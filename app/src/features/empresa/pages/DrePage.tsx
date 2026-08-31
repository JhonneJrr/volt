import { useMemo, useState } from 'react';
import { GlassCard } from '../../../components/ui';
import { inicioDaJanela, periodoAnterior, periodoDoMes } from '../../../lib/format';
import { useEspacoAtivo } from '../../../lib/espacoAtivoContexto';
import { useMesAtivo } from '../mesAtivoContexto';
import { useCategorias, useSetores, useTransacoes } from '../../../lib/hooks';
import { agregarPorCategoria, nomeDaCategoria, resultado, resultadoPorSetor, serieMensal } from '../../../lib/agregacao';
import type { Categoria, Transacao, UUID } from '../../../types';
import { corDoSetor } from '../hierarquia/corDoSetor';
import { useNomeDoEspacoAtivo } from '../../espacos/useNomeDoEspacoAtivo';
import { AnelPorSetor, type FatiaDoAnel } from '../dre/AnelPorSetor';
import { BarrasDeCategoria, type ItemDeBarra } from '../dre/BarrasDeCategoria';
import { ControlesDaDre, ID_PAINEL_VISAO, ID_TAB_DEMONSTRATIVO, ID_TAB_MATRIZ } from '../dre/ControlesDaDre';
import { Demonstrativo, type LinhaDoDemonstrativo } from '../dre/Demonstrativo';
import { EsqueletoDaDre, EstadoErroDaDre, EstadoVazioDaDre } from '../dre/EstadosDaDre';
import { MatrizPorSetor, type ColunaDaMatriz, type TotalDaMatriz } from '../dre/MatrizPorSetor';
import { MedidoresDaDre } from '../dre/MedidoresDaDre';
import { SeletorDeJanela, type JanelaDaSerie } from '../dre/SeletorDeJanela';
import { SerieDeResultado } from '../dre/SerieDeResultado';
import { useVisaoDaDre } from '../dre/visaoDaDre';
import { RotuloDeMicroprocesso } from '../components/RotuloDeMicroprocesso';

/**
 * As três linhas contábeis do Demonstrativo (Task 3, Fase B) a partir das
 * mesmas funções puras que o resto da DRE já usa (`resultado`/
 * `agregarPorCategoria`/`nomeDaCategoria`) — nenhuma soma nova aqui, só
 * remontagem no formato `LinhaDoDemonstrativo` que o componente pede. A
 * variação (`variacao()`) é calculada DENTRO de `Demonstrativo.tsx`, não
 * aqui: esta função só entrega valor atual + valor anterior.
 *
 * `itens`/`itensAnteriores` já chegam recortados pelo setor em foco (Task 4)
 * — é por isso que "% da receita" aqui embaixo é sempre sobre a receita do
 * RECORTE, nunca a da empresa: `totais.receita` já É a do recorte.
 */
function construirLinhasDoDemonstrativo(
  itens: Transacao[],
  itensAnteriores: Transacao[],
  categorias: Categoria[] | undefined,
  categoriasPending: boolean,
): LinhaDoDemonstrativo[] {
  const totais = resultado(itens);
  const totaisAnteriores = resultado(itensAnteriores);
  const porCategoria = agregarPorCategoria(itens);
  const porCategoriaAnterior = agregarPorCategoria(itensAnteriores);

  function pctDaReceita(valor: number): number | null {
    return totais.receita > 0 ? valor / totais.receita : null;
  }

  function filhosDe(campo: 'receita' | 'despesa'): LinhaDoDemonstrativo['filhos'] {
    return porCategoria
      .filter((l) => l[campo] > 0)
      .map((l) => ({
        id: l.categoriaId,
        rotulo: nomeDaCategoria(l.categoriaId, categorias, categoriasPending),
        valor: l[campo],
        pctReceita: pctDaReceita(l[campo]),
        valorAnterior: porCategoriaAnterior.find((a) => a.categoriaId === l.categoriaId)?.[campo] ?? 0,
      }))
      .sort((a, b) => b.valor - a.valor);
  }

  return [
    {
      chave: 'receita',
      rotulo: 'Receita',
      valor: totais.receita,
      pctReceita: pctDaReceita(totais.receita),
      valorAnterior: totaisAnteriores.receita,
      filhos: filhosDe('receita'),
    },
    {
      chave: 'despesas',
      rotulo: 'Despesas',
      valor: totais.despesa,
      pctReceita: pctDaReceita(totais.despesa),
      valorAnterior: totaisAnteriores.despesa,
      filhos: filhosDe('despesa'),
    },
    {
      chave: 'resultado',
      rotulo: 'Resultado',
      valor: totais.saldo,
      pctReceita: pctDaReceita(totais.saldo),
      valorAnterior: totaisAnteriores.saldo,
      filhos: [],
    },
  ];
}

/**
 * DRE gerencial (microprocesso `2.3`, apuração da DRE gerencial — ver
 * `docs/MAPA-DE-PROCESSOS.md`) do mês corrente: quatro medidores, a série de
 * resultado com janela 3/6/12 (Fase C, Task 1 — `SeletorDeJanela.tsx`), o
 * anel de receita por setor, e o Demonstrativo (ou a Matriz
 * por setor, Task 6) + barras de despesa. Toda soma é função pura
 * (`agregarPorCategoria`/`resultado`/`resultadoPorSetor`, `lib/agregacao.ts`)
 * — esta tela só busca as transações do período via `useTransacoes` e
 * desenha o que as funções devolvem.
 *
 * Os TRÊS ESTADOS (Task 8) são mutuamente exclusivos: `isPending` mostra
 * `EsqueletoDaDre`, `isError` mostra `EstadoErroDaDre` (com `refetch`, nunca
 * `location.reload()`), e só então o conteúdo real decide entre "vazio"
 * (`itens` resolvido e vazio — `EstadoVazioDaDre`) e a tela cheia. Os quatro
 * medidores continuam visíveis no estado vazio (eles gateiam só em
 * `dadosResolvidos`, nunca em "tem lançamento") — só o par
 * Demonstrativo/Matriz + barras vira o cartão de vazio, porque é ali que uma
 * tabela de zeros afirmaria um resultado que ninguém apurou.
 */
export function DrePage() {
  const { ano, mes, periodo } = useMesAtivo();
  const { dataInicio, dataFim, rotulo } = periodo;
  const { data: itens, isPending, isError, refetch } = useTransacoes({ dataInicio, dataFim });
  const { data: categorias, isPending: categoriasPending } = useCategorias();
  const nomeDoEspaco = useNomeDoEspacoAtivo();

  // Task 7, Fase B: `AAAA-MM` do mês ativo -- o nome do arquivo CSV
  // (`dre-2026-08.csv`). Mesmo `padStart` de `periodoDoMes`, para o zero à
  // esquerda em meses de um dígito (agosto = "08", não "8").
  const mesReferencia = `${ano}-${String(mes).padStart(2, '0')}`;

  // Task 4, Fase B: o filtro de setor. `setorId` é `null` = "Todos os
  // setores" -- uma pergunta do momento, nunca lembrada em `localStorage`
  // (só a VISÃO é, na Task 6). Governa o Demonstrativo/Matriz e as barras de
  // despesa (Task 5); os quatro medidores e o anel de receita NUNCA -- ver
  // o docblock de `MedidoresDaDre`/`AnelPorSetor`.
  const { espacoId } = useEspacoAtivo();
  const { data: setores } = useSetores(espacoId);
  const [setorId, setSetorId] = useState<UUID | null>(null);

  // Task 6, Fase B: o alternador de visão (Demonstrativo/Matriz), lembrado
  // em `localStorage` -- ver `visaoDaDre.ts`.
  const [visao, aoMudarVisao] = useVisaoDaDre();

  // Período de comparação: o mês anterior -- alimenta os selos de variação
  // da faixa de medidores (Task 2, Fase B). Query separada: filtro (data)
  // diferente da consulta acima, então o TanStack Query já a mantém à parte.
  const anterior = useMemo(() => periodoAnterior(ano, mes), [ano, mes]);
  const periodoAnt = useMemo(() => periodoDoMes(anterior.ano, anterior.mes), [anterior]);
  const {
    data: itensAnteriores,
    isPending: itensAnterioresPending,
    isError: itensAnterioresError,
    refetch: refetchAnteriores,
  } = useTransacoes({
    dataInicio: periodoAnt.dataInicio,
    dataFim: periodoAnt.dataFim,
  });
  // Achado da revisão final da Fase B: sem este flag, uma falha SÓ nesta
  // consulta (ou nas três juntas, com `refetch()` reanimando só a primeira)
  // deixava `itensAnteriores` em `undefined` -- `totaisAnteriores` virava
  // `{receita:0, despesa:0, saldo:0}` e a tela mentia "VS. JULHO R$ 0,00" no
  // medidor / "R$ 0" na coluna "Período anterior" do Demonstrativo, como se
  // o mês anterior tivesse fechado zerado. `MedidoresDaDre`/`Demonstrativo`
  // trocam esses números por "—" quando o flag está `true`.
  const comparacaoIndisponivel = itensAnterioresPending || itensAnterioresError;

  // Fase C, Task 1: o seletor 3/6/12 mora no cabeçalho do card da série.
  // Pergunta do momento, não lembrada em `localStorage` -- ver o docblock de
  // `SeletorDeJanela.tsx`.
  const [janela, setJanela] = useState<JanelaDaSerie>(6);

  // A consulta é SEMPRE de 12 meses -- a maior janela possível. Trocar
  // 3↔6↔12 vira fatiamento no cliente (`serieMensal` ignora em silêncio o
  // que cai fora da janela dela), sem `queryKey` nova, sem piscar
  // "carregando" no card. Ver o plano da Task 1 (Fase C).
  const inicioDaSerie = useMemo(() => inicioDaJanela(ano, mes, 12), [ano, mes]);
  const {
    data: itensDaSerie,
    isPending: itensDaSeriePending,
    isError: itensDaSerieError,
    refetch: refetchSerie,
  } = useTransacoes({
    dataInicio: inicioDaSerie,
    dataFim: periodo.dataFim,
  });
  // Mesma classe de defeito de `comparacaoIndisponivel` acima, achado na
  // MESMA revisão final: sem este flag, uma falha SÓ nesta consulta (as
  // outras duas OK) deixava `itensDaSerie` em `undefined` -- `serieMensal`
  // recebia `[]` e desenhava os seis meses do gráfico em R$ 0,00, como se
  // fosse apuração real. `SerieDeResultado` troca o desenho por um aviso
  // quando o flag está `true`.
  const serieIndisponivel = itensDaSeriePending || itensDaSerieError;
  const serie = useMemo(
    () => serieMensal(itensDaSerie ?? [], { ano, mes }, janela),
    [itensDaSerie, ano, mes, janela],
  );

  const totais = useMemo(() => resultado(itens ?? []), [itens]);
  const totaisAnteriores = useMemo(() => resultado(itensAnteriores ?? []), [itensAnteriores]);
  const quantidadeDeSetores = useMemo(
    () => resultadoPorSetor(itens ?? []).filter((s) => s.setorId !== null).length,
    [itens],
  );
  const dadosResolvidos = !isPending && !isError;
  // Task 8, Fase B: "vazio" é a EMPRESA inteira sem lançamento nenhum no mês
  // -- não o recorte de setor (um setor sem movimento com a empresa cheia é
  // um resultado zerado LEGÍTIMO daquele recorte, não o estado vazio da
  // tela). Só decide algo depois de `dadosResolvidos`: `itens` ainda é
  // `undefined` durante `isPending`, e `[]` aqui em cima seria "vazio" por
  // engano antes da consulta sequer voltar.
  const vazio = dadosResolvidos && (itens ?? []).length === 0;

  // `periodoAnt.rotulo` é "Julho de 2026" (formato de `periodoDoMes`); os
  // medidores e o Demonstrativo querem só o nome do mês, minúsculo: "julho".
  const rotuloAnteriorCurto = periodoAnt.rotulo.split(' de ')[0]?.toLowerCase() ?? periodoAnt.rotulo;

  // Task 4, Fase B: o RECORTE que a tabela e o cartão de despesa enxergam --
  // a empresa inteira quando `setorId` é `null`, só as transações do setor
  // em foco senão. Os medidores/anel/série continuam lendo `itens`/
  // `itensAnteriores` (não filtrados) diretamente -- são sempre a empresa.
  const itensDoRecorte = useMemo(
    () => (setorId === null ? (itens ?? []) : (itens ?? []).filter((t) => t.setor_id === setorId)),
    [itens, setorId],
  );
  const itensAnterioresDoRecorte = useMemo(
    () => (setorId === null ? (itensAnteriores ?? []) : (itensAnteriores ?? []).filter((t) => t.setor_id === setorId)),
    [itensAnteriores, setorId],
  );
  const nomeDoSetorEmFoco = useMemo(
    () => (setorId === null ? null : (setores?.find((s) => s.id === setorId)?.nome ?? 'Setor removido')),
    [setorId, setores],
  );

  // Task 3, Fase B: as três linhas do Demonstrativo, do RECORTE em foco.
  const linhasDemonstrativo = useMemo(
    () => construirLinhasDoDemonstrativo(itensDoRecorte, itensAnterioresDoRecorte, categorias, categoriasPending),
    [itensDoRecorte, itensAnterioresDoRecorte, categorias, categoriasPending],
  );

  // Task 5, Fase B: "para onde vai a despesa" -- categorias de despesa do
  // MESMO recorte que o Demonstrativo (`itensDoRecorte`), nunca a empresa.
  // `pct` é sobre o total de despesa do recorte, não da empresa -- mesma
  // regra da coluna "% da receita" do Demonstrativo, mas com o próprio total
  // de despesa como base (é o que faz a soma das linhas fechar em 100%).
  const despesaDoRecorte = useMemo(() => resultado(itensDoRecorte).despesa, [itensDoRecorte]);
  const barrasDeDespesa = useMemo<ItemDeBarra[]>(() => {
    const porCategoria = agregarPorCategoria(itensDoRecorte).filter((l) => l.despesa > 0);
    return porCategoria.map((l) => ({
      id: l.categoriaId,
      rotulo: nomeDaCategoria(l.categoriaId, categorias, categoriasPending),
      valor: l.despesa,
      pct: despesaDoRecorte > 0 ? l.despesa / despesaDoRecorte : 0,
    }));
  }, [itensDoRecorte, categorias, categoriasPending, despesaDoRecorte]);
  // A cor da barra é a do setor em foco (`corDoSetor()`, sempre) -- ou o
  // token de acento único do app quando o recorte é a empresa inteira.
  const corDaBarraDoRecorte = useMemo(() => {
    if (setorId === null) return 'var(--color-accent)';
    const setor = setores?.find((s) => s.id === setorId) ?? null;
    return corDoSetor({ id: setorId, cor: setor?.cor ?? null });
  }, [setorId, setores]);

  // Task 4, Fase B: as fatias do anel -- SEMPRE da empresa inteira (`itens`
  // não filtrado), nunca do setor em foco. `null` (Sem setor) nunca é
  // descartado, mesma disciplina de `resultadoPorSetor`. Fatia sem receita
  // nenhuma não teria o que desenhar ("de onde vem a receita" não responde
  // com 0), por isso o filtro `s.receita > 0`.
  const fatiasPorSetor = useMemo<FatiaDoAnel[]>(() => {
    const porSetor = resultadoPorSetor(itens ?? []).filter((s) => s.receita > 0);
    const receitaTotalSetores = porSetor.reduce((acc, s) => acc + s.receita, 0);
    return porSetor
      .map((s) => {
        const setor = s.setorId === null ? null : (setores?.find((x) => x.id === s.setorId) ?? null);
        return {
          setorId: s.setorId,
          nome: s.setorId === null ? 'Sem setor' : (setor?.nome ?? 'Setor removido'),
          cor: corDoSetor({ id: s.setorId, cor: setor?.cor ?? null }),
          receita: s.receita,
          pct: receitaTotalSetores > 0 ? s.receita / receitaTotalSetores : 0,
        };
      })
      .sort((a, b) => b.receita - a.receita);
  }, [itens, setores]);

  // Task 6, Fase B: as colunas da Matriz por setor -- SEMPRE da empresa
  // inteira (`itens`/`itensAnteriores` não filtrados: a Matriz É o recorte
  // "todos os setores lado a lado", filtrar entraria em conflito com o que
  // ela existe para mostrar). `resultadoPorSetor` já inclui o balde `null`
  // ("Sem setor") quando há transação sem setor no período -- mesma
  // disciplina de `fatiasPorSetor`, sem o filtro `receita > 0` (a Matriz
  // também mostra setor que só tem despesa).
  const colunasDaMatriz = useMemo<ColunaDaMatriz[]>(() => {
    const atual = resultadoPorSetor(itens ?? []);
    const anteriorPorSetor = resultadoPorSetor(itensAnteriores ?? []);
    return atual
      .map((s) => {
        const setor = s.setorId === null ? null : (setores?.find((x) => x.id === s.setorId) ?? null);
        const ant = anteriorPorSetor.find((a) => a.setorId === s.setorId);
        return {
          setorId: s.setorId,
          nome: s.setorId === null ? 'Sem setor' : (setor?.nome ?? 'Setor removido'),
          cor: corDoSetor({ id: s.setorId, cor: setor?.cor ?? null }),
          receita: s.receita,
          despesa: s.despesa,
          saldo: s.saldo,
          receitaAnterior: ant?.receita ?? 0,
          despesaAnterior: ant?.despesa ?? 0,
          saldoAnterior: ant?.saldo ?? 0,
        };
      })
      .sort((a, b) => b.receita - a.receita);
  }, [itens, itensAnteriores, setores]);

  const totalDaMatriz = useMemo<TotalDaMatriz>(
    () => ({
      receita: totais.receita,
      despesa: totais.despesa,
      saldo: totais.saldo,
      receitaAnterior: totaisAnteriores.receita,
      despesaAnterior: totaisAnteriores.despesa,
      saldoAnterior: totaisAnteriores.saldo,
    }),
    [totais, totaisAnteriores],
  );

  return (
    <div data-dre className="flex flex-col gap-6 p-6 lg:p-8">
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
          {(itens ?? []).length} lançamento{(itens ?? []).length === 1 ? '' : 's'}
        </span>
      </div>

      {/*
       * A faixa de controles (Task 4, Fase B): o filtro de setor + o
       * alternador de visão (Task 6) -- `ControlesDaDre` monta os dois.
       */}
      <div className="flex flex-none flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <RotuloDeMicroprocesso codigo="2.3" texto="dre gerencial · apuração" />
        </div>
        <ControlesDaDre
          setores={setores ?? []}
          setorId={setorId}
          aoMudarSetor={setSetorId}
          visao={visao}
          aoMudarVisao={aoMudarVisao}
          linhasParaCsv={linhasDemonstrativo}
          rotuloPeriodo={periodo.rotulo}
          mesReferencia={mesReferencia}
          csvDesabilitado={!dadosResolvidos || vazio}
        />
      </div>

      {/*
       * Task 8, Fase B — os três estados são mutuamente exclusivos:
       * carregando (esqueleto que reserva a altura final de cada peça) →
       * erro (com "tentar de novo", nunca `location.reload()`) → conteúdo.
       * Dentro do conteúdo, um QUARTO ramo: vazio (a empresa inteira sem
       * lançamento no mês) troca só o par Demonstrativo/Matriz + barras por
       * `EstadoVazioDaDre` -- os medidores continuam de pé, ver o docblock
       * de `DrePage` no topo do arquivo.
       */}
      {isPending ? (
        <EsqueletoDaDre />
      ) : isError ? (
        // Achado da revisão final da Fase B: o cenário comum é as TRÊS
        // consultas falharem juntas (mesmo endpoint fora do ar) -- reanimar
        // só a primeira (`refetch()`) deixava as outras duas presas em erro
        // mesmo depois do usuário clicar "Tentar de novo".
        <EstadoErroDaDre
          aoTentarNovamente={() => {
            void refetch();
            void refetchAnteriores();
            void refetchSerie();
          }}
        />
      ) : (
        <>
          <div className="flex flex-col gap-4">
            <MedidoresDaDre
              receita={totais.receita}
              despesa={totais.despesa}
              saldo={totais.saldo}
              receitaAnterior={totaisAnteriores.receita}
              despesaAnterior={totaisAnteriores.despesa}
              saldoAnterior={totaisAnteriores.saldo}
              rotuloAnterior={rotuloAnteriorCurto}
              quantidadeDeSetores={quantidadeDeSetores}
              comparacaoIndisponivel={comparacaoIndisponivel}
            />
            <div className="grid gap-4 lg:grid-cols-[1fr_400px]">
              <GlassCard className="cartao-terminal flex flex-col gap-3 p-5" data-testid="dre-secao-serie">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <RotuloDeMicroprocesso codigo="2.3" texto={`resultado — ${janela} meses`} />
                  </div>
                  <SeletorDeJanela janela={janela} aoMudar={setJanela} />
                </div>
                <SerieDeResultado serie={serie} indisponivel={serieIndisponivel} />
              </GlassCard>
              <GlassCard className="cartao-terminal flex flex-col gap-3 p-5" data-testid="dre-secao-anel">
                <RotuloDeMicroprocesso codigo="2.3" texto="receita por setor" />
                <AnelPorSetor fatias={fatiasPorSetor} receitaTotal={totais.receita} />
              </GlassCard>
            </div>
          </div>

          {vazio ? (
            <EstadoVazioDaDre rotuloPeriodo={rotulo} />
          ) : (
            /*
             * O Demonstrativo (Task 3) OU a Matriz por setor (Task 6,
             * alternador) + as barras de despesa por categoria (Task 5),
             * lado a lado: as barras leem o MESMO recorte
             * (`nomeDoSetorEmFoco`/Task 4) nas DUAS visões -- a Matriz
             * também PÕE o recorte em foco (clique numa coluna chama
             * `setSetorId`, a MESMA função que `ControlesDaDre` usa), então
             * trocar de visão nunca perde o setor em foco.
             */
            <div className="grid gap-4 lg:grid-cols-[1fr_400px]">
              {/*
               * O trio `id`/`role="tabpanel"`/`aria-labelledby` que fecha o
               * padrão ARIA de tabs do alternador (`AlternadorDeVisao`,
               * `ControlesDaDre.tsx`) -- achado Importante da revisão do
               * fix round. UM painel só (não um por aba, como
               * `HierarquiaPage.tsx` tem): o conteúdo já alterna
               * condicionalmente (Demonstrativo OU Matriz), então
               * `aria-labelledby` é quem muda, apontando pro tab ativo.
               */}
              <GlassCard
                className="cartao-terminal flex flex-col gap-3 p-5"
                data-testid="dre-secao-demonstrativo"
                id={ID_PAINEL_VISAO}
                role="tabpanel"
                aria-labelledby={visao === 'matriz' ? ID_TAB_MATRIZ : ID_TAB_DEMONSTRATIVO}
              >
                <RotuloDeMicroprocesso codigo="2.3" texto={visao === 'matriz' ? 'matriz por setor' : 'demonstrativo'} />
                {visao === 'matriz' ? (
                  <MatrizPorSetor
                    colunas={colunasDaMatriz}
                    total={totalDaMatriz}
                    setorEmFoco={setorId}
                    aoFocarSetor={setSetorId}
                    rotuloAnterior={rotuloAnteriorCurto}
                  />
                ) : (
                  <Demonstrativo
                    linhas={linhasDemonstrativo}
                    rotuloAnterior={rotuloAnteriorCurto}
                    nomeDoSetorEmFoco={nomeDoSetorEmFoco}
                    comparacaoIndisponivel={comparacaoIndisponivel}
                  />
                )}
              </GlassCard>
              <GlassCard className="cartao-terminal flex flex-col gap-3 p-5" data-testid="dre-secao-barras">
                <RotuloDeMicroprocesso codigo="2.3" texto="despesa por categoria" />
                <BarrasDeCategoria
                  itens={barrasDeDespesa}
                  total={despesaDoRecorte}
                  nomeDoSetor={nomeDoSetorEmFoco}
                  corDaBarra={corDaBarraDoRecorte}
                />
              </GlassCard>
            </div>
          )}
        </>
      )}
    </div>
  );
}
