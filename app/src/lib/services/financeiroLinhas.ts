import type {
  Baixa,
  Conciliacao,
  Conta,
  FaturaDeCartao,
  LinhaBaixa,
  LinhaConciliacao,
  LinhaFaturaDeCartao,
  LinhaTituloEmAberto,
  ResultadoDeBaixa,
  TituloEmAberto,
  UUID,
} from '../../types';
import { ErroDeTitulo, RETORNO_VAZIO } from './titulosErros';

/**
 * LINHA CRUA → DOMÍNIO, da fase Contas (setor 12). Módulo PURO — SEM
 * `import { supabase }` — de propósito: é aqui que mora TODA conversão de
 * `numeric` dos serviços de `titulos.ts`, `conciliacao.ts`, `financeiro.ts`,
 * `transferencias.ts` e `faturasDeCartao.ts`, e ele roda no projeto `unit`
 * (Node puro), onde os serviços não rodam (`import.meta.env`). Molde da
 * separação de `services/suporteErros.ts`.
 *
 * 🔴 CONVENÇÃO NUMERIC (`types/database.ts:793-794`): no PGlite/driver `pg`
 * dos TESTES, coluna `numeric` lida por `select` direto de tabela ou view
 * chega como STRING (`'1000.00'`; `'1000.00' + 1` é `'1000.001'` —
 * concatenação, sem erro). ⚠️ CORREÇÃO (medido em produção, 27/09, conta
 * real): o PostgREST de PRODUÇÃO devolve `numeric` como NÚMERO JSON
 * (`{"valor":14200.00}`) — "chega string" não é verdade lá, só nos dois
 * mundos de teste. O `Number()` acontece AQUI, no serviço, e a tela só vê o
 * domínio; é idempotente sobre `number` OU `string`, então TODO retorno passa
 * por ele nos dois ambientes — nenhum serviço decide caso a caso.
 *
 * ⚠️ Nenhuma SOMA nasce aqui. As agregações e a view entregam o número pronto;
 * o que sobra neste arquivo é conversão de tipo.
 *
 * As listas de colunas (`COLUNAS_*`) e de campos lidos (`CAMPOS_*`) moram aqui
 * para o teste de paridade (`tests/servicos-paridade-banco.spec.ts`) poder
 * compará-las com o banco REAL (PGlite com as migrations): coluna com nome
 * errado vira 400/PGRST204 em produção e passa em toda suíte de rede mockada.
 */

// ── As colunas dos `select` diretos ──────────────────────────────────────────

/**
 * `public.titulos_em_aberto` (0068, bloco 8C) — a view inteira, coluna por coluna.
 * `criado_por` entrou na `0069` (bloco 6, item 72), no FIM — a ordem aqui
 * espelha a da view de propósito.
 */
export const COLUNAS_TITULO_EM_ABERTO =
  'id, espaco_id, setor_id, conta_id, tipo, data, descricao, valor, saldo, efetivada, fornecedor_id, transferencia_id, criado_por' as const;

/** `public.titulo_baixas` (0067, bloco 1). */
export const COLUNAS_BAIXA =
  'id, espaco_id, transacao_id, data_baixa, valor_principal, juros, multa, desconto, conta_id, origem, fitid, criado_por, criado_em' as const;

/**
 * Extrato da conta (T21 rodada 1, `12.4`): as colunas de `transacoes` que a
 * baixa EMBUTE (`transacao:transacoes(...)`, FK para-um = objeto) — o título
 * de onde o dinheiro veio. Nenhum `numeric` aqui: o valor que andou é o da
 * baixa, nunca o face do título.
 */
export const COLUNAS_TITULO_DA_BAIXA = 'tipo, descricao, setor_id, categoria_id, transferencia_id' as const;

/**
 * Extrato da conta: o lançamento efetivado DIRETO (sem baixa nenhuma) — a
 * segunda perna de `saldo_efetivado_da_conta` (0068:179-212). `valor` é
 * `numeric` e pode chegar string.
 */
export const COLUNAS_MOVIMENTO_DIRETO =
  'id, conta_id, tipo, data, descricao, valor, setor_id, categoria_id, origem, transferencia_id' as const;

/** `public.conciliacoes` (0068, bloco 4). */
export const COLUNAS_CONCILIACAO =
  'id, espaco_id, conta_id, data_referencia, saldo_do_banco, saldo_do_sistema, fechada_em, fechada_por, criado_em' as const;

/** `public.fornecedores` (0068, bloco 8A) — sem `numeric`, nada a converter. */
export const COLUNAS_FORNECEDOR =
  'id, espaco_id, nome, documento, email, telefone, observacoes, ativo, criado_em' as const;

