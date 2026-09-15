import { supabase } from '../supabase';
import { normalizarDocumento } from '../documento';
import type { DataHoraISO, UUID } from '../../types';

/**
 * Clientes -- a carteira da empresa (fase 1 de Comercial, 03/09/2026,
 * microprocesso `4.1`; migration 0052) mais o cadastro definitivo (fase 2 de
 * Vendas, microprocesso `5.5`, migration 0055: sete colunas de endereco e a
 * marca `tem_documento`, mais a tabela irma `cliente_documentos`) mais a
 * POLITICA fiscal do tomador (fase Fiscal, `4.5`, migration 0062: as tres
 * colunas `municipio_ibge`/`retencao_federal`/`iss_retido`). `documento` e
 * `tipo_pessoa` NAO entram em `Cliente` -- o documento tem porta propria
 * neste mesmo arquivo (`DocumentoDeCliente`/`lerDocumento`/`salvarDocumento`).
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
 *
 * ATENCAO: `tem_documento` e LIDA, nunca ESCRITA por este arquivo -- o banco
 * ja fecha as duas portas (revoke de coluna, 0055). Quem grava o CPF/CNPJ e
 * `salvarDocumento`, em `cliente_documentos`, NUNCA em `clientes`. Ler o
 * documento de um cliente pode voltar vazio legitimamente (a RLS recortou
 * porque quem le nao tem escopo `tudo`) -- isso NAO e erro, mesma familia do
 * estado "fora do seu alcance" de `PedidosDoEspaco.tsx:505-523`.
 */

export interface Cliente {
  id: UUID;
  espaco_id: UUID;
  nome: string;
  email: string | null;
  telefone: string | null;
  /** Diagnostico do cliente (`4.3`) em texto livre. */
  observacoes: string | null;
  /** `numero` e TEXTO, nao integer: "s/n" e "123-A" sao enderecos reais (0055). */
  logradouro: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  municipio: string | null;
  uf: string | null;
  cep: string | null;
  /** Marca mantida pelo gatilho `trg_cliente_documento_marca` -- lida, nunca escrita aqui. */
  tem_documento: boolean;
  /** Codigo IBGE de 7 digitos do municipio do TOMADOR (fase Fiscal, 0062) -- politica de ISS, nao endereco. Nulo e dado legitimo. */
  municipio_ibge: string | null;
  /** Politica de retencao federal deste tomador (0062). Nulo e LIDO COMO 'automatico' pelo coalesce da funcao de calculo -- nunca por default aqui. */
  retencao_federal: 'automatico' | 'nunca' | 'sempre' | null;
  /** Politica de ISS retido na fonte por este tomador (0062). Mesma doutrina do nulo de `retencao_federal`. */
  iss_retido: 'automatico' | 'nunca' | 'sempre' | null;
  criado_em: DataHoraISO;
}

/**
 * O que o formulario envia na CRIACAO. Campo omitido deixa o default do banco
 * valer (`null` nos opcionais). SEM `tem_documento`: ela e lida, nunca
 * escrita pelo app (0055).
 */
export interface EntradaDeCliente {
  nome: string;
  email?: string | null;
  telefone?: string | null;
  observacoes?: string | null;
  logradouro?: string | null;
  numero?: string | null;
  complemento?: string | null;
  bairro?: string | null;
  municipio?: string | null;
  uf?: string | null;
  cep?: string | null;
  municipio_ibge?: string | null;
  retencao_federal?: 'automatico' | 'nunca' | 'sempre' | null;
  iss_retido?: 'automatico' | 'nunca' | 'sempre' | null;
}

/**
 * O que o formulario envia na EDICAO. Omitir e UPDATE PARCIAL -- nao mexe
 * naquela coluna; passar `null` explicito APAGA o campo. A diferenca precisa
 * estar escrita (mesma armadilha documentada em `EntradaDeCargo`).
 */
export type AlteracaoDeCliente = Partial<EntradaDeCliente>;

// UMA STRING LITERAL SO, sem concatenacao com `+` -- mesmo motivo de
// `services/pedidos.ts:118-126`.
const COLUNAS =
  'id, espaco_id, nome, email, telefone, observacoes, logradouro, numero, complemento, bairro, municipio, uf, cep, tem_documento, municipio_ibge, retencao_federal, iss_retido, criado_em';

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

/**
 * Spread condicional: campo omitido deixa o banco decidir, em vez de gravar
 * `undefined` -- campo omitido NAO zera coluna (spec §9.5). `tem_documento`
 * fica de fora de proposito: nunca vai neste payload.
 */
