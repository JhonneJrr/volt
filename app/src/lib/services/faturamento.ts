import { supabase } from '../supabase';
import { totalDosItens } from '../faturamento';
import type { LinhaDeTributo } from '../fiscal';
import type { DataHoraISO, DataISO, UUID } from '../../types';

/**
 * Faturamento -- a fatura emitida, o título a receber e a nota de crédito
 * (setor 7 do mapa, microprocessos `10.1` a `10.6`, migration 0060).
 *
 * `faturas`/`fatura_itens`/`fatura_creditos` são SELADAS -- nenhuma escrita
 * direta, só as QUATRO RPCs `security definer`. Este arquivo NÃO confere
 * alçada nem estado do lado do app, de propósito: quem decide é o banco
 * (molde do docblock de `services/projetos.ts:8-16`).
 *
 * NENHUMA CONTA DE PRO RATA AQUI (§10.4, B14, dívida 103) -- a conta mora só
 * no servidor. `select` sempre com COLUNAS NOMEADAS, nunca `*` -- é dinheiro
 * de cliente (N3, dívida 157).
 */

export interface Fatura {
  id: UUID;
  /**
   * A ANCORA DA FATURA e o cliente (0060:108) -- ela pode cobrir varios
   * contratos do mesmo tomador. Esta coluna entrou na leitura na fase Fiscal
   * (T11) porque o quadro "Tributos e retencoes" precisa saber DE QUEM e a
   * fatura para decidir o estado vazio "cliente sem documento" (spec 8.3),
   * que a tela resolve por `clientes.tem_documento` -- NUNCA lendo
   * `cliente_documentos`.
   */
  cliente_id: UUID;
  numero: number;
  emitida_em: DataHoraISO;
  total: number;
  status: string;
  primeiro_vencimento: DataISO;
  /** De qual ficha de contrato esta fatura foi emitida (porta A). Nula na porta B (aba Faturamento). */
  emitida_do_contrato_id: UUID | null;
}

/**
 * Uma fatura na leitura por CONTRATO (seção 6 da ficha, §10.3). `totalDesteContrato`
 * é a soma dos ITENS deste contrato, NUNCA `fatura.total` -- numa fatura só de
 * avulsos emitida desta ficha ela é ZERO, e o rótulo daquele caso é "nenhum
 * item de plano — emitida desta ficha", nunca um R$ 0,00 seco.
 */
export interface FaturaDoContrato extends Fatura {
  totalDesteContrato: number;
}

/** Um título do PERÍODO (§10.2, aba Faturamento) -- agrupado por `(fatura_id, vencimento, setor_id)`, a mesma régua de §8.4. */
export interface TituloDoPeriodo {
  fatura_id: UUID;
  vencimento: DataISO;
  setor_id: UUID | null;
  /** Soma dos itens deste grupo. */
  valor: number;
  fatura: Fatura;
}

/**
 * A linha de `fatura_itens`, com o embed do título (`transacao`, relação
 * PARA-UM filho → pai): chega como OBJETO, nunca array. É a ÚNICA fonte do
 * estado de recebimento do título -- `titulosDaFatura` (T1,
 * `lib/faturamento.ts`) a propaga para `TituloDaFatura`.
 */
export interface ItemDeFaturaLinha {
  id: UUID;
  fatura_id: UUID;
  cobranca_id: UUID | null;
  contrato_id: UUID | null;
  setor_id: UUID | null;
  vencimento: DataISO;
  descricao: string;
  valor: number;
  valor_integral: number;
  competencia: DataISO | null;
  pro_rata_dias: number | null;
  pro_rata_dias_base: number | null;
  transacao_id: UUID | null;
  transacao: { efetivada: boolean } | null;
}

