# Avisos — feedback de sucesso/erro nas gravações do Volt Empresa — Plano de execução

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Toda gravação do lado empresa (criar/atualizar/remover) mostra um aviso flutuante de sucesso; toda falha sem formulário aberto mostra um aviso de erro — sem tocar tela a tela.

**Architecture:** Um store puro (`lib/avisos.ts`, `useSyncExternalStore`) alimenta um renderer (`components/ui/Avisos.tsx`) montado **só** no `AppShellEmpresa`. A camada de dados dispara os avisos: `criarHooksCrud` ganha a opção `{ avisos }` (Família A — Transações/Contas/Categorias/Orçamentos) e os `useMutation` da Hierarquia ganham `onSuccess → avisar.sucesso` (Família B). Regra: **erro inline quando há formulário aberto; toast quando não há; nunca os dois.** Nenhuma migração inline→toast nesta fase (spec §3.4).

**Tech Stack:** React 19 + TypeScript strict, Tailwind v4 (tokens via ponte `--color-*`), `@tanstack/react-query`, `lucide-react`, Playwright (`from 'playwright/test'` — **`@playwright/test` NÃO está instalado**), oxlint com `jsx-a11y`.

**Spec:** `docs/superpowers/specs/2026-09-01-avisos-feedback-de-gravacao-design.md` · mock aprovado: `docs/superpowers/specs/2026-09-01-avisos-mock-direcao-b.html`

## Global Constraints

- Tudo roda de dentro de `app/`. Comandos: `npm run lint` · `npm run build` · `npx playwright test --project=unit <arquivo>` · `npx playwright test --project=visual-empresa <arquivo>` · `npx playwright test --project=visual <arquivo>`.
- **Nunca rode dois projetos do Playwright ao mesmo tempo, nem junto com `npm run build`** — contenção dá falso vermelho/verde (CLAUDE.md). Um projeto por vez. **`| tail` mascara o exit code** — leia a linha `N passed / N failed`.
- Pisos ao fechar (projeto por projeto): **`unit` ≥ 819 + novos**, **`visual-empresa` ≥ 476 + novos**, **`visual` = 218 + novos passed, 2 skipped, 0 failed**. Baseline + testes novos = total medido.
- **Zero avisos `jsx-a11y`** novos. TypeScript strict. `check:csp` intacto (nenhum `<style>`/`<script>` inline novo em HTML).
- **Cores só via ponte** (`bg-surface`, `text-positive`, `border-l-negative`…), nunca hex — o tema escuro `.dark .tema-empresa` vem de graça.
- **`cn()` não usa tailwind-merge** — classe da base vence a passada. Não confie em sobrescrever `w-*` via `className`.
- **Regra de teste:** todo `expect` negativo (`toHaveCount(0)`, `not.toBeVisible`) tem uma âncora positiva na mesma prova.
- **Rede mockada sempre:** `page.route` + `route.fulfill`, nunca `route.continue()`. Nenhum teste cria usuário real.
- **`reducedMotion` nunca em `test.use` de topo** — só `page.emulateMedia({ reducedMotion: 'reduce' })` (guarda `tests/sem-reducedmotion-fora-de-contextoptions.spec.ts`).
- **A guarda `sem-convite.spec.ts` proíbe a palavra "convite" em `src/`.**
- Textos de aviso: substantivo + particípio, sem ponto final, sem "com sucesso". Erro = `mensagemDoBanco(e)` cru, sem prefixo.
- Commits direto no branch do worktree (`worktree-empresa-polimento`), mensagem em PT sem acento no assunto (convenção do log), **sem `Co-Authored-By` nem menção a IA**.
- Um implementador por arquivo por vez.

---

## Mapa de arquivos

| Arquivo | Responsabilidade | Task |
|---|---|---|
| `app/src/lib/avisos.ts` (novo) | Store puro: fila, expiração, pausa, dedupe, `useAvisos` | 1 |
| `app/tests/avisos.spec.ts` (novo) | Prova do store em Node com relógio falso | 1 |
| `app/src/lib/hooks/avisosDeCrud.ts` (novo) | Funções puras que traduzem `{ avisos }` em chamadas ao store | 3 |
| `app/tests/avisos-de-crud.spec.ts` (novo) | Prova das funções puras + "sem `avisos`, nada é emitido" | 3 |
| `app/src/lib/hooks/crud.ts:91-144` | Aceita `OpcoesCrud` e chama `avisosDeCrud` em `onSuccess`/`onError` | 3 |
| `app/src/lib/hooks/{useTransacoes,useContas,useCategorias,useOrcamentos}.ts` | Declaram os textos (`avisos`) | 3 |
| `app/src/components/ui/Avisos.tsx` (novo) | Renderer: pilha, `role`, ×, hora, pausa | 2 |
| `app/src/components/ui/index.ts` | Exporta `Avisos` | 2 |
| `app/src/index.css:356-372` | Extrai `.cartao-terminal-sm` (marcas `+`) | 2 |
| `app/src/features/empresa/AppShellEmpresa.tsx:624-717` | Monta `<Avisos />` dentro do wrapper `.tema-empresa` | 2 |
| `app/tests/visual-empresa/avisos-renderer.spec.ts` (novo) | Renderer isolado via `import('/src/lib/avisos.ts')` na página | 2 |
| `app/tests/visual-empresa/avisos-gravacao.spec.ts` (novo) | Família A ponta a ponta (contas 201/403, linha rápida) | 3 |
| `app/src/lib/hooks/useHierarquia.ts:52-141` · `useEspacoGestao.ts:96-190` | `onSuccess → avisar.sucesso` | 4 |
| `app/src/features/empresa/components/DialogoCriarFuncionario.tsx:444` | `avisar.sucesso('Pessoa adicionada')` | 4 |
| `app/tests/visual-empresa/avisos-hierarquia.spec.ts` (novo) | Família B: sucesso em toast, erro só inline | 4 |
| `app/tests/visual/avisos-escopo.spec.ts` (novo) | O lado pessoal não renderiza `[data-avisos]` | 5 |
| `docs/ROADMAP-EMPRESA.md` PARTE 6 · `RETOMAR-AQUI.md` | Dívidas 58–61 e ponteiro | 5 |

---

### Task 1: O store `lib/avisos.ts`

**Files:**
- Create: `app/src/lib/avisos.ts`
- Test: `app/tests/avisos.spec.ts`

**Interfaces:**
- Produces (usadas pelas Tasks 2–5):
  ```ts
  export type TipoAviso = 'sucesso' | 'erro';
  export interface Aviso { id: string; tipo: TipoAviso; texto: string; criadoEm: number }
  export const avisar: { sucesso(texto: string): string; erro(texto: string): string };
  export function dispensar(id: string): void;
  export function limpar(): void;
  export function pausarExpiracao(pausado: boolean): void;
  export function lerAvisos(): readonly Aviso[];           // snapshot estável
  export function useAvisos(): readonly Aviso[];           // React
  export interface Relogio { agora(): number; agendar(fn: () => void, ms: number): () => void }
  export function usarRelogio(relogio: Relogio | null): void; // só teste; null = relógio real
  export const LIMITE_DE_AVISOS = 3;
  export const DURACAO_MS: Readonly<Record<TipoAviso, number>>; // { sucesso: 4000, erro: 8000 }
  export const JANELA_DEDUPE_MS = 500;
  ```

- [ ] **Step 1: Escrever o teste que falha**

`app/tests/avisos.spec.ts`:

