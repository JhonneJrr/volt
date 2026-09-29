/**
 * O estado da navegação retrátil do Volt Empresa, em Node puro.
 *
 * Por que aqui e não num teste de browser: o caso que mais importa é
 * `localStorage` LANÇANDO — Safari em navegação privada faz o acessor
 * lançar, e um throw não tratado aqui derruba a casca inteira (spec §4.6).
 * Reproduzir isso num Chromium de teste é possível, mas frágil; substituir o
 * acessor em Node é exato.
 */
import { test, expect } from 'playwright/test';
import {
  CHAVE_NAV_RECOLHIDA,
  ehAtalhoDeRecolher,
  ehCampoDeTexto,
  CHAVE_NAV_RECOLHIDA_PAINEL,
  gravarNavRecolhida,
  gravarNavRecolhidaDoPainel,
  lerNavRecolhida,
  lerNavRecolhidaDoPainel,
  navRecolhidaEfetiva,
} from '../src/features/empresa/navEmpresaEstado';

/** Substitui `globalThis.localStorage` e devolve como restaurar. */
function comArmazenamento(falso: Storage | undefined): () => void {
  const antes = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { value: falso, configurable: true, writable: true });
  return () => {
    if (antes) Object.defineProperty(globalThis, 'localStorage', antes);
    else delete (globalThis as { localStorage?: unknown }).localStorage;
  };
}

function armazenamentoDeMemoria(inicial: Record<string, string> = {}): Storage {
  const mapa = new Map(Object.entries(inicial));
  return {
    get length() { return mapa.size; },
    clear: () => mapa.clear(),
    getItem: (chave: string) => mapa.get(chave) ?? null,
    key: (i: number) => Array.from(mapa.keys())[i] ?? null,
    removeItem: (chave: string) => void mapa.delete(chave),
    setItem: (chave: string, valor: string) => void mapa.set(chave, valor),
  } as Storage;
}

const QUE_LANCA: Storage = {
  get length(): number { throw new Error('SecurityError'); },
  clear() { throw new Error('SecurityError'); },
  getItem() { throw new Error('SecurityError'); },
  key() { throw new Error('SecurityError'); },
  removeItem() { throw new Error('SecurityError'); },
  setItem() { throw new Error('SecurityError'); },
} as Storage;

test('sem nada guardado, a barra nasce ABERTA', () => {
  const restaurar = comArmazenamento(armazenamentoDeMemoria());
  try {
    expect(lerNavRecolhida()).toBe(false);
  } finally {
    restaurar();
  }
});

test('lê o valor guardado: "1" é recolhida, "0" é aberta, lixo é aberta', () => {
  for (const [guardado, esperado] of [['1', true], ['0', false], ['sim', false], ['', false]] as const) {
    const restaurar = comArmazenamento(armazenamentoDeMemoria({ [CHAVE_NAV_RECOLHIDA]: guardado }));
    try {
      expect(lerNavRecolhida(), `guardado=${JSON.stringify(guardado)}`).toBe(esperado);
    } finally {
      restaurar();
    }
  }
});

test('grava "1" / "0" na chave do padrão da casa', () => {
  const memoria = armazenamentoDeMemoria();
  const restaurar = comArmazenamento(memoria);
  try {
    gravarNavRecolhida(true);
    expect(memoria.getItem(CHAVE_NAV_RECOLHIDA)).toBe('1');
    gravarNavRecolhida(false);
    expect(memoria.getItem(CHAVE_NAV_RECOLHIDA)).toBe('0');
  } finally {
    restaurar();
  }
});

test('localStorage que LANÇA não derruba nada: lê Aberta e a escrita é silenciosa', () => {
  const restaurar = comArmazenamento(QUE_LANCA);
  try {
    expect(lerNavRecolhida()).toBe(false);
    expect(() => gravarNavRecolhida(true)).not.toThrow();
  } finally {
    restaurar();
  }
});

test('localStorage AUSENTE (SSR, ambiente sem DOM) também não derruba', () => {
  const restaurar = comArmazenamento(undefined);
  try {
    expect(lerNavRecolhida()).toBe(false);
    expect(() => gravarNavRecolhida(true)).not.toThrow();
  } finally {
    restaurar();
  }
});

