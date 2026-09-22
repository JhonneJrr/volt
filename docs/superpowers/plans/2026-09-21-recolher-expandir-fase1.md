# Recolher e expandir blocos — fase 1 (Contas) — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dar a cada bloco da tela `/empresa/contas` a possibilidade de recolher
e expandir, lembrando por tela e por bloco o que a pessoa deixou, e mostrando um
resumo de uma linha no lugar do bloco recolhido — sem mudar nenhum número,
nenhuma frase e nenhuma ordem do que a fase Contas publicou.

**Architecture:** um componente `Recolhivel` em `app/src/components/ui/`, com o
estado num módulo puro sobre `localStorage` (`volt.blocos.<tela>.<bloco>`) e um
hook com `useSyncExternalStore` como fonte única. `Recolhivel` devolve um
**fragmento** — a `<section data-bloco>` de cada seção continua sendo o pai
direto —, deixa o `<h2>` sempre visível e esconde o corpo com o atributo
`hidden`, **sem desmontar**. O resumo de uma linha sai de funções **puras** que
recebem o que o bloco já tem em mãos.

**Tech Stack:** React 19, TypeScript strict, Tailwind 4, TanStack Query 5,
`lucide-react`, Playwright (projetos `unit` e `visual-empresa`).

**Spec:** `docs/superpowers/specs/2026-09-21-recolher-expandir-design.md`

**Base:** worktree `contas`, branch `worktree-contas`, de `e954eb3` (tudo
publicado). **Nenhuma migration. Nenhum arquivo de `supabase/`.**

---

## Global Constraints

Valem para **toda** tarefa. Não repetidas em cada uma; implícitas em todas.

### Proibições absolutas

- 🔴 **NUNCA `git push`.** O push depende da palavra do dono na hora.
- 🔴 **Nenhuma migration, nenhuma RPC, nenhuma policy.** Esta fase não toca o
  backend. Se alguma tarefa parecer precisar de banco, ela está errada — pare e
  relate.
- 🔴 **O app Pessoal fica fora.** Não tocar `features/gastos`,
  `features/carteira`, `features/consultor`, `features/ajustes`.
  ⚠️ `AddContaDialog` e `ExcluirDialog` são compartilhados com o Pessoal:
  **intocados**.
- 🔴 **Nenhum teste cria usuário real** no Supabase. Em teste de browser,
  intercepte `**/auth/v1/signup` com `page.route` + `route.fulfill` — o helper
  `montar` de `tests/helpers/contasMock.ts` já faz a sessão falsa.
- 🔴 **Nenhum token do Supabase em arquivo versionado.**
- 🔴 Commits em pt-BR **sem acento**, **sem `Co-Authored-By`** e **sem nenhuma
  menção a IA**.
- 🔴 **`impeccable` é a ÚNICA skill de interface.** `frontend-design` e
  `taste-skill` estão **banidas**, inclusive como segunda opinião
  (`docs/HARNESS.md` §11).

### Regras de código

- `lib/` é a **única** porta para o backend. Telas não importam
  `@supabase/supabase-js`. Esta fase não acrescenta nenhuma leitura.
- 🔴 **`cn()` NÃO usa tailwind-merge:** a classe da base do componente vence a
  que você passa. É a raiz do risco R1 da spec.
- **Somas de dinheiro em centavos inteiros** (`Math.round(v * 100)`).
- Quem rola é a **`window`** (`AppShell` usa `min-h-svh`).
- TypeScript **strict**. `oxlint` com `jsx-a11y`: **zero avisos**.
- Ícone de cromo de interface vem de `import { ... } from 'lucide-react'`
  direto, como `AppShellEmpresa.tsx` e `CategoriasDoSetor.tsx` fazem.
  ⚠️ `components/ui/Icone.tsx` (`MAPA_ICONES`) é o registro de ícone **de dado
  do usuário** — não é para isto.

### Regras de teste

- 🔴 **Todo `expect` negativo precisa de âncora positiva** — provar primeiro que
  o cenário montou. Cinco verdes falsos numa noite já custaram caro aqui.
- 🔴 **Asserção por `role`, por texto ou por `data-*`. NUNCA por classe** —
  `cn()` não mescla, então classe não prova o que se vê.
- 🔴 Em teste de tela, `bloquearRestNaoMockado` **primeiro** (o helper `montar`
  já faz) e `numeric` mockado como **string**. Todo spec afere
  `expect(escapou).toEqual([])` no fim quando usa `montar`.
- **Um spec por vez**, em **foreground**, com `timeout` de **600000**, portas
  **5183** e **5184** livres. **Nunca** rodar suíte concorrente com outra
  suíte ou com `npm run build`.
- ⚠️ `| tail` **mascara o exit code do Playwright**. Leia a linha `N passed` /
  `N failed`; não confie no status.
- ⚠️ **Dezenas de falhas de uma vez, ou uma falha que dependa de tempo, é
  contenção antes de ser regressão.** Re-rode isolada antes de investigar.
- ⚠️ **Os testes não são typecheckados pelo `build`** (dívida 255):
  `tsconfig.app.json` inclui só `src`.

### 🔴 A lista do que não pode quebrar

Spec §13. Em resumo, e **nenhuma tarefa pode afrouxar nenhum destes**:

`contas-tela-unica.spec.ts` · `contas-fumaca.spec.ts` ·
`contas-blocos-1-2-3.spec.ts` · `contas-blocos-4-5-6.spec.ts` ·
`contas-dialogos.spec.ts` · `contas-revisao-final.spec.ts` ·
`contas-empresa.spec.ts` · `aging-pendencias.spec.ts` ·
`eixo-saida-entrada.spec.ts` · `rede-da-absorcao.spec.ts` ·
`guarda-de-periodo-fechado.spec.ts` · `cabecalhos-empresa.spec.ts` ·
`contraste-tokens.spec.ts` · `paleta.spec.ts`

🔴 **Dois tripwires leem `ContasPage.tsx` como TEXTO:**
`rede-da-absorcao.spec.ts` exige que a fonte contenha, literalmente,
`{ id: ANCORA_DOS_TITULOS, rotulo:` **e** `useRolarAteAncora(`. Portanto o array
`BLOCOS` **fica onde está** e a função `useRolarAteAncora` **mantém o nome e o
sítio da chamada**. Mexer nisso quebra por sumiço, com mensagem que não explica
nada.

### Onde as decisões visuais são tomadas

🔴 Toda escolha de **tamanho, densidade, cor, posição e transição** é tomada
com **`impeccable`**, dentro das restrições da spec §11. Nenhuma tarefa deste
plano inventa valor solto. Onde o passo disser "decisão visual", invoque
`impeccable` **antes** de escrever o JSX.

---

## File Structure

### Novos

| Arquivo | O que é |
|---|---|
| `app/src/components/ui/recolhivelEstado.ts` | puro: chave, leitura, escrita e o tipo `ResumoDeBloco` |
| `app/src/components/ui/useBlocosRecolhidos.ts` | o store de módulo e os três hooks |
| `app/src/components/ui/Recolhivel.tsx` | o componente |
| `app/src/features/empresa/blocosDeContas.ts` | os sete blocos da tela e o mapa âncora → recolhíveis |
| `app/src/features/empresa/components/financeiro/resumosDeBloco.ts` | as sete funções puras de resumo |
| `app/tests/blocos-recolhidos.spec.ts` | `unit` — estado, hook puro e inventário |
| `app/tests/resumos-de-bloco.spec.ts` | `unit` — as sete funções, nos quatro estados |
| `app/tests/visual-empresa/recolhivel-contas.spec.ts` | `visual-empresa` — o comportamento na tela |

### Modificados

| Arquivo | O que muda |
|---|---|
| `app/src/components/ui/index.ts` | exporta `Recolhivel`, `ResumoDeBloco` e os hooks |
| `app/src/features/empresa/components/financeiro/PosicaoDeCaixa.tsx` | um `return` só + `Recolhivel` |
| `.../CadastroDeContas.tsx` | idem |
| `.../CartaoDeCredito.tsx` | `Recolhivel` (já tem um `return` só) |
| `.../TitulosPorFaixa.tsx` | um `return` só + `Recolhivel` |
| `.../PainelDeConciliacao.tsx` | `Recolhivel` (já tem um `return` só) |
| `.../ExtratoDaConta.tsx` | um `return` só + `Recolhivel` |
| `.../FluxoDeCaixa.tsx` | `Recolhivel` (já tem um `return` só) |
| `app/src/features/empresa/pages/ContasPage.tsx` | `useRolarAteAncora` abre o bloco (T5) e o controle "Recolher tudo" (T6) |
| `docs/ROADMAP-EMPRESA.md` | as dívidas novas (T7) |

---

## Interfaces — o contrato entre as tarefas

