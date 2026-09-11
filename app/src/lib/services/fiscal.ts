import { supabase } from '../supabase';
import type { DataHoraISO, DataISO, UUID } from '../../types';

/**
 * Fiscal -- os parâmetros do PRESTADOR (`11.1`) e a apuração de UMA fatura
 * (`11.2`/`11.3`), setor 11 do mapa, migration 0062. As TRÊS tabelas do
 * banco (`parametros_fiscais`, `fatura_tributos`, `simples_faixas`) são
 * SELADAS -- só as RPCs `security definer` desta fase escrevem. Este arquivo
 * NÃO confere alçada nem estado do lado do app, de propósito: quem decide é
 * o banco (molde do docblock de `services/faturamento.ts:9-12`).
 *
 * A CONTA NÃO É REIMPLEMENTADA EM TYPESCRIPT (§8.5): a multiplicação de base
 * por alíquota, a apuração do Simples e qualquer fórmula de tributo moram no
 * servidor. As puras de apresentação/classificação (`agruparTributos`,
 * `liquidoPrevisto`, `formatarAliquota`...) moram em `lib/fiscal.ts` (T1).
 *
 * 🔴 NÃO HÁ EMBED DE `parametros_fiscais` EM LUGAR NENHUM (§8.6). A policy só
 * libera a linha a quem tem `parametrizar_fiscal`, e `select` sob RLS FILTRA
 * sem levantar: o embed voltaria `null` para o operador financeiro e a ficha
 * omitiria o regime em silêncio. O regime, a vigência e a explicação de cada
 * linha de `fatura_tributos` chegam por SNAPSHOT (colunas `regime`,
 * `parametro_vigencia_inicio`, `explicacao`), não por join.
 */

/**
 * Uma linha de `parametros_fiscais` (`11.1`) -- a identidade fiscal do
 * PRESTADOR por vigência. APPEND-ONLY: não há `vigencia_fim`, a linha
 * seguinte encerra a anterior. Compatível com `vigenciaEmVigor<T>`
 * (`lib/fiscal.ts`, T1), que decide qual vigência vale para uma data.
 *
 * 🔴 Toda coluna `numeric` chega do PostgREST como STRING (`'0.046500'`,
 * nunca `0.0465`) -- `number | string`, nunca `number` puro.
 */
export interface ParametroFiscal {
  id: UUID;
  espaco_id: UUID;
  vigencia_inicio: DataISO;
  regime: 'simples_nacional' | 'lucro_presumido' | 'lucro_real';
  iss_municipio_ibge: string | null;
  iss_municipio_nome: string | null;
  iss_item_lc116: string | null;
  iss_aliquota: number | string | null;
  iss_regra_retencao: 'nunca' | 'sempre' | 'pelo_cliente';
  pis_aliquota: number | string | null;
  cofins_aliquota: number | string | null;
  cbs_aliquota: number | string | null;
  ibs_aliquota: number | string | null;
  cbs_ibs_efeito: 'informativo' | 'devido';
  irrf_aliquota: number | string | null;
  csrf_aliquota: number | string | null;
  retencao_valor_minimo: number | string;
  irrf_regra_minimo: 'dispensa' | 'acumula';
  simples_anexo: 'III' | 'IV' | 'V' | null;
  simples_rbt12: number | string | null;
  simples_folha12: number | string | null;
  observacao: string | null;
  criado_em: DataHoraISO;
  criado_por: UUID | null;
}

/**
 * Uma linha de `fatura_tributos` (`11.2`/`11.3`), com o embed PARA-UM de
 * `setores` -- a FK é para-um e o PostgREST devolve OBJETO: `setor?.nome`,
 * 🔴 SEM `[0]` (ler para-um com `[0]` dá `undefined` para sempre e passa em
 * toda a suíte, nenhum teste de rede mockada pega).
 *
 * ESTRUTURALMENTE COMPATÍVEL com `LinhaDeTributo` (T1, `lib/fiscal.ts`) --
 * se divergirem, o build da T11 grita, e o conserto é alinhar os dois, nunca
 * um `as`. `retido_a_maior` é OBRIGATÓRIA aqui (`not null default 0` no
 * banco); em `LinhaDeTributo` ela é OPCIONAL de propósito -- os dois tipos
 * convivem porque `LinhaDeTributo` é o mais frouxo.
 */
