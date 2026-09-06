import { supabase } from '../supabase';
import type { StatusContrato } from '../contratos';
import type { DataHoraISO, DataISO, UUID } from '../../types';

/**
 * Contratos -- o ciclo de vida do compromisso (setor 6 do mapa, fase 1,
 * migration 0057). Microprocessos `6.1` geracao (pelos DOIS caminhos), `6.2`
 * analise e aprovacao, `6.3` assinatura sem provedor, `6.4` vigencia e SLA,
 * `6.7` encerramento e rescisao.
 *
 * -- Quem pode escrever --------------------------------------------------
 * Ler e de qualquer membro do espaco (`contratos_select`); criar o caminho
 * AVULSO e de quem tem `gerir_contratos` no alcance do setor
 * (`contratos_insert`); editar o rascunho e a mesma alcada
 * (`contratos_update`, que tambem e a UNICA porta client-side para "enviar
 * para analise"); apagar so alcanca rascunho NUNCA analisado
 * (`contratos_delete`). A trilha (`parecer`, `analisado_*`, `aprovado_*`,
 * `vigente_desde`, `encerrado_*`, `aviso_encerramento_*`) NAO tem grant de
 * coluna nenhum -- so as cinco RPCs `security definer` desta migration
 * escrevem ali. Este arquivo NAO confere nada disso do lado do app, de
 * proposito: quem decide e o banco, e um `if` daqui so duplicaria a regra num
 * lugar que o atacante controla -- mesmo principio de `services/projetos.ts`.
 *
 * `criar_contrato_do_pedido` (o caminho A) mora em `services/pedidos.ts`
 * (T4) -- e ela quem cria o pedido, nao este arquivo.
 */

export interface Contrato {
  id: UUID;
  espaco_id: UUID;
  /** Nulo em rascunho/em analise; carimbado por `analisarContrato` na aprovacao. */
  numero: number | null;
  cliente_id: UUID;
  /** Nulo = contrato avulso (caminho B). Nao-nulo = nasceu de um pedido aprovado (caminho A). */
  pedido_id: UUID | null;
  setor_id: UUID | null;
  titulo: string;
  objeto: string | null;
  status: StatusContrato;
  /** O valor de CADA COBRANCA, nao o total do contrato -- o total e a fase 2 (plano de cobranca). */
  valor_periodo: number;
  periodicidade: Periodicidade;
  dia_vencimento: number;
  data_inicio: DataISO;
  data_fim: DataISO | null;
  renovacao_automatica: boolean;
  aviso_dias: number;
  sla_horas: number | null;
  indice_reajuste: string | null;
  parecer: string | null;
  analisado_por: UUID | null;
  analisado_em: DataHoraISO | null;
  aprovado_por: UUID | null;
  aprovado_em: DataHoraISO | null;
  /** Desde quando o contrato vigora DE FATO -- pode ficar no futuro. Divida 163. */
  vigente_desde: DataISO | null;
  encerrado_por: UUID | null;
  encerrado_em: DataISO | null;
  motivo_encerramento: MotivoDeEncerramento | null;
  obrigacoes_sobreviventes: string | null;
  /** A INTENCAO de encerrar numa data futura -- nao muda `status` nem `encerrado_em`. */
  aviso_encerramento_em: DataISO | null;
  aviso_encerramento_motivo: MotivoDeEncerramento | null;
  aviso_encerramento_obrigacoes: string | null;
  aviso_encerramento_por: UUID | null;
  criado_por: UUID | null;
  criado_em: DataHoraISO;
  /** Join do PostgREST via `fk_contrato_cliente`. `null` e borda defensiva -- `cliente_id` e `not null`. */
  cliente: { nome: string } | null;
  /** Join do PostgREST via `fk_contrato_setor`. `null` e estado legitimo (autor sem setor). */
  setor: { nome: string } | null;
}

export type Periodicidade = 'unica' | 'mensal' | 'trimestral' | 'semestral' | 'anual';
export type MotivoDeEncerramento = 'vencimento' | 'rescisao' | 'distrato';
export type ParteDeAssinatura = 'empresa' | 'cliente';
export type ViaDeAssinatura = 'presencial' | 'email' | 'whatsapp' | 'correios' | 'outro';

