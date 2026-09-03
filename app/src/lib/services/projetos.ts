import { supabase } from '../supabase';
import type { DataHoraISO, DataISO, UUID } from '../../types';

/**
 * Projetos -- a ficha de investimento x retorno (fase 1, 03/09/2026,
 * microprocessos `1.6` e `7.7`; migration 0051).
 *
 * -- Quem pode escrever --------------------------------------------------
 * Ler e de qualquer membro do espaco; criar, editar e apagar e SO do dono
 * (policies da 0051, no molde da 0030). Estas funcoes NAO conferem nada disso
 * do lado do app, de proposito: quem decide e o banco, e um `if` daqui so
 * duplicaria a regra num lugar que o atacante controla -- mesmo principio
 * escrito em `services/hierarquia.ts:9-15`.
 *
 * A tela ESCONDE as acoes de quem nao e dono (`useMeuVinculo`), o que e coisa
 * diferente: nao oferecer o que a policy recusaria e cortesia, nao seguranca.
 *
 * Enquanto a 0051 nao estiver aplicada em producao, `listarProjetos` rejeita
 * com `PGRST205`. Quem trata isso e o painel, via `ehTabelaAusente`
 * (`lib/projetos.ts`) -- este arquivo propaga o erro cru, sem traduzir e sem
 * engolir.
 */

export interface Projeto {
  id: UUID;
  nome: string;
  /** Reais. `numeric(14,2)` no banco -- some SEMPRE em centavos (`lib/projetos.ts`). */
  valor_investido: number;
  /** Reais, digitado -- nao apurado de `transacoes`. Apurar e a fase 2. */
  receita_prevista: number;
  data_inicio: DataISO | null;
  data_fim: DataISO | null;
  criado_em: DataHoraISO;
}

/**
 * O que o formulario envia, na criacao E na edicao.
 *
 * Campo OMITIDO tem significados diferentes nos dois casos, e a diferenca
 * precisa estar escrita (mesma armadilha documentada em `EntradaDeCargo`):
 * em `criarProjeto`, omitir deixa o DEFAULT DO BANCO valer (`0` nos dois
 * valores, `null` nas duas datas); em `atualizarProjeto`, omitir e UPDATE
 * PARCIAL -- nao mexe naquela coluna. Passar `null` explicito numa data e
 * diferente de omitir: `null` APAGA a data.
 */
export interface EntradaDeProjeto {
  nome: string;
  valor_investido?: number;
  receita_prevista?: number;
  data_inicio?: DataISO | null;
  data_fim?: DataISO | null;
}

const COLUNAS = 'id, nome, valor_investido, receita_prevista, data_inicio, data_fim, criado_em';

/** Mais recente primeiro -- a ordem que `idx_projetos_espaco_criado` (0051) serve. */
export async function listarProjetos(espacoId: UUID): Promise<Projeto[]> {
  const { data, error } = await supabase
    .from('projetos')
    .select(COLUNAS)
    .eq('espaco_id', espacoId)
    .order('criado_em', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

/** Spread condicional: campo omitido deixa o banco decidir, em vez de gravar `undefined`. */
function payload(entrada: EntradaDeProjeto) {
  return {
    nome: entrada.nome.trim(),
    ...(entrada.valor_investido !== undefined ? { valor_investido: entrada.valor_investido } : {}),
    ...(entrada.receita_prevista !== undefined ? { receita_prevista: entrada.receita_prevista } : {}),
    ...(entrada.data_inicio !== undefined ? { data_inicio: entrada.data_inicio } : {}),
    ...(entrada.data_fim !== undefined ? { data_fim: entrada.data_fim } : {}),
  };
}

export async function criarProjeto(espacoId: UUID, entrada: EntradaDeProjeto): Promise<Projeto> {
  const { data, error } = await supabase
    .from('projetos')
    .insert({ espaco_id: espacoId, ...payload(entrada) })
    .select(COLUNAS)
    .single();
  if (error) throw error;
  return data;
}

/**
 * O `espaco_id` nao entra no `.eq()` porque a policy de UPDATE ja recorta por
 * espaco. Zero linhas vira `PGRST116` pelo `.single()`, e o `throw` propaga --
 * nao e retorno mudo. Mesma forma de `atualizarSetor`.
 */
export async function atualizarProjeto(projetoId: UUID, entrada: EntradaDeProjeto): Promise<Projeto> {
  const { data, error } = await supabase
    .from('projetos')
    .update(payload(entrada))
    .eq('id', projetoId)
    .select(COLUNAS)
    .single();
  if (error) throw error;
  return data;
}

/**
 * O `.select('id')` NAO e decorativo: sem ele, um DELETE que a policy recusa
 * (nao-dono) afeta ZERO linhas e o PostgREST devolve `error: null` -- sucesso
 * mudo. `data` vazio e o unico jeito de distinguir "apagou" de "a policy
 * recortou pra zero linhas", mesma forma de `apagarCargo`
 * (`services/hierarquia.ts:323-344`).
 */
export async function apagarProjeto(projetoId: UUID): Promise<void> {
  const { data, error } = await supabase.from('projetos').delete().eq('id', projetoId).select('id');
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error('Você não tem permissão para apagar este projeto, ou ele já não existe mais.');
  }
}