```ts
/**
 * O store de avisos (toast) do Volt Empresa — spec
 * `docs/superpowers/specs/2026-09-01-avisos-feedback-de-gravacao-design.md` §3.1.
 * Puro Node: o relógio é injetado, nenhum timer real dispara aqui.
 */
import { expect, test } from 'playwright/test';
import {
  avisar,
  dispensar,
  DURACAO_MS,
  JANELA_DEDUPE_MS,
  lerAvisos,
  LIMITE_DE_AVISOS,
  limpar,
  pausarExpiracao,
  usarRelogio,
  type Relogio,
} from '../src/lib/avisos';

/** Relógio determinístico: `avancar(ms)` dispara, em ordem, o que vencer até lá. */
function relogioFalso(): Relogio & { avancar(ms: number): void; pendentes(): number } {
  let t = 0;
  let n = 0;
  const fila: { em: number; id: number; fn: () => void }[] = [];
  return {
    agora: () => t,
    agendar(fn, ms) {
      const id = ++n;
      fila.push({ em: t + ms, id, fn });
      return () => {
        const i = fila.findIndex((x) => x.id === id);
        if (i >= 0) fila.splice(i, 1);
      };
    },
    avancar(ms) {
      const alvo = t + ms;
      for (;;) {
        fila.sort((a, b) => a.em - b.em || a.id - b.id);
        const proximo = fila[0];
        if (!proximo || proximo.em > alvo) break;
        t = proximo.em;
        fila.shift();
        proximo.fn();
      }
      t = alvo;
    },
    pendentes: () => fila.length,
  };
}

let relogio: ReturnType<typeof relogioFalso>;

test.beforeEach(() => {
  relogio = relogioFalso();
  usarRelogio(relogio);
  limpar();
});

test.afterEach(() => {
  limpar();
  usarRelogio(null);
});

test('avisar devolve um id e o aviso aparece no snapshot com tipo, texto e criadoEm', () => {
  relogio.avancar(1_000);
  const id = avisar.sucesso('Conta criada');
  const lista = lerAvisos();
  expect(lista).toHaveLength(1);
  expect(lista[0]).toMatchObject({ id, tipo: 'sucesso', texto: 'Conta criada', criadoEm: 1_000 });
});

test('o snapshot é estável entre leituras sem mudança (contrato do useSyncExternalStore)', () => {
  avisar.sucesso('Conta criada');
  const a = lerAvisos();
  const b = lerAvisos();
  expect(a).toBe(b);
  avisar.erro('falhou');
  expect(lerAvisos()).not.toBe(a);
});

test(`limite de ${LIMITE_DE_AVISOS}: o quarto entra e o mais antigo sai, sem esperar expirar`, () => {
  avisar.sucesso('um');
  relogio.avancar(JANELA_DEDUPE_MS + 1);
  avisar.sucesso('dois');
  relogio.avancar(JANELA_DEDUPE_MS + 1);
  avisar.sucesso('tres');
  relogio.avancar(JANELA_DEDUPE_MS + 1);
  avisar.sucesso('quatro');
  const textos = lerAvisos().map((a) => a.texto);
  expect(textos).toEqual(['dois', 'tres', 'quatro']);
});

test('sucesso expira em 4000 ms e erro em 8000 ms — aos 3999 ainda está, aos 4000 não', () => {
  avisar.sucesso('Conta criada');
  avisar.erro('falhou');
  relogio.avancar(DURACAO_MS.sucesso - 1);
  expect(lerAvisos().map((a) => a.texto)).toEqual(['Conta criada', 'falhou']);
  relogio.avancar(1);
  expect(lerAvisos().map((a) => a.texto)).toEqual(['falhou']);
  relogio.avancar(DURACAO_MS.erro - DURACAO_MS.sucesso - 1);
  expect(lerAvisos().map((a) => a.texto)).toEqual(['falhou']);
  relogio.avancar(1);
  expect(lerAvisos()).toEqual([]);
});

test('pausa preserva o tempo RESTANTE: pausado aos 3000, despausado, expira aos +1000 (não aos +4000)', () => {
  avisar.sucesso('Conta criada');
  relogio.avancar(3_000);
  pausarExpiracao(true);
  relogio.avancar(10_000); // pausado: nada expira
  expect(lerAvisos()).toHaveLength(1);
  pausarExpiracao(false);
  relogio.avancar(999);
  expect(lerAvisos()).toHaveLength(1); // ainda faltava 1 ms
  relogio.avancar(1);
  expect(lerAvisos()).toHaveLength(0);
});

test(`dedupe: mesmo texto e tipo em menos de ${JANELA_DEDUPE_MS} ms colapsam num só; depois disso, dois`, () => {
  const a = avisar.sucesso('Lançamento salvo');
  relogio.avancar(JANELA_DEDUPE_MS - 1);
  const b = avisar.sucesso('Lançamento salvo');
  expect(b).toBe(a);
  expect(lerAvisos()).toHaveLength(1);
  relogio.avancar(1);
  const c = avisar.sucesso('Lançamento salvo');
  expect(c).not.toBe(a);
  expect(lerAvisos()).toHaveLength(2);
  // Tipo diferente com o mesmo texto NÃO colapsa.
  avisar.erro('Lançamento salvo');
  expect(lerAvisos()).toHaveLength(3);
});

test('dispensar(id) remove só aquele; limpar() remove todos e cancela os timers', () => {
  const a = avisar.sucesso('um');
  relogio.avancar(JANELA_DEDUPE_MS + 1);
  avisar.sucesso('dois');
  dispensar(a);
  expect(lerAvisos().map((x) => x.texto)).toEqual(['dois']);
  limpar();
  expect(lerAvisos()).toEqual([]);
  expect(relogio.pendentes()).toBe(0); // nenhum timer sobrou
  // Um timer cancelado nunca dispara: avançar não recria nada.
  relogio.avancar(60_000);
  expect(lerAvisos()).toEqual([]);
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd app && npx playwright test --project=unit tests/avisos.spec.ts`
Expected: FAIL — `Cannot find module '../src/lib/avisos'`.

- [ ] **Step 3: Implementar o store**

`app/src/lib/avisos.ts`:

