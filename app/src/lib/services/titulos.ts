import { supabase } from '../supabase';
import {
  COLUNAS_BAIXA,
  COLUNAS_TITULO_EM_ABERTO,
  mapearBaixa,
  mapearResultadoDeBaixa,
  mapearTituloEmAberto,
} from './financeiroLinhas';
import { ErroDeTitulo } from './titulosErros';
import type { Baixa, BaixaInput, ResultadoDeBaixa, TipoTransacao, TituloEmAberto, UUID } from '../../types';

export { ErroDeTitulo, traduzirErroDeTitulo } from './titulosErros';

/**
 * TÍTULOS E BAIXAS (`12.1` contas a receber, `12.3` contas a pagar) —
 * `titulo_baixas`, `baixar_titulo` e `estornar_baixa` nascem na migration
 * `0067`; a view `titulos_em_aberto` nasce na `0068` (bloco 8C).
 *
 * 🔴 `titulo_baixas` é SELADA: `insert/update/delete` foram revogados de
 * `authenticated`. As RPCs abaixo são a única porta — escrita direta recusa com
 * `42501`, e isso é o certo, não um bug (tabela selada recusa antes de olhar
 * policy).
 *
 * 🔴 **O SALDO VEM DA VIEW `public.titulos_em_aberto`, PRONTO.** Quem faz a
 * conta é `public.saldo_do_titulo(uuid)`, no banco, e a view é como esse número
 * chega aqui. Derivar saldo no cliente a partir do embed reverso das baixas é
 * proibido pela spec §4.2 e cai no **teto de 1.000 linhas do PostgREST em
 * silêncio** — o embed traz cada baixa como uma linha a mais do mesmo
 * orçamento, e `.limit(N)` **não** vence o `db-max-rows`. O modo de falha não
 * produz erro nenhum: o a-pagar e o a-receber passam a somar uma amostra, com
 * um número plausível e menor que o real.
 *
 * ⚠️ A view tem `security_invoker = true`: a RLS de `transacoes` continua
 * valendo para quem consulta. Ela **não filtra** por `efetivada` — título
 * recém-liquidado continua na lista com `saldo = 0` enquanto a pessoa ainda
 * olha para ela. Quem filtra é esta função.
 *
 * Toda linha crua passa por `financeiroLinhas.ts` (`numeric` chega STRING); a
 * tela só vê o domínio.
 */

/**
 * Os títulos em aberto de um tipo, com o saldo **que o banco resolveu**
 * (`12.1`/`12.3`).
 *
 * O recorte `transferencia_id is null` é o mesmo da DRE e das agregações
 * (`0068`, bloco 8): transferência não é título a pagar nem a receber.
 */
export async function listarTitulosEmAberto(
  espacoId: UUID,
  tipo: TipoTransacao,
): Promise<TituloEmAberto[]> {
  const { data, error } = await supabase
    .from('titulos_em_aberto')
    .select(COLUNAS_TITULO_EM_ABERTO)
    .eq('espaco_id', espacoId)
    .eq('tipo', tipo)
    .eq('efetivada', false)
    .is('transferencia_id', null)
    .order('data', { ascending: true });
  //  FAIL-CLOSED: permissão recusada é ERRO, nunca lista vazia silenciosa.
  if (error) throw error;
  return (data ?? []).map(mapearTituloEmAberto);
}

/** Quantos ids por pedido: `.in()` vira querystring, e a URL tem teto.
 *  Mesma disciplina (e mesmo número) de `listarFitidsJaBaixados`. */
const IDS_POR_PEDIDO = 100;

/**
 * O SALDO DE UMA LISTA DE LINHAS, pela view (C da rodada 2, `12.1`/`12.3`).
 *
 * 🔴 Existe porque a regra do valor de face é do DOMÍNIO, não da tela de
 * Contas: Lançamentos também desenha título com baixa (é `transacoes`), e
 * precisa saber quanto já foi baixado para travar a célula do face. O saldo vem
 * PRONTO do banco (`saldo_do_titulo`, dentro da view) — nunca somado aqui, que
 * é o que a spec §4.2 proíbe e o que cairia no teto de 1.000 linhas em silêncio.
 *
 * A view NÃO filtra por `efetivada` (comentário da 0068): título recém-
 * liquidado volta com `saldo = 0`, e é isso que trava o face dele também.
 *
 * Id que a view não devolveu (a RLS recortou, a linha sumiu) simplesmente NÃO
 * entra no mapa — quem chama trata a ausência como "não sei" e fecha a célula.
 */
