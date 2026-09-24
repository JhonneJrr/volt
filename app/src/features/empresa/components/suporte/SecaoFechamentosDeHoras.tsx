import { useState } from 'react';
import { Button, GlassCard, Input } from '../../../../components/ui';
import { useEventosDoFechamento, useFecharPeriodo, useFechamentos, usePeriodosAFechar, useReabrirFechamento } from '../../../../lib/hooks';
import { formatBRL } from '../../../../lib/format';
import { traduzirErroDeSuporte } from '../../../../lib/services/suporte';
import type { Contrato } from '../../../../lib/services/contratos';
import type { MeuVinculo } from '../../../../lib/hooks/useMeuVinculo';
import { ROTULO_PERMISSAO, type Permissao } from '../../../../lib/permissoes';
import type { UUID } from '../../../../types';
import { estadoDaCargaDeHoras } from './estadoDaCargaDeHoras';

/** "Este vínculo tem o verbo `verbo`?" -- dono, ou o verbo no cargo. Conveniência de EXIBIÇÃO, nunca segurança (molde de `temVerbo`, `FichaDoContrato.tsx`). */
function temVerbo(vinculo: MeuVinculo | null, verbo: Permissao): boolean {
  if (vinculo === null) return false;
  return vinculo.papel === 'dono' || (vinculo.permissoes ?? []).includes(verbo);
}

const dataBr = (iso: string) => iso.split('-').reverse().join('/');
const horas = (v: string | number) => String(v).replace('.', ',');

function TrilhaDoFechamento({ fechamentoId }: { fechamentoId: UUID }) {
  const eventos = useEventosDoFechamento(fechamentoId);
  if ((eventos.data ?? []).length === 0) return null;
  return (
    <details className="motion-reduce:transition-none">
      <summary className="cursor-pointer text-xs font-medium text-text-muted hover:text-text-secondary">Trilha</summary>
      <ol className="mt-1.5 flex flex-col gap-1 text-xs text-text-secondary">
        {(eventos.data ?? []).map((e) => (
          <li key={e.id}>
            {e.evento === 'fechado' ? 'Fechado' : 'Reaberto'} ·{' '}
            {new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(e.criado_em))}
            {e.motivo ? ` · ${e.motivo}` : ''}
          </li>
        ))}
      </ol>
    </details>
  );
}

/**
 * Fechamentos de horas (§7.4, §7.5, §9.4). **Fechar** exige `gerir_contratos`
 * (no setor do contrato, guarda do banco); **reabrir** exige `gerir_contratos`
 * **E** `gerir_suporte` e é recusado com fatura ou período posterior fechado
 * (§7.5) — a UI não oferece o que a RPC recusaria, ela só não simula a defesa.
 *
 * ── Erro de mutação PERTO do botão, `role="alert"` ───────────────────────────
 * `useFecharPeriodo`/`useReabrirFechamento` (`useSuporte.ts`) não têm
 * `onMutate` -- o erro aparece aqui via `traduzirErroDeSuporte`, reforço do
 * toast (`avisar.erro`, dentro do hook).
 */
