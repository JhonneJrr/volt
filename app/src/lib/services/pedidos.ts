import { supabase } from '../supabase';
import type { StatusPedido } from '../vendas';
import type { StatusContrato } from '../contratos';
import type { DataHoraISO, DataISO, UUID } from '../../types';

/**
 * Pedidos de venda -- setor 5 do mapa, microprocessos `5.1` pedido de venda,
 * `5.3` desconto sob alcada e `5.4` parcelamento (fase 1 de Vendas, migration
 * 0054).
 *
 * Mesma politica de `oportunidades.ts`: ler e de qualquer membro ativo do
 * espaco, escrever o rascunho e de qualquer membro (autoria travada), e
 * NENHUMA checagem de permissao acontece aqui -- quem decide e o banco
 * (`aprovar_pedido`/`cancelar_pedido`, as duas RPCs `security definer` da
 * migration 0054). Este arquivo so esconde o que a policy ja recusaria; nunca
 * autoriza.
 *
 * O NOME DO CLIENTE, OS ITENS E AS PARCELAS (com a transacao de cada uma) vem
 * pelo SELECT ANINHADO DE TRES NIVEIS do PostgREST
 * (`cliente:clientes(nome)`, `itens:pedido_itens(*)`,
 * `parcelas:pedido_parcelas(*, transacao:transacoes(id, efetivada, data, valor))`),
 * possivel porque as FKs (compostas para `pedidos`/`pedido_itens`, simples
 * para `pedido_parcelas.transacao_id` -- aviso 2 da 0054) estao declaradas em
 * `types/database.ts`. E leitura, nao escrita: nenhum `payload()` deste
 * arquivo manda `cliente`/`itens`/`parcelas` de volta.
 */

export interface ItemDePedido {
  id: UUID;
  espaco_id: UUID;
  pedido_id: UUID;
  ordem: number;
  descricao: string;
  quantidade: number;
  valor_unitario: number;
  criado_em: DataHoraISO;
}

export interface ParcelaDePedido {
  id: UUID;
  espaco_id: UUID;
  pedido_id: UUID;
  numero: number;
  dias: number;
  vencimento: DataISO;
  valor: number;
  transacao_id: UUID | null;
  /** Migration 0060, Bloco E -- preenchida por `emitir_fatura` (D3) quando a fatura substituiu esta parcela. NULA e o caso normal. */
  substituida_por_fatura_id: UUID | null;
  criado_em: DataHoraISO;
  /**
   * Join do PostgREST. `null` quando a parcela ficou orfa (alguem apagou a
   * transacao pela tela de Lancamentos e a FK fez `set null` -- ver aviso 2
   * da 0054) -- e o que distingue os SEIS estados da ficha (spec §7.3, §10.6):
   * sem este campo "pendente" e "recebido" seriam indistinguiveis.
   */
  transacao: { id: UUID; efetivada: boolean; data: DataISO; valor: number } | null;
  /**
   * Join do PostgREST, FK `fk_parcela_substituida_por_fatura` (T5) -- PARA UM
   * (filho -> pai), por isso OBJETO, nao array (spec §10.6). `null` em toda
   * parcela nao substituida, que e o caso comum -- `?.` continua obrigatorio.
   */
  fatura_substituta: { numero: number } | null;
}