/**
 * Uma linha de `contrato_assinaturas` (§4.5) -- SELADA, só leitura pelo app
 * (`contrato_assinaturas_select`); quem escreve é sempre
 * `registrar_assinatura_de_contrato`. `arquivo_path` fica nulo até o gate do
 * Storage abrir (dívida 143) -- a ficha mostra "documento não anexado".
 */
export interface Assinatura {
  parte: ParteDeAssinatura;
  nome_signatario: string;
  via: ViaDeAssinatura;
  assinado_em: DataHoraISO;
  arquivo_path: string | null;
  observacao: string | null;
}

/** O recorte da lista (D3, §8.5): "em andamento" e o default, com selo pro aviso. */
export type FiltroDeContrato = 'andamento' | 'encerrados' | 'todos';

/**
 * O que o formulario envia na criacao do caminho AVULSO. Campo omitido deixa
 * o DEFAULT DO BANCO valer (`0`/`'unica'`/`10`/hoje/`false`/`90`/`null`, ver
 * migration 0057 Bloco B). `status` fica de fora de proposito -- a policy
 * `contratos_insert` so aceita `'rascunho'`, e mandar qualquer outro valor e
 * `42501`, nunca um caminho que esta tela deveria oferecer.
 */
export interface EntradaDeContrato {
  cliente_id: UUID;
  titulo: string;
  setor_id?: UUID | null;
  objeto?: string | null;
  valor_periodo?: number;
  periodicidade?: Periodicidade;
  dia_vencimento?: number;
  data_inicio?: DataISO;
  data_fim?: DataISO | null;
  renovacao_automatica?: boolean;
  aviso_dias?: number;
  sla_horas?: number | null;
  indice_reajuste?: string | null;
}

/**
 * O que o formulario envia na edicao do rascunho. `status` ENTRA de
 * proposito -- e a UNICA forma de o cliente executar "enviar para analise"
 * sem uma sexta RPC (a policy `contratos_update` e quem contem a transicao,
 * nao o tipo). Update parcial -- campo omitido nao mexe na coluna; `null`
 * explicito APAGA o campo (mesma doutrina de `EntradaDeProjeto`).
 */
export interface AlteracaoDeContrato {
  cliente_id?: UUID;
  setor_id?: UUID | null;
  titulo?: string;
  objeto?: string | null;
  status?: StatusContrato;
  valor_periodo?: number;
  periodicidade?: Periodicidade;
  dia_vencimento?: number;
  data_inicio?: DataISO;
  data_fim?: DataISO | null;
  renovacao_automatica?: boolean;
  aviso_dias?: number;
  sla_horas?: number | null;
  indice_reajuste?: string | null;
}

const STATUS_POR_FILTRO: Record<FiltroDeContrato, readonly StatusContrato[] | null> = {
  andamento: ['rascunho', 'em_analise', 'aprovado', 'vigente'],
  encerrados: ['encerrado', 'cancelado'],
  todos: null,
};

// UMA STRING LITERAL SO, sem concatenacao com `+` -- mesmo motivo de
// `services/pedidos.ts:126-134`.
const COLUNAS =
  'id, espaco_id, numero, cliente_id, pedido_id, setor_id, titulo, objeto, status, valor_periodo, periodicidade, dia_vencimento, data_inicio, data_fim, renovacao_automatica, aviso_dias, sla_horas, indice_reajuste, parecer, analisado_por, analisado_em, aprovado_por, aprovado_em, vigente_desde, encerrado_por, encerrado_em, motivo_encerramento, obrigacoes_sobreviventes, aviso_encerramento_em, aviso_encerramento_motivo, aviso_encerramento_obrigacoes, aviso_encerramento_por, criado_por, criado_em, cliente:clientes(nome), setor:setores(nome)';

/**
 * Mais recente primeiro. O recorte e SO por `status` (§8.5, D3) -- um
 * contrato com aviso de encerramento continua em "em andamento", com selo;
 * se este filtro ganhasse um `or` com data, a lista e a contagem divergiriam.
 */
