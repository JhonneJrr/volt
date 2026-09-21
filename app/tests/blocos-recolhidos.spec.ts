/**
 * O estado dos blocos recolhiveis do Volt Empresa, em Node puro.
 *
 * Por que aqui e nao num teste de browser: o caso que mais importa e o
 * `localStorage` LANCANDO -- Safari em navegacao privada faz o ACESSOR lancar,
 * e um throw nao tratado derruba a ContasPage inteira por causa de uma
 * preferencia cosmetica (spec 2026-09-21, R12). Reproduzir isso num Chromium
 * e fragil; substituir o acessor em Node e exato. E o molde e o de
 * `nav-empresa-estado.spec.ts`, de proposito.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'playwright/test';
import {
  PREFIXO_BLOCO_RECOLHIDO,
  chaveDeBloco,
  gravarBlocoRecolhido,
  lerBlocoRecolhido,
} from '../src/components/ui/recolhivelEstado';
import { BLOCOS_DE_CONTAS, RECOLHIVEIS_POR_ANCORA, TELA_CONTAS } from '../src/features/empresa/blocosDeContas';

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

test('a chave e por TELA e por BLOCO, no prefixo do padrao da casa', () => {
  expect(PREFIXO_BLOCO_RECOLHIDO).toBe('volt.blocos');
  expect(chaveDeBloco('contas', 'posicao')).toBe('volt.blocos.contas.posicao');
  expect(chaveDeBloco('dre', 'posicao')).toBe('volt.blocos.dre.posicao');
  // Duas telas diferentes NAO compartilham memoria (a decisao do dono).
  expect(chaveDeBloco('contas', 'posicao')).not.toBe(chaveDeBloco('dre', 'posicao'));
});

test('na primeira visita TUDO abre: sem nada guardado, o bloco nasce expandido', () => {
  const restaurar = comArmazenamento(armazenamentoDeMemoria());
  try {
    for (const bloco of BLOCOS_DE_CONTAS) {
      expect(lerBlocoRecolhido(TELA_CONTAS, bloco), bloco).toBe(false);
    }
  } finally {
    restaurar();
  }
});

test('le o valor guardado: "1" e recolhido, "0" e aberto, lixo e aberto', () => {
  for (const [guardado, esperado] of [['1', true], ['0', false], ['sim', false], ['', false]] as const) {
    const restaurar = comArmazenamento(
      armazenamentoDeMemoria({ [chaveDeBloco('contas', 'fluxo')]: guardado }),
    );
    try {
      expect(lerBlocoRecolhido('contas', 'fluxo'), `guardado=${JSON.stringify(guardado)}`).toBe(esperado);
    } finally {
      restaurar();
    }
  }
});

test('grava "1" / "0" na chave certa, e nao encosta na chave de outro bloco', () => {
  const memoria = armazenamentoDeMemoria();
  const restaurar = comArmazenamento(memoria);
  try {
    gravarBlocoRecolhido('contas', 'extrato', true);
    expect(memoria.getItem('volt.blocos.contas.extrato')).toBe('1');
    expect(memoria.getItem('volt.blocos.contas.fluxo')).toBe(null); // o vizinho nao foi tocado
    gravarBlocoRecolhido('contas', 'extrato', false);
    expect(memoria.getItem('volt.blocos.contas.extrato')).toBe('0');
  } finally {
    restaurar();
  }
});

test('localStorage que LANCA nao derruba nada: le ABERTO e a escrita e silenciosa', () => {
  const restaurar = comArmazenamento(QUE_LANCA);
  try {
    expect(lerBlocoRecolhido('contas', 'posicao')).toBe(false);
    expect(() => gravarBlocoRecolhido('contas', 'posicao', true)).not.toThrow();
  } finally {
    restaurar();
  }
});

test('localStorage AUSENTE (SSR, ambiente sem DOM) tambem nao derruba', () => {
  const restaurar = comArmazenamento(undefined);
  try {
    expect(lerBlocoRecolhido('contas', 'posicao')).toBe(false);
    expect(() => gravarBlocoRecolhido('contas', 'posicao', true)).not.toThrow();
  } finally {
    restaurar();
  }
});

// ── O inventario: os dois mapas nao podem divergir (risco R7) ────────────────

test('os SETE blocos recolhiveis sao os sete `data-bloco` que os componentes desenham', () => {
  expect(BLOCOS_DE_CONTAS).toEqual([
    'posicao', 'contas', 'cartao', 'titulos', 'conciliacao', 'extrato', 'fluxo',
  ]);
  const financeiro = join(process.cwd(), 'src', 'features', 'empresa', 'components', 'financeiro');
  const arquivos: Record<string, string> = {
    posicao: 'PosicaoDeCaixa.tsx',
    contas: 'CadastroDeContas.tsx',
    cartao: 'CartaoDeCredito.tsx',
    titulos: 'TitulosPorFaixa.tsx',
    conciliacao: 'PainelDeConciliacao.tsx',
    extrato: 'ExtratoDaConta.tsx',
    fluxo: 'FluxoDeCaixa.tsx',
  };
  // Ancora positiva: a varredura leu arquivo de verdade.
  expect(Object.keys(arquivos)).toEqual([...BLOCOS_DE_CONTAS]);
  for (const bloco of BLOCOS_DE_CONTAS) {
    const codigo = readFileSync(join(financeiro, arquivos[bloco]), 'utf8');
    expect(codigo, arquivos[bloco]).toContain(`data-bloco="${bloco}"`);
  }
});

test('o mapa ancora -> recolhiveis cobre as SEIS ancoras da ContasPage, e so elas', () => {
  const contas = readFileSync(
    join(process.cwd(), 'src', 'features', 'empresa', 'pages', 'ContasPage.tsx'),
    'utf8',
  );
  // As ancoras como a ContasPage as escreve: literais `id: 'bloco-*'` mais a
  // constante `ANCORA_DOS_TITULOS`, que vale 'bloco-titulos'.
  const literais = [...contas.matchAll(/\{ id: '(bloco-[a-z]+)'/g)].map((m) => m[1]);
  expect(contas).toContain('{ id: ANCORA_DOS_TITULOS, rotulo:'); // ancora positiva (e o tripwire da absorcao)
  const ancoras = new Set([...literais, 'bloco-titulos']);
  expect(ancoras.size).toBe(6);
  expect(new Set(Object.keys(RECOLHIVEIS_POR_ANCORA))).toEqual(ancoras);
  // E todo recolhivel mora em exatamente uma ancora.
  const achatado = Object.values(RECOLHIVEIS_POR_ANCORA).flat();
  expect([...achatado].sort()).toEqual([...BLOCOS_DE_CONTAS].sort());
  expect(RECOLHIVEIS_POR_ANCORA['bloco-contas']).toEqual(['contas', 'cartao']);
});
