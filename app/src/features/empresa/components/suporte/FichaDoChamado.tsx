import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button, GlassCard, cn } from '../../../../components/ui';
import { RelogioDeSla } from './RelogioDeSla';
import { BarraDeConsumo } from './BarraDeConsumo';
import {
  useAbrirContinuacao, useAcaoNoChamado, useApontamentos, useApontar, useChamado, useConfiguracaoDoSuporte,
  useConsumoDeHoras, useContatosDoCliente, useExcluirApontamento, useInteracoes, useMembros, useMeuVinculo,
  useNomesDeClientes,
} from '../../../../lib/hooks';
import {
  ROTULO_ORIGEM, ROTULO_PRIORIDADE, ROTULO_STATUS_CHAMADO, formatarMinutos, somarMinutos, transicoesPermitidas,
  type NivelAtendimento, type OrigemChamado, type PrioridadeChamado,
} from '../../../../lib/suporte';
import { traduzirErroDeSuporte, type AcaoNoChamado, type TipoInteracao } from '../../../../lib/services/suporte';
import { useEspacoAtivo } from '../../../../lib/espacoAtivoContexto';
import type { MeuVinculo } from '../../../../lib/hooks/useMeuVinculo';
import type { Permissao } from '../../../../lib/permissoes';
import type { DataISO } from '../../../../types';

/** Conveniência de EXIBIÇÃO, nunca segurança -- molde de `ClientesDoEspaco.tsx:25`. */
function temVerbo(vinculo: MeuVinculo | null, verbo: Permissao): boolean {
  if (vinculo === null) return false;
  return vinculo.papel === 'dono' || (vinculo.permissoes ?? []).includes(verbo);
}

