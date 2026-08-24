import { useMemo } from 'react';
import { Badge, Button, GlassCard, Icone, cn } from '../../../components/ui';
import { agruparPorDia } from '../../gastos/components/ListaGastos';
import { formatBRL, formatDiaMes } from '../../../lib/format';
import { useCategorias, useTransacoes } from '../../../lib/hooks';
import type { FiltroTransacoes } from '../../../lib/services';
import type { Categoria, OrigemTransacao, Transacao } from '../../../types';

const ORIGEM_LABEL: Record<Exclude<OrigemTransacao, 'manual'>, string> = {
  notificacao: 'Automático',
  boleto: 'Boleto',
  banco: 'Banco',
};

export interface AcaoDeLinha {
  rotulo: string;
  aoClicar: (t: Transacao) => void;
}

export interface ListaDeLancamentosProps {
  filtro: FiltroTransacoes;
  /** Frase mostrada quando não há nada — específica da tela, nunca genérica. */
  vazio: string;
  /** `data-testid` do total, para o teste ancorar sem depender de texto solto. */
  idDoTotal: string;
  acao?: AcaoDeLinha;
  /**
   * Task 2 (Volt Empresa, ruling do controlador): quando presente, a lista
   * renderiza ESTES itens em vez de buscar sozinha via `useTransacoes(filtro)`
   * — `filtro` continua obrigatório (mantém a assinatura estável) mas é
   * ignorado nesse modo, e a busca própria fica DESLIGADA (`useTransacoes`
   * recebe `enabled: false`, não some — regra dos Hooks). Existe porque
   * `LancamentosPage` já tem os itens do MÊS/quinzena/categoria filtrados
   * via `useGastosData` + filtragem local (a quinzena não é expressável em
   * `FiltroTransacoes`) — pedir de novo aqui duplicaria a busca e destoaria
   * do que a página já decidiu mostrar. Opt-in: `PendenciasPage` não passa
   * isto, então continua buscando por conta própria, ZERO mudança de
   * comportamento para ela.
   */
  itensPreCarregados?: Transacao[];
}

/**
 * A lista que serve Lançamentos, A pagar, A receber, Conferência e (Task 3)
 * Pendências — cada uma só muda o `filtro` (via `FiltroTransacoes` da
 * Task 1), a frase de vazio e a `acao` por linha. A API de props não mudou
 * na Task 3: as 4 telas de sempre continuam passando exatamente o mesmo.
 *
 * Enriquecimento da Task 3 (achado: esta era a lista mais "crua" do produto,
 * comparada a `ListaGastos.tsx`) — mesma gramática visual dela agora:
 * sinal+cor por tipo, ícone+cor da categoria (mesmo lookup, copiado dali),
 * agrupamento por dia via `agruparPorDia` (exportada de lá para não
 * duplicar), `GlassCard` como superfície, `.num font-dado` para dinheiro.
 */
export function ListaDeLancamentos({
  filtro,
  vazio,
  idDoTotal,
  acao,
  itensPreCarregados,
}: ListaDeLancamentosProps) {
  const buscaPropriaHabilitada = itensPreCarregados === undefined;
  const {
    data: itensDaBusca,
    isPending,
    isError,
  } = useTransacoes(filtro, { enabled: buscaPropriaHabilitada });
  const itens = itensPreCarregados ?? itensDaBusca;
  const { data: categorias } = useCategorias();

  const categoriaPorId = useMemo(
    () => new Map<string, Categoria>((categorias ?? []).map((c) => [c.id, c])),
    [categorias],
  );

  // Centavos inteiros: soma em float diverge do numeric exato do Postgres.
  const total = useMemo(
    () => (itens ?? []).reduce((s, t) => s + Math.round(t.valor * 100), 0) / 100,
    [itens],
  );

  const grupos = useMemo(() => agruparPorDia(itens ?? []), [itens]);

  if (buscaPropriaHabilitada && isPending) {
    return (
      <GlassCard padding="none">
        <p className="p-4 text-sm text-text-muted">Carregando lançamentos…</p>
      </GlassCard>
    );
  }

  if (buscaPropriaHabilitada && isError) {
    return (
      <GlassCard padding="none">
        <p className="p-4 text-sm text-text-muted">Não consegui carregar agora. Recarregue a página.</p>
      </GlassCard>
    );
  }

  if (!itens || itens.length === 0) {
    return (
      <GlassCard padding="none">
        <p className="p-4 text-sm text-text-muted">{vazio}</p>
      </GlassCard>
    );
  }

  return (
    <GlassCard padding="none">
      <div className="flex flex-col divide-y divide-border-glass">
        {grupos.map((grupo) => (
          <section key={grupo.data} aria-label={`Lançamentos de ${formatDiaMes(grupo.data)}`} className="p-4">
            <div className="mb-2 flex items-center gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-text-secondary">
                {formatDiaMes(grupo.data)}
              </h3>
              <span className="num font-dado ml-auto text-xs font-semibold text-text-muted">
                {formatBRL(grupo.total)}
              </span>
            </div>
            <ul className="flex flex-col divide-y divide-border-glass">
              {grupo.itens.map((t) => {
                const categoria = t.categoria_id ? categoriaPorId.get(t.categoria_id) : undefined;
                const cor = categoria?.cor ?? '#8A90A6';
                const ehEntrada = t.tipo === 'entrada';
                return (
                  <li key={t.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                    <span
                      aria-hidden
                      className="flex size-10 shrink-0 items-center justify-center rounded-glass-sm"
                      style={{ backgroundColor: `${cor}24`, boxShadow: `inset 0 0 0 1px ${cor}40` }}
                    >
                      <Icone nome={categoria?.icone ?? 'tag'} size={18} style={{ color: cor }} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-text-primary">
                        {t.descricao || 'Sem descrição'}
                      </p>
                      <p className="truncate text-xs text-text-muted">{categoria?.nome ?? 'Sem categoria'}</p>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <span
                        className={cn('num font-dado text-sm font-semibold', ehEntrada ? 'text-positive' : 'text-negative')}
                      >
                        {ehEntrada ? '+' : '−'} {formatBRL(t.valor)}
                      </span>
                      {t.origem !== 'manual' ? (
                        <Badge variant="neutral" className="py-0.5">
                          {ORIGEM_LABEL[t.origem]}
                        </Badge>
                      ) : null}
                    </div>
                    {acao ? (
                      <Button type="button" variant="secondary" size="md" onClick={() => acao.aoClicar(t)}>
                        {acao.rotulo}
                      </Button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
      <div className="flex justify-between border-t border-border-glass p-4 text-sm font-semibold text-text-primary">
        <span>Total</span>
        <span data-testid={idDoTotal} className="num font-dado">
          {formatBRL(total)}
        </span>
      </div>
    </GlassCard>
  );
}
