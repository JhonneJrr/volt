import { paths } from '../../routes/paths';

export type AbaDeTitulos = 'pagar' | 'receber' | 'conferir';

/** As duas faixas de vencimento que o bloco de títulos filtra (T-Painel novo, item do Hoje). */
export type FaixaDeVencimento = 'vencidos' | '7dias';

/**
 * A âncora do bloco "A pagar e a receber" na tela única de Contas (T23). É
 * o `id` do bloco em `ContasPage` e o `#` de todo deep link de título: em
 * Pendências a lista era a primeira coisa visível; em Contas ela é o 3º
 * bloco, e sem a âncora quem chega pela Agenda ou por um link salvo cai no
 * topo da página, com a aba certa fora da tela (rodada 1 da T23).
 */
export const ANCORA_DOS_TITULOS = 'bloco-titulos';

/** As três sub-abas do bloco 2 de Contas — a mesma lista que `?aba=` aceita. */
export function ehAbaDeTitulos(valor: string | null): valor is AbaDeTitulos {
  return valor === 'pagar' || valor === 'receber' || valor === 'conferir';
}

/**
 * A ÚNICA construção do deep link de um título pendente.
 *
 * Ponto (e) do inventário da absorção: até 16/09 `AgendaVencimentos.tsx:54`
 * montava `${paths.empresaPendencias}?aba=...` na mão, e `eixo-saida-entrada
 * .spec.ts:287` provava o href literal. Com a absorção da fase Contas o
 * destino muda — e um destino escrito à mão em cada chamador é um destino que
 * alguém esquece. Aqui muda o CORPO desta função e todo o app segue.
 *
 * T23 (16/09): `ContasPage` virou a tela única do Financeiro e absorveu
 * Pendências — o destino passou a ser `empresaContas`, na mesma `?aba=`, com
 * a âncora do bloco de títulos (a página rola até ele e põe o foco no
 * cabeçalho quando os dados chegam).
 *
 * `faixa` (opcional, fase Painel novo): os itens do Hoje filtram além da aba
 * — "vencidos" ou "7dias". Omitido, o retorno é IDÊNTICO ao de antes dele
 * existir: a Agenda e os demais chamadores sem faixa não mudam uma vírgula.
 */
export function destinoDeTitulo(aba: AbaDeTitulos, faixa?: FaixaDeVencimento): string {
  const partefaixa = faixa ? `&faixa=${faixa}` : '';
  return `${paths.empresaContas}?aba=${aba}${partefaixa}#${ANCORA_DOS_TITULOS}`;
}

/**
 * O destino de um redirect que PRESERVA a busca (T23, ruling R2): o quarto
 * deep link antigo, `/empresa/pendencias`, já carregava `?aba=` (e `?baixa=`,
 * o diálogo de baixa). Um favorito salvo em "Receber" não pode cair em
 * "Pagar": a aba válida passa intacta, a ausente ou desconhecida vira
 * `abaPadrao`, e todo o resto da busca viaja junto.
 *
 * O `#hash` que vier também passa; sem hash, o destino leva a âncora do
 * bloco de títulos — o link salvo era da LISTA, e é nela que a pessoa cai.
 *
 * Pura (sem React) de propósito: `rede-da-absorcao.spec.ts` prova cada
 * variante em Node, e `RedirecionarPreservandoAba` só a chama.
 */
export function destinoPreservandoAba(base: string, busca: string, abaPadrao: AbaDeTitulos, hash = ''): string {
  const parametros = new URLSearchParams(busca);
  if (!ehAbaDeTitulos(parametros.get('aba'))) parametros.set('aba', abaPadrao);
  const ancora = hash && hash !== '#' ? hash : `#${ANCORA_DOS_TITULOS}`;
  return `${base}?${parametros.toString()}${ancora}`;
}
