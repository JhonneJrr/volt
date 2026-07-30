---
tipo: plano
fase: FLUXO
status: em-andamento
data: 2026-07-30
projeto: meus-gastos
tags: [meus-gastos, plano]
---

> Relacionado: [[2026-07-30-fluxo-design-design]] (o spec que originou este plano)

# FLUXO — Redesenho da interface: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> ⚠️ **ESTADO EM 2026-07-30: PLANO ESCRITO, NADA IMPLEMENTADO.** O spec aprovado está em
> `docs/superpowers/specs/2026-07-30-fluxo-design-design.md`. Os mockups do brainstorm ficaram em
> `.superpowers/brainstorm/` (git-ignored, descartáveis).

**Goal:** Dar ao app uma identidade visual própria — FLUXO, a metáfora "dinheiro é água" — e
trocar o botão flutuante mudo por um leque magnético, sem remover nenhum dado, gráfico ou fluxo
existente.

**Architecture:** Tudo é cliente. Uma camada nova de primitivas visuais (`Reservatorio`,
`Eclusa`, `LequeMagnetico`) em `components/`, com a lógica pura de cada uma extraída para módulos
testáveis em Node (`lib/`). As páginas passam a compor essas primitivas no lugar do cabeçalho e
das barras atuais; os gráficos existentes (Recharts) são preservados e só ganham animação de
entrada. Nenhuma mudança de schema, serviço ou hook de dados.

**Tech Stack:** React 19 + TypeScript strict + Vite + Tailwind v4 (tokens em
`app/src/index.css`). Testes: runner do `playwright` (projetos `unit` e `visual`) — import de
`'playwright/test'`, **`@playwright/test` NÃO está instalado**. Gráficos: Recharts (mantido).

## Global Constraints

- **Nenhum teste pode criar usuário real** no Supabase de produção (ref `ngqebrprfnxbkrcbptns`).
- **Nenhum token do Supabase em arquivo versionado** — use `$SUPABASE_ACCESS_TOKEN`.
- `lib/` é a **única porta** para o backend. Telas não importam `@supabase/supabase-js` direto.
- Commits vão direto no `master`. **Todo push publica** (auto-deploy da Vercel).
- O idioma do código, dos comentários e dos commits é **português do Brasil**.
- Rodar de `app/`: `npm run lint`, `npm run build` (`check:csp && tsc -b && vite build`),
  `npm test` (projetos `unit` + `visual`; hoje 31 testes verdes — nenhum pode quebrar).
- **TypeScript strict está ligado.** `tsconfig.app.json` inclui só `src`.
- **`prefers-reduced-motion` deve desligar toda animação ambiente** (ondas, gota, marola, mola do
  leque). O comportamento funcional permanece idêntico.
- **Cor nunca é o único portador de informação** — todo estado (alerta, excedido) tem texto.
- **Nada de informação existente é removido.** Gráficos, filtros, chips de categoria, valores de
  orçamento, diálogos, realtime e PWA permanecem.
- Só ferramentas grátis; o `cn()` do projeto **não** usa tailwind-merge (classe da base vence
  `hidden`; não confie em `hidden sm:X` sobre componentes do design system).

---

## O que já foi verificado no código (2026-07-30)

Consumido por este plano; não precisa reinvestigar.

- **Scroll:** não existe container com `overflow-y` próprio. `AppShell.tsx:50` usa
  `min-h-svh lg:flex` e quem rola é a **janela** (`window`). O Respiro deve ouvir `window`, e a
  posição sticky do header é relativa ao viewport.
- **Fonte:** `index.html:13` já carrega Inter do Google Fonts com `preconnect`. A face display
  entra no MESMO link (`family=Inter:...&family=Space+Grotesk:wght@500;700`), sem requisição nova.
- **Orçamentos:** `lib/orcamento.ts:29` exporta
  `classificarOrcamento(gasto, limite): { temLimite, razao, percentualUsado, excedeu, quaseNoLimite, restante, excedente }`.
  A Eclusa consome isso — não recalcula nada.
- **Barra atual:** `components/charts/BarraProgressoOrcamento.tsx` tem `role="progressbar"` com
  `aria-valuenow/min/max/valuetext`. A Eclusa **preserva esses atributos**.
- **GastosPage:** `totalMes`/`totalAnterior` (linhas 178-181), `orcamentosDoMes` (226),
  `<header ref={sentinelaRef}>` (linha ~265) com `BotaoMes` e o `<Button>` "Adicionar gasto".
  `sentinelaRef` vem de `useFabAoRolar` (Fase 22) — **será substituído** pelo novo hook.
- **CarteiraPage:** `saldoGeral` (145), `entradasMes`/`saidasMes` (161-162), `resultadoMes` (163).
- **MetasPage:** `resumo.guardado` / `resumo.alvos` já calculados; `concluidaPorMeta` existe.
- **Donut:** `DonutGastosPorCategoria.tsx` usa Recharts (`Pie`, `Cell`, `ResponsiveContainer`).
- **Diálogo de aporte:** `AddAporteDialog` exige `meta: Meta | null` — para aportar pelo leque em
  outra aba é preciso escolher a meta antes (ver Tarefa 8).
- **Fase 22 deixou:** `BotaoCriarFlutuante` + `useFabAoRolar` em `components/ui/`, usados nas 3
  páginas. Este plano os **substitui** pelo leque.

---

## File Structure

**Criar:**
- `app/src/lib/fluxo.ts` — lógica pura da metáfora (nível da água, estado da eclusa). Sem React.
- `app/src/lib/leque.ts` — geometria pura do leque (ângulo → fatia, posição das bolhas). Sem React.
- `app/src/components/fluxo/Reservatorio.tsx` — o header-cartão com água (apresentacional).
- `app/src/components/fluxo/OndasAgua.tsx` — o SVG das duas ondas + regra de reduced-motion.
- `app/src/components/fluxo/useRespiro.ts` — hook que mapeia scroll da janela → progresso 0..1.
- `app/src/components/fluxo/Eclusa.tsx` — a barra de orçamento re-vestida.
- `app/src/components/fluxo/GotaCriacao.tsx` — a animação da gota + marola.
- `app/src/components/fluxo/LequeMagnetico.tsx` — o FAB com os três gestos.
- `app/src/components/fluxo/index.ts` — barril de exportação.
- `app/tests/fluxo.spec.ts` — testes puros de `lib/fluxo.ts`.
- `app/tests/leque.spec.ts` — testes puros de `lib/leque.ts`.
- `app/tests/visual/fluxo-visual.spec.ts` — regressão visual do Respiro, Eclusa e Leque.

**Modificar:** `app/index.html` (fonte display), `app/src/index.css` (tokens de água e display),
`app/src/features/gastos/pages/GastosPage.tsx`, `app/src/features/carteira/pages/CarteiraPage.tsx`,
`app/src/features/metas/pages/MetasPage.tsx`,
`app/src/features/ajustes/pages/AjustesPage.tsx`,
`app/src/components/charts/DonutGastosPorCategoria.tsx`,
`app/src/components/ui/index.ts` (remover exports do FAB antigo), `ROADMAP.md`.

**Remover ao final (Tarefa 9):** `app/src/components/ui/BotaoCriarFlutuante.tsx`.

---

## Tarefas

Ordem: primitivas puras e testáveis primeiro (1-2), depois os componentes visuais isolados (3-5),
depois a composição nas páginas (6-8), e por fim limpeza + regressão visual + fechamento (9-11).

### Tarefa 1: Lógica pura da metáfora (`lib/fluxo.ts`)

**Files:** Create `app/src/lib/fluxo.ts`, `app/tests/fluxo.spec.ts`

