import { useMemo, useState } from 'react';
import { Button, GlassCard } from '../../../components/ui';
import { StatTile } from '../../../components/charts';
import { formatBRL, formatPercent } from '../../../lib/format';
import type { Aporte, Meta } from '../../../types';
import { useMetasData } from '../useMetasData';
import { CardMeta } from '../components/CardMeta';
import { AddMetaDialog } from '../components/AddMetaDialog';
import { AddAporteDialog } from '../components/AddAporteDialog';
import { DetalheMetaDialog } from '../components/DetalheMetaDialog';
import { ConfirmDialog } from '../../gastos/components/ConfirmDialog';

function LoadingSkeleton() {
  return (
    <div className="flex flex-col gap-6" role="status" aria-live="polite">
      <span className="sr-only">Carregando metas…</span>
      <div className="grid gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-28 animate-pulse rounded-glass bg-surface" />
        ))}
      </div>
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-80 animate-pulse rounded-glass bg-surface" />
        ))}
      </div>
    </div>
  );
}

function EmptyState({ onCriar }: { onCriar: () => void }) {
  return (
    <GlassCard className="flex flex-col items-center gap-4 py-16 text-center">
      <span
        aria-hidden
        className="flex size-16 items-center justify-center rounded-glass-lg bg-accent-soft text-3xl"
      >
        🎯
      </span>
      <div>
        <p className="text-lg font-semibold text-text-primary">Nenhuma meta ainda</p>
        <p className="mx-auto mt-1 max-w-xs text-sm text-text-secondary">
          Defina um objetivo — uma reserva, uma viagem, aquele sonho — e acompanhe cada
          passo rumo a ele.
        </p>
      </div>
      <Button onClick={onCriar}>Crie sua primeira meta</Button>
    </GlassCard>
  );
}

