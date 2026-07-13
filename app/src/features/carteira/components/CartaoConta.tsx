import { GlassCard, Icone } from '../../../components/ui';
import { formatBRL } from '../../../lib/format';
import type { Conta } from '../../../types';

const ICONE_PADRAO: Record<Conta['tipo'], string> = {
  carteira: 'wallet',
  banco: 'landmark',
  cartao: 'credit-card',
};

const ROTULO_TIPO: Record<Conta['tipo'], string> = {
  carteira: 'Dinheiro',
  banco: 'Conta',
  cartao: 'Cartão de crédito',
};

export type SaldoConta = {
  conta: Conta;
  /** Saldo derivado: saldo_inicial + entradas − saídas (todas as datas). */
  saldo: number;
};

/**
 * Cartão de uma conta da Carteira. Contas comuns mostram o saldo atual
 * (verde se positivo, vermelho se negativo). Cartão de crédito tem tratamento
 * distinto: exibe a FATURA (o quanto está devendo) em vermelho suave.
 */
export function CartaoConta({ conta, saldo }: SaldoConta) {
  const cor = conta.cor ?? '#8A90A6';
  const icone = conta.icone ?? ICONE_PADRAO[conta.tipo];
  const ehCartao = conta.tipo === 'cartao';

  // Cartão: saldo negativo = fatura em aberto. Mostra o valor devido positivo.
  const fatura = ehCartao ? Math.max(-saldo, 0) : 0;
  const valorExibido = ehCartao ? fatura : saldo;
  const negativo = valorExibido < 0 || (ehCartao && fatura > 0);

  return (
    <GlassCard
      padding="none"
      className="flex items-center gap-3 p-4"
      aria-label={`${conta.nome}: ${ehCartao ? 'fatura' : 'saldo'} ${formatBRL(valorExibido)}`}
    >
      <span
        aria-hidden
        className="flex size-11 shrink-0 items-center justify-center rounded-glass-sm"
        style={{ backgroundColor: `${cor}24`, boxShadow: `inset 0 0 0 1px ${cor}45` }}
      >
        <Icone nome={icone} size={22} style={{ color: cor }} />
      </span>

      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold text-text-primary">{conta.nome}</p>
        <p className="truncate text-xs text-text-muted">
          {conta.instituicao ?? ROTULO_TIPO[conta.tipo]}
        </p>
      </div>

      <div className="flex flex-col items-end">
        <span
          className={
            'font-semibold tabular-nums ' +
            (negativo ? 'text-negative' : 'text-text-primary')
          }
        >
          {ehCartao && fatura > 0 ? '− ' : ''}
          {formatBRL(valorExibido)}
        </span>
        {ehCartao ? (
          <span className="text-[0.7rem] uppercase tracking-wide text-text-muted">
            {fatura > 0 ? 'Fatura atual' : 'Sem fatura'}
          </span>
        ) : null}
      </div>
    </GlassCard>
  );
}