**Interfaces produzidas:**
- `type EstadoAgua = 'neutro' | 'normal' | 'alerta' | 'excedido'`
- `type NivelAgua = { fracao: number; estado: EstadoAgua; rotulo: string; temBase: boolean }`
- `nivelDeOrcamento(gastoTotal: number, limiteTotal: number): NivelAgua`
- `nivelDeProporcao(parte: number, total: number, rotuloSufixo: string): NivelAgua`

- [ ] **Passo 1: escrever o teste que falha** — `app/tests/fluxo.spec.ts`:

```ts
import { test, expect } from 'playwright/test';
import { nivelDeOrcamento, nivelDeProporcao } from '../src/lib/fluxo';

test('sem orçamento definido: nível neutro que convida a definir', () => {
  const n = nivelDeOrcamento(1200, 0);
  expect(n.temBase).toBe(false);
  expect(n.estado).toBe('neutro');
  expect(n.fracao).toBeCloseTo(0.35, 5);
  expect(n.rotulo).toBe('Defina orçamentos para acompanhar o nível');
});

test('uso normal do orçamento', () => {
  const n = nivelDeOrcamento(580, 1000);
  expect(n.temBase).toBe(true);
  expect(n.estado).toBe('normal');
  expect(n.fracao).toBeCloseTo(0.58, 5);
  expect(n.rotulo).toBe('58% do orçamento do mês');
});

test('a partir de 80% entra em alerta', () => {
  expect(nivelDeOrcamento(800, 1000).estado).toBe('alerta');
  expect(nivelDeOrcamento(799, 1000).estado).toBe('normal');
});

test('acima do limite: excedido, e a água não passa de 100%', () => {
  const n = nivelDeOrcamento(1500, 1000);
  expect(n.estado).toBe('excedido');
  expect(n.fracao).toBe(1);
  expect(n.rotulo).toBe('Orçamento do mês estourado');
});

test('soma em centavos inteiros — 10 lançamentos de 0,10 num limite de 1,00', () => {
  const n = nivelDeOrcamento(0.1 * 10, 1);
  expect(n.fracao).toBe(1);
});

test('proporção genérica (Metas/Carteira)', () => {
  const n = nivelDeProporcao(23800, 35500, 'do total das metas');
  expect(n.fracao).toBeCloseTo(0.6704, 3);
  expect(n.rotulo).toBe('67% do total das metas');
  expect(n.estado).toBe('normal');
});

test('proporção sem base: neutro', () => {
  const n = nivelDeProporcao(0, 0, 'do total das metas');
  expect(n.temBase).toBe(false);
  expect(n.estado).toBe('neutro');
});
```

- [ ] **Passo 2:** `cd app && npm test -- fluxo` — esperado: FAIL, módulo não existe.
- [ ] **Passo 3:** criar `app/src/lib/fluxo.ts`:

```ts
/**
 * Lógica pura da metáfora FLUXO ("dinheiro é água"): converte números
 * financeiros no nível e no estado da água que o Reservatório desenha.
 *
 * Sem React, sem acesso a rede — testável em Node puro.
 */

/** Estado da água. `neutro` = não há base de comparação (nenhum orçamento/alvo). */
export type EstadoAgua = 'neutro' | 'normal' | 'alerta' | 'excedido';

export type NivelAgua = {
  /** Altura da água, 0..1 (nunca passa de 1 — água não transborda o copo). */
  fracao: number;
  estado: EstadoAgua;
  /** Texto exibido sobre a água. Nunca depende só de cor para informar. */
  rotulo: string;
  /** false quando não há denominador real (sem orçamento definido, sem metas). */
  temBase: boolean;
};

/** A partir de 80% do orçamento a água entra em alerta (mesmo limiar de lib/orcamento.ts). */
const LIMIAR_ALERTA = 0.8;
/** Altura de repouso quando não há base: meio-copo, sem prometer medição. */
const FRACAO_NEUTRA = 0.35;

/** Soma em centavos inteiros, como o resto do app (evita erro de float). */
function razaoExata(parte: number, total: number): number {
  return Math.round(parte * 100) / Math.round(total * 100);
}

/**
 * Nível da aba Gastos: quanto do orçamento total do mês já foi consumido.
 * Sem nenhum orçamento definido, devolve estado neutro com convite a definir —
 * um medidor sem denominador mentiria.
 */
export function nivelDeOrcamento(gastoTotal: number, limiteTotal: number): NivelAgua {
  if (!(limiteTotal > 0)) {
    return {
      fracao: FRACAO_NEUTRA,
      estado: 'neutro',
      rotulo: 'Defina orçamentos para acompanhar o nível',
      temBase: false,
    };
  }
  const razao = razaoExata(gastoTotal, limiteTotal);
  if (razao > 1) {
    return { fracao: 1, estado: 'excedido', rotulo: 'Orçamento do mês estourado', temBase: true };
  }
  return {
    fracao: razao,
    estado: razao >= LIMIAR_ALERTA ? 'alerta' : 'normal',
    rotulo: `${Math.round(razao * 100)}% do orçamento do mês`,
    temBase: true,
  };
}

/**
 * Nível genérico por proporção (Metas: guardado/alvos; Carteira: entradas/saídas).
 * Não tem noção de "estourar": passar de 100% aqui é bom, então satura em 1
 * e permanece `normal`.
 */
export function nivelDeProporcao(parte: number, total: number, rotuloSufixo: string): NivelAgua {
  if (!(total > 0)) {
    return { fracao: FRACAO_NEUTRA, estado: 'neutro', rotulo: rotuloSufixo, temBase: false };
  }
  const razao = razaoExata(parte, total);
  return {
    fracao: Math.min(razao, 1),
    estado: 'normal',
    rotulo: `${Math.round(razao * 100)}% ${rotuloSufixo}`,
    temBase: true,
  };
}
```

- [ ] **Passo 4:** `npm test -- fluxo` — esperado: 7 passed.
- [ ] **Passo 5:** `npm run build` (garante que o strict aceita).
- [ ] **Passo 6:** commit.

### Tarefa 2: Geometria pura do leque (`lib/leque.ts`)

**Files:** Create `app/src/lib/leque.ts`, `app/tests/leque.spec.ts`

**Interfaces produzidas:**
- `type PosicaoBolha = { x: number; y: number }`
- `posicaoNoArco(indice: number, total: number, raio: number): PosicaoBolha`
- `anguloDoPonteiro(dx: number, dy: number): number`
- `fatiaSelecionada(angulo: number, distancia: number, total: number): number | null`

- [ ] **Passo 1: escrever o teste que falha** — `app/tests/leque.spec.ts`:

```ts
import { test, expect } from 'playwright/test';
import { anguloDoPonteiro, fatiaSelecionada, posicaoNoArco } from '../src/lib/leque';

test('a primeira bolha nasce acima do botão', () => {
  const p = posicaoNoArco(0, 4, 100);
  expect(p.x).toBeCloseTo(0, 5);
  expect(p.y).toBeCloseTo(-100, 5);
});

test('a última bolha do arco de 90 graus fica à esquerda', () => {
  const p = posicaoNoArco(3, 4, 100);
  expect(p.x).toBeCloseTo(-100, 5);
  expect(p.y).toBeCloseTo(0, 5);
});

test('ângulo: para cima é 0, para a esquerda é 90', () => {
  expect(anguloDoPonteiro(0, -50)).toBeCloseTo(0, 5);
  expect(anguloDoPonteiro(-50, 0)).toBeCloseTo(90, 5);
});

test('perto demais do centro não seleciona nada (evita disparo acidental)', () => {
  expect(fatiaSelecionada(0, 20, 4)).toBeNull();
});

test('mira na direção da bolha seleciona a fatia', () => {
  expect(fatiaSelecionada(0, 80, 4)).toBe(0);
  expect(fatiaSelecionada(30, 80, 4)).toBe(1);
  expect(fatiaSelecionada(90, 80, 4)).toBe(3);
});

test('desvio dentro da tolerância ainda pega a fatia', () => {
  expect(fatiaSelecionada(12, 80, 4)).toBe(0);
});

test('fora do arco não seleciona (cancelar soltando longe)', () => {
  expect(fatiaSelecionada(150, 80, 4)).toBeNull();
  expect(fatiaSelecionada(-40, 80, 4)).toBeNull();
});

test('com 2 ações o arco se divide igualmente', () => {
  expect(fatiaSelecionada(0, 80, 2)).toBe(0);
  expect(fatiaSelecionada(90, 80, 2)).toBe(1);
});
```

