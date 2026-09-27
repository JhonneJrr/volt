import { createContext, useContext } from 'react';
import type { RefObject } from 'react';
import { DURACAO } from '../../../../lib/movimento';
import type { SentidoDaTroca } from './formulasDoPainel';

/**
 * A frente do tempo (spec §8.3; §6.0a). Na troca de mês, uma linha varre a
 * página pelo lado de onde o mês vem: indo para o mês SEGUINTE, ela entra
 * pela DIREITA — o elemento da direita atualiza primeiro. O atraso de cada um
 * é o instante em que a frente cruza a posição horizontal dele.
 */
export function atrasoDaFrente(
  centroX: number,
  largura: number,
  sentido: SentidoDaTroca,
  duracaoMs: number = DURACAO.frente,
): number {
  if (sentido === 'nenhum' || largura <= 0) return 0;
  const fracao = Math.min(1, Math.max(0, centroX / largura));
  return Math.round((sentido === 'frente' ? 1 - fracao : fracao) * duracaoMs);
}

export interface ValorDaFrente {
  versao: number;
  atrasoDe: (el: Element | null) => number;
}

export const ContextoDaFrente = createContext<ValorDaFrente>({ versao: 0, atrasoDe: () => 0 });

/** O atraso DESTE elemento na última passagem. Número de hoje (`segueOMes = false`): zero, sempre. */
export function useAtrasoDaFrente(ref: RefObject<Element | null>, segueOMes: boolean): number {
  const { atrasoDe } = useContext(ContextoDaFrente);
  return segueOMes ? atrasoDe(ref.current) : 0;
}
