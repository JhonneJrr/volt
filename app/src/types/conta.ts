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
  /**
   * Ciclo do cartão (0068, bloco 7): dia do mês em que a fatura FECHA e em que
   * VENCE, teto 28. Nulo em conta que não é cartão e em cartão sem ciclo
   * configurado. OPCIONAL no tipo de propósito: `AddContaDialog` é
   * compartilhado com o app Pessoal e não manda estes campos — a coluna nasce
   * nulável e o `select('*')` a traz; o insert do Pessoal segue igual.
   */
  dia_fechamento?: number | null;
  dia_vencimento?: number | null;
};

export type NovaConta = CriacaoEspaco<Conta>;
export type AtualizarConta = AtualizacaoEspaco<Conta>;

/**
 * Campos que o formulário "Nova conta" / "Editar conta" (`AddContaDialog`)
 * fornece. Mora em `types/` (não em `features/ajustes/`, de onde foi movido
 * na Task 9) porque `AddContaDialog` é consumido tanto pelo Pessoal
 * (`AjustesPage`, via `useAjustesData`) quanto pela Empresa (`ContasPage`) —
 * nenhuma das duas telas deve importar de dentro da feature da outra.
 */
export type ContaInput = {
  nome: string;
  tipo: TipoConta;
  instituicao: string | null;
  saldo_inicial: number;
  icone: string;
  cor: string;
  incluir_no_saldo_geral: boolean;
};