```ts
// app/src/components/ui/recolhivelEstado.ts  (T1)
export const PREFIXO_BLOCO_RECOLHIDO = 'volt.blocos';
export function chaveDeBloco(tela: string, bloco: string): string;
export function lerBlocoRecolhido(tela: string, bloco: string): boolean;
export function gravarBlocoRecolhido(tela: string, bloco: string, recolhido: boolean): void;
export type ResumoDeBloco =
  | { estado: 'carregando' }
  | { estado: 'erro' }
  | { estado: 'pronto'; texto: string };

// app/src/components/ui/useBlocosRecolhidos.ts  (T1)
export function useBlocoRecolhido(tela: string, bloco: string): { recolhido: boolean; alternar: () => void };
export function expandirBloco(tela: string, bloco: string): void;
export function recolherTodos(tela: string, blocos: readonly string[], recolhido: boolean): void;
export function useControleDeBlocos(tela: string, blocos: readonly string[]): {
  todosRecolhidos: boolean;
  alternarTudo: () => void;
};

// app/src/features/empresa/blocosDeContas.ts  (T1)
export const TELA_CONTAS = 'contas';
export type BlocoDeContas =
  | 'posicao' | 'contas' | 'cartao' | 'titulos' | 'conciliacao' | 'extrato' | 'fluxo';
export const BLOCOS_DE_CONTAS: readonly BlocoDeContas[];           // os SETE, na ordem da tela
export const RECOLHIVEIS_POR_ANCORA: Record<string, readonly BlocoDeContas[]>;  // as SEIS âncoras

// app/src/components/ui/Recolhivel.tsx  (T2)
export interface RecolhivelProps {
  tela: string;
  bloco: string;
  idDoCabecalho: string;
  cabecalho: ReactNode;
  resumo: ResumoDeBloco;
  children: ReactNode;
}
export function Recolhivel(props: RecolhivelProps): ReactElement;

// app/src/features/empresa/components/financeiro/resumosDeBloco.ts  (T3)
export function resumoDaPosicao(e: {
  erro: boolean; carregando: boolean; contas: number; efetivadoCent: number; aRealizarCent: number;
}): ResumoDeBloco;
export function resumoDoCadastro(e: {
  erro: boolean; carregando: boolean; ativas: number; arquivadas: number;
}): ResumoDeBloco;
export function resumoDoCartao(e: {
  erro: boolean; carregando: boolean; cartoes: number; faturasEmAberto: number;
}): ResumoDeBloco;
export function resumoDosTitulos(e: {
  erro: boolean; carregando: boolean; quantidade: number | null;
  totalAPagar: number | null; totalAReceber: number | null;
}): ResumoDeBloco;
export function resumoDaConciliacao(e: {
  erro: boolean; carregando: boolean; nomeDaConta: string | null; abertaEm: string | null;
}): ResumoDeBloco;
export function resumoDoExtrato(e: {
  erro: boolean; carregando: boolean; nomeDaConta: string | null;
  movimentos: number; saldoFinal: number | null;
}): ResumoDeBloco;
export function resumoDoFluxo(e: {
  erro: boolean; carregando: boolean; semanas: number; primeiraNegativa: string | null;
}): ResumoDeBloco;
```

🔴 **Os nomes acima são o contrato.** Nenhuma tarefa renomeia nada daqui; quem
precisar de outro nome **para e relata**.

---

## Task 1: O estado, o hook e o inventário dos blocos

**Files:**
- Create: `app/src/components/ui/recolhivelEstado.ts`
- Create: `app/src/components/ui/useBlocosRecolhidos.ts`
- Create: `app/src/features/empresa/blocosDeContas.ts`
- Modify: `app/src/components/ui/index.ts`
- Test: `app/tests/blocos-recolhidos.spec.ts`
- Read (molde, **sem editar**): `app/src/features/empresa/navEmpresaEstado.ts`,
  `app/tests/nav-empresa-estado.spec.ts`

**Interfaces:**
- Consumes: nada. É a base.
- Produces: `recolhivelEstado.ts`, `useBlocosRecolhidos.ts`, `blocosDeContas.ts`
  — exatamente as assinaturas da seção **Interfaces**.

**Testes existentes que esta tarefa pode quebrar:** nenhum, se ela só
**acrescentar** arquivos. ⚠️ `app/src/components/ui/index.ts` é importado por
meia tela do app: acrescentar exportações é seguro, **renomear ou remover não
é**. Não toque em nenhuma linha que já está lá.

- [ ] **Step 1: Escrever o teste — vermelho por arquivo inexistente**

```ts
// app/tests/blocos-recolhidos.spec.ts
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
```

- [ ] **Step 2: Rodar e ver VERMELHO pelo motivo certo**

Run: `cd app && npx playwright test --project=unit tests/blocos-recolhidos.spec.ts --timeout=600000`
Expected: falha de resolução de módulo (`Cannot find module .../recolhivelEstado`).
🔴 Se falhar por outro motivo, pare: o caminho do import está errado.

- [ ] **Step 3: Escrever `recolhivelEstado.ts`**

Molde literal: `app/src/features/empresa/navEmpresaEstado.ts` — o `armazenamento()`
com try/catch em volta do **acessor**, e try/catch de novo em cada função.
Docblock explicando *por que* o try/catch é duplo (o acessor lança antes do
`getItem`). Inclui o `export type ResumoDeBloco` da seção **Interfaces**.

- [ ] **Step 4: Escrever `useBlocosRecolhidos.ts`**

- Um `Set<() => void>` no módulo, `assinar(ouvinte)` devolvendo o cancelador, e
  `avisar()` chamando todos.
- `useBlocoRecolhido` = `useSyncExternalStore(assinar, () => lerBlocoRecolhido(tela, bloco), () => false)`.
  🔴 O `getSnapshot` devolve **booleano**, primitivo — se algum dia devolver
  objeto novo a cada chamada, o React entra em laço infinito.
- `alternar` grava o oposto do valor lido **na hora** (nunca de uma cópia em
  `state`) e chama `avisar()`.
- `expandirBloco(tela, bloco)`: se já está aberto, **não grava e não avisa** —
  idempotente, para o efeito da âncora (T5) não disparar re-render à toa.
- `recolherTodos(tela, blocos, recolhido)`: grava os N e avisa **uma vez só**.
- `useControleDeBlocos`: `todosRecolhidos` por `useSyncExternalStore` com
  `getSnapshot` devolvendo **booleano** (`blocos.every(...)`), e
  `alternarTudo` = `recolherTodos(tela, blocos, !todosRecolhidos)`.

- [ ] **Step 5: Escrever `blocosDeContas.ts`**

Só as constantes da seção **Interfaces**. Docblock dizendo que
`RECOLHIVEIS_POR_ANCORA` espelha o mapa `moradia` de
`contas-tela-unica.spec.ts`, e que `bloco-contas` tem **dois** recolhíveis
porque empilha `CadastroDeContas` e `CartaoDeCredito` (spec §4).
🔴 **Não mover `BLOCOS` para cá** — `rede-da-absorcao.spec.ts` lê
`ContasPage.tsx` como texto e exige `{ id: ANCORA_DOS_TITULOS, rotulo:` lá.

- [ ] **Step 6: Acrescentar as exportações em `components/ui/index.ts`**

```ts
export { Recolhivel } from './Recolhivel';                    // ← só depois da T2; nesta tarefa, omitir
export type { ResumoDeBloco } from './recolhivelEstado';
export {
  PREFIXO_BLOCO_RECOLHIDO, chaveDeBloco, lerBlocoRecolhido, gravarBlocoRecolhido,
} from './recolhivelEstado';
export {
  useBlocoRecolhido, useControleDeBlocos, expandirBloco, recolherTodos,
} from './useBlocosRecolhidos';
```
⚠️ A linha do `Recolhivel` entra **na T2**, quando o arquivo existir. Nesta
tarefa ela ficaria vermelha no `tsc`.

- [ ] **Step 7: Rodar e ver VERDE**

```
cd app && npx playwright test --project=unit tests/blocos-recolhidos.spec.ts --timeout=600000
cd app && npx playwright test --project=unit tests/nav-empresa-estado.spec.ts --timeout=600000
```
Expected: `8 passed` no primeiro (o molde não regrediu no segundo).

- [ ] **Step 8: Lint e build**

```
cd app && npm run lint
cd app && npm run build
```
Expected: zero avisos `jsx-a11y`, build verde.

- [ ] **Step 9: Commit**

```bash
git add app/src/components/ui/recolhivelEstado.ts app/src/components/ui/useBlocosRecolhidos.ts app/src/components/ui/index.ts app/src/features/empresa/blocosDeContas.ts app/tests/blocos-recolhidos.spec.ts
git commit -m "feat(ui): estado dos blocos recolhiveis por tela e por bloco, com fonte unica e localStorage a prova de excecao"
```

---

## Task 2: O componente `Recolhivel`, provado na Posição de caixa

**Files:**
- Create: `app/src/components/ui/Recolhivel.tsx`
- Modify: `app/src/components/ui/index.ts`
- Modify: `app/src/features/empresa/components/financeiro/PosicaoDeCaixa.tsx`
- Test: `app/tests/visual-empresa/recolhivel-contas.spec.ts`
- Read (**sem editar**): `app/tests/helpers/contasMock.ts`,
  `app/src/features/empresa/components/financeiro/CabecalhoDeBloco.tsx`,
  `app/src/components/ui/GlassCard.tsx`, `app/src/components/ui/Button.tsx`

**Interfaces:**
- Consumes: T1 (`useBlocoRecolhido`, `ResumoDeBloco`, `TELA_CONTAS`).
- Produces: `Recolhivel`, e a Posição de caixa recolhendo.

**Testes existentes que esta tarefa pode quebrar, e como não afrouxar:**
- `contas-blocos-1-2-3.spec.ts` — mede o bloco 1 inteiro (carimbo, `data-valor`,
  a lista `Saldo efetivado por conta`, os quatro cartões). **Roda inteiro no
  Step 6, sem uma linha editada.**
- `contas-tela-unica.spec.ts` — `[data-bloco="posicao"] h2` e `[data-bloco="posicao"] [data-valor]`,
  mais o teste de 360px. O `<h2>` **continua dentro da `<section data-bloco>`**
  (spec §6.1) e por isso o seletor continua casando.
- `contas-fumaca.spec.ts` — os seis `#bloco-*`, os sete `data-bloco`, os números.
- `contraste-tokens.spec.ts` e `paleta.spec.ts` — nenhuma cor nova entra.

- [ ] **Step 1: 🎨 Decisão visual com `impeccable`**

🔴 Invoque `impeccable` **antes do JSX**, com este briefing:

> Um botão de seta que recolhe/expande um bloco de painel financeiro, numa
> linha de cabeçalho que já tem: um `<h2>` em caixa alta, tracking largo, fonte
> Sora (`font-numero`, 13px); uma legenda micro em mono à direita
> (`data-legenda`); um rótulo de microprocesso embaixo; e, em três dos sete
> blocos, um `<Button>` de ação à direita. Tema: vidro translúcido, terminal
> financeiro, claro, roxo do Volt.
>
> **Restrições que não se negociam:** só tokens existentes
> (`text-text-secondary`, `text-text-muted`, `border-border-glass`,
> `bg-surface-hover`, `outline-accent`, `font-dado`); alvo de **44px** de
> altura; tem de caber em **360px** sem empurrar a página; transição com
> `duration-[var(--duration-fast)] ease-glass motion-reduce:transition-none`;
> ícone do `lucide-react`.
>
> **O que decidir:** a seta (qual ícone, qual tamanho, que rotação), a posição
> do botão em relação ao `<h2>`, e a tipografia da linha de resumo que aparece
> sob o título quando o bloco está recolhido.

