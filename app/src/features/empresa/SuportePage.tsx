import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AvisoDeListaParcial, Button, CLASSE_SELECT_VIDRO, GlassCard, cn } from '../../components/ui';
import { RotuloDeMicroprocesso } from './components/RotuloDeMicroprocesso';
import { RelogioDeSla } from './components/suporte/RelogioDeSla';
import { DialogoAbrirChamado } from './components/suporte/DialogoAbrirChamado';
import { FichaDoChamado } from './components/suporte/FichaDoChamado';
import {
  ehTabelaAusente,
  useFilaDeChamados,
  useMembros,
  useMeuVinculo,
  useNomesDeClientes,
  usePegarProximo,
  useResumoDeSuporte,
  useSetores,
} from '../../lib/hooks';
import {
  ROTULO_ESTADO_SLA, ROTULO_PRIORIDADE, ROTULO_STATUS_CHAMADO,
  type EstadoDeSla, type PrioridadeChamado, type StatusChamado,
} from '../../lib/suporte';
import { traduzirErroDeSuporte, type FiltroDaFila, type FiltroResponsavel } from '../../lib/services/suporte';
import { useEspacoAtivo } from '../../lib/espacoAtivoContexto';
import type { MeuVinculo } from '../../lib/hooks/useMeuVinculo';
import type { Permissao } from '../../lib/permissoes';
import { useMesAtivo } from './mesAtivoContexto';
import { contagemDoHoje } from './components/painel/filtrosDeDestino';
import type { IdDoItemDoHoje } from '../../lib/painel/tipos';

/** Conveniência de EXIBIÇÃO, nunca segurança -- molde de `ClientesDoEspaco.tsx:25`. */
function temVerbo(vinculo: MeuVinculo | null, verbo: Permissao): boolean {
  if (vinculo === null) return false;
  return vinculo.papel === 'dono' || (vinculo.permissoes ?? []).includes(verbo);
}

const ABERTOS: StatusChamado[] = ['novo', 'em_atendimento', 'aguardando_cliente'];

/**
 * Suporte (fase Suporte, `8.1`/`8.3`, T10) — a 14ª aba. A fila é a tela onde
 * a fase se decide: lê `chamados_com_sla` e filtra por `status_efetivo`,
 * NUNCA por `status` cru, ordenada só por "vence primeiro" (sem seletor). A
 * ficha do chamado abre por `?chamado=<id>` (T11).
 *
 * ── Direção `impeccable` (extensão do sistema incumbente — Operate) ─────────
 * A ousadia da fase inteira mora em UM lugar: os DOIS RELÓGIOS de cada linha
 * (`RelogioDeSla`) — chip `bg-surface-sunken` com o texto do estado em peso
 * forte, cor só como reforço (`estourado` → `text-negative`, `em_risco` →
 * `text-warning`). Todo o resto é quieto: a fila é uma LISTA clicável (não
 * `<table>` — muitas colunas + os dois relógios não caberiam sem rolagem
 * horizontal forçada em mobile), molde de `ContratosPage.tsx`
 * (`GlassCard padding="none"`, estados carregando/erro/vazio) e do vocabulário
 * já fixado por `SuporteConfigPage.tsx` (T9, mesma fase): `RotuloDeMicroprocesso`,
 * `CLASSE_SELECT_VIDRO`, checkbox com `accent-accent-strong`. Nenhum token de
 * cor novo.
 *
 * ── Nenhuma checagem de permissão do lado do app ─────────────────────────────
 * `temVerbo` é conveniência de EXIBIÇÃO: quem decide de verdade é a RPC —
 * sem `atender_chamados`, `abrir_chamado`/`pegar_proximo_chamado` recusam com
 * `42501`.
 */
