/**
 * Qual das duas portas do Volt está sendo servida (spec D1).
 *
 * Um deploy só, dois domínios: a decisão é por hostname, em runtime. O padrão é
 * `pessoal` de propósito — hostname desconhecido nunca deve virar a porta de
 * empresa por acidente, e o app pessoal é o que já está no ar.
 *
 * O casamento é ANCORADO (não usa `includes`): falsos positivos como
 * `notempresa.volt.app.br` ou `minha-empresa.io` devem cair em `pessoal`.
 */
export type Modo = 'pessoal' | 'empresa';

/** Conjunto exato de hostnames conhecidos da porta de empresa. */
const HOSTNAMES_EMPRESA_EXATOS = [
  'volt-empresa.vercel.app',
  'empresa.volt.app.br',
] as const;

/** Regex ancorado para previews da Vercel do projeto de empresa. */
const REGEX_PREVIEW_VERCEL_EMPRESA = /^volt-empresa(-[a-z0-9-]+)?\.vercel\.app$/;

export function modoPorHostname(hostname: string, forcado?: string): Modo {
  if (forcado === 'empresa' || forcado === 'pessoal') return forcado;
  const h = hostname.toLowerCase();
  return (
    HOSTNAMES_EMPRESA_EXATOS.includes(h as typeof HOSTNAMES_EMPRESA_EXATOS[number]) ||
    REGEX_PREVIEW_VERCEL_EMPRESA.test(h)
  )
    ? 'empresa'
    : 'pessoal';
}

/** Modo desta aba. `VITE_MODO` existe para o desenvolvimento local e para o CI. */
export function modoAtual(): Modo {
  const hostname = typeof window === 'undefined' ? '' : window.location.hostname;
  const forcado = (import.meta?.env as Record<string, any> | undefined)?.VITE_MODO as string | undefined;
  return modoPorHostname(hostname, forcado);
}
