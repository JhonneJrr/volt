import { useMemo, useState } from 'react';
import { TrendingDown, TrendingUp } from 'lucide-react';
import { GlassCard } from '../../../components/ui';
import { cn } from '../../../components/ui/utils';
import { formatBRL, formatPercent, periodoAnterior, periodoDoMes } from '../../../lib/format';
import { useEspacoAtivo } from '../../../lib/espacoAtivoContexto';
import { useMesAtivo } from '../mesAtivoContexto';
import { useCategorias, useSetores, useTransacoes } from '../../../lib/hooks';
import { agregarPorCategoria, nomeDaCategoria, resultado, resultadoPorSetor, serieMensal } from '../../../lib/agregacao';
import type { Categoria, Transacao, UUID } from '../../../types';
import { corDoSetor } from '../hierarquia/corDoSetor';
import { CascataDre } from '../components/graficos/CascataDre';
import { AnelPorSetor, type FatiaDoAnel } from '../dre/AnelPorSetor';
import { BarrasDeCategoria, type ItemDeBarra } from '../dre/BarrasDeCategoria';
import { ControlesDaDre } from '../dre/ControlesDaDre';
import { Demonstrativo, type LinhaDoDemonstrativo } from '../dre/Demonstrativo';
import { MatrizPorSetor, type ColunaDaMatriz, type TotalDaMatriz } from '../dre/MatrizPorSetor';
import { MedidoresDaDre } from '../dre/MedidoresDaDre';
import { SerieDeResultado } from '../dre/SerieDeResultado';
import { useVisaoDaDre } from '../dre/visaoDaDre';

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
  const { ano, mes, periodo } = useMesAtivo();
  const { dataInicio, dataFim, rotulo } = periodo;
  const { data: itens, isPending, isError } = useTransacoes({ dataInicio, dataFim });
  const { data: categorias, isPending: categoriasPending } = useCategorias();

  // Task 7, Fase B: `AAAA-MM` do mês ativo -- o nome do arquivo CSV
  // (`dre-2026-08.csv`). Mesmo `padStart` de `periodoDoMes`, para o zero à
  // esquerda em meses de um dígito (agosto = "08", não "8").
  const mesReferencia = `${ano}-${String(mes).padStart(2, '0')}`;

  // Task 4, Fase B: o filtro de setor. `setorId` é `null` = "Todos os
  // setores" -- uma pergunta do momento, nunca lembrada em `localStorage`
  // (só a VISÃO é, na Task 6). Governa a tabela (Demonstrativo) e o cartão
  // de despesa (Task 5); os quatro medidores e o anel de receita NUNCA -- ver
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
  const { data: itensAnteriores } = useTransacoes({
    dataInicio: periodoAnt.dataInicio,
    dataFim: periodoAnt.dataFim,
  });

  // A série de seis meses precisa de uma janela larga, não só do mês ativo --
  // terceira consulta. `serieMensal` ignora em silêncio o que cai fora da
  // janela dela. ⚠️ Cinco chamadas de `periodoAnterior`, NUNCA `mes - 5`:
  // subtrair direto devolve mês 0, -1, -2… em janeiro-maio, e `periodoDoMes`
  // produz uma data inválida sem reclamar.
  const inicioDaSerie = useMemo(() => {
    let cursor = { ano, mes };
    for (let i = 0; i < 5; i += 1) cursor = periodoAnterior(cursor.ano, cursor.mes);
    return periodoDoMes(cursor.ano, cursor.mes).dataInicio;
  }, [ano, mes]);
  const { data: itensDaSerie } = useTransacoes({ dataInicio: inicioDaSerie, dataFim: periodo.dataFim });
  const serie = useMemo(() => serieMensal(itensDaSerie ?? [], { ano, mes }, 6), [itensDaSerie, ano, mes]);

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
  const totaisAnteriores = useMemo(() => resultado(itensAnteriores ?? []), [itensAnteriores]);
  const quantidadeDeSetores = useMemo(
    () => resultadoPorSetor(itens ?? []).filter((s) => s.setorId !== null).length,
    [itens],
  );
  const dadosResolvidos = !isPending && !isError;
  const margem = totais.receita > 0 ? formatPercent(totais.saldo / totais.receita) : '—';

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

      {/*
       * A faixa de controles (Task 4, Fase B): o filtro de setor + o
       * alternador de visão (Task 6) -- `ControlesDaDre` monta os dois.
       */}
      <div className="flex flex-none flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <Eyebrow codigo="2.3" texto="dre gerencial · apuração" />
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
        />
      </div>

      {/*
       * O TOPO NOVO da DRE (Task 2, Fase B): quatro medidores + a série de
       * seis meses + o anel de receita por setor (Task 4), SEMPRE da empresa
       * inteira -- ver o docblock de `MedidoresDaDre`/`AnelPorSetor`.
       * Gateado no mesmo `dadosResolvidos` da cascata logo abaixo (mesma
       * disciplina: nunca desenhar R$ 0,00 como se fosse resolvido durante
       * `isPending`/`isError`).
       */}
      {dadosResolvidos && (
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
          />
          <div className="grid gap-4 lg:grid-cols-[1fr_400px]">
            <GlassCard className="flex flex-col gap-3 p-5" data-testid="dre-secao-serie">
              <Eyebrow codigo="2.3" texto="resultado — seis meses" />
              <SerieDeResultado serie={serie} />
            </GlassCard>
            <GlassCard className="flex flex-col gap-3 p-5" data-testid="dre-secao-anel">
              <Eyebrow codigo="2.3" texto="receita por setor" />
              <AnelPorSetor fatias={fatiasPorSetor} receitaTotal={totais.receita} />
            </GlassCard>
          </div>
        </div>
      )}

      {/*
       * O Demonstrativo (Task 3) OU a Matriz por setor (Task 6, alternador)
       * + as barras de despesa por categoria (Task 5), lado a lado: as
       * barras leem o MESMO recorte (`nomeDoSetorEmFoco`/Task 4) nas DUAS
       * visões -- a Matriz também PÕE o recorte em foco (clique numa
       * coluna chama `setSetorId`, a MESMA função que `ControlesDaDre`
       * usa), então trocar de visão nunca perde o setor em foco.
       */}
      {dadosResolvidos && (
        <div className="grid gap-4 lg:grid-cols-[1fr_400px]">
          <GlassCard className="flex flex-col gap-3 p-5" data-testid="dre-secao-demonstrativo">
            <Eyebrow codigo="2.3" texto={visao === 'matriz' ? 'matriz por setor' : 'demonstrativo'} />
            {visao === 'matriz' ? (
              <MatrizPorSetor
                colunas={colunasDaMatriz}
                total={totalDaMatriz}
                setorEmFoco={setorId}
                aoFocarSetor={setSetorId}
                rotuloAnterior={rotuloAnteriorCurto}
              />
            ) : (
              <Demonstrativo linhas={linhasDemonstrativo} rotuloAnterior={rotuloAnteriorCurto} nomeDoSetorEmFoco={nomeDoSetorEmFoco} />
            )}
          </GlassCard>
          <GlassCard className="flex flex-col gap-3 p-5" data-testid="dre-secao-barras">
            <Eyebrow codigo="2.3" texto="despesa por categoria" />
            <BarrasDeCategoria
              itens={barrasDeDespesa}
              total={despesaDoRecorte}
              nomeDoSetor={nomeDoSetorEmFoco}
              corDaBarra={corDaBarraDoRecorte}
            />
          </GlassCard>
        </div>
      )}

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
