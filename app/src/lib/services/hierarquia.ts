/**
 * Setores e cargos — o cadastro de hierarquia que o CLIENTE monta (migration
 * 0030, spec D6/D9).
 *
 * Nenhuma linha nasce de preset nosso: preset nosso vira vocabulário nosso na
 * boca do cliente. Se a empresa chama de "Analista de contas", nada aqui
 * deveria chamar de "Lançador".
 *
 * ── Quem pode escrever ──────────────────────────────────────────────────────
 * Ler é de qualquer membro do espaço; criar e editar é do DONO OU de quem tem
 * `gerir_cargos` e está estritamente acima do cargo alvo (nível menor) — as
 * policies da 0045 reabriram o que a 0030/0032 restringiam só ao dono.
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
  /**
   * Cor em hex (`#RRGGBB`), escolhida no painel de setor. `null` = ninguém
   * escolheu ainda, e quem desenha deriva um neutro estável do id
   * (`corDoSetor.ts`). Nunca inventar cor no ponto de uso: o mesmo setor tem
   * de sair da mesma cor no gráfico, na DRE e na Hierarquia.
   */
  cor: string | null;
  /** Ícone Lucide em kebab-case, mesma família de `ICONES_CATEGORIA`. */
  icone: string | null;
}

/** O que o painel de setor envia, na criação e na edição. */
export interface EntradaDeSetor {
  nome: string;
  cor?: string | null;
  icone?: string | null;
}

export interface Cargo {
  id: UUID;
  nome: string;
  escopo: Escopo;
  permissoes: Permissao[];
  /** Grau de autoridade — MENOR = MAIS FORTE. Ver o comment da coluna (0044). */
  nivel: number;
}

/**
 * O que o editor de cargo envia — na criação E na edição, os mesmos CAMPOS,
 * mas com significados DIFERENTES quando `escopo`/`permissoes` ficam de fora
 * (achado da revisão da onda 4+5, Importante 2 — a diferença precisa estar
 * escrita, não só no código):
 *
 * - Em `criarCargo`, omitir os dois é o que deixa o DEFAULT DO BANCO valer —
 *   `escopo: 'proprios'` e `permissoes: {lancar,anexar_nota,editar_proprio}`
 *   (migration 0030:80-87).
 * - Em `atualizarCargo`, omitir os dois NÃO aciona nenhum default: a linha já
 *   existe, então "omitido" vira "não mexe nesse campo" (UPDATE parcial) — o
 *   valor antigo continua valendo. Isso é intencional (editar só o `nome` sem
 *   reescrever `escopo`/`permissoes` é um caso legítimo), mas é uma semântica
 *   diferente da criação, e por isso ambas as funções usam o MESMO spread
 *   condicional — ver os dois `.insert()`/`.update()` abaixo.
 */
export interface EntradaDeCargo {
  nome: string;
  escopo?: Escopo;
  permissoes?: Permissao[];
  nivel?: number;
}

export async function listarSetores(espacoId: UUID): Promise<Setor[]> {
  const { data, error } = await supabase
    .from('setores')
    .select('id, nome, cor, icone')
    .eq('espaco_id', espacoId)
    .order('nome');
  if (error) throw error;
  return data ?? [];
}

export async function criarSetor(espacoId: UUID, entrada: EntradaDeSetor): Promise<Setor> {
  const { data, error } = await supabase
    .from('setores')
    .insert({
      espaco_id: espacoId,
      nome: entrada.nome.trim(),
      // Mesmo spread condicional de `criarCargo`: campo omitido deixa o banco
      // decidir (aqui, `null`), em vez de gravar `undefined`.
      ...(entrada.cor !== undefined ? { cor: entrada.cor } : {}),
      ...(entrada.icone !== undefined ? { icone: entrada.icone } : {}),
    })
    .select('id, nome, cor, icone')
    .single();
  if (error) throw error;
  return data;
}

/**
 * Renomear, recolorir ou trocar o ícone. Campo omitido é UPDATE PARCIAL (não
 * mexe naquela coluna) — mesma semântica de `atualizarCargo`, e pelo mesmo
 * motivo: editar só o nome sem reescrever a cor é caso legítimo.
 *
 * O `espaco_id` não entra no `.eq()` porque a policy de UPDATE já recorta por
 * espaço. Zero linhas vira `PGRST116` pelo `.single()`, e o `throw` propaga —
 * não é retorno mudo.
 */
