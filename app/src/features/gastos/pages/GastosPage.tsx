import { useMemo, useState } from 'react';
import { GlassCard, Button } from '../../../components/ui';
import {
  BarraProgressoOrcamento,
  DonutGastosPorCategoria,
  StatTile,
} from '../../../components/charts';
import type { FatiaCategoria } from '../../../components/charts';
import { formatBRL, formatPercent } from '../../../lib/format';
import type { Categoria, Conta, Transacao } from '../../../types';
import { useGastosData } from '../useGastosData';
import { AddGastoDialog } from '../components/AddGastoDialog';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { FiltrosGastos } from '../components/FiltrosGastos';
import type { Periodo } from '../components/FiltrosGastos';
import { ListaGastos } from '../components/ListaGastos';

function mesRefDe(data: Date): string {
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}`;
}

function rotuloMes(data: Date): string {
  const nome = data.toLocaleDateString('pt-BR', { month: 'long' });
  return `${nome.charAt(0).toUpperCase()}${nome.slice(1)} ${data.getFullYear()}`;
}

function noPeriodo(data: string, periodo: Periodo): boolean {
  if (periodo === 'mes') return true;
  const dia = Number(data.slice(8, 10));
  return periodo === 'primeira' ? dia <= 15 : dia >= 16;
}

function somar(itens: Transacao[]): number {
  return itens.reduce((acc, t) => acc + t.valor, 0);
}

function IconeSeta({ direcao }: { direcao: 'anterior' | 'proximo' }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden>
      <path
        d={direcao === 'anterior' ? 'M15 6l-6 6 6 6' : 'M9 6l6 6-6 6'}
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function BotaoMes({
  direcao,
  onClick,
}: {
  direcao: 'anterior' | 'proximo';
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={direcao === 'anterior' ? 'Mês anterior' : 'Próximo mês'}
      className="flex size-10 items-center justify-center rounded-pill border border-border-glass bg-surface text-text-secondary backdrop-blur-xl transition-colors duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover hover:text-text-primary focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
    >
      <IconeSeta direcao={direcao} />
    </button>
  );
}

function LoadingSkeleton() {
  return (
    <div className="flex flex-col gap-6" role="status" aria-live="polite">
      <span className="sr-only">Carregando gastos…</span>
      <div className="grid gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-28 animate-pulse rounded-glass bg-surface" />
        ))}
      </div>
      <div className="h-72 animate-pulse rounded-glass bg-surface" />
      <div className="h-56 animate-pulse rounded-glass bg-surface" />
    </div>
  );
}

function EmptyState({ onAdicionar }: { onAdicionar: () => void }) {
  return (
    <GlassCard className="flex flex-col items-center gap-4 py-14 text-center">
      <span
        aria-hidden
        className="flex size-16 items-center justify-center rounded-glass-lg bg-accent-soft text-3xl"
      >
        🧾
      </span>
      <div>
        <p className="text-lg font-semibold text-text-primary">Nenhum gasto por aqui</p>
        <p className="mx-auto mt-1 max-w-xs text-sm text-text-secondary">
          Nada lançado neste período. Que tal registrar sua primeira despesa?
        </p>
      </div>
      <Button onClick={onAdicionar}>Adicionar gasto</Button>
    </GlassCard>
  );
}

export function GastosPage() {
  const {
    loading,
    categorias,
    contas,
    orcamentos,
    transacoes,
    adicionarGasto,
    editarGasto,
    removerGasto,
  } = useGastosData();

  const [cursor, setCursor] = useState<Date>(() => {
    const hoje = new Date();
    return new Date(hoje.getFullYear(), hoje.getMonth(), 1);
  });
  const [categoriaSelecionada, setCategoriaSelecionada] = useState<string | null>(null);
  const [periodo, setPeriodo] = useState<Periodo>('mes');
  const [dialogAberto, setDialogAberto] = useState(false);
  const [gastoEmEdicao, setGastoEmEdicao] = useState<Transacao | null>(null);
  const [gastoParaExcluir, setGastoParaExcluir] = useState<Transacao | null>(null);

  const mesRef = mesRefDe(cursor);
  const cursorAnterior = new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1);
  const mesRefAnterior = mesRefDe(cursorAnterior);

  const categoriaPorId = useMemo(
    () => new Map<string, Categoria>(categorias.map((c) => [c.id, c])),
    [categorias],
  );
  const contaPorId = useMemo(
    () => new Map<string, Conta>(contas.map((c) => [c.id, c])),
    [contas],
  );

  // Só saídas.
  const saidas = useMemo(() => transacoes.filter((t) => t.tipo === 'saida'), [transacoes]);

  const baseMes = useMemo(
    () => saidas.filter((t) => t.data.slice(0, 7) === mesRef),
    [saidas, mesRef],
  );
  const basePeriodo = useMemo(
    () => baseMes.filter((t) => noPeriodo(t.data, periodo)),
    [baseMes, periodo],
  );

  const listaFiltrada = useMemo(() => {
    const arr = basePeriodo.filter(
      (t) => categoriaSelecionada === null || t.categoria_id === categoriaSelecionada,
    );
    return [...arr].sort((a, b) => {
      if (a.data !== b.data) return a.data < b.data ? 1 : -1;
      return a.criado_em < b.criado_em ? 1 : -1;
    });
  }, [basePeriodo, categoriaSelecionada]);

  const totalMes = useMemo(() => somar(baseMes), [baseMes]);
  const totalAnterior = useMemo(
    () => somar(saidas.filter((t) => t.data.slice(0, 7) === mesRefAnterior)),
    [saidas, mesRefAnterior],
  );

  // Agregação por categoria (do período em foco) para donut + maior categoria.
  const agregados = useMemo(() => {
    const somaPorCat = new Map<string, number>();
    for (const t of basePeriodo) {
      const chave = t.categoria_id ?? 'sem-categoria';
      somaPorCat.set(chave, (somaPorCat.get(chave) ?? 0) + t.valor);
    }
    return Array.from(somaPorCat.entries()).map(([id, valor]) => {
      const cat = categoriaPorId.get(id);
      return {
        id,
        nome: cat?.nome ?? 'Outros',
        icone: cat?.icone ?? '🏷️',
        valor,
        cor: cat?.cor,
      };
    });
  }, [basePeriodo, categoriaPorId]);

  const porCategoria = useMemo<FatiaCategoria[]>(
    () => agregados.map((a) => ({ categoria: a.nome, valor: a.valor, cor: a.cor })),
    [agregados],
  );

  const maiorCategoria = useMemo(() => {
    if (agregados.length === 0) return null;
    return agregados.reduce((maior, atual) => (atual.valor > maior.valor ? atual : maior));
  }, [agregados]);

  const totalPeriodo = somar(basePeriodo);

  // Sparkline: total por dia ao longo do mês.
  const sparklineMes = useMemo(() => {
    const dias = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
    const serie = new Array<number>(dias).fill(0);
    for (const t of baseMes) {
      const dia = Number(t.data.slice(8, 10));
      if (dia >= 1 && dia <= dias) serie[dia - 1] += t.valor;
    }
    return serie;
  }, [baseMes, cursor]);

  const orcamentosDoMes = useMemo(
    () => orcamentos.filter((o) => o.mes_referencia === mesRef),
    [orcamentos, mesRef],
  );

  // Delta vs. mês anterior. Gastar mais = tom negativo (mesmo com seta pra cima).
  const delta = useMemo(() => {
    if (totalAnterior <= 0) return undefined;
    const variacao = (totalMes - totalAnterior) / totalAnterior;
    const igual = Math.abs(totalMes - totalAnterior) < 0.005;
    const subiu = totalMes > totalAnterior;
    return {
      valor: formatPercent(variacao, { sinal: true }),
      direcao: (igual ? 'estavel' : subiu ? 'subiu' : 'desceu') as
        | 'estavel'
        | 'subiu'
        | 'desceu',
      tom: (igual ? 'neutral' : subiu ? 'negative' : 'positive') as
        | 'neutral'
        | 'negative'
        | 'positive',
      descricao: 'vs. mês anterior',
    };
  }, [totalMes, totalAnterior]);

  const hojeIso = new Date().toISOString().slice(0, 10);
  const dataPadrao = mesRef === mesRefDe(new Date()) ? hojeIso : `${mesRef}-01`;

  const semGastosNoPeriodo = basePeriodo.length === 0;

  return (
    <div className="flex flex-col gap-6">
      {/* Cabeçalho */}
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
            Gastos
          </h1>
          <div className="mt-1 flex items-center gap-2">
            <BotaoMes
              direcao="anterior"
              onClick={() =>
                setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))
              }
            />
            <span
              className="min-w-[9.5rem] text-center text-sm font-semibold text-text-primary"
              aria-live="polite"
            >
              {rotuloMes(cursor)}
            </span>
            <BotaoMes
              direcao="proximo"
              onClick={() =>
                setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))
              }
            />
          </div>
        </div>

        <Button className="hidden sm:inline-flex" onClick={() => setDialogAberto(true)}>
          <span aria-hidden className="text-base leading-none">
            +
          </span>
          Adicionar gasto
        </Button>
      </header>

      {loading ? (
        <LoadingSkeleton />
      ) : (
        <>
          <FiltrosGastos
            categorias={categorias}
            categoriaSelecionada={categoriaSelecionada}
            onCategoria={setCategoriaSelecionada}
            periodo={periodo}
            onPeriodo={setPeriodo}
          />

          {/* Indicadores */}
          <div className="grid gap-4 sm:grid-cols-3">
            <StatTile
              label="Gasto no período"
              valor={formatBRL(totalPeriodo)}
              delta={periodo === 'mes' ? delta : undefined}
              sparkline={periodo === 'mes' ? sparklineMes : undefined}
              cor="var(--color-negative)"
            />
            <StatTile
              label="Mês anterior"
              valor={formatBRL(totalAnterior)}
              delta={{ valor: rotuloMes(cursorAnterior), tom: 'neutral', descricao: 'total gasto' }}
            />
            <StatTile
              label="Maior categoria"
              valor={maiorCategoria ? maiorCategoria.nome : '—'}
              icone={maiorCategoria ? maiorCategoria.icone : undefined}
              cor={maiorCategoria?.cor ?? 'var(--color-accent)'}
              delta={
                maiorCategoria
                  ? {
                      valor: formatBRL(maiorCategoria.valor),
                      tom: 'neutral',
                      descricao:
                        totalPeriodo > 0
                          ? `${formatPercent(maiorCategoria.valor / totalPeriodo)} do total`
                          : undefined,
                    }
                  : undefined
              }
            />
          </div>

          {/* Donut + Orçamentos */}
          <div className="grid gap-6 lg:grid-cols-2">
            <GlassCard className="flex flex-col gap-4">
              <h2 className="text-lg font-semibold text-text-primary">Por categoria</h2>
              <DonutGastosPorCategoria data={porCategoria} labelTotal="Gasto" />
            </GlassCard>

            <GlassCard className="flex flex-col gap-4">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-lg font-semibold text-text-primary">Orçamentos</h2>
                <span className="text-xs text-text-muted">{rotuloMes(cursor)}</span>
              </div>
              {orcamentosDoMes.length > 0 ? (
                <div className="flex flex-col gap-4">
                  {orcamentosDoMes.map((orc) => {
                    const cat = categoriaPorId.get(orc.categoria_id);
                    const gasto = somar(
                      baseMes.filter((t) => t.categoria_id === orc.categoria_id),
                    );
                    return (
                      <BarraProgressoOrcamento
                        key={orc.id}
                        label={cat ? `${cat.icone} ${cat.nome}` : 'Categoria'}
                        gasto={gasto}
                        limite={orc.limite}
                        cor={cat?.cor}
                      />
                    );
                  })}
                </div>
              ) : (
                <p className="py-8 text-center text-sm text-text-muted">
                  Nenhum orçamento definido para este mês.
                </p>
              )}
            </GlassCard>
          </div>

          {/* Lista */}
          <GlassCard className="flex flex-col gap-4">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-lg font-semibold text-text-primary">Lançamentos</h2>
              <span className="text-sm text-text-secondary">
                {listaFiltrada.length}{' '}
                {listaFiltrada.length === 1 ? 'gasto' : 'gastos'}
              </span>
            </div>
            {semGastosNoPeriodo ? (
              <EmptyState onAdicionar={() => setDialogAberto(true)} />
            ) : listaFiltrada.length === 0 ? (
              <p className="py-10 text-center text-sm text-text-muted">
                Nenhum gasto nesta categoria neste período.
              </p>
            ) : (
              <ListaGastos
                transacoes={listaFiltrada}
                categoriaPorId={categoriaPorId}
                contaPorId={contaPorId}
                onEditar={setGastoEmEdicao}
              />
            )}
          </GlassCard>
        </>
      )}

      {/* FAB — mobile */}
      <button
        type="button"
        onClick={() => setDialogAberto(true)}
        aria-label="Adicionar gasto"
        className="fixed bottom-[calc(6rem_+_env(safe-area-inset-bottom))] right-4 z-40 flex size-14 items-center justify-center rounded-pill bg-accent-strong text-accent-contrast shadow-accent-glow transition-[transform,filter] duration-[var(--duration-fast)] ease-glass hover:brightness-110 active:scale-95 focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2 sm:hidden"
      >
        <svg viewBox="0 0 24 24" width="26" height="26" fill="none" aria-hidden>
          <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      </button>

      <AddGastoDialog
        open={dialogAberto || gastoEmEdicao !== null}
        onClose={() => {
          setDialogAberto(false);
          setGastoEmEdicao(null);
        }}
        registroEmEdicao={gastoEmEdicao}
        onSalvar={(input) => {
          if (gastoEmEdicao) editarGasto(gastoEmEdicao.id, input);
          else adicionarGasto(input);
          setDialogAberto(false);
          setGastoEmEdicao(null);
        }}
        onExcluir={() => {
          if (gastoEmEdicao) {
            setGastoParaExcluir(gastoEmEdicao);
            setGastoEmEdicao(null);
          }
        }}
        categorias={categorias}
        contas={contas}
        dataPadrao={dataPadrao}
      />

      <ConfirmDialog
        open={gastoParaExcluir !== null}
        onClose={() => setGastoParaExcluir(null)}
        titulo="Excluir gasto?"
        descricao={
          gastoParaExcluir
            ? `“${gastoParaExcluir.descricao}” será removido. Esta ação não pode ser desfeita.`
            : 'Esta ação não pode ser desfeita.'
        }
        confirmLabel="Excluir gasto"
        onConfirm={() => {
          if (gastoParaExcluir) removerGasto(gastoParaExcluir.id);
          setGastoParaExcluir(null);
        }}
      />
    </div>
  );
}