- [ ] **Passo 2:** `npm test -- leque` — esperado: FAIL, módulo não existe.
- [ ] **Passo 3:** criar `app/src/lib/leque.ts`:

```ts
/**
 * Geometria pura do Leque Magnético. Ângulos em GRAUS, com 0 = para cima e
 * crescendo no sentido anti-horário (90 = para a esquerda) — o quadrante que o
 * polegar direito alcança confortavelmente a partir do canto inferior direito.
 *
 * Sem React, sem DOM — testável em Node puro.
 */

export type PosicaoBolha = { x: number; y: number };

/** Abertura total do leque. Mais que isso invade a borda da tela. */
const ARCO_GRAUS = 90;
/** Distância mínima do centro para valer como mira (evita disparo acidental). */
const DISTANCIA_MINIMA = 42;
/** Tolerância angular além da meia-fatia, para a mira perdoar imprecisão do dedo. */
const FOLGA_GRAUS = 12;

/** Ângulo, em graus, da fatia de índice `indice` num leque de `total` bolhas. */
function anguloDaFatia(indice: number, total: number): number {
  if (total <= 1) return 0;
  return (ARCO_GRAUS / (total - 1)) * indice;
}

/** Deslocamento (x, y) da bolha em relação ao centro do botão, em pixels. */
export function posicaoNoArco(indice: number, total: number, raio: number): PosicaoBolha {
  const rad = (anguloDaFatia(indice, total) * Math.PI) / 180;
  return { x: -Math.sin(rad) * raio, y: -Math.cos(rad) * raio };
}

/** Converte o vetor dedo-menos-centro em ângulo na mesma convenção das fatias. */
export function anguloDoPonteiro(dx: number, dy: number): number {
  return (Math.atan2(-dx, -dy) * 180) / Math.PI;
}

/**
 * Qual fatia o dedo está mirando, ou `null` se nenhuma (perto demais do centro,
 * ou apontando para fora do arco — que é como o gesto se cancela).
 */
export function fatiaSelecionada(
  angulo: number,
  distancia: number,
  total: number,
): number | null {
  if (distancia < DISTANCIA_MINIMA || total <= 0) return null;
  const meiaFatia = total > 1 ? ARCO_GRAUS / (total - 1) / 2 : ARCO_GRAUS / 2;
  const tolerancia = meiaFatia + FOLGA_GRAUS;
  let melhor: number | null = null;
  let menorDesvio = Infinity;
  for (let i = 0; i < total; i += 1) {
    const desvio = Math.abs(angulo - anguloDaFatia(i, total));
    if (desvio < menorDesvio) {
      menorDesvio = desvio;
      melhor = i;
    }
  }
  return menorDesvio <= tolerancia ? melhor : null;
}
```

- [ ] **Passo 4:** `npm test -- leque` — esperado: 8 passed.
- [ ] **Passo 5:** `npm run build`.
- [ ] **Passo 6:** commit.

### Tarefa 3: Tokens de água e fonte display

**Files:** Modify `app/index.html:13`, `app/src/index.css`

- [ ] **Passo 1:** em `app/index.html`, trocar o `href` do link de fonte por (uma linha só):
      `https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Space+Grotesk:wght@500;700&display=swap`
- [ ] **Passo 2:** em `app/src/index.css`, dentro do bloco `:root`, ao final (antes do `}`):

```css
  /* FLUXO — água do Reservatório/Eclusa. No claro é TINTA: opaca o bastante
     para ler sobre o vidro branco. */
  --agua-1: rgb(109 94 252 / 0.62);
  --agua-2: rgb(16 185 129 / 0.44);
  --agua-alerta: rgb(180 83 9 / 0.42);
  --agua-excedida: rgb(190 18 60 / 0.42);
  --agua-rotulo: #ffffff;
  --agua-rotulo-sombra: 0 1px 6px rgb(23 26 45 / 0.5);
  --agua-brilho: none;
```

- [ ] **Passo 3:** no bloco `.dark`, ao final (antes do `}`):

```css
  /* FLUXO — no escuro a água vira LUZ: bem mais translúcida (senão vira um
     bloco chapado) e com brilho difuso, para parecer líquido iluminado. */
  --agua-1: rgb(167 156 255 / 0.30);
  --agua-2: rgb(52 211 153 / 0.22);
  --agua-alerta: rgb(251 191 36 / 0.30);
  --agua-excedida: rgb(251 113 133 / 0.30);
  --agua-rotulo: #f4f5fb;
  --agua-rotulo-sombra: 0 1px 8px rgb(0 0 0 / 0.75);
  --agua-brilho: drop-shadow(0 0 14px rgb(167 156 255 / 0.35));
```

- [ ] **Passo 4:** no bloco `@theme`, junto de `--font-sans`, acrescentar:

```css
  /* Face display: só para NÚMEROS (valores monetários). Dá personalidade sem
     custo de leitura — o corpo do app continua em Inter. */
  --font-display: 'Space Grotesk', 'Inter', ui-sans-serif, system-ui, sans-serif;
```

- [ ] **Passo 5:** `npm run build` e `npm test` (31 testes continuam verdes).
- [ ] **Passo 6:** verificação manual: `npm run dev`, abrir o app, confirmar que nada mudou
      visualmente ainda (tokens novos não são usados por ninguém) e que a fonte carrega sem erro
      no console.
- [ ] **Passo 7:** commit.

### Tarefa 4: `OndasAgua` e `Reservatorio`

**Files:** Create `app/src/components/fluxo/OndasAgua.tsx`,
`app/src/components/fluxo/useRespiro.ts`, `app/src/components/fluxo/Reservatorio.tsx`,
`app/src/components/fluxo/index.ts`

**Interfaces consumidas:** `NivelAgua`, `EstadoAgua` de `lib/fluxo.ts` (Tarefa 1).

**Interfaces produzidas:**
- `OndasAgua({ nivel }: { nivel: NivelAgua })`
- `useRespiro(): { progresso: number }` — 0 no topo, 1 totalmente compacto.
- `Reservatorio(props: ReservatorioProps)` com
  `ReservatorioProps = { titulo: string; periodo?: ReactNode; valor: string; delta?: ReactNode; nivel: NivelAgua; rotuloBotao: string; onAdicionar: () => void; children?: ReactNode }`

- [ ] **Passo 1:** criar `app/src/components/fluxo/OndasAgua.tsx`:

