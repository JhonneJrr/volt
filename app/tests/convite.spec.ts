/**
 * T8 — o CONVITE PENDENTE: uso único e decisão de rota.
 *
 * Node puro (`lib/convite.ts` não importa React nem Supabase). O teste que
 * importa é o do uso único: `aceitar_convite` só funciona uma vez no banco, e o
 * StrictMode do React dispara todo efeito duas vezes em desenvolvimento — se a
 * trava não estivesse no ato de LER (que apaga), todo convite pareceria queimado
 * já no primeiro uso.
 */
import { test, expect } from 'playwright/test';
import {
  CHAVE_CONVITE,
  VALIDADE_CONVITE_MS,
  consumirConvite,
  decidirRotaConvite,
  guardarConvite,
  lerConvite,
  lerConvitePendente,
  limparConvite,
  normalizarToken,
  serializarConvite,
} from '../src/lib/convite';

const AGORA = Date.UTC(2026, 7, 6, 12, 0, 0);
const TOKEN = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';

// ── Normalização ────────────────────────────────────────────────────────────

test('o token é normalizado como ele chega do mundo real', () => {
  // O banco gera `encode(gen_random_bytes(16), 'hex')`: 32 caracteres
  // hexadecimais MINÚSCULOS. O que chega colado do WhatsApp tem espaço, quebra
  // de linha e a maiúscula que o teclado do celular inventou.
  expect(normalizarToken(` ${TOKEN} `.toUpperCase())).toBe(TOKEN);
  expect(normalizarToken('a1b2-c3d4 e5f6-0718293a4b5c6d7e8f90')).toBe(TOKEN);
  expect(normalizarToken('')).toBe('');
});

// ── A marca do localStorage ─────────────────────────────────────────────────

test('a marca sobrevive à ida e volta, e o token volta normalizado', () => {
  expect(lerConvitePendente(serializarConvite(TOKEN.toUpperCase(), AGORA), AGORA)).toBe(TOKEN);
});

test('chave ausente, vazia ou corrompida não vira convite pendente', () => {
  expect(lerConvitePendente(null, AGORA)).toBeNull();
  expect(lerConvitePendente('', AGORA)).toBeNull();
  expect(lerConvitePendente('{isso não é json', AGORA)).toBeNull();
  expect(lerConvitePendente('"só uma string"', AGORA)).toBeNull();
  expect(lerConvitePendente(JSON.stringify({ em: AGORA }), AGORA)).toBeNull();
  expect(lerConvitePendente(JSON.stringify({ token: '', em: AGORA }), AGORA)).toBeNull();
  expect(lerConvitePendente(JSON.stringify({ token: TOKEN }), AGORA)).toBeNull();
  expect(lerConvitePendente(JSON.stringify({ token: TOKEN, em: 'ontem' }), AGORA)).toBeNull();
});

test('a marca vale os mesmos 7 dias do convite no banco — e nem um instante a mais', () => {
  const marca = serializarConvite(TOKEN, AGORA);
  expect(lerConvitePendente(marca, AGORA + VALIDADE_CONVITE_MS - 1)).toBe(TOKEN);
  expect(lerConvitePendente(marca, AGORA + VALIDADE_CONVITE_MS + 1)).toBeNull();
  // Relógio do aparelho adiantado: marca "do futuro" também não vale.
  expect(lerConvitePendente(marca, AGORA - 1)).toBeNull();
});

// ── A decisão de rota ───────────────────────────────────────────────────────

test('sem convite pendente ninguém é desviado — nem com sessão, nem sem', () => {
  // É o equivalente aqui do teste de aceite da fase: quem nunca clicou num
  // convite não vê nada de novo acontecer no app.
  expect(decidirRotaConvite({ temSessao: true, token: null })).toBe('app');
  expect(decidirRotaConvite({ temSessao: false, token: null })).toBe('app');
  expect(decidirRotaConvite({ temSessao: true, token: '' })).toBe('app');
});

test('com convite: com sessão consome; sem sessão vai ao login (e o token FICA)', () => {
  expect(decidirRotaConvite({ temSessao: true, token: TOKEN })).toBe('consumir');
  expect(decidirRotaConvite({ temSessao: false, token: TOKEN })).toBe('login');
});

// ── O USO ÚNICO ─────────────────────────────────────────────────────────────

test.describe('uso único (com localStorage simulado)', () => {
  // `lib/convite.ts` fala com `window.localStorage`, que não existe em Node.
  // Um `window` mínimo é montado aqui e DESMONTADO no fim: outros arquivos de
  // teste do projeto `unit` dependem de `typeof window === 'undefined'` para
  // exercitar o caminho "sem navegador", e vazá-lo mudaria o que eles medem.
  const guardado = new Map<string, string>();
  const janelaOriginal = (globalThis as { window?: unknown }).window;

  test.beforeEach(() => {
    guardado.clear();
    (globalThis as { window?: unknown }).window = {
      localStorage: {
        getItem: (chave: string) => guardado.get(chave) ?? null,
        setItem: (chave: string, valor: string) => void guardado.set(chave, valor),
        removeItem: (chave: string) => void guardado.delete(chave),
      },
    };
  });

  test.afterEach(() => {
    if (janelaOriginal === undefined) delete (globalThis as { window?: unknown }).window;
    else (globalThis as { window?: unknown }).window = janelaOriginal;
  });

  test('consumir LÊ E APAGA: a segunda chamada devolve null', () => {
    guardarConvite(TOKEN);
    expect(guardado.has(CHAVE_CONVITE)).toBe(true);

    // A primeira passagem entrega o token…
    expect(consumirConvite()).toBe(TOKEN);
    // …e a segunda — StrictMode, remount de rota, outra aba — não chama nada.
    expect(consumirConvite()).toBeNull();
    expect(consumirConvite()).toBeNull();
    expect(guardado.has(CHAVE_CONVITE)).toBe(false);
  });

  test('ler NÃO apaga: o gate do ProtectedRoute pode olhar quantas vezes quiser', () => {
    // O gate roda a cada render. Se a leitura consumisse, o desvio para
    // `/convite` sumiria antes de a página chegar a chamar a RPC.
    guardarConvite(TOKEN);
    expect(lerConvite()).toBe(TOKEN);
    expect(lerConvite()).toBe(TOKEN);
    expect(consumirConvite()).toBe(TOKEN);
    expect(lerConvite()).toBeNull();
  });

  test('token vazio não é guardado (link truncado não vira convite pendente)', () => {
    guardarConvite('   ');
    expect(guardado.has(CHAVE_CONVITE)).toBe(false);
    expect(lerConvite()).toBeNull();
  });

  test('limpar é idempotente', () => {
    guardarConvite(TOKEN);
    limparConvite();
    limparConvite();
    expect(lerConvite()).toBeNull();
  });
});
