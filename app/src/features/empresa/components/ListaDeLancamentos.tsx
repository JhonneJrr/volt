import { useMemo } from 'react';
import { GlassCard, Button } from '../../../components/ui';
import { formatBRL, formatDiaMes } from '../../../lib/format';
import { useTransacoes } from '../../../lib/hooks';
import type { FiltroTransacoes } from '../../../lib/services';
import type { Transacao } from '../../../types';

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
}

/**
 * A lista que serve Lançamentos, A pagar, A receber e Conferência — cada uma
 * só muda o `filtro` (via `FiltroTransacoes` da Task 1), a frase de vazio e,
 * na Conferência, a `acao` por linha. Mesma gramática visual de
 * `ListaGastos.tsx`: `GlassCard` como superfície, tokens semânticos de
 * `index.css` (nunca cor crua), `.num` para valores em dinheiro.
 */
export function ListaDeLancamentos({ filtro, vazio, idDoTotal, acao }: ListaDeLancamentosProps) {
  const { data: itens, isPending, isError } = useTransacoes(filtro);

  // Centavos inteiros: soma em float diverge do numeric exato do Postgres.
  const total = useMemo(
    () => (itens ?? []).reduce((s, t) => s + Math.round(t.valor * 100), 0) / 100,
    [itens],
  );

  if (isPending) {
    return (
      <GlassCard padding="none">
        <p className="p-4 text-sm text-text-muted">Carregando lançamentos…</p>
      </GlassCard>
    );
  }

  if (isError) {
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
      <ul className="divide-y divide-border-glass">
        {itens.map((t) => (
          <li key={t.id} className="flex items-center gap-3 p-4">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-text-primary">{t.descricao || 'Sem descrição'}</p>
              <p className="text-xs text-text-muted">{formatDiaMes(t.data)}</p>
            </div>
            <span className="num text-sm">{formatBRL(t.valor)}</span>
            {acao ? (
              <Button type="button" variant="secondary" size="md" onClick={() => acao.aoClicar(t)}>
                {acao.rotulo}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      <div className="flex justify-between border-t border-border-glass p-4 text-sm font-semibold text-text-primary">
        <span>Total</span>
        <span data-testid={idDoTotal} className="num">
          {formatBRL(total)}
        </span>
      </div>
    </GlassCard>
  );
}
