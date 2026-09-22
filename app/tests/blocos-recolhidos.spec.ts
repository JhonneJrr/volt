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
import * as React from 'react';
import { expect, test } from 'playwright/test';
import {
  PREFIXO_BLOCO_RECOLHIDO,
  chaveDeBloco,
  gravarBlocoRecolhido,
  lerBlocoRecolhido,
} from '../src/components/ui/recolhivelEstado';
import {
  expandirBloco,
  recolherTodos,
  useBlocoRecolhido,
  useControleDeBlocos,
} from '../src/components/ui/useBlocosRecolhidos';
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

// ── Rodada de conserto: o STORE (fonte unica) e o acessor que LANCA ──────────

/**
 * Roda um hook do React em Node, sem DOM: troca o despachante interno do React
 * por um falso que so sabe `useSyncExternalStore` e, quando o store avisa e o
 * snapshot mudou, RE-RODA o hook -- que e o que o React faz ao re-renderizar.
 * Nao ha `react-dom` nem `jsdom` neste projeto, e o que se quer provar aqui e o
 * CONTRATO com o store (quem assina, quantas vezes e avisado, o que le), nao o
 * reconciliador. Depende do nome interno `__CLIENT_INTERNALS_...` do React 19.
 */
type Despachante = {
  useSyncExternalStore: <T>(assinar: (aviso: () => void) => () => void, snapshot: () => T) => T;
};
const INTERNOS = (React as unknown as { __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: { H: unknown } })
  .__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;

function montarHook<T>(hook: () => T): {
  atual: () => T;
  renders: () => number;
  avisos: () => number;
  desmontar: () => void;
} {
  let valor!: T;
  let renders = 0;
  //  Quantas vezes o STORE chamou o ouvinte -- antes de o React comparar o snapshot.
  //  E a unica forma de contar notificacoes: o re-render ja e deduplicado pelo snapshot.
  let avisos = 0;
  let cancelar: (() => void) | null = null;
  let snapshotAnterior: unknown;
  const despachante: Despachante = {
    useSyncExternalStore(assinar, snapshot) {
      if (cancelar === null) {
        cancelar = assinar(() => {
          avisos += 1;
          //  O React so re-renderiza quando o snapshot MUDOU (Object.is).
          if (!Object.is(snapshotAnterior, snapshot())) rodar();
        });
      }
      snapshotAnterior = snapshot();
      return snapshotAnterior as never;
    },
  };
  function rodar() {
    renders += 1;
    const antes = INTERNOS.H;
    INTERNOS.H = despachante;
    try {
      valor = hook();
    } finally {
      INTERNOS.H = antes;
    }
  }
  rodar();
  return { atual: () => valor, renders: () => renders, avisos: () => avisos, desmontar: () => cancelar?.() };
}

test('duas instancias do hook do MESMO bloco ficam sincronizadas: quem alterna, alterna as duas', () => {
  const restaurar = comArmazenamento(armazenamentoDeMemoria());
  const a = montarHook(() => useBlocoRecolhido('contas', 'posicao'));
  const b = montarHook(() => useBlocoRecolhido('contas', 'posicao'));
  try {
    //  ANCORA POSITIVA: as duas nascem abertas e a chave nao existe.
    expect(a.atual().recolhido).toBe(false);
    expect(b.atual().recolhido).toBe(false);
    expect(globalThis.localStorage.getItem('volt.blocos.contas.posicao')).toBe(null);

    a.atual().alternar();
    expect(a.atual().recolhido).toBe(true);
    expect(b.atual().recolhido).toBe(true); // a outra instancia acompanhou, sem reload
    expect(globalThis.localStorage.getItem('volt.blocos.contas.posicao')).toBe('1');

    b.atual().alternar();
    expect(a.atual().recolhido).toBe(false);
    expect(b.atual().recolhido).toBe(false);
  } finally {
    a.desmontar();
    b.desmontar();
    restaurar();
  }
});

test('o hook de um bloco NAO acorda por causa de outro: o snapshot e booleano por bloco', () => {
  const restaurar = comArmazenamento(armazenamentoDeMemoria());
  const posicao = montarHook(() => useBlocoRecolhido('contas', 'posicao'));
  const fluxo = montarHook(() => useBlocoRecolhido('contas', 'fluxo'));
  try {
    const antes = fluxo.renders();
    posicao.atual().alternar();
    expect(posicao.atual().recolhido).toBe(true); // ANCORA: o que mudou, mudou
    expect(fluxo.atual().recolhido).toBe(false);
    expect(fluxo.renders()).toBe(antes); // o outro bloco nao re-renderizou
  } finally {
    posicao.desmontar();
    fluxo.desmontar();
    restaurar();
  }
});

test('expandirBloco e IDEMPOTENTE: bloco aberto nao grava nada e nao avisa ninguem', () => {
  const memoria = armazenamentoDeMemoria();
  const restaurar = comArmazenamento(memoria);
  const a = montarHook(() => useBlocoRecolhido('contas', 'titulos'));
  try {
    const rendersAntes = a.renders();
    expandirBloco('contas', 'titulos'); // ja aberto
    expect(a.renders()).toBe(rendersAntes);
    expect(memoria.getItem('volt.blocos.contas.titulos')).toBe(null); // nada foi gravado

    //  ANCORA POSITIVA: com o bloco RECOLHIDO, o mesmo comando grava e avisa UMA vez.
    a.atual().alternar();
    expect(a.atual().recolhido).toBe(true);
    const depoisDeRecolher = a.renders();
    expandirBloco('contas', 'titulos');
    expect(a.atual().recolhido).toBe(false);
    expect(a.renders()).toBe(depoisDeRecolher + 1);
    expect(memoria.getItem('volt.blocos.contas.titulos')).toBe('0');

    //  E de novo: aberto outra vez, fica quieto.
    expandirBloco('contas', 'titulos');
    expect(a.renders()).toBe(depoisDeRecolher + 1);
  } finally {
    a.desmontar();
    restaurar();
  }
});