/** A linha de `fatura_creditos`, com as TRÊS colunas de trilha (`titulo_vencimento`, `titulo_setor_id`, `titulo_valor_antes`) -- sem elas o casamento por `(vencimento, setor)` não acha nada, e a ficha volta a acusar "removido do caixa" sobre uma nota de crédito. */
export interface CreditoDeFaturaLinha {
  fatura_id: UUID;
  numero: number;
  valor: number;
  motivo: string;
  efeito: 'titulo_reduzido' | 'titulo_removido' | 'devolucao_criada' | 'sem_titulo';
  titulo_id: UUID | null;
  titulo_vencimento: DataISO | null;
  titulo_setor_id: UUID | null;
  titulo_valor_antes: number | null;
  transacao_id: UUID | null;
  emitido_por: UUID | null;
  emitido_em: DataHoraISO;
}

const COLUNAS_FATURA =
  'id, cliente_id, numero, emitida_em, total, status, primeiro_vencimento, emitida_do_contrato_id';

/**
 * A UNIÃO de DUAS pernas, deduplicada por `faturas.id` (§10.3): (1)
 * `fatura_itens.contrato_id = <este contrato>` (índice 3b) e (2)
 * `faturas.emitida_do_contrato_id = <este contrato>` (índice 3c). O
 * PostgREST não faz `OR` cruzando tabela PAI e FILHA -- por isso são DUAS
 * consultas em `Promise.all`, mescladas no cliente, e NÃO uma RPC
 * `security definer`: a leitura continua passando pela RLS por setor (N3).
 *
 * A perna 1 é agrupada por `fatura_id` PRIMEIRO -- dela sai `totalDesteContrato`
 * -- e só então a perna 2 acrescenta as faturas que ainda não estão no `Map`,
 * com essa soma em ZERO (é o caso "emitida só de avulsos desta ficha").
 * Fatura que aparece nas DUAS entra UMA vez, e quem vence é a perna 1.
 * Ordenação final no cliente: `emitida_em desc, numero desc`.
 */
export async function listarFaturasDoContrato(contratoId: UUID): Promise<FaturaDoContrato[]> {
  const [perna1, perna2] = await Promise.all([
    supabase
      .from('fatura_itens')
      .select(`fatura_id, valor, vencimento, setor_id, fatura:faturas(${COLUNAS_FATURA})`)
      .eq('contrato_id', contratoId),
    supabase.from('faturas').select(COLUNAS_FATURA).eq('emitida_do_contrato_id', contratoId),
  ]);

  if (perna1.error) throw perna1.error;
  if (perna2.error) throw perna2.error;

  const grupos = new Map<UUID, { fatura: Fatura; itens: { valor: number }[] }>();
  for (const item of perna1.data ?? []) {
    // Embed PARA-UM (`fatura:faturas(...)`) -- OBJETO, nunca array.
    const fatura = item.fatura;
    if (!fatura) continue;
    const grupo = grupos.get(fatura.id);
    if (grupo) grupo.itens.push({ valor: item.valor });
    else grupos.set(fatura.id, { fatura, itens: [{ valor: item.valor }] });
  }

  const porFatura = new Map<UUID, FaturaDoContrato>();
  for (const { fatura, itens } of grupos.values()) {
    porFatura.set(fatura.id, { ...fatura, totalDesteContrato: totalDosItens(itens) });
  }
  for (const fatura of perna2.data ?? []) {
    if (porFatura.has(fatura.id)) continue;
    porFatura.set(fatura.id, { ...fatura, totalDesteContrato: 0 });
  }

  return [...porFatura.values()].sort((a, b) => {
    if (a.emitida_em !== b.emitida_em) return a.emitida_em < b.emitida_em ? 1 : -1;
    return b.numero - a.numero;
  });
}