Anote no relatório o que ela decidiu. **Nenhum valor solto fora disso.**

- [ ] **Step 2: Escrever o teste — vermelho**

```ts
// app/tests/visual-empresa/recolhivel-contas.spec.ts
/**
 * Recolher e expandir os blocos de `/empresa/contas` (spec 2026-09-21).
 *
 * So o que exige DOM de verdade: `display` computado, ordem do Tab, foco,
 * teclado e a memoria do `localStorage` sobrevivendo a um reload. O resto
 * (a chave, as frases, a aritmetica do resumo) e `unit`, em Node.
 *
 * REGRA DURA: sessao FALSA, nenhuma rede real. `montar` (helpers/contasMock)
 * registra `bloquearRestNaoMockado` PRIMEIRO, e os `numeric` chegam como
 * STRING, igual ao PostgREST.
 *
 * ⚠️ Teclado e permitido aqui: a regra de 02/09 proibe simular PONTEIRO no
 * teste de FUMACA (`contas-fumaca.spec.ts`), que continua intocado.
 */
import { expect, test } from 'playwright/test';
import { CAIXA, ITAU, montar } from '../helpers/contasMock';

const BOTAO_POSICAO = '[data-recolher="posicao"]';

test('12.5: o bloco 1 nasce ABERTO, com seta, aria-expanded e uma regiao que existe', async ({ page }) => {
  const escapou = await montar(page, { contas: [CAIXA, ITAU] });
  await page.goto('/empresa/contas');

  //  ANCORA POSITIVA: o bloco montou com numero do banco. Sem isto, tudo
  //  abaixo poderia estar medindo uma pagina de erro.
  await expect(page.locator('[data-bloco="posicao"] [data-valor]').first()).toBeVisible();

  const botao = page.locator(BOTAO_POSICAO);
  await expect(botao).toHaveAttribute('aria-expanded', 'true');
  const idDaRegiao = await botao.getAttribute('aria-controls');
  expect(idDaRegiao, 'aria-controls').toBeTruthy();
  await expect(page.locator(`#${idDaRegiao}`)).toBeVisible();

  //  O botao se anuncia com o NOME do bloco, nunca como "expandir" generico:
  //  ele aponta para o <h2> do proprio bloco.
  //  ⚠️ A asserção é pelo `aria-labelledby`, e nao por `toHaveAccessibleName`:
  //  o <h2> leva `uppercase` de CSS, e o nome acessivel que o Chromium
  //  devolve com text-transform nao e estavel entre versoes.
  await expect(botao).toHaveAttribute('aria-labelledby', 't-posicao');

  // E o <h2> continua DENTRO da secao do bloco (o que os testes da fase
  // Contas afere com `[data-bloco="posicao"] h2`).
  await expect(page.locator('[data-bloco="posicao"] h2')).toHaveText('Posição de caixa');

  // Aberto, NAO ha resumo: o resumo e o substituto do corpo.
  await expect(page.locator('[data-resumo="posicao"]')).toHaveCount(0);
  expect(escapou).toEqual([]);
});

test('12.5: Enter recolhe e Espaco expande -- o botao e nativo, o teclado e de graca', async ({ page }) => {
  await montar(page, { contas: [CAIXA, ITAU] });
  await page.goto('/empresa/contas');
  const botao = page.locator(BOTAO_POSICAO);
  await expect(botao).toHaveAttribute('aria-expanded', 'true'); // ancora
  const idDaRegiao = (await botao.getAttribute('aria-controls')) as string;
  const painel = page.locator(`#${idDaRegiao}`);

  await botao.focus();
  await expect(botao).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(botao).toHaveAttribute('aria-expanded', 'false');

  // 🔴 O `display` COMPUTADO, nunca a presenca do atributo: e o que a pessoa ve.
  // (No Tailwind 4.3.2 o preflight traz `!important` e o atributo ganha da classe
  // `flex`; a asserção segue medindo o computado.)
  await expect(painel).toHaveCSS('display', 'none');

  await page.keyboard.press(' ');
  await expect(botao).toHaveAttribute('aria-expanded', 'true');
  await expect(painel).not.toHaveCSS('display', 'none');
});

test('12.5: recolhido, o corpo some do Tab e o titulo continua na tela', async ({ page }) => {
  await montar(page, { contas: [CAIXA, ITAU] });
  await page.goto('/empresa/contas');
  const acao = page.getByRole('button', { name: 'Transferir entre contas' });

  //  ANCORA POSITIVA: o corpo do bloco 1 esta acessivel enquanto aberto.
  await expect(page.locator('[data-bloco="posicao"] [data-valor]').first()).toBeVisible();
  const visiveisAberto = await page.locator('[data-bloco="posicao"] [data-valor]').count();
  expect(visiveisAberto).toBeGreaterThan(0);

  await page.locator(BOTAO_POSICAO).focus();
  await page.keyboard.press('Enter');

  // O titulo e a acao do cabecalho continuam visiveis...
  await expect(page.locator('[data-bloco="posicao"] h2')).toBeVisible();
  await expect(acao).toBeVisible();
  // ...e o corpo saiu da arvore visivel (e portanto da ordem do Tab).
  await expect(page.locator('[data-bloco="posicao"] [data-valor]:visible')).toHaveCount(0);
});

test('12.5: o bloco recolhido MOSTRA o resumo de uma linha, com o numero do banco', async ({ page }) => {
  await montar(page, { contas: [CAIXA, ITAU] });
  await page.goto('/empresa/contas');
  await expect(page.locator('[data-bloco="posicao"] [data-valor]').first()).toBeVisible(); // ancora

  await page.locator(BOTAO_POSICAO).focus();
  await page.keyboard.press('Enter');

  const resumo = page.locator('[data-resumo="posicao"]');
  await expect(resumo).toBeVisible();
  //  9.200,00 = 1.200 (Caixa) + 8.000 (Itau PJ), o consolidado que
  //  `posicao_de_caixa` devolveu -- e que o bloco JA mostrava aberto.
  await expect(resumo).toContainText('R$ 9.200,00');
  //  🔴 E NUNCA R$ 0,00: e o que a uniao discriminada existe para impedir.
  await expect(resumo).not.toContainText('R$ 0,00');
});

test('12.5: a memoria e por tela e por bloco, e sobrevive ao reload', async ({ page }) => {
  await montar(page, { contas: [CAIXA, ITAU] });
  await page.goto('/empresa/contas');
  await expect(page.locator(BOTAO_POSICAO)).toHaveAttribute('aria-expanded', 'true'); // ancora

  await page.locator(BOTAO_POSICAO).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator(BOTAO_POSICAO)).toHaveAttribute('aria-expanded', 'false');

  const guardado = await page.evaluate(() => localStorage.getItem('volt.blocos.contas.posicao'));
  expect(guardado).toBe('1');

  await page.reload();
  await expect(page.locator(BOTAO_POSICAO)).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('[data-resumo="posicao"]')).toBeVisible();
});

test('12.5: primeira visita com armazenamento limpo abre TUDO', async ({ browser }) => {
  const contexto = await browser.newContext();
  const page = await contexto.newPage();
  await montar(page, { contas: [CAIXA, ITAU] });
  await page.goto('/empresa/contas');
  await expect(page.locator('[data-bloco="posicao"] [data-valor]').first()).toBeVisible(); // ancora
  await expect(page.locator(BOTAO_POSICAO)).toHaveAttribute('aria-expanded', 'true');
  await contexto.close();
});
```

- [ ] **Step 3: Rodar e ver VERMELHO**

Run: `cd app && npx playwright test --project=visual-empresa tests/visual-empresa/recolhivel-contas.spec.ts --timeout=600000`
Expected: seis falhas por `[data-recolher="posicao"]` não existir.

- [ ] **Step 4: Escrever `Recolhivel.tsx`**

A forma do DOM é a da spec §6.1, literal. Os pontos que **não** são opcionais:

- devolve um **fragmento** (`<>…</>`), nunca um wrapper — a `<section
  data-bloco … className="flex flex-col gap-3">` continua sendo o pai direto;
- botão `<button type="button" data-recolher={bloco} aria-expanded={!recolhido}
  aria-controls={idDaRegiao} aria-labelledby={idDoCabecalho}>`, com
  `idDaRegiao = \`regiao-${tela}-${bloco}\``;
- 🔴 o painel é `<div id={idDaRegiao} hidden={recolhido}
  className="flex flex-col gap-3 [&[hidden]]:hidden">` — a variante de atributo
  fica como **cinto e suspensório**: no Tailwind 4.3.2 o preflight já reescreve
  `[hidden]` com `!important` (`preflight.css:391-393`) e o atributo ganha de
  `.flex` mesmo sem ela (medido; a sonda que a remove segue verde). A asserção
  é pelo `display` computado;
- 🔴 o painel **não** leva `role="region"` nem `aria-labelledby`: a
  `<section aria-labelledby="t-…">` que já existe é a região rotulada, e
  duplicar faria o leitor anunciar o mesmo nome aninhado (spec §6.2);
- `{children}` **sempre montado** — nunca `{recolhido ? null : children}`;
- o resumo só aparece recolhido, como `<p data-resumo={bloco}>`, com as duas
  frases fixas `apurando…` e `não consegui apurar agora` para `carregando` e
  `erro`;
- foco visível: `focus-visible:outline-2 focus-visible:outline-offset-2
  focus-visible:outline-accent`.

Docblock: o porquê do fragmento, o porquê do `[&[hidden]]:hidden`, e o porquê
de não ser `<details>` (`<summary>` não aceita botão dentro, e três cabeçalhos
carregam `acoes`).

- [ ] **Step 5: Ligar a Posição de caixa**

🔴 `PosicaoDeCaixa.tsx` tem **quatro `return`** (erro, carregando, vazio,
sucesso). Passa à forma de **um `return` só com a variável `corpo`**, que
`CartaoDeCredito`, `PainelDeConciliacao` e `FluxoDeCaixa` já usam. Sem isso a
seta some justamente quando o resumo diria "apurando…" (risco R9).