```tsx
import type { EstadoAgua, NivelAgua } from '../../lib/fluxo';

/** Cor da onda de cima por estado — a de baixo é sempre a positiva esmaecida. */
const COR_POR_ESTADO: Record<EstadoAgua, string> = {
  neutro: 'var(--agua-2)',
  normal: 'var(--agua-1)',
  alerta: 'var(--agua-alerta)',
  excedido: 'var(--agua-excedida)',
};

const CAMINHO_A =
  'M0,16 C40,8 80,24 140,16 C200,8 240,24 280,16 C320,8 360,24 420,16 C480,8 520,24 560,16 L560,120 L0,120 Z';
const CAMINHO_B =
  'M0,20 C50,12 90,28 150,20 C210,12 250,28 290,20 C330,12 370,28 430,20 C490,12 530,28 560,20 L560,120 L0,120 Z';

/**
 * As duas ondas do Reservatório. A altura do bloco é o nível; as ondas deslizam
 * em velocidades diferentes para dar sensação de líquido.
 *
 * `motion-reduce:animate-none` respeita quem pediu menos movimento — a água
 * continua no nível certo, só para de ondular.
 */
export function OndasAgua({ nivel }: { nivel: NivelAgua }) {
  return (
    <div
      aria-hidden
      className="absolute inset-x-0 bottom-0 transition-[height] duration-[900ms] ease-glass"
      style={{ height: `${nivel.fracao * 100}%`, filter: 'var(--agua-brilho)' }}
    >
      <div className="absolute left-0 h-full w-[200%] animate-[ondular_7s_linear_infinite] motion-reduce:animate-none">
        <svg viewBox="0 0 560 120" preserveAspectRatio="none" className="h-full w-full">
          <path d={CAMINHO_A} fill={COR_POR_ESTADO[nivel.estado]} />
        </svg>
      </div>
      <div className="absolute left-0 top-[5px] h-full w-[200%] opacity-60 animate-[ondular_11s_linear_infinite_reverse] motion-reduce:animate-none">
        <svg viewBox="0 0 560 120" preserveAspectRatio="none" className="h-full w-full">
          <path d={CAMINHO_B} fill="var(--agua-2)" />
        </svg>
      </div>
    </div>
  );
}
```

- [ ] **Passo 2:** em `app/src/index.css`, no final do arquivo, declarar a animação usada acima:

```css
/* FLUXO — deslocamento horizontal contínuo das ondas (só transform: composto
   pela GPU, sem repintura de layout). */
@keyframes ondular {
  from { transform: translateX(0); }
  to { transform: translateX(-50%); }
}
```

- [ ] **Passo 3:** criar `app/src/components/fluxo/useRespiro.ts`:

```ts
import { useEffect, useState } from 'react';

/** Rolagem (px) em que o Reservatório termina de virar barra compacta. */
const CURSO = 110;

/**
 * Progresso do "Respiro": 0 no topo da página, 1 com o Reservatório totalmente
 * compacto. Quem rola no app é a JANELA (não há container com overflow próprio
 * — ver AppShell), por isso ouvimos `window`.
 */
export function useRespiro(): { progresso: number } {
  const [progresso, definirProgresso] = useState(0);

  useEffect(() => {
    const aoRolar = () => definirProgresso(Math.min(1, window.scrollY / CURSO));
    aoRolar();
    window.addEventListener('scroll', aoRolar, { passive: true });
    return () => window.removeEventListener('scroll', aoRolar);
  }, []);

  return { progresso };
}
```

- [ ] **Passo 4:** criar `app/src/components/fluxo/Reservatorio.tsx`:

```tsx
import type { ReactNode } from 'react';
import { Plus } from 'lucide-react';
import type { NivelAgua } from '../../lib/fluxo';
import { cn } from '../ui/utils';
import { OndasAgua } from './OndasAgua';
import { useRespiro } from './useRespiro';

export type ReservatorioProps = {
  /** Nome da aba, em caixa alta no overline (ex.: "GASTOS"). */
  titulo: string;
  /** Navegação de período (setas + rótulo do mês), à direita do overline. */
  periodo?: ReactNode;
  /** Número principal já formatado (ex.: "R$ 3.221,94"). */
  valor: string;
  /** Linha de variação abaixo do número (ex.: "▲ +19,2% vs junho"). */
  delta?: ReactNode;
  nivel: NivelAgua;
  /** Rótulo escrito do botão. Genérico ("Adicionar"), nunca o nome da entidade. */
  rotuloBotao: string;
  onAdicionar: () => void;
  /** Conteúdo que se recolhe junto no Respiro (chips de período, filtros). */
  children?: ReactNode;
};

/**
 * O Reservatório: cabeçalho-cartão contendo água cujo NÍVEL é dado real.
 *
 * Ao rolar, ele não some — se transforma: o próprio cartão se estica até as
 * bordas da tela e vira a barra do topo (sem nenhuma camada de vidro fosco
 * atrás; é o cartão que cobre a faixa inteira). A água continua visível na
 * barra compacta, então o nível nunca deixa de ser legível.
 */
export function Reservatorio({
  titulo,
  periodo,
  valor,
  delta,
  nivel,
  rotuloBotao,
  onAdicionar,
  children,
}: ReservatorioProps) {
  const { progresso: p } = useRespiro();

  return (
    <div
      className="sticky top-0 z-30 -mx-4 sm:-mx-6 lg:-mx-10"
      style={{ padding: `${10 - p * 10}px ${16 - p * 16}px ${6 - p * 6}px` }}
    >
      <div
        className="relative overflow-hidden border border-border-glass bg-surface-strong shadow-glass backdrop-blur-xl"
        style={{
          height: `${148 - p * 100}px`,
          borderRadius: `${20 - p * 20}px ${20 - p * 20}px ${20 - p * 2}px ${20 - p * 2}px`,
        }}
      >
        <OndasAgua nivel={nivel} />

        {/* Estado expandido */}
        <div
          className="relative z-[3] p-3.5"
          style={{ opacity: 1 - Math.min(1, p * 1.6) }}
          aria-hidden={p > 0.6}
        >
          <div className="flex items-center justify-between text-[0.6rem] font-extrabold tracking-[0.14em] text-text-muted">
            <span>{titulo}</span>
            {periodo}
          </div>
          <p className="mt-1 font-display text-[1.75rem] font-bold tabular-nums leading-none tracking-tight text-text-primary">
            {valor}
          </p>
          {delta ? <div className="mt-1 text-[0.6rem] font-extrabold">{delta}</div> : null}
        </div>

        {/* Rótulo do nível — sobre a água, sempre escrito (cor não informa sozinha) */}
        <p
          className="absolute bottom-2 left-3.5 z-[3] text-[0.625rem] font-extrabold"
          style={{
            color: 'var(--agua-rotulo)',
            textShadow: 'var(--agua-rotulo-sombra)',
            opacity: 1 - Math.min(1, p * 1.6),
          }}
        >
          {nivel.rotulo}
        </p>

        {/* Estado compacto */}
        <div
          className="absolute inset-0 z-[4] flex items-center gap-2 px-4"
          style={{
            opacity: Math.max(0, p * 1.8 - 0.8),
            color: 'var(--agua-rotulo)',
            textShadow: 'var(--agua-rotulo-sombra)',
          }}
          aria-hidden={p <= 0.6}
        >
          <span className="text-[0.625rem] font-extrabold tracking-[0.08em]">{titulo}</span>
          <span className="ml-auto mr-11 font-display text-sm font-bold tabular-nums">{valor}</span>
        </div>

        {/* Botão com RÓTULO ESCRITO — encolhe para círculo, nome acessível estável */}
        <button
          type="button"
          onClick={onAdicionar}
          aria-label={rotuloBotao}
          className={cn(
            'absolute bottom-2.5 right-2.5 z-[6] flex items-center justify-center gap-1.5 overflow-hidden',
            'whitespace-nowrap rounded-pill bg-accent-strong text-accent-contrast shadow-accent-glow',
            'transition-transform duration-[var(--duration-fast)] ease-glass active:scale-90',
            'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
          )}
          style={{ height: `${38 - p * 8}px`, width: `${108 - p * 78}px`, bottom: `${10 - p * 3}px` }}
        >
          <Plus size={16} strokeWidth={2.75} aria-hidden className="shrink-0" />
          <span
            className="text-[0.72rem] font-extrabold"
            style={{ opacity: 1 - Math.min(1, p * 2.2) }}
          >
            {rotuloBotao}
          </span>
        </button>
      </div>

      {children ? (
        <div
          className="overflow-hidden"
          style={{
            opacity: 1 - Math.min(1, p * 1.8),
            maxHeight: `${44 - p * 44}px`,
            marginTop: `${10 - p * 10}px`,
            pointerEvents: p > 0.5 ? 'none' : 'auto',
          }}
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}
```

