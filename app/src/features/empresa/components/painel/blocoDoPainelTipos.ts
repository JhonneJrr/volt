import type { ReactNode } from 'react';
import type { IdDoBloco } from './registroDeBlocos';

/** A tela do Painel na chave do `Recolhivel` (o armazenamento não é lido: o Painel é controlado). */
export const TELA_PAINEL = 'painel';

/** O `layoutId` do número-chave de um bloco (§5.6). */
export function idDaChave(bloco: IdDoBloco): string {
  return `chave-${bloco}`;
}

/** O que TODO corpo de bloco recebe da lista (Task 19). */
export interface PropsDeBloco {
  recolhido: boolean;
  aoAlternar: () => void;
  /** Os controles do modo Personalizar (Task 21): alça, subir/descer, esconder. */
  controles?: ReactNode;
  /** A posição na chegada em cascata (§8.3) e quantos chegam juntos. */
  indiceDeChegada: number;
  totalNaChegada: number;
}
