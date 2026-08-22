/**
 * Setores e cargos — o cadastro de hierarquia que o CLIENTE monta (migration
 * 0030, spec D6/D9).
 *
 * Nenhuma linha nasce de preset nosso: preset nosso vira vocabulário nosso na
 * boca do cliente. Se a empresa chama de "Analista de contas", nada aqui
 * deveria chamar de "Lançador".
 *
 * ── Quem pode escrever ──────────────────────────────────────────────────────
 * Ler é de qualquer membro do espaço; criar e editar é só do DONO — as policies
 * da 0030 exigem `espacos_meus_como_dono()` e a 0032 não as reabre nesta fase.
 * Estas funções não conferem nada disso do lado do app de propósito: quem
 * decide é o banco, e um `if` daqui só duplicaria a regra num lugar que o
 * atacante controla.
 */
import { supabase } from '../supabase';
import type { Escopo, Permissao } from '../permissoes';
import type { UUID } from '../../types';

/** O setor como a tela precisa dele — `espaco_id` já é o filtro, não é dado. */
export interface Setor {
  id: UUID;
  nome: string;
}

export interface Cargo {
  id: UUID;
  nome: string;
  escopo: Escopo;
  permissoes: Permissao[];
}

/**
 * O que o editor de cargo envia — na criação E na edição, os mesmos campos.
 *
 * `escopo` e `permissoes` são OPCIONAIS: quando a criação inline (D6/D9) não
 * manda os dois, é o BANCO quem aplica o default — `escopo: 'proprios'` e
 * `permissoes: {lancar,anexar_nota,editar_proprio}` (migration 0030:80-87).
 * Ver `criarCargo` abaixo: omitir os dois campos do `.insert()` (não mandar
 * `[]`/`'proprios'` explícito) é o que deixa o default do banco valer.
 */
export interface EntradaDeCargo {
  nome: string;
  escopo?: Escopo;
  permissoes?: Permissao[];
}

export async function listarSetores(espacoId: UUID): Promise<Setor[]> {
  const { data, error } = await supabase
    .from('setores')
    .select('id, nome')
    .eq('espaco_id', espacoId)
    .order('nome');
  if (error) throw error;
  return data ?? [];
}

export async function criarSetor(espacoId: UUID, nome: string): Promise<Setor> {
  const { data, error } = await supabase
    .from('setores')
    .insert({ espaco_id: espacoId, nome: nome.trim() })
    .select('id, nome')
    .single();
  if (error) throw error;
  return data;
}

export async function listarCargos(espacoId: UUID): Promise<Cargo[]> {
  const { data, error } = await supabase
    .from('cargos')
    .select('id, nome, escopo, permissoes')
    .eq('espaco_id', espacoId)
    .order('nome');
  if (error) throw error;
  return data ?? [];
}

export async function criarCargo(espacoId: UUID, entrada: EntradaDeCargo): Promise<Cargo> {
  const { data, error } = await supabase
    .from('cargos')
    .insert({
      espaco_id: espacoId,
      nome: entrada.nome.trim(),
      // `escopo`/`permissoes` só entram no corpo quando o chamador os manda.
      // Omitidos (não `undefined` explícito, que o PostgREST trataria igual a
      // ausente de qualquer forma, mas a intenção fica clara aqui): é assim
      // que o default do BANCO (migration 0030:80-87) vale — a criação
      // inline do diálogo de funcionário não manda nenhum dos dois de propósito.
      ...(entrada.escopo !== undefined ? { escopo: entrada.escopo } : {}),
      ...(entrada.permissoes !== undefined ? { permissoes: entrada.permissoes } : {}),
    })
    .select('id, nome, escopo, permissoes')
    .single();
  if (error) throw error;
  return data;
}

/**
 * Editar o cargo vale para TODOS que o têm — é o pedido original do dono, e a
 * razão de cargo ser tabela em vez de campo solto no membro.
 *
 * O `espaco_id` não entra no `.eq()` porque a policy de UPDATE da 0030 já
 * recorta por espaço: um `cargoId` de outra empresa não casa com nenhuma linha
 * visível e a resposta é "0 linhas", não uma escrita cruzada.
 */
export async function atualizarCargo(cargoId: UUID, entrada: EntradaDeCargo): Promise<Cargo> {
  const { data, error } = await supabase
    .from('cargos')
    .update({ nome: entrada.nome.trim(), escopo: entrada.escopo, permissoes: entrada.permissoes })
    .eq('id', cargoId)
    .select('id, nome, escopo, permissoes')
    .single();
  if (error) throw error;
  return data;
}