export async function listarContratos(espacoId: UUID, situacao: FiltroDeContrato): Promise<Contrato[]> {
  let query = supabase
    .from('contratos')
    .select(COLUNAS)
    .eq('espaco_id', espacoId)
    .order('criado_em', { ascending: false });

  const statusDoFiltro = STATUS_POR_FILTRO[situacao];
  if (statusDoFiltro) query = query.in('status', statusDoFiltro);

  const { data, error } = await query;
  if (error) throw error;
  return data ?? [];
}

/** Spread condicional: campo omitido deixa o banco decidir, em vez de gravar `undefined`. */
function payloadDeContrato(entrada: EntradaDeContrato) {
  return {
    cliente_id: entrada.cliente_id,
    titulo: entrada.titulo.trim(),
    ...(entrada.setor_id !== undefined ? { setor_id: entrada.setor_id } : {}),
    ...(entrada.objeto !== undefined ? { objeto: entrada.objeto } : {}),
    ...(entrada.valor_periodo !== undefined ? { valor_periodo: entrada.valor_periodo } : {}),
    ...(entrada.periodicidade !== undefined ? { periodicidade: entrada.periodicidade } : {}),
    ...(entrada.dia_vencimento !== undefined ? { dia_vencimento: entrada.dia_vencimento } : {}),
    ...(entrada.data_inicio !== undefined ? { data_inicio: entrada.data_inicio } : {}),
    ...(entrada.data_fim !== undefined ? { data_fim: entrada.data_fim } : {}),
    ...(entrada.renovacao_automatica !== undefined
      ? { renovacao_automatica: entrada.renovacao_automatica }
      : {}),
    ...(entrada.aviso_dias !== undefined ? { aviso_dias: entrada.aviso_dias } : {}),
    ...(entrada.sla_horas !== undefined ? { sla_horas: entrada.sla_horas } : {}),
    ...(entrada.indice_reajuste !== undefined ? { indice_reajuste: entrada.indice_reajuste } : {}),
  };
}

/** Nasce SEMPRE `'rascunho'` -- e a policy `contratos_insert` quem garante isso, nao este arquivo. */
export async function criarContrato(espacoId: UUID, entrada: EntradaDeContrato): Promise<Contrato> {
  const { data, error } = await supabase
    .from('contratos')
    .insert({ espaco_id: espacoId, ...payloadDeContrato(entrada) })
    .select(COLUNAS)
    .single();
  if (error) throw error;
  return data;
}

/**
 * `atualizarContrato` so manda as QUATORZE colunas do `grant update` da 0057
 * -- mandar `numero` ou `aprovado_por` devolveria `42501` do grant, nao da
 * policy, e o erro pareceria da tela quando e do usuario tentando algo que a
 * tela nunca ofereceu.
 *
 * O `espaco_id` nao entra no `.eq()` porque a policy de UPDATE ja recorta por
 * espaco. Zero linhas vira `PGRST116` pelo `.single()`, e o `throw` propaga.
 */
export async function atualizarContrato(contratoId: UUID, alteracao: AlteracaoDeContrato): Promise<Contrato> {
  const payload: AlteracaoDeContrato = { ...alteracao };
  if (payload.titulo !== undefined) payload.titulo = payload.titulo.trim();

  const { data, error } = await supabase
    .from('contratos')
    .update(payload)
    .eq('id', contratoId)
    .select(COLUNAS)
    .single();
  if (error) throw error;
  return data;
}

/**
 * `.select('id')` NAO e decorativo: sem ele, um DELETE que a policy recusa
 * (nao-rascunho, ou rascunho ja analisado) afeta ZERO linhas e o PostgREST
 * devolve `error: null` -- sucesso mudo. Mesma forma de `apagarProjeto`.
 */
export async function apagarContrato(contratoId: UUID): Promise<void> {
  const { data, error } = await supabase.from('contratos').delete().eq('id', contratoId).select('id');
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error('Você não tem permissão para apagar este contrato, ou ele já não existe mais.');
  }
}

/**
 * As DUAS linhas fixas (empresa/cliente) da seção 3 da ficha (T8). Tabela
 * SELADA -- só `select` -- então este é um `.from(...)`, nunca uma RPC. Mais
 * recente primeiro é irrelevante aqui (no máximo duas linhas, uma por parte,
 * pela PK); a ordem não importa porque o consumo é sempre por `parte`.
 */
