import { GlassCard, cn } from '../../../components/ui';
import { RotuloDeMicroprocesso } from './RotuloDeMicroprocesso';
import { useComissoes, useMembros } from '../../../lib/hooks';
import { ehTabelaAusente } from '../../../lib/services/comissoes';
import { rotuloDoBeneficiario, somarComissoes, type LinhaDeComissao } from '../../../lib/vendas';
import { formatBRL } from '../../../lib/format';
import type { UUID } from '../../../types';

/**
 * A aba Comissões -- `5.6` apuração de comissão (fase 2 de Vendas, 04/09/2026).
 * Casco reusado de `PedidosDoEspaco.tsx`.
 *
 * ── O elemento memorável da fase mora aqui, e só aqui ────────────────────────
 * Os dois totais do topo (devido × já liberado) são a única ousadia desta
 * fase inteira -- o resto (tabela, selo, canceladas) é quieto de propósito
 * (spec §9.2, "Direção de design" do plano).
 *
 * ── `liberado` NUNCA é recalculado aqui (§6.6) ───────────────────────────────
 * A regra do rateio da comissão pelas parcelas existe UMA ÚNICA vez, dentro
 * da RPC `comissoes_do_espaco`. Esta tela mostra `liberado` exatamente como o
 * servidor mandou -- inclusive nos dois totais, que só somam (`somarComissoes`,
 * T3), nunca ratear.
 *
 * ── O selo de política lê, nunca recalcula ───────────────────────────────────
 * `acima_da_politica` vem gravado na linha, um snapshot do teto vigente na
 * hora da aprovação (§4.6). Comparar desconto com o teto ATUAL aqui reescreveria
 * o passado -- o teto pode ter mudado depois.
 *
 * ── Canceladas não somem, ficam riscadas ─────────────────────────────────────
 * `cancelar_pedido` marca `cancelada_em`, não apaga a linha (§6.7). Elas saem
 * dos dois totais e da tabela principal, mas vivem numa seção própria -- senão
 * "por que caiu R$ 3.000 da minha comissão?" não tem resposta.
 *
 * ── A tela não decide quem vê o quê ──────────────────────────────────────────
 * `comissoes_do_espaco` já recorta por vínculo (§6.5): um vendedor comum só
 * recebe as apurações dele. Esta tela mostra o que voltou, sem filtro extra.
 */
