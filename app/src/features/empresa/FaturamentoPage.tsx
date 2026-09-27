import { useEffect, useMemo, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { AvisoDeListaParcial, Button, GlassCard, cn } from '../../components/ui';
import { RotuloDeMicroprocesso } from './components/RotuloDeMicroprocesso';
import { DialogoEmitirFatura } from './components/DialogoEmitirFatura';
import { QuadroDeTributos } from './components/QuadroDeTributos';
import { useTributosDaFatura } from '../../lib/hooks/useFiscal';
import { useClientesParaEscolha, useContasParaEscolha, useNomesDeClientes } from '../../lib/hooks/useEscolhas';
import { useMeuVinculo } from '../../lib/hooks/useMeuVinculo';
import { ehTabelaAusente, useCobrancasFaturaveis, useCreditosDaFatura, useFaturasDoPeriodo, useItensDaFatura } from '../../lib/hooks/useFaturamento';
import { useHorasAFaturar } from '../../lib/hooks/useSuporte';
import { useEspacoAtivo } from '../../lib/espacoAtivoContexto';
import {
  estadoDoTituloDaFatura,
  rotuloDeStatusDeFatura,
  titulosDaFatura,
  totalDosItens,
  type CreditoDeFatura,
  type TituloDaFatura,
} from '../../lib/faturamento';
import type { CobrancaFaturavel, Fatura, TituloDoPeriodo } from '../../lib/services/faturamento';
import type { MeuVinculo } from '../../lib/hooks/useMeuVinculo';
import { formatBRL } from '../../lib/format';
import type { ClienteParaEscolha, DataISO, UUID } from '../../types';
import { useResumoDeFaturamento } from '../../lib/hooks';
import { useMesAtivo } from './mesAtivoContexto';
import { contagemDoHoje } from './components/painel/filtrosDeDestino';

/**
 * Faturamento (`10.2` do mapa) -- a 13ª aba do Volt Empresa, ao FIM do grupo
 * `operacao`, logo depois de "Contratos" (`itensDeNavegacao.ts:82`), pelo
 * mesmo motivo escrito ali para os 10º-12º itens: nenhum item existente muda
 * de posição. Nasce FUNCIONAL -- sem `emDesenvolvimento` (§10.1): apuração,
 * seleção, prévia e emissão desde o primeiro dia.
 *
 * ── Os três blocos, e nenhum é um dashboard (§10.2) ──────────────────────────
 * 1. o filtro de período (vencimento, não `emitida_em` -- ver o quadro abaixo);
 * 2. a lista agrupada por CLIENTE (N5), quebrada por contrato dentro do
 *    grupo, com o SETOR em cada linha (é ele que decide a alçada, guarda 4);
 * 3. as faturas do período, com o estado de CADA TÍTULO (N4) -- nunca um
 *    estado só para a fatura.
 *
 * ── O EIXO DOS TRÊS BLOCOS É O VENCIMENTO ────────────────────────────────────
 * `listarFaturasDoPeriodo`/`listarCobrancasFaturaveis` (T5) já leem por
 * `vencimento`; esta tela só CONSOME os dois, nunca reimplementa o filtro.
 *
 * ── A ousadia mora só no diálogo de emissão (`DialogoEmitirFatura`) ─────────
 * O resto desta tela é quieto de propósito (Direção de design do plano):
 * tipografia, nunca cor, para status de fatura e estado de título -- exceto
 * o aviso do quarto estado do título ("removido do caixa"), que usa
 * `text-warning` com borda tracejada, molde de `PedidosDoEspaco.tsx`.
 *
 * ── O gate é o verbo `faturar`, NUNCA `gerir_contratos` (§10.3, N1) ─────────
 * `temVerboFaturar`/`alcancaSetor` (abaixo) são o espelho de EXIBIÇÃO, no
 * mesmo molde de `podeGerirContrato` (`lib/contratos.ts`) -- conveniência,
 * não segurança: quem decide de verdade é a guarda 4 de `emitir_fatura`.
 * ⚠️ Um grupo com QUALQUER cobrança fora do alcance do setor vem com o botão
 * DESABILITADO e o motivo escrito -- as linhas continuam visíveis, porque
 * escondê-las faria o total do grupo mentir (§10.2).
 *
 * ── Nenhuma conta de pro rata aqui, nenhum botão de enviar ao cliente ───────
 * A conta mora só no servidor (B14); o envio (`10.6`) é decisão do dono,
 * fora de escopo -- nem desabilitado, nem "em breve" (§1.1).
 */
const DATA_ISO = /^\d{4}-\d{2}-\d{2}$/;

/** O período vindo do item do Hoje (§8.9): `?de=<vencimento mais antigo>&ate=<fim do mês corrente>`. */
function periodoDaUrl(de: string | null, ate: string | null): { de: string; ate: string } | null {
  return de !== null && ate !== null && DATA_ISO.test(de) && DATA_ISO.test(ate) ? { de, ate } : null;
}

export function FaturamentoPage() {
  const { espacoId } = useEspacoAtivo();
  const { vinculo } = useMeuVinculo();
  //  Fase Hierarquia (22/09): Faturamento so APONTA conta e cliente; os dois
  //  cadastros inteiros estao atras de `ver_contas`/`ver_comercial`, e as duas
  //  views sao liberadas tambem por `ver_faturamento`/`faturar`.
  const contas = useContasParaEscolha(espacoId);
  // A carteira, para o quadro de tributos saber de QUEM e a fatura -- mesma
  // chave que a aba Comercial usa, entao o React Query serve do cache.
  const clientes = useClientesParaEscolha(espacoId);

  const hoje = new Date();
  const [parametros] = useSearchParams();
  const doHoje = periodoDaUrl(parametros.get('de'), parametros.get('ate'));
  const [de, setDe] = useState<string>(() => doHoje?.de ?? isoUtc(primeiroDiaDoMesUtc(hoje)));
  const [ate, setAte] = useState<string>(() => doHoje?.ate ?? isoUtc(ultimoDiaDoMesUtc(hoje)));
  //  A contagem do Hoje só vale com o período DO item na tela.
  const noRecorteDoHoje = doHoje !== null && doHoje.de === de && doHoje.ate === ate;
  const { competencia } = useMesAtivo();
  const resumoDeFaturamento = useResumoDeFaturamento(competencia, noRecorteDoHoje);

  const cobrancas = useCobrancasFaturaveis(espacoId, de as DataISO, ate as DataISO);
  const faturasPeriodo = useFaturasDoPeriodo(de as DataISO, ate as DataISO);

  // Checkbox por cobrança -- `desmarcadas` guarda quem foi TIRADO da seleção;
  // o grupo inteiro nasce pré-selecionado (§10.2), então a ausência do id
  // aqui já significa "selecionada".
  const [desmarcadas, setDesmarcadas] = useState<Set<UUID>>(new Set());
  function alternarSelecao(id: UUID) {
    setDesmarcadas((prev) => {
      const novo = new Set(prev);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });
  }

  //  ANEXO 2 da Task 11: o nome do cliente vinha por embed aninhado
  //  (`contrato:contratos(..., cliente:clientes(nome))`) e voltaria `null` para
  //  um cargo com `ver_faturamento` e sem `ver_comercial`. Vem da lista de
  //  escolha que esta pagina ja pede.
  const nomesDeClientes = useNomesDeClientes(espacoId);
  const grupos = useMemo(
    () => agruparPorCliente(cobrancas.data ?? [], nomesDeClientes),
    [cobrancas.data, nomesDeClientes],
  );

  // D11 do plano: o cliente com SÓ horas pendentes (sem cobrança de plano)
  // também abre o diálogo de emissão -- senão o excedente/atendimento dele
  // nunca vira fatura.
  const horas = useHorasAFaturar(espacoId);
  const clientesSoComHoras = useMemo(() => {
    const comCobranca = new Set(grupos.map((g) => g.clienteId));
    const mapa = new Map<UUID, string>();
    for (const e of horas.data?.excedentes ?? []) if (!comCobranca.has(e.cliente_id)) mapa.set(e.cliente_id, e.cliente_nome);
    for (const a of horas.data?.atendimentos ?? []) if (!comCobranca.has(a.cliente_id)) mapa.set(a.cliente_id, a.cliente_nome);
    return [...mapa.entries()].map(([clienteId, clienteNome]) => ({ clienteId, clienteNome }));
  }, [grupos, horas.data]);

  //  D-P8: a seção de horas reagrupa por cliente o que `horas_a_faturar` JÁ
  //  devolve (uma linha jsonb da RPC) — nenhuma consulta nova, nenhum dinheiro somado aqui.
  const horasPorCliente = useMemo(() => {
    const mapa = new Map<UUID, { clienteId: UUID; clienteNome: string; minutosAvulsos: number; horasExcedentes: number }>();
    const linha = (id: UUID, nome: string) => {
      const atual = mapa.get(id) ?? { clienteId: id, clienteNome: nome, minutosAvulsos: 0, horasExcedentes: 0 };
      mapa.set(id, atual);
      return atual;
    };
    for (const a of horas.data?.atendimentos ?? []) linha(a.cliente_id, a.cliente_nome).minutosAvulsos += a.minutos;
    for (const e of horas.data?.excedentes ?? []) linha(e.cliente_id, e.cliente_nome).horasExcedentes += Number(e.excedente_horas);
    return [...mapa.values()].sort((x, y) => x.clienteNome.localeCompare(y.clienteNome));
  }, [horas.data]);
  //  A âncora do item do Hoje: rola até a seção quando os dados chegam.
  const { hash } = useLocation();
  useEffect(() => {
    if (hash === '#horas-a-faturar' && !horas.isPending) document.getElementById('horas-a-faturar')?.scrollIntoView({ block: 'start' });
  }, [hash, horas.isPending]);

  const [clienteParaEmitir, setClienteParaEmitir] = useState<GrupoDeCliente | null>(null);

  const cobrancasTabelaAusente = cobrancas.isError && ehTabelaAusente(cobrancas.error);
  const faturasTabelaAusente = faturasPeriodo.isError && ehTabelaAusente(faturasPeriodo.error);

  return (
    <div className="flex flex-col gap-6">
      <GlassCard padding="none" className="flex flex-col gap-4 p-5 sm:p-6" data-testid="faturamento-filtro">
        <div className="flex flex-col gap-1">
          <RotuloDeMicroprocesso codigo="10.2" texto="apuração do período" />
          <h2 className="text-lg font-semibold text-text-primary">Faturamento</h2>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:max-w-md">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="faturamento-de" className="text-xs font-semibold tracking-wide text-text-muted uppercase">
              Vencimento de
            </label>
            <input
              id="faturamento-de"
              type="date"
              value={de}
              onChange={(e) => setDe(e.target.value)}
              className="flex h-11 items-center rounded-control border border-border-glass bg-surface px-4 text-sm text-text-primary backdrop-blur-xl outline-none focus:border-accent focus:bg-surface-strong focus:ring-2 focus:ring-accent/40"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="faturamento-ate" className="text-xs font-semibold tracking-wide text-text-muted uppercase">
              até
            </label>
            <input
              id="faturamento-ate"
              type="date"
              value={ate}
              onChange={(e) => setAte(e.target.value)}
              className="flex h-11 items-center rounded-control border border-border-glass bg-surface px-4 text-sm text-text-primary backdrop-blur-xl outline-none focus:border-accent focus:bg-surface-strong focus:ring-2 focus:ring-accent/40"
            />
          </div>
        </div>
      </GlassCard>

      <GlassCard padding="none" className="overflow-x-auto" data-testid="faturamento-cobrancas">
        <div className="flex flex-col gap-1 p-5 pb-0 sm:p-6 sm:pb-0">
          <h3 className="text-base font-semibold text-text-primary">Cobranças faturáveis, por cliente</h3>
        </div>

        {espacoId === null || cobrancas.isLoading ? (
          <div className="p-5 sm:p-6" role="status" aria-live="polite">
            <span className="sr-only">Carregando as cobranças faturáveis…</span>
            <div className="h-24 animate-pulse rounded-glass-sm bg-surface-sunken" />
          </div>
        ) : cobrancas.isError && grupos.length === 0 ? (
          <p role="alert" className="p-5 text-sm text-negative sm:p-6">
            {cobrancasTabelaAusente
              ? 'Esta área ainda não foi publicada nesta empresa. Fale com quem cuida do sistema.'
              : 'Não consegui carregar as cobranças agora.'}
          </p>
        ) : grupos.length === 0 ? (
          <p className="p-5 text-sm text-text-secondary sm:p-6">Nenhuma cobrança a faturar neste período.</p>
        ) : (
          <div className="flex flex-col">
            {grupos.map((grupo) => (
              <GrupoDeClienteBloco
                key={grupo.clienteId}
                grupo={grupo}
                vinculo={vinculo}
                desmarcadas={desmarcadas}
                onAlternar={alternarSelecao}
                onEmitir={() => setClienteParaEmitir(grupo)}
              />
            ))}
          </div>
        )}

        {/* D11: cliente sem cobrança de plano, mas com horas (excedente ou
            atendimento sem contrato) pendentes -- aparece nos DOIS ramos
            acima (lista vazia ou preenchida), nunca escondido atrás deles. */}
        {clientesSoComHoras.length > 0 ? (
          <ul data-testid="faturamento-clientes-so-horas" className="flex flex-col border-t border-border-glass p-5 sm:p-6">
            {clientesSoComHoras.map((c) => (
              <li key={c.clienteId} className="flex min-h-11 items-center justify-between gap-2 py-1 text-sm">
                <span className="text-text-primary">{c.clienteNome} — horas a faturar</span>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setClienteParaEmitir({ clienteId: c.clienteId, clienteNome: c.clienteNome, contratos: [], cobrancas: [] })}
                >
                  Emitir fatura
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
        <AvisoDeListaParcial
          linhas={(cobrancas.data ?? []).length}
          contagem={noRecorteDoHoje ? contagemDoHoje(resumoDeFaturamento.data, 'faturamento.cobrancas_a_faturar') : null}
        />
      </GlassCard>

      <GlassCard padding="none" className="overflow-x-auto" data-testid="faturamento-faturas-do-periodo">
        <div className="flex flex-col gap-1 p-5 pb-0 sm:p-6 sm:pb-0">
          <h3 className="text-base font-semibold text-text-primary">Faturas do período</h3>
        </div>

        {espacoId === null || faturasPeriodo.isLoading ? (
          <div className="p-5 sm:p-6" role="status" aria-live="polite">
            <span className="sr-only">Carregando as faturas do período…</span>
            <div className="h-24 animate-pulse rounded-glass-sm bg-surface-sunken" />
          </div>
        ) : faturasPeriodo.isError && (faturasPeriodo.data ?? []).length === 0 ? (
          <p role="alert" className="p-5 text-sm text-negative sm:p-6">
            {faturasTabelaAusente
              ? 'Esta área ainda não foi publicada nesta empresa. Fale com quem cuida do sistema.'
              : 'Não consegui carregar as faturas agora.'}
          </p>
        ) : (faturasPeriodo.data ?? []).length === 0 ? (
          <p className="p-5 text-sm text-text-secondary sm:p-6">Nenhuma fatura com título vencível neste período.</p>
        ) : (
          <ul className="flex flex-col p-5 pt-3 sm:p-6 sm:pt-3">
            {agruparPorFatura(faturasPeriodo.data ?? []).map((g) => (
              <LinhaFaturaDoPeriodo
                key={g.fatura.id}
                fatura={g.fatura}
                titulosDoPeriodo={g.titulos}
                clientes={clientes.data ?? []}
              />
            ))}
          </ul>
        )}
      </GlassCard>

      <GlassCard padding="none" className="overflow-x-auto" data-testid="faturamento-horas">
        <section id="horas-a-faturar" aria-labelledby="t-horas-a-faturar" className="flex flex-col gap-2 p-5 sm:p-6">
          <h3 id="t-horas-a-faturar" className="text-base font-semibold text-text-primary">
            Horas a faturar, por cliente
          </h3>
          {horas.isPending ? (
            <div role="status" aria-live="polite" className="h-16 animate-pulse rounded-glass-sm bg-surface-sunken motion-reduce:animate-none">
              <span className="sr-only">Carregando as horas a faturar…</span>
            </div>
          ) : horas.isError ? (
            <p role="alert" className="text-sm text-negative">Não consegui carregar as horas a faturar agora.</p>
          ) : horasPorCliente.length === 0 ? (
            <p className="text-sm text-text-secondary">Nenhuma hora a faturar.</p>
          ) : (
            <ul className="flex flex-col">
              {horasPorCliente.map((c) => (
                <li key={c.clienteId} className="flex min-h-11 flex-wrap items-center justify-between gap-2 border-b border-border-glass/60 py-2 text-sm last:border-0">
                  <span className="text-text-primary">{c.clienteNome}</span>
                  <span className="num font-dado text-xs text-text-secondary">
                    {c.minutosAvulsos > 0 ? `${c.minutosAvulsos} min avulsos` : null}
                    {c.minutosAvulsos > 0 && c.horasExcedentes > 0 ? ' · ' : null}
                    {c.horasExcedentes > 0 ? `${c.horasExcedentes} h de excedente` : null}
                  </span>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      setClienteParaEmitir(
                        grupos.find((g) => g.clienteId === c.clienteId) ?? { clienteId: c.clienteId, clienteNome: c.clienteNome, contratos: [], cobrancas: [] },
                      )
                    }
                  >
                    Emitir fatura
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </GlassCard>

      {clienteParaEmitir ? (
        <DialogoEmitirFatura
          open
          onClose={() => setClienteParaEmitir(null)}
          espacoId={espacoId}
          clienteId={clienteParaEmitir.clienteId}
          clienteNome={clienteParaEmitir.clienteNome}
          cobrancas={clienteParaEmitir.cobrancas.filter((c) => !desmarcadas.has(c.id))}
          contas={contas.data ?? []}
          vencimentoPadrao={ate as DataISO}
        />
      ) : null}
    </div>
  );
}

// ── Datas: `Date.UTC`, nunca `new Date(iso)` sobre string ISO ────────────────

function isoUtc(d: Date): string {
  const ano = d.getUTCFullYear();
  const mes = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dia = String(d.getUTCDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

function primeiroDiaDoMesUtc(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
}

function ultimoDiaDoMesUtc(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
}

/** `DD/MM`, por split de string ISO -- NUNCA `new Date(iso)`. */
function formatDiaMes(iso: string): string {
  const [, mes, dia] = iso.split('-');
  return `${dia}/${mes}`;
}

/** Competência (`"set/2026"`), por split de string ISO -- molde de `FichaDoContrato.tsx`. */
const MESES_ABREV = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
function formatCompetencia(iso: string): string {
  const [ano, mes] = iso.split('-');
  return `${MESES_ABREV[Number(mes) - 1]}/${ano}`;
}

// ── O gate: espelho de EXIBIÇÃO do verbo `faturar`, molde de `podeGerirContrato` ──

/** "Este vínculo tem o verbo `faturar`?" -- dono, ou o verbo no cargo. Conveniência, não segurança: quem decide é a guarda 4 do banco. */
function temVerboFaturar(vinculo: MeuVinculo | null): boolean {
  if (vinculo === null) return false;
  if (vinculo.papel === 'dono') return true;
  return (vinculo.permissoes ?? []).includes('faturar');
}

/** Setor NULO é sempre alcançado (qualquer escopo alcança o item sem setor, §8.2 guarda 4, terceira perna). */
function alcancaSetor(vinculo: MeuVinculo | null, setorId: UUID | null): boolean {
  if (setorId === null) return true;
  if (vinculo === null) return false;
  if (vinculo.papel === 'dono') return true;
  return vinculo.escopo === 'tudo' || setorId === vinculo.setorId;
}

// ── Agrupamento por cliente (bloco 2, §10.2) ──────────────────────────────────

interface GrupoDeContrato {
  contratoId: UUID;
  numero: number | null;
  titulo: string;
  setorId: UUID | null;
  setorNome: string | null;
  cobrancas: CobrancaFaturavel[];
}

interface GrupoDeCliente {
  clienteId: UUID;
  clienteNome: string;
  contratos: GrupoDeContrato[];
  cobrancas: CobrancaFaturavel[];
}

function agruparPorCliente(
  lista: readonly CobrancaFaturavel[],
  nomesDeClientes: ReadonlyMap<string, string>,
): GrupoDeCliente[] {
  const clientes = new Map<UUID, GrupoDeCliente>();
  for (const c of lista) {
    const clienteId = c.contrato.cliente_id;
    let grupoCliente = clientes.get(clienteId);
    if (!grupoCliente) {
      grupoCliente = {
        clienteId,
        clienteNome: nomesDeClientes.get(clienteId) ?? '—',
        contratos: [],
        cobrancas: [],
      };
      clientes.set(clienteId, grupoCliente);
    }
    grupoCliente.cobrancas.push(c);

    let grupoContrato = grupoCliente.contratos.find((g) => g.contratoId === c.contrato_id);
    if (!grupoContrato) {
      grupoContrato = {
        contratoId: c.contrato_id,
        numero: c.contrato.numero,
        titulo: c.contrato.titulo,
        setorId: c.contrato.setor_id,
        setorNome: c.contrato.setor?.nome ?? null,
        cobrancas: [],
      };
      grupoCliente.contratos.push(grupoContrato);
    }
    grupoContrato.cobrancas.push(c);
  }
  return [...clientes.values()];
}

function GrupoDeClienteBloco({
  grupo,
  vinculo,
  desmarcadas,
  onAlternar,
  onEmitir,
}: {
  grupo: GrupoDeCliente;
  vinculo: MeuVinculo | null;
  desmarcadas: Set<UUID>;
  onAlternar: (id: UUID) => void;
  onEmitir: () => void;
}) {
  const temVerbo = temVerboFaturar(vinculo);
  const setoresForaDoAlcance = [
    ...new Set(
      grupo.contratos.filter((c) => !alcancaSetor(vinculo, c.setorId)).map((c) => c.setorNome ?? 'sem setor'),
    ),
  ];
  const podeEmitir = temVerbo && setoresForaDoAlcance.length === 0;
  const motivo = !temVerbo
    ? 'Seu cargo não tem o verbo "Emitir faturas".'
    : setoresForaDoAlcance.length > 0
      ? `Fora do seu alcance: ${setoresForaDoAlcance.join(', ')}.`
      : null;

  const totalGrupo = totalDosItens(grupo.cobrancas.filter((c) => !desmarcadas.has(c.id)));

  return (
    <section
      data-testid="faturamento-grupo-cliente"
      className="flex flex-col gap-3 border-t border-border-glass p-5 first:border-t-0 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h4 className="text-sm font-semibold text-text-primary">{grupo.clienteNome}</h4>
        <div className="flex items-center gap-3">
          <span className="num font-dado text-sm font-semibold tabular-nums text-text-primary">
            {formatBRL(totalGrupo)}
          </span>
          <button
            type="button"
            disabled={!podeEmitir}
            onClick={onEmitir}
            title={motivo ?? undefined}
            className={cn(
              'flex min-h-11 items-center rounded-control border px-4 text-sm font-semibold',
              'transition-colors duration-[var(--duration-fast)] ease-glass',
              'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
              podeEmitir
                ? 'border-accent bg-accent-strong text-accent-contrast hover:bg-accent'
                : 'cursor-not-allowed border-border-glass bg-surface-sunken text-text-muted',
            )}
          >
            Emitir fatura
          </button>
        </div>
      </div>

      {motivo !== null ? (
        <p role="alert" className="text-xs text-text-muted">
          {motivo}
        </p>
      ) : null}

      <table className="w-full min-w-[640px] border-collapse text-sm">
        <caption className="sr-only">
          Cobranças faturáveis de {grupo.clienteNome}, por contrato, com competência, vencimento, setor e valor.
        </caption>
        <thead>
          <tr className="border-b border-border-glass text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase">
            <th scope="col" className="w-8 py-2 text-left">
              <span className="sr-only">Selecionar</span>
            </th>
            <th scope="col" className="py-2 text-left">Contrato</th>
            <th scope="col" className="py-2 text-left">Competência</th>
            <th scope="col" className="py-2 text-left">Vencimento</th>
            <th scope="col" className="py-2 text-left">Setor</th>
            <th scope="col" className="py-2 text-right">Valor</th>
          </tr>
        </thead>
        <tbody>
          {grupo.contratos.flatMap((contrato) =>
            contrato.cobrancas.map((c) => (
              <tr key={c.id} className="border-b border-border-glass/60 last:border-0">
                <td className="py-2">
                  <input
                    type="checkbox"
                    aria-label={`Selecionar cobrança de ${contrato.titulo}, vencimento ${formatDiaMes(c.vencimento)}`}
                    checked={!desmarcadas.has(c.id)}
                    onChange={() => onAlternar(c.id)}
                    className="size-4 accent-accent-strong focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
                  />
                </td>
                <td className="py-2 text-text-secondary">
                  {contrato.titulo}
                  {contrato.numero !== null ? ` · #${contrato.numero}` : ''}
                </td>
                <td className="py-2 text-text-secondary">{formatCompetencia(c.competencia)}</td>
                <td className="py-2 text-text-secondary">{formatDiaMes(c.vencimento)}</td>
                <td className="py-2 text-text-secondary">{contrato.setorNome ?? 'sem setor'}</td>
                <td className="num font-dado py-2 text-right tabular-nums text-text-primary">{formatBRL(c.valor)}</td>
              </tr>
            )),
          )}
        </tbody>
      </table>
    </section>
  );
}

// ── Bloco 3: faturas do período, com o estado de CADA TÍTULO (N4, §10.2) ─────

interface GrupoDeFaturaNoPeriodo {
  fatura: Fatura;
  titulos: TituloDoPeriodo[];
}

function agruparPorFatura(lista: readonly TituloDoPeriodo[]): GrupoDeFaturaNoPeriodo[] {
  const porFatura = new Map<UUID, GrupoDeFaturaNoPeriodo>();
  for (const t of lista) {
    let g = porFatura.get(t.fatura_id);
    if (!g) {
      g = { fatura: t.fatura, titulos: [] };
      porFatura.set(t.fatura_id, g);
    }
    g.titulos.push(t);
  }
  return [...porFatura.values()];
}

function chaveDeTitulo(vencimento: string, setorId: UUID | null): string {
  return `${vencimento}|${setorId ?? 'sem-setor'}`;
}

/**
 * Uma fatura do bloco 3 -- busca os PRÓPRIOS itens/créditos (React Query
 * dedup pela chave, então duas linhas da mesma fatura em telas diferentes
 * não custam consulta em dobro). A fatura aparece UMA VEZ, com os títulos
 * do intervalo destacados; os demais ficam atrás de `<details>` -- não
 * somem, mas também não disputam espaço com o que a apuração do período
 * pediu (§10.2, "esconder metade de um documento" é o defeito que §5.8 já
 * recusa do lado da leitura).
 */
function LinhaFaturaDoPeriodo({
  fatura,
  titulosDoPeriodo,
  clientes,
}: {
  fatura: Fatura;
  titulosDoPeriodo: TituloDoPeriodo[];
  /** A carteira já carregada (React Query dedup pela chave) -- é dela que sai `tem_documento` do tomador desta fatura. */
  clientes: readonly ClienteParaEscolha[];
}) {
  const itens = useItensDaFatura(fatura.id);
  const creditos = useCreditosDaFatura(fatura.id);
  const tributos = useTributosDaFatura(fatura.id);

  const todosOsTitulos = titulosDaFatura(itens.data);
  const chavesDoPeriodo = new Set(titulosDoPeriodo.map((t) => chaveDeTitulo(t.vencimento, t.setor_id)));

  const destacados = todosOsTitulos.filter((t) => chavesDoPeriodo.has(chaveDeTitulo(t.vencimento, t.setor_id)));
  const demais = todosOsTitulos.filter((t) => !chavesDoPeriodo.has(chaveDeTitulo(t.vencimento, t.setor_id)));

  return (
    <li data-testid="faturamento-linha-fatura" className="flex flex-col gap-2 border-b border-border-glass/60 py-3 last:border-0">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <span className="text-sm font-medium text-text-primary">
          Fatura #{fatura.numero} <span className="font-normal text-text-secondary">· {rotuloDeStatusDeFatura(fatura.status)}</span>
        </span>
        <span className="num font-dado text-sm font-semibold tabular-nums text-text-primary">{formatBRL(fatura.total)}</span>
      </div>

      <ul className="flex flex-col gap-1 text-sm">
        {(destacados.length > 0 ? destacados : todosOsTitulos).map((t, i) => (
          <LinhaDeTitulo key={i} fatura={fatura} titulo={t} creditos={creditos.data} />
        ))}
      </ul>

      {demais.length > 0 ? (
        <details className="motion-reduce:transition-none">
          <summary className="cursor-pointer text-xs font-medium text-text-muted hover:text-text-secondary">
            + {demais.length} {demais.length === 1 ? 'título' : 'títulos'} desta fatura
          </summary>
          <ul className="mt-1.5 flex flex-col gap-1 text-sm">
            {demais.map((t, i) => (
              <LinhaDeTitulo key={i} fatura={fatura} titulo={t} creditos={creditos.data} />
            ))}
          </ul>
        </details>
      ) : null}

      {/* O quadro "Tributos e retenções" (§8.2, T11) -- MESMO componente da
          seção 6 da ficha do contrato e da mesma família do rodapé da prévia.
          🔴 `clienteTemDocumento` sai de `clientes.tem_documento` (a marca do
          gatilho da `0055`, que TODO membro do espaço lê), NUNCA de
          `cliente_documentos`. Ele PRECISA existir aqui: a guarda 14 da `0062`
          só recusa a emissão quando `retencao_federal` é `'automatico'`, então
          uma fatura de cliente SEM documento e com política `'nunca'`/`'sempre'`
          emite normalmente -- e é neste bloco que o operador com `faturar`
          trabalha. `undefined` enquanto a carteira não carregou: o quadro só
          afirma ausência com `false`. */}
      <QuadroDeTributos
        bruto={fatura.total}
        linhas={tributos.data}
        carregando={tributos.isLoading}
        erro={tributos.isError ? tributos.error : null}
        clienteTemDocumento={clientes.find((c) => c.id === fatura.cliente_id)?.tem_documento}
        testId="faturamento-quadro-tributos"
      />
    </li>
  );
}

function LinhaDeTitulo({
  fatura,
  titulo,
  creditos,
}: {
  fatura: Fatura;
  titulo: TituloDaFatura;
  creditos: readonly CreditoDeFatura[] | null | undefined;
}) {
  const estado = estadoDoTituloDaFatura(fatura, titulo, creditos);

  const texto = (() => {
    switch (estado) {
      case 'a_receber':
        return `a receber — vence em ${formatDiaMes(titulo.vencimento)}`;
      case 'recebido':
        return 'recebido';
      case 'creditado': {
        const credito = (creditos ?? []).find(
          (c) => c.efeito === 'titulo_removido' && c.titulo_vencimento === titulo.vencimento && c.titulo_setor_id === titulo.setor_id,
        );
        return `creditado — a nota de crédito ${credito?.numero ?? '—'} zerou este título`;
      }
      case 'removido_do_caixa':
        return 'título a receber removido do caixa — o valor não aparece em nenhuma previsão';
      default:
        return 'anulada';
    }
  })();

  return (
    <li
      className={cn(
        'flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 rounded-control px-2 py-1',
        estado === 'removido_do_caixa' && 'border border-dashed border-warning/40 bg-warning-soft text-warning',
      )}
    >
      <span className={cn(estado === 'removido_do_caixa' ? 'text-warning' : 'text-text-secondary')}>{texto}</span>
      <span className="num font-dado tabular-nums text-text-primary">{formatBRL(titulo.valor)}</span>
    </li>
  );
}