export interface Pedido {
  id: UUID;
  espaco_id: UUID;
  cliente_id: UUID;
  oportunidade_id: UUID;
  conta_id: UUID;
  /** D5: o setor da VENDA, escolhido por quem cria o rascunho. `null` e estado legitimo. */
  setor_id: UUID | null;
  /** Nulo em rascunho; carimbado por `aprovarPedido`. */
  numero: number | null;
  status: StatusPedido;
  desconto_pct: number;
  observacoes: string | null;
  /** `'30/60'` <-> `{30,60}`. Ver `interpretarCondicao` em `lib/vendas.ts`. */
  condicao_dias: number[];
  criado_por: UUID | null;
  aprovado_por: UUID | null;
  aprovado_em: DataHoraISO | null;
  cancelado_em: DataHoraISO | null;
  criado_em: DataHoraISO;
  /*
   *  ANEXO 2 da Task 11 (fase Hierarquia, 22/09): o embed `cliente:clientes(nome)`
   * SAIU daqui. Embed e leitura SEPARADA sob a RLS de quem chama, e desde a 0071
   * `clientes_select` exige `ver_comercial` -- para um cargo deste modulo sem
   * aquele verbo o embed voltaria `null` e o nome sumiria da lista, em silencio.
   * A tela resolve o nome pela view `clientes_para_escolha`
   * (`useNomesDeClientes`, `lib/hooks/useEscolhas.ts`).
   */
  itens: ItemDePedido[];
  parcelas: ParcelaDePedido[];
  /**
   * Vinculo do handoff (`5.7`, `pedido_projetos`). A relacao e REVERSA a
   * partir de chave composta -- o PostgREST serializa como LISTA, nunca como
   * objeto: `[{ projeto: { id, nome } }]` ou `[]`. A cardinalidade real e 1:1
   * (a PK garante), mas a FORMA DO JSON e lista, e e a forma que o codigo
   * enxerga -- consumo sempre `pedido.projeto[0]?.projeto` (spec §9.5).
   */
  projeto: { projeto: { id: UUID; nome: string } }[];
  /**
   * Vinculo do caminho A (`6.1`, `criar_contrato_do_pedido`). Mesma familia do
   * `projeto` acima: a relacao e REVERSA a partir de chave composta e o
   * PostgREST serializa como LISTA. Mas aqui a lista pode ter DUAS linhas --
   * `uq_contrato_por_pedido_vivo` (0057) e um indice PARCIAL
   * (`status <> 'cancelado'`), entao um pedido pode ter um contrato cancelado
   * E um vivo ao mesmo tempo. Consumo SEMPRE `contratoVivoDoPedido(p.contrato)`
   * (`lib/contratos.ts`, T1), NUNCA `[0]` -- indexar posicao pegaria
   * arbitrariamente o cancelado (spec §9.5, divida 166).
   */
  contrato: { id: UUID; numero: number | null; status: StatusContrato }[];
}

/**
 * `espaco_id` viaja AQUI, e nao como parametro separado de `criarPedido` --
 * diferente de `criarCliente`/`criarOportunidade`. E o preco da assinatura
 * fixada pela spec §7.4 (`criarPedido(entrada, itens)`, sem terceiro
 * argumento de espaco): quem garante o valor certo e o hook (T5), que
 * sobrescreve este campo com `exigirEspaco(espacoId)` antes de chamar.
 */
export interface EntradaDePedido {
  espaco_id: UUID;
  cliente_id: UUID;
  oportunidade_id: UUID;
  conta_id: UUID;
  /** D5. Omitido = nulo (borda legitima, rara pela sugestao da tela). */
  setor_id?: UUID | null;
  desconto_pct?: number;
  condicao_dias?: number[];
  observacoes?: string | null;
}

/** Update parcial -- campo omitido nao mexe na coluna. `oportunidade_id` NAO e editavel. */
export type AlteracaoDePedido = Partial<
  Pick<EntradaDePedido, 'cliente_id' | 'conta_id' | 'setor_id' | 'desconto_pct' | 'condicao_dias' | 'observacoes'>
>;

/**
 * Fixado pela spec §7.4 -- os itens NAO viajam dentro de `EntradaDePedido`.
 * `ordem` e posicional (sem diff por id: o item nao tem identidade para o
 * usuario).
 */
export interface EntradaDeItem {
  descricao: string;
  quantidade: number;
  valor_unitario: number;
  ordem: number;
}

// UMA STRING LITERAL SO, sem concatenacao com `+`: `'a' + 'b'` larga o tipo
// para `string` (perde o literal), e `.select<Query extends string>` PRECISA
// do literal para o PostgREST-js conseguir fazer o parse da query EM TEMPO DE
// COMPILACAO (`ParseQuery<Query>`). Com `Query` widened para `string`, o
// resultado e `GenericStringError` -- SEM avisar nada, porque so aparece como
// erro quando alguma anotacao de tipo tenta CASAR contra esse resultado.
// Medido nesta tarefa: a versao concatenada compilava limpo (nada a comparar
// contra), e so quebrou quando uma variavel local ganhou o tipo `Pedido[]`.
// Molde de `services/oportunidades.ts:58-59` -- tambem literal unico.
const COLUNAS =
  'id, espaco_id, cliente_id, oportunidade_id, conta_id, setor_id, numero, status, desconto_pct, observacoes, condicao_dias, criado_por, aprovado_por, aprovado_em, cancelado_em, criado_em, itens:pedido_itens(*), parcelas:pedido_parcelas(*, transacao:transacoes(id, efetivada, data, valor), fatura_substituta:faturas(numero)), projeto:pedido_projetos(projeto:projetos(id, nome)), contrato:contratos(id, numero, status)';

