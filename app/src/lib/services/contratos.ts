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
  /** O pacote de horas (`8.6`, migration 0064) -- só muda por aditivo de escopo. Franquia nula = sem pacote. */
  politica_sla_id: UUID | null;
  horas_franquia_periodo: number | null;
  saldo_teto_percentual: number | null;
  saldo_validade_periodos: number | null;
  valor_hora_excedente: number | null;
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
  /*
   *  ANEXO 2 da Task 11 (fase Hierarquia, 22/09): o embed `cliente:clientes(nome)`
   * SAIU daqui. Embed e leitura SEPARADA sob a RLS de quem chama, e desde a 0071
   * `clientes_select` exige `ver_comercial` -- para um cargo deste modulo sem
   * aquele verbo o embed voltaria `null` e o nome sumiria da lista, em silencio.
   * A tela resolve o nome pela view `clientes_para_escolha`
   * (`useNomesDeClientes`, `lib/hooks/useEscolhas.ts`).
   */
  /** Join do PostgREST via `fk_contrato_setor`. `null` e estado legitimo (autor sem setor). */
  setor: { nome: string } | null;
  /**
   * 🔴 O `count` EMBUTIDO de `contrato_cobrancas` (fase 2, §9.5) -- o insumo
   * do selo "sem plano" da lista. O PostgREST devolve `count` embutido como
   * ARRAY, NUNCA como objeto: `[{ count: 12 }]`, e num contrato sem cobranca
   * nenhuma `[{ count: 0 }]`. Tipar como objeto deixa o `tsc` verde e
   * `.count` sai `undefined` -- a leitura certa e
   * `contrato.cobrancas[0]?.count ?? 0`. Nao traz as linhas (nao cabe o
   * dinheiro de `valor` numa lista de 300 itens -- divida 157, §9.5).
   */
  cobrancas: { count: number }[];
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
  /** O pacote de horas (`8.6`, 0064) -- normalmente só o aditivo de escopo o define; a coluna tem grant de `insert` mesmo assim. */
  politica_sla_id?: UUID | null;
  horas_franquia_periodo?: number | null;
  saldo_teto_percentual?: number | null;
  saldo_validade_periodos?: number | null;
  valor_hora_excedente?: number | null;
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
  /** O pacote de horas (`8.6`, 0064) -- ver `EntradaDeContrato`. */
  politica_sla_id?: UUID | null;
  horas_franquia_periodo?: number | null;
  saldo_teto_percentual?: number | null;
  saldo_validade_periodos?: number | null;
  valor_hora_excedente?: number | null;
}

const STATUS_POR_FILTRO: Record<FiltroDeContrato, readonly StatusContrato[] | null> = {
  andamento: ['rascunho', 'em_analise', 'aprovado', 'vigente'],
  encerrados: ['encerrado', 'cancelado'],
  todos: null,
};

// UMA STRING LITERAL SO, sem concatenacao com `+` -- mesmo motivo de
// `services/pedidos.ts:126-134`. USADA PELAS TRES CONSULTAS deste arquivo
// (`listarContratos`, `criarContrato`, `atualizarContrato`) -- o `count`
// embutido de `contrato_cobrancas` passa a existir tambem no retorno das duas
// mutacoes, de graca. `cobrancas:contrato_cobrancas(count)` NAO traz linha
// nenhuma (fase 2, §9.5) -- so a contagem, que e o que cabe numa lista de 300
// itens sem trafegar o dinheiro de `valor` (divida 157).
const COLUNAS =
  'id, espaco_id, numero, cliente_id, pedido_id, setor_id, titulo, objeto, status, valor_periodo, periodicidade, dia_vencimento, data_inicio, data_fim, renovacao_automatica, aviso_dias, sla_horas, indice_reajuste, politica_sla_id, horas_franquia_periodo, saldo_teto_percentual, saldo_validade_periodos, valor_hora_excedente, parecer, analisado_por, analisado_em, aprovado_por, aprovado_em, vigente_desde, encerrado_por, encerrado_em, motivo_encerramento, obrigacoes_sobreviventes, aviso_encerramento_em, aviso_encerramento_motivo, aviso_encerramento_obrigacoes, aviso_encerramento_por, criado_por, criado_em, setor:setores(nome), cobrancas:contrato_cobrancas(count)';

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
    ...(entrada.politica_sla_id !== undefined ? { politica_sla_id: entrada.politica_sla_id } : {}),
    ...(entrada.horas_franquia_periodo !== undefined
      ? { horas_franquia_periodo: entrada.horas_franquia_periodo }
      : {}),
    ...(entrada.saldo_teto_percentual !== undefined
      ? { saldo_teto_percentual: entrada.saldo_teto_percentual }
      : {}),
    ...(entrada.saldo_validade_periodos !== undefined
      ? { saldo_validade_periodos: entrada.saldo_validade_periodos }
      : {}),
    ...(entrada.valor_hora_excedente !== undefined
      ? { valor_hora_excedente: entrada.valor_hora_excedente }
      : {}),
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

