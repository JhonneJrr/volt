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
 *
 * 🔴 **CONVENÇÃO NUMERIC (`types/database.ts:793-794`, `:849-853`):** toda
 * coluna `numeric` lida por um `select` direto de tabela OU view chega do
 * PostgREST como STRING (`'123.45'`, nunca `123.45`) — só volta `number` de
 * verdade quando é montada dentro de um `jsonb_build_object` no servidor
 * (`ConsumoDeHorasRetorno`, `:1201-1205`, é o molde dessa exceção).
 * Por isso `titulo_baixas`, `conciliacoes` e a view `titulos_em_aberto` têm
 * DOIS tipos cada: `Linha<Nome>` é a LINHA CRUA, com todo campo `numeric`
 * como `number | string` — é o que o `select` devolve de verdade — e
 * `<Nome>` é o tipo de DOMÍNIO, já convertido para `number`. Quem converte um
 * no outro é o SERVIÇO (`lib/services/titulos.ts`, T15); **a tela nunca lê a
 * linha crua**, só o tipo de domínio. `ResultadoDeBaixa` é a ÚNICA exceção
 * desta fase que fica `number` sem par de linha crua: vem de
 * `jsonb_build_object` montado dentro de `baixar_titulo`/`estornar_baixa`
 * (`0067`, bloco 3), não de um `select` de tabela.
 */

/** Como a baixa entrou: à mão, por OFX ou por CSV (governa a coluna `origem`). */
export type OrigemDeBaixa = 'manual' | 'ofx' | 'csv';

/**
 * Uma linha CRUA de `public.titulo_baixas` (`0067`, bloco 1), exatamente como
 * o `select` do PostgREST devolve — os quatro `numeric` (`valor_principal`,
 * `juros`, `multa`, `desconto`) chegam STRING. `lib/services/titulos.ts`
 * (T15) converte para `Baixa`; a tela nunca lê este tipo.
 */
export interface LinhaBaixa {
  id: string;
  espaco_id: string;
  transacao_id: string;
  /** ISO `YYYY-MM-DD` — **o dia em que o dinheiro andou**, não o vencimento. */
  data_baixa: string;
  valor_principal: number | string;
  /** NÃO abate o saldo. */
  juros: number | string;
  /** NÃO abate o saldo. */
  multa: number | string;
  /** ABATE o saldo: desconto concedido é título liquidado, não título em aberto. */
  desconto: number | string;
  conta_id: string;
  origem: OrigemDeBaixa;
  /** Chave de dedup do extrato. No CSV vem com prefixo `csv:` (garantia mais fraca). */
  fitid: string | null;
  /** Quem lançou a baixa; `null` quando quem lançou apagou a própria conta. */
  criado_por: string | null;
  criado_em: string;
}

/** Uma linha de `public.titulo_baixas` (`0067`, bloco 1) já convertida para número — o tipo de DOMÍNIO que a tela lê. */
export interface Baixa {
  id: string;
  espaco_id: string;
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
  /** Quem lançou a baixa; `null` quando quem lançou apagou a própria conta. */
  criado_por: string | null;
  criado_em: string;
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
 *
 * 🔴 **`number` sem par de linha crua, e é EXCEÇÃO deliberada:** este objeto
 * vem de `jsonb_build_object` montado DENTRO da função, não de um `select`
 * direto de tabela/view — a conversão numeric→string do PostgREST não se
 * aplica a jsonb construído pelo servidor (mesma exceção de
 * `ConsumoDeHorasRetorno`, `types/database.ts:1201-1205`).
 */
export interface ResultadoDeBaixa {
  /** Ausente no estorno: só a baixa produz id de baixa. */
  baixa_id?: string;
  saldo_restante: number;
  efetivada: boolean;
}

/**
 * Uma linha CRUA de `public.conciliacoes` (`12.4`, migration `0068`, bloco 4),
 * exatamente como o `select` do PostgREST devolve — os dois `numeric`
 * (`saldo_do_banco`, `saldo_do_sistema`) chegam STRING.
 * `lib/services/titulos.ts` (T15) converte para `Conciliacao`; a tela nunca
 * lê este tipo.
 */
export interface LinhaConciliacao {
  id: string;
  espaco_id: string;
  conta_id: string;
  data_referencia: string;
  saldo_do_banco: number | string;
  saldo_do_sistema: number | string;
  /** `null` enquanto a conciliação está ABERTA — é o que `estornar_baixa` consulta. */
  fechada_em: string | null;
  /** A direção FRACA: "fechada por ninguém" é estado aceito (ver `0068:92-101`). */
  fechada_por: string | null;
  criado_em: string;
}

/** Uma linha de `public.conciliacoes` (`12.4`, migration `0068`, bloco 4) já convertida para número — o tipo de DOMÍNIO que a tela lê. */
export interface Conciliacao {
  id: string;
  espaco_id: string;
  conta_id: string;
  data_referencia: string;
  saldo_do_banco: number;
  saldo_do_sistema: number;
  /** `null` enquanto a conciliação está ABERTA — é o que `estornar_baixa` consulta. */
  fechada_em: string | null;
  /** A direção FRACA: "fechada por ninguém" é estado aceito (ver `0068:92-101`). */
  fechada_por: string | null;
  criado_em: string;
}

/**
 * Uma linha CRUA de `public.titulos_em_aberto` (`0068`, bloco 8C), exatamente
 * como o `select` do PostgREST devolve — os dois `numeric` (`valor`, `saldo`)
 * chegam STRING. `lib/services/titulos.ts` (T15) converte para
 * `TituloEmAberto`; a tela nunca lê este tipo.
 */
export interface LinhaTituloEmAberto {
  id: UUID;
  espaco_id: UUID;
  setor_id: UUID | null;
  conta_id: UUID;
  tipo: TipoTransacao;
  data: DataISO;
  descricao: string;
  valor: number | string;
  saldo: number | string;
  efetivada: boolean;
  fornecedor_id: UUID | null;
  transferencia_id: UUID | null;
  /** O autor da linha (`0069`, item 72). Última coluna, como na view. */
  criado_por: UUID | null;
}

/**
 * Uma linha de `public.titulos_em_aberto` (`0068`, bloco 8C) já convertida
 * para número — o título com o saldo ao lado, o tipo de DOMÍNIO que o Painel,
 * as Análises e os blocos 2 e 3 da tela de Contas consomem no lugar de
 * `Transacao` cru (T16, T21, T23).
 *
 * 🔴 **ESTA INTERFACE É CÓPIA DA VIEW, COLUNA POR COLUNA** (via `LinhaTituloEmAberto`
 * acima, convertida pelo serviço). Quem soma é o banco
 * (`public.saldo_do_titulo`), e a view é como esse número chega aqui. Derivar
 * `saldo` no cliente a partir do embed reverso `titulo_baixas(...)` viola a
 * spec §4.2 e cai no teto de 1.000 linhas do PostgREST **em silêncio** — o
 * embed traz cada baixa como uma linha a mais do mesmo orçamento, e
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
  /**
   * O autor da linha (`transacoes.criado_por`), projetado pela view desde a
   * `0069` (bloco 6, item 72 da lista do dono).
   *
   * 🔴 É ele que devolve a edição da PRÓPRIA linha a quem só tem
   * `editar_proprio` sem `editar_alheio`: sem a coluna, o bloco "A pagar e a
   * receber" da tela de Contas não tinha com o que comparar e fechava a edição
   * para o autor (fail-closed). Nulo é estado possível — `transacoes.criado_por`
   * é nulável desde a `0023`.
   */
  criado_por: UUID | null;
}
