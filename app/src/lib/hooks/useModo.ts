import { useMemo } from 'react';
import { type Modo, modoAtual } from '../modo';

/** O modo não muda durante a vida da aba — memo com dependência vazia basta. */
export function useModo(): Modo {
  return useMemo(() => modoAtual(), []);
}