export async function listarSaldosDeTitulos(
  espacoId: UUID,
  ids: readonly UUID[],
): Promise<Map<string, TituloEmAberto>> {
  const unicos = [...new Set(ids)];
  const porId = new Map<string, TituloEmAberto>();
  for (let i = 0; i < unicos.length; i += IDS_POR_PEDIDO) {
    const lote = unicos.slice(i, i + IDS_POR_PEDIDO);
    const { data, error } = await supabase
      .from('titulos_em_aberto')
      .select(COLUNAS_TITULO_EM_ABERTO)
      .eq('espaco_id', espacoId)
      .in('id', lote);
    //  FAIL-CLOSED: permissão recusada é ERRO, nunca mapa vazio silencioso.
    if (error) throw error;
    for (const titulo of (data ?? []).map(mapearTituloEmAberto)) porId.set(titulo.id, titulo);
  }
  return porId;
}

/** UM título pela sua linha na view — é daqui que o "Conferir" tira `conta_id` e `saldo`. */
export async function buscarTituloEmAberto(id: UUID): Promise<TituloEmAberto | null> {
  const { data, error } = await supabase
    .from('titulos_em_aberto')
    .select(COLUNAS_TITULO_EM_ABERTO)
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  return data === null ? null : mapearTituloEmAberto(data);
}

/** O livro de baixas de UM título, do mais recente ao mais antigo (`0067`, bloco 1). */
export async function listarBaixas(transacaoId: UUID): Promise<Baixa[]> {
  const { data, error } = await supabase
    .from('titulo_baixas')
    .select(COLUNAS_BAIXA)
    .eq('transacao_id', transacaoId)
    .order('data_baixa', { ascending: false })
    .order('criado_em', { ascending: false });
  if (error) throw error;
  return (data ?? []).map(mapearBaixa);
}

/**
 * Registra uma baixa (`baixar_titulo`, `0067` bloco 3). A RPC recusa sozinha
 * quem não tem o verbo `baixar_titulo` (`42501`), baixa maior que o saldo,
 * espaço pessoal e conta de outro espaço (`22023`) — **este arquivo não
 * duplica nenhuma dessas regras**: quem decide é o banco.
 */
export async function baixarTitulo(e: BaixaInput): Promise<ResultadoDeBaixa> {
  const { data, error } = await supabase.rpc('baixar_titulo', {
    p_transacao: e.transacaoId,
    p_valor: e.valor,
    //  🔴 `null` é legítimo e significa "hoje no calendário do espaço": a RPC
    //  resolve `coalesce(p_data, hoje_no_espaco(v_espaco))` (0067:326), e
    //  `hoje_no_espaco` está revogada de `authenticated`. NUNCA substituir por
    //  `new Date()` — é o fuso do navegador, e a data da baixa mentiria.
    p_data: e.data,
    p_conta: e.contaId,
    p_juros: e.juros ?? 0,
    p_multa: e.multa ?? 0,
    p_desconto: e.desconto ?? 0,
    p_origem: e.origem ?? 'manual',
    p_fitid: e.fitid ?? null,
  });
  if (error) throw error;
  return mapearResultadoDeBaixa(data);
}

/** Desfaz uma baixa (`estornar_baixa`, `0067`). Recusa com `55000` se a conciliação daquela conta e data já fechou. */
export async function estornarBaixa(baixaId: UUID): Promise<ResultadoDeBaixa> {
  const { data, error } = await supabase.rpc('estornar_baixa', { p_baixa: baixaId });
  if (error) throw error;
  return mapearResultadoDeBaixa(data, 'estornar_baixa');
}

/**
 * Desfaz a baixa de um título do qual só se conhece o **id do título** — o caso
 * de desmarcar o checkbox da lista (dívida 24, spec §6.3).
 *
 * 🔴 **`estornar_baixa` recebe o id da BAIXA, não o do título**, e a tela não
 * tem esse id: o que ela mostra é a linha do título.
 *
 * 🔴 **Mais de uma baixa não é "desfazer um clique".** Um título com duas
 * parciais não tem resposta óbvia para "desmarcar"; escolher uma pelo
 * implementador seria apagar dinheiro por adivinhação. Nesse caso esta função
 * recusa com `P0002` e **mensagem de domínio**, e a tela manda a pessoa abrir o
 * título para escolher.
 */
export async function estornarUltimaBaixa(transacaoId: UUID): Promise<ResultadoDeBaixa> {
  const baixas = await listarBaixas(transacaoId);
  if (baixas.length === 0) {
    throw new ErroDeTitulo('P0002', 'Este título não tem baixa registrada para estornar.');
  }
  if (baixas.length > 1) {
    throw new ErroDeTitulo(
      'P0002',
      'Este título tem mais de uma baixa. Abra o título para escolher qual estornar.',
    );
  }
  return estornarBaixa(baixas[0].id);
}