⚠️ **Nenhuma frase muda.** As quatro mensagens continuam palavra por palavra:
`Não consegui apurar a posição de caixa agora. Recarregue a página.`,
`Apurando a posição de caixa…`,
`Nenhuma conta ativa apareceu na apuração. Toda empresa nasce com a conta Caixa — recarregue a página.`
⚠️ `role="alert"` e `role="status"` ficam onde estão.

O `resumo` desta tarefa é montado **inline**, com as três pernas:
`posicao.isError` → `{ estado: 'erro' }`; `posicao.isPending` →
`{ estado: 'carregando' }`; senão `{ estado: 'pronto', texto: … }` usando
`efetivadoCent` e `aRealizarCent`, que já existem no arquivo.
⚠️ **A T3 move essa lógica para `resumoDaPosicao` sem mudar o texto** — os
testes deste spec continuam valendo palavra por palavra.

- [ ] **Step 6: Rodar e ver VERDE, e os vizinhos intactos**

Um por vez, em foreground:
```
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/recolhivel-contas.spec.ts --timeout=600000
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/contas-blocos-1-2-3.spec.ts --timeout=600000
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/contas-tela-unica.spec.ts --timeout=600000
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/contas-fumaca.spec.ts --timeout=600000
```
Expected: todos verdes, **sem uma linha editada nos três últimos**.
🔴 Vermelho num deles é regressão desta tarefa: conserte o componente, **não o
teste**. ⚠️ Falha isolada que dependa de tempo: re-rode sozinha antes de
investigar.

- [ ] **Step 7: Lint e build**

```
cd app && npm run lint
cd app && npm run build
```

- [ ] **Step 8: Commit**

```bash
git add app/src/components/ui/Recolhivel.tsx app/src/components/ui/index.ts app/src/features/empresa/components/financeiro/PosicaoDeCaixa.tsx app/tests/visual-empresa/recolhivel-contas.spec.ts
git commit -m "feat(ui): componente Recolhivel com disclosure nativo, corpo montado e escondido, provado na posicao de caixa"
```

---

## Task 3: As sete funções puras de resumo

**Files:**
- Create: `app/src/features/empresa/components/financeiro/resumosDeBloco.ts`
- Modify: `app/src/features/empresa/components/financeiro/PosicaoDeCaixa.tsx`
- Test: `app/tests/resumos-de-bloco.spec.ts`
- Read (**sem editar**): `app/src/lib/format.ts`

**Interfaces:**
- Consumes: T1 (`ResumoDeBloco`).
- Produces: as sete funções da seção **Interfaces**. A T4 as consome.

**Testes existentes que esta tarefa pode quebrar:** `recolhivel-contas.spec.ts`
da T2, se o texto do resumo da posição mudar. **Ele não muda** — a T3 só move a
montagem para a função pura.

- [ ] **Step 1: Escrever o teste — vermelho**

```ts
// app/tests/resumos-de-bloco.spec.ts
/**
 * As sete linhas de resumo dos blocos de Contas, em Node puro.
 *
 * A regra que este arquivo existe para prender (spec 2026-09-21 §8):
 * 🔴 CARREGANDO E ERRO NUNCA PRODUZEM UM NUMERO. Enquanto a consulta corre,
 * `efetivadoCent` e 0 e `totalAPagar` e null -- um resumo por concatenacao
 * diria "R$ 0,00" para uma empresa com nove mil em caixa, e diria isso
 * justamente com o bloco recolhido, quando a pessoa nao tem como conferir.
 */
import { expect, test } from 'playwright/test';
import {
  resumoDaConciliacao,
  resumoDaPosicao,
  resumoDoCadastro,
  resumoDoCartao,
  resumoDoExtrato,
  resumoDoFluxo,
  resumoDosTitulos,
} from '../src/features/empresa/components/financeiro/resumosDeBloco';

/** Todas as sete, com um argumento PRONTO de verdade para cada uma. */
const PRONTOS = [
  ['posicao', () => resumoDaPosicao({ erro: false, carregando: false, contas: 2, efetivadoCent: 920000, aRealizarCent: -60000 })],
  ['contas', () => resumoDoCadastro({ erro: false, carregando: false, ativas: 2, arquivadas: 1 })],
  ['cartao', () => resumoDoCartao({ erro: false, carregando: false, cartoes: 1, faturasEmAberto: 1 })],
  ['titulos', () => resumoDosTitulos({ erro: false, carregando: false, quantidade: 12, totalAPagar: 8400, totalAReceber: 500 })],
  ['conciliacao', () => resumoDaConciliacao({ erro: false, carregando: false, nomeDaConta: 'Itaú PJ', abertaEm: '2026-09-15' })],
  ['extrato', () => resumoDoExtrato({ erro: false, carregando: false, nomeDaConta: 'Itaú PJ', movimentos: 9, saldoFinal: 8000 })],
  ['fluxo', () => resumoDoFluxo({ erro: false, carregando: false, semanas: 13, primeiraNegativa: '2026-11-02' })],
] as const;

/** As mesmas sete, com os sinalizadores ligados. */
const CARREGANDO = [
  () => resumoDaPosicao({ erro: false, carregando: true, contas: 0, efetivadoCent: 0, aRealizarCent: 0 }),
  () => resumoDoCadastro({ erro: false, carregando: true, ativas: 0, arquivadas: 0 }),
  () => resumoDoCartao({ erro: false, carregando: true, cartoes: 0, faturasEmAberto: 0 }),
  () => resumoDosTitulos({ erro: false, carregando: true, quantidade: null, totalAPagar: null, totalAReceber: null }),
  () => resumoDaConciliacao({ erro: false, carregando: true, nomeDaConta: null, abertaEm: null }),
  () => resumoDoExtrato({ erro: false, carregando: true, nomeDaConta: null, movimentos: 0, saldoFinal: null }),
  () => resumoDoFluxo({ erro: false, carregando: true, semanas: 0, primeiraNegativa: null }),
];

const COM_ERRO = [
  () => resumoDaPosicao({ erro: true, carregando: false, contas: 0, efetivadoCent: 0, aRealizarCent: 0 }),
  () => resumoDoCadastro({ erro: true, carregando: false, ativas: 0, arquivadas: 0 }),
  () => resumoDoCartao({ erro: true, carregando: false, cartoes: 0, faturasEmAberto: 0 }),
  () => resumoDosTitulos({ erro: true, carregando: false, quantidade: null, totalAPagar: null, totalAReceber: null }),
  () => resumoDaConciliacao({ erro: true, carregando: false, nomeDaConta: null, abertaEm: null }),
  () => resumoDoExtrato({ erro: true, carregando: false, nomeDaConta: null, movimentos: 0, saldoFinal: null }),
  () => resumoDoFluxo({ erro: true, carregando: false, semanas: 0, primeiraNegativa: null }),
];

test('as sete funcoes existem e, PRONTAS, devolvem texto com conteudo (ancora positiva)', () => {
  expect(PRONTOS).toHaveLength(7);
  for (const [nome, chamar] of PRONTOS) {
    const r = chamar();
    expect(r.estado, nome).toBe('pronto');
    if (r.estado !== 'pronto') throw new Error('impossivel');
    expect(r.texto.length, nome).toBeGreaterThan(0);
  }
});

test('🔴 carregando NUNCA vira numero -- nem R$ 0,00, nem "0 titulos"', () => {
  expect(CARREGANDO).toHaveLength(7);
  for (const chamar of CARREGANDO) {
    expect(chamar()).toEqual({ estado: 'carregando' });
  }
});

test('🔴 erro NUNCA vira numero', () => {
  expect(COM_ERRO).toHaveLength(7);
  for (const chamar of COM_ERRO) {
    expect(chamar()).toEqual({ estado: 'erro' });
  }
});

test('o erro vence o carregando: uma consulta que falhou nao diz "apurando"', () => {
  expect(resumoDaPosicao({ erro: true, carregando: true, contas: 0, efetivadoCent: 0, aRealizarCent: 0 }))
    .toEqual({ estado: 'erro' });
});

test('posicao: o consolidado e o a realizar, nos mesmos numeros que o bloco ja mostra', () => {
  const r = resumoDaPosicao({ erro: false, carregando: false, contas: 2, efetivadoCent: 920000, aRealizarCent: -60000 });
  expect(r.estado).toBe('pronto');
  if (r.estado !== 'pronto') throw new Error('impossivel');
  expect(r.texto).toContain('R$ 9.200,00');
  expect(r.texto).toContain('a realizar');
});

test('posicao VAZIA e um resumo PRONTO, nao um erro: vazio e informacao', () => {
  const r = resumoDaPosicao({ erro: false, carregando: false, contas: 0, efetivadoCent: 0, aRealizarCent: 0 });
  expect(r.estado).toBe('pronto');
  if (r.estado !== 'pronto') throw new Error('impossivel');
  expect(r.texto).toContain('nenhuma conta');
  expect(r.texto).not.toContain('R$');   // vazio nao inventa cifra
});

test('titulos: a quantidade e a do BANCO, e um total nulo derruba para carregando', () => {
  const r = resumoDosTitulos({ erro: false, carregando: false, quantidade: 12, totalAPagar: 8400, totalAReceber: 500 });
  if (r.estado !== 'pronto') throw new Error('impossivel');
  expect(r.texto).toContain('12');
  expect(r.texto).toContain('R$ 8.400,00');
  expect(r.texto).toContain('R$ 500,00');
  //  🔴 `totalAPagar` null significa que `titulos_por_faixa` ainda nao voltou.
  //  Mostrar "R$ 0,00" ali seria dizer que a empresa nao deve nada.
  expect(resumoDosTitulos({ erro: false, carregando: false, quantidade: null, totalAPagar: null, totalAReceber: 500 }))
    .toEqual({ estado: 'carregando' });
});

test('cadastro: contagem, sem dinheiro -- o saldo mora no bloco 1 (ruling R1 da fase Contas)', () => {
  const r = resumoDoCadastro({ erro: false, carregando: false, ativas: 2, arquivadas: 1 });
  if (r.estado !== 'pronto') throw new Error('impossivel');
  expect(r.texto).toContain('2');
  expect(r.texto).toContain('1');
  expect(r.texto).not.toContain('R$');
});

test('cartao: contagem, sem total consolidado -- ele nao existe no banco (divida 259)', () => {
  const r = resumoDoCartao({ erro: false, carregando: false, cartoes: 1, faturasEmAberto: 1 });
  if (r.estado !== 'pronto') throw new Error('impossivel');
  expect(r.texto).toContain('1');
  expect(r.texto).not.toContain('R$');
  const semCartao = resumoDoCartao({ erro: false, carregando: false, cartoes: 0, faturasEmAberto: 0 });
  expect(semCartao.estado).toBe('pronto');
});

test('conciliacao: a conta e a data da aberta; sem aberta, diz isso', () => {
  const comAberta = resumoDaConciliacao({ erro: false, carregando: false, nomeDaConta: 'Itaú PJ', abertaEm: '2026-09-15' });
  if (comAberta.estado !== 'pronto') throw new Error('impossivel');
  expect(comAberta.texto).toContain('Itaú PJ');
  expect(comAberta.texto).toContain('15/09');
  const semAberta = resumoDaConciliacao({ erro: false, carregando: false, nomeDaConta: 'Itaú PJ', abertaEm: null });
  if (semAberta.estado !== 'pronto') throw new Error('impossivel');
  expect(semAberta.texto).toContain('nenhuma conciliação aberta');
});

test('extrato: conta, contagem e saldo final; saldo ausente nao vira zero', () => {
  const r = resumoDoExtrato({ erro: false, carregando: false, nomeDaConta: 'Itaú PJ', movimentos: 9, saldoFinal: 8000 });
  if (r.estado !== 'pronto') throw new Error('impossivel');
  expect(r.texto).toContain('Itaú PJ');
  expect(r.texto).toContain('9');
  expect(r.texto).toContain('R$ 8.000,00');
  expect(resumoDoExtrato({ erro: false, carregando: false, nomeDaConta: 'Itaú PJ', movimentos: 9, saldoFinal: null }))
    .toEqual({ estado: 'carregando' });
});

test('fluxo: diz a semana da virada, ou que nao ha virada', () => {
  const negativa = resumoDoFluxo({ erro: false, carregando: false, semanas: 13, primeiraNegativa: '2026-11-02' });
  if (negativa.estado !== 'pronto') throw new Error('impossivel');
  expect(negativa.texto).toContain('13');
  expect(negativa.texto).toContain('02/11');
  const positiva = resumoDoFluxo({ erro: false, carregando: false, semanas: 13, primeiraNegativa: null });
  if (positiva.estado !== 'pronto') throw new Error('impossivel');
  expect(positiva.texto).toContain('positivo');
  //  ⚠️ Zero semanas e o estado VAZIO do bloco 6, e a frase dele diz que isso
  //  NAO e "caixa zerado".
  const vazio = resumoDoFluxo({ erro: false, carregando: false, semanas: 0, primeiraNegativa: null });
  if (vazio.estado !== 'pronto') throw new Error('impossivel');
  expect(vazio.texto).not.toContain('R$');
});
```