/** `public.fatura_de_cartao` (0068, bloco 7). */
export const COLUNAS_FATURA_DE_CARTAO =
  'id, espaco_id, conta_id, fechamento, vencimento, total, paga_em, transferencia_id, criado_em' as const;

// ── Os campos lidos das agregações `returns table` (0068, bloco 8B) ──────────

/** As colunas de saída de `posicao_de_caixa` que `mapearContaNaPosicao` lê. */
export const CAMPOS_POSICAO_DE_CAIXA = [
  'conta_id', 'nome', 'tipo', 'saldo_efetivado', 'saldo_projetado', 'entra_no_total',
] as const;

/** As colunas de saída de `titulos_por_faixa` que `mapearFaixaDeTitulos` lê. */
export const CAMPOS_TITULOS_POR_FAIXA = ['faixa', 'quantidade', 'total'] as const;

/** As colunas de saída de `projecao_de_caixa` que `mapearSemanaDeCaixa` lê. */
export const CAMPOS_PROJECAO_DE_CAIXA = [
  'semana_inicio', 'entradas', 'saidas', 'saldo_acumulado',
] as const;

/**
 * As chaves de `jsonb_build_object` que cada mapeador de retorno jsonb lê. O
 * teste de paridade procura cada uma no CORPO da função (`pg_proc.prosrc`).
 * `pagar_fatura_de_cartao` devolve o jsonb de `transferir_entre_contas` sem
 * tocá-lo (`return v_r`), por isso as chaves são as da transferência.
 */
export const CHAVES_RESULTADO_DE_BAIXA = ['baixa_id', 'saldo_restante', 'efetivada'] as const;
export const CHAVES_RESULTADO_DE_ESTORNO = ['saldo_restante', 'efetivada'] as const;
export const CHAVES_FECHAMENTO_DE_CONCILIACAO = ['diferenca', 'fechada_em'] as const;
export const CHAVES_TRANSFERENCIA = ['transferencia_id', 'saida_id', 'entrada_id'] as const;

// ── Os tipos de linha crua das agregações ────────────────────────────────────

type Linha<K extends readonly string[]> = { [C in K[number]]: unknown };

/** Linha crua de `posicao_de_caixa`. Só os campos de `CAMPOS_POSICAO_DE_CAIXA` são legíveis. */
export type LinhaPosicaoDeCaixa = Linha<typeof CAMPOS_POSICAO_DE_CAIXA>;
export type LinhaTitulosPorFaixa = Linha<typeof CAMPOS_TITULOS_POR_FAIXA>;
export type LinhaProjecaoDeCaixa = Linha<typeof CAMPOS_PROJECAO_DE_CAIXA>;

// ── Os tipos de domínio das agregações ───────────────────────────────────────

/** Uma conta na posição de caixa (`12.5`, bloco 1 da tela de Contas). */
export interface ContaNaPosicao {
  contaId: UUID;
  nome: string;
  tipo: Conta['tipo'];
  /** Saldo do que JÁ andou (efetivado até hoje no calendário do espaço). */
  saldoEfetivado: number;
  /** Saldo contando também o que está pendente. */
  saldoProjetado: number;
  /** `incluir_no_saldo_geral` da conta — decide se ela entra no total do topo. */
  entraNoTotal: boolean;
}

/** Um balde de vencimento (`12.1`/`12.3`) — já somado NO BANCO, sobre o SALDO. */
export interface FaixaDeTitulos {
  faixa: string;
  quantidade: number;
  total: number;
}

/** Uma semana do fluxo de caixa projetado (`12.5`). */
export interface SemanaDeCaixa {
  semanaInicio: string;
  entradas: number;
  saidas: number;
  saldoAcumulado: number;
}

/** O retorno de `fechar_conciliacao` (0068, bloco 6). */
export interface FechamentoDeConciliacao {
  /** Saldo do banco − saldo do sistema, recalculado no fechamento. */
  diferenca: number;
  fechadaEm: string;
}

/** O retorno de `transferir_entre_contas` e de `pagar_fatura_de_cartao` (0068, bloco 8). */
export interface ResultadoDeTransferencia {
  transferenciaId: UUID;
  saidaId: UUID;
  entradaId: UUID;
}

// ── Os mapeadores ────────────────────────────────────────────────────────────

/** A linha da view `titulos_em_aberto` → domínio. `valor` e `saldo` podem chegar string. */
export function mapearTituloEmAberto(linha: LinhaTituloEmAberto): TituloEmAberto {
  return {
    id: linha.id,
    espaco_id: linha.espaco_id,
    setor_id: linha.setor_id,
    conta_id: linha.conta_id,
    tipo: linha.tipo,
    data: linha.data,
    descricao: linha.descricao,
    valor: Number(linha.valor),
    //  O saldo vem PRONTO da view (`saldo_do_titulo`, no banco). Isto é
    //  conversão de tipo, não conta.
    saldo: Number(linha.saldo),
    efetivada: linha.efetivada,
    fornecedor_id: linha.fornecedor_id,
    transferencia_id: linha.transferencia_id,
    criado_por: linha.criado_por,
  };
}

