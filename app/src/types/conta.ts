import type { AtualizacaoEspaco, CriacaoEspaco, RegistroEspaco } from './common';

/** Tipo de conta financeira que compõe a Carteira. */
export type TipoConta = 'carteira' | 'banco' | 'cartao';

export type Conta = RegistroEspaco & {
  nome: string;
  tipo: TipoConta;
  /** Nome livre da instituição (ex.: "Nubank", "Caixa"). Opcional. */
  instituicao: string | null;
  /** Cor de identificação (hex), usada por design-system/dataviz. */
  cor: string | null;
  /** Nome/chave do ícone, usado por design-system. */
  icone: string | null;
  /** Saldo com que a conta entrou no app; o saldo atual é derivado das transações. */
  saldo_inicial: number;
  /** Se falso, a conta é ignorada no saldo geral da Carteira (ex.: cartão de crédito). */
  incluir_no_saldo_geral: boolean;
  /** Contas arquivadas somem das listas padrão mas preservam o histórico. */
  arquivada: boolean;
};

export type NovaConta = CriacaoEspaco<Conta>;
export type AtualizarConta = AtualizacaoEspaco<Conta>;
