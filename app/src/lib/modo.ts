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

/**
 * A conta pode entrar por esta porta? (Task 8, spec D2)
 *
 * Isto é MENSAGEM, não segurança. Quem protege de verdade é o banco: conta de
 * trabalho não tem espaço pessoal (0026), então mesmo se este gate falhasse ela
 * encontraria o vazio. Nenhuma garantia depende desta função — ver o
 * cabeçalho de `ProtectedRoute.tsx` para onde ela entra no guard.
 */
export function podeEntrar(modo: Modo, tipoConta: 'pessoal' | 'trabalho'): boolean {
  return modo === 'empresa' ? tipoConta === 'trabalho' : tipoConta === 'pessoal';
}

/**
 * URL de cada porta — só para a mensagem abaixo, nunca para decidir o modo
 * (isso é `modoPorHostname`). `URL_PESSOAL` é a de produção, documentada em
 * `DEPLOY.md`. `URL_EMPRESA` é o endereço padrão que a Vercel dá quando o
 * dono criar o projeto de empresa (mesmo padrão do pessoal) — achado da
 * revisão (rodada de correção 1): `empresa.volt.app.br` (o domínio próprio)
 * ainda não existe, é só um hostname já RECONHECIDO em
 * `HOSTNAMES_EMPRESA_EXATOS` para quando ele vier. Troque esta constante para
 * o domínio próprio no dia em que ele existir de verdade — até lá, mandar a
 * mensagem para um domínio que não resolve seria pior que mandar para o
 * `.vercel.app`.
 */
const URL_PESSOAL = 'https://gastoss-pi.vercel.app';
const URL_EMPRESA = 'https://volt-empresa.vercel.app';

/**
 * A frase que a porta errada mostra no login, depois do `signOut` (Task 8).
 * Recebe o modo ERRADO (a porta em que a pessoa está agora) e aponta para a
 * outra. Mesma ressalva de `podeEntrar`: é só texto, não é o que protege.
 */
export function mensagemPortaErrada(modo: Modo): string {
  return modo === 'empresa'
    ? `Esta conta é pessoal. Entre em ${URL_PESSOAL}.`
    : `Esta conta é de empresa. Entre em ${URL_EMPRESA}.`;
}
