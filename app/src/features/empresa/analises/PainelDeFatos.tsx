import { GlassCard, cn } from '../../../components/ui';
import { formatBRL, formatPercent } from '../../../lib/format';
import { classificarOrcamento } from '../../../lib/orcamento';
import { useMeuVinculo } from '../../../lib/hooks';
import { corDoSetor } from '../hierarquia/corDoSetor';
import { EstadoVazioRecorte } from '../components/EstadoVazioRecorte';
import { RotuloDeMicroprocesso } from '../components/RotuloDeMicroprocesso';
import type { FatosDoPeriodo } from './fatosDoPeriodo';

export interface PainelDeFatosProps {
  fatos: FatosDoPeriodo;
}

/**
 * O PAINEL DE FATOS — Fase C, Task 3: os cinco blocos que substituem a
 * segunda `serieMensal` do produto e a conta de orçado × realizado que
 * divergia da aba Orçamento (spec D1.1–D1.4). Componente burro: `fatos` já
 * chega pronto de `montarFatosDoPeriodo` (Task 2) — nenhuma soma acontece
 * aqui, só desenho.
 *
 * Os cinco códigos de microprocesso (spec D1.4 — o defeito era declarar
 * `2.5` sem projetar nada):
 * - `1.5` (veredito do período) — `resultado` + margem + variação.
 * - `2.4` (resultado por setor) — `resultadoPorSetor`.
 * - `2.6` (orçado × realizado por centro) — `agregarOrcadoPorCentro`.
 * - `12.1–12.3` (sinais de caixa) — `agruparPorFaixa`.
 * - `2.5` (memória e projeção) — `serieMensal` + `projecaoFimDoMes`, o único
 *   forecast real do produto (spec D5). Antes a tela declarava `2.5` e não
 *   projetava nada.
 *
 * `erro`/`carregando` são decididos INTEIROS por `AnalisesEmpresaPage` antes
 * de montar este componente — `PainelDeFatos` só existe quando `fatos` já é
 * verdadeiro, nunca com dado fabricado por falha de rede.
 */