export type TipoDeAditivo = 'reajuste' | 'valor' | 'prazo' | 'escopo';

/**
 * Uma linha de `contrato_aditivos` (fase 2, §5.1) -- SELADA, so a RPC
 * `registrar_aditivo_de_contrato` escreve. NAO ha `contrato_id` nem `id`
 * aqui: quem chama `listarAditivos` ja sabe o `contratoId`, e a PK e
 * composta -- a CHAVE DE LISTA DO REACT E `${contrato_id}-${numero}`, montada
 * pelo chamador (dividia com o valor que ja tem em maos).
 */
export interface Aditivo {
  numero: number;
  tipo: TipoDeAditivo;
  /** SO em 'reajuste'. */
  percentual: number | null;
  valor_anterior: number;
  valor_novo: number;
  data_fim_anterior: DataISO | null;
  data_fim_nova: DataISO | null;
  vigencia: DataISO;
  indice: string | null;
  observacao: string | null;
  registrado_por: UUID | null;
  registrado_em: DataHoraISO;
}

/**
 * Uma linha de `contrato_cobrancas` (fase 2, §5.2) -- SELADA, so
 * `gerar_plano_de_cobranca` e `encerrar_contrato` escrevem. `cancelada_em` e
 * `faturada_em` sao o que as puras (`cobrancasAtingidasPor`,
 * `totalPrevistoDoContrato`, `lib/contratos.ts`) usam para recortar a lista --
 * NAO ha `contrato_id` aqui pelo mesmo motivo de `Aditivo`.
 */
export interface Cobranca {
  id: UUID;
  numero: number;
  competencia: DataISO;
  vencimento: DataISO;
  valor: number;
  cancelada_em: DataHoraISO | null;
  faturada_em: DataHoraISO | null;
}

/**
 * O pacote de horas por aditivo de ESCOPO (`8.6`, 0064) -- os cinco
 * parâmetros do bloco novo de `registrar_aditivo_de_contrato`. `null` é o
 * modo de desfazer o teto de saldo (0 = não acumula).
 */
export interface PacoteDeHoras {
  politica_sla_id: UUID | null;
  horas_franquia_periodo: number | null;
  saldo_teto_percentual: number | null;
  saldo_validade_periodos: number | null;
  valor_hora_excedente: number | null;
}

/** O que a tela envia para `registrarAditivo` -- os oito parametros da RPC, menos `p_contrato`, mais o pacote (0064). */
export interface EntradaDeAditivo {
  tipo: TipoDeAditivo;
  percentual?: number | null;
  valor_novo?: number | null;
  data_fim_nova?: DataISO | null;
  vigencia: DataISO;
  indice?: string | null;
  observacao?: string | null;
  /** SÓ em aditivo de tipo `'escopo'` (guarda 10) -- omitido/nulo não mexe no pacote. */
  pacote?: PacoteDeHoras | null;
}

/**
 * Os aditivos de UM contrato (`6.5`), mais antigo primeiro -- e a ordem
 * natural de "1o aditivo, 2o aditivo" na ficha. Colunas NOMEADAS, nunca `*`
 * (fase 1, §9.5).
 */
export async function listarAditivos(contratoId: UUID): Promise<Aditivo[]> {
  const { data, error } = await supabase
    .from('contrato_aditivos')
    .select(
      'numero, tipo, percentual, valor_anterior, valor_novo, data_fim_anterior, data_fim_nova, vigencia, indice, observacao, registrado_por, registrado_em',
    )
    .eq('contrato_id', contratoId)
    .order('numero', { ascending: true });
  if (error) throw error;
  return data ?? [];
}

/**
 * O plano de cobranca de UM contrato (`6.6`), competencia mais antiga
 * primeiro -- a ordem em que a tabela da secao 5 mostra. Colunas NOMEADAS,
 * nunca `*` -- `cancelada_por` e `gerada_por`/`gerada_em` nao tem consumidor
 * nesta tela (divida 157).
 */
export async function listarCobrancas(contratoId: UUID): Promise<Cobranca[]> {
  const { data, error } = await supabase
    .from('contrato_cobrancas')
    .select('id, numero, competencia, vencimento, valor, cancelada_em, faturada_em')
    .eq('contrato_id', contratoId)
    .order('competencia', { ascending: true });
  if (error) throw error;
  return data ?? [];
}

