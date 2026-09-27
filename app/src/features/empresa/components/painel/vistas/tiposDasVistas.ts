import type { EstadoDaFonte } from '../resumosDoPainel';

/**
 * O que toda vista de bloco recebe (D-P6): o estado da fonte, o modelo (ou
 * `null` enquanto carrega), o destino do número-líder (`null` sem o verbo do
 * destino — o número vira texto), se o bloco está recolhido (a chave viajou)
 * e o "Tentar de novo".
 */
export interface PropsDeVista<M> {
  estado: EstadoDaFonte;
  modelo: M | null;
  destino: string | null;
  recolhido: boolean;
  aoTentarDeNovo: () => void;
}