export async function atualizarSetor(setorId: UUID, entrada: EntradaDeSetor): Promise<Setor> {
  const { data, error } = await supabase
    .from('setores')
    .update({
      nome: entrada.nome.trim(),
      ...(entrada.cor !== undefined ? { cor: entrada.cor } : {}),
      ...(entrada.icone !== undefined ? { icone: entrada.icone } : {}),
    })
    .eq('id', setorId)
    .select('id, nome, cor, icone')
    .single();
  if (error) throw error;
  return data;
}

/** As cinco tabelas que apontam para `setores` — todas com `on delete set null`. */
const TABELAS_QUE_USAM_SETOR = [
  ['espaco_membros', 'pessoa', 'pessoas'],
  ['transacoes', 'lançamento', 'lançamentos'],
  ['categorias', 'categoria', 'categorias'],
  ['orcamentos', 'orçamento', 'orçamentos'],
  ['metas', 'meta', 'metas'],
] as const;

/**
 * Apaga um setor. NENHUM chamador existe hoje — o painel de setor é do plano
 * A2 — então esta guarda não é risco vivo em produção agora. Mas o texto
 * abaixo tem de ser verdade ANTES de qualquer botão de apagar nascer, porque
 * é a verificação de quem for construir esse botão.
 *
 * ⚠️ A guarda abaixo (contar as cinco tabelas antes de apagar) é SÓ DO
 * CLIENTE. A policy `setores_delete` (0030:133-136) confere apenas
 * autoridade — `espacos_meus_como_dono()` — e não existe trigger, nem
 * `on delete restrict`, nem predicado de "setor vazio" no servidor. Somado ao
 * `on delete set null` de todo FK de `setor_id` (`espaco_membros` e
 * `transacoes` em 0031:84-85,100-101; `orcamentos` em 0037:140-141; `metas`
 * em 0038:115-116; `categorias` em 0040:229-230), isso quer dizer que:
 *
 * (a) hoje esta contagem é a ÚNICA barreira contra apagar um setor em uso —
 *     não uma camada extra por cima de uma defesa do banco;
 * (b) existe uma janela TOCTOU entre a contagem e o `.delete()` abaixo, e
 *     qualquer outro cliente (PostgREST direto, outra aba, um bug futuro que
 *     chame só a segunda metade) contorna esta função inteira e apaga o
 *     setor em uso sem aviso nenhum;
 * (c) por isso NENHUM botão de apagar setor pode ir para a tela antes de
 *     existir uma guarda de SERVIDOR — expor esta função hoje venderia uma
 *     segurança que o banco não garante;
 * (d) essa guarda de servidor — um trigger `before delete` em `setores`, ou
 *     `on delete restrict` nos FKs compostos, a decidir caso a caso — é
 *     PRÉ-REQUISITO do plano A2, não um reforço opcional. Sem ela, a função
 *     abaixo é checagem de UX, não proteção de dado;
 * (e) e a contagem é FILTRADA POR RLS: ela mede o que o CHAMADOR enxerga, não
 *     o que existe. Hoje isso é seguro por acidente de escopo — `setores_delete`
 *     (0030:133-136) é dono-só, e o dono está em `espacos_escopo_tudo()`, então
 *     o que ele vê é tudo. **Se a policy de delete for alargada** (um gerente
 *     com `escopo = 'setor'`, por exemplo), esta contagem fica CEGA sem
 *     nenhuma mudança de código aqui: ela devolveria zero para linhas que o
 *     RLS esconde do chamador, e a função apagaria um setor em uso jurando
 *     que estava livre. Alargar a policy de delete OBRIGA a mover esta
 *     contagem para o servidor.
 *
 * Um DELETE que passasse por cima desta contagem não apagaria só o setor:
 * apagaria **o centro de custo de todo lançamento histórico dele**, em
 * silêncio, sem volta, mudando a DRE de meses fechados.
 */
export async function apagarSetor(setorId: UUID): Promise<void> {
  const emUso: string[] = [];
  for (const [tabela, singular, plural] of TABELAS_QUE_USAM_SETOR) {
    const { count, error } = await supabase
      .from(tabela)
      .select('*', { count: 'exact', head: true })
      .eq('setor_id', setorId);
    if (error) throw error;
    // `count` nulo não é "zero uso" — é a contagem falhando em silêncio. Uma
    // função cujo propósito é RECUSAR tem de falhar FECHADA: nulo vira
    // bloqueio explícito, nunca passe livre (achado Minor da revisão da
    // Tarefa 2 — `count !== null && count > 0` deixava nulo passar como
    // "zero", o oposto do que a função promete).
    if (count === null) {
      throw new Error(
        `Não foi possível confirmar se o setor está livre de ${plural} antes de apagar — tente de novo.`,
      );
    }
    if (count > 0) emUso.push(`${count} ${count === 1 ? singular : plural}`);
  }
  if (emUso.length > 0) {
    throw new Error(
      `Este setor ainda tem ${emUso.join(', ')}. Mova ou remova antes de apagar — ` +
        'apagar o setor apagaria o centro de custo dos lançamentos dele.',
    );
  }

  const { data, error } = await supabase.from('setores').delete().eq('id', setorId).select('id');
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error('Você não tem autoridade para apagar este setor.');
  }
}

