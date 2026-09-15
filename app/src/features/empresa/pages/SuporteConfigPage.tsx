import { useState } from 'react';
import { Button, CLASSE_SELECT_VIDRO, GlassCard, Input, InputMoeda } from '../../../components/ui';
import { RotuloDeMicroprocesso } from '../components/RotuloDeMicroprocesso';
import {
  useConfiguracaoDoSuporte, useDefinirValorHoraAvulsa, useMeuVinculo,
  usePreviaDeVencimentos, useRemoverFeriado, useSalvarCalendario, useSalvarFeriado, useSalvarPoliticaSla,
} from '../../../lib/hooks';
import {
  ROTULO_PRIORIDADE, type DiaDaSemana, type JanelasDeExpediente, type ModoContagemSla, type PrioridadeChamado,
} from '../../../lib/suporte';
import type { CalendarioComFeriados, PoliticaComMetas } from '../../../lib/services/suporte';
import { ehTabelaAusente } from '../../../lib/tabelaAusente';
import { parseValorBRL, numeroParaMascara } from '../../../lib/format';
import { useEspacoAtivo } from '../../../lib/espacoAtivoContexto';
import type { MeuVinculo } from '../../../lib/hooks/useMeuVinculo';
import type { Permissao } from '../../../lib/permissoes';
import type { DataISO } from '../../../types';

/**
 * `/empresa/perfil/suporte` (fase Suporte, microprocesso `8.2`, T9) — sub-rota
 * de Perfil, molde de `FiscalPage`: parametrização rara, ato de quem organiza
 * o suporte, não rotina diária — sem lista, sem filtro por período.
 *
 * Spec: `docs/superpowers/specs/2026-09-14-suporte-fase1-design.md` §9.5.
 *
 * ── Direção (`impeccable`, extensão do sistema incumbente — Operate) ─────────
 * Página deliberadamente quieta: os mesmos tokens e o mesmo vocabulário de
 * `FiscalPage` (`cartao-terminal`, `fieldset` com `legend` em caixa alta,
 * `Input`/`CLASSE_SELECT_VIDRO`, `RotuloDeMicroprocesso`). Três cartões, na
 * ordem em que uma pessoa configuraria o suporte pela primeira vez: o
 * calendário (o expediente é o insumo de tudo depois), a política de SLA (que
 * REFERENCIA um calendário) e por último a hora avulsa (independente das
 * duas). A ÚNICA ousadia visual da tela é a Prévia — vive DENTRO do cartão de
 * Políticas de SLA (ela depende da política escolhida), num painel
 * `bg-surface-sunken` com os dois horários em `font-dado num` num peso mais
 * forte que o resto do cartão — destaque por TIPOGRAFIA e FUNDO já existentes,
 * nenhuma cor nova.
 *
 * As sete linhas de dia-da-semana e as quatro linhas de prioridade usam
 * `divide-y` para virar uma TABELA de leitura (rótulo fixo à esquerda,
 * controles compactos à direita) em vez de uma parede de campos repetidos —
 * mesmo raciocínio do bloco Horas/Pacote de horas da ficha do contrato.
 *
 * ── Nenhuma checagem de permissão do lado do app ─────────────────────────────
 * `temVerbo` é conveniência de EXIBIÇÃO (molde `ClientesDoEspaco.tsx:25`):
 * decide só se os controles de escrita aparecem. Quem decide de verdade é o
 * banco — sem o verbo, a RPC recusa com `42501`.
 *
 * ── O relógio mora no banco ───────────────────────────────────────────────────
 * A Prévia vem de `usePreviaDeVencimentos` (RPC `previa_de_vencimentos`).
 * Nenhuma conta de prazo é feita neste arquivo — as puras de contagem de
 * `lib/suporte.ts` (T1, só para a contagem regressiva de outra tela) não
 * aparecem aqui de propósito.
 */