export interface LinhaTributoDaFatura {
  id: UUID;
  tributo: string;
  natureza: 'incidente' | 'retido';
  vencimento: DataISO | null;
  setor_id: UUID | null;
  base: number | string;
  aliquota: number | string;
  valor: number | string;
  recolhimento: 'devido' | 'dispensado_minimo' | 'dispensado_regime' | 'informativo';
  retido_a_maior: number | string;
  /** `max(geracao)` das linhas de uma fatura é a vigente -- ver `geracaoVigente`/`agruparTributos` (T1, `lib/fiscal.ts`). NÃO há coluna `vigente`: é por isso que esta coluna precisa estar aqui. */
  geracao: number;
  /** SNAPSHOT (§8.6), não join -- a regra sob a qual esta linha foi apurada. */
  regime: string;
  parametro_vigencia_inicio: DataISO;
  explicacao: string;
  transacao_id: UUID | null;
  /** Embed PARA-UM (`fk_tributo_setor`) -- OBJETO, nunca array. */
  setor: { nome: string } | null;
}

// 🔴 UMA STRING LITERAL SÓ, sem concatenação com `+` (molde de
// `services/pedidos.ts:146-155`): `'a' + 'b'` larga o tipo para `string` e
// derruba o `ParseQuery<Query>` do PostgREST-js EM TEMPO DE COMPILAÇÃO --
// o resultado vira `GenericStringError`, sem avisar nada até uma anotação
// de tipo tentar CASAR contra ele.
// Cada membro está lá por um motivo (§8.6): `geracao` é o que torna
// `agruparTributos` possível (não há coluna `vigente` para o PostgREST
// filtrar); `retido_a_maior` some da lista em silêncio se sair (é zero em
// quase toda linha, mas é justamente por isso que ninguém notaria a
// ausência); `regime`, `parametro_vigencia_inicio` e `explicacao` são o
// SNAPSHOT que substitui o embed em `parametros_fiscais`; `setor:setores(nome)`
// é o ÚNICO embed que resta, e é PARA-UM (objeto, sem `[0]`).
const COLUNAS_TRIBUTO =
  'id, tributo, natureza, vencimento, setor_id, base, aliquota, valor, recolhimento, retido_a_maior, fato_gerador, fato_gerador_regra, geracao, regime, parametro_vigencia_inicio, explicacao, transacao_id, setor:setores(nome)';

/**
 * TODAS as gerações de uma fatura -- quem recorta para a vigente é
 * `agruparTributos`/`linhasDaGeracaoVigente` (T1, `lib/fiscal.ts`), NUNCA
 * este arquivo (`fatura_tributos` é *append-only* por geração e nada no
 * PostgREST recorta isso sozinho).
 */
export async function listarTributosDaFatura(faturaId: UUID): Promise<LinhaTributoDaFatura[]> {
  const { data, error } = await supabase
    .from('fatura_tributos')
    .select(COLUNAS_TRIBUTO)
    .eq('fatura_id', faturaId)
    .order('geracao')
    .order('natureza')
    .order('tributo');
  if (error) throw error;
  return data ?? [];
}

// UMA STRING LITERAL SÓ, sem concatenação com `+` -- mesmo motivo de
// `COLUNAS_TRIBUTO`, acima.
const COLUNAS_PARAMETRO =
  'id, espaco_id, vigencia_inicio, regime, iss_municipio_ibge, iss_municipio_nome, iss_item_lc116, iss_aliquota, iss_regra_retencao, pis_aliquota, cofins_aliquota, cbs_aliquota, ibs_aliquota, cbs_ibs_efeito, irrf_aliquota, csrf_aliquota, retencao_valor_minimo, irrf_regra_minimo, simples_anexo, simples_rbt12, simples_folha12, observacao, criado_em, criado_por';

/**
 * As vigências de `parametros_fiscais` do espaço (`11.1`) -- SÓ quem tem
 * `parametrizar_fiscal` alcança (RLS por LINHA, não por coluna: RBT12 e a
 * folha de 12 meses são da empresa inteira). Mais recente primeiro; quem
 * decide qual vale para uma data é `vigenciaEmVigor` (T1, `lib/fiscal.ts`).
 */