export async function listarAssinaturasDoContrato(contratoId: UUID): Promise<Assinatura[]> {
  const { data, error } = await supabase
    .from('contrato_assinaturas')
    .select('parte, nome_signatario, via, assinado_em, arquivo_path, observacao')
    .eq('contrato_id', contratoId);
  if (error) throw error;
  return data ?? [];
}

/**
 * `supabase.rpc(...)` -- NENHUMA checagem de permissao do lado do app; quem
 * recusa e o banco (`posso_gerir_contrato`, `security definer`, 0057 Bloco F).
 *
 * RETENTA UMA VEZ em `23505` de `uq_contratos_numero`: o numero e carimbado
 * sob unique parcial por espaco, e duas aprovacoes simultaneas colidem --
 * molde literal de `aprovarPedido` (`services/pedidos.ts`, 0054:133-135).
 */
export async function analisarContrato(contratoId: UUID, aprovado: boolean, parecer: string): Promise<void> {
  const tentar = () =>
    supabase.rpc('analisar_contrato', { p_contrato: contratoId, p_aprovado: aprovado, p_parecer: parecer });

  let { error } = await tentar();
  if (error && error.code === '23505' && error.details?.includes('uq_contratos_numero')) {
    ({ error } = await tentar());
  }
  if (error) throw error;
}

/**
 * `supabase.rpc(...)` -- registra a assinatura de UMA parte (`6.3`, D2 sem
 * provedor). Devolve o `status` RESULTANTE do contrato (vira `'vigente'`
 * quando as duas partes ja assinaram).
 */
export async function registrarAssinatura(
  contratoId: UUID,
  parte: ParteDeAssinatura,
  nome: string,
  via: ViaDeAssinatura,
  assinadoEm: DataHoraISO,
  arquivo: string | null,
  observacao: string | null,
): Promise<StatusContrato> {
  const { data, error } = await supabase.rpc('registrar_assinatura_de_contrato', {
    p_contrato: contratoId,
    p_parte: parte,
    p_nome: nome,
    p_via: via,
    p_assinado_em: assinadoEm,
    p_arquivo: arquivo,
    p_observacao: observacao,
  });
  if (error) throw error;
  return data;
}

/**
 * `supabase.rpc(...)` -- registra a INTENCAO de encerrar numa data futura
 * (`6.7`, o aviso). Manda os QUATRO parametros nomeados, sempre -- nenhum tem
 * `default` no banco, e o PostgREST resolve a sobrecarga pelo conjunto de
 * nomes que o corpo traz.
 */
export async function programarEncerramento(
  contratoId: UUID,
  motivo: MotivoDeEncerramento,
  data: DataISO,
  obrigacoes: string | null,
): Promise<void> {
  const { error } = await supabase.rpc('programar_encerramento', {
    p_contrato: contratoId,
    p_motivo: motivo,
    p_data: data,
    p_obrigacoes: obrigacoes,
  });
  if (error) throw error;
}

/**
 * 🔴 A UNICA chamadora que manda `p_data: null` -- e por isso ela e uma
 * FUNCAO PROPRIA, nao um parametro opcional de `programarEncerramento`
 * (divida 168). Manda os QUATRO parametros nomeados: `p_motivo` e
 * `p_obrigacoes` vao nulos e sao ignorados de proposito -- no modo de
 * desfazer, `p_data is null` e o PRIMEIRO `if` da guarda 6 de
 * `programar_encerramento`, e ela limpa as quatro colunas
 * `aviso_encerramento_*` e retorna antes de olhar motivo e obrigacoes.
 * Omitir alguma chave (ou mandar so `p_data`) devolve `PGRST202` -- erro de
 * FUNCAO AUSENTE, que `ehTabelaAusente` traduziria como "area nao publicada",
 * escondendo o defeito.
 */
export async function desfazerAvisoDeEncerramento(contratoId: UUID): Promise<void> {
  const { error } = await supabase.rpc('programar_encerramento', {
    p_contrato: contratoId,
    p_motivo: null,
    p_data: null,
    p_obrigacoes: null,
  });
  if (error) throw error;
}

/**
 * `supabase.rpc(...)` -- o DESFECHO (`6.7`, D3): grava `'encerrado'` quando o
 * contrato ja vigorou e `'cancelado'` quando nunca vigorou -- a distincao e
 * do dominio, feita pelo banco (`v_ja_vigorou`), nunca por este arquivo.
 */