test('ehCampoDeTexto reconhece input, textarea e contenteditable — e só eles', () => {
  const falso = (tag: string, editavel: string | null) => ({
    tagName: tag,
    isContentEditable: editavel === 'true',
    getAttribute: (nome: string) => (nome === 'contenteditable' ? editavel : null),
  });
  expect(ehCampoDeTexto(falso('INPUT', null) as unknown as EventTarget)).toBe(true);
  expect(ehCampoDeTexto(falso('TEXTAREA', null) as unknown as EventTarget)).toBe(true);
  expect(ehCampoDeTexto(falso('DIV', 'true') as unknown as EventTarget)).toBe(true);
  expect(ehCampoDeTexto(falso('DIV', null) as unknown as EventTarget)).toBe(false);
  expect(ehCampoDeTexto(falso('A', null) as unknown as EventTarget)).toBe(false);
  expect(ehCampoDeTexto(null)).toBe(false);
});

test('ehAtalhoDeRecolher: Ctrl+B e ⌘B sim; B sozinho não; dentro de campo de texto NÃO', () => {
  const foraDeCampo = { tagName: 'BODY', isContentEditable: false, getAttribute: () => null };
  const dentroDeCampo = { tagName: 'INPUT', isContentEditable: false, getAttribute: () => null };

  expect(ehAtalhoDeRecolher({ ctrlKey: true, metaKey: false, key: 'b', target: foraDeCampo as unknown as EventTarget })).toBe(true);
  expect(ehAtalhoDeRecolher({ ctrlKey: false, metaKey: true, key: 'B', target: foraDeCampo as unknown as EventTarget })).toBe(true);
  expect(ehAtalhoDeRecolher({ ctrlKey: false, metaKey: false, key: 'b', target: foraDeCampo as unknown as EventTarget })).toBe(false);
  expect(ehAtalhoDeRecolher({ ctrlKey: true, metaKey: false, key: 'k', target: foraDeCampo as unknown as EventTarget })).toBe(false);
  // A guarda que o spec §4.4 manda ESCREVER — o listener do Ctrl+K não a tem
  // para o próprio atalho dele, e presumir que existe seria o erro.
  expect(ehAtalhoDeRecolher({ ctrlKey: true, metaKey: false, key: 'b', target: dentroDeCampo as unknown as EventTarget })).toBe(false);
});

test('Painel: sem escolha guardada é null; "1"/"0" viram true/false; lixo e acessor que lança viram null', () => {
  for (const [guardado, esperado] of [[undefined, null], ['1', true], ['0', false], ['sim', null]] as const) {
    const inicial = guardado === undefined ? {} : { [CHAVE_NAV_RECOLHIDA_PAINEL]: guardado };
    const restaurar = comArmazenamento(armazenamentoDeMemoria(inicial));
    try {
      expect(lerNavRecolhidaDoPainel(), `guardado=${String(guardado)}`).toBe(esperado);
    } finally {
      restaurar();
    }
  }
  const restaurar = comArmazenamento(QUE_LANCA);
  try {
    expect(lerNavRecolhidaDoPainel()).toBeNull();
    expect(() => gravarNavRecolhidaDoPainel(true)).not.toThrow();
  } finally {
    restaurar();
  }
});

test('Painel: a escolha do Painel é uma chave própria — não mexe na preferência geral', () => {
  const memoria = armazenamentoDeMemoria();
  const restaurar = comArmazenamento(memoria);
  try {
    gravarNavRecolhidaDoPainel(false);
    expect(lerNavRecolhidaDoPainel()).toBe(false);
    // Âncora positiva: a chave geral segue intocada e a barra geral nasce aberta.
    expect(memoria.getItem(CHAVE_NAV_RECOLHIDA)).toBeNull();
    expect(lerNavRecolhida()).toBe(false);
    gravarNavRecolhida(true);
    expect(lerNavRecolhidaDoPainel()).toBe(false);
  } finally {
    restaurar();
  }
});

test('navRecolhidaEfetiva: fora do Painel vale a geral; no Painel, a escolha dele ou recolhida', () => {
  // Fora do Painel (ou abaixo de lg): preferência geral, a escolha do Painel é ignorada.
  expect(navRecolhidaEfetiva({ noPainelDesktop: false, geral: false, doPainel: true })).toBe(false);
  expect(navRecolhidaEfetiva({ noPainelDesktop: false, geral: true, doPainel: false })).toBe(true);
  // No Painel: sem escolha, recolhida — mesmo com a geral aberta (âncora positiva do padrão).
  expect(navRecolhidaEfetiva({ noPainelDesktop: true, geral: false, doPainel: null })).toBe(true);
  // Com escolha explícita dele, ela prevalece nos dois sentidos.
  expect(navRecolhidaEfetiva({ noPainelDesktop: true, geral: true, doPainel: false })).toBe(false);
  expect(navRecolhidaEfetiva({ noPainelDesktop: true, geral: false, doPainel: true })).toBe(true);
});