- [ ] **Step 2: Rodar e ver VERMELHO**

Run: `cd app && npx playwright test --project=unit tests/resumos-de-bloco.spec.ts --timeout=600000`
Expected: falha de resolução de módulo (`Cannot find module .../resumosDeBloco`).

- [ ] **Step 3: Escrever `resumosDeBloco.ts`**

Sete funções puras, sem React, sem `lib/hooks`. Usam `formatBRL` de
`../../../../lib/format`. A ordem das guardas em **todas** elas é:

```
1. erro        → { estado: 'erro' }        // o erro vence o carregando
2. carregando  → { estado: 'carregando' }
3. algum valor obrigatório é `null`
                → { estado: 'carregando' } // ainda não chegou; NUNCA vira zero
4. pronto      → { estado: 'pronto', texto }
```

🔴 **A quantidade de títulos sai de `faixa.quantidade`**, apurada pelo banco em
`titulos_por_faixa`, e **nunca** de `titulosAPagar.data.length`: a view
`titulos_em_aberto` passa pelo PostgREST com `max_rows: 1000` e
**`.limit(N)` não vence o `db-max-rows`**. O docblock diz isso.

Data curta (`15/09`, `02/11`) por fatiamento de `YYYY-MM-DD`, sem `new Date()`
— `new Date('2026-09-15')` é UTC e volta um dia em São Paulo.

- [ ] **Step 4: Trocar o resumo inline da Posição pela função**

Em `PosicaoDeCaixa.tsx`, substituir a montagem inline por
`resumoDaPosicao({ erro: posicao.isError, carregando: posicao.isPending, contas: linhas.length, efetivadoCent, aRealizarCent })`.
⚠️ **O texto tem de sair idêntico** — `recolhivel-contas.spec.ts` afere
`R$ 9.200,00` e a ausência de `R$ 0,00`.

- [ ] **Step 5: Rodar e ver VERDE**

```
cd app && npx playwright test --project=unit tests/resumos-de-bloco.spec.ts --timeout=600000
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/recolhivel-contas.spec.ts --timeout=600000
```
Expected: `12 passed` no `unit` e `6 passed` no `visual-empresa`.

- [ ] **Step 6: Lint, build e commit**

```
cd app && npm run lint && npm run build
```
```bash
git add app/src/features/empresa/components/financeiro/resumosDeBloco.ts app/src/features/empresa/components/financeiro/PosicaoDeCaixa.tsx app/tests/resumos-de-bloco.spec.ts
git commit -m "feat(financeiro): resumo de uma linha por bloco, puro, sem inventar zero enquanto carrega ou falha"
```

---

## Task 4: As outras seis seções

**Files:**
- Modify: `app/src/features/empresa/components/financeiro/CadastroDeContas.tsx`
- Modify: `.../CartaoDeCredito.tsx`
- Modify: `.../TitulosPorFaixa.tsx`
- Modify: `.../PainelDeConciliacao.tsx`
- Modify: `.../ExtratoDaConta.tsx`
- Modify: `.../FluxoDeCaixa.tsx`
- Modify: `app/tests/visual-empresa/recolhivel-contas.spec.ts`

**Interfaces:**
- Consumes: T2 (`Recolhivel`), T3 (as seis funções restantes), T1 (`TELA_CONTAS`).
- Produces: as sete seções recolhendo.

**Testes existentes que esta tarefa pode quebrar, e como não afrouxar nenhum:**

| Spec | O que ele prende | Como a tarefa não o afrouxa |
|---|---|---|
| `contas-blocos-1-2-3.spec.ts` | blocos 1, 2 e 3 inteiros, e a rolagem horizontal do extrato | roda inteiro, **sem edição** |
| `contas-blocos-4-5-6.spec.ts` | blocos 4, 5 e 6, alvos de 44px e 360px | idem |
| `contas-dialogos.spec.ts` | os três diálogos e os deep links | idem |
| `contas-revisao-final.spec.ts`, `contas-empresa.spec.ts` | as travas de escrita e a porta guardada | idem |
| `aging-pendencias.spec.ts`, `eixo-saida-entrada.spec.ts` | os seis `data-testid` de totais e o eixo saída/entrada | idem |
| `contas-tela-unica.spec.ts` | ordem, âncoras, moradia, 360px | idem |
| `contas-fumaca.spec.ts` | os seis `#bloco-*` e os sete `data-bloco` | idem |
| `contraste-tokens.spec.ts`, `paleta.spec.ts` | contraste AA, token `--alerta` da `FaixaDeAging` | **nenhuma cor nova entra** |
| `guarda-de-periodo-fechado.spec.ts` | nenhum `features/empresa` importa hook de mutação | **nenhum import novo de `lib/hooks`** nesta tarefa |

- [ ] **Step 1: Acrescentar ao spec da T2 a prova dos sete**

⚠️ **Antes de mais nada, estenda o import do topo do arquivo** — a T2 importa
só `{ CAIXA, ITAU, montar }`, e daqui em diante o `CARTAO` é necessário:

```ts
import { CAIXA, CARTAO, ITAU, montar } from '../helpers/contasMock';
```

```ts
// app/tests/visual-empresa/recolhivel-contas.spec.ts (acrescentar ao fim)

/** Os SETE recolhiveis, na ordem em que a tela os empilha. */
const SETE = ['posicao', 'contas', 'cartao', 'titulos', 'conciliacao', 'extrato', 'fluxo'];

test('12.1-12.5: as SETE secoes recolhem, e cada seta controla uma regiao que existe', async ({ page }) => {
  const escapou = await montar(page, { contas: [CAIXA, ITAU, CARTAO] });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/empresa/contas');
  await expect(page.locator('[data-bloco="posicao"] [data-valor]').first()).toBeVisible(); // ancora

  const ordem = await page.locator('[data-recolher]').evaluateAll((els) =>
    els.map((e) => e.getAttribute('data-recolher')),
  );
  expect(ordem).toEqual(SETE);

  for (const bloco of SETE) {
    const botao = page.locator(`[data-recolher="${bloco}"]`);
    await expect(botao, bloco).toHaveAttribute('aria-expanded', 'true');
    const id = await botao.getAttribute('aria-controls');
    expect(id, `aria-controls de ${bloco}`).toBe(`regiao-contas-${bloco}`);
    await expect(page.locator(`#${id}`), `regiao de ${bloco}`).toHaveCount(1);
  }
  expect(escapou).toEqual([]);
});

test('12.1-12.5: recolher os SETE deixa os sete titulos e os sete resumos na tela', async ({ page }) => {
  await montar(page, { contas: [CAIXA, ITAU, CARTAO] });
  await page.goto('/empresa/contas');
  await expect(page.locator('[data-bloco="posicao"] [data-valor]').first()).toBeVisible(); // ancora

  for (const bloco of SETE) {
    await page.locator(`[data-recolher="${bloco}"]`).focus();
    await page.keyboard.press('Enter');
  }

  for (const bloco of SETE) {
    await expect(page.locator(`#regiao-contas-${bloco}`), bloco).toHaveCSS('display', 'none');
    await expect(page.locator(`[data-bloco="${bloco}"] h2`), bloco).toBeVisible();
    const resumo = page.locator(`[data-resumo="${bloco}"]`);
    await expect(resumo, bloco).toBeVisible();
    //  🔴 Nenhum dos sete inventa cifra zero com o bloco fechado.
    await expect(resumo, bloco).not.toContainText('R$ 0,00');
    await expect(resumo, bloco).not.toHaveText('');
  }

  //  Os sete `data-bloco` continuam existindo uma vez cada -- recolher esconde,
  //  nao desmonta (spec §6.4).
  for (const bloco of SETE) {
    await expect(page.locator(`[data-bloco="${bloco}"]`), bloco).toHaveCount(1);
  }
});