export function ComissoesDoEspaco({ espacoId }: { espacoId: UUID | null }) {
  const comissoes = useComissoes(espacoId);
  const membros = useMembros(espacoId);

  const lista = comissoes.data ?? [];
  const tabelaAusente = comissoes.isError && ehTabelaAusente(comissoes.error);
  const ativas = lista.filter((linha) => linha.cancelada_em === null);
  const canceladas = lista.filter((linha) => linha.cancelada_em !== null);
  const totais = somarComissoes(lista);

  function nomeDoBeneficiario(id: string | null): string {
    const lista = (membros.data ?? []).map((m) => ({
      usuario_id: m.usuario_id,
      nome: m.nome !== null && m.nome.trim() !== '' ? m.nome : 'Sem nome ainda',
    }));
    return rotuloDoBeneficiario(id, lista);
  }

  return (
    <GlassCard padding="none" data-testid="comissoes" className="overflow-x-auto">
      <div className="flex flex-col gap-1 px-5 pt-5 sm:px-6 sm:pt-6">
        <RotuloDeMicroprocesso codigo="5.6" texto="apuração de comissão" />
        <h2 className="text-lg font-semibold text-text-primary">Comissões</h2>
      </div>

      {espacoId === null || comissoes.isLoading ? (
        <div className="p-5 sm:p-6" role="status" aria-live="polite">
          <span className="sr-only">Carregando as comissões…</span>
          <div className="h-24 animate-pulse rounded-glass-sm bg-surface-sunken" />
        </div>
      ) : comissoes.isError && lista.length === 0 ? (
        <p role="alert" className="p-5 text-sm text-negative sm:p-6">
          {tabelaAusente
            ? 'Esta área ainda não foi publicada nesta empresa. Fale com quem cuida do sistema.'
            : 'Não consegui carregar as comissões agora.'}
        </p>
      ) : (
        <div className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 motion-reduce:transition-none">
          {/* Os dois números -- devido × já liberado, lado a lado. */}
          <div className="flex flex-col gap-4 border-b border-border-glass px-5 py-6 sm:flex-row sm:items-stretch sm:gap-0 sm:px-6">
            <div className="flex-1 sm:pr-6">
              <span className="text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase">Devido</span>
              <p
                data-testid="comissoes-devido"
                className="num font-dado pt-1 text-3xl font-semibold text-text-primary tabular-nums"
              >
                {formatBRL(totais.devidoCent / 100)}
              </p>
            </div>
            <div aria-hidden className="hidden w-px bg-border-glass sm:block" />
            <div className="flex-1 sm:pl-6">
              <span className="text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase">Já liberado</span>
              <p
                data-testid="comissoes-liberado"
                className="num font-dado pt-1 text-3xl font-semibold text-positive tabular-nums"
              >
                {formatBRL(totais.liberadoCent / 100)}
              </p>
            </div>
          </div>
          <p className="px-5 pt-3 pb-1 text-sm text-text-muted sm:px-6">
            o que a empresa deve por vendas aprovadas · liberado acompanha o que o cliente já pagou
          </p>

          {lista.length === 0 ? (
            <div className="p-5 sm:p-6">
              <p className="text-sm text-text-secondary">Nenhuma apuração de comissão ainda.</p>
              <p className="pt-1 text-sm text-text-muted">
                A comissão nasce quando um pedido é aprovado, na sub-aba Pedidos.
              </p>
            </div>
          ) : (
            <>
              <table className="w-full min-w-[720px] border-collapse text-sm">
                <caption className="sr-only">
                  Apurações de comissão por pedido aprovado, com quem recebe, a base, o percentual,
                  o devido, o liberado e se ficou acima da política de desconto.
                </caption>
                <thead>
                  <tr className="num border-b border-border-glass text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase">
                    <th scope="col" className="px-5 py-3 text-left sm:px-6">Pessoa</th>
                    <th scope="col" className="px-3 py-3 text-left">Pedido</th>
                    <th scope="col" className="px-3 py-3 text-right">Base</th>
                    <th scope="col" className="px-3 py-3 text-right">%</th>
                    <th scope="col" className="px-3 py-3 text-right">Devido</th>
                    <th scope="col" className="px-3 py-3 text-right">Liberado</th>
                    <th scope="col" className="px-5 py-3 text-left sm:px-6">Política</th>
                  </tr>
                </thead>
                <tbody>
                  {ativas.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-5 py-3 text-sm text-text-muted sm:px-6">
                        Nenhuma apuração ativa -- veja as canceladas abaixo.
                      </td>
                    </tr>
                  ) : (
                    ativas.map((linha) => <LinhaApurada key={linha.pedido_id} linha={linha} nome={nomeDoBeneficiario(linha.beneficiario_id)} />)
                  )}
                </tbody>
                <tfoot>
                  <tr data-testid="comissoes-total" className="border-t border-border-glass bg-surface-sunken/40">
                    <th scope="row" colSpan={7} className="num font-dado px-5 py-3 text-left text-text-secondary sm:px-6">
                      {ativas.length === 1 ? '1 apuração' : `${ativas.length} apurações`} · devido{' '}
                      {formatBRL(totais.devidoCent / 100)} · liberado {formatBRL(totais.liberadoCent / 100)}
                    </th>
                  </tr>
                </tfoot>
              </table>

              {canceladas.length > 0 ? (
                <div className="border-t border-border-glass p-5 sm:p-6">
                  <span className="text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase">
                    Canceladas
                  </span>
                  <table className="mt-2 w-full min-w-[720px] border-collapse text-sm">
                    <caption className="sr-only">Apurações de comissão de pedidos cancelados.</caption>
                    <tbody>
                      {canceladas.map((linha) => (
                        <tr
                          key={linha.pedido_id}
                          data-testid="comissao-cancelada"
                          className="border-b border-border-glass/60 text-text-muted line-through last:border-0"
                        >
                          <td className="px-0 py-2 text-left">{nomeDoBeneficiario(linha.beneficiario_id)}</td>
                          <td className="px-3 py-2 text-left">
                            #{linha.numero} <span>· {linha.cliente}</span>
                          </td>
                          <td className="num font-dado px-3 py-2 text-right">{formatBRL(linha.base)}</td>
                          <td className="num px-3 py-2 text-right">{linha.percentual}%</td>
                          <td className="num font-dado px-3 py-2 text-right">{formatBRL(linha.valor)}</td>
                          <td className="num font-dado px-3 py-2 text-right">—</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </>
          )}
        </div>
      )}
    </GlassCard>
  );
}

/** Uma linha de apuração ATIVA (não cancelada) -- Política ganha selo discreto só quando `acima_da_politica`. */
function LinhaApurada({ linha, nome }: { linha: LinhaDeComissao; nome: string }) {
  return (
    <tr className="border-b border-border-glass/60 last:border-0">
      <th scope="row" className="px-5 py-3 text-left font-medium text-text-primary sm:px-6">{nome}</th>
      <td className="px-3 py-3 text-left text-text-secondary">
        #{linha.numero} <span className="text-text-muted">· {linha.cliente}</span>
      </td>
      <td className="num font-dado px-3 py-3 text-right text-text-secondary">{formatBRL(linha.base)}</td>
      <td className="num px-3 py-3 text-right text-text-secondary">{linha.percentual}%</td>
      <td className="num font-dado px-3 py-3 text-right font-semibold text-text-primary">{formatBRL(linha.valor)}</td>
      <td className="num font-dado px-3 py-3 text-right text-positive">{formatBRL(linha.liberado)}</td>
      <td className="px-5 py-3 text-left sm:px-6">
        {linha.acima_da_politica ? (
          <span
            data-testid="comissao-acima-da-politica"
            className={cn(
              'num rounded-control border border-border-glass px-2 py-0.5 text-[10px] font-semibold tracking-wide text-text-muted uppercase',
            )}
          >
            acima da política
          </span>
        ) : (
          <span className="text-text-muted">—</span>
        )}
      </td>
    </tr>
  );
}