test('recolherTodos grava N blocos e AVISA UMA VEZ SO', () => {
  const memoria = armazenamentoDeMemoria();
  const restaurar = comArmazenamento(memoria);
  const blocos = ['posicao', 'contas', 'cartao'] as const;
  const instancias = blocos.map((b) => montarHook(() => useBlocoRecolhido('contas', b)));
  let avisos = 0;
  const ouvinte = montarHook(() => {
    avisos += 1;
    return useControleDeBlocos('contas', blocos);
  });
  try {
    const antes = avisos;
    recolherTodos('contas', blocos, true);
    //  ANCORA POSITIVA: os tres foram gravados e as tres instancias enxergam.
    for (const b of blocos) expect(memoria.getItem(`volt.blocos.contas.${b}`), b).toBe('1');
    for (const i of instancias) expect(i.atual().recolhido).toBe(true);
    //  Uma unica notificacao do store para CADA assinante (e nao uma por bloco): o
    //  re-render sozinho nao prova isso, porque o React ja deduplica pelo snapshot.
    for (const i of instancias) expect(i.avisos()).toBe(1);
    expect(ouvinte.avisos()).toBe(1);
    for (const i of instancias) expect(i.renders()).toBe(2); // o render inicial + UM
    expect(avisos - antes).toBe(1);
    expect(ouvinte.atual().todosRecolhidos).toBe(true);
  } finally {
    for (const i of instancias) i.desmontar();
    ouvinte.desmontar();
    restaurar();
  }
});

test('o controle "recolher tudo" decide pelo que esta GUARDADO na hora, e um bloco aberto basta para nao ser "tudo recolhido"', () => {
  const memoria = armazenamentoDeMemoria();
  const restaurar = comArmazenamento(memoria);
  const blocos = ['posicao', 'contas'] as const;
  const controle = montarHook(() => useControleDeBlocos('contas', blocos));
  const um = montarHook(() => useBlocoRecolhido('contas', 'contas'));
  try {
    expect(controle.atual().todosRecolhidos).toBe(false);
    controle.atual().alternarTudo(); // nenhum recolhido -> recolhe os dois
    expect(controle.atual().todosRecolhidos).toBe(true);
    expect(um.atual().recolhido).toBe(true); // o bloco individual acompanhou

    um.atual().alternar(); // a pessoa abre UM: ja nao e "tudo recolhido"
    expect(controle.atual().todosRecolhidos).toBe(false);
    controle.atual().alternarTudo(); // ainda ha um recolhido, mas nem todos: recolhe os dois
    expect(controle.atual().todosRecolhidos).toBe(true);
    controle.atual().alternarTudo(); // todos recolhidos -> expande os dois
    expect(memoria.getItem('volt.blocos.contas.posicao')).toBe('0');
    expect(memoria.getItem('volt.blocos.contas.contas')).toBe('0');
    //  Lista vazia nunca e "tudo recolhido" (verdade por vacuidade).
    const vazio = montarHook(() => useControleDeBlocos('contas', []));
    expect(vazio.atual().todosRecolhidos).toBe(false);
    vazio.desmontar();
  } finally {
    controle.desmontar();
    um.desmontar();
    restaurar();
  }
});

/** O ACESSOR `localStorage` lancando -- o cenario real do Safari em navegacao
 *  privada --, diferente de `QUE_LANCA`, onde o objeto existe e so os METODOS lancam. */
function comAcessorQueLanca(): () => void {
  const antes = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get(): Storage {
      throw new Error('SecurityError: o acesso ao armazenamento foi negado');
    },
  });
  return () => {
    if (antes) Object.defineProperty(globalThis, 'localStorage', antes);
    else delete (globalThis as { localStorage?: unknown }).localStorage;
  };
}

test('o ACESSOR do localStorage lancando (Safari privado) nao derruba: le ABERTO, escreve em silencio, o hook segue', () => {
  const restaurar = comAcessorQueLanca();
  try {
    //  ANCORA POSITIVA: o cenario montou de verdade -- tocar no acessor lanca.
    expect(() => globalThis.localStorage).toThrow('SecurityError');

    expect(lerBlocoRecolhido('contas', 'posicao')).toBe(false);
    expect(() => gravarBlocoRecolhido('contas', 'posicao', true)).not.toThrow();

    //  E o store inteiro, pelo hook: nasce aberto, alternar nao lanca (e, sem onde
    //  guardar, continua aberto -- a degradacao e "tudo aberto").
    const h = montarHook(() => useBlocoRecolhido('contas', 'posicao'));
    expect(h.atual().recolhido).toBe(false);
    expect(() => h.atual().alternar()).not.toThrow();
    expect(h.atual().recolhido).toBe(false);
    expect(() => expandirBloco('contas', 'posicao')).not.toThrow();
    expect(() => recolherTodos('contas', ['posicao', 'contas'], true)).not.toThrow();
    h.desmontar();
  } finally {
    restaurar();
  }
});