export function SuportePage() {
  const { espacoId, usuarioId } = useEspacoAtivo();
  const { vinculo } = useMeuVinculo();
  //  ANEXO 2 da Task 11: o nome do cliente vinha por embed do PostgREST
  //  (`cliente:clientes(nome)`), que voltaria `null` para quem tem o verbo
  //  deste modulo e nao tem `ver_comercial`. Vem da view `clientes_para_escolha`.
  const nomesDeClientes = useNomesDeClientes(espacoId);
  const setores = useSetores(espacoId);
  const membros = useMembros(espacoId);
  // `chamadoAberto` (por `?chamado=<id>`) abre a ficha (T11).
  const [params, setParams] = useSearchParams();
  const chamadoAberto = params.get('chamado');
  const slaDaUrl = params.get('sla');
  const responsavelDaUrl = params.get('responsavel');
  const [filtro, setFiltro] = useState<FiltroDaFila>({
    setorId: null,
    status: ABERTOS,
    prioridade: null,
    responsavel: responsavelDaUrl === 'sem' ? 'sem' : 'todos',
    estadoSla: slaDaUrl === 'estourado' || slaDaUrl === 'em_risco' ? slaDaUrl : null,
    usuarioId: usuarioId ?? null,
  });
  const fila = useFilaDeChamados(espacoId, filtro);
  const pegar = usePegarProximo();
  const [abrindo, setAbrindo] = useState(false);
  const podeAtender = temVerbo(vinculo, 'atender_chamados');

  const lista = fila.data ?? [];

  //  A contagem do Hoje só vale quando o filtro É o do item (abertos, sem setor
  //  nem prioridade, e o SLA/responsável do item) — §8.9.
  const statusSaoOsAbertos = filtro.status.length === ABERTOS.length && ABERTOS.every((s) => filtro.status.includes(s));
  const semOutroFiltro = filtro.setorId === null && filtro.prioridade === null && statusSaoOsAbertos;
  const idDoHoje: IdDoItemDoHoje | null = !semOutroFiltro
    ? null
    : filtro.estadoSla === 'estourado' && filtro.responsavel === 'todos'
      ? 'suporte.sla_estourado'
      : filtro.estadoSla === 'em_risco' && filtro.responsavel === 'todos'
        ? 'suporte.sla_em_risco'
        : filtro.estadoSla === null && filtro.responsavel === 'sem'
          ? 'suporte.sem_responsavel'
          : null;
  const { competencia } = useMesAtivo();
  const resumoDeSuporte = useResumoDeSuporte(competencia, idDoHoje !== null);

  const nomeDe = (uid: string | null) =>
    uid === null ? 'Sem responsável' : ((membros.data ?? []).find((m) => m.usuario_id === uid)?.nome ?? '—');

  function abrirFicha(id: string) {
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        p.set('chamado', id);
        return p;
      },
      { replace: true },
    );
  }

  const tabelaAusente = fila.isError && ehTabelaAusente(fila.error);

  return (
    <div className="flex flex-col gap-6">
      <GlassCard className="flex flex-col gap-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <RotuloDeMicroprocesso codigo="8.3" texto="triagem e atribuição" />
            <h1 className="text-lg font-semibold text-text-primary">Suporte</h1>
          </div>
          {podeAtender ? (
            <div className="flex flex-col items-end gap-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <Button data-testid="suporte-abrir-chamado" size="sm" onClick={() => setAbrindo(true)}>
                  Abrir chamado
                </Button>
                <Button
                  data-testid="suporte-pegar-proximo"
                  size="sm"
                  variant="secondary"
                  disabled={filtro.setorId === null || pegar.isPending}
                  title={filtro.setorId === null ? 'Escolha a fila (setor) para pegar o próximo' : undefined}
                  onClick={() => {
                    if (filtro.setorId === null) return;
                    pegar.mutate(filtro.setorId, { onSuccess: (id) => { if (id) abrirFicha(id); } });
                  }}
                >
                  Pegar o próximo
                </Button>
              </div>
              {/* A mutação já toasta (`useSuporte.ts`), mas o toast some sozinho --
                  a mensagem AQUI fica visível perto do botão até a próxima tentativa
                  (molde do `abrir.isError` de `DialogoAbrirChamado.tsx`). */}
              {pegar.isError ? (
                <p role="alert" className="text-sm text-negative">{traduzirErroDeSuporte(pegar.error)}</p>
              ) : pegar.isSuccess && pegar.data === null ? (
                <p role="status" className="text-sm text-text-secondary">Não há chamado sem responsável neste setor.</p>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Filtros (§9.1) -- setor, status efetivo (multi), prioridade,
            responsável, estado de SLA são todos obrigatórios. Ordenação
            única "vence primeiro", sem seletor. */}
        <div className="flex flex-wrap items-end gap-3">
          <FiltroSelect
            label="Setor"
            value={filtro.setorId ?? ''}
            onChange={(v) => setFiltro({ ...filtro, setorId: v === '' ? null : v })}
          >
            <option value="">Todos os setores</option>
            {(setores.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
          </FiltroSelect>

          <FiltroSelect
            label="Responsável"
            value={filtro.responsavel}
            onChange={(v) => setFiltro({ ...filtro, responsavel: v as FiltroResponsavel })}
          >
            <option value="todos">Todos</option>
            <option value="meus">Meus</option>
            <option value="sem">Sem responsável</option>
          </FiltroSelect>

          <FiltroSelect
            label="Prioridade"
            value={filtro.prioridade ?? ''}
            onChange={(v) => setFiltro({ ...filtro, prioridade: v === '' ? null : (v as PrioridadeChamado) })}
          >
            <option value="">Todas as prioridades</option>
            {(Object.keys(ROTULO_PRIORIDADE) as PrioridadeChamado[]).map((p) => (
              <option key={p} value={p}>{ROTULO_PRIORIDADE[p]}</option>
            ))}
          </FiltroSelect>

          {/* O estado de SLA filtra o relógio de RESOLUÇÃO (`sla_resolucao`,
              `services/suporte.ts`). */}
          <FiltroSelect
            label="Estado de SLA"
            value={filtro.estadoSla ?? ''}
            onChange={(v) => setFiltro({ ...filtro, estadoSla: v === '' ? null : (v as EstadoDeSla) })}
          >
            <option value="">Todos os estados de SLA</option>
            {(Object.keys(ROTULO_ESTADO_SLA) as EstadoDeSla[]).map((s) => (
              <option key={s} value={s}>{ROTULO_ESTADO_SLA[s]}</option>
            ))}
          </FiltroSelect>
        </div>

        <div role="group" aria-label="Status efetivo" className="flex flex-wrap gap-x-4 gap-y-2">
          {(Object.keys(ROTULO_STATUS_CHAMADO) as StatusChamado[]).map((s) => (
            <label key={s} className="flex min-h-11 items-center gap-2 text-sm text-text-primary">
              <input
                type="checkbox"
                className="size-4 accent-accent-strong"
                checked={filtro.status.includes(s)}
                onChange={(e) =>
                  setFiltro({
                    ...filtro,
                    status: e.target.checked ? [...filtro.status, s] : filtro.status.filter((x) => x !== s),
                  })
                }
              />
              {ROTULO_STATUS_CHAMADO[s]}
            </label>
          ))}
        </div>
      </GlassCard>

      <GlassCard padding="none" data-testid="suporte-fila" className="overflow-x-auto">
        {espacoId === null || fila.isLoading ? (
          <div className="p-5 sm:p-6" role="status" aria-live="polite">
            <span className="sr-only">Carregando a fila…</span>
            <div className="h-24 animate-pulse rounded-glass-sm bg-surface-sunken" />
          </div>
        ) : fila.isError ? (
          <p role="alert" className="p-5 text-sm text-negative sm:p-6">
            {tabelaAusente
              ? 'Esta área ainda não foi publicada nesta empresa. Fale com quem cuida do sistema.'
              : 'Não consegui carregar a fila agora.'}
          </p>
        ) : lista.length === 0 ? (
          <p className="p-5 text-sm text-text-secondary sm:p-6">Nenhum chamado neste recorte.</p>
        ) : (
          <ul className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 motion-reduce:transition-none">
            {lista.map((ch) => (
              <li key={ch.id} data-testid="suporte-linha-chamado" data-chamado-id={ch.id} className="border-b border-border-glass/60 last:border-0">
                <button
                  type="button"
                  onClick={() => abrirFicha(ch.id)}
                  className="flex w-full flex-wrap items-center gap-4 p-4 text-left transition-colors duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-accent focus-visible:-outline-offset-2 sm:px-6"
                >
                  <span className="num font-dado w-12 shrink-0 text-text-muted">#{ch.numero}</span>

                  <div className="flex min-w-40 flex-1 flex-col gap-0.5">
                    <span className="font-semibold text-text-primary">{ch.titulo}</span>
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-text-secondary">
                      <span>{nomesDeClientes.get(ch.cliente_id) ?? '—'}</span>
                      <span aria-hidden className="text-text-muted">·</span>
                      <span>{ROTULO_PRIORIDADE[ch.prioridade]}</span>
                      <span aria-hidden className="text-text-muted">·</span>
                      <span className="num font-dado">{ch.nivel.toUpperCase()}</span>
                      <span aria-hidden className="text-text-muted">·</span>
                      <span>{nomeDe(ch.responsavel_id)}</span>
                      <span aria-hidden className="text-text-muted">·</span>
                      <span>{ROTULO_STATUS_CHAMADO[ch.status_efetivo]}</span>
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <RelogioDeSla
                      rotulo="Resposta"
                      estado={ch.sla_resposta}
                      venceEm={ch.primeira_resposta_vence_em}
                      testId="suporte-relogio-resposta"
                    />
                    <RelogioDeSla
                      rotulo="Resolução"
                      estado={ch.sla_resolucao}
                      venceEm={ch.resolucao_vence_em}
                      testId="suporte-relogio-resolucao"
                    />
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
        <AvisoDeListaParcial linhas={lista.length} contagem={idDoHoje === null ? null : contagemDoHoje(resumoDeSuporte.data, idDoHoje)} />
      </GlassCard>

      {chamadoAberto ? <FichaDoChamado key={chamadoAberto} chamadoId={chamadoAberto} /> : null}

      {abrindo ? (
        <DialogoAbrirChamado
          open
          onClose={() => setAbrindo(false)}
          onAberto={(id) => {
            setAbrindo(false);
            abrirFicha(id);
          }}
        />
      ) : null}
    </div>
  );
}

/** Um filtro rotulado, molde de `CLASSE_SELECT_VIDRO` (`SuporteConfigPage.tsx`). */
function FiltroSelect({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (valor: string) => void;
  children: React.ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-xs font-semibold tracking-wide text-text-muted uppercase">{label}</span>
      <select
        aria-label={label}
        className={cn(CLASSE_SELECT_VIDRO, 'sm:w-44')}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {children}
      </select>
    </label>
  );
}
