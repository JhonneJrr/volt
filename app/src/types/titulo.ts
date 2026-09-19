import type { DataISO, UUID } from './common';
import type { TipoTransacao } from './transacao';

/**
 * O TÍTULO E SUA BAIXA (setor 12: `12.1` contas a receber, `12.3` contas a
 * pagar, `12.4` conciliação bancária) — `titulo_baixas` nasce na migration
 * `0067`; `conciliacoes` e a view `titulos_em_aberto` nascem na `0068`
 * (0067 já estava em produção e migration em produção é imutável).
 *
 * 🔴 `transacoes` continua sendo o TÍTULO; `titulo_baixas` é o livro ao lado.
 * `transacoes.valor` é o **valor de face** e nunca o saldo:
 * `saldo = valor − Σ valor_principal − Σ desconto`. `juros` e `multa` **não**
 * abatem — são receita acessória, e o título de R$ 1.000 pago com R$ 50 de
 * juros continua sendo um título de R$ 1.000.
 *
 * ⚠️ `Baixa` é `snake_case` (é linha de banco, chega assim do PostgREST) e
 * `BaixaInput` é `camelCase` (é argumento de função do app). A divergência é o
 * contrato do plano, não descuido: quem traduz um no outro é
 * `lib/services/titulos.ts`.
 */

/** Como a baixa entrou: à mão, por OFX ou por CSV (governa a coluna `origem`). */
export type OrigemDeBaixa = 'manual' | 'ofx' | 'csv';

/** Uma linha de `public.titulo_baixas` (`0067`, bloco 1) como o PostgREST a devolve. */
export interface Baixa {
  id: string;
  transacao_id: string;
  /** ISO `YYYY-MM-DD` — **o dia em que o dinheiro andou**, não o vencimento. */
  data_baixa: string;
  valor_principal: number;
  /** NÃO abate o saldo. */
  juros: number;
  /** NÃO abate o saldo. */
  multa: number;
  /** ABATE o saldo: desconto concedido é título liquidado, não título em aberto. */
  desconto: number;
  conta_id: string;
  origem: OrigemDeBaixa;
  /** Chave de dedup do extrato. No CSV vem com prefixo `csv:` (garantia mais fraca). */
  fitid: string | null;
}

/** O que o app manda para `baixar_titulo` (`0067`, bloco 3) — os opcionais caem no default da RPC. */
export interface BaixaInput {
  transacaoId: string;
  valor: number;
  /**
   * 🔴 `null` = hoje no fuso do calendário do espaço, resolvido **PELO BANCO**.
   * `hoje_no_espaco` está revogada de `authenticated` (`0064:4912`), então o
   * cliente não tem como calcular isto, e `baixar_titulo` (`0067`, bloco 3)
   * resolve `coalesce(p_data, hoje_no_espaco(v_espaco))` lá dentro.
   *
   * 🔴 **NUNCA mandar `new Date()` aqui.** É o fuso do navegador, e a data da
   * baixa passaria a mentir sobre quando o dinheiro andou — que é a razão nº 1
   * desta fase. O "Conferir" de um clique (spec §6.3) manda `null`, e é para
   * isso que o `| null` existe: sem ele, o `tsc` da T23 quebra e o contorno
   * curto é justamente o `new Date()`.
   */
  data: string | null;
  contaId: string;
  juros?: number;
  multa?: number;
  desconto?: number;
  origem?: OrigemDeBaixa;
  fitid?: string | null;
}

/**
 * O retorno de `baixar_titulo`/`estornar_baixa` (`0067`, bloco 3) já
 * convertido para número.
 *
 * 🔴 **Não traz valor de face, e isso é o contrato.** Quem precisa dos dois
 * números lê `public.titulos_em_aberto` (`0068`, bloco 8C), que devolve
 * `valor` e `saldo` na mesma linha. Sintetizar o face somando a baixa com o
 * saldo restante devolve, num título que já teve baixa parcial antes, um
 * número **menor que o real** — e ele iria para o cache da tela sem erro
 * nenhum.
 */
export interface ResultadoDeBaixa {
  /** Ausente no estorno: só a baixa produz id de baixa. */
  baixa_id?: string;
  saldo_restante: number;
  efetivada: boolean;
}

/** Uma linha de `public.conciliacoes` (`12.4`, migration `0068`, bloco 4). */
export interface Conciliacao {
  id: string;
  conta_id: string;
  data_referencia: string;
  saldo_do_banco: number;
  saldo_do_sistema: number;
  /** `null` enquanto a conciliação está ABERTA — é o que `estornar_baixa` consulta. */
  fechada_em: string | null;
}

/**
 * Uma linha de `public.titulos_em_aberto` (`0068`, bloco 8C) — o título com o
 * saldo ao lado. É o que o Painel, as Análises e os blocos 2 e 3 da tela de
 * Contas consomem no lugar de `Transacao` cru (T16, T21, T23).
 *
 * 🔴 **ESTA INTERFACE É CÓPIA DA VIEW, COLUNA POR COLUNA.** Quem soma é o
 * banco (`public.saldo_do_titulo`), e a view é como esse número chega aqui.
 * Derivar `saldo` no cliente a partir do embed reverso `titulo_baixas(...)`
 * viola a spec §4.2 e cai no teto de 1.000 linhas do PostgREST **em silêncio**
 * — o embed traz cada baixa como uma linha a mais do mesmo orçamento, e
 * `.limit(N)` não vence o `db-max-rows`. **Não existe `saldoDoTitulo` no
 * cliente.**
 *
 * ⚠️ Campo que a view não devolve chega `undefined` na tela **sem erro**: por
 * isso o valor de face é só `valor` (sem prefixo, a coluna se chama assim) e
 * não há `criado_em` (a view não a projeta). `tests/tipos-titulo.spec.ts`
 * compara os dois lados.
 */
export interface TituloEmAberto {
  id: UUID;
  espaco_id: UUID;
  /** Nulo é estado normal: lançamento sem setor. É o que o recorte de alçada lê. */
  setor_id: UUID | null;
  conta_id: UUID;
  tipo: TipoTransacao;
  /** 🔴 É o VENCIMENTO (`transacoes.data`), não a data da baixa. */
  data: DataISO;
  descricao: string;
  /** Valor de FACE (`transacoes.valor`). */
  valor: number;
  /** Face menos principal baixado menos desconto. Vem PRONTO da view. */
  saldo: number;
  efetivada: boolean;
  fornecedor_id: UUID | null;
  /** Preenchido = perna de transferência. A DRE, o fluxo e a apuração recortam. */
  transferencia_id: UUID | null;
}