/**
 * `supabase.rpc(...)` -- registra um aditivo (`6.5`) e aplica o efeito NO
 * ATO. Devolve o NUMERO do aditivo criado. SEM update otimista (mostrar
 * "aditivo registrado" e reverter depois que o banco recusou por alcada seria
 * mentir sobre autorizacao -- mesma regra das RPCs da fase 1).
 */
export async function registrarAditivo(contratoId: UUID, entrada: EntradaDeAditivo): Promise<number> {
  const pacote = entrada.pacote ?? null;
  const { data, error } = await supabase.rpc('registrar_aditivo_de_contrato', {
    p_contrato: contratoId,
    p_tipo: entrada.tipo,
    p_percentual: entrada.percentual ?? null,
    p_valor_novo: entrada.valor_novo ?? null,
    p_data_fim_nova: entrada.data_fim_nova ?? null,
    p_vigencia: entrada.vigencia,
    p_indice: entrada.indice ?? null,
    p_observacao: entrada.observacao ?? null,
    // 🔴 SÓ COM PACOTE: sem ele o corpo é o de antes da 0064 (degradação).
    ...(pacote === null
      ? {}
      : {
          p_politica_sla: pacote.politica_sla_id,
          p_horas_franquia_periodo: pacote.horas_franquia_periodo,
          p_saldo_teto_percentual: pacote.saldo_teto_percentual,
          p_saldo_validade_periodos: pacote.saldo_validade_periodos,
          p_valor_hora_excedente: pacote.valor_hora_excedente,
        }),
  });
  if (error) throw error;
  return data;
}

/**
 * `supabase.rpc(...)` -- gera o plano de cobranca (`6.6`). Regerar CANCELA as
 * vivas nao faturadas e recria (B6). Devolve QUANTAS cobrancas foram geradas
 * (teto de 120, divida 170). SEM update otimista, mesma razao de
 * `registrarAditivo`.
 */
export async function gerarPlanoDeCobranca(contratoId: UUID, primeiraCompetencia: DataISO): Promise<number> {
  const { data, error } = await supabase.rpc('gerar_plano_de_cobranca', {
    p_contrato: contratoId,
    p_primeira_competencia: primeiraCompetencia,
  });
  if (error) throw error;
  return data;
}

/** O insumo do aviso da dupla contagem (divida 173, §9.2) -- ver `resumoDoPedidoDeOrigem`. */
export interface ResumoDePedido {
  numero: number;
  parcelas: readonly { valor: number }[];
}

/**
 * O resumo do pedido de origem de um contrato do caminho A (`criar_contrato_do_pedido`).
 * UMA consulta, colunas NOMEADAS (so `valor` das parcelas -- `vencimento`,
 * `dias` e `transacao_id` nao tem consumidor aqui, divida 157).
 * `maybeSingle`, NAO `single` -- pedido apagado e estado legitimo, e `single`
 * levantaria `PGRST116` numa tela que so queria avisar. A SOMA NAO E FEITA
 * AQUI -- quem soma (em centavos inteiros) e quem monta o aviso, no mesmo
 * molde do aviso de B13.
 *
 * ⚠️ `as ResumoDePedido | null`: `pedidos.numero` e `number | null` no schema
 * (nulo em rascunho, carimbado por `aprovarPedido`), mas um contrato do
 * caminho A so nasce de `criar_contrato_do_pedido`, que so aceita pedido JA
 * aprovado -- `numero` e sempre carimbado no pedido que chega aqui. Erro
 * literal do `tsc` sem o cast: "Type 'number | null' is not assignable to
 * type 'number'."
 */