test('12.1-12.5: a ancora #bloco-contas tem DUAS setas, porque empilha duas secoes', async ({ page }) => {
  await montar(page, { contas: [CAIXA, ITAU, CARTAO] });
  await page.goto('/empresa/contas');
  await expect(page.locator('[data-bloco="contas"] h2')).toHaveText('Contas e cartão'); // ancora
  const setas = await page
    .locator('#bloco-contas [data-recolher]')
    .evaluateAll((els) => els.map((e) => e.getAttribute('data-recolher')));
  expect(setas).toEqual(['contas', 'cartao']);
  // E as demais ancoras tem UMA cada.
  for (const ancora of ['bloco-posicao', 'bloco-titulos', 'bloco-conciliacao', 'bloco-extrato', 'bloco-fluxo']) {
    await expect(page.locator(`#${ancora} [data-recolher]`), ancora).toHaveCount(1);
  }
});

// ⚠️ EMENDA (rodada de conserto): este teste foi REMOVIDO na execução. Passa com ou
// sem o corpo montado (as consultas vivem nos componentes-pai), então nunca falhava.
// O "montado e escondido" é provado por um marcador de corpo em CADA uma das sete
// seções (`MARCADOR_DO_CORPO`), com sonda `recolhido ? null : children` vermelha.
test('12.1-12.5: o bloco recolhido NAO perde a consulta -- o resumo continua com numero', async ({ page }) => {
  await montar(page, { contas: [CAIXA, ITAU, CARTAO] });
  await page.goto('/empresa/contas');
  const porConta = page.getByRole('list', { name: 'Saldo efetivado por conta' });
  await expect(porConta.getByRole('listitem').filter({ hasText: 'Itaú PJ' })).toContainText('R$ 8.000,00'); // ancora

  await page.locator('[data-recolher="posicao"]').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-resumo="posicao"]')).toContainText('R$ 9.200,00');

  // Expandir de volta: o corpo estava la o tempo todo.
  await page.keyboard.press('Enter');
  await expect(porConta.getByRole('listitem').filter({ hasText: 'Itaú PJ' })).toContainText('R$ 8.000,00');
});

test('12.1-12.5: em 360px nenhuma secao transborda com a seta no cabecalho', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await montar(page, { contas: [CAIXA, ITAU, CARTAO] });
  await page.goto('/empresa/contas');
  await expect(page.locator('[data-bloco="contas"] h2')).toBeVisible(); // ancora

  for (const bloco of ['posicao', 'contas', 'titulos', 'extrato']) {
    const medida = await page.locator(`[data-bloco="${bloco}"]`).evaluate((el) => ({
      direita: el.getBoundingClientRect().right,
      transborda: el.scrollWidth - el.clientWidth,
    }));
    expect(medida.direita, `${bloco} cabe na janela`).toBeLessThanOrEqual(361);
    expect(medida.transborda, `${bloco} nao transborda`).toBeLessThanOrEqual(1);
  }
  // E o alvo da seta tem 44px de altura.
  for (const bloco of SETE) {
    const caixa = await page.locator(`[data-recolher="${bloco}"]`).boundingBox();
    expect(caixa?.height ?? 0, `alvo de ${bloco}`).toBeGreaterThanOrEqual(44);
  }
});
```

- [ ] **Step 2: Rodar e ver VERMELHO**

Run: `cd app && npx playwright test --project=visual-empresa tests/visual-empresa/recolhivel-contas.spec.ts --timeout=600000`
Expected: os seis testes da T2 verdes, os cinco novos vermelhos.

- [ ] **Step 3: As três seções que já têm um `return` só**

`CartaoDeCredito.tsx`, `PainelDeConciliacao.tsx` e `FluxoDeCaixa.tsx` já
montam `corpo` e devolvem uma `<section>`. Em cada uma: envolver o par
`{cabecalho}` + `{corpo}` com `<Recolhivel tela={TELA_CONTAS} bloco="…"
idDoCabecalho="t-…" cabecalho={cabecalho} resumo={…}>{corpo}</Recolhivel>`.

Resumos:
- `cartao` → `resumoDoCartao({ erro: contas.isError || faturas.isError, carregando: contas.isPending || faturas.isPending, cartoes: cartoes.length, faturasEmAberto: cartoesComFaturaEmAberto(cartoes, faturas.data ?? []) })` — 🔴 **cartões** com fatura em aberto, pela mesma `faturaAPagar` que o corpo usa (`faturasDoCartao.ts`), nunca `faturas.filter(paga_em === null).length` (contava a segunda fatura do mesmo cartão e a de cartão arquivado)
- `conciliacao` → `resumoDaConciliacao({ erro: contas.isError || hojeFalhou, carregando: contas.isPending || hoje === null, nomeDaConta, abertaEm: aberta?.data_referencia ?? null })`
- `fluxo` → `resumoDoFluxo({ erro: projecao.isError, carregando: projecao.isPending, semanas: semanas?.length ?? 0, primeiraNegativa: leitura?.primeiraNegativa?.semanaInicio ?? null })`

- [ ] **Step 4: As três seções com `return` antecipado**

`CadastroDeContas.tsx`, `TitulosPorFaixa.tsx` e `ExtratoDaConta.tsx` passam à
forma de **um `return` só com `corpo`** (risco R9). ⚠️ **Nenhuma frase muda, e
nenhum `role="alert"`/`role="status"` sai do lugar.** Em particular ficam
intactos, palavra por palavra:

- `Não consegui carregar as contas agora. Recarregue a página.`
- `Não consegui carregar agora. Recarregue a página.`
- `Nenhuma conta em aberto. Toda saída lançada já foi liquidada.`
- `Não consegui carregar o extrato agora. Recarregue a página.`
- `Nenhum movimento efetivado nesta conta no período.`

Resumos:
- `contas` → `resumoDoCadastro({ erro, carregando, ativas: (contas ?? []).filter((c) => !c.arquivada).length, arquivadas: (contas ?? []).filter((c) => c.arquivada).length })`
- `titulos` → `resumoDosTitulos({ erro, carregando, quantidade, totalAPagar, totalAReceber })`,
  onde 🔴 `quantidade` soma `faixa.quantidade` de `faixasAPagar.data` **e**
  `faixasAReceber.data` — nunca `titulosAPagar.data.length` (R2)
- `extrato` → `resumoDoExtrato({ erro, carregando, nomeDaConta, movimentos: movimentos.length, saldoFinal: saldoFinal.data ?? null, parouNoLimite: tetoNosMovimentos })` — 🔴 `movimentos.length` é o do **PERÍODO** (o "3 de **12**" do corpo aberto), **não** `visiveisMovimentos.length` (filtrado pela busca e pela situação: diria "nenhum movimento" com o extrato cheio). Com `tetoNosMovimentos` o resumo não afirma número ("movimentos incompletos (parou no limite de 1.000 linhas)")

- [ ] **Step 5: Rodar o spec novo e ver VERDE**

Run: `cd app && npx playwright test --project=visual-empresa tests/visual-empresa/recolhivel-contas.spec.ts --timeout=600000`
Expected: `11 passed`.

- [ ] **Step 6: 🔴 Rodar TODA a rede de Contas, um spec por vez**

```
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/contas-tela-unica.spec.ts --timeout=600000
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/contas-fumaca.spec.ts --timeout=600000
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/contas-blocos-1-2-3.spec.ts --timeout=600000
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/contas-blocos-4-5-6.spec.ts --timeout=600000
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/contas-dialogos.spec.ts --timeout=600000
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/contas-revisao-final.spec.ts --timeout=600000
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/contas-empresa.spec.ts --timeout=600000
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/aging-pendencias.spec.ts --timeout=600000
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/eixo-saida-entrada.spec.ts --timeout=600000
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/contraste-tokens.spec.ts --timeout=600000
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/paleta.spec.ts --timeout=600000
cd app && npx playwright test --project=unit tests/guarda-de-periodo-fechado.spec.ts --timeout=600000
cd app && npx playwright test --project=unit tests/rede-da-absorcao.spec.ts --timeout=600000
cd app && npx playwright test --project=unit tests/cabecalhos-empresa.spec.ts --timeout=600000
```
Expected: **todos verdes, sem uma linha editada em nenhum deles.**
🔴 Vermelho aqui é regressão desta tarefa. **Conserte o componente, nunca o
teste.** Se a única saída parecer afrouxar uma asserção, **pare e relate**.

- [ ] **Step 7: Lint, build e commit**

```
cd app && npm run lint && npm run build
```
```bash
git add app/src/features/empresa/components/financeiro app/tests/visual-empresa/recolhivel-contas.spec.ts
git commit -m "feat(financeiro): as sete secoes da tela de contas recolhem, cada uma com seu resumo de uma linha"
```

---

## Task 5: A âncora abre o bloco antes de rolar

**Files:**
- Modify: `app/src/features/empresa/pages/ContasPage.tsx`
- Modify: `app/tests/visual-empresa/recolhivel-contas.spec.ts`

**Interfaces:**
- Consumes: T1 (`expandirBloco`, `RECOLHIVEIS_POR_ANCORA`, `TELA_CONTAS`), T4.
- Produces: `useRolarAteAncora` expandindo antes de rolar.

**Testes existentes que esta tarefa pode quebrar, e como não afrouxar:**
🔴 `contas-tela-unica.spec.ts` é o dono desta área e tem **cinco** testes de
rolagem, incluindo o que espiona `Element.prototype.scrollIntoView` e exige
**exatamente uma** chamada para `#bloco-titulos`, com `behavior` `auto` sob
`reduce` e `smooth` sem ele. **Ele roda inteiro, sem edição, no Step 4.**
🔴 `rede-da-absorcao.spec.ts` exige `useRolarAteAncora(` literal na fonte da
`ContasPage` — **o nome e o sítio da chamada não mudam**.