function payload(entrada: AlteracaoDeCliente) {
  return {
    ...(entrada.nome !== undefined ? { nome: entrada.nome.trim() } : {}),
    ...(entrada.email !== undefined ? { email: entrada.email } : {}),
    ...(entrada.telefone !== undefined ? { telefone: entrada.telefone } : {}),
    ...(entrada.observacoes !== undefined ? { observacoes: entrada.observacoes } : {}),
    ...(entrada.logradouro !== undefined ? { logradouro: entrada.logradouro } : {}),
    ...(entrada.numero !== undefined ? { numero: entrada.numero } : {}),
    ...(entrada.complemento !== undefined ? { complemento: entrada.complemento } : {}),
    ...(entrada.bairro !== undefined ? { bairro: entrada.bairro } : {}),
    ...(entrada.municipio !== undefined ? { municipio: entrada.municipio } : {}),
    ...(entrada.uf !== undefined ? { uf: entrada.uf } : {}),
    ...(entrada.cep !== undefined ? { cep: entrada.cep } : {}),
    ...(entrada.municipio_ibge !== undefined ? { municipio_ibge: entrada.municipio_ibge } : {}),
    ...(entrada.retencao_federal !== undefined ? { retencao_federal: entrada.retencao_federal } : {}),
    ...(entrada.iss_retido !== undefined ? { iss_retido: entrada.iss_retido } : {}),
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

/** O que `cliente_documentos` guarda -- CPF/CNPJ ja normalizado pelo gatilho do banco. */
export interface DocumentoDeCliente {
  documento: string;
  tipo: 'cpf' | 'cnpj';
}

/**
 * `null` significa "nao vi nada" -- e isso cobre DOIS casos que a tela
 * distingue por `tem_documento` (`estadoDoDocumento`, `lib/vendas.ts`): o
 * cliente genuinamente nao tem documento cadastrado, OU tem e a RLS recortou
 * a leitura (so quem tem escopo `tudo` le `cliente_documentos`). Este arquivo
 * NAO decide qual e qual -- so devolve o que voltou.
 */
export async function lerDocumento(clienteId: UUID): Promise<DocumentoDeCliente | null> {
  const { data, error } = await supabase
    .from('cliente_documentos')
    .select('documento, tipo')
    .eq('cliente_id', clienteId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/**
 * Grava em `cliente_documentos` pela RPC `gravar_documento_de_cliente` (0062,
 * §4.5, decisao de 08/09) -- NUNCA MAIS por upsert direto na tabela. MEDIDO
 * no caso 36 (T3): pela via direta do PostgREST, quem tem `gerir_clientes` e
 * NAO TEM escopo `tudo` CRIA documento e NAO SUBSTITUI -- comando que LE
 * coluna (o `where`, o `returning`, o `on conflict`) exige `select`, e
 * `cliente_documentos_select` exige escopo `tudo`: um `update`/`upsert` sem
 * esse alcance afeta ZERO linhas ou e recusado. A RPC enxerga a linha por
 * dentro (`security definer`) e resolve o caso de SUBSTITUIR que o modo
 * cego precisa.
 *
 * `espacoId` NAO entra mais como parametro -- a funcao o DERIVA do cliente;
 * mandar o espaco daqui reabriria o buraco que a spec fechou (parametro de
 * espaco numa funcao que ignora RLS abre a porta para gravar no espaco alheio).
 * `Promise<void>`: o valor NUNCA volta a quem chamou (`returns void` na RPC).
 * Quem quiser reler usa `lerDocumento`, que devolve o documento ja
 * NORMALIZADO PELO GATILHO da 0055 -- nao necessariamente o texto que esta
 * funcao mandou. Normaliza com `normalizarDocumento` antes de enviar; o
 * banco normaliza de novo no gatilho `cliente_documento_valido`, e e a dele
 * que vale.
 */
export async function salvarDocumento(
  clienteId: UUID,
  documento: string,
  tipo: DocumentoDeCliente['tipo'],
): Promise<void> {
  const { error } = await supabase.rpc('gravar_documento_de_cliente', {
    p_cliente: clienteId,
    p_documento: normalizarDocumento(documento),
    p_tipo: tipo,
  });
  if (error) throw error;
}

export async function apagarDocumento(clienteId: UUID): Promise<void> {
  const { error } = await supabase.from('cliente_documentos').delete().eq('cliente_id', clienteId);
  if (error) throw error;
}

export interface ContatoDeCliente {
  id: UUID;
  cliente_id: UUID;
  nome: string;
  email: string | null;
  telefone: string | null;
  cargo: string | null;
  principal: boolean;
  ativo: boolean;
}

const COLUNAS_CONTATO = 'id, cliente_id, nome, email, telefone, cargo, principal, ativo';

/** Contatos do cliente (`8.1`, 0064). Inativar, nunca apagar -- não há `delete` aqui de propósito. */
export async function listarContatos(clienteId: UUID): Promise<ContatoDeCliente[]> {
  const { data, error } = await supabase
    .from('cliente_contatos').select(COLUNAS_CONTATO)
    .eq('cliente_id', clienteId).order('principal', { ascending: false }).order('nome');
  if (error) throw error;
  return data ?? [];
}

export async function criarContato(
  espacoId: UUID, clienteId: UUID, e: Omit<ContatoDeCliente, 'id' | 'cliente_id' | 'ativo'>,
): Promise<ContatoDeCliente> {
  const { data, error } = await supabase
    .from('cliente_contatos')
    .insert({
      espaco_id: espacoId, cliente_id: clienteId, nome: e.nome, email: e.email, telefone: e.telefone,
      cargo: e.cargo, principal: e.principal,
    })
    .select(COLUNAS_CONTATO).single();
  if (error) throw error;
  return data;
}

/** RLS FILTRA no update: sem `gerir_clientes` volta ZERO linhas e sucesso -- por isso o `.single()`, que transforma o silêncio em erro. */
export async function atualizarContato(id: UUID, a: Partial<Omit<ContatoDeCliente, 'id' | 'cliente_id'>>): Promise<ContatoDeCliente> {
  const { data, error } = await supabase.from('cliente_contatos').update(a).eq('id', id).select(COLUNAS_CONTATO).single();
  if (error) throw error;
  return data;
}
