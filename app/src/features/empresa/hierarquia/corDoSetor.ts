/**
 * A cor com que um setor aparece — na Hierarquia, no gráfico, na DRE, no
 * filtro. Uma função só, para que o mesmo setor nunca saia de duas cores em
 * duas telas.
 *
 * Esse é o defeito de hoje: a cor da barra do "gasto por setor" é a posição
 * que a linha calhou de ocupar na paleta, então trocar o período pode trocar a
 * cor do mesmo setor.
 *
 * Setor sem cor escolhida não fica sem cor: deriva uma da própria id, de forma
 * determinística. Estável entre sessões e dispositivos, sem gravar nada.
 */
import { CATEGORICAL_PALETTE } from '../../../components/charts/palette';
import type { UUID } from '../../../types';

/**
 * Cinza da coluna "Sem setor". Fora da paleta de propósito: ausência não é uma
 * categoria a mais e não pode competir visualmente com setor de verdade.
 */
export const COR_SEM_SETOR = '#9d99b4';

/** Soma posicional estável — espalha ids em N baldes sem depender de hash nativo. */
function indiceEstavel(texto: string, baldes: number): number {
  let soma = 0;
  for (let i = 0; i < texto.length; i += 1) soma = (soma * 31 + texto.charCodeAt(i)) % 100000;
  return soma % baldes;
}

export function corDoSetor(setor: { id: UUID | null; cor: string | null }): string {
  if (setor.cor !== null && setor.cor !== '') return setor.cor;
  if (setor.id === null) return COR_SEM_SETOR;
  return CATEGORICAL_PALETTE[indiceEstavel(setor.id, CATEGORICAL_PALETTE.length)]!;
}