- [ ] **Passo 5:** criar `app/src/components/fluxo/index.ts`:

```ts
export { Reservatorio } from './Reservatorio';
export type { ReservatorioProps } from './Reservatorio';
export { OndasAgua } from './OndasAgua';
export { useRespiro } from './useRespiro';
```

- [ ] **Passo 6:** `npm run build` e `npm run lint` — esperado: verde, sem avisos novos.
- [ ] **Passo 7:** commit.

### Tarefa 5: `Eclusa` (orçamento re-vestido)

**Files:** Create `app/src/components/fluxo/Eclusa.tsx`; Modify `app/src/components/fluxo/index.ts`

**Interfaces consumidas:** `classificarOrcamento` de `lib/orcamento.ts` (já existe).

**Interfaces produzidas:**
- `Eclusa({ label, gasto, limite, cor, className }: EclusaProps)` — mesma assinatura de
  `BarraProgressoOrcamento`, para troca sem fricção.

- [ ] **Passo 1:** criar `app/src/components/fluxo/Eclusa.tsx`:

```tsx
import { useEffect, useRef, useState } from 'react';
import { formatBRL } from '../../lib/format';
import { classificarOrcamento } from '../../lib/orcamento';
import { cn } from '../ui/utils';

export type EclusaProps = {
  label: string;
  gasto: number;
  limite: number;
  /** Cor da categoria (hex). Usada quando o orçamento está em curso normal. */
  cor: string;
  className?: string;
};

/**
 * A Eclusa: a barra de progresso de orçamento vestida como canaleta com água.
 *
 * Mesmos dados e mesma semântica de `BarraProgressoOrcamento` (inclusive o
 * `role="progressbar"` e o `aria-valuetext`) — só a pele muda. A água enche uma
 * vez, quando a eclusa entra na tela.
 */
export function Eclusa({ label, gasto, limite, cor, className }: EclusaProps) {
  const { temLimite, razao, excedeu, quaseNoLimite, percentualUsado, restante, excedente } =
    classificarOrcamento(gasto, limite);
  const [encheu, definirEncheu] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const alvo = raiz.current;
    if (!alvo) return;
    const observador = new IntersectionObserver(
      ([entrada]) => {
        if (entrada.isIntersecting) {
          definirEncheu(true);
          observador.disconnect();
        }
      },
      { threshold: 0.5 },
    );
    observador.observe(alvo);
    return () => observador.disconnect();
  }, []);

  const corAgua = excedeu
    ? 'var(--agua-excedida)'
    : quaseNoLimite
      ? 'var(--agua-alerta)'
      : cor;
  const valueText = temLimite
    ? `${formatBRL(gasto)} de ${formatBRL(limite)} (${percentualUsado}%${excedeu ? ', excedido' : ''})`
    : `${formatBRL(gasto)} gasto, sem limite definido`;

  return (
    <div
      ref={raiz}
      role="progressbar"
      aria-label={`Orçamento de ${label}`}
      aria-valuenow={percentualUsado}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuetext={valueText}
      className={cn(
        'relative h-14 overflow-hidden rounded-glass-sm border border-border-glass bg-surface',
        className,
      )}
    >
      <div
        aria-hidden
        className="absolute inset-y-0 left-0 transition-[width] duration-[1200ms] ease-glass motion-reduce:transition-none"
        style={{
          width: encheu ? `${Math.min(razao, 1) * 100}%` : '0%',
          background: `linear-gradient(90deg, var(--color-accent-soft), ${corAgua})`,
        }}
      />
      <div className="relative z-[2] flex h-full items-center justify-between gap-2 px-3">
        <span className="truncate text-xs font-bold text-text-primary">{label}</span>
        <span className="shrink-0 text-right">
          <span className="block font-display text-[0.8rem] font-bold tabular-nums leading-tight text-text-primary">
            {excedeu ? formatBRL(excedente) : formatBRL(restante)}
          </span>
          {/* O estado vem SEMPRE escrito — a cor da água não informa sozinha. */}
          <span
            className={cn(
              'text-[0.6rem] font-bold',
              excedeu ? 'text-negative' : quaseNoLimite ? 'text-text-primary' : 'text-text-muted',
            )}
          >
            {!temLimite
              ? 'SEM LIMITE'
              : excedeu
                ? `ESTOUROU · ${percentualUsado}%`
                : quaseNoLimite
                  ? `QUASE NO LIMITE · ${percentualUsado}%`
                  : `RESTAM · ${percentualUsado}% USADO`}
          </span>
        </span>
      </div>
    </div>
  );
}
```

- [ ] **Passo 2:** em `app/src/components/fluxo/index.ts`, acrescentar:

```ts
export { Eclusa } from './Eclusa';
export type { EclusaProps } from './Eclusa';
```

- [ ] **Passo 3:** `npm run build` e `npm run lint`.
- [ ] **Passo 4:** commit.

### Tarefa 6: `LequeMagnetico` e `GotaCriacao`

**Files:** Create `app/src/components/fluxo/LequeMagnetico.tsx`,
`app/src/components/fluxo/GotaCriacao.tsx`; Modify `app/src/components/fluxo/index.ts`

**Interfaces consumidas:** `posicaoNoArco`, `anguloDoPonteiro`, `fatiaSelecionada` de
`lib/leque.ts` (Tarefa 2).

**Interfaces produzidas:**
- `type AcaoLeque = { id: string; rotulo: string; icone: ReactNode; onExecutar: () => void }`
- `LequeMagnetico({ acoes, acoesSecundarias }: { acoes: AcaoLeque[]; acoesSecundarias?: AcaoLeque[] })`
  — a **primeira** ação de `acoes` é a padrão da aba (disparada por toque seco).
- `GotaCriacao({ ativa, aoTerminar }: { ativa: boolean; aoTerminar: () => void })`

- [ ] **Passo 1:** criar `app/src/components/fluxo/LequeMagnetico.tsx`:

```tsx
import { useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { Plus } from 'lucide-react';
import { anguloDoPonteiro, fatiaSelecionada, posicaoNoArco } from '../../lib/leque';
import { cn } from '../ui/utils';

export type AcaoLeque = {
  id: string;
  /** Texto lido e exibido. É o nome acessível do destino. */
  rotulo: string;
  icone: ReactNode;
  onExecutar: () => void;
};

/** Raio do arco em px — alcance confortável do polegar sem sair da tela. */
const RAIO = 104;
/** Deslocamento mínimo para o gesto virar "arrastar" em vez de "tocar". */
const LIMIAR_ARRASTO = 12;
/** Permanência (ms) que revela o anel secundário. Só afeta quem procura mais opções. */
const MS_ANEL_SECUNDARIO = 350;

/**
 * O Leque Magnético: um controle, três gestos, sem temporizador no caminho comum.
 *
 * - Toque seco → dispara a ação padrão (a primeira de `acoes`).
 * - Arrastar → seleciona pelo ÂNGULO (não pela distância) e dispara ao soltar;
 *   soltar fora do arco cancela.
 * - Segurar parado → revela `acoesSecundarias` num anel externo.
 *
 * Toda ação daqui também é alcançável sem gesto (pelo botão do Reservatório ou
 * pela tela de origem) — o gesto é atalho, nunca requisito.
 */
export function LequeMagnetico({
  acoes,
  acoesSecundarias = [],
}: {
  acoes: AcaoLeque[];
  acoesSecundarias?: AcaoLeque[];
}) {
  const [aberto, definirAberto] = useState(false);
  const [mostrarSecundario, definirMostrarSecundario] = useState(false);
  const [selecionada, definirSelecionada] = useState<number | null>(null);
  const arrastou = useRef(false);
  const origem = useRef({ x: 0, y: 0 });
  const centro = useRef({ x: 0, y: 0 });
  const timerSecundario = useRef<number | null>(null);
  const botao = useRef<HTMLButtonElement>(null);

  const visiveis = mostrarSecundario ? [...acoes, ...acoesSecundarias] : acoes;

  function limpar() {
    if (timerSecundario.current !== null) {
      window.clearTimeout(timerSecundario.current);
      timerSecundario.current = null;
    }
    definirAberto(false);
    definirMostrarSecundario(false);
    definirSelecionada(null);
    arrastou.current = false;
  }

  function aoPressionar(e: ReactPointerEvent<HTMLButtonElement>) {
    e.preventDefault();
    botao.current?.setPointerCapture(e.pointerId);
    const r = botao.current?.getBoundingClientRect();
    if (r) centro.current = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    origem.current = { x: e.clientX, y: e.clientY };
    arrastou.current = false;
    definirAberto(true);
    if (acoesSecundarias.length > 0) {
      timerSecundario.current = window.setTimeout(() => {
        if (!arrastou.current) definirMostrarSecundario(true);
      }, MS_ANEL_SECUNDARIO);
    }
  }

  function aoMover(e: ReactPointerEvent<HTMLButtonElement>) {
    if (!aberto) return;
    const dx = e.clientX - origem.current.x;
    const dy = e.clientY - origem.current.y;
    if (!arrastou.current && Math.hypot(dx, dy) > LIMIAR_ARRASTO) arrastou.current = true;
    if (!arrastou.current) return;
    const vx = e.clientX - centro.current.x;
    const vy = e.clientY - centro.current.y;
    definirSelecionada(
      fatiaSelecionada(anguloDoPonteiro(vx, vy), Math.hypot(vx, vy), visiveis.length),
    );
  }

  function aoSoltar() {
    if (!aberto) return;
    const alvo = arrastou.current ? selecionada : 0;
    const acao = alvo === null ? null : visiveis[alvo];
    limpar();
    acao?.onExecutar();
  }

  return (
    <>
      {aberto ? (
        <div
          aria-hidden
          className="fixed inset-0 z-40 bg-[rgb(18_16_34/0.38)] backdrop-blur-[3px] sm:hidden"
        />
      ) : null}

      {aberto
        ? visiveis.map((acao, i) => {
            const pos = posicaoNoArco(i, visiveis.length, RAIO);
            const ativa = selecionada === i;
            return (
              <div
                key={acao.id}
                aria-hidden
                className={cn(
                  'fixed z-[45] flex size-11 items-center justify-center rounded-pill border sm:hidden',
                  'transition-transform duration-[var(--duration-base)] ease-glass motion-reduce:transition-none',
                  ativa
                    ? 'border-transparent bg-accent-strong text-accent-contrast'
                    : 'border-border-glass bg-surface-strong text-text-primary',
                )}
                style={{
                  right: `calc(1rem + ${-pos.x}px + 0.25rem)`,
                  bottom: `calc(4rem + ${-pos.y}px + 0.25rem)`,
                  transform: ativa ? 'scale(1.3)' : 'scale(1)',
                  boxShadow: ativa ? 'var(--accent-glow)' : 'var(--glass-shadow-sm)',
                }}
              >
                {acao.icone}
                <span
                  className={cn(
                    'pointer-events-none absolute bottom-full mb-1.5 whitespace-nowrap rounded-pill px-2 py-1',
                    'bg-[rgb(30_28_52/0.94)] text-[0.62rem] font-bold text-white',
                  )}
                  style={{ fontSize: ativa ? '0.72rem' : '0.62rem' }}
                >
                  {acao.rotulo}
                </span>
              </div>
            );
          })
        : null}

      <button
        ref={botao}
        type="button"
        onPointerDown={aoPressionar}
        onPointerMove={aoMover}
        onPointerUp={aoSoltar}
        onPointerCancel={limpar}
        aria-label={acoes[0]?.rotulo ?? 'Adicionar'}
        className={cn(
          'fixed bottom-[calc(6rem_+_env(safe-area-inset-bottom))] right-4 z-50 flex size-14',
          'items-center justify-center rounded-pill bg-accent-strong text-accent-contrast shadow-accent-glow',
          'transition-transform duration-[var(--duration-fast)] ease-glass active:scale-95',
          'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2 sm:hidden',
        )}
      >
        <Plus size={26} strokeWidth={2.5} aria-hidden />
      </button>
    </>
  );
}
```

- [ ] **Passo 2:** criar `app/src/components/fluxo/GotaCriacao.tsx`:

```tsx
import { useEffect, useState } from 'react';

/** Duração da queda da gota, em ms. */
const MS_QUEDA = 1000;

/**
 * A gota: feedback de criação. Parte do canto do botão flutuante em direção ao
 * Reservatório e some ao "cair na água".
 *
 * Com `prefers-reduced-motion`, não anima nada — chama `aoTerminar` no próximo
 * quadro, para o nível e o número atualizarem direto.
 */
export function GotaCriacao({ ativa, aoTerminar }: { ativa: boolean; aoTerminar: () => void }) {
  const [reduzido, definirReduzido] = useState(false);

  useEffect(() => {
    definirReduzido(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }, []);

  useEffect(() => {
    if (!ativa) return;
    const ms = reduzido ? 0 : MS_QUEDA;
    const t = window.setTimeout(aoTerminar, ms);
    return () => window.clearTimeout(t);
  }, [ativa, reduzido, aoTerminar]);

  if (!ativa || reduzido) return null;

  return (
    <span
      aria-hidden
      className="pointer-events-none fixed bottom-[7rem] right-[2.2rem] z-[55] size-3.5 animate-[cair_1s_cubic-bezier(0.5,0.05,0.85,0.4)_forwards] bg-accent"
      style={{ borderRadius: '60% 60% 60% 60% / 70% 70% 50% 50%', boxShadow: '0 0 14px var(--color-accent)' }}
    />
  );
}
```

- [ ] **Passo 3:** em `app/src/index.css`, ao final, declarar a animação da gota:

```css
/* FLUXO — a gota sobe do botão flutuante até o Reservatório (canto superior). */
@keyframes cair {
  0% { opacity: 0; transform: translate(0, 0) scale(0.6); }
  12% { opacity: 1; transform: translate(0, 6px) scale(1); }
  100% { opacity: 1; transform: translate(-45vw, -60vh) scale(0.85); }
}
```

- [ ] **Passo 4:** em `app/src/components/fluxo/index.ts`, acrescentar:

```ts
export { LequeMagnetico } from './LequeMagnetico';
export type { AcaoLeque } from './LequeMagnetico';
export { GotaCriacao } from './GotaCriacao';
```

- [ ] **Passo 5:** `npm run build` e `npm run lint`.
- [ ] **Passo 6:** commit.

### Tarefa 7: Compor na aba Gastos

**Files:** Modify `app/src/features/gastos/pages/GastosPage.tsx`,
`app/src/components/charts/DonutGastosPorCategoria.tsx`

- [ ] **Passo 1:** em `GastosPage.tsx`, calcular o nível da água a partir dos orçamentos do mês.
      Logo após o `useMemo` de `orcamentosDoMes` (linha ~226), acrescentar:

```tsx
  // Nível da água do Reservatório: quanto do orçamento TOTAL do mês já foi usado.
  const nivelAgua = useMemo(() => {
    const limiteTotal = orcamentosDoMes.reduce((s, o) => s + o.limite, 0);
    return nivelDeOrcamento(totalMes, limiteTotal);
  }, [orcamentosDoMes, totalMes]);
```

      e o import: `import { nivelDeOrcamento } from '../../../lib/fluxo';`
- [ ] **Passo 2:** trocar o `<header>` inteiro (do `<header ref={sentinelaRef} ...>` até
      `</header>`) por:

