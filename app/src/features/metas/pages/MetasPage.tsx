/**
 * Metas — microprocesso `1.2` (definição de metas e budget, setor `1. Direção
 * e estratégia`, ver `docs/MAPA-DE-PROCESSOS.md`). Saída principal esperada
 * pelo mapa: "Metas e budget" — a meta em si (nome, valor-alvo, prazo) já
 * entregava isso desde antes desta task; o que entra aqui é o vocabulário de
 * empresa que faltava: CENTRO DE CUSTO e RESPONSÁVEL (migration 0038).
 *
 * A tela é a MESMA para espaço pessoal e de empresa — o usuário troca de
 * espaço pela `EspacosCard` (Ajustes) e `useEspacoAtivo().ehPessoal` avisa
 * qual é qual. Os campos de setor/responsável só existem no formulário
 * quando `!ehPessoal`: no espaço pessoal não há setor nem colega para
 * atribuir, e a migration 0038 ainda não está aplicada em produção (mandar a
 * chave `setor_id`/`responsavel_id`, mesmo `null`, quebraria o insert do
 * espaço pessoal com PGRST204 — mesmo achado CRÍTICO da Task 9 para
 * `orcamentos`). Ver o comentário em `AddMetaDialog`/`useMetasData.ts`.
 */
import { useCallback, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, GlassCard, Icone } from '../../../components/ui';
import { StatTile } from '../../../components/charts';
import {
  GotaCriacao,
  LequeMagnetico,
  Reservatorio,
  acaoLocal,
  acaoRemota,
  comportamentoDeScroll,
  useAberturaPorRota,
} from '../../../components/fluxo';
import { nivelDeProporcao } from '../../../lib/fluxo';
import { formatBRL, formatPercent, hojeLocalISO } from '../../../lib/format';
import { metaEstaConcluida } from '../../../lib/metas';
import { useEspacoAtivo } from '../../../lib/espacoAtivoContexto';
import { useMembros, useSetores } from '../../../lib/hooks';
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
        className="flex size-16 items-center justify-center rounded-glass-lg bg-accent-soft text-accent-strong"
      >
        <Icone nome="target" size={32} />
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
    definirStatusManual,
    criarMeta,
    editarMeta,
    removerMeta,
    editarAporte,
    removerAporte,
  } = useMetasData();

  const navegar = useNavigate();
  const [gotaAtiva, setGotaAtiva] = useState(false);

  // Setor/responsável só existem no espaço de empresa. `useSetores`/
  // `useMembros` recebem `null` no espaço pessoal — a query fica desabilitada
  // (mesmo padrão de `useMembros`, ver o comentário lá) e nada é consultado.
  //
  // `?? []` só se aplica ao ramo RESOLVIDO ("esta empresa não tem centro/
  // responsável cadastrado" é um fato real). Enquanto a query está em voo ou
  // com erro, `AddMetaDialog` recebe os flags abaixo em vez de inferir isso
  // de uma lista vazia — achado Important 1 da revisão da rodada 1: sem eles,
  // "carregando" e "vazio de verdade" ficavam indistinguíveis (o precedente
  // vinculante das Tasks 5/6/7/9), e um `<select>` de EDIÇÃO pré-preenchido
  // com um id fora da lista ficava em branco mesmo quando a meta TEM centro.
  const { espacoId, ehPessoal } = useEspacoAtivo();
  const setoresQuery = useSetores(ehPessoal ? null : espacoId);
  const membrosQuery = useMembros(ehPessoal ? null : espacoId);
  const setoresDisponiveis = ehPessoal ? undefined : setoresQuery.data ?? [];
  const membrosDisponiveis = ehPessoal ? undefined : membrosQuery.data ?? [];
  const setoresPending = !ehPessoal && setoresQuery.isPending;
  const setoresErro = !ehPessoal && setoresQuery.isError;
  const membrosPending = !ehPessoal && membrosQuery.isPending;
  const membrosErro = !ehPessoal && membrosQuery.isError;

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

  // Valor guardado por meta = soma dos seus aportes, em centavos inteiros —
  // mesma aritmética exata do banco e de calcularProjecaoMeta (Fase 21).
  const guardadoPorMeta = useMemo(() => {
    const centavos = new Map<string, number>();
    for (const a of aportes) {
      centavos.set(a.meta_id, (centavos.get(a.meta_id) ?? 0) + Math.round(a.valor * 100));
    }
    const mapa = new Map<string, number>();
    for (const [id, c] of centavos) mapa.set(id, c / 100);
    return mapa;
  }, [aportes]);

  const naoArquivadas = useMemo(
    () => metas.filter((m) => m.status !== 'arquivada'),
    [metas],
  );

  // Critério ÚNICO de "concluída" — o mesmo dos cards (metaEstaConcluida).
  const concluidaPorMeta = useMemo(() => {
    const mapa = new Map<string, boolean>();
    for (const m of naoArquivadas) {
      const derivada = m.valor_alvo > 0 && (guardadoPorMeta.get(m.id) ?? 0) >= m.valor_alvo;
      mapa.set(m.id, metaEstaConcluida(m, derivada));
    }
    return mapa;
  }, [naoArquivadas, guardadoPorMeta]);

  const resumo = useMemo(() => {
    let guardado = 0;
    let alvos = 0;
    let ativas = 0;
    let concluidas = 0;
    for (const m of naoArquivadas) {
      guardado += guardadoPorMeta.get(m.id) ?? 0;
      alvos += m.valor_alvo;
      if (concluidaPorMeta.get(m.id)) concluidas += 1;
      else ativas += 1;
    }
    return { guardado, alvos, ativas, concluidas };
  }, [naoArquivadas, guardadoPorMeta, concluidaPorMeta]);

  // Ativas primeiro, concluídas por último (mantém o brilho de progresso no topo).
  const metasOrdenadas = useMemo(() => {
    const peso = (m: Meta) => (concluidaPorMeta.get(m.id) ? 1 : 0);
    return [...naoArquivadas].sort((a, b) => peso(a) - peso(b));
  }, [naoArquivadas, concluidaPorMeta]);

  const metasAtivas = useMemo(
    () => naoArquivadas.filter((m) => !concluidaPorMeta.get(m.id)),
    [naoArquivadas, concluidaPorMeta],
  );

  // Aportar exige escolher a meta. Com UMA ativa, escolhe sozinho; com várias,
  // abre o detalhe da primeira (de onde aportar é um toque); sem nenhuma, cai
  // para criar meta — aportar no vazio não existe.
  // Usa os setters de estado direto (estáveis) em vez de `abrirAporte`, para
  // não brigar com o exhaustive-deps do hook.
  const aportarPeloLeque = useCallback(() => {
    const alvo = metasAtivas[0];
    if (!alvo) {
      setNovaMetaAberta(true);
      return;
    }
    if (metasAtivas.length === 1) setAporteMeta(alvo);
    else setDetalheMeta(alvo);
  }, [metasAtivas]);

  const nivelAgua = useMemo(
    () =>
      nivelDeProporcao(
        resumo.guardado,
        resumo.alvos,
        'do total das metas',
        'Crie uma meta para acompanhar o nível',
      ),
    [resumo.guardado, resumo.alvos],
  );

  // O nível NÃO é publicado para o Mar: o dono pediu a água de fundo fora
  // (2026-07-31) — a água que ele gostou é a de dentro do cartão. O Mar fica em
  // CALMARIA. Para trazer de volta, basta `useMar(nivelAgua)` aqui.

  const encerrarGota = useCallback(() => setGotaAtiva(false), []);
  const dispararGota = useCallback(() => {
    window.scrollTo({ top: 0, behavior: comportamentoDeScroll() });
    setGotaAtiva(true);
  }, []);

  useAberturaPorRota((id) => {
    if (id === 'meta') setNovaMetaAberta(true);
    else if (id === 'aporte') aportarPeloLeque();
  });

  const hojeIso = hojeLocalISO();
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
      <Reservatorio
        titulo="METAS"
        valor={formatBRL(resumo.guardado)}
        delta={
          <span className="text-text-muted">
            Seus objetivos e o quanto falta para cada um.
          </span>
        }
        nivel={nivelAgua}
        rotuloBotao="Adicionar"
        onAdicionar={() => setNovaMetaAberta(true)}
      />

      {loading ? (
        <LoadingSkeleton />
      ) : semMetas ? (
        <EmptyState onCriar={() => setNovaMetaAberta(true)} />
      ) : (
        <>
          {/* Resumo geral */}
          <div className="grid gap-4 sm:grid-cols-3">
            <StatTile
              balanco={0}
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
              balanco={1}
              label="Soma dos alvos"
              valor={formatBRL(resumo.alvos)}
              delta={{
                valor: formatBRL(Math.max(resumo.alvos - resumo.guardado, 0)),
                tom: 'neutral',
                descricao: 'ainda a guardar',
              }}
            />
            <StatTile
              balanco={2}
              label="Metas ativas"
              valor={String(resumo.ativas)}
              icone={<Icone nome="target" size={18} />}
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

      <LequeMagnetico
        acoes={[
          acaoLocal('meta', () => setNovaMetaAberta(true)),
          acaoLocal(
            'aporte',
            aportarPeloLeque,
            metasAtivas.length === 1 ? `Aportar em ${metasAtivas[0].nome}` : undefined,
          ),
          acaoRemota(navegar, 'gasto'),
          acaoRemota(navegar, 'movimentacao'),
        ]}
        acoesSecundarias={[acaoRemota(navegar, 'conta'), acaoRemota(navegar, 'categoria')]}
      />

      <GotaCriacao ativa={gotaAtiva} aoTerminar={encerrarGota} />

      <AddMetaDialog
        open={novaMetaAberta || metaEmEdicao !== null}
        onClose={() => {
          setNovaMetaAberta(false);
          setMetaEmEdicao(null);
        }}
        registroEmEdicao={metaEmEdicao}
        setoresDisponiveis={setoresDisponiveis}
        setoresPending={setoresPending}
        setoresErro={setoresErro}
        membrosDisponiveis={membrosDisponiveis}
        membrosPending={membrosPending}
        membrosErro={membrosErro}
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
          if (aporteEmEdicao) {
            editarAporte(aporteEmEdicao.aporte.id, input);
          } else if (aporteMeta) {
            adicionarAporte({ meta_id: aporteMeta.id, ...input });
            dispararGota();
          }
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
        onDefinirStatusManual={(status) => {
          if (detalheAtual) definirStatusManual(detalheAtual.id, status);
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
