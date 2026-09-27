import { useEffect, useState } from 'react';
import type { RefObject } from 'react';

/**
 * "Este elemento já apareceu na tela?" (spec §8.3) — UM `IntersectionObserver`
 * compartilhado pela página inteira. Avisa UMA vez e para de observar: o número
 * conta na primeira aparição e não reconta ao rolar de volta (D18).
 *
 * `habilitado = false` enquanto o dado não chegou (esqueleto): o número só
 * "aparece" quando há o que contar. Bloco recolhido fica em `display: none` e
 * não cruza a tela; bloco escondido nem monta.
 */
const ouvintes = new Map<Element, () => void>();
let observador: IntersectionObserver | null = null;

/** A lógica do observador, pura (testada em Node). */
export function processarEntradas(
  entradas: readonly { target: Element; isIntersecting: boolean }[],
  registro: Map<Element, () => void>,
  parar: (el: Element) => void,
): void {
  for (const entrada of entradas) {
    if (!entrada.isIntersecting) continue;
    const avisar = registro.get(entrada.target);
    if (avisar === undefined) continue;
    registro.delete(entrada.target);
    parar(entrada.target);
    avisar();
  }
}

function observadorCompartilhado(): IntersectionObserver {
  if (observador === null) {
    observador = new IntersectionObserver(
      (entradas) => processarEntradas(entradas, ouvintes, (el) => observador?.unobserve(el)),
      { threshold: 0.1 },
    );
  }
  return observador;
}

export function useApareceu<T extends Element>(ref: RefObject<T | null>, habilitado = true): boolean {
  const [apareceu, setApareceu] = useState(false);
  useEffect(() => {
    if (apareceu || !habilitado) return;
    const el = ref.current;
    if (el === null) return;
    if (typeof IntersectionObserver === 'undefined') {
      setApareceu(true);
      return;
    }
    ouvintes.set(el, () => setApareceu(true));
    observadorCompartilhado().observe(el);
    return () => {
      ouvintes.delete(el);
      observador?.unobserve(el);
    };
  }, [apareceu, habilitado, ref]);
  return apareceu;
}
