import { supabase } from '../supabase';
import { COLUNAS_CONCILIACAO, exigirId, mapearConciliacao, mapearFechamentoDeConciliacao } from './financeiroLinhas';
import type { FechamentoDeConciliacao } from './financeiroLinhas';
import type { Conciliacao, DataISO, UUID } from '../../types';

export type { FechamentoDeConciliacao } from './financeiroLinhas';

/**
 * CONCILIAÇÃO BANCÁRIA (`12.4`) — migration `0068` (bloco 4 a tabela, bloco 6
 * as RPCs). `conciliacoes` é SELADA como `titulo_baixas`: só
 * `abrir_conciliacao`/`fechar_conciliacao` escrevem.
 *
 * As duas RPCs exigem o verbo `conciliar_banco` **e** escopo de empresa
 * inteira (`55000`): saldo recortado por setor produziria diferença falsa.
 * Este arquivo não repete nenhuma dessas regras — quem decide é o banco.
 *
 * ⚠️ `saldo_do_banco` e `saldo_do_sistema` são `numeric` e chegam do PostgREST
 * como **string** — a conversão é de `mapearConciliacao`.
 */
export async function listarConciliacoes(contaId: UUID): Promise<Conciliacao[]> {
  const { data, error } = await supabase
    .from('conciliacoes')
    .select(COLUNAS_CONCILIACAO)
    .eq('conta_id', contaId)
    .order('data_referencia', { ascending: false });
  if (error) throw error;
  return (data ?? []).map(mapearConciliacao);
}

/**
 * Abre a conciliação de uma conta na data do EXTRATO. `data` é obrigatória
 * aqui, ao contrário da baixa: é um fato do banco, não "hoje". Devolve o id.
 */
export async function abrirConciliacao(
  contaId: UUID,
  data: DataISO,
  saldoDoBanco: number,
): Promise<UUID> {
  const { data: id, error } = await supabase.rpc('abrir_conciliacao', {
    p_conta: contaId,
    p_data: data,
    p_saldo_banco: saldoDoBanco,
  });
  if (error) throw error;
  return exigirId(id, 'abrir_conciliacao');
}

/** Fecha, recalculando o saldo do sistema no banco, e devolve a diferença apurada. */
export async function fecharConciliacao(conciliacaoId: UUID): Promise<FechamentoDeConciliacao> {
  const { data, error } = await supabase.rpc('fechar_conciliacao', { p_conciliacao: conciliacaoId });
  if (error) throw error;
  return mapearFechamentoDeConciliacao(data);
}

/** Quantos FITIDs por pedido: `.in()` vira querystring, e a URL tem teto. */
const FITIDS_POR_PEDIDO = 100;

/**
 * Dos `fitids` de um arquivo de extrato, quais JÁ viraram baixa NESTA conta
 * (T22, ruling R4). É o mesmo recorte do índice `uq_titulo_baixas_fitid`
 * (`espaco_id, conta_id, fitid`, 0067): a conta é de um espaço só, então
 * `conta_id` basta.
 *
 * Pergunta PELOS FITIDS DO ARQUIVO, nunca "todos os fitids da conta": a lista
 * da conta cresce para sempre e cairia calada no teto de 1.000 linhas do
 * PostgREST; a do arquivo é limitada pelo próprio arquivo e vai em lotes.
 *
 * ⚠️ A RLS de `titulo_baixas` segue a de `transacoes`: quem só vê o próprio
 * setor não veria a baixa alheia. Conciliar exige escopo de empresa inteira
 * (`abrir_conciliacao`, 55000), então quem usa isto vê tudo. E a dedup de
 * verdade continua sendo o índice único do banco — esta leitura só evita
 * SUGERIR de novo o que já foi baixado.
 */
export async function listarFitidsJaBaixados(contaId: UUID, fitids: readonly string[]): Promise<Set<string>> {
  const unicos = [...new Set(fitids)];
  const achados = new Set<string>();
  for (let i = 0; i < unicos.length; i += FITIDS_POR_PEDIDO) {
    const lote = unicos.slice(i, i + FITIDS_POR_PEDIDO);
    const { data, error } = await supabase
      .from('titulo_baixas')
      .select('fitid')
      .eq('conta_id', contaId)
      .in('fitid', lote);
    if (error) throw error;
    for (const linha of data ?? []) {
      if (typeof linha.fitid === 'string') achados.add(linha.fitid);
    }
  }
  return achados;
}