/** A linha de `titulo_baixas` → domínio. Os quatro `numeric` podem chegar string. */
export function mapearBaixa(linha: LinhaBaixa): Baixa {
  return {
    ...linha,
    valor_principal: Number(linha.valor_principal),
    juros: Number(linha.juros),
    multa: Number(linha.multa),
    desconto: Number(linha.desconto),
  };
}

/** Uma baixa do extrato, crua: a baixa + o título embutido (objeto, FK para-um). */
export type LinhaBaixaDoExtrato = LinhaBaixa & {
  transacao: {
    tipo: TituloEmAberto['tipo'];
    descricao: string;
    setor_id: UUID | null;
    categoria_id: UUID | null;
    transferencia_id: UUID | null;
  } | null;
};

/** Uma baixa do extrato → domínio. Os quatro `numeric` da baixa podem chegar string. */
export function mapearBaixaDoExtrato(linha: LinhaBaixaDoExtrato): Baixa & { transacao: LinhaBaixaDoExtrato['transacao'] } {
  return { ...mapearBaixa(linha), transacao: linha.transacao };
}

/** O lançamento efetivado direto, cru (`COLUNAS_MOVIMENTO_DIRETO`). */
export interface LinhaMovimentoDireto {
  id: UUID;
  conta_id: UUID;
  tipo: TituloEmAberto['tipo'];
  data: string;
  descricao: string;
  valor: number | string;
  setor_id: UUID | null;
  categoria_id: UUID | null;
  origem: string;
  transferencia_id: UUID | null;
}

/** O lançamento direto → domínio. `valor` pode chegar string. */
export function mapearMovimentoDireto(linha: LinhaMovimentoDireto): Omit<LinhaMovimentoDireto, 'valor'> & { valor: number } {
  return { ...linha, valor: Number(linha.valor) };
}

/** A linha de `conciliacoes` → domínio. Os dois saldos podem chegar string. */
export function mapearConciliacao(linha: LinhaConciliacao): Conciliacao {
  return {
    ...linha,
    saldo_do_banco: Number(linha.saldo_do_banco),
    saldo_do_sistema: Number(linha.saldo_do_sistema),
  };
}

/** A linha de `fatura_de_cartao` → domínio. `total` pode chegar string. */
export function mapearFaturaDeCartao(linha: LinhaFaturaDeCartao): FaturaDeCartao {
  return { ...linha, total: Number(linha.total) };
}

export function mapearContaNaPosicao(l: LinhaPosicaoDeCaixa): ContaNaPosicao {
  return {
    contaId: String(l.conta_id),
    nome: String(l.nome),
    tipo: String(l.tipo) as Conta['tipo'],
    saldoEfetivado: Number(l.saldo_efetivado),
    saldoProjetado: Number(l.saldo_projetado),
    entraNoTotal: l.entra_no_total === true,
  };
}

export function mapearFaixaDeTitulos(l: LinhaTitulosPorFaixa): FaixaDeTitulos {
  return { faixa: String(l.faixa), quantidade: Number(l.quantidade), total: Number(l.total) };
}

export function mapearSemanaDeCaixa(l: LinhaProjecaoDeCaixa): SemanaDeCaixa {
  return {
    semanaInicio: String(l.semana_inicio),
    entradas: Number(l.entradas),
    saidas: Number(l.saidas),
    saldoAcumulado: Number(l.saldo_acumulado),
  };
}

// ── Retorno de RPC: nulo NUNCA passa em silêncio (M2 da revisão) ─────────────
//
//  `Number(undefined)` é `NaN`, `String(null)` é `'null'` e `String(undefined)`
// é `'undefined'` -- os três viram "valor" no cache sem erro nenhum. Uma RPC
// que respondeu sucesso SEM o objeto (ou o id) esperado é defeito de contrato,
// e depois de uma baixa ou de um pagamento a escrita pode JÁ TER ACONTECIDO:
// o certo é parar com erro claro (`RETORNO_VAZIO`, que o tradutor transforma
// em "recarregue e confira antes de repetir"), nunca mostrar "saldo NaN".

function retornoVazio(rpc: string, oQue: string): ErroDeTitulo {
  return new ErroDeTitulo(RETORNO_VAZIO, `${rpc} respondeu sem ${oQue}`);
}

