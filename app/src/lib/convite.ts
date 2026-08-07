/**
 * O CONVITE PENDENTE — a lógica PURA do link `/convite/<token>`.
 *
 * Módulo puro de propósito (sem React, sem Supabase, sem DOM no caminho de
 * decisão), pelo mesmo motivo de `lib/onboarding.ts`: é o que permite provar em
 * Node o único invariante que dói se quebrar — **o token é consumido UMA vez**.
 *
 * ── Por que o token mora no localStorage, e não na URL ──────────────────────
 * O convite chega por WhatsApp (não há e-mail de produto). Quem clica pode:
 *   (a) já ter sessão      → consome na hora;
 *   (b) não ter conta      → cadastra, RECEBE UM E-MAIL de confirmação, clica
 *                            no link do e-mail e volta para a RAIZ do app —
 *                            outra aba, outra URL, sem nenhum vestígio do
 *                            `/convite/<token>` original;
 *   (c) ter conta e estar deslogado → passa pelo `/login`, que também não
 *                            preserva a URL de origem.
 * Nos casos (b) e (c) a URL some. O `localStorage` sobrevive aos dois — é o
 * mesmo raciocínio da marca `volt.onboarding` (T7), e a mesma chave de prefixo.
 *
 * ── Por que "consumir" é LER-E-APAGAR, numa função só ────────────────────────
 * `aceitar_convite` é de USO ÚNICO no banco: a segunda chamada com o mesmo
 * token devolve "Convite inválido ou expirado" — mensagem correta para quem
 * tenta reusar um convite e péssima para quem acabou de entrar e só viu a tela
 * renderizar duas vezes. E ela RENDERIZA duas vezes: o `StrictMode` do React
 * monta, desmonta e remonta cada componente em desenvolvimento, disparando os
 * efeitos duas vezes de propósito. `consumirConvite()` apaga a chave ANTES de
 * devolver o token, então a segunda passagem — de qualquer origem: StrictMode,
 * remount de rota, dois componentes ouvindo — encontra `null` e não chama nada.
 * Guardar um `useRef` na tela protege só contra o caso da mesma instância;
 * apagar a chave protege contra todos. A tela faz as duas coisas.
 */

/** Chave do localStorage. Prefixo `volt.`, como `volt.espacoAtivo` e `volt.onboarding`. */
export const CHAVE_CONVITE = 'volt.convite';

/**
 * Validade da marca — os mesmos 7 dias que a 0022 dá ao convite
 * (`expira_em default now() + interval '7 days'`). Guardar por mais tempo só
 * produziria uma tela de erro na cara de quem voltou meses depois; o banco é
 * quem decide de verdade, isto aqui é higiene do navegador.
 */
export const VALIDADE_CONVITE_MS = 7 * 24 * 60 * 60 * 1000;

/** O que a rota de captura grava no localStorage. */
export interface MarcaConvite {
  /** Token normalizado (32 hex). */
  token: string;
  /** Instante da captura, em ms (`Date.now()`). */
  em: number;
}

/**
 * Normaliza o token como ele chega ao mundo real: colado do WhatsApp com espaço
 * no fim, quebrado por um hífen que o app de mensagem inseriu, ou com a primeira
 * letra maiúscula pelo autocorretor do teclado. O token do banco é
 * `encode(gen_random_bytes(16), 'hex')` — 32 caracteres hexadecimais MINÚSCULOS
 * —, então minúsculo e sem separador é sempre a forma certa.
 */
export function normalizarToken(bruto: string): string {
  return bruto.replace(/[\s-]/g, '').toLowerCase();
}

/** Serializa a marca. Separado do `window` para o teste alimentar `lerConvitePendente`. */
export function serializarConvite(token: string, agoraMs: number = Date.now()): string {
  return JSON.stringify({ token: normalizarToken(token), em: agoraMs } satisfies MarcaConvite);
}

/**
 * Lê a marca CRUA (ou `null` quando a chave não existe) e devolve o token a
 * consumir, ou `null` para "não há convite pendente".
 *
 * Função pura: recebe o texto e o relógio, não toca em `window`.
 */
export function lerConvitePendente(bruta: string | null, agoraMs: number = Date.now()): string | null {
  if (bruta === null || bruta === '') return null;

  let dado: unknown;
  try {
    dado = JSON.parse(bruta);
  } catch {
    // Chave corrompida (ou escrita por outra versão do app): trata como ausente.
    return null;
  }

  if (typeof dado !== 'object' || dado === null) return null;
  const marca = dado as Partial<MarcaConvite>;
  if (typeof marca.token !== 'string' || marca.token === '') return null;
  if (typeof marca.em !== 'number' || !Number.isFinite(marca.em)) return null;

  // `em` no futuro (relógio do aparelho mexido) conta como fora da janela.
  const idade = agoraMs - marca.em;
  if (idade < 0 || idade > VALIDADE_CONVITE_MS) return null;

  return marca.token;
}

/** Para onde a pessoa vai depois de o app ver um convite pendente. */
export type RotaConvite = 'consumir' | 'login' | 'app';

/**
 * A DECISÃO DE ROTA, isolada do React para poder ser provada em Node.
 *
 * - sem token → `app`: ninguém é desviado por causa de uma chave que não existe
 *   (é o equivalente aqui do "usuário antigo não vê nada novo").
 * - token + sessão → `consumir`: a RPC `aceitar_convite` exige `auth.uid()`.
 * - token sem sessão → `login`: o token FICA guardado; quem volta com sessão
 *   cai no caso anterior, venha do login, do cadastro ou do link do e-mail.
 */
export function decidirRotaConvite({
  temSessao,
  token,
}: {
  temSessao: boolean;
  token: string | null;
}): RotaConvite {
  if (token === null || token === '') return 'app';
  return temSessao ? 'consumir' : 'login';
}

// ── Acesso ao localStorage ──────────────────────────────────────────────────
// Todo acesso vai em try/catch: o Safari em modo privado LANÇA ao tocar em
// `localStorage`. Sem persistência o convite simplesmente não sobrevive ao
// redirect — a pessoa pede um código novo, e nada quebra.

export function guardarConvite(token: string): void {
  if (typeof window === 'undefined') return;
  const normalizado = normalizarToken(token);
  if (normalizado === '') return;
  try {
    window.localStorage.setItem(CHAVE_CONVITE, serializarConvite(normalizado));
  } catch {
    /* ver comentário acima */
  }
}

/** O token pendente, se houver — SEM apagar. Para telas que só querem avisar. */
export function lerConvite(agoraMs: number = Date.now()): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return lerConvitePendente(window.localStorage.getItem(CHAVE_CONVITE), agoraMs);
  } catch {
    return null;
  }
}

export function limparConvite(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(CHAVE_CONVITE);
  } catch {
    /* ver comentário acima */
  }
}

/**
 * LÊ E APAGA numa operação só. É esta função — não um `useRef` — que garante o
 * uso único: ver o cabeçalho do arquivo. Devolve `null` na segunda chamada.
 */
export function consumirConvite(agoraMs: number = Date.now()): string | null {
  const token = lerConvite(agoraMs);
  limparConvite();
  return token;
}
