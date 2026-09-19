import { paths } from '../../routes/paths';

export type AbaDeTitulos = 'pagar' | 'receber' | 'conferir';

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
 * Pendências — o destino passou a ser `empresaContas`, na mesma `?aba=`.
 */
export function destinoDeTitulo(aba: AbaDeTitulos): string {
  return `${paths.empresaContas}?aba=${aba}`;
}

/**
 * O destino de um redirect que PRESERVA a busca (T23, ruling R2): o quarto
 * deep link antigo, `/empresa/pendencias`, já carregava `?aba=` (e `?baixa=`,
 * o diálogo de baixa). Um favorito salvo em "Receber" não pode cair em
 * "Pagar": a aba válida passa intacta, a ausente ou desconhecida vira
 * `abaPadrao`, e todo o resto da busca viaja junto.
 *
 * Pura (sem React) de propósito: `rede-da-absorcao.spec.ts` prova cada
 * variante em Node, e `RedirecionarPreservandoAba` só a chama.
 */
export function destinoPreservandoAba(base: string, busca: string, abaPadrao: AbaDeTitulos): string {
  const parametros = new URLSearchParams(busca);
  if (!ehAbaDeTitulos(parametros.get('aba'))) parametros.set('aba', abaPadrao);
  return `${base}?${parametros.toString()}`;
}
