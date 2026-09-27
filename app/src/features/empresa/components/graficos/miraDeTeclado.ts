import { useState } from 'react';
import type { KeyboardEvent } from 'react';

/**
 * A mira por teclado dos gráficos do Painel (spec §8.3, §8.6): Tab entra, as
 * setas percorrem os itens, `Home`/`End` vão às pontas. Pura + hook.
 */
export function proximoIndice(atual: number | null, tecla: string, n: number): number | null {
  if (n <= 0) return null;
  switch (tecla) {
    case 'ArrowRight':
    case 'ArrowDown':
      return atual === null ? 0 : Math.min(n - 1, atual + 1);
    case 'ArrowLeft':
    case 'ArrowUp':
      return atual === null ? 0 : Math.max(0, atual - 1);
    case 'Home':
      return 0;
    case 'End':
      return n - 1;
    default:
      return atual;
  }
}

export function useMiraDeTeclado(n: number): {
  ativo: number | null;
  setAtivo: (i: number | null) => void;
  aoTeclar: (e: KeyboardEvent<HTMLElement>) => void;
} {
  const [ativo, setAtivo] = useState<number | null>(null);
  function aoTeclar(e: KeyboardEvent<HTMLElement>) {
    const proximo = proximoIndice(ativo, e.key, n);
    if (proximo === ativo) return;
    e.preventDefault();
    setAtivo(proximo);
  }
  return { ativo: ativo !== null && ativo >= n ? null : ativo, setAtivo, aoTeclar };
}