export async function listarCargos(espacoId: UUID): Promise<Cargo[]> {
  const { data, error } = await supabase
    .from('cargos')
    .select('id, nome, escopo, permissoes, nivel')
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
      ...(entrada.nivel !== undefined ? { nivel: entrada.nivel } : {}),
    })
    .select('id, nome, escopo, permissoes, nivel')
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
 * visível para o chamador.
 *
 * ⚠️ Isso NÃO devolve "0 linhas" em silêncio — o `.single()` abaixo pede
 * EXATAMENTE uma linha de volta, e o PostgREST transforma zero linhas em erro
 * `PGRST116` ("JSON object requested, multiple (or no) rows returned"), que o
 * `throw error` propaga como qualquer outro erro. Corrigido aqui (achado
 * Importante 5 da revisão da Task 7): o comentário anterior prometia "0
 * linhas, não uma escrita cruzada" como se fosse um retorno mudo — não é. Quem
 * chama `atualizarCargo` (a aba Hierarquia, Task 7) precisa tratar essa
 * rejeição como qualquer outro erro de rede/RLS (`mensagemDoBanco`), não
 * assumir que "não aconteceu nada".
 *
 * `escopo`/`permissoes` só entram no corpo quando o chamador os manda — MESMO
 * spread condicional de `criarCargo` acima, mas com efeito diferente aqui: não
 * há default do banco para um UPDATE acionar, então omitir um campo é UPDATE
 * PARCIAL de verdade (não mexe naquela coluna), não "zera para o default" (ver
 * o docblock de `EntradaDeCargo`). Antes deste conserto (achado da revisão da
 * onda 4+5, Importante 2), `entrada.escopo`/`entrada.permissoes` viravam
 * `undefined` incondicionalmente no `.update()` — o `JSON.stringify` do
 * PostgREST descartava as chaves em silêncio, então o efeito prático já era
 * este mesmo UPDATE parcial, só que por acidente de serialização, não por
 * intenção escrita no código.
 */
export async function atualizarCargo(cargoId: UUID, entrada: EntradaDeCargo): Promise<Cargo> {
  const { data, error } = await supabase
    .from('cargos')
    .update({
      nome: entrada.nome.trim(),
      ...(entrada.escopo !== undefined ? { escopo: entrada.escopo } : {}),
      ...(entrada.permissoes !== undefined ? { permissoes: entrada.permissoes } : {}),
      ...(entrada.nivel !== undefined ? { nivel: entrada.nivel } : {}),
    })
    .eq('id', cargoId)
    .select('id, nome, escopo, permissoes, nivel')
    .single();
  if (error) throw error;
  return data;
}

/**
 * Apaga um cargo. Os membros que o tinham NÃO são apagados: a FK composta de
 * `espaco_membros` é `on delete set null (cargo_id)` (0031:73-79), então eles
 * ficam SEM cargo — o que os leva ao piso do motor de permissão (0032), sem
 * verbo nenhum. Quem chama tem de avisar isso ao usuário antes de confirmar.
 *
 * ⚠️ DELETE barrado pela RLS não dá erro — o PostgREST devolve 200 com zero
 * linhas. Isso é diferente de `atualizarCargo`, que usa `.single()` e ganha um
 * `PGRST116` de graça quando a policy recusa. Por isso este pede as linhas
 * afetadas de volta (`.select('id')`) e traduz "nenhuma linha" em erro: sem
 * isso, um cargo que a policy recusou apagar sumiria da tela por invalidação
 * de cache e voltaria no próximo carregamento, sem nenhuma mensagem.
 */
export async function apagarCargo(cargoId: UUID): Promise<void> {
  const { data, error } = await supabase
    .from('cargos')
    .delete()
    .eq('id', cargoId)
    .select('id');
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error('Você não tem autoridade para apagar este cargo.');
  }
}