/** As faturas do CLIENTE (N5, `idx_faturas_cliente`), mais recentes primeiro. */
export async function listarFaturasDoCliente(clienteId: UUID): Promise<Fatura[]> {
  const { data, error } = await supabase
    .from('faturas')
    .select(COLUNAS_FATURA)
    .eq('cliente_id', clienteId)
    .order('emitida_em', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

/**
 * O filtro do PERÍODO (§10.2), e ele é por `fatura_itens.vencimento`, NUNCA
 * por `emitida_em` nem por `primeiro_vencimento`: período se mede pelo que
 * VENCE nele, e com N4 quem tem vencimento é o ITEM. Parte de `fatura_itens`
 * (índice 10), agrupa por `(fatura_id, vencimento, setor_id)`, traz a fatura
 * por join e descarta `status = 'cancelada'`.
 */
export async function listarFaturasDoPeriodo(de: DataISO, ate: DataISO): Promise<TituloDoPeriodo[]> {
  const { data, error } = await supabase
    .from('fatura_itens')
    .select(`fatura_id, vencimento, setor_id, valor, fatura:faturas(${COLUNAS_FATURA})`)
    .gte('vencimento', de)
    .lte('vencimento', ate);
  if (error) throw error;

  const grupos = new Map<
    string,
    { fatura: Fatura; vencimento: DataISO; setor_id: UUID | null; itens: { valor: number }[] }
  >();
  for (const item of data ?? []) {
    const fatura = item.fatura; // embed PARA-UM -- objeto, nunca array
    if (!fatura || fatura.status === 'cancelada') continue;
    const chave = `${item.fatura_id}|${item.vencimento}|${item.setor_id ?? 'sem-setor'}`;
    const grupo = grupos.get(chave);
    if (grupo) grupo.itens.push({ valor: item.valor });
    else grupos.set(chave, { fatura, vencimento: item.vencimento, setor_id: item.setor_id, itens: [{ valor: item.valor }] });
  }

  return [...grupos.values()].map((g) => ({
    fatura_id: g.fatura.id,
    vencimento: g.vencimento,
    setor_id: g.setor_id,
    valor: totalDosItens(g.itens),
    fatura: g.fatura,
  }));
}

/**
 * Uma cobrança do plano (`contrato_cobrancas`) que ainda pode virar fatura --
 * o RECORTE GROSSO do banco para `10.2`, bloco 2 (§6.3). Traz o CONTRATO
 * (embed PARA-UM, filho → pai: objeto) e, aninhados nele, o CLIENTE e o SETOR
 * -- é o que a tela precisa para agrupar por CLIENTE (N5) e quebrar por
 * CONTRATO dentro do grupo, com o setor em cada linha porque é ele que decide
 * a alçada (§8.2, guarda 4).
 *
 * ⚠️ **Grosso (banco) vs. fino (cliente):** esta função faz só o recorte do
 * banco -- `cancelada_em is null and faturada_em is null and vencimento
 * between de e ate` (§6.3). Qualquer refinamento na tela (ex.: excluir uma
 * cobrança já marcada localmente) é `cobrancasFaturaveis` (`lib/faturamento.ts`),
 * que continua valendo para o recorte fino sobre uma lista já em memória. As
 * duas NÃO se sobrepõem: esta função não reimplementa `cobrancasFaturaveis`
 * (ela roda no servidor, em SQL), e a pura não repete o `espaco_id`/período
 * (isso é filtro de leitura, não de domínio).
 */
export interface CobrancaFaturavel {
  id: UUID;
  numero: number;
  competencia: DataISO;
  vencimento: DataISO;
  valor: number;
  contrato_id: UUID;
  /** Embed PARA-UM (`contrato_cobrancas.contrato_id` → `contratos.id`) -- objeto, nunca array. */
  contrato: {
    numero: number | null;
    titulo: string;
    setor_id: UUID | null;
    cliente_id: UUID;
    /** O valor EM VIGOR do contrato (derivado dos aditivos ativos, §7.1) -- compara com `valor` (o snapshot do plano) para o aviso de divergência do diálogo de emissão. */
    valor_periodo: number;
    /*
     *  ANEXO 2 da Task 11 (fase Hierarquia, 22/09): o embed `cliente:clientes(nome)`
     * SAIU daqui. Embed e leitura SEPARADA sob a RLS de quem chama, e desde a 0071
     * `clientes_select` exige `ver_comercial` -- para um cargo deste modulo sem
     * aquele verbo o embed voltaria `null` e o nome sumiria da lista, em silencio.
     * A tela resolve o nome pela view `clientes_para_escolha`
     * (`useNomesDeClientes`, `lib/hooks/useEscolhas.ts`).
     */
    /** Embed PARA-UM aninhado (`contratos.setor_id` → `setores.id`) -- objeto. Nulo no contrato sem setor (o caso do dono, 0029:338-339). */
    setor: { nome: string } | null;
  };
}

const COLUNAS_COBRANCA_FATURAVEL =
  'id, numero, competencia, vencimento, valor, contrato_id, contrato:contratos(numero, titulo, setor_id, cliente_id, valor_periodo, setor:setores(nome))';

/**
 * A consulta de `10.2` (§6.3), exata: `contrato_cobrancas` do espaço, não
 * cancelada, ainda não faturada, com vencimento no intervalo, por vencimento.
 * 🔴 **NENHUM ÍNDICE NOVO** -- `idx_contrato_cobrancas_vencimento`
 * (`0058:254-256`, `(espaco_id, vencimento)` parcial em `cancelada_em is
 * null`) já nasceu rotulado para esta leitura, e `faturada_em is null` fica
 * de propósito FORA do índice: no intervalo de um mês o volume é de dezenas,
 * e um segundo predicado parcial custaria mais manutenção do que a filtragem
 * evita (mesmo raciocínio de `0058:269-272`, do lado de cá).
 */
export async function listarCobrancasFaturaveis(
  espacoId: UUID,
  de: DataISO,
  ate: DataISO,
): Promise<CobrancaFaturavel[]> {
  const { data, error } = await supabase
    .from('contrato_cobrancas')
    .select(COLUNAS_COBRANCA_FATURAVEL)
    .eq('espaco_id', espacoId)
    .is('cancelada_em', null)
    .is('faturada_em', null)
    .gte('vencimento', de)
    .lte('vencimento', ate)
    .order('vencimento');
  if (error) throw error;
  // Embed PARA-UM sobre FK `not null` -- defensivo, no molde de
  // `listarFaturasDoContrato`/`listarFaturasDoPeriodo` acima: descarta a
  // linha só se o embed vier nulo (RLS do contrato divergindo da RLS da
  // cobrança), nunca lança.
  return (data ?? []).filter((linha) => linha.contrato !== null) as CobrancaFaturavel[];
}

/** Os itens de UMA fatura -- a única fonte do estado de recebimento do título (embed `transacao`, campo `efetivada`). */
export async function listarItensDaFatura(faturaId: UUID): Promise<ItemDeFaturaLinha[]> {
  const { data, error } = await supabase
    .from('fatura_itens')
    .select(
      'id, fatura_id, cobranca_id, contrato_id, setor_id, vencimento, descricao, valor, valor_integral, competencia, pro_rata_dias, pro_rata_dias_base, transacao_id, transacao:transacoes(efetivada)',
    )
    .eq('fatura_id', faturaId)
    .order('vencimento');
  if (error) throw error;
  return data ?? [];
}

/** Os créditos de UMA fatura, com as três colunas de trilha (§9.3). */
export async function listarCreditosDaFatura(faturaId: UUID): Promise<CreditoDeFaturaLinha[]> {
  const { data, error } = await supabase
    .from('fatura_creditos')
    .select(
      'fatura_id, numero, valor, motivo, efeito, titulo_id, titulo_vencimento, titulo_setor_id, titulo_valor_antes, transacao_id, emitido_por, emitido_em',
    )
    .eq('fatura_id', faturaId)
    .order('numero');
  if (error) throw error;
  return data ?? [];
}

/** O elemento de `p_itens_avulsos` (`10.1`) -- `vencimento` omitido cai no `p_vencimento` da fatura. */
export interface ItemAvulsoDeFatura {
  descricao: string;
  valor: number;
  vencimento?: DataISO | null;
}

/**
 * Os parâmetros compartilhados por `previaDeFatura` e `emitirFatura` -- a
 * MESMA seleção, para a prévia nunca divergir da emissão (N6). `fechamentos`
 * e `apontamentos` (0064, `8.6`/`9.4`) são as horas selecionadas -- excedentes
 * de pacote fechados e apontamentos de tempo e material sem contrato.
 */
export interface ParametrosDeSelecaoDeFatura {
  cliente_id: UUID;
  cobrancas: UUID[] | null;
  itens_avulsos: ItemAvulsoDeFatura[] | null;
  vencimento: DataISO;
  fechamentos?: UUID[];
  apontamentos?: UUID[];
}

/** Um item da prévia (§10.1), com o pro rata linha a linha (dívida 195). */
export interface ItemDePrevia {
  descricao: string;
  contrato_numero: number | null;
  setor: string | null;
  competencia: DataISO | null;
  vencimento: DataISO;
  valor: number;
  valor_integral: number;
  pro_rata_dias: number | null;
  pro_rata_dias_base: number | null;
}

/** Um título que vai nascer, na prévia (a pergunta que N4 criou). */
export interface TituloDePrevia {
  vencimento: DataISO;
  setor: string | null;
  valor: number;
}

/** Uma parcela do pedido de origem que a D3 vai apagar para sempre (dívida 198/201). */
export interface ParcelaDePrevia {
  pedido_numero: number | null;
  parcela_numero: number;
  vencimento: DataISO;
  valor: number;
}

/**
 * O retorno de `previa_de_fatura` (§8.6, N6) -- SÓ LEITURA, as MESMAS guardas
 * e a MESMA conta de pro rata de `emitirFatura`. 🔴 Desde a 0062 (T7 no
 * banco, T9 aqui): `tributos` e `liquido_previsto` -- a MESMA
 * `calcular_tributos_da_fatura` que a emissão chama.
 *
 * `tributos` é `LinhaDeTributo[]` (T1, `lib/fiscal.ts`) -- a porta única
 * para separar incidente de retido é `agruparTributos`, e ela EXIGE
 * `geracao` para achar a geração vigente. Como a prévia nunca persiste,
 * `calcular_tributos_da_fatura` não devolve essa coluna (0062:844-861,
 * `returns table` sem `geracao`) -- por isso `previaDeFatura`, abaixo, grava
 * `geracao: 1` em cada linha antes de devolver (só quando o servidor ainda
 * não mandar uma -- ver o comentário no corpo da função). NÃO é uma soma
 * nem uma conta nova: é só o campo que a porta única precisa para tratar o
 * lote único da simulação como "a geração vigente" dela mesma.
 */
export interface ResultadoPrevia {
  total: number;
  itens: ItemDePrevia[];
  titulos: TituloDePrevia[];
  parcelas_a_substituir: number;
  parcelas: ParcelaDePrevia[];
  tributos: LinhaDeTributo[];
  liquido_previsto: number | string;
}

/**
 * 🔴 DEGRADAÇÃO (plano Suporte, Global Constraints): os dois parâmetros novos
 * da 0064 só entram no corpo quando HÁ hora selecionada. Com as listas vazias o
 * corpo é byte a byte o de antes, e a emissão continua funcionando contra um
 * banco sem a 0064 (PGRST202 derrubaria a tela que hoje funciona).
 */
function argsDeHoras(params: ParametrosDeSelecaoDeFatura): { p_fechamentos?: UUID[]; p_apontamentos?: UUID[] } {
  return {
    ...((params.fechamentos ?? []).length > 0 ? { p_fechamentos: params.fechamentos } : {}),
    ...((params.apontamentos ?? []).length > 0 ? { p_apontamentos: params.apontamentos } : {}),
  };
}

/**
 * A prévia (§8.6, N6) -- SÓ LÊ, com as MESMAS guardas e a MESMA conta de
 * pro rata de `emitirFatura`. `useMutation`, nunca `useQuery` (§10.5): é
 * `security definer`, levanta `42501` e depende de uma seleção que o usuário
 * está montando.
 *
 * 🔴 `bruta.tributos ?? []`: a `0062` ainda NÃO está em produção (T14
 * pendente de autorização do dono) -- contra um servidor sem ela, a RPC
 * responde sem a chave `tributos`, e um `.map` sem guarda lançaria
 * `TypeError` na mutation inteira, derrubando a emissão que hoje funciona.
 * Degradar para `[]` mantém os dois diálogos de emissão vivos (o rodapé
 * mostra "Retenções R$ 0,00") até a migration ser aplicada.
 */
export async function previaDeFatura(params: ParametrosDeSelecaoDeFatura): Promise<ResultadoPrevia> {
  const { data, error } = await supabase.rpc('previa_de_fatura', {
    p_cliente: params.cliente_id,
    p_cobrancas: params.cobrancas,
    p_itens_avulsos: params.itens_avulsos,
    p_vencimento: params.vencimento,
    ...argsDeHoras(params),
  });
  if (error) throw error;
  const bruta = data as unknown as Omit<ResultadoPrevia, 'tributos'> & {
    tributos?: Array<Omit<LinhaDeTributo, 'geracao'> & { geracao?: number }> | null;
  };
  // Ver o docblock de `ResultadoPrevia` acima: `geracao` não vem do banco
  // nesta rota (a prévia não persiste). `t.geracao ?? 1` só completa o que
  // faltar -- se o servidor um dia passar a mandar `geracao`, ela vence,
  // nunca é sobrescrita em silêncio.
  return { ...bruta, tributos: (bruta.tributos ?? []).map((t) => ({ ...t, geracao: t.geracao ?? 1 })) };
}

export interface ParametrosDeEmissaoDeFatura extends ParametrosDeSelecaoDeFatura {
  conta_id: UUID;
  observacao: string | null;
  /** Nula na porta B (aba Faturamento) -- e o nulo É DADO. */
  contrato_origem_id: UUID | null;
}

/**
 * O retorno de `emitir_fatura` (§10.4, N5) -- SETE chaves, sempre presentes
 * desde a 0062. 🔴 `retencoes` (dinheiro, o quanto o cliente retém) e
 * `titulos_de_retencao` (quantos lançamentos de retenção nasceram no caixa)
 * são desde a 0062 (T7 no banco, T9 aqui) -- os dois DIVERGEM de propósito
 * (o piso de retenção mínima de §7.2 agrupa por vencimento antes de virar
 * lançamento), então nunca derive um do outro.
 */
export interface ResultadoEmissao {
  numero: number;
  titulos: number;
  parcelas_neutralizadas: number;
  parcelas_mantidas: number;
  pro_rata: boolean;
  retencoes: number;
  titulos_de_retencao: number;
}

/** Emite a fatura do CLIENTE (§10.4, N5). Devolve `ResultadoEmissao` -- objeto, não número. */
export async function emitirFatura(params: ParametrosDeEmissaoDeFatura): Promise<ResultadoEmissao> {
  const { data, error } = await supabase.rpc('emitir_fatura', {
    p_cliente: params.cliente_id,
    p_conta: params.conta_id,
    p_cobrancas: params.cobrancas,
    p_itens_avulsos: params.itens_avulsos,
    p_vencimento: params.vencimento,
    p_observacao: params.observacao,
    p_contrato_origem: params.contrato_origem_id,
    ...argsDeHoras(params),
  });
  if (error) throw error;
  return data as unknown as ResultadoEmissao;
}

/** O void (§9.2) -- devolve quantas cobranças voltaram ao plano. */
export async function cancelarFatura(faturaId: UUID, motivo: string): Promise<number> {
  const { data, error } = await supabase.rpc('cancelar_fatura', { p_fatura: faturaId, p_motivo: motivo });
  if (error) throw error;
  return data;
}

export interface ParametrosDeCreditoDeFatura {
  fatura_id: UUID;
  /** Nulo é legítimo quando a fatura tem UM título só, ou quando ela não tem título nenhum (efeito `'sem_titulo'`). */
  titulo_id: UUID | null;
  valor: number;
  motivo: string;
}

/**
 * O retorno de `emitir_credito_de_fatura` (§10.5). 🔴 `saldo_do_titulo` é
 * `number | null` (nulo no efeito `'sem_titulo'`, a chave presente, o valor
 * não); `saldo_da_fatura` é `number` puro, porque a fatura sempre existe.
 * `retencoes_mantidas` é desde a 0062 (T7 no banco, T9 aqui) -- QUANTOS
 * títulos de retenção JÁ EFETIVADOS a reapuração preservou (§4.10.2.1/
 * §4.10.2.2). Sempre presente, inclusive zero.
 */
export interface ResultadoCredito {
  numero: number;
  efeito: CreditoDeFaturaLinha['efeito'];
  saldo_do_titulo: number | null;
  saldo_da_fatura: number;
  retencoes_mantidas: number;
}

/** A nota de crédito (§10.5). Devolve `ResultadoCredito`. */
export async function emitirCreditoDeFatura(params: ParametrosDeCreditoDeFatura): Promise<ResultadoCredito> {
  const { data, error } = await supabase.rpc('emitir_credito_de_fatura', {
    p_fatura: params.fatura_id,
    p_titulo: params.titulo_id,
    p_valor: params.valor,
    p_motivo: params.motivo,
  });
  if (error) throw error;
  return data as unknown as ResultadoCredito;
}

/**
 * As mensagens FIXAS de `22023` que as RPCs desta fase levantam -- uma chave
 * por MENSAGEM, não por guarda (`emitir_fatura` tem DOZE guardas e DEZOITO
 * mensagens; a prévia usa QUINZE das dezoito, porque ela não tem as guardas
 * 6 e 12 -- as três chaves a mais nunca disparam por lá, e isso NÃO é
 * defeito). Toda mensagem sem chave cai no genérico, sem erro nenhum que
 * denuncie a falta.
 *
 * As chaves são os literais EXATOS das constantes `c_*` da `0060` (Blocos
 * F0, F, G e H) -- copiadas do arquivo, não da memória. As mensagens de
 * `emitir_credito_de_fatura` que INTERPOLAM valor/contagem (o teto do título,
 * o teto da fatura, "escolha contra qual título") são DINÂMICAS -- não cabem
 * numa chave exata, e por isso caem no genérico por construção, mesma
 * família das três chaves da prévia.
 */
const TEXTOS_22023: Record<string, string> = {
  // ── `montar_linhas_de_fatura` (guardas 7, 8, 9, 10, 11) -- as QUINZE compartilhadas ──
  'a fatura precisa da data de vencimento': 'Informe a data de vencimento da fatura.',
  'a fatura precisa de ao menos uma cobrança ou um item avulso':
    'Selecione ao menos uma cobrança ou lance um item avulso.',
  'os itens avulsos precisam ser uma lista': 'Não foi possível ler os itens avulsos.',
  'todo item avulso precisa de uma descrição': 'Todo item avulso precisa de uma descrição.',
  'todo item avulso precisa de um valor numérico': 'Todo item avulso precisa de um valor numérico.',
  'o valor de um item avulso não pode ser negativo': 'O valor de um item avulso não pode ser negativo.',
  'o vencimento de um item avulso não é uma data válida':
    'O vencimento de um item avulso não é uma data válida.',
  'no máximo 20 itens avulsos por fatura': 'No máximo 20 itens avulsos por fatura.',
  'a mesma cobrança aparece duas vezes na seleção': 'A mesma cobrança aparece duas vezes na seleção.',
  'uma das cobranças selecionadas não existe': 'Uma das cobranças selecionadas não existe.',
  'uma das cobranças é de um contrato de outro cliente':
    'Uma das cobranças é de um contrato de outro cliente.',
  'uma das cobranças está cancelada': 'Uma das cobranças está cancelada.',
  'uma das cobranças já foi faturada': 'Uma das cobranças já foi faturada.',
  'esta cobrança é de uma competência que ficou fora da vigência do contrato -- o prazo foi encurtado por aditivo. Cancele a cobrança em vez de faturá-la.':
    'Esta cobrança é de uma competência que ficou fora da vigência do contrato — o prazo foi encurtado por aditivo. Cancele a cobrança em vez de faturá-la.',
  'o total da fatura precisa ser maior que zero': 'O total da fatura precisa ser maior que zero.',

  // ── `emitir_fatura` -- as TRÊS a mais (guardas 6 e 12) ────────────────────
  'a fatura precisa da conta em que o título a receber vai nascer':
    'Escolha a conta em que o título a receber vai nascer.',
  'a conta escolhida não é desta empresa': 'A conta escolhida não é desta empresa.',
  'o contrato de origem não é um contrato deste cliente':
    'O contrato de origem não é um contrato deste cliente.',

  // ── `emitir_credito_de_fatura` -- guardas 5, 6 e a metade estática da 7 ───
  'a nota de crédito precisa de um valor': 'Informe o valor da nota de crédito.',
  'o valor da nota de crédito precisa ser maior que zero':
    'O valor da nota de crédito precisa ser maior que zero.',
  'a nota de crédito precisa de um motivo': 'Informe o motivo da nota de crédito.',
  'o título informado não é um título desta fatura': 'O título informado não é um título desta fatura.',

  // ── `cancelar_fatura` -- guarda 8 ──────────────────────────────────────────
  'a anulação precisa de um motivo': 'Informe o motivo da anulação.',
};

/**
 * Traduz o erro de uma chamada desta fase para o que a tela mostra. Molde
 * literal de `traduzirErroDeContrato` (`lib/services/contratos.ts:606`).
 *
 * `22023` -- a tabela `TEXTOS_22023` acima, chave pelo `message` cru e
 * exato. 🔴 SEM CHAVE, a mensagem crua é devolvida (nunca o texto genérico) --
 * conserto da T9, molde de `traduzirErroFiscal`
 * (`services/fiscalErros.ts:82`, achado da revisão da T7): as DINÂMICAS
 * desta fase -- as DUAS que `previa_de_fatura`/`emitir_fatura` herdam de
 * `calcular_tributos_da_fatura` (parâmetro fiscal ausente citando a data,
 * tomador indefinido citando o cliente, §5.2) -- não cabem numa chave exata
 * porque interpolam `%s`, e escondê-las atrás de "verifique os dados
 * informados" jogaria fora justamente a orientação que a `0062` foi escrita
 * para dar. Antes da T9 este ramo caía sempre no genérico sem chave --
 * mesmo defeito de `traduzirErroFiscal` antes do conserto da T7, só que de
 * fase anterior.
 * `55000` -- ramo próprio: void sobre fatura com título recebido, void sobre
 * fatura com crédito, título alterado à mão no caixa, a conferência do total
 * gravado, e 🔴 desde a `0062` (guarda 10 de `cancelar_fatura`, §4.10.2.1) o
 * void sobre fatura com RETENÇÃO JÁ EFETIVADA -- a mensagem ensina os DOIS
 * caminhos (estornar a baixa ou emitir nota de crédito). As mensagens já
 * saem prontas do banco -- devolve a mensagem crua.
 * `42501` -- ramo próprio: as guardas de alçada (setor e "sem verbo"). A de
 * setor NOMEIA o setor -- um texto genérico esconderia justamente o que o
 * gestor precisa saber para agir, então devolve a mensagem crua.
 * `40001` -- ramo próprio: corrida na numeração/carimbo (`get diagnostics`).
 * "Tente de novo", NUNCA "os dados estão errados" (dívida 207).
 * Demais códigos: devolve a mensagem crua (já escrita para o usuário pelas
 * RPCs desta migration) ou um texto genérico quando ela vier vazia.
 */
export function traduzirErroDeFatura(erro: unknown): string {
  const codigo =
    typeof erro === 'object' && erro !== null && 'code' in erro
      ? String((erro as { code: unknown }).code ?? '')
      : '';
  const bruta =
    typeof erro === 'object' && erro !== null && 'message' in erro
      ? String((erro as { message: unknown }).message ?? '')
      : '';

  if (codigo === '22023') {
    return TEXTOS_22023[bruta] ?? (bruta.trim() !== '' ? bruta : 'Não foi possível salvar: verifique os dados informados.');
  }
  if (codigo === '55000') {
    return bruta.trim() !== '' ? bruta : 'Não foi possível concluir: a fatura mudou de estado.';
  }
  if (codigo === '42501') {
    return bruta.trim() !== '' ? bruta : 'Você não tem permissão para esta ação.';
  }
  if (codigo === '40001') {
    return bruta.trim() !== '' ? bruta : 'Tente de novo.';
  }
  if (bruta.trim() !== '') return bruta;
  return 'Não foi possível salvar agora. Tente de novo.';
}

export { ehTabelaAusente } from '../tabelaAusente';