export async function encerrarContrato(
  contratoId: UUID,
  motivo: MotivoDeEncerramento,
  data: DataISO,
  obrigacoes: string | null,
): Promise<void> {
  const { error } = await supabase.rpc('encerrar_contrato', {
    p_contrato: contratoId,
    p_motivo: motivo,
    p_data: data,
    p_obrigacoes: obrigacoes,
  });
  if (error) throw error;
}

/**
 * A tabela de textos fixos do `22023` (`invalid_parameter_value`) que as
 * cinco RPCs desta fase levantam via `raise exception '%', <constante>`
 * (doutrina do nulo, §4.7.0 da spec) -- a mensagem que a migration 0057
 * escreve (por `U&'...'`) JA E a frase do dominio; esta tabela e o
 * WHITELIST que garante que só uma mensagem CONHECIDA sai como texto de
 * usuario, nunca uma sobra de guarda futura sem tradutor combinado.
 *
 * As chaves sao os literais EXATOS das constantes `c_*` da migration 0057
 * (Bloco F) -- ver `analisar_contrato`, `registrar_assinatura_de_contrato`,
 * `programar_encerramento` e `encerrar_contrato`.
 */
const TEXTOS_22023: Record<string, string> = {
  'a análise precisa de parecer': 'A análise precisa de um parecer.',
  'a análise precisa dizer se aprova ou devolve': 'Diga se o contrato foi aprovado ou devolvido.',
  'a assinatura precisa dizer qual parte assinou': 'Diga qual parte assinou — empresa ou cliente.',
  'a assinatura precisa de quem assinou': 'Informe quem assinou.',
  'a assinatura precisa da via': 'Informe por qual via a assinatura aconteceu.',
  'a assinatura precisa da data do ato': 'Informe a data da assinatura.',
  'o encerramento precisa de motivo': 'Informe o motivo do encerramento.',
  'motivo de encerramento inválido': 'Motivo de encerramento inválido.',
  'um contrato que nunca vigorou não pode encerrar por vencimento':
    'Um contrato que nunca vigorou não pode encerrar por vencimento.',
  'o encerramento precisa de data': 'Informe a data do encerramento.',
  'não existe encerramento datado no futuro': 'Não é possível encerrar com uma data no futuro.',
  'a data do encerramento é anterior ao início do compromisso':
    'A data do encerramento é anterior ao início do contrato.',
  'para encerrar hoje, use Encerrar; o aviso é para uma data futura':
    'Para encerrar hoje, use "Encerrar" — o aviso é para uma data futura.',
};

/**
 * Traduz o erro de uma chamada desta fase para o que a tela mostra.
 *
 * `22023` -- a tabela de textos fixos acima, chave pelo `message` cru que a
 * RPC levanta.
 * `23001` -- `fk_contrato_cliente` (`on delete restrict`, 0057 Bloco C):
 * apagar um cliente com historico contratual. NAO e `23503` (essa e a
 * violacao de um FK `no action` postergado, nao `restrict`) -- mesma
 * distincao de `fk_oportunidade_cliente` em `onboarding.ts`.
 * Demais codigos: devolve a mensagem crua (ja escrita para o usuario pelas
 * RPCs desta migration) ou um texto generico quando ela vier vazia.
 */
export function traduzirErroDeContrato(erro: unknown): string {
  const codigo =
    typeof erro === 'object' && erro !== null && 'code' in erro
      ? String((erro as { code: unknown }).code ?? '')
      : '';
  const bruta =
    typeof erro === 'object' && erro !== null && 'message' in erro
      ? String((erro as { message: unknown }).message ?? '')
      : '';

  if (codigo === '22023') {
    return TEXTOS_22023[bruta] ?? 'Não foi possível salvar: verifique os dados informados.';
  }
  if (codigo === '23001' && bruta.includes('fk_contrato_cliente')) {
    return 'Este cliente tem contratos e não pode ser removido.';
  }
  if (bruta.trim() !== '') return bruta;
  return 'Não foi possível salvar agora. Tente de novo.';
}

export { ehTabelaAusente } from '../tabelaAusente';