```tsx
      <Reservatorio
        titulo="GASTOS"
        periodo={
          <span className="flex items-center gap-1.5">
            <BotaoMes
              direcao="anterior"
              onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}
            />
            <span className="min-w-[5.5rem] text-center" aria-live="polite">
              {rotuloMes(cursor)}
            </span>
            <BotaoMes
              direcao="proximo"
              onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}
            />
          </span>
        }
        valor={formatBRL(totalMes)}
        delta={
          delta ? (
            <span className={delta.tom === 'negative' ? 'text-negative' : 'text-positive'}>
              {delta.valor} {delta.descricao}
            </span>
          ) : null
        }
        nivel={nivelAgua}
        rotuloBotao="Adicionar"
        onAdicionar={() => setDialogAberto(true)}
      />
```

      Imports novos: `import { Reservatorio } from '../../../components/fluxo';`
- [ ] **Passo 3:** trocar o uso de `BarraProgressoOrcamento` (linha ~390) por `Eclusa`, mantendo
      as mesmas props: `<Eclusa label={...} gasto={...} limite={orc.limite} cor={...} />`.
      Import: acrescentar `Eclusa` ao import de `'../../../components/fluxo'`.
- [ ] **Passo 4:** trocar `BotaoCriarFlutuante`/`useFabAoRolar` pelo leque. Remover
      `const { sentinelaRef, visivel: fabVisivel } = useFabAoRolar<HTMLElement>();` e o
      `<BotaoCriarFlutuante ... />`, e no lugar deste último colocar:

```tsx
      <LequeMagnetico
        acoes={[
          {
            id: 'gasto',
            rotulo: 'Adicionar gasto',
            icone: <Receipt size={19} aria-hidden />,
            onExecutar: () => setDialogAberto(true),
          },
          {
            id: 'orcamento',
            rotulo: 'Definir orçamento',
            icone: <Target size={19} aria-hidden />,
            onExecutar: () => setOrcamentoDialogAberto(true),
          },
        ]}
      />
```

      `setOrcamentoDialogAberto` já existe no arquivo (declarado na linha ~139 e usado nos botões
      "Definir" da seção de Orçamentos). Imports de ícone: `Receipt`, `Target` de `lucide-react`.
- [ ] **Passo 5:** em `DonutGastosPorCategoria.tsx`, animar a entrada. Recharts já suporta:
      no `<Pie>`, acrescentar `isAnimationActive` condicionado a reduced-motion:

```tsx
              isAnimationActive={!window.matchMedia('(prefers-reduced-motion: reduce)').matches}
              animationDuration={900}
              animationBegin={120}
```

- [ ] **Passo 6:** `npm run build`, `npm run lint`, `npm test` (31 verdes).
- [ ] **Passo 7:** verificação manual: `npm run dev`, abrir `/__preview/gastos` a 390px de
      largura. Confirmar: (a) o Reservatório aparece com água; (b) rolando, ele vira barra e
      volta; (c) o botão "Adicionar" encolhe mas continua clicável; (d) as Eclusas enchem;
      (e) tocando o FAB dispara o diálogo de gasto; (f) arrastando o FAB pra esquerda e soltando
      abre o diálogo de orçamento.
- [ ] **Passo 8:** commit.

### Tarefa 8: Compor em Carteira, Metas e Ajustes

**Files:** Modify `app/src/features/carteira/pages/CarteiraPage.tsx`,
`app/src/features/metas/pages/MetasPage.tsx`, `app/src/features/ajustes/pages/AjustesPage.tsx`

- [ ] **Passo 1:** em `CarteiraPage.tsx`, calcular o nível e trocar o header:

```tsx
  // Nível: quanto das entradas do mês já foi consumido pelas saídas.
  const nivelAgua = useMemo(
    () => nivelDeProporcao(saidasMes, entradasMes, 'das entradas do mês usadas'),
    [saidasMes, entradasMes],
  );
```

      e o `<header>` vira `<Reservatorio titulo="CARTEIRA" valor={formatBRL(saldoGeral)}
      nivel={nivelAgua} rotuloBotao="Adicionar" onAdicionar={() => setDialogAberto(true)} />`
      (mantendo o `periodo` com os `BotaoMes` que já existem no arquivo, no mesmo formato da
      Tarefa 7). Imports: `nivelDeProporcao` de `'../../../lib/fluxo'`, `Reservatorio` de
      `'../../../components/fluxo'`.
- [ ] **Passo 2:** em `CarteiraPage.tsx`, trocar `BotaoCriarFlutuante` por:

```tsx
      <LequeMagnetico
        acoes={[
          {
            id: 'movimentacao',
            rotulo: 'Adicionar movimentação',
            icone: <Wallet size={19} aria-hidden />,
            onExecutar: () => setDialogAberto(true),
          },
        ]}
      />
```

- [ ] **Passo 3:** em `MetasPage.tsx`, o nível e a **ação padrão condicional** do spec (§2.3):

```tsx
  // Nível: quanto do total dos alvos já foi guardado.
  const nivelAgua = useMemo(
    () => nivelDeProporcao(resumo.guardado, resumo.alvos, 'do total das metas'),
    [resumo.guardado, resumo.alvos],
  );

  // Ação padrão da aba: com UMA única meta ativa, aportar nela direto (zero
  // escolha extra); com duas ou mais, criar meta — aportar exigiria escolher.
  const metasAtivas = useMemo(
    () => naoArquivadas.filter((m) => !concluidaPorMeta.get(m.id)),
    [naoArquivadas, concluidaPorMeta],
  );
  const metaUnica = metasAtivas.length === 1 ? metasAtivas[0] : null;
```

- [ ] **Passo 4:** em `MetasPage.tsx`, trocar o `<header>` por
      `<Reservatorio titulo="METAS" valor={formatBRL(resumo.guardado)} nivel={nivelAgua}
      rotuloBotao="Adicionar" onAdicionar={() => (metaUnica ? abrirAporte(metaUnica) : setNovaMetaAberta(true))} />`
      e o `BotaoCriarFlutuante` por:

```tsx
      <LequeMagnetico
        acoes={[
          metaUnica
            ? {
                id: 'aporte',
                rotulo: `Aportar em ${metaUnica.nome}`,
                icone: <Coins size={19} aria-hidden />,
                onExecutar: () => abrirAporte(metaUnica),
              }
            : {
                id: 'meta',
                rotulo: 'Nova meta',
                icone: <Target size={19} aria-hidden />,
                onExecutar: () => setNovaMetaAberta(true),
              },
          metaUnica
            ? {
                id: 'meta',
                rotulo: 'Nova meta',
                icone: <Target size={19} aria-hidden />,
                onExecutar: () => setNovaMetaAberta(true),
              }
            : {
                id: 'aporte',
                rotulo: 'Aportar numa meta',
                icone: <Coins size={19} aria-hidden />,
                // Sem meta única, aportar exige escolher: abre o detalhe da
                // primeira ativa, de onde o aporte é um toque.
                onExecutar: () => {
                  const alvo = metasAtivas[0];
                  if (alvo) setDetalheMeta(alvo);
                },
              },
        ]}
      />
```

      Imports de ícone: `Coins`, `Target` de `lucide-react`.
- [ ] **Passo 5:** em `AjustesPage.tsx`, **não** há reservatório (a aba não tem número-síntese —
      ver spec §1.6). Só acrescentar o leque, com as duas ações de configuração:

```tsx
      <LequeMagnetico
        acoes={[
          {
            id: 'conta',
            rotulo: 'Nova conta',
            icone: <Landmark size={19} aria-hidden />,
            onExecutar: abrirNovaConta,
          },
          {
            id: 'categoria',
            rotulo: 'Nova categoria',
            icone: <Tag size={19} aria-hidden />,
            onExecutar: () => abrirNovaCategoria('despesa'),
          },
        ]}
      />
```

      Imports: `LequeMagnetico` de `'../../../components/fluxo'`; `Landmark`, `Tag` de
      `lucide-react`.