- [ ] **Step 1: Escrever o teste — vermelho**

```ts
// app/tests/visual-empresa/recolhivel-contas.spec.ts (acrescentar ao fim)

/** Deixa blocos recolhidos ANTES de a pagina carregar, como um retorno real. */
async function semearRecolhidos(page: import('playwright/test').Page, blocos: string[]) {
  await page.addInitScript((lista: string[]) => {
    for (const b of lista) localStorage.setItem(`volt.blocos.contas.${b}`, '1');
  }, blocos);
}

test('T5: deep link para um bloco RECOLHIDO abre o bloco, rola ate ele e foca o cabecalho', async ({ browser }) => {
  const contexto = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await contexto.newPage();
  await semearRecolhidos(page, ['titulos']);
  await montar(page);
  await page.goto('/empresa/contas?aba=receber#bloco-titulos');

  //  ANCORA POSITIVA: a tela montou (o bloco 1 tem numero do banco).
  await expect(page.locator('[data-bloco="posicao"] [data-valor]').first()).toBeVisible();

  //  O bloco de destino ABRIU sozinho...
  await expect(page.locator('[data-recolher="titulos"]')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#regiao-contas-titulos')).not.toHaveCSS('display', 'none');
  //  ...a pagina rolou ate ele, o foco esta no <h2>, e a sub-aba e a certa.
  await expect(page.locator('#t-titulos')).toBeInViewport();
  await expect(page.locator('#t-titulos')).toBeFocused();
  await expect(page.locator('#aba-receber')).toHaveAttribute('aria-selected', 'true');
  //  E a memoria foi atualizada: voltar depois encontra o bloco aberto.
  expect(await page.evaluate(() => localStorage.getItem('volt.blocos.contas.titulos'))).toBe('0');
  await contexto.close();
});

test('T5: a ancora #bloco-contas abre as DUAS secoes que ela empilha', async ({ browser }) => {
  const contexto = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await contexto.newPage();
  await semearRecolhidos(page, ['contas', 'cartao']);
  await montar(page, { contas: [CAIXA, ITAU, CARTAO] });
  await page.goto('/empresa/contas#bloco-contas');
  await expect(page.locator('[data-bloco="posicao"] [data-valor]').first()).toBeVisible(); // ancora

  await expect(page.locator('[data-recolher="contas"]')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('[data-recolher="cartao"]')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#t-contas')).toBeFocused();
  await contexto.close();
});

test('T5: a ancora abre SO o bloco de destino -- os outros recolhidos continuam recolhidos', async ({ browser }) => {
  const contexto = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await contexto.newPage();
  await semearRecolhidos(page, ['posicao', 'titulos', 'fluxo']);
  await montar(page);
  await page.goto('/empresa/contas#bloco-titulos');
  await expect(page.locator('[data-recolher="titulos"]')).toHaveAttribute('aria-expanded', 'true'); // ancora

  await expect(page.locator('[data-recolher="posicao"]')).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('[data-recolher="fluxo"]')).toHaveAttribute('aria-expanded', 'false');
  await contexto.close();
});

test('T5: SEM hash, um bloco recolhido continua recolhido e a pagina abre no topo', async ({ browser }) => {
  const contexto = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await contexto.newPage();
  await semearRecolhidos(page, ['titulos']);
  await montar(page);
  await page.goto('/empresa/contas?aba=receber');
  await expect(page.locator('[data-bloco="posicao"] h2')).toBeInViewport(); // ancora positiva
  await expect(page.locator('[data-recolher="titulos"]')).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#t-titulos')).not.toBeFocused();
  await contexto.close();
});

test('T5: com bloco recolhido, a rolagem continua sendo UMA so, e respeita reduced-motion', async ({ browser }) => {
  for (const [reducedMotion, esperado] of [['reduce', 'auto'], ['no-preference', 'smooth']] as const) {
    const contexto = await browser.newContext({ reducedMotion, viewport: { width: 1280, height: 800 } });
    const page = await contexto.newPage();
    await page.addInitScript(() => {
      const w = window as unknown as { __rolagens: unknown[] };
      w.__rolagens = [];
      const original = Element.prototype.scrollIntoView;
      Element.prototype.scrollIntoView = function (this: Element, arg?: boolean | ScrollIntoViewOptions) {
        w.__rolagens.push({ id: this.id, arg });
        return original.call(this, arg);
      };
    });
    await semearRecolhidos(page, ['posicao', 'titulos']);
    await montar(page);
    await page.goto('/empresa/contas?aba=pagar#bloco-titulos');
    await expect(page.locator('#t-titulos')).toBeFocused(); // ancora

    const rolagens = await page.evaluate(() => (window as unknown as { __rolagens: unknown[] }).__rolagens);
    const doBloco = (rolagens as Array<{ id: string; arg: { behavior?: string } }>)
      .filter((r) => r.id === 'bloco-titulos');
    //  🔴 UMA so: o efeito roda de novo quando o store avisa a expansao, e sem
    //  a marca antecipada de `chegadaTratada` haveria uma segunda rolagem.
    expect(doBloco, `rolagens com ${reducedMotion}`).toHaveLength(1);
    expect(doBloco[0].arg.behavior).toBe(esperado);
    await contexto.close();
  }
});
```

- [ ] **Step 2: Rodar e ver VERMELHO**

Run: `cd app && npx playwright test --project=visual-empresa tests/visual-empresa/recolhivel-contas.spec.ts --timeout=600000`
Expected: os 11 antigos verdes, os 5 novos vermelhos (o bloco não abre).

- [ ] **Step 3: Emendar `useRolarAteAncora`**

A ordem, e ela é o coração desta tarefa:

```
1. se !pronto ou hash curto → sai
2. acha o alvo; confere `data-ancora-de-bloco`; se não achou → sai
3. 🔴 MARCA `chegadaTratada.current = chegada` AQUI, antes de qualquer coisa
   assincrona -- o efeito roda de novo quando o store avisa a expansao
4. para cada bloco de RECOLHIVEIS_POR_ANCORA[id do alvo]: expandirBloco(TELA_CONTAS, bloco)
5. requestAnimationFrame duplo -- a expansao so muda a altura depois do
   proximo commit + paint; rolar antes leva a pessoa para onde o bloco ESTAVA
6. le `prefers-reduced-motion`, `scrollIntoView({ block: 'start', behavior })`
7. foca o `h2[tabindex="-1"]` com `{ preventScroll: true }`
```

⚠️ Guardar o id do `requestAnimationFrame` e cancelá-lo na limpeza do efeito —
navegar para fora antes do quadro não pode rolar a tela seguinte.
⚠️ `expandirBloco` é **idempotente**: bloco já aberto não grava e não avisa,
então a chegada sem nada recolhido continua custando zero re-render.
🔴 **Manter o nome `useRolarAteAncora` e a chamada `useRolarAteAncora(geometriaPronta)`
onde estão** — `rede-da-absorcao.spec.ts` lê a fonte.
🔴 **Manter o array `BLOCOS` no arquivo**, com a linha
`{ id: ANCORA_DOS_TITULOS, rotulo:` literal — mesmo tripwire.

- [ ] **Step 4: Rodar e ver VERDE, com a rede da T23 intacta**

```
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/recolhivel-contas.spec.ts --timeout=600000
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/contas-tela-unica.spec.ts --timeout=600000
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/contas-dialogos.spec.ts --timeout=600000
cd app && npx playwright test --project=unit tests/rede-da-absorcao.spec.ts --timeout=600000
cd app && npx playwright test --project=unit tests/blocos-recolhidos.spec.ts --timeout=600000
```
Expected: `16 passed` no primeiro; os outros verdes **sem edição**.
🔴 Se `contas-tela-unica.spec.ts` acusar **duas** rolagens, a marca de
`chegadaTratada` está depois do quadro. Conserte a ordem, não o teste.

- [ ] **Step 5: Lint, build e commit**

```
cd app && npm run lint && npm run build
```
```bash
git add app/src/features/empresa/pages/ContasPage.tsx app/tests/visual-empresa/recolhivel-contas.spec.ts
git commit -m "feat(contas): link com ancora abre o bloco recolhido antes de rolar, e o foco vai ao cabecalho"
```

---

## Task 6: Recolher tudo / Expandir tudo

**Files:**
- Modify: `app/src/features/empresa/pages/ContasPage.tsx`
- Modify: `app/tests/visual-empresa/recolhivel-contas.spec.ts`

**Interfaces:**
- Consumes: T1 (`useControleDeBlocos`, `BLOCOS_DE_CONTAS`, `TELA_CONTAS`), T4.
- Produces: o controle único na `ContasPage`.

**Testes existentes que esta tarefa pode quebrar, e como não afrouxar:**
🔴 `contas-tela-unica.spec.ts` no teste de 360px faz
`expect(alvos.length).toBe(ORDEM_DO_MOCKUP.length + 3)` — ele **enumera
locators explícitos** (os seis links do índice + três botões do cadastro), então
um botão novo **não** muda a contagem. Mas ele mede
`indice.getBoundingClientRect().right <= 361`: **o controle não pode entrar
dentro do `<nav aria-label="Blocos desta página">`**, ou ele empurra o índice.
Fica **fora** do `nav`, irmão dele.

- [ ] **Step 1: 🎨 Decisão visual com `impeccable`**