export async function resumoDoPedidoDeOrigem(pedidoId: UUID): Promise<ResumoDePedido | null> {
  const { data, error } = await supabase
    .from('pedidos')
    .select('numero, parcelas:pedido_parcelas(valor)')
    .eq('id', pedidoId)
    .maybeSingle();
  if (error) throw error;
  return data as ResumoDePedido | null;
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
 * Devolve o NUMERO de cobrancas canceladas (0058, Bloco F v2).
 */
export async function encerrarContrato(
  contratoId: UUID,
  motivo: MotivoDeEncerramento,
  data: DataISO,
  obrigacoes: string | null,
): Promise<number> {
  const { data: canceladas, error } = await supabase.rpc('encerrar_contrato', {
    p_contrato: contratoId,
    p_motivo: motivo,
    p_data: data,
    p_obrigacoes: obrigacoes,
  });
  if (error) throw error;
  return canceladas;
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

  // ── Fase 2 (0058) -- registrar_aditivo_de_contrato, NOVE chaves ───────────
  'tipo de aditivo inválido': 'Tipo de aditivo inválido.',
  'o aditivo precisa da data a partir da qual vale': 'Informe a partir de quando o aditivo vale.',
  'o aditivo não retroage para antes do início do contrato':
    'O aditivo não pode valer antes do início do contrato.',
  'o aditivo começaria a valer depois do fim do contrato':
    'O aditivo começaria a valer depois do fim do contrato.',
  'o reajuste precisa do percentual': 'Informe o percentual do reajuste.',
  'o aditivo de valor precisa do novo valor': 'Informe o novo valor do contrato.',
  'o aditivo de prazo precisa da nova data de fim': 'Informe a nova data de fim do contrato.',
  'o aditivo de escopo precisa da descrição do novo escopo': 'Descreva o novo escopo.',
  'o novo fim é anterior ao início do contrato ou ao início do aditivo':
    'A nova data de fim é anterior ao início do contrato ou ao início do aditivo.',

  // ── Fase 2 (0058) -- gerar_plano_de_cobranca, QUATRO chaves + a de periodicidade ──
  'contrato de cobrança única não tem plano recorrente':
    'Contrato de cobrança única não tem plano recorrente.',
  'o plano precisa da primeira competência': 'Informe a primeira competência do plano.',
  'a primeira competência é anterior ao mês de início do contrato':
    'A primeira competência é anterior ao início do contrato.',
  'a primeira competência é posterior ao fim do contrato':
    'A primeira competência é posterior ao fim do contrato.',
  'periodicidade sem passo definido para o plano de cobrança':
    'Não foi possível calcular o plano para esta periodicidade.',

  // ── 0064 (guarda 10 do aditivo, o pacote de horas por escopo) -- SEIS chaves ──
  'o pacote de horas só muda por aditivo de escopo': 'O pacote de horas só muda por aditivo de escopo.',
  'a política de SLA escolhida não é desta empresa ou está inativa': 'Escolha uma política de SLA ativa desta empresa.',
  'teto, validade e valor da hora só existem com a franquia de horas': 'Informe a franquia de horas antes do teto, da validade e do valor da hora.',
  'o pacote de horas precisa da franquia, do teto de saldo (0 = não acumula) e do valor da hora excedente':
    'Informe a franquia, o teto de saldo (0 = não acumula) e o valor da hora excedente.',
  'com teto de saldo maior que zero, informe a validade em períodos': 'Com teto de saldo, informe a validade em períodos.',
  'contrato de cobrança única não tem pacote de horas -- o pacote é recorrente': 'Contrato de cobrança única não tem pacote de horas.',

  // ── 0064 (guarda 10, revisão da T6) -- as FAIXAS do pacote, QUATRO chaves ──
  // 🔴 Divergência do brief (T7): o brief listou só as seis acima; a SQL real
  // (`registrar_aditivo_de_contrato`) levanta 22023 também nestas quatro, com
  // as mesmas faixas das constraints de `contratos` (Bloco D).
  'a franquia de horas precisa ser maior que zero': 'A franquia de horas precisa ser maior que zero.',
  'o teto de saldo precisa estar entre 0 e 100%': 'O teto de saldo precisa estar entre 0% e 100%.',
  'a validade do saldo precisa estar entre 1 e 12 períodos': 'A validade do saldo precisa estar entre 1 e 12 períodos.',
  'o valor da hora excedente não pode ser negativo': 'O valor da hora excedente não pode ser negativo.',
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
 * `23001` OU `23503` -- `fk_item_contrato` (`on delete restrict`, 0060 Bloco D):
 * apagar um contrato faturado. Aqui o codigo DEPENDE DA VERSAO do Postgres,
 * medido em 07/09: `23001` (`restrict_violation`) no PGlite 18.3, onde a
 * suite roda, e `23503` (`foreign_key_violation`) em producao, PG 17.6 --
 * os DOIS precisam de tratamento, ou a mensagem tecnica escapa hoje (preso a
 * `23001`) ou no dia do upgrade do Supabase para o PG 18 (preso a `23503`).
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
  if ((codigo === '23001' || codigo === '23503') && bruta.includes('fk_item_contrato')) {
    return 'Este contrato tem faturas emitidas e não pode ser removido.';
  }
  if (bruta.trim() !== '') return bruta;
  return 'Não foi possível salvar agora. Tente de novo.';
}

export { ehTabelaAusente } from '../tabelaAusente';