- [ ] **Passo 6:** `npm run build`, `npm run lint`, `npm test`.
- [ ] **Passo 7:** verificação manual em `/__preview/carteira` e `/__preview/metas` a 390px:
      Reservatório com água, Respiro funcionando, leque abrindo com as ações certas.
- [ ] **Passo 8:** commit.

### Tarefa 9: Remover o FAB antigo

**Files:** Delete `app/src/components/ui/BotaoCriarFlutuante.tsx`; Modify
`app/src/components/ui/index.ts`

- [ ] **Passo 1:** confirmar que ninguém mais importa o componente antigo:
      `cd app && grep -rn "BotaoCriarFlutuante\|useFabAoRolar" src/` — esperado: só o próprio
      arquivo e o `index.ts`. Se aparecer alguma página, é porque a Tarefa 7 ou 8 ficou
      incompleta — volte e conclua antes de apagar.
- [ ] **Passo 2:** apagar `app/src/components/ui/BotaoCriarFlutuante.tsx`.
- [ ] **Passo 3:** em `app/src/components/ui/index.ts`, remover as duas linhas:
      `export { BotaoCriarFlutuante, useFabAoRolar } from './BotaoCriarFlutuante';` e
      `export type { BotaoCriarFlutuanteProps } from './BotaoCriarFlutuante';`
- [ ] **Passo 4:** `npm run build` (o `tsc` acusa qualquer import órfão), `npm run lint`,
      `npm test`.
- [ ] **Passo 5:** commit.

### Tarefa 10: Regressão visual do FLUXO

**Files:** Create `app/tests/visual/fluxo-visual.spec.ts`

**Interfaces consumidas:** `interceptarRest`, `importarMock`, `temOverflowHorizontal` de
`app/tests/visual/helpers/mock-rest.ts` (Fase 22).

- [ ] **Passo 1:** criar `app/tests/visual/fluxo-visual.spec.ts`:

```ts
import { test, expect } from 'playwright/test';
import { importarMock, interceptarRest, temOverflowHorizontal } from './helpers/mock-rest';

async function prepararGastos(page: import('playwright/test').Page, largura: number) {
  await page.goto('/__preview/gastos');
  const mock = await importarMock<{
    categoriasMock: unknown[];
    contasMock: unknown[];
    orcamentosMock: unknown[];
    transacoesMock: unknown[];
  }>(page, '/src/features/gastos/mock.ts');
  await interceptarRest(page, 'categorias', mock.categoriasMock);
  await interceptarRest(page, 'contas', mock.contasMock);
  await interceptarRest(page, 'orcamentos', mock.orcamentosMock);
  await interceptarRest(page, 'transacoes', mock.transacoesMock);
  await page.setViewportSize({ width: largura, height: 780 });
  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { name: 'Gastos' }).first()).toBeVisible();
}

test('Respiro: o reservatório encolhe ao rolar e volta ao subir', async ({ page }) => {
  await prepararGastos(page, 390);
  const cartao = page.locator('.sticky > div').first();
  const alturaTopo = (await cartao.boundingBox())?.height ?? 0;
  expect(alturaTopo).toBeGreaterThan(120);

  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(400);
  const alturaRolado = (await cartao.boundingBox())?.height ?? 0;
  expect(alturaRolado).toBeLessThan(70);

  await page.mouse.wheel(0, -400);
  await page.waitForTimeout(400);
  const alturaVolta = (await cartao.boundingBox())?.height ?? 0;
  expect(alturaVolta).toBeGreaterThan(120);
});

test('o botão do reservatório continua acessível nos dois estados', async ({ page }) => {
  await prepararGastos(page, 390);
  const botao = page.getByRole('button', { name: 'Adicionar' }).first();
  await expect(botao).toBeVisible();
  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(400);
  await expect(botao).toBeVisible();
});

test('as eclusas anunciam o orçamento por texto, não só por cor', async ({ page }) => {
  await prepararGastos(page, 390);
  const eclusa = page.getByRole('progressbar', { name: /Orçamento de/ }).first();
  await expect(eclusa).toBeVisible();
  await expect(eclusa).toHaveAttribute('aria-valuetext', /R\$/);
});

test('o leque dispara a ação padrão com um toque seco', async ({ page }) => {
  await prepararGastos(page, 390);
  const fab = page.getByRole('button', { name: 'Adicionar gasto' }).last();
  await fab.click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('sem overflow horizontal com o FLUXO ativo', async ({ page }) => {
  for (const largura of [320, 390, 1024]) {
    await prepararGastos(page, largura);
    expect(await temOverflowHorizontal(page), `largura ${largura}`).toBe(false);
  }
});
```

- [ ] **Passo 2:** `npm test -- fluxo-visual` — esperado: 5 passed. Se o seletor
      `.sticky > div` não pegar o cartão, ajuste-o para o elemento real (inspecione com
      `npm run dev`), **sem** afrouxar as asserções de altura.
- [ ] **Passo 3:** `npm test` completo — esperado: 31 antigos + os novos, todos verdes.
- [ ] **Passo 4:** commit.

### Tarefa 11: Acessibilidade, reduced-motion e fechamento

**Files:** Modify `ROADMAP.md`

- [ ] **Passo 1:** verificar `prefers-reduced-motion` de verdade: `npm run dev` e, no DevTools →
      Rendering → "Emulate CSS prefers-reduced-motion: reduce", abrir `/__preview/gastos` e
      confirmar: (a) as ondas ficam paradas mas a água continua no nível certo; (b) a eclusa
      aparece já cheia, sem transição; (c) o donut não anima; (d) o Respiro continua funcionando
      (é resposta a gesto, não animação ambiente — deve permanecer).
- [ ] **Passo 2:** rodar `npx oxlint --jsx-a11y-plugin src` — esperado: **zero avisos
      `jsx-a11y`** (a Fase 22 zerou; nenhum componente novo pode reintroduzir).
- [ ] **Passo 3:** conferir contraste do rótulo sobre a água nos dois temas: com o app aberto,
      alternar o tema pelo botão de Ajustes e confirmar que "58% do orçamento do mês" continua
      legível sobre a água em ambos.
- [ ] **Passo 4:** em `ROADMAP.md`, acrescentar na seção "Linha do tempo real" um item novo
      (número seguinte ao último), datado de 2026-07-30, descrevendo: a identidade FLUXO
      (reservatório/eclusas/fio/gota), o Respiro, o Leque Magnético substituindo o FAB da Fase 22,
      a fonte display para números, e os riscos residuais do spec (teto de 4–5 fatias, custo de
      animação contínua, descoberta do gesto, dependência de orçamento definido). Mover o
      marcador "← última entrega" para esse item.
- [ ] **Passo 5:** `npm run build` e `npm test` uma última vez.
- [ ] **Passo 6:** commit e push.

---

## Riscos residuais conhecidos

- **Densidade do leque.** Quatro a cinco fatias é o teto ergonômico; novas ações de criação devem
  ir para o anel secundário, não para o principal.
- **Animação contínua das ondas.** Usa só `transform` (composto pela GPU), mas continua rodando
  enquanto a aba está visível. Se aparecer queixa de bateria em aparelho modesto, o próximo passo
  é pausar via `IntersectionObserver` quando o Reservatório sai da tela.
- **Descoberta do gesto.** Quem nunca deslizar terá a experiência de um botão comum — aceitável
  por desenho, mas ninguém está medindo se alguém descobre.
- **`/__preview/*` continua obsoleta** para uso manual (401 + estado vazio); os testes visuais
  contornam via interceptação de rede. Não foi consertada nesta entrega.
- **Aportar pelo leque sem meta única** abre o detalhe da primeira meta ativa em vez de um
  seletor dedicado. É um passo a mais, aceito para não construir um seletor novo agora.
- **O Respiro depende de `window.scrollY`.** Se algum dia o app passar a rolar num container
  próprio, `useRespiro` precisa ser reapontado.
