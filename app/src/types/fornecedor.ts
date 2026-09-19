import type { DataHoraISO, UUID } from './common';

/**
 * FORNECEDOR — a contraparte de `12.3` (contas a pagar), migration `0068`
 * (bloco 8A; `titulo_baixas`/`0067` já estava em produção quando o cadastro
 * de fornecedor foi desenhado).
 *
 * ⚠️ **Não é uma generalização de `clientes`** (`0052_comercial.sql:69`), e
 * isso é decisão da spec §14: cliente tem funil, proposta e contrato;
 * fornecedor não tem nada disso, e fundir os dois carregaria o cadastro de
 * vendas para dentro do contas a pagar. `transacoes` ganha `fornecedor_id`
 * nulável (`0068`, bloco 8A) — é só isso que liga os dois.
 *
 * 🔴 O `create table public.fornecedores` da `0068` é a fonte da verdade das
 * colunas; `tests/tipos-titulo.spec.ts` compara os dois. Se a Onda B tiver
 * gravado coluna diferente, **o DDL vence** e este arquivo é corrigido.
 */
export interface Fornecedor {
  id: UUID;
  espaco_id: UUID;
  nome: string;
  /** CNPJ ou CPF só com dígitos, `null` enquanto ninguém informou. */
  documento: string | null;
  email: string | null;
  telefone: string | null;
  observacoes: string | null;
  /** Fornecedor inativo some do seletor, mas o histórico de títulos continua. */
  ativo: boolean;
  criado_em: DataHoraISO;
}

/** O que o formulário envia. Campo omitido deixa o default do banco valer. */
export interface FornecedorInput {
  nome: string;
  documento?: string | null;
  email?: string | null;
  telefone?: string | null;
  observacoes?: string | null;
  ativo?: boolean;
}