/** Mais recente primeiro. */
export async function listarPedidos(espacoId: UUID): Promise<Pedido[]> {
  const { data, error } = await supabase
    .from('pedidos')
    .select(COLUNAS)
    .eq('espaco_id', espacoId)
    .order('criado_em', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

function payloadDePedido(alteracao: AlteracaoDePedido) {
  return {
    ...(alteracao.cliente_id !== undefined ? { cliente_id: alteracao.cliente_id } : {}),
    ...(alteracao.conta_id !== undefined ? { conta_id: alteracao.conta_id } : {}),
    // A TRAVA DA D5 e a policy (WITH CHECK), nao este spread -- mas o campo
    // NAO PODE faltar aqui: quem edita o rascunho tem de conseguir corrigir o
    // setor, e e o banco quem decide se pode.
    ...(alteracao.setor_id !== undefined ? { setor_id: alteracao.setor_id } : {}),
    ...(alteracao.desconto_pct !== undefined ? { desconto_pct: alteracao.desconto_pct } : {}),
    ...(alteracao.condicao_dias !== undefined ? { condicao_dias: alteracao.condicao_dias } : {}),
    ...(alteracao.observacoes !== undefined ? { observacoes: alteracao.observacoes } : {}),
  };
}

function payloadDeItens(espacoId: UUID, pedidoId: UUID, itens: readonly EntradaDeItem[]) {
  return itens.map((item) => ({
    espaco_id: espacoId,
    pedido_id: pedidoId,
    ordem: item.ordem,
    descricao: item.descricao.trim(),
    quantidade: item.quantidade,
    valor_unitario: item.valor_unitario,
  }));
}

/**
 * Insere a linha de `pedidos`, le o `id` de volta e SO ENTAO insere os itens
 * (um `insert` de lista so, com `espaco_id`/`pedido_id` preenchidos por esta
 * funcao). NAO E ATOMICO -- as policies de `pedido_itens` (0054, Bloco G) so
 * autorizam item de rascunho do proprio autor, e o pedido tem de existir
 * antes. Se o segundo insert falhar, sobra um rascunho SEM ITEM, que a tela
 * mostra com "0 itens" e o usuario apaga. Mesma honestidade ja escrita para
 * `duplicarPedido`, abaixo.
 */
export async function criarPedido(
  entrada: EntradaDePedido,
  itens: readonly EntradaDeItem[],
): Promise<Pedido> {
  const { data: pedido, error } = await supabase
    .from('pedidos')
    .insert({
      espaco_id: entrada.espaco_id,
      cliente_id: entrada.cliente_id,
      oportunidade_id: entrada.oportunidade_id,
      conta_id: entrada.conta_id,
      ...(entrada.setor_id !== undefined ? { setor_id: entrada.setor_id } : {}),
      ...(entrada.desconto_pct !== undefined ? { desconto_pct: entrada.desconto_pct } : {}),
      ...(entrada.condicao_dias !== undefined ? { condicao_dias: entrada.condicao_dias } : {}),
      ...(entrada.observacoes !== undefined ? { observacoes: entrada.observacoes } : {}),
    })
    .select(COLUNAS)
    .single();
  if (error) throw error;

  if (itens.length === 0) return pedido;

  const { data: itensGravados, error: erroItens } = await supabase
    .from('pedido_itens')
    .insert(payloadDeItens(entrada.espaco_id, pedido.id, itens))
    .select();
  if (erroItens) throw erroItens;

  return { ...pedido, itens: itensGravados ?? [] };
}

/**
 * `itens` OMITIDO nao toca em item nenhum -- mesmo contrato do spread
 * condicional dos campos de `pedidos`. `itens` PRESENTE substitui a lista
 * INTEIRA: `delete` de todos os itens do pedido + `insert` da lista nova, sem
 * diff por id (spec §7.4) -- o item nao tem identidade para o usuario, a
 * `ordem` e posicional.
 */
export async function atualizarPedido(
  id: string,
  alteracao: AlteracaoDePedido,
  itens?: readonly EntradaDeItem[],
): Promise<Pedido> {
  const { data: pedido, error } = await supabase
    .from('pedidos')
    .update(payloadDePedido(alteracao))
    .eq('id', id)
    .select(COLUNAS)
    .single();
  if (error) throw error;

  if (itens === undefined) return pedido;

  const { error: erroDelete } = await supabase.from('pedido_itens').delete().eq('pedido_id', id);
  if (erroDelete) throw erroDelete;

  if (itens.length === 0) return { ...pedido, itens: [] };

  const { data: itensGravados, error: erroItens } = await supabase
    .from('pedido_itens')
    .insert(payloadDeItens(pedido.espaco_id, pedido.id, itens))
    .select();
  if (erroItens) throw erroItens;

  return { ...pedido, itens: itensGravados ?? [] };
}

export async function apagarPedido(pedidoId: string): Promise<void> {
  const { error } = await supabase.from('pedidos').delete().eq('id', pedidoId);
  if (error) throw error;
}

/**
 * Do lado do CLIENTE, sem funcao nova no banco (spec §5.5): le o pedido e os
 * itens que a lista ja tem em memoria, chama `criarPedido` com a mesma
 * oportunidade, o mesmo cliente, a mesma conta, a mesma `condicao_dias` e
 * `desconto_pct = 0`, depois insere os itens. As policies do Bloco G ja
 * autorizam exatamente isso -- e um rascunho novo, do proprio autor.
 * NAO E ATOMICO: se o insert dos itens falhar, sobra um rascunho vazio, que o
 * usuario apaga. Trocar isso por uma sexta funcao `security definer` na fase
 * mais perigosa do projeto economizaria um estado que um clique resolve.
 *
 * ATENCAO -- a oportunidade original so aceita um SEGUNDO pedido vivo depois
 * que o primeiro for cancelado (`uq_pedidos_oportunidade_viva`): duplicar um
 * pedido cuja oportunidade ainda tem pedido vivo devolve `23505`, e esse erro
 * sobe para quem chamou.
 */
export async function duplicarPedido(pedido: Pedido): Promise<Pedido> {
  const itens: EntradaDeItem[] = pedido.itens.map((item, indice) => ({
    descricao: item.descricao,
    quantidade: item.quantidade,
    valor_unitario: item.valor_unitario,
    ordem: indice,
  }));
  return criarPedido(
    {
      espaco_id: pedido.espaco_id,
      cliente_id: pedido.cliente_id,
      oportunidade_id: pedido.oportunidade_id,
      conta_id: pedido.conta_id,
      setor_id: pedido.setor_id,
      condicao_dias: pedido.condicao_dias,
      desconto_pct: 0,
      observacoes: pedido.observacoes,
    },
    itens,
  );
}

/**
 * `supabase.rpc(...)` -- NENHUMA checagem de permissao do lado do app, quem
 * recusa e o banco (oito guardas em `aprovar_pedido`, 0054 Bloco E).
 *
 * RETENTA UMA VEZ em `23505`: a numeracao e carimbada sob o `unique` parcial
 * `uq_pedidos_numero` e duas aprovacoes simultaneas no mesmo espaco colidem.
 * UMA retentativa, nao um laco -- se a segunda tambem colidir, o erro sobe.
 * O `23505` de `uq_pedidos_oportunidade_viva` NAO se retenta -- ali a colisao
 * e legitima ("esta oportunidade ja tem pedido"), e os dois se distinguem
 * pelo NOME DA CONSTRAINT em `error.details`.
 */
export async function aprovarPedido(pedidoId: string): Promise<number> {
  const tentar = () => supabase.rpc('aprovar_pedido', { p_pedido: pedidoId });

  let { data, error } = await tentar();
  if (error && error.code === '23505' && !error.details?.includes('uq_pedidos_oportunidade_viva')) {
    ({ data, error } = await tentar());
  }
  if (error) throw error;
  return data ?? 0;
}

/** `supabase.rpc(...)` -- devolve quantas transacoes `cancelar_pedido` apagou (0054 Bloco F). */
export async function cancelarPedido(pedidoId: string): Promise<number> {
  const { data, error } = await supabase.rpc('cancelar_pedido', { p_pedido: pedidoId });
  if (error) throw error;
  return data ?? 0;
}

/**
 * `supabase.rpc(...)` -- o handoff (`5.7`). NENHUMA checagem de permissao do
 * lado do app: quem recusa e o banco (`abrir_projeto_do_pedido`, `security
 * definer`, 0055 Bloco F -- duas pernas de alcada, dono ou `aprovar_desconto`,
 * mais o alcance de setor). Devolve o id do projeto -- novo, ou o ja
 * existente no clique duplo (noop deliberado).
 */
export async function abrirProjetoDoPedido(pedidoId: string): Promise<string> {
  const { data, error } = await supabase.rpc('abrir_projeto_do_pedido', { p_pedido: pedidoId });
  if (error) throw error;
  return data;
}

/**
 * `supabase.rpc(...)` -- o caminho A da D1 (`6.1`). NENHUMA checagem de
 * permissao do lado do app: quem recusa e o banco (`posso_gerir_contrato` +
 * `v_pedido.status <> 'aprovado'`, `security definer`, 0057 Bloco F). Devolve
 * o id do contrato -- novo, ou o ja existente no clique duplo (noop
 * deliberado, mesma forma de `abrirProjetoDoPedido`).
 */
export async function criarContratoDoPedido(pedidoId: string): Promise<string> {
  const { data, error } = await supabase.rpc('criar_contrato_do_pedido', { p_pedido: pedidoId });
  if (error) throw error;
  return data;
}

export { ehTabelaAusente } from '../tabelaAusente';
