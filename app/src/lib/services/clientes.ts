import { supabase } from '../supabase';
import type { DataHoraISO, UUID } from '../../types';

/**
 * Clientes -- a carteira da empresa (fase 1 de Comercial, 03/09/2026,
 * microprocesso `4.1`; migration 0052).
 *
 * ── Quem pode escrever ──────────────────────────────────────────────────────
 * Ler e de qualquer membro do espaco; criar, editar e apagar e SO do dono
 * (policies da 0052, no molde da 0030). Estas funcoes NAO conferem nada disso
 * do lado do app, de proposito: quem decide e o banco, e um `if` daqui so
 * duplicaria a regra num lugar que o atacante controla -- mesmo principio
 * escrito em `services/hierarquia.ts:9-15`.
 *
 * ATENCAO: Enquanto a 0052 nao estiver aplicada em producao, `listarClientes`
 * rejeita com `PGRST205`. Quem trata isso e o painel, via `ehTabelaAusente`
 * (`lib/tabelaAusente.ts`) -- este arquivo propaga o erro cru, sem traduzir e
 * sem engolir.
 *
 * ATENCAO: `apagarCliente` pode rejeitar com `23001` (restrict_violation) quando o
 * cliente ainda tem oportunidade viva. `mensagemDoBanco` traduz, guardada pelo
 * nome da constraint `fk_oportunidade_cliente`.
 */

export interface Cliente {
  id: UUID;
  espaco_id: UUID;
  nome: string;
  email: string | null;
  telefone: string | null;
  /** Diagnostico do cliente (`4.3`) em texto livre. */
  observacoes: string | null;
  criado_em: DataHoraISO;
}

/**
 * O que o formulario envia na CRIACAO. Campo omitido deixa o default do banco
 * valer (`null` nos tres opcionais).
 */
export interface EntradaDeCliente {
  nome: string;
  email?: string | null;
  telefone?: string | null;
  observacoes?: string | null;
}

/**
 * O que o formulario envia na EDICAO. Omitir e UPDATE PARCIAL -- nao mexe
 * naquela coluna; passar `null` explicito APAGA o campo. A diferenca precisa
 * estar escrita (mesma armadilha documentada em `EntradaDeCargo`).
 */
export type AlteracaoDeCliente = Partial<EntradaDeCliente>;

const COLUNAS = 'id, espaco_id, nome, email, telefone, observacoes, criado_em';

/** Mais recente primeiro. */
export async function listarClientes(espacoId: UUID): Promise<Cliente[]> {
  const { data, error } = await supabase
    .from('clientes')
    .select(COLUNAS)
    .eq('espaco_id', espacoId)
    .order('criado_em', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

/** Spread condicional: campo omitido deixa o banco decidir, em vez de gravar `undefined`. */
function payload(entrada: AlteracaoDeCliente) {
  return {
    ...(entrada.nome !== undefined ? { nome: entrada.nome.trim() } : {}),
    ...(entrada.email !== undefined ? { email: entrada.email } : {}),
    ...(entrada.telefone !== undefined ? { telefone: entrada.telefone } : {}),
    ...(entrada.observacoes !== undefined ? { observacoes: entrada.observacoes } : {}),
  };
}

export async function criarCliente(espacoId: UUID, entrada: EntradaDeCliente): Promise<Cliente> {
  const { data, error } = await supabase
    .from('clientes')
    .insert({ espaco_id: espacoId, nome: entrada.nome.trim(), ...payload(entrada) })
    .select(COLUNAS)
    .single();
  if (error) throw error;
  return data;
}

/**
 * O `espaco_id` nao entra no `.eq()` porque a policy de UPDATE ja recorta por
 * espaco. Zero linhas vira `PGRST116` pelo `.single()`, e o `throw` propaga --
 * `mensagemDoBanco` ja traduz esse codigo como falta de permissao.
 */
export async function atualizarCliente(clienteId: UUID, alteracoes: AlteracaoDeCliente): Promise<Cliente> {
  const { data, error } = await supabase
    .from('clientes')
    .update(payload(alteracoes))
    .eq('id', clienteId)
    .select(COLUNAS)
    .single();
  if (error) throw error;
  return data;
}

export async function apagarCliente(clienteId: UUID): Promise<void> {
  const { error } = await supabase.from('clientes').delete().eq('id', clienteId);
  if (error) throw error;
}