export function MetasPage() {
  const {
    loading,
    metas,
    aportes,
    adicionarAporte,
    criarMeta,
    editarMeta,
    removerMeta,
    editarAporte,
    removerAporte,
  } = useMetasData();

  const [novaMetaAberta, setNovaMetaAberta] = useState(false);
  const [aporteMeta, setAporteMeta] = useState<Meta | null>(null);
  const [detalheMeta, setDetalheMeta] = useState<Meta | null>(null);
  const [metaEmEdicao, setMetaEmEdicao] = useState<Meta | null>(null);
  const [metaParaExcluir, setMetaParaExcluir] = useState<Meta | null>(null);
  const [aporteEmEdicao, setAporteEmEdicao] = useState<{ meta: Meta; aporte: Aporte } | null>(
    null,
  );
  const [aporteParaExcluir, setAporteParaExcluir] = useState<{ meta: Meta; aporte: Aporte } | null>(
    null,
  );

  // Aportes agrupados por meta, para não filtrar a lista inteira em cada card.
  const aportesPorMeta = useMemo(() => {
    const mapa = new Map<string, Aporte[]>();
    for (const a of aportes) {
      const lista = mapa.get(a.meta_id);
      if (lista) lista.push(a);
      else mapa.set(a.meta_id, [a]);
    }
    return mapa;
  }, [aportes]);

  // Valor guardado por meta = soma dos seus aportes.
  const guardadoPorMeta = useMemo(() => {
    const mapa = new Map<string, number>();
    for (const a of aportes) mapa.set(a.meta_id, (mapa.get(a.meta_id) ?? 0) + a.valor);
    return mapa;
  }, [aportes]);

  const naoArquivadas = useMemo(
    () => metas.filter((m) => m.status !== 'arquivada'),
    [metas],
  );

  const resumo = useMemo(() => {
    let guardado = 0;
    let alvos = 0;
    let ativas = 0;
    let concluidas = 0;
    for (const m of naoArquivadas) {
      guardado += guardadoPorMeta.get(m.id) ?? 0;
      alvos += m.valor_alvo;
      if (m.status === 'concluida') concluidas += 1;
      else ativas += 1;
    }
    return { guardado, alvos, ativas, concluidas };
  }, [naoArquivadas, guardadoPorMeta]);

  // Ativas primeiro, concluídas por último (mantém o brilho de progresso no topo).
  const metasOrdenadas = useMemo(() => {
    const peso = (m: Meta) => (m.status === 'concluida' ? 1 : 0);
    return [...naoArquivadas].sort((a, b) => peso(a) - peso(b));
  }, [naoArquivadas]);

  const hojeIso = new Date().toISOString().slice(0, 10);
  const semMetas = naoArquivadas.length === 0;

  // Reflete os aportes recém-criados no diálogo aberto (detalhe/aporte).
  const detalheAtual = detalheMeta
    ? metas.find((m) => m.id === detalheMeta.id) ?? detalheMeta
    : null;

  function abrirAporte(meta: Meta) {
    setAporteMeta(meta);
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Cabeçalho */}
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
            Metas
          </h1>
          <p className="mt-1 text-sm text-text-secondary">
            Seus objetivos e o quanto falta para cada um.
          </p>
        </div>

        <Button className="hidden sm:inline-flex" onClick={() => setNovaMetaAberta(true)}>
          <span aria-hidden className="text-base leading-none">
            +
          </span>
          Nova meta
        </Button>
      </header>

      {loading ? (
        <LoadingSkeleton />
      ) : semMetas ? (
        <EmptyState onCriar={() => setNovaMetaAberta(true)} />
      ) : (
        <>
          {/* Resumo geral */}
          <div className="grid gap-4 sm:grid-cols-3">
            <StatTile
              label="Total guardado"
              valor={formatBRL(resumo.guardado)}
              cor="var(--color-positive)"
              delta={
                resumo.alvos > 0
                  ? {
                      valor: formatPercent(resumo.guardado / resumo.alvos),
                      tom: 'positive',
                      descricao: 'do total das metas',
                    }
                  : undefined
              }
            />
            <StatTile
              label="Soma dos alvos"
              valor={formatBRL(resumo.alvos)}
              delta={{
                valor: formatBRL(Math.max(resumo.alvos - resumo.guardado, 0)),
                tom: 'neutral',
                descricao: 'ainda a guardar',
              }}
            />
            <StatTile
              label="Metas ativas"
              valor={String(resumo.ativas)}
              icone="🎯"
              delta={{
                valor: `${resumo.concluidas}`,
                tom: resumo.concluidas > 0 ? 'positive' : 'neutral',
                descricao: resumo.concluidas === 1 ? 'concluída' : 'concluídas',
              }}
            />
          </div>

          {/* Grid de metas */}
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {metasOrdenadas.map((meta) => (
              <CardMeta
                key={meta.id}
                meta={meta}
                aportes={aportesPorMeta.get(meta.id) ?? []}
                onAportar={() => abrirAporte(meta)}
                onDetalhes={() => setDetalheMeta(meta)}
              />
            ))}
          </div>
        </>
      )}

      {/* FAB — mobile */}
      <button
        type="button"
        onClick={() => setNovaMetaAberta(true)}
        aria-label="Nova meta"
        className="fixed bottom-[calc(6rem_+_env(safe-area-inset-bottom))] right-4 z-40 flex size-14 items-center justify-center rounded-pill bg-accent-strong text-accent-contrast shadow-accent-glow transition-[transform,filter] duration-[var(--duration-fast)] ease-glass hover:brightness-110 active:scale-95 focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2 sm:hidden"
      >
        <svg viewBox="0 0 24 24" width="26" height="26" fill="none" aria-hidden>
          <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      </button>

      <AddMetaDialog
        open={novaMetaAberta || metaEmEdicao !== null}
        onClose={() => {
          setNovaMetaAberta(false);
          setMetaEmEdicao(null);
        }}
        registroEmEdicao={metaEmEdicao}
        onSalvar={(input) => {
          if (metaEmEdicao) editarMeta(metaEmEdicao.id, input);
          else criarMeta(input);
          setNovaMetaAberta(false);
          setMetaEmEdicao(null);
        }}
        onExcluir={() => {
          if (metaEmEdicao) {
            setMetaParaExcluir(metaEmEdicao);
            setMetaEmEdicao(null);
          }
        }}
      />

      <AddAporteDialog
        open={aporteMeta !== null || aporteEmEdicao !== null}
        onClose={() => {
          setAporteMeta(null);
          setAporteEmEdicao(null);
        }}
        meta={aporteEmEdicao?.meta ?? aporteMeta}
        registroEmEdicao={aporteEmEdicao?.aporte ?? null}
        dataPadrao={hojeIso}
        onSalvar={(input) => {
          if (aporteEmEdicao) editarAporte(aporteEmEdicao.aporte.id, input);
          else if (aporteMeta) adicionarAporte({ meta_id: aporteMeta.id, ...input });
          setAporteMeta(null);
          setAporteEmEdicao(null);
        }}
        onExcluir={() => {
          if (aporteEmEdicao) {
            setAporteParaExcluir(aporteEmEdicao);
            setAporteEmEdicao(null);
          }
        }}
      />

      <DetalheMetaDialog
        open={detalheAtual !== null}
        onClose={() => setDetalheMeta(null)}
        meta={detalheAtual}
        aportes={detalheAtual ? aportesPorMeta.get(detalheAtual.id) ?? [] : []}
        onAportar={() => {
          if (detalheAtual) {
            setDetalheMeta(null);
            abrirAporte(detalheAtual);
          }
        }}
        onEditarMeta={() => {
          if (detalheAtual) {
            setDetalheMeta(null);
            setMetaEmEdicao(detalheAtual);
          }
        }}
        onEditarAporte={(aporte) => {
          if (detalheAtual) {
            setDetalheMeta(null);
            setAporteEmEdicao({ meta: detalheAtual, aporte });
          }
        }}
        onExcluirAporte={(aporte) => {
          if (detalheAtual) {
            setDetalheMeta(null);
            setAporteParaExcluir({ meta: detalheAtual, aporte });
          }
        }}
      />

      <ConfirmDialog
        open={metaParaExcluir !== null}
        onClose={() => setMetaParaExcluir(null)}
        titulo="Excluir meta?"
        descricao={
          metaParaExcluir
            ? `“${metaParaExcluir.nome}” e todos os aportes vinculados serão removidos. Esta ação não pode ser desfeita.`
            : 'Esta ação não pode ser desfeita.'
        }
        confirmLabel="Excluir meta"
        onConfirm={() => {
          if (metaParaExcluir) removerMeta(metaParaExcluir.id);
          setMetaParaExcluir(null);
        }}
      />

      <ConfirmDialog
        open={aporteParaExcluir !== null}
        onClose={() => setAporteParaExcluir(null)}
        titulo="Excluir aporte?"
        descricao="O progresso da meta será recalculado. Esta ação não pode ser desfeita."
        confirmLabel="Excluir aporte"
        onConfirm={() => {
          if (aporteParaExcluir) removerAporte(aporteParaExcluir.aporte.id);
          setAporteParaExcluir(null);
        }}
      />
    </div>
  );
}