export function SecaoFechamentosDeHoras({ contrato, vinculo }: { contrato: Contrato; vinculo: MeuVinculo | null }) {
  const temPacote = contrato.horas_franquia_periodo !== null;
  const periodos = usePeriodosAFechar(temPacote ? contrato.id : null);
  const fechamentos = useFechamentos(temPacote ? contrato.id : null);
  const fechar = useFecharPeriodo();
  const reabrir = useReabrirFechamento();
  const [reabrindo, setReabrindo] = useState<UUID | null>(null);
  const [motivo, setMotivo] = useState('');

  if (!temPacote) return null;

  const podeFechar = temVerbo(vinculo, 'gerir_contratos');
  const podeReabrir = podeFechar && temVerbo(vinculo, 'gerir_suporte');

  return (
    <GlassCard padding="none" className="flex flex-col gap-4 border-t border-border-glass p-5 sm:p-6">
      <h3 className="text-base font-semibold text-text-primary">Fechamentos</h3>

      <div className="flex flex-col gap-2">
        <span className="text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase">Períodos a fechar</span>
        {(() => {
          const estado = estadoDaCargaDeHoras(periodos.isLoading, periodos.isError, (periodos.data ?? []).length > 0);
          if (estado === 'carregando') {
            return (
              <div role="status" aria-live="polite">
                <span className="sr-only">Carregando os períodos a fechar…</span>
                <div className="h-10 animate-pulse rounded-glass-sm bg-surface-sunken" />
              </div>
            );
          }
          // Achado da rerevisao (onda-de-conserto-do-fecho, A7): `periodos_a_fechar`
          // ficou atras de `ver_suporte`, e `gerir_contratos` sem `ver_suporte` e
          // cargo LEGAL (a coerencia so liga `gerir_contratos => ver_contratos`).
          // Sem este ramo, o 42501 caia no "Nenhum periodo pendente" -- o periodo
          // nunca fechava e a hora excedente nunca era faturada, sem sinal na tela.
          if (estado === 'erro') {
            return (
              <p role="alert" className="text-sm text-negative">
                {`Não consegui carregar os períodos a fechar. O cargo precisa da permissão "${ROTULO_PERMISSAO.ver_suporte}" para isso.`}
              </p>
            );
          }
          if (estado === 'vazio') {
            return <p className="text-sm text-text-secondary">Nenhum período pendente de fechamento.</p>;
          }
          return (
            <ul data-testid="contrato-periodo-a-fechar" className="flex flex-col gap-1.5">
              {(periodos.data ?? []).map((p) => (
                <li key={p.periodo_inicio} className="flex flex-wrap items-center gap-3 rounded-glass-sm border border-border-glass bg-surface-sunken px-3.5 py-2.5 text-sm">
                  <span className="num font-dado text-text-primary">{dataBr(p.periodo_inicio)} a {dataBr(p.periodo_fim)}</span>
                  {p.situacao === 'reaberto' ? <span className="text-xs font-semibold text-text-muted">Reaberto</span> : null}
                  {podeFechar ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      className="ml-auto"
                      onClick={() => fechar.mutate({ contratoId: contrato.id, periodoInicio: p.periodo_inicio })}
                      disabled={fechar.isPending}
                    >
                      Fechar período
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          );
        })()}
        {fechar.isError ? (
          <p role="alert" className="text-sm text-negative">{traduzirErroDeSuporte(fechar.error)}</p>
        ) : null}
      </div>

      <div className="flex flex-col gap-2">
        {(fechamentos.data ?? []).length === 0 ? (
          <p className="text-sm text-text-secondary">Nenhum período fechado ainda.</p>
        ) : (
          <ul data-testid="contrato-fechamentos" className="flex flex-col gap-2">
            {(fechamentos.data ?? []).map((f) => (
              <li key={f.id} className="flex flex-col gap-1.5 rounded-glass-sm border border-border-glass bg-surface-sunken p-3.5 text-sm">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="num font-dado text-text-primary">{dataBr(f.periodo_inicio)} a {dataBr(f.periodo_fim)}</span>
                  <span className="text-xs font-semibold text-text-muted">{f.situacao === 'fechado' ? 'Fechado' : 'Reaberto'}</span>
                  {f.fatura_item_id !== null ? <span className="text-xs font-semibold text-accent-strong">Faturado</span> : null}
                </div>
                <p className="num font-dado text-text-secondary">
                  Consumido {horas(f.consumido_horas)} h · Saldo usado {horas(f.saldo_anterior_usado_horas)} h · Saldo gerado{' '}
                  {horas(f.saldo_gerado_horas)} h{f.saldo_expira_apos ? ` (vence em ${dataBr(f.saldo_expira_apos)})` : ''} · Excedente{' '}
                  {horas(f.excedente_horas)} h · {formatBRL(Number(f.valor_excedente))}
                </p>

                {podeReabrir && f.situacao === 'fechado' && f.fatura_item_id === null && reabrindo !== f.id ? (
                  <Button variant="ghost" size="sm" className="self-start" onClick={() => setReabrindo(f.id)}>Reabrir</Button>
                ) : null}

                {reabrindo === f.id ? (
                  <div className="flex flex-col gap-2 pt-1">
                    <Input label="Motivo da reabertura" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
                    {reabrir.isError ? (
                      <p role="alert" className="text-sm text-negative">{traduzirErroDeSuporte(reabrir.error)}</p>
                    ) : null}
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        disabled={reabrir.isPending || motivo.trim() === ''}
                        onClick={() =>
                          reabrir.mutate(
                            { fechamentoId: f.id, motivo: motivo.trim() },
                            { onSuccess: () => { setReabrindo(null); setMotivo(''); } },
                          )
                        }
                      >
                        Confirmar reabertura
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => setReabrindo(null)}>Voltar</Button>
                    </div>
                  </div>
                ) : null}

                <TrilhaDoFechamento fechamentoId={f.id} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </GlassCard>
  );
}