function hojeIso(): DataISO {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` as DataISO;
}

/** `DD/MM/AAAA HH:MM` no fuso do navegador -- só EXIBE o instante que veio do banco. */
function quando(iso: string): string {
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso));
}

const ROTULO_TIPO_SISTEMA: Record<Exclude<TipoInteracao, 'resposta_publica' | 'nota_interna'>, string> = {
  mudanca_status: 'Status', escalonamento: 'Escalonamento', atribuicao: 'Responsável',
  mudanca_prioridade: 'Prioridade', reabertura: 'Reabertura', homologacao: 'Homologação',
};
const TIPOS_DE_SISTEMA = new Set(Object.keys(ROTULO_TIPO_SISTEMA));

type FormDeAcao = 'resolver' | 'homologar' | 'reabrir' | 'escalonar' | 'atribuir' | 'cancelar' | 'continuacao';
const CAMPO_VAZIO = { texto: '', titulo: '', contatoId: '', via: 'telefone' as OrigemChamado, nivel: 'n2' as NivelAtendimento, responsavelId: '' };

/**
 * A ficha do chamado (§9.3, T11) -- cabeçalho, linha do tempo, caixa de
 * registro, ações da máquina de estados e o bloco Horas. As ações oferecidas
 * são as de `transicoesPermitidas(status_efetivo, ...)` -- a UI nunca oferece
 * o que a RPC recusaria (§5.2): não existe "Iniciar atendimento".
 *
 * ── Direção `impeccable` (extensão do incumbente, Operate) ──────────────────
 * A ousadia da fase inteira mora nos DOIS relógios (já em `RelogioDeSla`,
 * repetidos aqui no cabeçalho, sem redesenhar). Todo o resto é quieto: molde
 * de `SuportePage.tsx`/`SuporteConfigPage.tsx` (GlassCard, `CLASSE_SELECT_VIDRO`
 * implícito via `<select>` nativo nos mini-formulários, `divide-y
 * divide-border-glass` para listas de leitura, `bg-surface-sunken` como ÚNICO
 * fundo de destaque). A linha do tempo separa três registros por peso visual,
 * não por cor nova: interação de conteúdo (resposta/nota) é a linha "cheia";
 * nota interna ganha o rótulo literal + o mesmo `bg-surface-sunken`, para não
 * se confundir com uma resposta que o cliente veria; linha de sistema
 * (`de → para`) é texto pequeno e neutro, deliberadamente mais leve. O aviso
 * de §6.5 usa `text-warning`/`bg-warning-soft` (molde de `FichaDoContrato.tsx`)
 * -- nunca `text-negative`: é um aviso ANTES de confirmar, não um erro.
 *
 * ── O relógio mora no banco ───────────────────────────────────────────────
 * `somarMinutos` só espelha a conta para o aviso de §6.5 (exibição). Nada
 * aqui grava vencimento -- a data que fica é a que o banco devolver na
 * releitura (`invalidarSuporte`, `useSuporte.ts`).
 */
export function FichaDoChamado({ chamadoId }: { chamadoId: string }) {
  const { espacoId } = useEspacoAtivo();
  const { vinculo } = useMeuVinculo();
  const chamado = useChamado(chamadoId);
  const interacoes = useInteracoes(chamadoId);
  const apontamentos = useApontamentos(chamadoId);
  //  ANEXO 2 da Task 11: o nome do cliente vinha por embed do PostgREST
  //  (`cliente:clientes(nome)`), que voltaria `null` para quem tem o verbo
  //  deste modulo e nao tem `ver_comercial`. Vem da view `clientes_para_escolha`.
  const nomesDeClientes = useNomesDeClientes(espacoId);
  const config = useConfiguracaoDoSuporte(espacoId);
  const acao = useAcaoNoChamado();
  const apontarM = useApontar();
  const excluir = useExcluirApontamento();
  const consumo = useConsumoDeHoras(chamado.data?.contrato_id ?? null, hojeIso());
  const [aba, setAba] = useState<'resposta' | 'nota'>('resposta');
  const [texto, setTexto] = useState('');
  const [novaPrioridade, setNovaPrioridade] = useState<PrioridadeChamado | null>(null);
  const [apontamento, setApontamento] = useState({ data: hojeIso() as string, minutos: '', descricao: '', faturavel: true });
  //  Os seis formulários de ação que pedem campo. Hooks ANTES de qualquer retorno antecipado.
  const [form, setForm] = useState<FormDeAcao | null>(null);
  const [campo, setCampo] = useState(CAMPO_VAZIO);
  const contatos = useContatosDoCliente(chamado.data?.cliente_id ?? null);
  const membros = useMembros(espacoId);
  const limpar = () => { setForm(null); setCampo(CAMPO_VAZIO); };
  const continuar = useAbrirContinuacao();
  const [, setParams] = useSearchParams();

  //  `nomeDoAutor` é para a linha do tempo (autor nulo = interação do sistema).
  //  `nomeDoResponsavel` é para o cabeçalho: `responsavel_id` nasce nulo em
  //  todo chamado aberto -- "Sistema" ali diria que o sistema está atendendo,
  //  o que não é verdade. Mesmo texto que `SuportePage.tsx` usa na fila.
  const nomeDoAutor = (uid: string | null) =>
    uid === null ? 'Sistema' : ((membros.data ?? []).find((m) => m.usuario_id === uid)?.nome ?? '—');
  const nomeDoResponsavel = (uid: string | null) =>
    uid === null ? 'Sem responsável' : ((membros.data ?? []).find((m) => m.usuario_id === uid)?.nome ?? '—');

  if (chamado.isLoading) {
    return (
      <GlassCard data-testid="suporte-ficha" role="status" aria-live="polite" className="flex flex-col gap-4 p-5 sm:p-6">
        <span className="sr-only">Carregando o chamado…</span>
        <div className="h-24 animate-pulse rounded-glass-sm bg-surface-sunken" />
      </GlassCard>
    );
  }
  const ch = chamado.data;
  if (!ch) return null;
  const acoes = transicoesPermitidas(ch.status_efetivo, ch.primeira_resposta_em !== null);

  function confirmarAcao(id: string) {
    const opcoes = { onSuccess: limpar };
    if (form === 'resolver') acao.mutate({ acao: 'resolver', chamadoId: id, solucao: campo.texto }, opcoes);
    if (form === 'homologar') acao.mutate({ acao: 'homologar', chamadoId: id, contatoId: campo.contatoId, via: campo.via }, opcoes);
    if (form === 'reabrir') acao.mutate({ acao: 'reabrir', chamadoId: id, motivo: campo.texto }, opcoes);
    if (form === 'escalonar') acao.mutate({ acao: 'escalonar', chamadoId: id, nivel: campo.nivel, motivo: campo.texto, responsavelId: null }, opcoes);
    if (form === 'atribuir') acao.mutate({ acao: 'atribuir', chamadoId: id, responsavelId: campo.responsavelId || null }, opcoes);
    if (form === 'cancelar') acao.mutate({ acao: 'cancelar', chamadoId: id, motivo: campo.texto }, opcoes);
    if (form === 'continuacao' && ch) {
      continuar.mutate(
        { chamadoOrigemId: id, origem: campo.via, prioridade: ch.prioridade, titulo: campo.titulo, descricao: campo.texto },
        { onSuccess: (novo) => { limpar(); setParams((prev) => { const p = new URLSearchParams(prev); p.set('chamado', novo); return p; }, { replace: true }); } },
      );
    }
  }

  //  O AVISO DE §6.5 -- EXIBIÇÃO pelo espelho (T1), nunca gravação: a data que
  //  fica é sempre a que o banco devolver na releitura.
  const calendario = config.data?.calendarios.find((c) => c.id === ch.sla_snapshot.calendario_id) ?? null;
  const vaiEstourar = (() => {
    if (novaPrioridade === null || calendario === null) return false;
    const meta = ch.sla_snapshot.metas[novaPrioridade];
    const vence = somarMinutos(
      ch.criado_em, meta.resolucao_min + ch.pausa_acumulada_min, meta.modo,
      { fuso: calendario.fuso, janelas: calendario.janelas, feriados: calendario.feriados.map((f) => f.data) },
    );
    return Date.parse(vence) < Date.now();
  })();

  const podeCancelar = acoes.includes('cancelar') && temVerbo(vinculo, 'gerir_suporte');

  //  O erro de mutação aparece PERTO da ação que falhou -- `acao` é uma única
  //  mutação reusada por várias ações; `variables` (o último argumento
  //  passado a `mutate`) é o que diferencia QUAL delas errou.
  function erroDaAcao(...tipos: Array<AcaoNoChamado['acao']>): string | null {
    if (!acao.isError) return null;
    const ultima = (acao.variables as AcaoNoChamado | undefined)?.acao;
    if (ultima === undefined || !tipos.includes(ultima)) return null;
    return traduzirErroDeSuporte(acao.error);
  }

  //  `mudar_status` cobre DOIS botões ("Aguardar cliente" e "Retomar") e
  //  divide a caixa de erro com `mudar_prioridade` -- sem nomear a ação, um
  //  erro de "Retomar" pareceria vir de "Mudar prioridade". `variables` (o
  //  último argumento passado a `mutate`) diz qual foi de verdade.
  function erroDeStatusOuPrioridade(): string | null {
    if (!acao.isError) return null;
    const ultima = acao.variables as AcaoNoChamado | undefined;
    if (ultima === undefined) return null;
    const rotulo =
      ultima.acao === 'mudar_status' ? (ultima.status === 'aguardando_cliente' ? 'aguardar o cliente' : 'retomar o atendimento')
      : ultima.acao === 'mudar_prioridade' ? 'mudar a prioridade'
      : null;
    if (rotulo === null) return null;
    return `Não foi possível ${rotulo}: ${traduzirErroDeSuporte(acao.error)}`;
  }

  return (
    <GlassCard data-testid="suporte-ficha" className="flex flex-col gap-6 p-5 sm:p-6">
      {/* ── Cabeçalho ─────────────────────────────────────────────────── */}
      <div data-testid="suporte-ficha-cabecalho" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="text-base font-semibold text-text-primary">#{ch.numero} {ch.titulo}</h3>
            <span className="w-fit rounded-full border border-border-glass px-2.5 py-1 text-xs font-semibold tracking-wide text-text-secondary uppercase">
              {ROTULO_STATUS_CHAMADO[ch.status_efetivo]}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            <RelogioDeSla rotulo="Resposta" estado={ch.sla_resposta} venceEm={ch.primeira_resposta_vence_em} testId="suporte-relogio-resposta" />
            <RelogioDeSla rotulo="Resolução" estado={ch.sla_resolucao} venceEm={ch.resolucao_vence_em} testId="suporte-relogio-resolucao" />
          </div>
        </div>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-text-secondary">
          <span className="num font-dado">{ch.nivel.toUpperCase()}</span>
          <span aria-hidden className="text-text-muted">·</span>
          <span>{ROTULO_PRIORIDADE[ch.prioridade]}</span>
          <span aria-hidden className="text-text-muted">·</span>
          <span>Responsável: {nomeDoResponsavel(ch.responsavel_id)}</span>
          <span aria-hidden className="text-text-muted">·</span>
          <span>{nomesDeClientes.get(ch.cliente_id) ?? '—'}</span>
          <span aria-hidden className="text-text-muted">·</span>
          <span>{ch.contato?.nome ?? 'Sem contato'}</span>
        </p>
      </div>

      {/* ── Linha do tempo ────────────────────────────────────────────── */}
      <ol data-testid="suporte-linha-do-tempo" className="flex flex-col divide-y divide-border-glass border-t border-b border-border-glass">
        {(interacoes.data ?? []).length === 0 ? (
          <li className="py-3 text-sm text-text-muted">Nenhum registro ainda.</li>
        ) : (
          (interacoes.data ?? []).map((i) => {
            const deSistema = TIPOS_DE_SISTEMA.has(i.tipo);
            return (
              <li
                key={i.id}
                data-testid="suporte-interacao"
                data-tipo={i.tipo}
                className={cn(
                  'flex flex-col gap-1 py-3',
                  deSistema && 'py-2 text-xs text-text-secondary',
                  i.tipo === 'nota_interna' && 'rounded-glass-sm bg-surface-sunken p-3',
                )}
              >
                {deSistema ? (
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="font-medium text-text-muted">{ROTULO_TIPO_SISTEMA[i.tipo as keyof typeof ROTULO_TIPO_SISTEMA]}</span>
                    <span>{nomeDoAutor(i.autor_id)}</span>
                    <span aria-hidden>·</span>
                    <span>{i.de_valor ?? '—'} → {i.para_valor ?? '—'}</span>
                    <span aria-hidden>·</span>
                    <span className="num font-dado">{quando(i.criado_em)}</span>
                  </p>
                ) : (
                  <>
                    {i.tipo === 'nota_interna' ? (
                      <span className="w-fit rounded-full bg-surface px-2 py-0.5 text-[10px] font-semibold tracking-wide text-text-muted uppercase">
                        Nota interna — só a equipe vê
                      </span>
                    ) : null}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-text-secondary">{nomeDoAutor(i.autor_id)}</span>
                      <span className="num font-dado text-xs text-text-muted">{quando(i.criado_em)}</span>
                    </div>
                    <p className="text-sm whitespace-pre-wrap text-text-primary">{i.texto}</p>
                  </>
                )}
              </li>
            );
          })
        )}
      </ol>

      {/* ── Caixa de registro ─────────────────────────────────────────── */}
      {acoes.includes('responder') ? (
        <div data-testid="suporte-caixa-registro" className="flex flex-col gap-2.5">
          <div role="tablist" aria-label="Tipo de registro" className="flex w-fit gap-1 rounded-control border border-border-glass bg-surface p-1">
            <button
              type="button"
              role="tab"
              aria-selected={aba === 'resposta'}
              data-testid="suporte-aba-resposta"
              onClick={() => setAba('resposta')}
              className={cn(
                'min-h-9 rounded-control px-3.5 text-sm font-medium transition-colors duration-[var(--duration-fast)] ease-glass',
                aba === 'resposta' ? 'bg-surface-sunken text-text-primary' : 'text-text-secondary hover:text-text-primary',
              )}
            >
              Registrar resposta ao cliente
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={aba === 'nota'}
              data-testid="suporte-aba-nota"
              onClick={() => setAba('nota')}
              className={cn(
                'min-h-9 rounded-control px-3.5 text-sm font-medium transition-colors duration-[var(--duration-fast)] ease-glass',
                aba === 'nota' ? 'bg-surface-sunken text-text-primary' : 'text-text-secondary hover:text-text-primary',
              )}
            >
              Nota interna
            </button>
          </div>
          {aba === 'resposta' ? (
            <p className="text-sm text-text-secondary">
              O Volt não envia mensagens. Registre aqui o que você respondeu por telefone, WhatsApp ou e-mail.
            </p>
          ) : null}
          <textarea
            aria-label={aba === 'resposta' ? 'Resposta ao cliente' : 'Nota interna'}
            value={texto}
            rows={3}
            onChange={(e) => setTexto(e.target.value)}
            className="min-h-24 w-full resize-y rounded-control border border-border-glass bg-surface px-4 py-2.5 text-sm text-text-primary backdrop-blur-xl transition-[border-color,box-shadow,background-color] duration-[var(--duration-fast)] ease-glass outline-none placeholder:text-text-muted focus:border-accent focus:bg-surface-strong focus:ring-2 focus:ring-accent/40"
          />
          <div className="flex flex-col items-start gap-2">
            <Button
              disabled={texto.trim() === '' || acao.isPending}
              onClick={() => acao.mutate({ acao: 'responder', chamadoId: ch.id, texto: texto.trim(), publica: aba === 'resposta' }, { onSuccess: () => setTexto('') })}
            >
              Registrar
            </Button>
            {erroDaAcao('responder') ? <p role="alert" className="text-sm text-negative">{erroDaAcao('responder')}</p> : null}
          </div>
        </div>
      ) : null}

      {/* ── Ações ─────────────────────────────────────────────────────── */}
      <div className="flex flex-col gap-3">
        <div data-testid="suporte-acoes" className="flex flex-wrap items-center gap-2">
          {acoes.includes('aguardar_cliente') ? (
            <Button
              variant="secondary"
              size="sm"
              disabled={acao.isPending}
              onClick={() => acao.mutate({ acao: 'mudar_status', chamadoId: ch.id, status: 'aguardando_cliente', texto: null })}
            >
              Aguardar cliente
            </Button>
          ) : null}
          {acoes.includes('retomar') ? (
            <Button
              variant="secondary"
              size="sm"
              disabled={acao.isPending}
              onClick={() => acao.mutate({ acao: 'mudar_status', chamadoId: ch.id, status: 'em_atendimento', texto: null })}
            >
              Retomar
            </Button>
          ) : null}
          {acoes.includes('resolver') ? (
            <Button variant="secondary" size="sm" onClick={() => setForm('resolver')}>Resolver</Button>
          ) : null}
          {acoes.includes('homologar') ? (
            <Button variant="secondary" size="sm" onClick={() => setForm('homologar')}>Confirmar solução com o cliente</Button>
          ) : null}
          {acoes.includes('reabrir') ? (
            <Button variant="secondary" size="sm" onClick={() => setForm('reabrir')}>Reabrir</Button>
          ) : null}
          {acoes.includes('escalonar') ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => { setCampo({ ...CAMPO_VAZIO, nivel: ch.nivel === 'n1' ? 'n2' : 'n1' }); setForm('escalonar'); }}
            >
              Escalonar
            </Button>
          ) : null}
          {acoes.includes('atribuir') ? (
            <Button variant="ghost" size="sm" onClick={() => setForm('atribuir')}>Atribuir</Button>
          ) : null}
          {acoes.includes('mudar_prioridade') ? (
            <span className="flex min-h-9 items-center gap-1.5 text-sm text-text-secondary">
              <select
                aria-label="Mudar prioridade"
                className="min-h-9 rounded-control border border-border-glass bg-surface px-2.5 text-sm text-text-primary outline-none focus-visible:outline-2 focus-visible:outline-accent"
                value={novaPrioridade ?? ''}
                onChange={(e) => setNovaPrioridade((e.target.value || null) as PrioridadeChamado | null)}
              >
                <option value="">Mudar prioridade</option>
                {(Object.keys(ROTULO_PRIORIDADE) as PrioridadeChamado[]).filter((p) => p !== ch.prioridade).map((p) => (
                  <option key={p} value={p}>{ROTULO_PRIORIDADE[p]}</option>
                ))}
              </select>
              {novaPrioridade ? (
                <Button
                  size="sm"
                  disabled={acao.isPending}
                  onClick={() => acao.mutate({ acao: 'mudar_prioridade', chamadoId: ch.id, prioridade: novaPrioridade, texto: null }, { onSuccess: () => setNovaPrioridade(null) })}
                >
                  Confirmar prioridade
                </Button>
              ) : null}
            </span>
          ) : null}
          {podeCancelar ? (
            <Button variant="ghost" size="sm" onClick={() => setForm('cancelar')}>
              Cancelar chamado
            </Button>
          ) : null}
          {acoes.includes('abrir_continuacao') ? (
            <Button size="sm" onClick={() => { setCampo({ ...CAMPO_VAZIO, titulo: `Continuação do #${ch.numero}` }); setForm('continuacao'); }}>
              Abrir continuação
            </Button>
          ) : null}
        </div>

        {vaiEstourar ? (
          <p role="alert" className="w-fit rounded-glass-sm border border-warning/40 bg-warning-soft px-3 py-2 text-sm font-medium text-warning">
            Com essa prioridade o prazo de resolução já passou — o chamado vai aparecer como estourado.
          </p>
        ) : null}

        {erroDeStatusOuPrioridade() ? (
          <p role="alert" className="text-sm text-negative">{erroDeStatusOuPrioridade()}</p>
        ) : null}

        {/* Os seis mini-formulários de ação, um painel só, molde do
            "novo contato" inline de `DialogoAbrirChamado.tsx`. */}
        {form !== null ? (
          <fieldset data-testid="suporte-form-acao" className="flex flex-col gap-3 rounded-glass-sm border border-border-glass bg-surface-sunken p-3.5">
            <legend className="px-1 text-xs font-semibold tracking-wide text-text-muted uppercase">
              {form === 'resolver' && 'Resolver'}
              {form === 'homologar' && 'Confirmar solução com o cliente'}
              {form === 'reabrir' && 'Reabrir'}
              {form === 'escalonar' && 'Escalonar'}
              {form === 'atribuir' && 'Atribuir'}
              {form === 'cancelar' && 'Cancelar chamado'}
              {form === 'continuacao' && 'Abrir continuação'}
            </legend>

            {form === 'homologar' ? (
              <>
                <select
                  aria-label="Contato que confirmou"
                  className="min-h-11 rounded-control border border-border-glass bg-surface px-3 text-sm text-text-primary outline-none focus-visible:outline-2 focus-visible:outline-accent"
                  value={campo.contatoId}
                  onChange={(e) => setCampo({ ...campo, contatoId: e.target.value })}
                >
                  <option value="">Escolha o contato</option>
                  {/* Só contato ATIVO homologa (a RPC recusa o inativo) -- o mesmo filtro de DialogoAbrirChamado. */}
                  {(contatos.data ?? []).filter((c) => c.ativo).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
                <select
                  aria-label="Por onde o cliente confirmou"
                  className="min-h-11 rounded-control border border-border-glass bg-surface px-3 text-sm text-text-primary outline-none focus-visible:outline-2 focus-visible:outline-accent"
                  value={campo.via}
                  onChange={(e) => setCampo({ ...campo, via: e.target.value as OrigemChamado })}
                >
                  {(Object.keys(ROTULO_ORIGEM) as OrigemChamado[]).filter((o) => o !== 'interno').map((o) => (
                    <option key={o} value={o}>{ROTULO_ORIGEM[o]}</option>
                  ))}
                </select>
              </>
            ) : null}
            {form === 'escalonar' ? (
              <select
                aria-label="Nível"
                className="min-h-11 w-fit rounded-control border border-border-glass bg-surface px-3 text-sm text-text-primary outline-none focus-visible:outline-2 focus-visible:outline-accent"
                value={campo.nivel}
                onChange={(e) => setCampo({ ...campo, nivel: e.target.value as NivelAtendimento })}
              >
                {(['n1', 'n2', 'n3'] as NivelAtendimento[]).filter((n) => n !== ch.nivel).map((n) => <option key={n} value={n}>{n.toUpperCase()}</option>)}
              </select>
            ) : null}
            {form === 'atribuir' ? (
              <select
                aria-label="Responsável"
                className="min-h-11 rounded-control border border-border-glass bg-surface px-3 text-sm text-text-primary outline-none focus-visible:outline-2 focus-visible:outline-accent"
                value={campo.responsavelId}
                onChange={(e) => setCampo({ ...campo, responsavelId: e.target.value })}
              >
                <option value="">Sem responsável</option>
                {(membros.data ?? []).map((m) => <option key={m.usuario_id} value={m.usuario_id}>{m.nome}</option>)}
              </select>
            ) : null}
            {form === 'continuacao' ? (
              <>
                <input
                  aria-label="Título da continuação"
                  value={campo.titulo}
                  onChange={(e) => setCampo({ ...campo, titulo: e.target.value })}
                  className="min-h-11 w-full rounded-control border border-border-glass bg-surface px-3 text-sm text-text-primary outline-none focus-visible:outline-2 focus-visible:outline-accent"
                />
                <select
                  aria-label="Origem da continuação"
                  className="min-h-11 w-fit rounded-control border border-border-glass bg-surface px-3 text-sm text-text-primary outline-none focus-visible:outline-2 focus-visible:outline-accent"
                  value={campo.via}
                  onChange={(e) => setCampo({ ...campo, via: e.target.value as OrigemChamado })}
                >
                  {(Object.keys(ROTULO_ORIGEM) as OrigemChamado[]).map((o) => <option key={o} value={o}>{ROTULO_ORIGEM[o]}</option>)}
                </select>
                <textarea
                  aria-label="Descrição da continuação"
                  rows={3}
                  value={campo.texto}
                  onChange={(e) => setCampo({ ...campo, texto: e.target.value })}
                  className="min-h-24 w-full resize-y rounded-control border border-border-glass bg-surface px-3 py-2.5 text-sm text-text-primary outline-none focus-visible:outline-2 focus-visible:outline-accent"
                />
              </>
            ) : null}
            {form === 'resolver' || form === 'reabrir' || form === 'escalonar' || form === 'cancelar' ? (
              <textarea
                aria-label={form === 'resolver' ? 'Solução' : 'Motivo'}
                rows={3}
                value={campo.texto}
                onChange={(e) => setCampo({ ...campo, texto: e.target.value })}
                className="min-h-24 w-full resize-y rounded-control border border-border-glass bg-surface px-3 py-2.5 text-sm text-text-primary outline-none focus-visible:outline-2 focus-visible:outline-accent"
              />
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" onClick={() => confirmarAcao(ch.id)} disabled={acao.isPending || continuar.isPending}>
                {acao.isPending || continuar.isPending ? 'Confirmando…' : 'Confirmar'}
              </Button>
              <Button variant="ghost" size="sm" onClick={limpar}>Voltar</Button>
            </div>
            {form === 'continuacao' && continuar.isError ? (
              <p role="alert" className="text-sm text-negative">{traduzirErroDeSuporte(continuar.error)}</p>
            ) : null}
            {form !== null && form !== 'continuacao' && erroDaAcao(form) ? (
              <p role="alert" className="text-sm text-negative">{erroDaAcao(form)}</p>
            ) : null}
          </fieldset>
        ) : null}
      </div>

      {/* ── Bloco Horas ───────────────────────────────────────────────── */}
      <div data-testid="suporte-horas" className="flex flex-col gap-3">
        <h4 className="text-sm font-semibold text-text-primary">Horas</h4>
        {consumo.data ? <BarraDeConsumo consumo={consumo.data} /> : null}

        {(apontamentos.data ?? []).length === 0 ? (
          <p className="text-sm text-text-muted">Nenhum apontamento neste chamado.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border-glass border-t border-b border-border-glass">
            {(apontamentos.data ?? []).map((a) => {
              const travado = a.fechamento_id !== null || a.fatura_item_id !== null;
              return (
                <li key={a.id} data-testid="suporte-apontamento" className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-sm">
                  <span className="num font-dado w-20 shrink-0 text-text-primary">{a.data_trabalho.split('-').reverse().join('/')}</span>
                  <span className="num font-dado w-14 shrink-0 font-semibold text-text-primary">{formatarMinutos(a.minutos)}</span>
                  <span className="min-w-32 flex-1 text-text-secondary">{a.descricao}</span>
                  <span className="text-xs text-text-muted">{a.faturavel ? 'Faturável' : 'Não faturável'}</span>
                  {travado ? (
                    <span className="rounded-full border border-border-glass px-2 py-0.5 text-xs text-text-muted">Travado</span>
                  ) : (
                    <Button variant="ghost" size="sm" onClick={() => excluir.mutate(a.id)}>Excluir</Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {excluir.isError ? <p role="alert" className="text-sm text-negative">{traduzirErroDeSuporte(excluir.error)}</p> : null}

        {acoes.includes('apontar') ? (
          <fieldset className="flex flex-wrap items-end gap-2.5 rounded-glass-sm border border-border-glass bg-surface-sunken p-3.5">
            <legend className="px-1 text-xs font-semibold tracking-wide text-text-muted uppercase">Apontar horas</legend>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="suporte-apontamento-data" className="text-xs font-medium text-text-secondary">Data</label>
              <input
                id="suporte-apontamento-data"
                type="date"
                value={apontamento.data}
                onChange={(e) => setApontamento({ ...apontamento, data: e.target.value })}
                className="min-h-11 rounded-control border border-border-glass bg-surface px-3 text-sm text-text-primary outline-none focus-visible:outline-2 focus-visible:outline-accent"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="suporte-apontamento-minutos" className="text-xs font-medium text-text-secondary">Minutos</label>
              <input
                id="suporte-apontamento-minutos"
                type="number"
                min={1}
                max={1440}
                value={apontamento.minutos}
                onChange={(e) => setApontamento({ ...apontamento, minutos: e.target.value })}
                className="num font-dado min-h-11 w-24 rounded-control border border-border-glass bg-surface px-3 text-sm text-text-primary outline-none focus-visible:outline-2 focus-visible:outline-accent"
              />
            </div>
            <div className="flex min-w-40 flex-1 flex-col gap-1.5">
              <label htmlFor="suporte-apontamento-descricao" className="text-xs font-medium text-text-secondary">Descrição</label>
              <input
                id="suporte-apontamento-descricao"
                value={apontamento.descricao}
                onChange={(e) => setApontamento({ ...apontamento, descricao: e.target.value })}
                className="min-h-11 w-full rounded-control border border-border-glass bg-surface px-3 text-sm text-text-primary outline-none focus-visible:outline-2 focus-visible:outline-accent"
              />
            </div>
            <label className="flex min-h-11 items-center gap-2 text-sm text-text-primary">
              <input
                type="checkbox"
                className="size-4 accent-accent-strong"
                checked={apontamento.faturavel}
                onChange={(e) => setApontamento({ ...apontamento, faturavel: e.target.checked })}
              />
              Faturável
            </label>
            <Button
              size="sm"
              disabled={apontamento.minutos.trim() === '' || apontamento.descricao.trim() === '' || apontarM.isPending}
              onClick={() => apontarM.mutate(
                { chamadoId: ch.id, data: apontamento.data as DataISO, minutos: Number(apontamento.minutos), descricao: apontamento.descricao.trim(), faturavel: apontamento.faturavel },
                { onSuccess: () => setApontamento({ data: hojeIso() as string, minutos: '', descricao: '', faturavel: true }) },
              )}
            >
              Apontar horas
            </Button>
            {apontarM.isError ? (
              <p role="alert" className="w-full text-sm text-negative">{traduzirErroDeSuporte(apontarM.error)}</p>
            ) : null}
          </fieldset>
        ) : null}
      </div>
    </GlassCard>
  );
}