/**
 * O retorno escalar de `saldo_efetivado_da_conta` (0068, bloco 6) — `numeric`,
 * que pode chegar string. A função faz `coalesce(..., 0)` nas três parcelas,
 * então nulo ou não-número aqui é defeito de contrato: erro claro, nunca um
 * "saldo anterior R$ 0,00" que parece dado.
 */
export function mapearSaldoEfetivado(retorno: unknown): number {
  //  Só número ou string numérica: `Number([])` é 0 e `Number(true)` é 1 —
  //  um corpo de forma errada viraria "saldo" sem erro nenhum.
  if ((typeof retorno !== 'number' && typeof retorno !== 'string') || retorno === '') {
    throw retornoVazio('saldo_efetivado_da_conta', 'o saldo');
  }
  const n = Number(retorno);
  if (!Number.isFinite(n)) throw retornoVazio('saldo_efetivado_da_conta', 'um saldo numerico');
  return n;
}

function objetoDe(retorno: unknown, rpc: string): Record<string, unknown> {
  if (typeof retorno !== 'object' || retorno === null || Array.isArray(retorno)) {
    throw retornoVazio(rpc, 'o objeto de resultado');
  }
  return retorno as Record<string, unknown>;
}

function numeroDe(r: Record<string, unknown>, chave: string, rpc: string): number {
  const v = r[chave];
  const n = v === null || v === undefined || v === '' ? Number.NaN : Number(v);
  if (!Number.isFinite(n)) throw retornoVazio(rpc, `o campo ${chave}`);
  return n;
}

function textoDe(r: Record<string, unknown>, chave: string, rpc: string): string {
  const v = r[chave];
  if (typeof v !== 'string' || v === '') throw retornoVazio(rpc, `o campo ${chave}`);
  return v;
}

function booleanoDe(r: Record<string, unknown>, chave: string, rpc: string): boolean {
  const v = r[chave];
  if (typeof v !== 'boolean') throw retornoVazio(rpc, `o campo ${chave}`);
  return v;
}

/** O id devolvido por uma RPC escalar (`abrir_conciliacao`, `gerar_fatura_de_cartao`). */
export function exigirId(retorno: unknown, rpc: string): UUID {
  if (typeof retorno !== 'string' || retorno === '') throw retornoVazio(rpc, 'o id');
  return retorno;
}

/**
 * O jsonb de `baixar_titulo`/`estornar_baixa` (0067, bloco 3) → domínio.
 * `rpc` só nomeia o erro. `baixa_id` é exigido só da baixa: o estorno não o traz.
 *
 * 🔴 NÃO se sintetiza valor de face aqui. Quem precisa dos dois números relê a
 * view: num título que já teve baixa parcial antes, `valor + saldo_restante`
 * devolve um face MENOR que o real, e ele iria para o cache sem erro nenhum.
 */
export function mapearResultadoDeBaixa(
  retorno: unknown,
  rpc: 'baixar_titulo' | 'estornar_baixa' = 'baixar_titulo',
): ResultadoDeBaixa {
  const r = objetoDe(retorno, rpc);
  const resultado: ResultadoDeBaixa = {
    saldo_restante: numeroDe(r, 'saldo_restante', rpc),
    efetivada: booleanoDe(r, 'efetivada', rpc),
  };
  if (rpc === 'baixar_titulo') resultado.baixa_id = textoDe(r, 'baixa_id', rpc);
  return resultado;
}

export function mapearFechamentoDeConciliacao(retorno: unknown): FechamentoDeConciliacao {
  const rpc = 'fechar_conciliacao';
  const r = objetoDe(retorno, rpc);
  return { diferenca: numeroDe(r, 'diferenca', rpc), fechadaEm: textoDe(r, 'fechada_em', rpc) };
}

export function mapearTransferencia(
  retorno: unknown,
  rpc: 'transferir_entre_contas' | 'pagar_fatura_de_cartao' = 'transferir_entre_contas',
): ResultadoDeTransferencia {
  const r = objetoDe(retorno, rpc);
  return {
    transferenciaId: textoDe(r, 'transferencia_id', rpc),
    saidaId: textoDe(r, 'saida_id', rpc),
    entradaId: textoDe(r, 'entrada_id', rpc),
  };
}
/**
 * O retorno escalar de `ciclo_do_cartao(p_dia, p_referencia)` (0068, bloco 7):
 * `date`, que chega como `'YYYY-MM-DD'`. A função devolve NULO só com
 * argumento nulo — e o serviço nunca manda argumento nulo —, então nulo ou
 * texto fora do formato aqui é defeito de contrato: erro claro, nunca um
 * "Fecha undefined" na tela.
 */
export function mapearDataDoCiclo(retorno: unknown): string {
  if (typeof retorno !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(retorno)) {
    throw retornoVazio('ciclo_do_cartao', 'a data do ciclo');
  }
  return retorno;
}