```ts
import { useSyncExternalStore } from 'react';

/**
 * Store dos avisos flutuantes ("toast") — spec
 * `docs/superpowers/specs/2026-09-01-avisos-feedback-de-gravacao-design.md` §3.1.
 *
 * Módulo PURO: nada de DOM. Quem renderiza é `components/ui/Avisos.tsx`,
 * montado só no `AppShellEmpresa` — é ISSO que limita o escopo ao lado
 * empresa (D-1 do spec). Um `avisar()` sem renderer montado é inofensivo.
 *
 * O relógio é injetável (`usarRelogio`) para o teste em Node não depender
 * de tempo real. Fora de teste, nunca chame `usarRelogio`.
 */

export type TipoAviso = 'sucesso' | 'erro';

export interface Aviso {
  id: string;
  tipo: TipoAviso;
  texto: string;
  /** `relogio.agora()` no momento da emissão — a hora exibida no cartão. */
  criadoEm: number;
}

export interface Relogio {
  agora(): number;
  /** Agenda `fn` para daqui a `ms`; devolve a função que cancela. */
  agendar(fn: () => void, ms: number): () => void;
}

export const LIMITE_DE_AVISOS = 3;
export const DURACAO_MS: Readonly<Record<TipoAviso, number>> = { sucesso: 4_000, erro: 8_000 };
export const JANELA_DEDUPE_MS = 500;

const relogioReal: Relogio = {
  agora: () => Date.now(),
  agendar: (fn, ms) => {
    const t = setTimeout(fn, ms);
    return () => clearTimeout(t);
  },
};
let relogio: Relogio = relogioReal;

/** Só para teste. `null` volta ao relógio real. */
export function usarRelogio(novo: Relogio | null): void {
  relogio = novo ?? relogioReal;
}

interface Entrada {
  aviso: Aviso;
  /** Quanto falta para expirar — congelado enquanto pausado. */
  restanteMs: number;
  /** Quando o timer atual foi armado (para descontar ao pausar). */
  armadoEm: number;
  cancelar: (() => void) | null;
}

let entradas: Entrada[] = [];
let snapshot: readonly Aviso[] = [];
let pausado = false;
let proximoId = 0;
const ouvintes = new Set<() => void>();

function publicar(): void {
  snapshot = entradas.map((e) => e.aviso);
  for (const ouvinte of ouvintes) ouvinte();
}

function armar(entrada: Entrada): void {
  entrada.armadoEm = relogio.agora();
  entrada.cancelar = relogio.agendar(() => dispensar(entrada.aviso.id), entrada.restanteMs);
}

function desarmar(entrada: Entrada): void {
  entrada.cancelar?.();
  entrada.cancelar = null;
  entrada.restanteMs = Math.max(0, entrada.restanteMs - (relogio.agora() - entrada.armadoEm));
}

function emitir(tipo: TipoAviso, texto: string): string {
  const agora = relogio.agora();
  // Dedupe: a linha rápida com Enter repetido não empilha três "Lançamento salvo".
  const repetido = entradas.find(
    (e) => e.aviso.tipo === tipo && e.aviso.texto === texto && agora - e.aviso.criadoEm < JANELA_DEDUPE_MS,
  );
  if (repetido) return repetido.aviso.id;

  proximoId += 1;
  const entrada: Entrada = {
    aviso: { id: `aviso-${proximoId}`, tipo, texto, criadoEm: agora },
    restanteMs: DURACAO_MS[tipo],
    armadoEm: agora,
    cancelar: null,
  };
  // FIFO: o mais antigo sai quando o limite estoura, sem esperar expirar.
  while (entradas.length >= LIMITE_DE_AVISOS) {
    const saiu = entradas.shift();
    saiu?.cancelar?.();
  }
  entradas.push(entrada);
  if (!pausado) armar(entrada);
  publicar();
  return entrada.aviso.id;
}

export const avisar = {
  sucesso: (texto: string): string => emitir('sucesso', texto),
  erro: (texto: string): string => emitir('erro', texto),
};

export function dispensar(id: string): void {
  const i = entradas.findIndex((e) => e.aviso.id === id);
  if (i < 0) return;
  entradas[i].cancelar?.();
  entradas.splice(i, 1);
  publicar();
}

export function limpar(): void {
  for (const e of entradas) e.cancelar?.();
  entradas = [];
  publicar();
}

/** Ponteiro/foco sobre a pilha congela a expiração; ao sair, cada aviso retoma o tempo que lhe restava. */
export function pausarExpiracao(novoPausado: boolean): void {
  if (novoPausado === pausado) return;
  pausado = novoPausado;
  for (const e of entradas) {
    if (pausado) desarmar(e);
    else armar(e);
  }
}

export function lerAvisos(): readonly Aviso[] {
  return snapshot;
}

function subscrever(ouvinte: () => void): () => void {
  ouvintes.add(ouvinte);
  return () => ouvintes.delete(ouvinte);
}

export function useAvisos(): readonly Aviso[] {
  return useSyncExternalStore(subscrever, lerAvisos, lerAvisos);
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `cd app && npx playwright test --project=unit tests/avisos.spec.ts`
Expected: `7 passed`.

- [ ] **Step 5: Lint e tipos**

Run: `cd app && npm run lint && npx tsc -b`
Expected: 0 erros novos (44 warnings pré-existentes do lint são aceitos).

- [ ] **Step 6: Commit**

```bash
git add app/src/lib/avisos.ts app/tests/avisos.spec.ts
git commit -m "feat(avisos): store puro dos avisos flutuantes -- fila, expiracao, pausa e dedupe, provado em Node"
```

---

### Task 2: O renderer `Avisos.tsx`, montado no shell da empresa

**Files:**
- Create: `app/src/components/ui/Avisos.tsx`
- Modify: `app/src/components/ui/index.ts` (fim do arquivo)
- Modify: `app/src/index.css:356-372` (regra `.cartao-terminal`)
- Modify: `app/src/features/empresa/AppShellEmpresa.tsx:708-716` (dentro do wrapper `.tema-empresa`, irmão de `<main>`)
- Test: `app/tests/visual-empresa/avisos-renderer.spec.ts`

**Interfaces:**
- Consumes: `useAvisos`, `dispensar`, `limpar`, `pausarExpiracao`, `Aviso` de `lib/avisos.ts` (Task 1).
- Produces: `<Avisos />` (sem props) exportado por `components/ui`; região `[data-avisos]`; cada cartão `[data-aviso="sucesso"|"erro"]` com `role="status"`/`role="alert"`; botão `aria-label="Fechar aviso"`; `<time>` com a hora; classe CSS `.cartao-terminal-sm`.

- [ ] **Step 0: Carregar a `frontend-design` antes de codar (spec §7.6)**

Invoque a skill `frontend-design` com o spec §4 e o mock `docs/superpowers/specs/2026-09-01-avisos-mock-direcao-b.html` como direção **já decidida**. A skill cuida do acabamento (timing, easing, hierarquia tipográfica) — **não** reabre posição, pilha, filete, hora, × ou marcas `+`. Se ela sugerir algo que contradiga o spec §4, o spec vence; registre a sugestão no relatório da task.

- [ ] **Step 1: Escrever o teste que falha**

`app/tests/visual-empresa/avisos-renderer.spec.ts`:

```ts
/**
 * O renderer dos avisos (toast), isolado da camada de dados — spec §3.2 e §4.
 *
 * Emite avisos direto no store importando o MESMO módulo que o app usa
 * (`/src/lib/avisos.ts`, servido pelo Vite — mesma URL, mesma instância). A
 * rota `/__preview/empresa-lancamentos` monta o `AppShellEmpresa` sem sessão;
 * é onde `<Avisos />` vive.
 */
import { expect, test, type Page } from 'playwright/test';
import { corDeFundoDe, corDoTextoPintadoDe, razaoDeContraste } from '../visual/helpers/contraste';

async function emitir(page: Page, tipo: 'sucesso' | 'erro', texto: string): Promise<void> {
  await page.evaluate(
    async ({ tipo, texto }) => {
      const m = (await import('/src/lib/avisos.ts')) as {
        avisar: { sucesso(t: string): string; erro(t: string): string };
      };
      m.avisar[tipo](texto);
    },
    { tipo, texto },
  );
}

test.beforeEach(async ({ page }) => {
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.goto('/__preview/empresa-lancamentos');
  await expect(page.locator('[data-lancamentos]')).toBeVisible(); // âncora: a casca montou
});

test('sucesso vira role=status com o texto, a hora HH:mm e o botao Fechar aviso', async ({ page }) => {
  await emitir(page, 'sucesso', 'Conta criada');
  const cartao = page.locator('[data-avisos] [data-aviso="sucesso"]');
  await expect(cartao).toHaveCount(1);
  await expect(cartao).toHaveAttribute('role', 'status');
  await expect(cartao).toContainText('Conta criada');
  await expect(cartao.locator('time')).toHaveText(/^\d{2}:\d{2}$/);
  await expect(cartao.getByRole('button', { name: 'Fechar aviso' })).toBeVisible();
  // Não há alerta: sucesso não interrompe o leitor de tela.
  await expect(page.locator('[data-avisos] [role="alert"]')).toHaveCount(0);
});

test('erro vira role=alert, em vermelho, com filete lateral negative', async ({ page }) => {
  await emitir(page, 'erro', 'Não foi possível salvar agora. Tente de novo.');
  const cartao = page.locator('[data-avisos] [data-aviso="erro"]');
  await expect(cartao).toHaveAttribute('role', 'alert');
  await expect(cartao).toContainText('Não foi possível salvar agora. Tente de novo.');
  const cores = await cartao.evaluate((el) => {
    const s = getComputedStyle(el);
    return { filete: s.borderLeftColor, fileteLargura: s.borderLeftWidth, texto: s.color };
  });
  expect(cores.fileteLargura).toBe('4px');
  // Filete e texto pintados com a MESMA cor (`negative`) — prova por igualdade, não por hex.
  expect(cores.filete).toBe(cores.texto);
});

test('pilha de 3: o quarto entra e o primeiro sai; o mais novo fica embaixo', async ({ page }) => {
  await emitir(page, 'sucesso', 'um');
  await emitir(page, 'sucesso', 'dois');
  await emitir(page, 'sucesso', 'tres');
  const cartoes = page.locator('[data-avisos] [data-aviso]');
  await expect(cartoes).toHaveCount(3);
  await emitir(page, 'sucesso', 'quatro');
  await expect(cartoes).toHaveCount(3);
  await expect(page.locator('[data-avisos]').getByText('um', { exact: true })).toHaveCount(0);
  await expect(cartoes.nth(2)).toContainText('quatro'); // último do DOM = mais novo
  const topos = await cartoes.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top));
  expect(topos[0]).toBeLessThan(topos[1]);
  expect(topos[1]).toBeLessThan(topos[2]); // mais novo mais embaixo na tela
});

test('o X dispensa so aquele aviso; os outros ficam', async ({ page }) => {
  await emitir(page, 'sucesso', 'fica um');
  await emitir(page, 'sucesso', 'sai');
  await emitir(page, 'sucesso', 'fica dois');
  const alvo = page.locator('[data-avisos] [data-aviso]').filter({ hasText: 'sai' });
  await alvo.getByRole('button', { name: 'Fechar aviso' }).click();
  await expect(page.locator('[data-avisos] [data-aviso]')).toHaveCount(2);
  await expect(page.locator('[data-avisos]').getByText('fica um')).toBeVisible();
  await expect(page.locator('[data-avisos]').getByText('fica dois')).toBeVisible();
  await expect(page.locator('[data-avisos]').getByText('sai', { exact: true })).toHaveCount(0);
});

