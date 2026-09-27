import { createContext, useContext, useSyncExternalStore } from 'react';

/**
 * O `prefers-reduced-motion` NUM LUGAR SÓ (spec 2026-09-26-painel-novo §8.3).
 * Contexto e hooks moram aqui, e o provedor em `movimento.tsx` (D-P5: um
 * `.tsx` que exporta componente não exporta mais nada).
 *
 * Diferente do `useContagemAnimada` antigo (que lia UMA vez), este OUVE a
 * mudança: ligar "reduzir movimento" no sistema com a página aberta vale na hora.
 */
export const ContextoMenosMovimento = createContext<boolean | null>(null);

const CONSULTA = '(prefers-reduced-motion: reduce)';

export function lerMenosMovimento(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia(CONSULTA).matches;
}

function assinar(avisar: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => undefined;
  const consulta = window.matchMedia(CONSULTA);
  consulta.addEventListener('change', avisar);
  return () => consulta.removeEventListener('change', avisar);
}

/** O valor do SISTEMA, ouvindo a mudança. No servidor: `false`. */
export function useMenosMovimentoDoSistema(): boolean {
  return useSyncExternalStore(assinar, lerMenosMovimento, () => false);
}

/** Quem decide é o provedor da página; fora dele, o sistema. */
export function useMenosMovimento(): boolean {
  const doProvedor = useContext(ContextoMenosMovimento);
  const doSistema = useMenosMovimentoDoSistema();
  return doProvedor ?? doSistema;
}
