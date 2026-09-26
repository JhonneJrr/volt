import { useState } from 'react';
import { Button, CLASSE_SELECT_VIDRO, GlassCard, Input } from '../../../../components/ui';
import { BarraDeConsumo } from './BarraDeConsumo';
import { useAtualizarContrato, useConfiguracaoDoSuporte, useConsumoDeHoras, useRegistrarAditivo } from '../../../../lib/hooks';
import { formatBRL } from '../../../../lib/format';
import { traduzirErroDeContrato } from '../../../../lib/services/contratos';
import type { Contrato, FiltroDeContrato, PacoteDeHoras } from '../../../../lib/services/contratos';
import type { MeuVinculo } from '../../../../lib/hooks/useMeuVinculo';
import { ROTULO_PERMISSAO, type Permissao } from '../../../../lib/permissoes';
import type { DataISO, UUID } from '../../../../types';
import { estadoDaCargaDeHoras } from './estadoDaCargaDeHoras';

/** "Este vínculo tem o verbo `verbo`?" -- dono, ou o verbo no cargo. Conveniência de EXIBIÇÃO, nunca segurança (molde de `temVerbo`, `FichaDoContrato.tsx`). */
function temVerbo(vinculo: MeuVinculo | null, verbo: Permissao): boolean {
  if (vinculo === null) return false;
  return vinculo.papel === 'dono' || (vinculo.permissoes ?? []).includes(verbo);
}