test('sucesso expira sozinho em ~4s e o ponteiro sobre a pilha segura', async ({ page }) => {
  await emitir(page, 'sucesso', 'Conta criada');
  const cartao = page.locator('[data-avisos] [data-aviso="sucesso"]');
  await expect(cartao).toHaveCount(1);
  await cartao.hover();
  await page.waitForTimeout(4_500); // pausado: ainda está
  await expect(cartao).toHaveCount(1);
  await page.mouse.move(5, 5); // sai da pilha: retoma o restante (~4s)
  await expect(cartao).toHaveCount(0, { timeout: 6_000 });
});

test('prefers-reduced-motion: o cartao nao anima (transition-property none)', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await emitir(page, 'sucesso', 'Conta criada');
  const cartao = page.locator('[data-avisos] [data-aviso="sucesso"]');
  await expect(cartao).toBeVisible(); // âncora
  const prop = await cartao.evaluate((el) => getComputedStyle(el).transitionProperty);
  expect(prop).toBe('none');
});

test('contraste AA: a hora (text-muted) sobre a superficie do cartao mede >= 4,5:1', async ({ page }) => {
  await emitir(page, 'sucesso', 'Conta criada');
  await expect(page.locator('[data-avisos] time')).toBeVisible();
  const texto = await corDoTextoPintadoDe(page, '[data-avisos] time');
  const fundo = await corDeFundoDe(page, '[data-avisos] [data-aviso="sucesso"]');
  const razao = razaoDeContraste(texto, fundo);
  test.info().annotations.push({ type: 'contraste', description: `hora/superficie = ${razao.toFixed(2)}:1` });
  expect(razao).toBeGreaterThanOrEqual(4.5);
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd app && npx playwright test --project=visual-empresa tests/visual-empresa/avisos-renderer.spec.ts`
Expected: FAIL em todos — `[data-avisos]` não existe.

- [ ] **Step 3: Extrair `.cartao-terminal-sm` no CSS**

Em `app/src/index.css`, substituir o bloco das linhas 363–372 por:

```css
.tema-empresa .cartao-terminal { position: relative; border-radius: 20px; }
/* Miniatura do mesmo vocabulário para os avisos flutuantes (spec Avisos §4):
   mesmas marcas `+`, cantos mais justos. Sem `border-radius` aqui — o raio
   é do componente. */
.tema-empresa .cartao-terminal-sm { position: relative; }
.tema-empresa .cartao-terminal::before,
.tema-empresa .cartao-terminal::after,
.tema-empresa .cartao-terminal-sm::before,
.tema-empresa .cartao-terminal-sm::after {
  content: '+';
  position: absolute; right: 10px;
  font-family: var(--font-dado); font-size: 11px; line-height: 1;
  color: var(--color-text-muted); opacity: .55; pointer-events: none;
}
.tema-empresa .cartao-terminal::before { top: 8px; }
.tema-empresa .cartao-terminal::after { bottom: 8px; }
.tema-empresa .cartao-terminal-sm::before { top: 4px; right: 8px; }
.tema-empresa .cartao-terminal-sm::after { bottom: 4px; right: 8px; }
```

- [ ] **Step 4: Escrever o componente**

`app/src/components/ui/Avisos.tsx`:

```tsx
import { AlertCircle, Check, X } from 'lucide-react';
import { useEffect } from 'react';
import { dispensar, limpar, pausarExpiracao, useAvisos, LIMITE_DE_AVISOS, type Aviso } from '../../lib/avisos';
import { cn } from './utils';

/**
 * A pilha de avisos flutuantes do Volt Empresa — spec
 * `docs/superpowers/specs/2026-09-01-avisos-feedback-de-gravacao-design.md`
 * §3.2 e §4 (direção B: cartão-terminal em miniatura, canto inferior direito).
 *
 * Monta UMA vez, no `AppShellEmpresa`. NÃO montar no `AppShell` pessoal — é
 * a ausência dele lá que mantém o lado pessoal intacto (D-1). Ao montar,
 * `limpar()` descarta qualquer aviso nascido no lado pessoal antes da troca
 * de casca.
 *
 * Sucesso é `role="status"` (não interrompe o leitor de tela); erro é
 * `role="alert"`. Nenhum `aria-live` explícito — o role já o implica, e
 * duplicar faz alguns leitores anunciarem duas vezes. O cartão nunca rouba
 * foco; o × entra na ordem do Tab no fim do DOM da casca.
 */
export function Avisos() {
  const avisos = useAvisos();

  useEffect(() => {
    limpar();
    return () => pausarExpiracao(false);
  }, []);

  return (
    <div
      data-avisos
      aria-label="Avisos"
      className="pointer-events-none fixed inset-x-4 bottom-[calc(1.25rem+env(safe-area-inset-bottom))] z-50 flex flex-col items-end gap-3 sm:inset-x-auto sm:right-5"
      onMouseEnter={() => pausarExpiracao(true)}
      onMouseLeave={() => pausarExpiracao(false)}
      onFocusCapture={() => pausarExpiracao(true)}
      onBlurCapture={() => pausarExpiracao(false)}
    >
      {avisos.map((aviso, i) => (
        <CartaoAviso
          key={aviso.id}
          aviso={aviso}
          // O mais antigo da pilha cheia recua (70%) — spec §4, "Pilha".
          apagado={avisos.length === LIMITE_DE_AVISOS && i === 0}
        />
      ))}
    </div>
  );
}

function horaDe(ms: number): string {
  return new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function CartaoAviso({ aviso, apagado }: { aviso: Aviso; apagado: boolean }) {
  const ehErro = aviso.tipo === 'erro';
  return (
    <div
      data-aviso={aviso.tipo}
      role={ehErro ? 'alert' : 'status'}
      className={cn(
        'cartao-terminal-sm pointer-events-auto flex w-full items-center gap-3 rounded-[14px] border border-border-glass-strong border-l-4 bg-surface px-3.5 py-3 text-sm font-medium shadow-glass',
        // Entrada: nasce 8px abaixo e transparente, assenta em `--duration-fast`.
        'transition-[opacity,transform] duration-[var(--duration-fast)] ease-glass starting:translate-y-2 starting:opacity-0 motion-reduce:transition-none',
        ehErro ? 'border-l-negative text-negative sm:w-[360px]' : 'border-l-positive text-text-primary sm:w-[320px]',
        apagado && 'opacity-70',
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'grid size-[22px] flex-none place-items-center rounded-pill',
          ehErro ? 'bg-negative-soft text-negative' : 'bg-positive-soft text-positive',
        )}
      >
        {ehErro ? <AlertCircle className="size-3.5" /> : <Check className="size-3.5" />}
      </span>
      <span className={cn('min-w-0 flex-1', ehErro && 'line-clamp-3')} title={ehErro ? aviso.texto : undefined}>
        {aviso.texto}
      </span>
      <time dateTime={new Date(aviso.criadoEm).toISOString()} className="font-dado text-xs text-text-muted">
        {horaDe(aviso.criadoEm)}
      </time>
      <button
        type="button"
        aria-label="Fechar aviso"
        onClick={() => dispensar(aviso.id)}
        className="grid size-8 flex-none place-items-center rounded-control text-text-muted transition-colors duration-[var(--duration-fast)] ease-glass hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <X className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}
```

Exportar no barrel — acrescentar ao fim de `app/src/components/ui/index.ts`:

```ts
export { Avisos } from './Avisos';
```

- [ ] **Step 5: Montar no `AppShellEmpresa`**

Em `app/src/features/empresa/AppShellEmpresa.tsx`, importar `Avisos` junto dos outros imports de `components/ui` (ou `import { Avisos } from '../../components/ui/Avisos';`) e, no JSX, logo **após** o `</main>` (linha 716) e **antes** do `</div>` que fecha `.tema-empresa`:

```tsx
      </main>
      {/* Avisos flutuantes (spec 2026-09-01-avisos): montado AQUI, dentro do
          `.tema-empresa`, e em lugar nenhum do app pessoal — é a ausência lá
          que mantém o escopo (D-1). Fora do `<main>` para não entrar no fluxo
          nem no Suspense do conteúdo. */}
      <Avisos />
    </div>
```

- [ ] **Step 6: Rodar e ver passar**

Run: `cd app && npx playwright test --project=visual-empresa tests/visual-empresa/avisos-renderer.spec.ts`
Expected: `7 passed`. Se o teste de contraste reprovar (< 4,5), trocar `text-text-muted` do `<time>` por `text-text-secondary` (spec §4.1) e re-rodar.

- [ ] **Step 7: Lint, tipos e a suíte de empresa inteira (sozinha)**

Run: `cd app && npm run lint && npx tsc -b`
Expected: zero `jsx-a11y`, zero erro TS.
Run: `cd app && npx playwright test --project=visual-empresa`
Expected: `483 passed` (476 + 7), `0 failed`. Se aparecerem dezenas de falhas espalhadas, é contenção — confira `Get-Process node` e re-rode sozinho antes de investigar.

- [ ] **Step 8: Commit**

```bash
git add app/src/components/ui/Avisos.tsx app/src/components/ui/index.ts app/src/index.css app/src/features/empresa/AppShellEmpresa.tsx app/tests/visual-empresa/avisos-renderer.spec.ts
git commit -m "feat(avisos): renderer da pilha (direcao B) montado so no shell da empresa"
```

---

### Task 3: Família A — `criarHooksCrud({ avisos })` e as quatro entidades

**Files:**
- Create: `app/src/lib/hooks/avisosDeCrud.ts`
- Test: `app/tests/avisos-de-crud.spec.ts`
- Modify: `app/src/lib/hooks/crud.ts:86-144`
- Modify: `app/src/lib/hooks/useTransacoes.ts:30-31`, `useContas.ts:24-25`, `useCategorias.ts:18-19`, `useOrcamentos.ts:19-20`
- Test: `app/tests/visual-empresa/avisos-gravacao.spec.ts`

**Interfaces:**
- Consumes: `avisar` (Task 1); `mensagemDoBanco(erro: unknown): string` de `lib/onboarding.ts:285` (só importa `./documento` — seguro em Node).
- Produces:
  ```ts
  // avisosDeCrud.ts
  export interface AvisosCrud { criar?: string; atualizar?: string; remover?: string }
  export type OperacaoCrud = 'criar' | 'atualizar' | 'remover';
  export interface Emissor { sucesso(texto: string): string; erro(texto: string): string }
  export function avisarSucessoDe(avisos: AvisosCrud | undefined, operacao: OperacaoCrud, emissor?: Emissor): void;
  export function avisarErroDe(avisos: AvisosCrud | undefined, erro: unknown, emissor?: Emissor): void;
  // crud.ts
  export interface OpcoesCrud { avisos?: AvisosCrud }
  export function criarHooksCrud<T, TNovo, TAtualizar>(servico: ServicoCrud<...>, opcoes?: OpcoesCrud): { useCriar; useAtualizar; useRemover };
  ```

- [ ] **Step 1: Teste das funções puras (falha)**

`app/tests/avisos-de-crud.spec.ts`:

```ts
/**
 * A cola entre `criarHooksCrud({ avisos })` e o store — spec §3.3. Funções
 * puras com emissor injetado: a prova de que SEM `avisos` nada é emitido é o
 * contrato de "o lado pessoal não muda um byte" (aceite 3).
 */
import { expect, test } from 'playwright/test';
import { avisarErroDe, avisarSucessoDe, type Emissor } from '../src/lib/hooks/avisosDeCrud';

function emissorFalso() {
  const chamadas: { tipo: 'sucesso' | 'erro'; texto: string }[] = [];
  const emissor: Emissor = {
    sucesso: (texto) => {
      chamadas.push({ tipo: 'sucesso', texto });
      return 'id';
    },
    erro: (texto) => {
      chamadas.push({ tipo: 'erro', texto });
      return 'id';
    },
  };
  return { emissor, chamadas };
}

test('com avisos declarados, cada operacao emite o SEU texto de sucesso', () => {
  const { emissor, chamadas } = emissorFalso();
  const avisos = { criar: 'Conta criada', atualizar: 'Conta atualizada', remover: 'Conta removida' };
  avisarSucessoDe(avisos, 'criar', emissor);
  avisarSucessoDe(avisos, 'atualizar', emissor);
  avisarSucessoDe(avisos, 'remover', emissor);
  expect(chamadas).toEqual([
    { tipo: 'sucesso', texto: 'Conta criada' },
    { tipo: 'sucesso', texto: 'Conta atualizada' },
    { tipo: 'sucesso', texto: 'Conta removida' },
  ]);
});

test('operacao sem texto declarado nao emite sucesso; mas o erro sai se `avisos` existe', () => {
  const { emissor, chamadas } = emissorFalso();
  const avisos = { criar: 'Orçamento salvo' }; // só criar
  avisarSucessoDe(avisos, 'remover', emissor);
  expect(chamadas).toEqual([]);
  avisarErroDe(avisos, { code: '42501', message: 'permission denied' }, emissor);
  expect(chamadas).toEqual([{ tipo: 'erro', texto: 'permission denied' }]);
});

test('erro passa por mensagemDoBanco: rede vira texto em PT, corpo vazio vira o fallback', () => {
  const { emissor, chamadas } = emissorFalso();
  avisarErroDe({ criar: 'x' }, new TypeError('Failed to fetch'), emissor);
  avisarErroDe({ criar: 'x' }, {}, emissor);
  expect(chamadas.map((c) => c.texto)).toEqual([
    'Sem conexão com o servidor. Verifique sua internet.',
    'Não foi possível salvar agora. Tente de novo.',
  ]);
});

test('SEM `avisos` (undefined) nada e emitido — nem sucesso, nem erro', () => {
  const { emissor, chamadas } = emissorFalso();
  avisarSucessoDe(undefined, 'criar', emissor);
  avisarSucessoDe(undefined, 'atualizar', emissor);
  avisarSucessoDe(undefined, 'remover', emissor);
  avisarErroDe(undefined, new Error('qualquer coisa'), emissor);
  expect(chamadas).toEqual([]);
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd app && npx playwright test --project=unit tests/avisos-de-crud.spec.ts`
Expected: FAIL — módulo inexistente.

- [ ] **Step 3: Implementar `avisosDeCrud.ts`**

```ts
import { avisar } from '../avisos';
import { mensagemDoBanco } from '../onboarding';

/**
 * Textos de aviso que um hook de entidade declara UMA vez para o trio
 * criar/atualizar/remover de `criarHooksCrud` — spec Avisos §3.3. Entidade
 * sem `avisos` = comportamento antigo, byte a byte (é assim que o lado
 * pessoal fica intacto: `useMetas`/`useAportes`/`useFatos`/`useAtivos` não
 * declaram nada nesta fase).
 */
export interface AvisosCrud {
  criar?: string;
  atualizar?: string;
  remover?: string;
}

export type OperacaoCrud = 'criar' | 'atualizar' | 'remover';

/** O que o store expõe; injetável para o teste em Node. */
export interface Emissor {
  sucesso(texto: string): string;
  erro(texto: string): string;
}

export function avisarSucessoDe(avisos: AvisosCrud | undefined, operacao: OperacaoCrud, emissor: Emissor = avisar): void {
  const texto = avisos?.[operacao];
  if (texto) emissor.sucesso(texto);
}

/**
 * Erro vira toast sempre que a entidade declarou `avisos` (mesmo que só um
 * dos três textos): a Família A não tem formulário aberto para mostrar o
 * erro inline — a linha otimista já sumiu. `mensagemDoBanco` é a tradução
 * única do projeto (RLS, sessão expirada, rede).
 */
export function avisarErroDe(avisos: AvisosCrud | undefined, erro: unknown, emissor: Emissor = avisar): void {
  if (!avisos) return;
  emissor.erro(mensagemDoBanco(erro));
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `cd app && npx playwright test --project=unit tests/avisos-de-crud.spec.ts`
Expected: `4 passed`.

- [ ] **Step 5: Ligar em `crud.ts`**

Em `app/src/lib/hooks/crud.ts`: importar `import { avisarErroDe, avisarSucessoDe, type AvisosCrud } from './avisosDeCrud';`, declarar após `ServicoCrud`:

```ts
export interface OpcoesCrud {
  /** Textos dos avisos flutuantes (spec Avisos §3.3). Sem isto, nenhum aviso é emitido. */
  avisos?: AvisosCrud;
}
```

e mudar a assinatura e os três hooks (linhas 91–141):

```ts
export function criarHooksCrud<T extends ComId, TNovo, TAtualizar extends object>(
  servico: ServicoCrud<T, TNovo, TAtualizar>,
  opcoes: OpcoesCrud = {},
) {
  const { baseKey, criar, atualizar, remover, montarOtimista } = servico;
  const { avisos } = opcoes;

  function useCriar() {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: criar,
      onMutate: async (novo: TNovo) => {
        await queryClient.cancelQueries({ queryKey: baseKey });
        const otimista = montarOtimista(novo);
        const rollback = atualizarListasCacheadas<T>(queryClient, baseKey, (lista) => [otimista, ...lista]);
        return { rollback };
      },
      onSuccess: () => avisarSucessoDe(avisos, 'criar'),
      // Rollback PRIMEIRO, aviso depois: a linha otimista some e o toast explica por quê.
      onError: (erro, _novo, contexto) => {
        contexto?.rollback();
        avisarErroDe(avisos, erro);
      },
      onSettled: () => queryClient.invalidateQueries({ queryKey: baseKey }),
    });
  }
```

Repetir o mesmo par `onSuccess`/`onError` em `useAtualizar` (operação `'atualizar'`) e `useRemover` (operação `'remover'`), mantendo `onMutate`/`onSettled` como estão.

- [ ] **Step 6: Declarar os textos nas quatro entidades**

Cada `crudDoEspaco` ganha o segundo argumento. `useContas.ts:25-31`:

```ts
  return criarHooksCrud<Conta, NovaConta, AtualizarConta>(
    {
      baseKey: queryKeys.contas.porEspaco(espacoId),
      criar: (novo) => criarConta(novo, exigirEspaco(espacoId)),
      atualizar: (id, alteracoes) => atualizarConta(id, alteracoes, exigirEspaco(espacoId)),
      remover: (id) => removerConta(id, exigirEspaco(espacoId)),
      montarOtimista: (novo) => ({ ...baseOtimistaEspaco(espacoId ?? ''), ...novo }),
    },
    // Avisos flutuantes (spec 2026-09-01-avisos §3.3). O renderer só existe no
    // lado empresa; no pessoal isto dispara para o vazio, de propósito.
    { avisos: { criar: 'Conta criada', atualizar: 'Conta atualizada', remover: 'Conta removida' } },
  );
```

Mesma forma em:
- `useTransacoes.ts` → `{ criar: 'Lançamento salvo', atualizar: 'Lançamento atualizado', remover: 'Lançamento removido' }`
- `useCategorias.ts` → `{ criar: 'Categoria criada', atualizar: 'Categoria atualizada', remover: 'Categoria removida' }`
- `useOrcamentos.ts` → `{ criar: 'Orçamento salvo', atualizar: 'Orçamento atualizado', remover: 'Orçamento removido' }`

**Não** tocar em `useMetas.ts`, `useAportes.ts`, `useFatos.ts`, `useAtivos.ts`.

- [ ] **Step 7: Teste ponta a ponta (falha antes do Step 5/6, passa depois — escreva agora e rode)**

`app/tests/visual-empresa/avisos-gravacao.spec.ts`:

```ts
/**
 * Família A ponta a ponta — spec §3.3/§5.2 (provas 1, 2, 3): a gravação passa
 * por `criarHooksCrud({ avisos })` e o aviso aparece sem que a tela saiba.
 * Contas usa o mesmo cenário de `contas-empresa.spec.ts`; a linha rápida, o
 * de `checkbox-pendente.spec.ts`.
 */
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const EMPRESA_ID = 'empresa-avisos';
const USUARIO_MOCK = 'usuario-avisos';

const CONTA_ITAU = {
  id: 'c2', espaco_id: EMPRESA_ID, nome: 'Itaú PJ', tipo: 'banco', instituicao: 'Itaú', icone: 'landmark',
  cor: '#6d5efc', saldo_inicial: 1000, incluir_no_saldo_geral: true, arquivada: false, criado_em: '', atualizado_em: '',
};

test.describe('Contas (dialog fecha antes do resultado)', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('**/rest/v1/**', (rota) =>
      rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
    );
    await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
    await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Avisos', pessoal: false }]);
    await interceptarRest(page, 'espaco_membros', [
      { usuario_id: USUARIO_MOCK, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
    ]);
    await injetarSessaoFake(page, USUARIO_MOCK);
  });

  test('criar conta com 201 mostra "Conta criada" em role=status', async ({ page }) => {
    await page.route('**/rest/v1/contas*', (rota) => {
      if (rota.request().method() === 'POST') {
        return rota.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify([{ ...CONTA_ITAU, id: 'c-nova', nome: 'Bradesco PJ' }]) });
      }
      return rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CONTA_ITAU]) });
    });
    await page.goto('/empresa/contas');
    await expect(page.getByText('Itaú PJ')).toBeVisible();
    await page.getByRole('button', { name: /nova conta/i }).click();
    await page.getByRole('textbox', { name: /nome/i }).fill('Bradesco PJ');
    await page.getByRole('button', { name: /criar conta/i }).click();

    const aviso = page.locator('[data-avisos] [role="status"]');
    await expect(aviso).toContainText('Conta criada');
    await expect(page.locator('[data-avisos] [role="alert"]')).toHaveCount(0);
  });

  test('criar conta com 403 (RLS): a linha otimista some E o erro vira toast role=alert', async ({ page }) => {
    await page.route('**/rest/v1/contas*', (rota) => {
      if (rota.request().method() === 'POST') {
        return rota.fulfill({
          status: 403,
          contentType: 'application/json',
          body: JSON.stringify({ code: '42501', message: 'new row violates row-level security policy for table "contas"' }),
        });
      }
      return rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CONTA_ITAU]) });
    });
    await page.goto('/empresa/contas');
    await expect(page.getByText('Itaú PJ')).toBeVisible(); // âncora: 1 conta
    await page.getByRole('button', { name: /nova conta/i }).click();
    await page.getByRole('textbox', { name: /nome/i }).fill('Bradesco PJ');
    await page.getByRole('button', { name: /criar conta/i }).click();

    const aviso = page.locator('[data-avisos] [role="alert"]');
    await expect(aviso).toContainText('row-level security'); // mensagemDoBanco devolve a mensagem crua
    // Rollback: a otimista "Bradesco PJ" não ficou; a que já existia continua.
    await expect(page.getByText('Itaú PJ')).toBeVisible();
    await expect(page.getByText('Bradesco PJ')).toHaveCount(0);
    await expect(page.locator('[data-avisos] [role="status"]')).toHaveCount(0);
  });
});

test.describe('Linha rápida de lançamento', () => {
  const CATEGORIA = {
    id: 'cat-aluguel', nome: 'Aluguel', icone: 'home', cor: '#6d5efc', tipo: 'despesa', arquivada: false,
    espaco_id: 'usuario-mock', criado_em: '', atualizado_em: '',
  };
  const CONTA = {
    id: 'c1', nome: 'Banco Empresa', tipo: 'banco', instituicao: null, cor: null, icone: null, saldo_inicial: 0,
    incluir_no_saldo_geral: true, arquivada: false, espaco_id: 'usuario-mock', criado_em: '', atualizado_em: '',
  };

  test('Enter na linha rapida com 201 mostra "Lançamento salvo"', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-08-15T12:00:00'));
    await page.route('**/rest/v1/**', (rota) =>
      rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
    );
    await interceptarRest(page, 'categorias', [CATEGORIA]);
    await interceptarRest(page, 'contas', [CONTA]);
    await page.route('**/rest/v1/transacoes*', (rota) => {
      if (rota.request().method() === 'POST') {
        return rota.fulfill({ status: 201, contentType: 'application/json', body: '[]' });
      }
      return rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    });

    await page.goto('/__preview/empresa-lancamentos');
    await expect(page.locator('[data-lancamentos]')).toBeVisible();
    const linha = page.locator('[data-linha-rapida-lancamento]');
    await linha.getByLabel('Valor').fill('30000');
    await linha.getByLabel('Descrição').fill('Aluguel de setembro');
    await linha.getByLabel('Categoria').selectOption(CATEGORIA.id);
    await linha.getByLabel('Valor').press('Enter');

    await expect(page.locator('[data-avisos] [role="status"]')).toContainText('Lançamento salvo');
    await expect(page.locator('[data-avisos] [role="alert"]')).toHaveCount(0);
  });
});
```

Run: `cd app && npx playwright test --project=visual-empresa tests/visual-empresa/avisos-gravacao.spec.ts`
Expected: `3 passed`. Se a prova da linha rápida não achar `[data-linha-rapida-lancamento]` ou a rota `/__preview/empresa-lancamentos` exigir sessão, copie o `beforeEach` de `tests/visual-empresa/checkbox-pendente.spec.ts:80-140` — é o cenário de referência.

- [ ] **Step 8: Lint, tipos, `unit` e `visual-empresa` inteiros (um por vez)**

Run: `cd app && npm run lint && npx tsc -b` → zero novo.
Run: `cd app && npx playwright test --project=unit` → `830 passed` (819 + 7 + 4).
Run: `cd app && npx playwright test --project=visual-empresa` → `486 passed` (483 + 3), `0 failed`.

- [ ] **Step 9: Commit**

```bash
git add app/src/lib/hooks/avisosDeCrud.ts app/src/lib/hooks/crud.ts app/src/lib/hooks/useTransacoes.ts app/src/lib/hooks/useContas.ts app/src/lib/hooks/useCategorias.ts app/src/lib/hooks/useOrcamentos.ts app/tests/avisos-de-crud.spec.ts app/tests/visual-empresa/avisos-gravacao.spec.ts
git commit -m "feat(avisos): criarHooksCrud ganha { avisos } -- contas, lancamentos, categorias e orcamentos avisam sucesso e erro"
```

---

### Task 4: Família B — sucesso nos hooks da Hierarquia (erro continua inline)

**Files:**
- Modify: `app/src/lib/hooks/useHierarquia.ts:52-141`
- Modify: `app/src/lib/hooks/useEspacoGestao.ts:96-190`
- Modify: `app/src/features/empresa/components/DialogoCriarFuncionario.tsx:19,444`
- Test: `app/tests/visual-empresa/avisos-hierarquia.spec.ts`

**Interfaces:**
- Consumes: `avisar` (Task 1); `[data-avisos]` (Task 2).
- Produces: nenhuma nova. Regra do spec §3.4: **nenhum `onError` de toast nestes hooks** — as telas que os usam já mostram o erro inline com o formulário aberto.

- [ ] **Step 1: Teste que falha**

`app/tests/visual-empresa/avisos-hierarquia.spec.ts` — cenário copiado de `criar-cargo-uma-etapa.spec.ts` (dados e `beforeEach`):

```ts
/**
 * Família B — spec §3.4 e §5.2 (provas 4 e 5): criar cargo pelo diálogo.
 * Sucesso → toast. Erro → SÓ o alerta inline do diálogo (que continua aberto
 * para corrigir); nenhum toast de erro — a regra "nunca os dois".
 */
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const EMPRESA_ID = 'empresa-avisos-hier';
const DONO_ID = 'dono-avisos-hier';
const SETOR_COMERCIAL = { id: 'setor-comercial-ah', nome: 'Comercial', cor: null, icone: null };
const CARGO_DIRETORA = { id: 'cargo-diretora-ah', nome: 'Diretora', escopo: 'tudo', permissoes: ['lancar', 'gerir_pessoas', 'gerir_cargos'], nivel: 1 };
const CARGO_GERENTE = { id: 'cargo-gerente-ah', nome: 'Gerente', escopo: 'setor', permissoes: ['lancar', 'gerir_cargos'], nivel: 3 };

test.beforeEach(async ({ page }) => {
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await injetarSessaoFake(page, DONO_ID);
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Avisos', pessoal: false }]);
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EMPRESA_ID]) }),
  );
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL]);
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: DONO_ID, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: DONO_ID, nome: 'Dono Teste', avatar_url: null, papel: 'dono' },
  ]);
});

async function abrirDialogoDeCargo(page: import('playwright/test').Page) {
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade' }).click();
  await expect(page.getByRole('button', { name: /Cargo Diretora, Grau 1,/ })).toBeVisible();
  await page.getByRole('button', { name: 'Cargo novo neste grau, Grau 3' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Criar cargo' });
  await expect(dialogo).toBeVisible();
  return dialogo;
}

test('criar cargo com 201: o dialogo fecha e "Cargo criado" aparece em role=status', async ({ page }) => {
  await page.route('**/rest/v1/cargos*', (rota) => {
    if (rota.request().method() === 'POST') {
      return rota.fulfill({
        status: 201, contentType: 'application/json',
        body: JSON.stringify({ id: 'cargo-novo-ah', nome: 'Supervisor', escopo: 'proprios', permissoes: [], nivel: 3 }),
      });
    }
    return rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CARGO_DIRETORA, CARGO_GERENTE]) });
  });
  const dialogo = await abrirDialogoDeCargo(page);
  await dialogo.getByLabel('Nome do cargo').fill('Supervisor');
  await dialogo.getByRole('button', { name: 'Criar cargo no grau 3' }).click();

  await expect(page.getByRole('dialog', { name: 'Criar cargo' })).toHaveCount(0);
  await expect(page.locator('[data-avisos] [role="status"]')).toContainText('Cargo criado');
  await expect(page.locator('[data-avisos] [role="alert"]')).toHaveCount(0);
});

test('criar cargo com 400: o erro fica INLINE no dialogo aberto e NENHUM toast de erro aparece', async ({ page }) => {
  await page.route('**/rest/v1/cargos*', (rota) => {
    if (rota.request().method() === 'POST') {
      return rota.fulfill({
        status: 400, contentType: 'application/json',
        body: JSON.stringify({ code: '23505', message: 'já existe um cargo com esse nome neste grau' }),
      });
    }
    return rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CARGO_DIRETORA, CARGO_GERENTE]) });
  });
  const dialogo = await abrirDialogoDeCargo(page);
  await dialogo.getByLabel('Nome do cargo').fill('Gerente');
  await dialogo.getByRole('button', { name: 'Criar cargo no grau 3' }).click();

  // Âncora positiva: o alerta inline, dentro do diálogo que continua aberto.
  await expect(dialogo).toBeVisible();
  await expect(dialogo.getByRole('alert')).toContainText('já existe um cargo com esse nome neste grau');
  // A regra "nunca os dois": nada na pilha flutuante.
  await expect(page.locator('[data-avisos] [role="alert"]')).toHaveCount(0);
  await expect(page.locator('[data-avisos] [role="status"]')).toHaveCount(0);
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd app && npx playwright test --project=visual-empresa tests/visual-empresa/avisos-hierarquia.spec.ts`
Expected: o 1º FAIL (sem "Cargo criado"); o 2º já PASSA (nada muda no erro) — é a âncora de que a regra vale antes e depois.

- [ ] **Step 3: `useHierarquia.ts` — sucesso nos seis hooks**

Importar `import { avisar } from '../avisos';` e, em cada `onSuccess`, avisar **depois** das invalidações (o cache já está certo quando o toast aparece):

```ts
export function useCriarSetor(espacoId: UUID) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (entrada: EntradaDeSetor) => criarSetor(espacoId, entrada),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [...CHAVE_SETORES, espacoId] });
      // Aviso flutuante (spec 2026-09-01-avisos §3.4). SEM `onError` aqui: quem
      // chama já mostra o erro inline, com o formulário aberto.
      avisar.sucesso('Setor criado');
    },
  });
}
```

Textos: `useAtualizarSetor` → `'Setor atualizado'` · `useApagarSetor` → `'Setor apagado'` · `useCriarCargo` → `'Cargo criado'` · `useAtualizarCargo` → `'Cargo atualizado'` · `useApagarCargo` → `'Cargo apagado'`. O comentário sobre `onError` vai só no primeiro; nos outros, uma linha `// spec avisos §3.4`.

- [ ] **Step 4: `useEspacoGestao.ts` — sucesso nos três hooks**

Mesma forma, após o `Promise.all` de invalidações:
- `useDefinirCargoDoMembro` → `avisar.sucesso('Cargo alterado')`
- `useDefinirAtivoDoMembro` → `avisar.sucesso(ativo ? 'Pessoa reativada' : 'Pessoa desligada')` — o `onSuccess` recebe `(_dados, { espacoId, ativo })`.
- `useRemoverMembro` → `avisar.sucesso('Pessoa removida')`

**Não** tocar em `useCriarEmpresa` (onboarding, fora do escopo).

- [ ] **Step 5: `DialogoCriarFuncionario.tsx` — o caso que não passa por hook**

Importar `import { avisar } from '../../../lib/avisos';` e, na linha 444, logo **após** `setCriado({ nome: nomeLimpo, senhaProvisoria: resultado.senhaProvisoria });`:

```ts
      // Toast de sucesso (spec avisos §3.4, "caso à parte"): criar pessoa não
      // passa por hook. O erro continua em `setErroServidor` — inline, com o
      // formulário aberto. NUNCA passe a senha para o aviso.
      avisar.sucesso('Pessoa adicionada');
```

- [ ] **Step 6: Rodar e ver passar**

Run: `cd app && npx playwright test --project=visual-empresa tests/visual-empresa/avisos-hierarquia.spec.ts`
Expected: `2 passed`.

- [ ] **Step 7: Lint, tipos, `visual-empresa` inteiro**

Run: `cd app && npm run lint && npx tsc -b` → zero novo.
Run: `cd app && npx playwright test --project=visual-empresa` → `488 passed` (486 + 2), `0 failed`. **Atenção:** `sem-convite.spec.ts` (unit) varre `src/` — nenhum texto novo pode conter "convite".

- [ ] **Step 8: Commit**

```bash
git add app/src/lib/hooks/useHierarquia.ts app/src/lib/hooks/useEspacoGestao.ts app/src/features/empresa/components/DialogoCriarFuncionario.tsx app/tests/visual-empresa/avisos-hierarquia.spec.ts
git commit -m "feat(avisos): hooks da Hierarquia e criar pessoa avisam sucesso -- erro continua inline"
```

---

### Task 5: Escopo do lado pessoal, dívidas, ponteiro e portão de fecho

**Files:**
- Test: `app/tests/visual/avisos-escopo.spec.ts`
- Modify: `docs/ROADMAP-EMPRESA.md` (PARTE 6 — nova seção "Da fase Avisos")
- Modify: `RETOMAR-AQUI.md` (topo)

**Interfaces:**
- Consumes: tudo das Tasks 1–4.

- [ ] **Step 1: A prova de que o pessoal não mudou (spec §5.2-8)**

`app/tests/visual/avisos-escopo.spec.ts`:

```ts
/**
 * O renderer dos avisos NÃO existe no lado pessoal — spec Avisos D-1/§3.2.
 * `useContas`/`useTransacoes` declaram `avisos` e são compartilhados; aqui o
 * `avisar()` dispara para o vazio. A prova é dupla: a região não está no DOM
 * E emitir um aviso não faz nada aparecer.
 */
import { expect, test } from 'playwright/test';
import { interceptarRest } from './helpers/mock-rest';

test('o AppShell pessoal nao monta [data-avisos], nem depois de um avisar()', async ({ page }) => {
  await interceptarRest(page, 'transacoes', []);
  await interceptarRest(page, 'categorias', []);
  await interceptarRest(page, 'metas', []);
  await interceptarRest(page, 'aportes', []);
  await page.goto('/__preview/analises');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible(); // âncora: a tela pessoal renderizou

  await expect(page.locator('[data-avisos]')).toHaveCount(0);
  await page.evaluate(async () => {
    const m = (await import('/src/lib/avisos.ts')) as { avisar: { sucesso(t: string): string } };
    m.avisar.sucesso('Conta criada');
  });
  await expect(page.getByText('Conta criada')).toHaveCount(0);
  await expect(page.locator('[role="status"]').filter({ hasText: 'Conta criada' })).toHaveCount(0);
});
```

Run: `cd app && npx playwright test --project=visual tests/visual/avisos-escopo.spec.ts`
Expected: `1 passed`. (Se `/__preview/analises` não tiver `<h1>`, use `page.locator('main')` visível como âncora.)

- [ ] **Step 2: Registrar as dívidas no ROADMAP (PARTE 6)**

Acrescentar em `docs/ROADMAP-EMPRESA.md`, PARTE 6, seção nova **"Da fase Avisos — feedback de gravação (01/09)"**, numerando na sequência (a última dívida hoje é a 57):

```markdown
### Da fase Avisos — feedback de gravação (01/09)

Spec: `docs/superpowers/specs/2026-09-01-avisos-feedback-de-gravacao-design.md`.

| # | Dívida | Por quê ficou |
|---|---|---|
| 58 | Migrar a faixa de recusa/"Desfazer" do arrastar (`ArrastarNaHierarquia.tsx:639-668`) para `<Avisos>` | Exige ação embutida no toast (botão) — feature própria (spec §6.1) |
| 59 | Ligar o lado pessoal: montar `<Avisos>` no `routes/AppShell.tsx` e declarar `avisos` em `useMetas`/`useAportes`/`useFatos`/`useAtivos` | Decisão de escopo do dono (D-1); poucas linhas quando for a hora |
| 60 | Componente `<Alerta>` inline compartilhado para as ~28 cópias de `role="alert"` do lado empresa | Refactor de consistência, não muda comportamento (spec §6.3) |
| 61 | Ação embutida ("Desfazer", "Ver") no toast | Pré-requisito da 58 (spec §6.4) |
```

- [ ] **Step 3: Atualizar o `RETOMAR-AQUI.md`**

Substituir o bloco do topo (linhas 1–40) por um parágrafo novo, mantendo o resto:

```markdown
# RETOMAR AQUI

**01/09 (noite) — fase Avisos (toast de sucesso/erro nas gravações do Volt
Empresa) ENTREGUE no branch `worktree-empresa-polimento`.** Spec
`docs/superpowers/specs/2026-09-01-avisos-feedback-de-gravacao-design.md`,
plano `docs/superpowers/plans/2026-09-01-avisos-feedback-de-gravacao.md`, 5
tarefas. Store puro (`lib/avisos.ts`), renderer só no `AppShellEmpresa`,
`criarHooksCrud({ avisos })` nas 4 entidades da empresa, sucesso nos hooks da
Hierarquia; erro em formulário aberto continua inline (regra §3.4). Dívidas 58–61 na
PARTE 6 do ROADMAP. Portão: <preencher com os números medidos no Step 4>.
⚠️ Merge/push: autorização permanente do dono (28/08) vale — publicar só com o
portão verde projeto por projeto.
```

(Trocar `<preencher…>` pelos números reais **depois** do Step 4 — um `RETOMAR-AQUI` com placeholder não pode ser commitado.)

- [ ] **Step 4: Portão de fecho — em série, um projeto por vez, sem nada mais rodando**

Antes: `Get-Process node -ErrorAction SilentlyContinue | Select-Object Id, StartTime` — nenhum `playwright`/`vite` residual. Se houver, `Stop-Process -Force`.

Run, nesta ordem, um de cada vez, anotando cada resultado:
1. `cd app && npm run lint` → 0 erro, zero `jsx-a11y`.
2. `cd app && npm run build` → limpo (`check:csp` incluso).
3. `cd app && npx playwright test --project=unit` → **830 passed** (819 + 11).
4. `cd app && npx playwright test --project=visual-empresa` → **488 passed** (476 + 12), 0 failed.
5. `cd app && npx playwright test --project=visual --workers=1` → **219 passed** (218 + 1), 2 skipped, 0 failed.

Baseline + novos = total medido em cada projeto. Qualquer divergência para **menos** é teste órfão ou regressão — investigar antes de fechar. Falha única dependente de tempo (`mare.spec.ts`) → re-rodar isolada 3× antes de chamar de regressão.

- [ ] **Step 5: Preencher os números no `RETOMAR-AQUI.md` e commitar**

```bash
git add app/tests/visual/avisos-escopo.spec.ts docs/ROADMAP-EMPRESA.md RETOMAR-AQUI.md
git commit -m "docs(avisos): fecha a fase -- prova de escopo do pessoal, dividas 58-61 e ponteiro"
```

- [ ] **Step 6: Revisão final do branch inteiro**

Despachar a revisão ampla com `superpowers:requesting-code-review` (template `code-reviewer.md`, modelo mais capaz), sobre `git diff aa8943b..HEAD` — o spec §7 (critérios de aceite) é a régua. Só depois dela verde, merge em `master` e push (autorização permanente do dono, 28/08).