export async function listarParametrosFiscais(espacoId: UUID): Promise<ParametroFiscal[]> {
  const { data, error } = await supabase
    .from('parametros_fiscais')
    .select(COLUNAS_PARAMETRO)
    .eq('espaco_id', espacoId)
    .order('vigencia_inicio', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

/**
 * As DEZENOVE chaves TAXATIVAS de `p_valores`/`p_parametros` (§4.9) -- a
 * MESMA lista que `definirParametrosFiscais` e `previaFiscal` mandam (a
 * migration 0062 compara os dois `pg_get_functiondef` por catálogo e
 * reprova a asserção se divergirem). Alíquotas em FRAÇÃO (`0.03` = 3%).
 */
export interface ValoresFiscais {
  regime?: string;
  iss_municipio_ibge?: string | null;
  iss_municipio_nome?: string | null;
  iss_item_lc116?: string | null;
  iss_aliquota?: number | null;
  iss_regra_retencao?: string;
  pis_aliquota?: number | null;
  cofins_aliquota?: number | null;
  cbs_aliquota?: number | null;
  ibs_aliquota?: number | null;
  cbs_ibs_efeito?: string;
  irrf_aliquota?: number | null;
  csrf_aliquota?: number | null;
  retencao_valor_minimo?: number;
  irrf_regra_minimo?: string;
  simples_anexo?: 'III' | 'IV' | 'V' | null;
  simples_rbt12?: number | null;
  simples_folha12?: number | null;
  observacao?: string | null;
}

export interface ParametrosDeDefinicaoFiscal {
  espaco_id: UUID;
  vigencia_inicio: DataISO;
  regime: string;
  valores: ValoresFiscais | null;
}

/**
 * A ÚNICA porta de escrita de `parametros_fiscais` (`11.1`) -- SELADA e
 * APPEND-ONLY: uma vigência nova SUCEDE a anterior, nunca a substitui (não
 * há UPDATE). Devolve o `id` da linha criada.
 */
export async function definirParametrosFiscais(params: ParametrosDeDefinicaoFiscal): Promise<UUID> {
  const { data, error } = await supabase.rpc('definir_parametros_fiscais', {
    p_espaco: params.espaco_id,
    p_vigencia: params.vigencia_inicio,
    p_regime: params.regime,
    p_valores: params.valores,
  });
  if (error) throw error;
  return data;
}

/** Um elemento de `p_base_por_titulo` (`previaFiscal`) -- nulo ou lista vazia normaliza no SERVIDOR para um título com `vencimento = data` e `base = total`. */
export interface BasePorTitulo {
  vencimento: DataISO;
  setor_id: UUID | null;
  base: number;
}

/** Um elemento de `tributos` no retorno de `previaFiscal` -- SEM `retido_a_maior` (a simulação não tem geração para reapurar). */
export interface TributoApurado {
  tributo: string;
  natureza: 'incidente' | 'retido';
  vencimento: DataISO | null;
  setor_id: UUID | null;
  base: number;
  aliquota: number;
  valor: number;
  recolhimento: 'devido' | 'dispensado_minimo' | 'dispensado_regime' | 'informativo';
  fato_gerador: DataISO;
  fato_gerador_regra: 'emissao' | 'credito_ou_pagamento' | 'pagamento';
  parametro_id: UUID | null;
  regime: string;
  parametro_vigencia_inicio: DataISO;
  explicacao: string;
}

/** O retorno de `previaFiscal` (`4.9.1`) -- SETE chaves, sempre presentes. `parametro_id` é NULO quando `simulado` é verdadeiro. */
export interface PreviaFiscal {
  regime: string;
  parametro_id: UUID | null;
  simulado: boolean;
  tomador_ausente: boolean;
  tributos: TributoApurado[];
  bruto: number;
  liquido_previsto: number;
}

export interface ParametrosDePreviaFiscal {
  espaco_id: UUID;
  /** Nulo lê a vigência EM VIGOR; preenchido, simula uma vigência que ainda não foi gravada. */
  parametros: ValoresFiscais | null;
  /** Nulo ou lista vazia normaliza no servidor para um título só, com o total inteiro. */
  base_por_titulo: BasePorTitulo[] | null;
  total: number;
  /** Nulo simula SEM TOMADOR -- só os incidentes entram na conta. */
  cliente_id: UUID | null;
  data: DataISO;
}

/**
 * Arredonda cada `base` para DUAS CASAS antes de mandar. 🔴 `previa_fiscal`
 * NÃO arredonda `p_base_por_titulo` -- ela repassa a base crua para a conta
 * e só arredonda o `liquido_previsto` no fecho (achado da revisão da T5).
 * Sem isto, uma base com mais de duas casas faz esta porta DIVERGIR EM
 * VALOR de `emitir_fatura`/`previa_de_fatura`, que arredondam a base por
 * dentro de `montar_linhas_de_fatura` antes de chegar à mesma conta.
 */
function normalizarBaseDosTitulos(lista: BasePorTitulo[] | null): BasePorTitulo[] | null {
  if (!lista) return null;
  return lista.map((titulo) => ({ ...titulo, base: Math.round(titulo.base * 100) / 100 }));
}

/**
 * Simula os tributos de um documento hipotético ANTES de a vigência existir
 * (`4.9.1`) -- SÓ LÊ, nunca grava. `useMutation`, nunca `useQuery` (mesmo
 * motivo de `previaDeFatura`, `services/faturamento.ts`): é `security
 * definer`, levanta `42501` e depende de uma seleção que o usuário está
 * montando.
 */
export async function previaFiscal(params: ParametrosDePreviaFiscal): Promise<PreviaFiscal> {
  const { data, error } = await supabase.rpc('previa_fiscal', {
    p_espaco: params.espaco_id,
    p_parametros: params.parametros,
    p_base_por_titulo: normalizarBaseDosTitulos(params.base_por_titulo),
    p_total: params.total,
    p_cliente: params.cliente_id,
    p_data: params.data,
  });
  if (error) throw error;
  return data;
}

/**
 * As mensagens FIXAS de `22023`/`42501` que `definir_parametros_fiscais` e
 * `previa_fiscal` levantam -- molde de `TEXTOS_22023`
 * (`services/faturamento.ts:391`). As mensagens DINÂMICAS (a vigência
 * retroativa citando datas, o campo desconhecido citando a chave, o regime
 * divergente citando os dois valores, e as duas herdadas de
 * `calcular_tributos_da_fatura` -- parâmetro ausente e tomador indefinido)
 * NÃO cabem numa chave exata e caem no genérico por construção, mesma
 * família das dinâmicas de `emitir_credito_de_fatura`.
 *
 * ⚠️ `gravar_documento_de_cliente` NÃO entra aqui: as recusas dela chegam
 * como `22023` com mensagem própria, e quem as mostra é `mensagemErroDocumento`
 * (diálogo de cliente, T11) -- duas portas, dois tradutores.
 */
const TEXTOS_22023_FISCAL: Record<string, string> = {
  // ── `definir_parametros_fiscais` ──────────────────────────────────────────
  'os parâmetros fiscais precisam da empresa, da data de início da vigência e do regime tributário':
    'Informe a empresa, a data de início da vigência e o regime tributário.',
  'regime tributário desconhecido: informe Simples Nacional, Lucro Presumido ou Lucro Real':
    'Regime tributário desconhecido: informe Simples Nacional, Lucro Presumido ou Lucro Real.',
  'a vigência não pode começar a mais de um ano no futuro':
    'A vigência não pode começar a mais de um ano no futuro.',
  'o Simples Nacional precisa da receita bruta dos últimos 12 meses e da folha dos últimos 12 meses para calcular a alíquota efetiva':
    'Para o Simples Nacional, informe a receita bruta e a folha dos últimos 12 meses.',
  'informe as alíquotas de PIS e COFINS do regime escolhido':
    'Informe as alíquotas de PIS e COFINS do regime escolhido.',
  'a alíquota de ISS fica entre 0% e 5% (LC 116/2003), e vai em FRAÇÃO: informe 0,03 para 3% -- o número 3 seria 300%':
    'A alíquota de ISS fica entre 0% e 5% (LC 116/2003) e vai em fração — informe 0,03 para 3%.',
  'a partir de 2027 a CBS e o IBS deixam de ser informativos -- confirme o efeito com o contador':
    'A partir de 2027 a CBS e o IBS deixam de ser informativos — confirme o efeito com o contador.',

  // ── `previa_fiscal` -- as que não repetem `definir_parametros_fiscais` ────
  'a simulação precisa da empresa, da data e do valor a simular':
    'Informe a empresa, a data e o valor a simular.',
  'o valor a simular precisa ser positivo': 'O valor a simular precisa ser positivo.',
  'a simulação precisa do regime tributário': 'Informe o regime tributário para simular.',
};

/**
 * Traduz o erro de uma chamada de `definirParametrosFiscais`/`previaFiscal`
 * para o que a tela mostra. Molde de `traduzirErroDeFatura`
 * (`services/faturamento.ts:449`).
 *
 * `22023` -- a tabela `TEXTOS_22023_FISCAL` acima, chave pelo `message` cru
 * e exato; sem chave, cai no genérico (as dinâmicas, por construção).
 * `42501`/`P0002` -- ramos próprios: a alçada NOMEIA o verbo que falta
 * ("só quem tem a permissão de parametrização fiscal..."), e "empresa não
 * encontrada" já é claro por si -- as duas mensagens saem cruas.
 * Demais códigos: devolve a mensagem crua (já escrita para o usuário pelas
 * RPCs desta migration) ou um texto genérico quando ela vier vazia.
 */
export function traduzirErroFiscal(erro: unknown): string {
  const codigo =
    typeof erro === 'object' && erro !== null && 'code' in erro
      ? String((erro as { code: unknown }).code ?? '')
      : '';
  const bruta =
    typeof erro === 'object' && erro !== null && 'message' in erro
      ? String((erro as { message: unknown }).message ?? '')
      : '';

  if (codigo === '22023') {
    return TEXTOS_22023_FISCAL[bruta] ?? 'Não foi possível salvar: verifique os dados informados.';
  }
  if (codigo === '42501' || codigo === 'P0002') {
    return bruta.trim() !== '' ? bruta : 'Você não tem permissão para esta ação.';
  }
  if (bruta.trim() !== '') return bruta;
  return 'Não foi possível salvar agora. Tente de novo.';
}