Briefing: um controle único, de rótulo variável ("Recolher tudo" / "Expandir
tudo"), ao lado de um índice de âncoras em caixa alta, `font-dado`, 11px,
tracking `0.12em`, alvos de 44px, sobre fundo de vidro. Restrições: variante de
`Button` existente (`ghost` ou `secondary`), 44px de alvo, **fora** do
`<nav>`, tem de caber em 360px sem empurrar o índice. Decidir: a variante, o
tamanho, se leva ícone, e se em 360px ele quebra para a linha de baixo.

- [ ] **Step 2: Escrever o teste — vermelho**

```ts
// app/tests/visual-empresa/recolhivel-contas.spec.ts (acrescentar ao fim)

test('T6: "Recolher tudo" recolhe as sete, e o rotulo vira "Expandir tudo"', async ({ page }) => {
  await montar(page, { contas: [CAIXA, ITAU, CARTAO] });
  await page.goto('/empresa/contas');
  await expect(page.locator('[data-bloco="posicao"] [data-valor]').first()).toBeVisible(); // ancora

  const controle = page.getByRole('button', { name: 'Recolher tudo' });
  await expect(controle).toBeVisible();
  await controle.click();

  for (const bloco of SETE) {
    await expect(page.locator(`[data-recolher="${bloco}"]`), bloco).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator(`[data-resumo="${bloco}"]`), bloco).toBeVisible();
  }
  await expect(page.getByRole('button', { name: 'Recolher tudo' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Expandir tudo' })).toBeVisible();
});

test('T6: "Expandir tudo" abre as sete, inclusive as que ja estavam abertas', async ({ browser }) => {
  const contexto = await browser.newContext();
  const page = await contexto.newPage();
  await semearRecolhidos(page, ['posicao', 'contas', 'cartao', 'titulos', 'conciliacao', 'extrato', 'fluxo']);
  await montar(page, { contas: [CAIXA, ITAU, CARTAO] });
  await page.goto('/empresa/contas');
  await expect(page.locator('[data-bloco="posicao"] h2')).toBeVisible(); // ancora

  await page.getByRole('button', { name: 'Expandir tudo' }).click();
  for (const bloco of SETE) {
    await expect(page.locator(`[data-recolher="${bloco}"]`), bloco).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator(`#regiao-contas-${bloco}`), bloco).not.toHaveCSS('display', 'none');
  }
  await contexto.close();
});

test('T6: com um aberto e seis recolhidos, o controle ainda oferece RECOLHER tudo', async ({ browser }) => {
  const contexto = await browser.newContext();
  const page = await contexto.newPage();
  await semearRecolhidos(page, ['posicao', 'contas', 'cartao', 'titulos', 'conciliacao', 'extrato']);
  await montar(page, { contas: [CAIXA, ITAU, CARTAO] });
  await page.goto('/empresa/contas');
  await expect(page.locator('[data-recolher="fluxo"]')).toHaveAttribute('aria-expanded', 'true'); // ancora
  await expect(page.getByRole('button', { name: 'Recolher tudo' })).toBeVisible();
});

test('T6: o estado do controle sobrevive ao reload', async ({ page }) => {
  await montar(page, { contas: [CAIXA, ITAU, CARTAO] });
  await page.goto('/empresa/contas');
  await expect(page.locator('[data-bloco="posicao"] [data-valor]').first()).toBeVisible(); // ancora
  await page.getByRole('button', { name: 'Recolher tudo' }).click();
  await expect(page.getByRole('button', { name: 'Expandir tudo' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Expandir tudo' })).toBeVisible();
});
```

⚠️ `.click()` é **permitido aqui**: a proibição de 02/09 é de simular ponteiro
no teste de **fumaça** (`contas-fumaca.spec.ts`), que continua intocado.

- [ ] **Step 3: Rodar e ver VERMELHO**

Run: `cd app && npx playwright test --project=visual-empresa tests/visual-empresa/recolhivel-contas.spec.ts --timeout=600000`
Expected: os 16 antigos verdes, os 4 novos vermelhos.

- [ ] **Step 4: Ligar o controle na `ContasPage`**

`const { todosRecolhidos, alternarTudo } = useControleDeBlocos(TELA_CONTAS, BLOCOS_DE_CONTAS);`
e um `<Button type="button" onClick={alternarTudo}>` cujo rótulo é
`todosRecolhidos ? 'Expandir tudo' : 'Recolher tudo'`, **irmão** do
`<IndiceDeBlocos />`, nunca dentro do `<nav>`.

⚠️ O `RotuloDeMicroprocesso codigo="12.1–12.5"` e o `IndiceDeBlocos` **ficam
onde estão**: `contas-fumaca.spec.ts` afere `12.1–12.5` visível e
`contas-tela-unica.spec.ts` mede a caixa do `nav`.

- [ ] **Step 5: Rodar e ver VERDE**

```
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/recolhivel-contas.spec.ts --timeout=600000
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/contas-tela-unica.spec.ts --timeout=600000
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/contas-fumaca.spec.ts --timeout=600000
```
Expected: `20 passed` no primeiro; os outros verdes **sem edição**.

- [ ] **Step 6: Lint, build e commit**

```
cd app && npm run lint && npm run build
```
```bash
git add app/src/features/empresa/pages/ContasPage.tsx app/tests/visual-empresa/recolhivel-contas.spec.ts
git commit -m "feat(contas): controle unico de recolher tudo e expandir tudo, com o rotulo seguindo o estado"
```

---

## Task 7: O portão de fecho e a documentação

**Files:**
- Modify: `docs/ROADMAP-EMPRESA.md`
- Modify: `docs/PENDENTE-DO-DONO.md`

**Interfaces:**
- Consumes: T1–T6.
- Produces: a fase 1 fechada, com as dívidas registradas e a armadilha do
  `hidden` medido (sem gravar armadilha falsa).

- [ ] **Step 1: O portão — os três comandos, em foreground, um de cada vez**

```
cd app && npm run lint
cd app && npm run build
cd app && npx playwright test --project=unit --timeout=600000
cd app && npx playwright test --project=visual --timeout=600000
cd app && npx playwright test --project=visual-empresa --timeout=600000
```

🔴 **Projeto por projeto, nunca `npm test` de uma vez** — ele roda os três
juntos e isso já é contenção, o que dá falso positivo (medido em 27 e 28/08).
⚠️ **Nunca em background, nunca com `| tail`.** Leia a linha `N passed` /
`N failed` de cada saída e **anote as três**.
⚠️ Falha isolada que dependa de tempo fixo (`mare.spec.ts` é o caso conhecido)
é suspeita de contenção antes de ser regressão: **re-rode sozinha**.
🔴 **Uma falha pré-existente não vira desculpa sem prova:** se algo vier
vermelho, confira em `e954eb3` (`git stash push -u -m "recolhivel-portao"` →
rodar → `git stash apply <sha>` → `git stash drop`) antes de chamar de
pré-existente. **Nunca `git stash` puro** — a pilha é compartilhada com os
outros worktrees.

- [ ] **Step 2: Registrar as dívidas em `docs/ROADMAP-EMPRESA.md`**

A última usada é a **257**. Entram, na tabela de dívidas:

| # | O que registrar |
|---|---|
| 258 | 🔴 **O desenho do dono fala em SEIS blocos; a tela tem SETE seções com cabeçalho próprio**, porque a âncora `#bloco-contas` empilha `CadastroDeContas` ("Contas e cartão") e `CartaoDeCredito` ("Cartão de crédito"). A fase 1 fez um recolhível por seção. **Decisão do dono:** confirmar, ou mandar fundir as duas seções numa só |
| 259 | O resumo do bloco do cartão leva **contagem, não dinheiro**: não existe total consolidado de faturas no banco, e somar `fatura_de_cartao` no navegador cairia no teto de 1.000 linhas do PostgREST. Um total real exige agregação `security definer` — fase 2 ou Escala 1 |
| 260 | A **fase 2** (Painel, DRE, Lançamentos, Faturamento, Fiscal, Hierarquia e as demais telas da Empresa) ainda não tem plano escrito. O componente já é genérico e a chave já tem a tela no nome |
| 261 | O painel recolhido guarda o `<section aria-labelledby>` que já existia; o par "seção rotulada + disclosure" **não** foi revisto com leitor de tela real. Vale uma passada de `impeccable` ou do dono com NVDA antes da fase 2 |

⚠️ Item resolvido **sai** de `docs/PENDENTE-DO-DONO.md` e vira nota no roadmap;
a 258 **entra** lá, porque é decisão que só o dono toma.

- [ ] **Step 3: NÃO gravar nada sobre `hidden` no `CLAUDE.md`**

🔴 **EMENDA (rodada de conserto):** este passo mandava gravar "o atributo
`hidden` perde para qualquer classe de `display`". **É falso nesta pilha** —
medido na T2 e confirmado por leitura de `node_modules/tailwindcss/preflight.css:391-393`:
o preflight do Tailwind 4.3.2 reescreve `[hidden]` com `!important`, e o atributo
**ganha** de `.flex` mesmo sem a variante `[&[hidden]]:hidden`. Gravar isso no
`CLAUDE.md` seria plantar uma armadilha inexistente (e o teto é de 280 linhas).
O `CLAUDE.md` **não muda** nesta fase. O caso real da mesma família continua
onde estava: o `hidden sm:inline-flex` num `<Button>`, em que `hidden` é a
**classe** utilitária, não o atributo.

- [ ] **Step 4: Conferir que nada da fase Contas afrouxou**

```bash
git diff --stat e954eb3 -- app/tests
```
Expected: os specs **novos** (`app/tests/blocos-recolhidos.spec.ts`,
`app/tests/resumos-de-bloco.spec.ts`, `app/tests/faturas-do-cartao.spec.ts` e
`app/tests/visual-empresa/recolhivel-contas.spec.ts`) **e uma única linha** em
`app/tests/visual-empresa/contas-blocos-1-2-3.spec.ts` (T4: `getByLabel('Conta')`
passou a `{ exact: true }`, porque a seta do bloco se anuncia pelo título "Extrato
por conta", que contém "Conta"; a asserção é a mesma, sobre o mesmo `<select>`).
🔴 **Qualquer spec pré-existente no diff é bandeira vermelha:** leia a mudança
linha a linha e prove que ela não afrouxa nenhuma asserção. Se afrouxa,
desfaça e conserte o código.

- [ ] **Step 5: Commit**

```bash
git add docs/ROADMAP-EMPRESA.md docs/PENDENTE-DO-DONO.md
git commit -m "docs(contas): fecha a fase 1 de recolher e expandir, com as dividas 258-261"
```

- [ ] **Step 6: Relatar, sem publicar**

🔴 **NÃO faça `git push`.** Relate ao dono: os três placares do portão
(`unit`, `visual`, `visual-empresa`), o que a `impeccable` decidiu nas duas
rodadas (T2 e T6), as dívidas 258–261, e que a **258 é decisão dele** — seis
blocos ou sete.