function hojeIso(): DataISO {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` as DataISO;
}

const numeroOuNulo = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')));

/**
 * Pacote de horas do contrato (§9.4, `8.6`, §4.9 da spec). **Em RASCUNHO** se
 * edita pela linha de colunas (`useAtualizarContrato`, o mesmo `AlteracaoDeContrato`
 * da seção 1 da ficha). **Em VIGOR** só por ADITIVO DE ESCOPO
 * (`useRegistrarAditivo` com `tipo: 'escopo'` + `pacote`) — o texto da tela
 * nunca promete edição direta fora do rascunho, e o período JÁ FECHADO guarda
 * a franquia antiga pela foto do fechamento (`contrato_fechamentos_horas`),
 * que reabrir não reescreve.
 *
 * ── Erro de mutação, PERTO do botão "Salvar pacote" ──────────────────────────
 * Nenhuma das duas mutações tem `onMutate` (mostrar "salvo" e reverter depois
 * de uma recusa por alçada mentiria sobre autorização) — o erro aparece aqui
 * com `traduzirErroDeContrato` e `role="alert"`, reforço do toast.
 */
export function SecaoPacoteDeHoras({
  contrato,
  espacoId,
  situacao,
  vinculo,
}: {
  contrato: Contrato;
  espacoId: UUID | null;
  situacao: FiltroDeContrato;
  vinculo: MeuVinculo | null;
}) {
  const podeGerir = temVerbo(vinculo, 'gerir_contratos');
  const temPacote = contrato.horas_franquia_periodo !== null;
  const consumo = useConsumoDeHoras(temPacote ? contrato.id : null, hojeIso());
  const config = useConfiguracaoDoSuporte(espacoId);
  const atualizar = useAtualizarContrato(espacoId, situacao);
  const aditivo = useRegistrarAditivo(espacoId);
  const [editando, setEditando] = useState(false);
  const [f, setF] = useState({
    politica: contrato.politica_sla_id ?? '',
    franquia: String(contrato.horas_franquia_periodo ?? ''),
    teto: String(contrato.saldo_teto_percentual ?? '0'),
    validade: String(contrato.saldo_validade_periodos ?? ''),
    valor: String(contrato.valor_hora_excedente ?? ''),
    escopo: '',
    vigencia: hojeIso() as string,
  });

  const emRascunho = contrato.status === 'rascunho';
  const emVigor = contrato.status === 'vigente';
  const pacote: PacoteDeHoras = {
    politica_sla_id: f.politica === '' ? null : f.politica,
    horas_franquia_periodo: numeroOuNulo(f.franquia),
    saldo_teto_percentual: numeroOuNulo(f.teto),
    saldo_validade_periodos: numeroOuNulo(f.validade),
    valor_hora_excedente: numeroOuNulo(f.valor),
  };
  // Aditivo de escopo: a descrição do novo escopo é OBRIGATÓRIA (determinação
  // do controlador) -- sem ela o botão fica desabilitado, nunca a RPC recusando.
  const escopoValido = !emVigor || f.escopo.trim() !== '';

  function abrirEdicao() {
    setF({
      politica: contrato.politica_sla_id ?? '',
      franquia: String(contrato.horas_franquia_periodo ?? ''),
      teto: String(contrato.saldo_teto_percentual ?? '0'),
      validade: String(contrato.saldo_validade_periodos ?? ''),
      valor: String(contrato.valor_hora_excedente ?? ''),
      escopo: '',
      vigencia: hojeIso() as string,
    });
    setEditando(true);
  }

  function salvar() {
    if (emRascunho) {
      atualizar.mutate({ id: contrato.id, alteracoes: pacote }, { onSuccess: () => setEditando(false) });
      return;
    }
    aditivo.mutate(
      { contratoId: contrato.id, entrada: { tipo: 'escopo', vigencia: f.vigencia as DataISO, observacao: f.escopo, pacote } },
      { onSuccess: () => setEditando(false) },
    );
  }

  const erroSalvar = emRascunho ? (atualizar.isError ? atualizar.error : null) : aditivo.isError ? aditivo.error : null;
  const salvando = emRascunho ? atualizar.isPending : aditivo.isPending;

  return (
    <GlassCard data-testid="contrato-pacote-horas" padding="none" className="flex flex-col gap-4 border-t border-border-glass p-5 sm:p-6">
      <h3 className="text-base font-semibold text-text-primary">Pacote de horas</h3>

      {!temPacote ? (
        <p className="text-sm text-text-secondary">
          Este contrato não tem pacote de horas — as horas servem só à controladoria.
        </p>
      ) : (
        <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          <dt className="text-text-secondary">Política de SLA</dt>
          <dd className="text-text-primary">{config.data?.politicas.find((p) => p.id === contrato.politica_sla_id)?.nome ?? 'Padrão da empresa'}</dd>
          <dt className="text-text-secondary">Franquia por período (h)</dt>
          <dd className="num font-dado text-text-primary">{contrato.horas_franquia_periodo}</dd>
          <dt className="text-text-secondary">Teto de saldo (%)</dt>
          <dd className="num font-dado text-text-primary">{contrato.saldo_teto_percentual}</dd>
          <dt className="text-text-secondary">Validade do saldo (períodos)</dt>
          <dd className="num font-dado text-text-primary">{contrato.saldo_validade_periodos ?? '—'}</dd>
          <dt className="text-text-secondary">Valor da hora excedente</dt>
          <dd className="num font-dado text-text-primary">{formatBRL(Number(contrato.valor_hora_excedente ?? 0))}</dd>
        </dl>
      )}

      {temPacote
        ? (() => {
            const estado = estadoDaCargaDeHoras(consumo.isLoading, consumo.isError, consumo.data != null);
            if (estado === 'carregando') {
              return (
                <div role="status" aria-live="polite">
                  <span className="sr-only">Carregando o consumo de horas…</span>
                  <div className="h-10 animate-pulse rounded-glass-sm bg-surface-sunken" />
                </div>
              );
            }
            // Achado da rerevisao (onda-de-conserto-do-fecho, A6/A7): `consumo_de_horas`
            // ja estava atras de `ver_suporte` antes desta onda -- `gerir_contratos`
            // sem `ver_suporte` e cargo LEGAL (a coerencia so liga
            // `gerir_contratos => ver_contratos`). Sem este ramo a barra so
            // desaparecia em silencio, sem sinal de que o dado nao pode ser lido.
            if (estado === 'erro') {
              return (
                <p role="alert" className="text-sm text-negative">
                  {`Não consegui carregar o consumo de horas. O cargo precisa da permissão "${ROTULO_PERMISSAO.ver_suporte}" para isso.`}
                </p>
              );
            }
            if (estado === 'dados' && consumo.data) {
              return <BarraDeConsumo consumo={consumo.data} />;
            }
            return null;
          })()
        : null}

      {podeGerir && (emRascunho || emVigor) && !editando ? (
        <Button variant="ghost" onClick={abrirEdicao}>
          {emRascunho ? 'Editar pacote' : 'Alterar pacote por aditivo de escopo'}
        </Button>
      ) : null}

      {editando ? (
        <div className="flex flex-col gap-3 rounded-glass-sm border border-border-glass bg-surface-sunken p-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="pacote-politica-sla" className="text-sm font-medium text-text-secondary">Política de SLA</label>
            <select
              id="pacote-politica-sla"
              className={CLASSE_SELECT_VIDRO}
              value={f.politica}
              onChange={(e) => setF({ ...f, politica: e.target.value })}
            >
              <option value="">Padrão da empresa</option>
              {(config.data?.politicas ?? []).filter((p) => p.ativa).map((p) => (
                <option key={p.id} value={p.id}>{p.nome}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input label="Franquia por período (h)" inputMode="decimal" value={f.franquia} onChange={(e) => setF({ ...f, franquia: e.target.value })} />
            <Input label="Teto de saldo (%)" inputMode="decimal" value={f.teto} onChange={(e) => setF({ ...f, teto: e.target.value })} />
            <Input label="Validade do saldo (períodos)" inputMode="numeric" value={f.validade} onChange={(e) => setF({ ...f, validade: e.target.value })} />
            <Input label="Valor da hora excedente" inputMode="decimal" value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} />
          </div>
          {emVigor ? (
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="pacote-escopo" className="text-sm font-medium text-text-secondary">Descrição do novo escopo</label>
                <textarea
                  id="pacote-escopo"
                  value={f.escopo}
                  rows={2}
                  onChange={(e) => setF({ ...f, escopo: e.target.value })}
                  className="min-h-16 w-full resize-y rounded-control border border-border-glass bg-surface px-4 py-2.5 text-sm text-text-primary backdrop-blur-xl transition-[border-color,box-shadow,background-color] duration-[var(--duration-fast)] ease-glass outline-none placeholder:text-text-muted focus:border-accent focus:bg-surface-strong focus:ring-2 focus:ring-accent/40"
                />
              </div>
              <Input label="Vigência" type="date" value={f.vigencia} onChange={(e) => setF({ ...f, vigencia: e.target.value })} />
            </div>
          ) : null}
          {erroSalvar ? (
            <p role="alert" className="text-sm text-negative">{traduzirErroDeContrato(erroSalvar)}</p>
          ) : null}
          <div className="flex gap-2">
            <Button onClick={salvar} disabled={salvando || !escopoValido}>Salvar pacote</Button>
            <Button variant="ghost" onClick={() => setEditando(false)}>Voltar</Button>
          </div>
        </div>
      ) : null}
    </GlassCard>
  );
}