export function PainelDeFatos({ fatos: f }: PainelDeFatosProps) {
  const { vinculo } = useMeuVinculo();

  const explicarRecorteSetor = f.porSetor.length === 0 && vinculo !== null && vinculo.escopo !== 'tudo';
  const maiorAbsSaldoSetor = Math.max(1, ...f.porSetor.map((s) => Math.abs(s.saldo)));

  return (
    <div data-testid="analises-painel-fatos" className="flex flex-col gap-4">
      {/* 1.5 — veredito do período: o herói da tela.
          ⚠️ O testid "analises-bloco" fica no wrapper, e "analises-veredito"
          vai DIRETO no `GlassCard` (não num filho): é o `GlassCard` que carrega
          `cartao-terminal`, e o teste de raio (`linguagem-terminal.spec.ts`)
          mede `getComputedStyle` do próprio elemento com o testid — um filho
          sem a classe mediria 0px, mentindo que o cartão não mudou. */}
      <div data-testid="analises-bloco">
        <GlassCard data-testid="analises-veredito" className="cartao-terminal flex flex-col gap-4">
          <RotuloDeMicroprocesso codigo="1.5" texto="veredito do período" />
          <div className="flex flex-col gap-3">
            <div>
              <p className="num font-numero text-[32px] font-bold leading-tight text-text-primary">
                {formatBRL(f.saldo)}
              </p>
              <p className="mt-1 text-sm text-text-secondary">Resultado de {f.rotuloPeriodo}</p>
            </div>
            {/* Achado 2 da revisão final: receita/despesa entram no prompt via
                `numerosVisiveis` -- sem aparecer aqui, a IA podia citar um
                número que ninguém via onde conferir (quebra da garantia D5). */}
            <div className="flex flex-wrap gap-4 text-sm text-text-secondary">
              <span>
                Receita:{' '}
                <b data-testid="analises-veredito-receita" className="num font-semibold text-positive">
                  {formatBRL(f.receita)}
                </b>
              </span>
              <span>
                Despesa:{' '}
                <b data-testid="analises-veredito-despesa" className="num font-semibold text-negative">
                  {formatBRL(f.despesa)}
                </b>
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {f.margem !== null ? (
                <span className="inline-flex items-center rounded-pill bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent-strong">
                  margem {formatPercent(f.margem)}
                </span>
              ) : null}
              {f.variacaoDoSaldo !== null ? (
                <span
                  className={cn(
                    'inline-flex items-center rounded-pill px-2.5 py-1 text-xs font-medium',
                    f.variacaoDoSaldo >= 0 ? 'bg-positive-soft text-positive' : 'bg-negative-soft text-negative',
                  )}
                >
                  {/* Achado 2 da revisão final: `{ sinal: true }` ("+12,3%")
                      divergia da forma que `numerosVisiveis`/`promptDaLeitura`
                      geram ("12,3%", sem sinal) -- strings DIFERENTES para o
                      MESMO número, o que deixava a garantia D5 (todo número do
                      prompt tem que estar visível aqui) sem valer de verdade.
                      A cor do selo (positivo/negativo) já comunica o sentido;
                      o sinal explícito era redundante. */}
                  {formatPercent(f.variacaoDoSaldo)} vs. {f.rotuloAnterior}
                </span>
              ) : null}
            </div>
          </div>
        </GlassCard>
      </div>

      {/* 2.4 — resultado por setor: do que mais pesa para o que mais sustenta. */}
      <GlassCard data-testid="analises-bloco" className="cartao-terminal flex flex-col gap-4">
        <RotuloDeMicroprocesso codigo="2.4" texto="resultado por setor" />
        <div data-testid="analises-por-setor">
          {f.porSetor.length === 0 ? (
            explicarRecorteSetor ? (
              <EstadoVazioRecorte
                setorNome={vinculo!.setorNome}
                mensagem="Nenhuma transação lançada no seu setor neste período."
              />
            ) : (
              <p className="py-4 text-center text-sm text-text-muted">Nenhum resultado por setor neste período.</p>
            )
          ) : (
            <ul className="flex flex-col gap-3">
              {f.porSetor.map((s) => {
                const cor = corDoSetor({ id: s.setorId, cor: null });
                return (
                  <li key={s.setorId ?? 'sem-setor'} className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate text-sm text-text-primary">{s.nome}</span>
                      <span className="num font-dado text-sm font-semibold text-text-primary">
                        {formatBRL(s.saldo)}
                      </span>
                    </div>
                    {/* Achado 2 da revisão final: mesma companhia natural do
                        saldo -- receita/despesa por setor entram no prompt
                        (`numerosVisiveis`) e precisam aparecer aqui também. */}
                    <p className="num font-dado text-[11px] text-text-muted">
                      receita {formatBRL(s.receita)} · despesa {formatBRL(s.despesa)}
                    </p>
                    <div
                      aria-hidden
                      className="h-1.5 overflow-hidden rounded-pill bg-surface-hover"
                    >
                      <div
                        className="h-full rounded-pill"
                        style={{
                          width: `${(Math.abs(s.saldo) / maiorAbsSaldoSetor) * 100}%`,
                          backgroundColor: cor,
                        }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </GlassCard>

      {/* 2.6 — orçado × realizado por centro. Reusa `classificarOrcamento`
          (lib/orcamento.ts) -- nunca reinventa o LIMIAR_QUASE_ORCAMENTO. */}
      <GlassCard data-testid="analises-bloco" className="cartao-terminal flex flex-col gap-4">
        <RotuloDeMicroprocesso codigo="2.6" texto="orçado × realizado por centro" />
        <div data-testid="analises-orcado">
          {f.porCentro.length === 0 ? (
            <p className="py-4 text-center text-sm text-text-muted">Nenhum orçamento definido.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {f.porCentro.map((c) => {
                const classificacao = classificarOrcamento(c.realizado, c.orcado);
                const tom = classificacao.excedeu
                  ? 'bg-negative-soft text-negative'
                  : classificacao.quaseNoLimite
                    ? 'bg-alerta-soft text-alerta'
                    : 'bg-positive-soft text-positive';
                return (
                  <li key={c.setorId ?? 'sem-centro'} className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm text-text-primary">{c.nome}</p>
                      <p className="num font-dado text-xs text-text-secondary">
                        {formatBRL(c.realizado)} de {formatBRL(c.orcado)}
                      </p>
                    </div>
                    {c.pctUsado !== null ? (
                      <span className={cn('inline-flex items-center rounded-pill px-2.5 py-1 text-xs font-medium', tom)}>
                        {formatPercent(c.pctUsado)}
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </GlassCard>

      {/* 12.1–12.3 — sinais de caixa: aging + a receber/a pagar. */}
      <GlassCard data-testid="analises-bloco" className="cartao-terminal flex flex-col gap-4">
        <RotuloDeMicroprocesso codigo="12.1–12.3" texto="sinais de caixa" />
        <div data-testid="analises-caixa" className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-4">
            <span className="text-sm text-text-secondary">
              A receber: <b className="num font-semibold text-positive">{formatBRL(f.aReceber)}</b>
            </span>
            <span className="text-sm text-text-secondary">
              A pagar: <b className="num font-semibold text-negative">{formatBRL(f.aPagar)}</b>
            </span>
          </div>
          {f.faixas.length === 0 ? (
            <p className="py-2 text-center text-sm text-text-muted">Nenhuma pendência no período.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {f.faixas.map((x) => (
                <li key={x.rotulo} className="flex items-center justify-between gap-2 text-sm">
                  <span className="text-text-secondary">{x.rotulo}</span>
                  <span className="num font-dado text-text-primary">
                    {formatBRL(x.total)} · {x.quantidade} título{x.quantidade === 1 ? '' : 's'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </GlassCard>

      {/* 2.5 — memória e projeção: os seis pontos de `serieMensal` +
          `projecaoFimDoMes`, o único forecast real do produto (spec D5). */}
      <GlassCard data-testid="analises-bloco" className="cartao-terminal flex flex-col gap-4">
        <RotuloDeMicroprocesso codigo="2.5" texto="memória e projeção" />
        <div data-testid="analises-memoria" className="flex flex-col gap-4">
          <ul className="grid grid-cols-3 gap-3 sm:grid-cols-6">
            {f.memoria.map((m, i) => (
              <li
                key={i}
                data-testid="analises-memoria-ponto"
                className="flex min-w-0 flex-col items-center gap-1 text-center"
              >
                {/* `w-full`: o `items-center` do `<li>` deixava o span com
                    largura de conteúdo, e o `truncate` nunca disparava -- um
                    valor largo vazava por cima dos meses vizinhos (auditoria
                    visual de 01/09). Esticado ao `<li>`, ele corta com
                    reticências e o `title` guarda o valor inteiro. */}
                <span
                  title={formatBRL(m.resultado)}
                  className="num w-full truncate text-center font-dado text-xs font-semibold text-text-primary"
                >
                  {formatBRL(m.resultado)}
                </span>
                <span className="font-dado text-[10px] uppercase tracking-wide text-text-muted">{m.rotulo}</span>
              </li>
            ))}
          </ul>
          <p className="border-t border-border-glass pt-3 text-sm text-text-secondary">
            Projeção de fim do mês:{' '}
            <b className="num font-semibold text-text-primary">{formatBRL(f.saldoProjetado)}</b>
          </p>
        </div>
      </GlassCard>
    </div>
  );
}
