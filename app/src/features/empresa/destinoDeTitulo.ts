import { paths } from '../../routes/paths';

export type AbaDeTitulos = 'pagar' | 'receber' | 'conferir';

/**
 * A ÚNICA construção do deep link de um título pendente.
 *
 * Ponto (e) do inventário da absorção: até 16/09 `AgendaVencimentos.tsx:54`
 * montava `${paths.empresaPendencias}?aba=...` na mão, e `eixo-saida-entrada
 * .spec.ts:287` provava o href literal. Com a absorção da fase Contas o
 * destino muda — e um destino escrito à mão em cada chamador é um destino que
 * alguém esquece. Aqui muda o CORPO desta função e todo o app segue.
 */
export function destinoDeTitulo(aba: AbaDeTitulos): string {
  return `${paths.empresaPendencias}?aba=${aba}`;
}