export function SuporteConfigPage() {
  const { espacoId } = useEspacoAtivo();
  const { vinculo } = useMeuVinculo();
  const podeGerir = temVerbo(vinculo, 'gerir_suporte');
  const config = useConfiguracaoDoSuporte(espacoId);
  const salvarCal = useSalvarCalendario(espacoId);
  const salvarFer = useSalvarFeriado();
  const removerFer = useRemoverFeriado();
  const salvarPol = useSalvarPoliticaSla(espacoId);
  const salvarHora = useDefinirValorHoraAvulsa(espacoId);

  const calendarios = config.data?.calendarios ?? [];
  const politicas = config.data?.politicas ?? [];
  const [calendarioId, setCalendarioId] = useState<string | null>(null);
  const [politicaId, setPoliticaId] = useState<string | null>(null);
  const [cal, setCal] = useState<RascunhoCalendario | null>(null);
  const [pol, setPol] = useState<RascunhoPolitica | null>(null);
  const [valorHora, setValorHora] = useState<string | null>(null);
  const [feriado, setFeriado] = useState({ data: '', descricao: '' });

  //  O ESCOLHIDO: o do seletor; sem escolha, o padrão; sem padrão, o primeiro.
  const calendarioEscolhido =
    calendarios.find((c) => c.id === calendarioId) ?? calendarios.find((c) => c.padrao) ?? calendarios[0] ?? null;
  const politicaEscolhida =
    politicas.find((p) => p.id === politicaId) ?? politicas.find((p) => p.padrao) ?? politicas[0] ?? null;
  const calEmEdicao = cal ?? (calendarioEscolhido ? rascunhoDeCalendario(calendarioEscolhido) : null);
  const polEmEdicao = pol ?? (politicaEscolhida ? rascunhoDePolitica(politicaEscolhida) : null);
  const previa = usePreviaDeVencimentos(politicaEscolhida?.id ?? null);

  const valorHoraExibido = valorHora ?? (config.data?.valor_hora_avulsa != null ? numeroParaMascara(config.data.valor_hora_avulsa) : '');

  if (espacoId === null || config.isPending) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-6 lg:p-8" data-testid="suporte-config">
        <GlassCard className="cartao-terminal" role="status" aria-live="polite">
          <span className="sr-only">Carregando a configuração do suporte…</span>
          <div className="h-24 animate-pulse rounded-glass-sm bg-surface-sunken" />
        </GlassCard>
      </div>
    );
  }
  if (config.isError) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-6 lg:p-8" data-testid="suporte-config">
        <GlassCard className="cartao-terminal">
          <p role="alert" className="text-sm text-negative">
            {ehTabelaAusente(config.error)
              ? 'Esta área ainda não foi publicada nesta empresa. Fale com quem cuida do sistema.'
              : 'Não consegui carregar a configuração do suporte agora.'}
          </p>
        </GlassCard>
      </div>
    );
  }

  const mudarJanela = (chave: DiaDaSemana, i: number, lado: 0 | 1, valor: string) =>
    calEmEdicao && setCal({
      ...calEmEdicao,
      janelas: {
        ...calEmEdicao.janelas,
        [chave]: calEmEdicao.janelas[chave].map((p, j) => (j === i ? (lado === 0 ? [valor, p[1]] : [p[0], valor]) : p)),
      },
    });

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-6 lg:p-8" data-testid="suporte-config">
      <div className="flex flex-col gap-1">
        <RotuloDeMicroprocesso codigo="8.2" texto="classificação e SLA" />
        <h1 className="text-lg font-semibold text-text-primary">Suporte da empresa</h1>
        <p className="text-sm text-text-secondary">Expediente, feriados, metas de SLA e valor da hora avulsa</p>
        {!podeGerir ? (
          <p className="mt-1 text-sm text-text-secondary">
            Só quem tem o verbo &quot;Configurar o suporte&quot; altera esta página.
          </p>
        ) : null}
      </div>

      {/* ── Calendário de expediente ───────────────────────────────────── */}
      <GlassCard data-testid="suporte-config-calendario" className="cartao-terminal flex flex-col gap-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-base font-semibold text-text-primary">Calendário de expediente</h2>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Calendário"
              className={cnSelect}
              value={calendarioEscolhido?.id ?? ''}
              onChange={(e) => { setCalendarioId(e.target.value); setCal(null); }}
            >
              {calendarios.map((c) => (
                <option key={c.id} value={c.id}>{c.nome}{c.padrao ? ' (padrão)' : ''}</option>
              ))}
            </select>
            {podeGerir ? (
              <Button
                type="button"
                variant="secondary"
                onClick={() => setCal({ id: null, nome: 'Novo calendário', fuso: 'America/Sao_Paulo', padrao: false, janelas: JANELAS_PADRAO })}
              >
                Novo calendário
              </Button>
            ) : null}
          </div>
        </div>

        {calEmEdicao ? (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label="Nome do calendário"
                value={calEmEdicao.nome}
                disabled={!podeGerir}
                onChange={(e) => setCal({ ...calEmEdicao, nome: e.target.value })}
              />
              <Input
                label="Fuso horário"
                value={calEmEdicao.fuso}
                disabled={!podeGerir}
                onChange={(e) => setCal({ ...calEmEdicao, fuso: e.target.value })}
              />
            </div>
            <label className="flex w-fit items-center gap-2 text-sm text-text-primary">
              <input
                type="checkbox"
                className="size-4 accent-accent-strong"
                checked={calEmEdicao.padrao}
                disabled={!podeGerir}
                onChange={(e) => setCal({ ...calEmEdicao, padrao: e.target.checked })}
              />
              Calendário padrão
            </label>

            <div className="flex flex-col divide-y divide-border-glass border-t border-b border-border-glass">
              {DIAS.map(({ chave, rotulo }) => (
                <div key={chave} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                  <span className="w-24 shrink-0 text-sm font-medium text-text-secondary">{rotulo}</span>
                  <div className="flex flex-1 flex-wrap items-center gap-3">
                    {calEmEdicao.janelas[chave].map(([ini, fim], i) => (
                      <div key={`${chave}-${i}`} className="flex flex-wrap items-center gap-1.5">
                        <div className="w-24">
                          <Input
                            aria-label={`${rotulo} início ${i + 1}`}
                            type="time"
                            value={ini}
                            disabled={!podeGerir}
                            onChange={(e) => mudarJanela(chave, i, 0, e.target.value)}
                          />
                        </div>
                        <span aria-hidden className="text-text-muted">–</span>
                        <div className="w-24">
                          <Input
                            aria-label={`${rotulo} fim ${i + 1}`}
                            type="time"
                            value={fim}
                            disabled={!podeGerir}
                            onChange={(e) => mudarJanela(chave, i, 1, e.target.value)}
                          />
                        </div>
                        {podeGerir ? (
                          <Button
                            type="button"
                            variant="ghost"
                            onClick={() => setCal({
                              ...calEmEdicao,
                              janelas: { ...calEmEdicao.janelas, [chave]: calEmEdicao.janelas[chave].filter((_, j) => j !== i) },
                            })}
                          >
                            Remover
                          </Button>
                        ) : null}
                      </div>
                    ))}
                    {podeGerir ? (
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => setCal({
                          ...calEmEdicao,
                          janelas: { ...calEmEdicao.janelas, [chave]: [...calEmEdicao.janelas[chave], ['08:00', '12:00']] },
                        })}
                      >
                        Adicionar janela
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>

            {podeGerir ? (
              <Button
                type="button"
                className="w-fit"
                onClick={() => salvarCal.mutate(calEmEdicao, { onSuccess: (id) => { setCalendarioId(id); setCal(null); } })}
                disabled={salvarCal.isPending}
              >
                {salvarCal.isPending ? 'Salvando…' : 'Salvar calendário'}
              </Button>
            ) : null}
          </>
        ) : null}

        {/* Feriados: só faz sentido sob um calendário JÁ SALVO (precisa do id
            para a FK) -- por isso o gate é `calEmEdicao?.id === o escolhido`,
            não só "existe rascunho". Um calendário novo ainda sem "Salvar"
            não tem onde pendurar feriado. */}
        {calendarioEscolhido && calEmEdicao?.id === calendarioEscolhido.id ? (
          <div data-testid="suporte-config-feriados" className="flex flex-col gap-3 border-t border-border-glass pt-4">
            <h3 className="text-sm font-semibold text-text-primary">Feriados</h3>
            {calendarioEscolhido.feriados.length > 0 ? (
              <ul className="flex flex-col gap-1.5">
                {calendarioEscolhido.feriados.map((f) => (
                  <li key={f.id} className="flex items-center gap-3 text-sm">
                    <span className="num font-dado w-24 shrink-0 text-text-primary">{formatarDataOuSo(f.data)}</span>
                    <span className="flex-1 text-text-secondary">{f.descricao}</span>
                    {podeGerir ? (
                      <Button type="button" variant="ghost" onClick={() => removerFer.mutate(f.id)}>
                        Remover
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-text-muted">Nenhum feriado cadastrado neste calendário.</p>
            )}
            {podeGerir ? (
              <div className="flex flex-wrap items-end gap-3">
                <div className="w-40">
                  <Input
                    label="Data do feriado"
                    type="date"
                    value={feriado.data}
                    onChange={(e) => setFeriado({ ...feriado, data: e.target.value })}
                  />
                </div>
                <div className="min-w-48 flex-1">
                  <Input
                    label="Descrição do feriado"
                    value={feriado.descricao}
                    onChange={(e) => setFeriado({ ...feriado, descricao: e.target.value })}
                  />
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={feriado.data.trim() === '' || feriado.descricao.trim() === '' || salvarFer.isPending}
                  onClick={() => salvarFer.mutate(
                    { calendarioId: calendarioEscolhido.id, data: feriado.data as DataISO, descricao: feriado.descricao },
                    { onSuccess: () => setFeriado({ data: '', descricao: '' }) },
                  )}
                >
                  Adicionar feriado
                </Button>
              </div>
            ) : null}
          </div>
        ) : null}
      </GlassCard>

      {/* ── Políticas de SLA ───────────────────────────────────────────── */}
      <GlassCard data-testid="suporte-config-politica" className="cartao-terminal flex flex-col gap-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-base font-semibold text-text-primary">Políticas de SLA</h2>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Política"
              className={cnSelect}
              value={politicaEscolhida?.id ?? ''}
              onChange={(e) => { setPoliticaId(e.target.value); setPol(null); }}
            >
              {politicas.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nome}{p.padrao ? ' (padrão)' : ''}{p.ativa ? '' : ' (inativa)'}
                </option>
              ))}
            </select>
            {podeGerir && polEmEdicao ? (
              <Button
                type="button"
                variant="secondary"
                onClick={() => setPol({ ...polEmEdicao, id: null, nome: 'Nova política', padrao: false, ativa: true })}
              >
                Nova política
              </Button>
            ) : null}
          </div>
        </div>

        {polEmEdicao ? (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Input
                label="Nome da política"
                value={polEmEdicao.nome}
                disabled={!podeGerir}
                onChange={(e) => setPol({ ...polEmEdicao, nome: e.target.value })}
              />
              <div className="flex flex-col gap-1.5">
                <label htmlFor={`${idPol}-calendario`} className="text-sm font-medium text-text-secondary">Calendário da política</label>
                <select
                  id={`${idPol}-calendario`}
                  className={cnSelect}
                  value={polEmEdicao.calendario_id}
                  disabled={!podeGerir}
                  onChange={(e) => setPol({ ...polEmEdicao, calendario_id: e.target.value })}
                >
                  {calendarios.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
              </div>
              <Input
                label="Dias para encerrar"
                type="number"
                min={1}
                max={28}
                value={polEmEdicao.dias_para_encerrar}
                disabled={!podeGerir}
                onChange={(e) => setPol({ ...polEmEdicao, dias_para_encerrar: Number(e.target.value) })}
              />
            </div>

            <div className="flex flex-wrap gap-5">
              <label className="flex items-center gap-2 text-sm text-text-primary">
                <input
                  type="checkbox"
                  className="size-4 accent-accent-strong"
                  checked={polEmEdicao.padrao}
                  disabled={!podeGerir}
                  onChange={(e) => setPol({ ...polEmEdicao, padrao: e.target.checked })}
                />
                Política padrão
              </label>
              <label className="flex items-center gap-2 text-sm text-text-primary">
                <input
                  type="checkbox"
                  className="size-4 accent-accent-strong"
                  checked={polEmEdicao.ativa}
                  disabled={!podeGerir}
                  onChange={(e) => setPol({ ...polEmEdicao, ativa: e.target.checked })}
                />
                Ativa
              </label>
            </div>

            <div className="flex flex-col gap-2 border-t border-b border-border-glass">
              <div className="hidden gap-3 pt-3 text-xs font-semibold tracking-wide text-text-muted uppercase sm:grid sm:grid-cols-[6rem_9rem_1fr_1fr]">
                <span>Prioridade</span>
                <span>Modo</span>
                <span>1ª resposta (min)</span>
                <span>Resolução (min)</span>
              </div>
              <div className="flex flex-col divide-y divide-border-glass">
                {PRIORIDADES.map((pr) => {
                  const m = polEmEdicao.metas.find((x) => x.prioridade === pr);
                  if (!m) return null;
                  const trocar = (campo: 'modo' | 'primeira_resposta_min' | 'resolucao_min', v: string) =>
                    setPol({
                      ...polEmEdicao,
                      metas: polEmEdicao.metas.map((x) =>
                        x.prioridade === pr ? (campo === 'modo' ? { ...x, modo: v as ModoContagemSla } : { ...x, [campo]: Number(v) }) : x),
                    });
                  return (
                    <div key={pr} className="grid grid-cols-2 items-center gap-3 py-3 sm:grid-cols-[6rem_9rem_1fr_1fr]">
                      <span className="text-sm font-medium text-text-primary">{ROTULO_PRIORIDADE[pr]}</span>
                      <select
                        aria-label={`Modo ${ROTULO_PRIORIDADE[pr]}`}
                        className={cnSelect}
                        value={m.modo}
                        disabled={!podeGerir}
                        onChange={(e) => trocar('modo', e.target.value)}
                      >
                        <option value="horas_uteis">Horas úteis</option>
                        <option value="horas_corridas">Horas corridas</option>
                      </select>
                      <Input
                        aria-label={`Primeira resposta (min) ${ROTULO_PRIORIDADE[pr]}`}
                        type="number"
                        min={1}
                        value={m.primeira_resposta_min}
                        disabled={!podeGerir}
                        onChange={(e) => trocar('primeira_resposta_min', e.target.value)}
                      />
                      <Input
                        aria-label={`Resolução (min) ${ROTULO_PRIORIDADE[pr]}`}
                        type="number"
                        min={1}
                        value={m.resolucao_min}
                        disabled={!podeGerir}
                        onChange={(e) => trocar('resolucao_min', e.target.value)}
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            {podeGerir ? (
              <Button
                type="button"
                className="w-fit"
                onClick={() => salvarPol.mutate(polEmEdicao, { onSuccess: (id) => { setPoliticaId(id); setPol(null); } })}
                disabled={salvarPol.isPending}
              >
                {salvarPol.isPending ? 'Salvando…' : 'Salvar política'}
              </Button>
            ) : null}
          </>
        ) : null}

        {/* ── A prévia: a única ousadia visual desta tela ──────────────────
            `bg-surface-sunken` (token já existente) + `font-dado num` mais
            forte -- destaque por tipografia/fundo, nenhuma cor nova. Lida
            de `usePreviaDeVencimentos` (RPC), nunca calculada aqui. */}
        {politicaEscolhida ? (
          <div
            data-testid="suporte-config-previa"
            className="flex flex-col gap-1.5 rounded-glass-sm bg-surface-sunken p-4"
          >
            <h3 className="text-xs font-semibold tracking-wide text-text-muted uppercase">Prévia</h3>
            {previa.data ? (
              <>
                <p className="text-sm text-text-primary">
                  um chamado urgente aberto agora vence em{' '}
                  <span className="num font-dado font-semibold">{formatarInstante(previa.data.urgente.primeira_resposta_vence_em)}</span>{' '}
                  (primeira resposta)
                </p>
                <p className="text-sm text-text-primary">
                  um chamado urgente aberto agora vence em{' '}
                  <span className="num font-dado font-semibold">{formatarInstante(previa.data.urgente.resolucao_vence_em)}</span>{' '}
                  (resolução)
                </p>
              </>
            ) : (
              <p className="text-sm text-text-muted">Calculando…</p>
            )}
          </div>
        ) : null}
      </GlassCard>

      {/* ── Valor da hora avulsa ───────────────────────────────────────── */}
      <GlassCard data-testid="suporte-config-hora-avulsa" className="cartao-terminal flex flex-col gap-3">
        <h2 className="text-base font-semibold text-text-primary">Valor da hora avulsa</h2>
        <p className="text-sm text-text-secondary">Sem valor, o atendimento sem contrato não é faturável.</p>
        <div className="max-w-64">
          <InputMoeda
            aria-label="Valor da hora avulsa"
            leadingSlot="R$"
            placeholder="0,00"
            disabled={!podeGerir}
            value={valorHoraExibido}
            onChange={setValorHora}
          />
        </div>
        {podeGerir ? (
          <Button
            type="button"
            className="w-fit"
            disabled={salvarHora.isPending}
            onClick={() => salvarHora.mutate(valorHoraExibido.trim() === '' ? null : parseValorBRL(valorHoraExibido))}
          >
            {salvarHora.isPending ? 'Salvando…' : 'Salvar'}
          </Button>
        ) : null}
      </GlassCard>
    </div>
  );
}

// ── Auxiliares locais ────────────────────────────────────────────────────

const cnSelect = `${CLASSE_SELECT_VIDRO} sm:w-56`;
// Id fixo (não `useId`): esta página só monta UMA vez por rota (não é
// componente repetido numa lista), então não há risco de colisão entre
// instâncias -- só liga o `<label>` de "Calendário da política" ao `<select>`.
const idPol = 'suporte-config-politica-calendario';

/** Conveniência de EXIBIÇÃO, nunca segurança -- molde de `ClientesDoEspaco.tsx:25`. */
function temVerbo(vinculo: MeuVinculo | null, verbo: Permissao): boolean {
  if (vinculo === null) return false;
  return vinculo.papel === 'dono' || (vinculo.permissoes ?? []).includes(verbo);
}

const DIAS: Array<{ chave: DiaDaSemana; rotulo: string }> = [
  { chave: 'dom', rotulo: 'Domingo' }, { chave: 'seg', rotulo: 'Segunda' }, { chave: 'ter', rotulo: 'Terça' },
  { chave: 'qua', rotulo: 'Quarta' }, { chave: 'qui', rotulo: 'Quinta' }, { chave: 'sex', rotulo: 'Sexta' },
  { chave: 'sab', rotulo: 'Sábado' },
];
const PRIORIDADES: PrioridadeChamado[] = ['urgente', 'alta', 'normal', 'baixa'];

const JANELAS_PADRAO: JanelasDeExpediente = {
  dom: [], seg: [['08:00', '12:00'], ['13:00', '18:00']], ter: [['08:00', '12:00'], ['13:00', '18:00']],
  qua: [['08:00', '12:00'], ['13:00', '18:00']], qui: [['08:00', '12:00'], ['13:00', '18:00']],
  sex: [['08:00', '12:00'], ['13:00', '18:00']], sab: [],
};

type RascunhoCalendario = { id: string | null; nome: string; fuso: string; padrao: boolean; janelas: JanelasDeExpediente };
type RascunhoPolitica = Omit<PoliticaComMetas, 'id'> & { id: string | null };

function rascunhoDeCalendario(c: CalendarioComFeriados): RascunhoCalendario {
  return { id: c.id, nome: c.nome, fuso: c.fuso, padrao: c.padrao, janelas: c.janelas };
}
function rascunhoDePolitica(p: PoliticaComMetas): RascunhoPolitica {
  return { ...p };
}

/** `AAAA-MM-DD` -> `DD/MM/AAAA` por `split`, NUNCA `new Date(iso)` (regra de data só-data). */
function formatarDataOuSo(iso: string): string {
  const [ano, mes, dia] = iso.split('-');
  return `${dia}/${mes}/${ano}`;
}

/** `DD/MM/AAAA HH:MM` no fuso do navegador -- só EXIBE o instante que veio do banco (datetime, não data só-data). */
function formatarInstante(iso: string): string {
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso));
}
