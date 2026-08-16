/**
 * Qual das duas portas do Volt está sendo servida (spec D1).
 *
 * Um deploy só, dois domínios: a decisão é por hostname, em runtime. O padrão é
 * `pessoal` de propósito — hostname desconhecido nunca deve virar a porta de
 * empresa por acidente, e o app pessoal é o que já está no ar.
 */
export type Modo = 'pessoal' | 'empresa';

/** Marcas que identificam a porta de empresa no hostname. */
const MARCAS_EMPRESA = ['volt-empresa', 'empresa.'] as const;

export function modoPorHostname(hostname: string, forcado?: string): Modo {
  if (forcado === 'empresa' || forcado === 'pessoal') return forcado;
  const h = hostname.toLowerCase();
  return MARCAS_EMPRESA.some((marca) => h.includes(marca)) ? 'empresa' : 'pessoal';
}

/** Modo desta aba. `VITE_MODO` existe para o desenvolvimento local e para o CI. */
export function modoAtual(): Modo {
  const hostname = typeof window === 'undefined' ? '' : window.location.hostname;
  return modoPorHostname(hostname, import.meta.env.VITE_MODO as string | undefined);
}
