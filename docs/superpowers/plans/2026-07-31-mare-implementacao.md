---
tipo: plano
fase: MARÉ
status: nao-iniciado
data: 2026-07-31
projeto: meus-gastos
tags: [meus-gastos, plano, design]
---

> Relacionado: [[2026-07-31-mare-identidade]] (o spec aprovado que originou este plano) e
> [[CONTINUAR-AQUI]] (o handoff com o estado e as invariantes).
>
> Mockup, fonte da verdade visual: `.superpowers/brainstorm/fluxo-identidade/direcao-3-mare.html`
> (git-ignored).

# MARÉ — a identidade visual do FLUXO: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development
> (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use
> checkbox (`- [ ]`) syntax for tracking.

**Goal:** Vestir o app inteiro com a MARÉ — a viewport vira o reservatório (mar de fundo com
linha d'água real, mergulho ao rolar), os cartões viram boias, a lista de lançamentos ganha o Fio
com nós, e o Leque Magnético vira o Leme (quarto-de-disco com letreiro) — sem remover nenhum
dado, rótulo ou estado, e sem reintroduzir o tremor do Reservatório nem o clique fantasma do FAB.

**Architecture:** Tudo é cliente. Uma camada de ambiente nova (`Mar` + `marContexto`) montada
**uma vez** pelo `AppShell`, alimentada por contexto com o `NivelAgua` que cada página já calcula
com `lib/fluxo.ts` — nenhuma consulta nova. A geometria do Leme sai do componente e vira função
pura em `lib/leque.ts` (testável em Node). O resto são mudanças cosméticas contidas em
`index.css`, `GlassCard`, `StatTile`, `Reservatorio`, e nas duas listas de lançamentos.

**Tech Stack:** React 19 + TypeScript **strict** (`verbatimModuleSyntax`, `noUnusedLocals`,
`noUnusedParameters`, `erasableSyntaxOnly`) + Vite + Tailwind v4 (tokens em `app/src/index.css`).
Testes: runner do `playwright`, projetos `unit` e `visual`.

---

## Global Constraints

Valem para **todas** as tarefas. Nenhuma pode ser relaxada sem consultar o dono.

### Invariantes duras (violá-las traz de volta bugs já pagos com uma sessão inteira)

- **Altura constante no fluxo.** Nenhum elemento novo pode ter altura-no-fluxo que dependa do
  progresso de scroll. O `overflow-anchor` do Chrome devolve variação de altura como variação de
  `window.scrollY`, que é a entrada do `useRespiro` → ciclo-limite (medido: `scrollY` 55↔113,
  cartão 48↔98px). O Mar é `fixed` (0px de fluxo em todos os estados); o Leme e o letreiro são
  `fixed`; o Fio e os nós são `absolute`. As únicas medidas novas no fluxo são **constantes**
  (`pl-[22px]` da seção do dia e o nó de 16px no cabeçalho).
- **Corolário:** nenhum ancestral do `<Mar>` pode receber `transform`, `filter` ou
  `will-change: transform` — o `fixed` deixaria de ser relativo à viewport e voltaria ao fluxo de
  um bloco de contenção.
- **Escudo de clique fantasma intocado.** `escudoAtivo`/`timerEscudo` no escopo do **módulo** de
  `LequeMagnetico.tsx`, `armarEscudo()` na primeira linha de `aoSoltar()`, ouvinte de `click` em
  **captura no `document`** com `once: true`, e o timeout de `MS_ESCUDO_CLIQUE = 400` como única
  limpeza. Não mover para `useRef`, não limpar no unmount, não condicionar ao gesto ter
  selecionado algo.
- **`touch-none` no FAB intocado.** Sem ele, `pointercancel` mata o arrasto em toque real.
- **Sem `setState` por quadro no `AppShell`.** O mergulho escreve `ref.current.style.opacity`
  dentro de um `requestAnimationFrame` coalescido. Nada de `setState`, nada de escrever em custom
  property do `documentElement` (invalidaria o estilo do documento inteiro).
- **Nenhuma informação existente removida.** Todo número, rótulo, badge, estado vazio, filtro,
  diálogo e gráfico de hoje continua na tela, com o mesmo texto.
- **Cor nunca é o único portador.** Estado do orçamento é escrito; estado do mês é escrito no
  rótulo do nível; a fatia mirada do Leme é nomeada pelo letreiro.
- **`prefers-reduced-motion: reduce` desliga TODA animação ambiente** — faixas do mar, bolhas,
  balanço das boias, micro-bolhas do Fio, transição do nível do mar, mola do Leme e do letreiro.
  **O listener de scroll do mergulho nem é registrado.** Continuam funcionando: Respiro, níveis
  corretos e estáticos, seleção do leque, todos os diálogos.
- **Contraste AA (≥ 4,5:1) nos dois temas**, medido em pixel real (Tarefa 13). Regra operacional:
  no tema claro, **nenhum texto em `--text-muted` fica direto sobre o canvas** — ou está sobre uma
  boia, ou sobe para `--text-secondary`.
- **Nenhum `backdrop-filter` novo no app**, e o `GlassCard` **perde** o que tinha. As únicas
  superfícies que ganham/mantêm blur nesta fase são: `Reservatorio` (20px), o **letreiro** do Leme
  (16px, existe só enquanto o leque está aberto) e as barras do `AppShell` (já existiam).
  *(As demais superfícies com `backdrop-blur` do app — `Input`, `Button` secundário, chips,
  diálogos, `ThemeToggle`, tooltips — ficam exatamente como estão; não são tocadas por esta fase.)*
- **Nenhuma animação por item de lista sem teto.** Micro-bolhas só nos **3 primeiros itens do
  primeiro grupo de dia**, passadas por prop, nunca por seletor global.

### Restrições do projeto

- Commits vão **direto no `master`**, sem branch. **Todo push publica** (auto-deploy da Vercel) —
  então só faça `push` quando a tarefa estiver verde nos três portões.
- Mensagens de commit, comentários e código em **português do Brasil**.
- `lib/` é a **única porta** para o backend. A Maré não faz nenhuma consulta nova; o `NivelAgua`
  publicado no contexto é o mesmo objeto que a página já calcula com `lib/fluxo.ts`.
- `lib/leque.ts` e `lib/fluxo.ts` continuam **puros** (sem React, sem DOM).
- O import de teste é **`from 'playwright/test'`** — **`@playwright/test` NÃO está instalado**.
- **`cn()` não usa tailwind-merge**: a classe da base do componente vence a que você passa. Nunca
  conte com uma classe de `className` para desligar uma da base.
- **Cascata de camadas (armadilha nova desta fase):** `@import "tailwindcss"` põe TODAS as
  utilitárias em `@layer utilities`. Regras CSS **sem camada** (como as `.num`, `.boia-balanco`,
  `.no-categoria`, `[data-mare-fundo]`, `[data-leme]` deste plano) **vencem qualquer utilitária
  do Tailwind**, inclusive `motion-reduce:animate-none`. Por isso o desligamento de movimento
  dessas regras é feito com `@media (prefers-reduced-motion: reduce)` dentro do próprio
  `index.css`, e não com variante Tailwind no elemento.
- Portões antes de cada commit, rodados de dentro de `app/`: `npm run lint` (zero avisos
  `jsx-a11y`), `npm run build` (`check:csp && tsc -b && vite build`), `npm test`.
- **A suíte tem 61 testes verdes hoje.** Os **únicos** com valor esperado alterado neste plano são
  **2 de `app/tests/leque.spec.ts`** (Tarefa 1). Nenhum outro teste existente pode ser editado
  para "passar"; se algum ficar vermelho, o defeito está no código novo.

### Convenções de geometria (valem para as Tarefas 1 e 6)

- Ângulos do leque em **graus, 0 = para cima, crescendo no sentido anti-horário** (90 = para a
  esquerda). Conversão para o sistema do SVG: **θ = 270 − A**.
- O centro do disco é o **centro real do FAB**: 44px da direita, `6rem + env(safe-area-inset-bottom) + 28px`
  da base. No SVG de 260×260 com `cx = cy = 216`, isso se obtém com `right: 0` e
  `bottom: calc(5rem + env(safe-area-inset-bottom))` — porque 260 − 216 = 44, e
  `5rem + 44px = 80 + 44 = 124px = 6rem + 28px`. **Se a conta da âncora divergir da conta da
  detecção, o usuário mira numa fatia e dispara outra.**

---

## Estrutura de arquivos

**Criados**

| Arquivo | Responsabilidade |
|---|---|
| `app/src/components/fluxo/marContexto.ts` | Contexto do Mar: tipo, `MarContexto`, `useMar(nivel)`, `useNivelDoMar()`. Sem JSX. |
| `app/src/components/fluxo/Mar.tsx` | `MarProvider` (estado do nível) e `Mar` (as 4 camadas fixas + mergulho por `ref`). |
| `app/tests/visual/helpers/contraste.ts` | Amostragem de pixel real (screenshot 1×1 → canvas) e razão de contraste WCAG. |
| `app/tests/visual/mare.spec.ts` | Regressão da Maré: altura, mergulho, calmaria, contraste, movimento reduzido, teto de animação. |

**Modificados**

| Arquivo | O que muda |
|---|---|
| `app/src/lib/leque.ts` | Geometria de **setores ladrilhados**; `posicaoNoArco` → `centroDaFatia`; novas `limitesDaFatia` e `caminhoDoSetor`; `DISTANCIA_MINIMA` 42 → 64. |
| `app/tests/leque.spec.ts` | 2 testes com valor esperado novo, 3 testes novos. |
| `app/src/index.css` | Tokens da Maré (claro + escuro), `--text-muted` claro, `body`, `@theme --shadow-boia`, `.num`, keyframes, regras sem camada e bloco de movimento reduzido. |
| `app/src/routes/AppShell.tsx` | `MarProvider` + `<Mar />` como primeiro filho; `<main>` ganha `relative z-10`. |
| `app/src/components/ui/GlassCard.tsx` | Perde `backdrop-blur-xl`; `shadow-glass` → `shadow-boia`. |
| `app/src/components/fluxo/Reservatorio.tsx` | `backdrop-blur-[20px]`; `.num` no valor; placa de contraste no rótulo do nível. |
| `app/src/components/charts/StatTile.tsx` | Prop `balanco`; `.num` no valor. |
| `app/src/components/charts/DonutGastosPorCategoria.tsx` | `.num` no valor central. |
| `app/src/components/fluxo/acoesCriacao.tsx` | `ICONE_DE` vira `Record<IdCriacao, LucideIcon>`; novo `DICA_DE`. |
| `app/src/components/fluxo/LequeMagnetico.tsx` | `BolhaLeque` → Leme (SVG de setores) + letreiro; `AcaoLeque` ganha `dica`/`Icone`. |
| `app/src/components/fluxo/index.ts` | Exporta `Mar`, `MarProvider`, `useMar`. |
| `app/src/features/gastos/components/ListaGastos.tsx` | Fio, nós, micro-bolhas, pílula do dia. |
| `app/src/features/carteira/components/ListaMovimentacoes.tsx` | Fio, nós, micro-bolhas. |
| `app/src/features/gastos/pages/GastosPage.tsx` | `useMar(nivelAgua)`; `balanco` nos 3 tiles. |
| `app/src/features/carteira/pages/CarteiraPage.tsx` | `useMar(nivelAgua)`; `balanco` nos 3 tiles. |
| `app/src/features/metas/pages/MetasPage.tsx` | `useMar(nivelAgua)`; `balanco` nos 3 tiles. |
| `app/src/features/ajustes/pages/AjustesPage.tsx` | `<header>` e `tablist` viram boias. |
| `app/tests/visual/helpers/gastos.ts` | 3º parâmetro opcional de tema (Tarefa 3), para todo teste visual ser determinístico em vez de seguir o tema do SO da máquina. |
| `app/tests/visual/leque-toque.spec.ts` | **Só acréscimo** de 1 teste novo (os 5 existentes ficam byte-idênticos) + correção de 2 comentários. |

**Não tocados de propósito:** `useRespiro.ts` (mexer nele é mexer no que causou o tremor),
`OndasAgua.tsx`, `Eclusa.tsx`, `GotaCriacao.tsx`, `lib/fluxo.ts`, `AnalisesPage`, `ConsultorPage`
(herdam calmaria + boia de graça), `LoginPage`, `DesafioMfa`, `CompartilharPage`.

---

## Tarefa 1: Geometria do Leme em `lib/leque.ts` (lógica pura, TDD)

**Files:**
- Modify: `app/src/lib/leque.ts`
- Test: `app/tests/leque.spec.ts`

**Interfaces:**
- Consumes: nada (primeira tarefa).
- Produces, para a Tarefa 6:
  - `type PontoNoArco = { x: number; y: number }`
  - `anguloDoPonteiro(dx: number, dy: number): number` — **inalterada**
  - `fatiaSelecionada(angulo: number, distancia: number, total: number): number | null`
  - `centroDaFatia(indice: number, total: number, raio: number): PontoNoArco`
  - `limitesDaFatia(indice: number, total: number): { inicio: number; fim: number }`
  - `caminhoDoSetor(r1: number, r2: number, a1: number, a2: number, cx: number, cy: number): string`
  - `posicaoNoArco` e `PosicaoBolha` **deixam de existir**.

**Por que a geometria pura muda.** Hoje `anguloDaFatia` distribui `N` **pontos** com os extremos
inclusos (para `N=5`: 0°, 22,5°, 45°, 67,5°, 90°). Desenhar setores centrados nesses pontos
empurraria metade da primeira e da última fatia para **fora da tela**. O Leme precisa de setores
que **ladrilhem** o arco por dentro — e, acima de tudo, **o setor desenhado tem que ser o setor
selecionado**, senão o usuário toca no que vê e dispara outra coisa.

**Detalhe que o spec erra e que este plano corrige:** o §4.4.3 diz "para `N = 5`: fatias de 17,2°
de passo e 16,4° de largura". A fórmula do próprio spec (`P = 90 / N`, fatia
`[i·P + g/2, (i+1)·P − g/2]`, `g = 0.8`) dá **passo 18° e largura 17,2°** — e é essa fórmula que
produz os centros 9°/27°/45°/63°/81° que o mesmo parágrafo cita, e a soma `90 − N·g` do critério 6.
"17,2/16,4" são os números do **mockup**, que ladrilha só 86° dos 90°. **Vale a fórmula.**

**Partição de desenho × partição de seleção.** A folga `g = 0.8°` é **visual**: se a seleção também
a descontasse, o dedo cairia numa zona morta de 0,8° entre fatias, e `fatiaSelecionada(90, 80, 4)`
(teste existente) devolveria `null`. Por isso **`fatiaSelecionada` usa a partição sem folga**
(`[i·P, (i+1)·P)`), que contém a partição desenhada. `FOLGA_GRAUS = 12` continua existindo, mas só
nas **bordas externas** do arco (abaixo de 0° e acima de 90°); fora disso o retorno é `null`, que é
como o gesto se cancela.

- [ ] **Passo 1: Reescrever os 2 testes que mudam de valor esperado e acrescentar os 3 novos**

Substitua **todo** o conteúdo de `app/tests/leque.spec.ts` por este arquivo. Os 6 testes que o
spec identifica como estáveis continuam **byte-idênticos**; mudam só os dois primeiros (que
afirmavam que a primeira bolha nascia exatamente em cima e a última exatamente à esquerda — com
ladrilhamento os centros de `N=4` são 11,25° / 33,75° / 56,25° / 78,75°).

```ts
import { test, expect } from 'playwright/test';
import {
  anguloDoPonteiro,
  caminhoDoSetor,
  centroDaFatia,
  fatiaSelecionada,
  limitesDaFatia,
} from '../src/lib/leque';

test('o centro da primeira fatia fica dentro do arco, não em cima da borda', () => {
  // Ladrilhamento: com N=4 o passo é 22,5° e os centros são 11,25 / 33,75 / 56,25 / 78,75.
  // O centro NÃO é mais 0° (senão metade da fatia sairia da tela).
  const p = centroDaFatia(0, 4, 100);
  const rad = (11.25 * Math.PI) / 180;
  expect(p.x).toBeCloseTo(-Math.sin(rad) * 100, 5);
  expect(p.y).toBeCloseTo(-Math.cos(rad) * 100, 5);
  expect(p.x).toBeLessThan(0);
  expect(p.y).toBeLessThan(-90);
});

test('o centro da última fatia fica dentro do arco, não em cima da borda', () => {
  const p = centroDaFatia(3, 4, 100);
  const rad = (78.75 * Math.PI) / 180;
  expect(p.x).toBeCloseTo(-Math.sin(rad) * 100, 5);
  expect(p.y).toBeCloseTo(-Math.cos(rad) * 100, 5);
  expect(p.x).toBeLessThan(-90);
  expect(p.y).toBeLessThan(0);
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

test('a zona morta cresceu até o raio interno do disco', () => {
  // 50px cai entre a antiga DISTANCIA_MINIMA (42) e o novo raio interno (64):
  // é o buraco que o usuário ENXERGA no meio do Leme, e ali não se seleciona nada.
  expect(fatiaSelecionada(45, 50, 5)).toBeNull();
  expect(fatiaSelecionada(45, 64, 5)).toBe(2);
});

test('as fatias ladrilham o arco sem se sobrepor', () => {
  const total = 5;
  const limites = [0, 1, 2, 3, 4].map((i) => limitesDaFatia(i, total));

  expect(limites[0].inicio).toBeCloseTo(0.4, 5);
  expect(limites[0].fim).toBeCloseTo(17.6, 5);
  expect(limites[4].inicio).toBeCloseTo(72.4, 5);
  expect(limites[4].fim).toBeCloseTo(89.6, 5);

  for (let i = 0; i < total - 1; i += 1) {
    expect(limites[i].fim).toBeLessThan(limites[i + 1].inicio);
  }
  // Soma das larguras = 90 − N·g, com g = 0,8° de folga visual por fatia.
  const soma = limites.reduce((acc, l) => acc + (l.fim - l.inicio), 0);
  expect(soma).toBeCloseTo(90 - total * 0.8, 5);

  // E o centro cai exatamente no meio do setor desenhado.
  const meio = (limites[2].inicio + limites[2].fim) / 2;
  const p = centroDaFatia(2, total, 100);
  const rad = (meio * Math.PI) / 180;
  expect(p.x).toBeCloseTo(-Math.sin(rad) * 100, 5);
  expect(p.y).toBeCloseTo(-Math.cos(rad) * 100, 5);
});

test('o caminho do setor tem dois arcos, fecha, e começa no ponto certo', () => {
  const d = caminhoDoSetor(64, 170, 0, 90, 216, 216);
  expect(d.startsWith('M ')).toBe(true);
  expect(d.trim().endsWith('Z')).toBe(true);
  expect(d.match(/ A /g)?.length).toBe(2);

  // A = 0 (para cima) → θ = 270 → (cx, cy − r). O primeiro ponto é no raio EXTERNO.
  const numeros = d.match(/-?\d+(\.\d+)?/g) ?? [];
  expect(Number(numeros[0])).toBeCloseTo(216, 5);
  expect(Number(numeros[1])).toBeCloseTo(46, 5);
});
```

- [ ] **Passo 2: Rodar os testes e ver falhar**

Rode, de dentro de `app/`: `npm run test:unit -- leque.spec.ts`
Esperado: FALHA de compilação/import — `caminhoDoSetor`, `centroDaFatia` e `limitesDaFatia` não
existem em `../src/lib/leque`.

- [ ] **Passo 3: Reescrever `app/src/lib/leque.ts`**

Substitua **todo** o conteúdo do arquivo por:

```ts
/**
 * Geometria pura do Leme (o leque em quarto-de-disco). Ângulos em GRAUS, com
 * 0 = para cima e crescendo no sentido anti-horário (90 = para a esquerda) — o
 * quadrante que o polegar direito alcança a partir do canto inferior direito.
 *
 * Sem React, sem DOM — testável em Node puro.
 */

export type PontoNoArco = { x: number; y: number };

/** Abertura total do leque. Mais que isso invade a borda da tela. */
const ARCO_GRAUS = 90;
/**
 * Distância mínima do centro para valer como mira. Casa com o raio INTERNO do
 * disco (64): a zona morta passa a ser exatamente o buraco que se enxerga.
 */
const DISTANCIA_MINIMA = 64;
/**
 * Tolerância angular nas BORDAS EXTERNAS do arco (abaixo de 0°, acima de 90°),
 * para o dedo não precisar acertar a borda no fio. Entre fatias não há
 * tolerância: a partição de seleção é contígua, sem zona morta.
 */
const FOLGA_GRAUS = 12;
/**
 * Folga VISUAL entre setores vizinhos, descontada só do desenho. A seleção usa
 * a partição sem folga — se descontasse aqui também, o dedo cairia num vão de
 * 0,8° e o gesto morreria em silêncio.
 */
const FOLGA_VISUAL_GRAUS = 0.8;

/** Passo angular de cada fatia num leque de `total` fatias. */
function passoDaFatia(total: number): number {
  return ARCO_GRAUS / total;
}

/**
 * Limites do setor DESENHADO da fatia `indice`, em graus, com a folga visual já
 * descontada dos dois lados.
 */
export function limitesDaFatia(indice: number, total: number): { inicio: number; fim: number } {
  const passo = passoDaFatia(total);
  return {
    inicio: indice * passo + FOLGA_VISUAL_GRAUS / 2,
    fim: (indice + 1) * passo - FOLGA_VISUAL_GRAUS / 2,
  };
}

/**
 * Deslocamento (x, y) do CENTRO da fatia em relação ao centro do disco, em
 * pixels. É onde o ícone da fatia é desenhado.
 */
export function centroDaFatia(indice: number, total: number, raio: number): PontoNoArco {
  const angulo = (indice + 0.5) * passoDaFatia(total);
  const rad = (angulo * Math.PI) / 180;
  return { x: -Math.sin(rad) * raio, y: -Math.cos(rad) * raio };
}

/** Converte o vetor dedo-menos-centro em ângulo na mesma convenção das fatias. */
export function anguloDoPonteiro(dx: number, dy: number): number {
  return (Math.atan2(-dx, -dy) * 180) / Math.PI;
}

/**
 * Qual fatia o dedo está mirando, ou `null` se nenhuma (perto demais do centro,
 * ou apontando para fora do arco — que é como o gesto se cancela).
 *
 * A partição usada aqui é CONTÍGUA (sem a folga visual): o setor desenhado está
 * inteiro dentro do setor selecionável, então o que se vê é o que se dispara.
 */
export function fatiaSelecionada(
  angulo: number,
  distancia: number,
  total: number,
): number | null {
  if (distancia < DISTANCIA_MINIMA || total <= 0) return null;
  if (angulo < -FOLGA_GRAUS || angulo > ARCO_GRAUS + FOLGA_GRAUS) return null;
  const indice = Math.floor(angulo / passoDaFatia(total));
  if (indice < 0) return 0;
  if (indice >= total) return total - 1;
  return indice;
}

/**
 * O atributo `d` do `<path>` de um setor: arco externo, segmento, arco interno
 * de volta, fecha.
 *
 * Converte a convenção do leque (A) para a do SVG (θ) internamente, com
 * `θ = 270 − A`. Como A cresce e θ decresce, o arco EXTERNO vai no sentido
 * negativo (`sweep-flag = 0`) e o de VOLTA no positivo (`sweep-flag = 1`).
 */
export function caminhoDoSetor(
  r1: number,
  r2: number,
  a1: number,
  a2: number,
  cx: number,
  cy: number,
): string {
  const ponto = (raio: number, anguloSvg: number): [number, number] => {
    const rad = (anguloSvg * Math.PI) / 180;
    return [cx + raio * Math.cos(rad), cy + raio * Math.sin(rad)];
  };
  const t1 = 270 - a1;
  const t2 = 270 - a2;
  const [x1, y1] = ponto(r2, t1);
  const [x2, y2] = ponto(r2, t2);
  const [x3, y3] = ponto(r1, t2);
  const [x4, y4] = ponto(r1, t1);
  return `M ${x1} ${y1} A ${r2} ${r2} 0 0 0 ${x2} ${y2} L ${x3} ${y3} A ${r1} ${r1} 0 0 1 ${x4} ${y4} Z`;
}
```

- [ ] **Passo 4: Rodar os testes e ver passar**

Rode: `npm run test:unit -- leque.spec.ts`
Esperado: **11 testes PASSAM** (8 do arquivo antigo, sendo 2 com valor novo, + 3 novos).

- [ ] **Passo 5: Conferir que nada mais quebrou ainda**

Rode: `npm run build`
Esperado: **FALHA** em `app/src/components/fluxo/LequeMagnetico.tsx` — `posicaoNoArco` não existe
mais. **Isso é esperado e é o único erro aceitável neste ponto.** Vá para o Passo 6.

- [ ] **Passo 6: Restaurar o build com a menor mudança possível em `LequeMagnetico.tsx`**

O componente ainda é o de bolhas (o Leme só chega na Tarefa 6), mas o repo não pode ficar sem
buildar. Troque **exatamente duas coisas**:

Bloco de import (linhas 1–11), substituído na íntegra:

```tsx
import {
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { Plus } from 'lucide-react';
import { anguloDoPonteiro, centroDaFatia, fatiaSelecionada } from '../../lib/leque';
import { cn } from '../ui/utils';
```

E as duas chamadas de `posicaoNoArco` no JSX:

```tsx
              pos={centroDaFatia(i, acoes.length, RAIO)}
```

```tsx
              pos={centroDaFatia(i, acoesSecundarias.length, RAIO_SECUNDARIO)}
```

- [ ] **Passo 7: Portões e commit**

Rode, em sequência: `npm run lint` → `npm run build` → `npm test`
Esperado: os três verdes. A suíte passa a ter **64 testes**.

```bash
git add app/src/lib/leque.ts app/tests/leque.spec.ts app/src/components/fluxo/LequeMagnetico.tsx
git commit -m "leque: setores ladrilhados na geometria pura, com zona morta no raio interno"
```

**Pronto quando:** `npm test` verde com 64 testes; `lib/leque.ts` exporta `limitesDaFatia`,
`centroDaFatia` e `caminhoDoSetor`; `posicaoNoArco` não existe mais em lugar nenhum
(`grep -rn "posicaoNoArco" app/src app/tests` devolve vazio).

---

## Tarefa 2: Tokens, keyframes e regras de apoio em `index.css`

**Files:**
- Modify: `app/src/index.css`

**Interfaces:**
- Consumes: nada.
- Produces (consumido por todas as tarefas seguintes):
  - Tokens: `--mare-ceu`, `--mare-agua`, `--mare-agua-alerta`, `--mare-agua-excedida`,
    `--mare-agua-funda`, `--mare-onda-a`, `--mare-onda-b`, `--mare-bolha`, `--boia-reflexo`,
    `--num-brilho`, `--mare-faixa-topo`, `--mare-faixa-base`, `--mare-faixa-lateral`.
  - Utilitária Tailwind nova: **`shadow-boia`**.
  - Classes sem camada: `.num`, `.boia-balanco`, `.boia-balanco-2`, `.boia-balanco-3`,
    `.no-categoria`.
  - Seletores de atributo: `[data-mare-fundo]`, `[data-leme]`, `[data-leme-letreiro]`.
  - Keyframes: `subir-bolha`, `flutuar`, `micro-bolha`, `leme-entrar`, `letreiro-entrar`.

- [ ] **Passo 1: Tokens claros**

Em `:root`, **logo abaixo** da linha `--agua-brilho: none;` e **antes** do `}` que fecha o
`:root` (hoje, linha 72–73), insira:

```css

  /* MARÉ — a água ambiente é TINTA BEM DILUÍDA no claro: a leitura vem primeiro */
  --mare-ceu: linear-gradient(180deg, #f2f4fa 0%, #edf0f8 100%);
  --mare-agua: linear-gradient(180deg,
    rgb(109 94 252 / 0.07) 0%, rgb(16 185 129 / 0.06) 34%, rgb(109 94 252 / 0.10) 100%);
  --mare-agua-alerta: linear-gradient(180deg,
    rgb(180 83 9 / 0.06) 0%, rgb(180 83 9 / 0.09) 100%);
  --mare-agua-excedida: linear-gradient(180deg,
    rgb(190 18 60 / 0.06) 0%, rgb(190 18 60 / 0.09) 100%);
  /* ALTERADO frente ao mockup (que usa 0.14/0.16): no claro o mergulho escurece
     um fundo CLARO, ou seja, empurra o contraste na direção errada. 0.07/0.08 é
     o teto que mantém --text-secondary sobre o canvas acima de 4,5:1. */
  --mare-agua-funda: linear-gradient(180deg,
    rgb(87 74 214 / 0.07) 0%, rgb(23 26 45 / 0.08) 100%);
  --mare-onda-a: rgb(109 94 252 / 0.12);
  --mare-onda-b: rgb(16 185 129 / 0.09);
  --mare-bolha: rgb(109 94 252 / 0.20);
  --boia-reflexo: 0 18px 26px -18px rgb(109 94 252 / 0.38);
  --num-brilho: none;

  /* Corredores proibidos das bolhas: elas não podem cruzar por baixo de uma
     superfície com backdrop-filter (o compositor refiltraria a cada quadro).
     Sem variante escura — é geometria, não cor. */
  --mare-faixa-topo: 210px; /* top bar 57px + Reservatório expandido 148px */
  --mare-faixa-base: 76px; /* bottom nav */
  --mare-faixa-lateral: 0px; /* vira 256px a partir de 1024px (a sidebar) */
```

- [ ] **Passo 2: Escurecer `--text-muted` no claro**

Substitua, dentro de `:root`, o comentário + a linha do `--text-muted` (hoje linhas 46–49):

```css
  /* Escurecido de #7d8098 para passar WCAG AA (~3.7:1 → ~5:1) em textos
     pequenos (legendas, ticks de gráfico, hints) sobre o vidro claro, sem
     perder a hierarquia: continua nitidamente mais claro que --text-secondary. */
  --text-muted: #666a82;
```

por:

```css
  /* Escurecido duas vezes: de #7d8098 para #666a82 (Fase FLUXO) e agora para
     #5f637b. Sobre o canvas, #666a82 dava 4,70:1 — margem zero, e o véu do
     mergulho da Maré quebraria o AA. Continua nitidamente mais claro que
     --text-secondary, então a hierarquia não muda. */
  --text-muted: #5f637b;
```

- [ ] **Passo 3: Tokens escuros**

Em `.dark`, **logo abaixo** da linha `--agua-brilho: drop-shadow(0 0 14px rgb(167 156 255 / 0.35));`
e antes do `}` que fecha `.dark` (hoje linhas 118–119), insira:

```css

  /* MARÉ — no escuro a água ambiente vira LUZ SUBMERSA. O mergulho aqui
     ESCURECE o fundo, o que só aumenta o contraste do texto claro: por isso
     mantém o valor forte do mockup (chega a #070912 opaco no pé). */
  --mare-ceu: linear-gradient(180deg, #0d1120 0%, #0b0e17 100%);
  --mare-agua: linear-gradient(180deg,
    rgb(167 156 255 / 0.10) 0%, rgb(52 211 153 / 0.07) 34%, rgb(167 156 255 / 0.05) 100%);
  --mare-agua-alerta: linear-gradient(180deg,
    rgb(251 191 36 / 0.10) 0%, rgb(251 191 36 / 0.06) 100%);
  --mare-agua-excedida: linear-gradient(180deg,
    rgb(251 113 133 / 0.10) 0%, rgb(251 113 133 / 0.06) 100%);
  --mare-agua-funda: linear-gradient(180deg, rgb(13 16 32 / 0.4) 0%, #070912 100%);
  --mare-onda-a: rgb(167 156 255 / 0.16);
  --mare-onda-b: rgb(52 211 153 / 0.12);
  --mare-bolha: rgb(167 156 255 / 0.35);
  --boia-reflexo: 0 18px 30px -16px rgb(167 156 255 / 0.28);
  --num-brilho: 0 0 18px rgb(167 156 255 / 0.30);
```

- [ ] **Passo 4: A única entrada nova no `@theme`**

Dentro do bloco `@theme`, substitua:

```css
  --shadow-accent-glow: var(--accent-glow);
```

por:

```css
  --shadow-accent-glow: var(--accent-glow);
  /* A boia: sombra rasa + o reflexo de refração por baixo do cartão. Única
     adição ao @theme porque é a única que precisa virar utilitária reusada em
     muitos componentes (GlassCard, tiles, tablist de Ajustes). */
  --shadow-boia: var(--glass-shadow-sm), var(--boia-reflexo);
```

- [ ] **Passo 5: Fundo do `body`**

Dentro de `@layer base`, no bloco `body`, substitua:

```css
    background: var(--bg-canvas);
```

por:

```css
    /* O céu do mar (camada <Mar>, opaca, fixed inset-0) cobre a viewport inteira
       dentro do AppShell, então os blobs radiais de --bg-canvas ficariam pintados
       e invisíveis. As três telas FORA do AppShell (LoginPage, DesafioMfa,
       CompartilharPage) não perdem nada: o <main> delas já pinta `bg-canvas`
       opaco por cima do body, e os brilhos que elas mostram são divs próprias
       com `blur-[120px]`, não este gradiente. */
    background: var(--bg-base);
```

- [ ] **Passo 6: A classe `.num` e o bloco de regras da Maré**

Ao **fim** do arquivo, depois do `@keyframes gotejar`, acrescente:

```css

/* --------------------------------------------------------------------------
   5. MARÉ — regras SEM camada.
   Atenção: `@import "tailwindcss"` põe as utilitárias em `@layer utilities`, e
   CSS sem camada VENCE qualquer camada. Logo, o que estiver aqui não pode ser
   desligado por variante do Tailwind (`motion-reduce:animate-none` perderia) —
   o desligamento de movimento vive no bloco @media do fim desta seção.
   -------------------------------------------------------------------------- */

/* Números: face display + tabular + o halo submerso (none no claro). */
.num {
  font-family: var(--font-display);
  font-variant-numeric: tabular-nums;
  text-shadow: var(--num-brilho);
}

/* O véu do mergulho. A opacidade é escrita por `ref` a cada quadro de rolagem;
   por isso ela nasce AQUI e não numa prop `style` do React — se o React
   gerenciasse `opacity`, um re-render devolveria o véu a zero no meio do curso. */
[data-mare-fundo] {
  position: absolute;
  inset: 0;
  background-image: var(--mare-agua-funda);
  opacity: 0;
  will-change: opacity;
}

/* Balanço das boias — só nos StatTile, no máximo 3 por tela. */
.boia-balanco {
  animation: flutuar 6s var(--ease-glass) infinite alternate;
}
.boia-balanco-2 {
  animation-duration: 7.5s;
  animation-delay: -2s;
}
.boia-balanco-3 {
  animation-duration: 8.5s;
  animation-delay: -4s;
}

/* Nó da categoria no Fio. A micro-bolha é um ::after, então precisa de CSS —
   mas o TETO é dado por prop (`data-bolha` só existe nos 3 primeiros itens do
   primeiro grupo de dia), nunca por seletor global de lista. */
.no-categoria {
  position: absolute;
  left: -19px;
  top: 50%;
  margin-top: -5px;
  width: 10px;
  height: 10px;
  border-radius: 999px;
}
.no-categoria[data-bolha]::after {
  content: "";
  position: absolute;
  left: 3px;
  top: -2px;
  width: 4px;
  height: 4px;
  border-radius: 999px;
  border: 1px solid currentColor;
  opacity: 0;
  animation: micro-bolha 3.2s ease-in infinite;
}
.no-categoria[data-bolha="1"]::after { animation-delay: 1.1s; }
.no-categoria[data-bolha="2"]::after { animation-delay: 2.2s; }

/* Entrada do Leme e do letreiro. O `transform` fica no PRÓPRIO elemento fixo
   (nunca num ancestral do <Mar>, que perderia a viewport como referência). */
[data-leme] {
  transform-origin: calc(100% - 44px) calc(100% - 44px);
  animation: leme-entrar var(--duration-slow) var(--ease-glass) both;
}
[data-leme-letreiro] {
  animation: letreiro-entrar var(--duration-slow) var(--ease-glass) both;
}

@keyframes subir-bolha {
  0%   { transform: translateY(0);      opacity: 0; }
  8%   { opacity: 1; }
  85%  { opacity: 0.35; }
  100% { transform: translateY(-60svh); opacity: 0; }
}
@keyframes flutuar {
  from { transform: translateY(0); }
  to   { transform: translateY(-2px); }
}
@keyframes micro-bolha {
  0%   { transform: translateY(0);     opacity: 0; }
  15%  { opacity: 0.9; }
  70%  { opacity: 0.5; }
  100% { transform: translateY(-18px); opacity: 0; }
}
@keyframes leme-entrar {
  from { transform: scale(0.4); opacity: 0; }
  to   { transform: scale(1);   opacity: 1; }
}
@keyframes letreiro-entrar {
  from { transform: translateY(8px); opacity: 0; }
  to   { transform: translateY(0);   opacity: 1; }
}

/* A partir da sidebar, as bolhas também não passam por baixo dela. */
@media (min-width: 1024px) {
  :root { --mare-faixa-lateral: 256px; }
}

/* Movimento reduzido para o que está SEM camada (o resto usa `motion-reduce:`
   no próprio elemento). Nada funcional se perde: níveis continuam corretos. */
@media (prefers-reduced-motion: reduce) {
  .boia-balanco,
  .no-categoria[data-bolha]::after,
  [data-leme],
  [data-leme-letreiro] {
    animation: none;
  }
}
```

- [ ] **Passo 7: Verificar o passo de acessibilidade desta tarefa**

Rode `npm run build` e confira **por inspeção do arquivo** (não há teste automatizado de CSS):
- `--text-muted` claro é `#5f637b` (o contraste é medido de verdade na Tarefa 13);
- o bloco `@media (prefers-reduced-motion: reduce)` cita as **quatro** regras sem camada;
- nenhum token novo entrou no `@theme` além de `--shadow-boia`.

- [ ] **Passo 8: Portões e commit**

Rode: `npm run lint` → `npm run build` → `npm test`
Esperado: os três verdes, 64 testes. Visualmente o app fica quase igual (o `GlassCard` ainda usa
`shadow-glass`); a única mudança perceptível é o cinza dos textos secundários um pouco mais escuro.

```bash
git add app/src/index.css
git commit -m "mare: tokens, keyframes e a utilitaria shadow-boia no design system"
```

**Pronto quando:** build verde; `grep -n "mare-agua-funda\|shadow-boia\|\.num\b" app/src/index.css`
mostra as três definições em ambos os temas onde aplicável.

---

## Tarefa 3: O Mar — camada de ambiente montada pelo `AppShell`

**Files:**
- Create: `app/src/components/fluxo/marContexto.ts`
- Create: `app/src/components/fluxo/Mar.tsx`
- Create: `app/tests/visual/mare.spec.ts`
- Modify: `app/src/components/fluxo/index.ts`
- Modify: `app/src/routes/AppShell.tsx`
- Modify: `app/tests/visual/helpers/gastos.ts`

**Interfaces:**
- Consumes: tokens e keyframes da Tarefa 2; `NivelAgua` de `app/src/lib/fluxo.ts`
  (`{ fracao: number; estado: 'neutro'|'normal'|'alerta'|'excedido'; rotulo: string; temBase: boolean }`).
- Produces:
  - `MarProvider({ children }: { children: ReactNode }): JSX.Element`
  - `Mar(): JSX.Element` — **sem props**, lê o contexto.
  - `useMar(nivel: NivelAgua | null): void` — publica no efeito, publica `null` no cleanup.
  - `useNivelDoMar(): NivelAgua | null`
  - Marcadores no DOM: `[data-mare]`, `[data-mare-agua]`, `[data-mare-superficie]`,
    `[data-mare-bolha]`, `[data-mare-fundo]`.

**Por que no `AppShell` e não em cada página:** (1) **continuidade** — trocar de aba não remonta a
camada, não pisca, não reinicia as bolhas nem devolve o mergulho a zero; (2) **um único assinante
de scroll** por documento (quem rola é a `window`); (3) `position: fixed` **resolve a invariante de
altura de graça** — a contribuição do Mar para o fluxo é 0px em todos os estados e em todas as
rotas.

- [ ] **Passo 1: Fixar o tema nos testes visuais (determinismo)**

Hoje `prepararGastos` deixa o tema a cargo do `prefers-color-scheme` da máquina que roda a suíte.
A partir daqui há testes que dependem de qual tema está ativo, então o helper passa a escolher.
Em `app/tests/visual/helpers/gastos.ts`, substitua a assinatura e as duas primeiras linhas do
corpo:

```ts
export async function prepararGastos(page: Page, largura: number): Promise<void> {
  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  await page.goto('/__preview/gastos');
```

por:

```ts
export async function prepararGastos(
  page: Page,
  largura: number,
  tema: 'claro' | 'escuro' = 'claro',
): Promise<void> {
  // O tema é escolhido ANTES do primeiro paint: `index.html` tem um script
  // anti-flash que lê a chave "theme" do localStorage, a mesma do ThemeToggle.
  // Sem fixar aqui, o resultado dependeria do tema do SO da máquina que roda —
  // e a Tarefa 13 mede contraste nos DOIS temas.
  await page.addInitScript((valor) => {
    window.localStorage.setItem('theme', valor);
  }, tema === 'escuro' ? 'dark' : 'light');
  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  await page.goto('/__preview/gastos');
```

Rode `npm run test:visual` e confirme que os testes existentes continuam verdes (todos são
independentes de tema; a mudança só remove uma fonte de variação).

- [ ] **Passo 2: Escrever o teste de regressão que ainda falha**

Crie `app/tests/visual/mare.spec.ts` com este conteúdo (mais testes serão acrescentados neste
mesmo arquivo nas Tarefas 7, 9, 12 e 13):

```ts
import { test, expect } from 'playwright/test';
import { prepararGastos } from './helpers/gastos';

test.use({ viewport: { width: 390, height: 780 } });

test('o Mar não contribui um pixel para a altura do documento', async ({ page }) => {
  // A invariante que já custou uma sessão: se a altura do documento variar com o
  // scroll, o `overflow-anchor` do Chrome devolve a variação como variação de
  // `scrollY` — a própria entrada do `useRespiro` — e o header oscila para sempre.
  await prepararGastos(page, 390);
  await expect(page.locator('[data-mare]')).toHaveCount(1);

  const alturas: number[] = [];
  for (const y of [0, 60, 120, 400]) {
    await page.evaluate((alvo) => window.scrollTo(0, alvo), y);
    await page.waitForTimeout(350);
    alturas.push(await page.evaluate(() => document.documentElement.scrollHeight));
  }
  expect(Math.max(...alturas) - Math.min(...alturas), 'o Mar mexeu na altura do documento').toBe(0);
});

test('rolar 0→160px em passos de 8px nunca faz o scroll regredir', async ({ page }) => {
  await prepararGastos(page, 390);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);

  const posicoes = await page.evaluate(async () => {
    const lidas: number[] = [];
    for (let alvo = 0; alvo <= 160; alvo += 8) {
      window.scrollTo(0, alvo);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      lidas.push(window.scrollY);
    }
    return lidas;
  });

  for (let i = 1; i < posicoes.length; i += 1) {
    expect(posicoes[i], `regressão de scroll no passo ${i}`).toBeGreaterThanOrEqual(
      posicoes[i - 1] - 1,
    );
  }
});

test('o mergulho é opacidade escrita direto no DOM, e satura em 700px', async ({ page }) => {
  await prepararGastos(page, 390);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);
  const fundo = page.locator('[data-mare-fundo]');
  await expect(fundo).toHaveCount(1);
  expect(await fundo.evaluate((el) => getComputedStyle(el).opacity)).toBe('0');

  const rolou = await page.evaluate(async () => {
    window.scrollTo(0, document.documentElement.scrollHeight);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return window.scrollY;
  });
  // Se os mocks encolherem, o teste avisa em vez de passar sem exercitar o curso.
  expect(rolou, 'a página de mocks não tem 700px de curso — o teste perdeu o alvo').toBeGreaterThanOrEqual(700);
  await page.waitForTimeout(200);
  expect(await fundo.evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
});

test('o nível do mar é transform, nunca height', async ({ page }) => {
  await prepararGastos(page, 390);
  const agua = page.locator('[data-mare-agua]');
  await expect(agua).toHaveCount(1);
  const estilo = await agua.evaluate((el) => {
    const s = getComputedStyle(el);
    return { transform: s.transform, transicao: s.transitionProperty, altura: s.height };
  });
  expect(estilo.transform).not.toBe('none');
  expect(estilo.transicao).toContain('transform');
  expect(estilo.transicao).not.toContain('height');
  // O bloco de água tem a viewport inteira de altura e é DESLOCADO — a faixa
  // visível é o que sobra pela base, recortada pelo overflow-hidden do Mar.
  expect(Number.parseFloat(estilo.altura)).toBeGreaterThan(700);
});

test('o Mar não captura ponteiro nenhum', async ({ page }) => {
  await prepararGastos(page, 390);
  expect(
    await page.locator('[data-mare]').evaluate((el) => getComputedStyle(el).pointerEvents),
  ).toBe('none');
});
```

- [ ] **Passo 3: Rodar e ver falhar**

Rode: `npm run test:visual -- mare.spec.ts`
Esperado: falham por `[data-mare]` com contagem 0.

- [ ] **Passo 4: Criar `app/src/components/fluxo/marContexto.ts`**

```ts
import { createContext, useContext, useEffect } from 'react';
import type { NivelAgua } from '../../lib/fluxo';

export type ValorMar = {
  nivel: NivelAgua | null;
  definirNivel: (nivel: NivelAgua | null) => void;
};

/**
 * O nível do mar vem por CONTEXTO, não por prop drilling: o `<Mar>` é montado
 * uma única vez pelo `AppShell` e cada página publica (ou não) o `NivelAgua`
 * que ela já calcula com `lib/fluxo.ts`. Nenhum dado novo, nenhuma consulta
 * nova — `lib/` continua a única porta ao backend.
 */
export const MarContexto = createContext<ValorMar>({
  nivel: null,
  definirNivel: () => {},
});

/** Lido pelo `<Mar>`. `null` significa CALMARIA: mar sem linha d'água. */
export function useNivelDoMar(): NivelAgua | null {
  return useContext(MarContexto).nivel;
}

/**
 * Publica o nível desta página enquanto ela estiver montada, e devolve o mar à
 * calmaria ao sair. Páginas sem número-síntese (Ajustes, Análises, Consultor)
 * simplesmente não chamam — a ausência da linha d'água é a informação de que
 * não há medidor nesta sala.
 */
export function useMar(nivel: NivelAgua | null): void {
  const { definirNivel } = useContext(MarContexto);
  useEffect(() => {
    definirNivel(nivel);
    return () => definirNivel(null);
  }, [nivel, definirNivel]);
}
```

- [ ] **Passo 5: Criar `app/src/components/fluxo/Mar.tsx`**

```tsx
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { EstadoAgua, NivelAgua } from '../../lib/fluxo';
import { MarContexto, useNivelDoMar } from './marContexto';

/** Rolagem (px) em que o mergulho satura: daqui para baixo é fundo total. */
const CURSO_MERGULHO = 700;

/**
 * Cor do corpo d'água por estado. Cor NUNCA é o único portador: quem informa o
 * estado é o rótulo escrito do Reservatório e o próprio nível.
 *
 * Todos os tokens são gradientes, então entram em `backgroundImage` (longhand),
 * nunca no atalho `background`: o CSSOM serializa atalho-com-`var()` como
 * string vazia, e o teste da Tarefa 9 precisa LER de volta qual token foi
 * aplicado.
 */
const AGUA_POR_ESTADO: Record<EstadoAgua, string> = {
  neutro: 'var(--mare-agua)',
  normal: 'var(--mare-agua)',
  alerta: 'var(--mare-agua-alerta)',
  excedido: 'var(--mare-agua-excedida)',
};

/** Mesmos caminhos das ondas do Reservatório — a superfície é a mesma água. */
const ONDA_ALTA =
  'M0,16 C40,8 80,24 140,16 C200,8 240,24 280,16 C320,8 360,24 420,16 C480,8 520,24 560,16 L560,120 L0,120 Z';
const ONDA_BAIXA =
  'M0,20 C50,12 90,28 150,20 C210,12 250,28 290,20 C330,12 370,28 430,20 C490,12 530,28 560,20 L560,120 L0,120 Z';

/** [esquerda %, lado px, duração, atraso] — cinco, e só cinco. */
const BOLHAS: ReadonlyArray<readonly [number, number, string, string]> = [
  [8, 12, '14s', '0s'],
  [22, 6, '18s', '3s'],
  [45, 9, '16s', '7s'],
  [63, 5, '20s', '1.5s'],
  [78, 10, '15s', '9s'],
];

/**
 * Recorte das bolhas: elas são o único elemento do mar que atravessa a tela
 * verticalmente, e cruzar por baixo de uma superfície com `backdrop-filter`
 * obriga o compositor a refiltrá-la a cada quadro. São pura decoração sem papel
 * informativo, então recortá-las é grátis. A faixa da SUPERFÍCIE não é
 * recortada — ela carrega o nível.
 */
const RECORTE_BOLHAS =
  'inset(var(--mare-faixa-topo) 0 calc(var(--mare-faixa-base) + env(safe-area-inset-bottom, 0px)) var(--mare-faixa-lateral))';

function mesmoNivel(a: NivelAgua | null, b: NivelAgua | null): boolean {
  if (a === null || b === null) return a === b;
  return (
    a.fracao === b.fracao &&
    a.estado === b.estado &&
    a.temBase === b.temBase &&
    a.rotulo === b.rotulo
  );
}

/**
 * Guarda o nível publicado pela página ativa. Fica no `AppShell`, acima de
 * tudo. Como `children` é o mesmo elemento entre renders, uma troca de nível
 * re-renderiza só o `<Mar>` (React propaga contexto mesmo através de bailout);
 * a árvore da página não é tocada.
 */
export function MarProvider({ children }: { children: ReactNode }) {
  const [nivel, definirEstado] = useState<NivelAgua | null>(null);

  // Ignora publicação equivalente: sem isto, uma página que recalcula o nível a
  // cada render poderia realimentar o provider indefinidamente.
  const definirNivel = useCallback((proximo: NivelAgua | null) => {
    definirEstado((atual) => (mesmoNivel(atual, proximo) ? atual : proximo));
  }, []);

  const valor = useMemo(() => ({ nivel, definirNivel }), [nivel, definirNivel]);

  return <MarContexto.Provider value={valor}>{children}</MarContexto.Provider>;
}

/**
 * O Mar: a viewport inteira é o reservatório.
 *
 * Céu opaco, corpo d'água deslocado por `translateY` (nunca `height`),
 * superfície ondulando na fronteira, bolhas recortadas e o véu do mergulho por
 * cima de tudo. `fixed inset-0`: contribuição para o fluxo do documento = 0px,
 * em todos os estados, em todas as rotas.
 */
export function Mar() {
  const nivel = useNivelDoMar();
  const fundo = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Movimento reduzido: o listener nem é registrado, e o véu fica em 0 para
    // sempre (a opacidade inicial vem do CSS, não de prop do React).
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let aguardandoQuadro = false;
    const aoRolar = () => {
      if (aguardandoQuadro) return;
      aguardandoQuadro = true;
      window.requestAnimationFrame(() => {
        // NUNCA setState aqui: este componente vive no AppShell, e um setState
        // por quadro de rolagem re-renderizaria a árvore inteira a 60 Hz.
        const el = fundo.current;
        if (el) el.style.opacity = String(Math.min(1, window.scrollY / CURSO_MERGULHO));
        aguardandoQuadro = false;
      });
    };
    aoRolar();
    window.addEventListener('scroll', aoRolar, { passive: true });
    return () => window.removeEventListener('scroll', aoRolar);
  }, []);

  // Calmaria: sem denominador real não há linha d'água nenhuma. Não é um mar em
  // 0% — é um mar SEM linha, e essa ausência é a mensagem.
  const temAgua = nivel !== null && nivel.temBase;

  return (
    <div
      aria-hidden
      data-mare
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
    >
      <div className="absolute inset-0" style={{ backgroundImage: 'var(--mare-ceu)' }} />

      {temAgua ? (
        <div
          data-mare-agua
          className="absolute inset-0 transition-transform duration-[900ms] ease-glass motion-reduce:transition-none"
          style={{ transform: `translateY(${(1 - nivel.fracao) * 100}%)` }}
        >
          {/* Corpo primeiro, superfície depois: a faixa de ondas tem de PINTAR
              POR CIMA do corpo, senão o gradiente a cobriria pela metade. */}
          <div
            className="absolute inset-0"
            style={{ backgroundImage: AGUA_POR_ESTADO[nivel.estado] }}
          />
          <div
            data-mare-superficie
            className="absolute inset-x-0 top-[-14px] h-[30px] overflow-hidden"
          >
            <div className="absolute left-0 top-0 h-full w-[200%] animate-[ondular_16s_linear_infinite] motion-reduce:animate-none">
              <svg viewBox="0 0 560 120" preserveAspectRatio="none" className="block h-full w-full">
                <path d={ONDA_ALTA} fill="var(--mare-onda-a)" />
              </svg>
            </div>
            <div className="absolute left-0 top-[6px] h-full w-[200%] opacity-70 animate-[ondular_23s_linear_infinite_reverse] motion-reduce:animate-none">
              <svg viewBox="0 0 560 120" preserveAspectRatio="none" className="block h-full w-full">
                <path d={ONDA_BAIXA} fill="var(--mare-onda-b)" />
              </svg>
            </div>
          </div>
        </div>
      ) : null}

      {temAgua ? (
        <div className="absolute inset-0 overflow-hidden" style={{ clipPath: RECORTE_BOLHAS }}>
          {BOLHAS.map(([esquerda, lado, duracao, atraso]) => (
            <span
              key={`${esquerda}-${lado}`}
              data-mare-bolha
              className="absolute bottom-[-20px] rounded-full opacity-0 animate-[subir-bolha_linear_infinite] motion-reduce:hidden"
              style={{
                left: `${esquerda}%`,
                width: `${lado}px`,
                height: `${lado}px`,
                border: '1.5px solid var(--mare-bolha)',
                animationDuration: duracao,
                animationDelay: atraso,
              }}
            />
          ))}
        </div>
      ) : null}

      <div ref={fundo} data-mare-fundo />
    </div>
  );
}
```

- [ ] **Passo 6: Exportar do barril `app/src/components/fluxo/index.ts`**

Substitua o arquivo inteiro por:

```ts
export { Reservatorio } from './Reservatorio';
export type { ReservatorioProps } from './Reservatorio';
export { Eclusa } from './Eclusa';
export type { EclusaProps } from './Eclusa';
export { OndasAgua } from './OndasAgua';
export { useRespiro } from './useRespiro';
export { LequeMagnetico } from './LequeMagnetico';
export type { AcaoLeque } from './LequeMagnetico';
export { GotaCriacao } from './GotaCriacao';
export { acaoLocal, acaoRemota, comportamentoDeScroll } from './acoesCriacao';
export type { EstadoAbertura, IdCriacao } from './acoesCriacao';
export { useAberturaPorRota } from './useAberturaPorRota';
export { Mar, MarProvider } from './Mar';
export { useMar, useNivelDoMar } from './marContexto';
export type { ValorMar } from './marContexto';
```

- [ ] **Passo 7: Montar no `AppShell`**

Em `app/src/routes/AppShell.tsx`, substitua o bloco de import (linhas 1–7) na íntegra. Repare que
o import é **direto do módulo `Mar`**, não do barril `components/fluxo`: pelo barril, o chunk do
`AppShell` arrastaria `Reservatorio`, `Eclusa`, `LequeMagnetico` e `GotaCriacao` — que são
carregados sob demanda por cada aba `lazy()`.

```tsx
import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import type { LucideIcon } from 'lucide-react';
import { Receipt, Wallet, Target, ChartLine, Sparkles, Settings, Zap } from 'lucide-react';
import { Mar, MarProvider } from '../components/fluxo/Mar';
import { ThemeToggle } from '../components/ui';
import { cn } from '../components/ui/utils';
import { paths } from './paths';
```

Substitua a abertura do componente:

```tsx
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-svh lg:flex">
      {/* Sidebar — desktop */}
```

por:

```tsx
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <MarProvider>
      <div className="min-h-svh lg:flex">
        {/*
          A camada de ambiente, montada UMA vez para o app inteiro: trocar de aba
          não a remonta. É `fixed`, logo 0px de altura no fluxo — e nenhum
          ancestral dela pode ganhar `transform`, `filter` ou
          `will-change: transform`, ou o `fixed` deixa de valer pela viewport.
        */}
        <Mar />
        {/* Sidebar — desktop */}
```

Substitua a linha do `<main>`:

```tsx
      <main className="min-w-0 flex-1 px-4 pb-[calc(7rem_+_env(safe-area-inset-bottom))] pt-5 sm:px-6 lg:px-10 lg:pb-10 lg:pt-8">
```

por:

```tsx
      <main className="relative z-10 min-w-0 flex-1 px-4 pb-[calc(7rem_+_env(safe-area-inset-bottom))] pt-5 sm:px-6 lg:px-10 lg:pb-10 lg:pt-8">
```

E substitua o fechamento do componente:

```tsx
      </nav>
    </div>
  );
}
```

por:

```tsx
        </nav>
      </div>
    </MarProvider>
  );
}
```

> ⚠️ A indentação do JSX **inteiro** dentro do `<div className="min-h-svh lg:flex">` sobe dois
> espaços por causa do `<MarProvider>`. Reindente o bloco todo; o `npm run lint` não reclama de
> indentação, mas o diff fica ilegível sem isso.

- [ ] **Passo 8: Rodar os testes novos e ver o que passa**

Rode: `npm run test:visual -- mare.spec.ts`
Neste ponto **nenhuma página publica nível ainda** (isso é a Tarefa 9), então o app inteiro está em
calmaria e:
- "o Mar não contribui um pixel…" → PASSA
- "rolar 0→160px…" → PASSA
- "o mergulho…" → PASSA (o véu independe do nível)
- "o nível do mar é transform…" → **FALHA** (`[data-mare-agua]` com contagem 0)
- "o Mar não captura ponteiro…" → PASSA

Para não deixar a suíte vermelha entre tarefas, **marque esse teste como pendente agora e
desmarque na Tarefa 9**: troque a linha

```ts
test('o nível do mar é transform, nunca height', async ({ page }) => {
```

por

```ts
// Reativado na Tarefa 9, quando a aba Gastos passa a publicar o nível.
test.fixme('o nível do mar é transform, nunca height', async ({ page }) => {
```

- [ ] **Passo 9: Confirmar que os testes existentes do FLUXO seguem verdes**

Rode: `npm run test:visual`
Esperado: **tudo verde**, em especial `fluxo-visual.spec.ts` → "Respiro: a altura do documento não
depende do progresso" e "o Reservatório compacto não engole cliques do conteúdo abaixo" (o Mar é
`pointer-events-none`, então nunca aparece no `elementFromPoint`).

- [ ] **Passo 10: Portões e commit**

Rode: `npm run lint` → `npm run build` → `npm test`
Esperado: verdes. A suíte passa a ter **69 testes** (64 + 5, sendo 1 marcado `fixme`).

```bash
git add app/src/components/fluxo/Mar.tsx app/src/components/fluxo/marContexto.ts app/src/components/fluxo/index.ts app/src/routes/AppShell.tsx app/tests/visual/mare.spec.ts app/tests/visual/helpers/gastos.ts
git commit -m "mare: camada de ambiente fixa no AppShell, com mergulho por ref e calmaria por padrao"
```

**Pronto quando:** todas as abas mostram o céu da Maré e escurecem ao rolar; nenhuma mostra linha
d'água ainda (calmaria); os 4 testes ativos de `mare.spec.ts` verdes e a suíte inteira verde.

---

## Tarefa 4: O cartão-boia (`GlassCard`) e o Reservatório

**Files:**
- Modify: `app/src/components/ui/GlassCard.tsx`
- Modify: `app/src/components/fluxo/Reservatorio.tsx`

**Interfaces:**
- Consumes: `shadow-boia` e `.num` (Tarefa 2).
- Produces: nenhuma API nova — mudanças de classe.

**Por que remover o `backdrop-blur` do `GlassCard` é a decisão mais importante desta tarefa.** Uma
tela de Gastos tem 5–8 `GlassCard`. `backdrop-filter` obriga o compositor a refiltrar a região de
cada um sempre que o *backdrop* muda — e com a Maré o backdrop passa a mudar **sempre** (superfície
ondulando, bolhas subindo, mergulho interpolando). O mockup já tinha tomado essa decisão: `.boia`
não tem `backdrop-filter` nenhum.

- [ ] **Passo 1: `GlassCard` vira boia**

Em `app/src/components/ui/GlassCard.tsx`, substitua o JSDoc + as duas primeiras linhas de classe:

```tsx
/**
 * GlassCard — a superfície de vidro fundamental do design system.
 * `backdrop-blur` + fundo translúcido + borda luminosa sutil + sombra suave.
 * Base de qualquer bloco de conteúdo no app (listas, resumos, formulários).
 */
```

por:

```tsx
/**
 * GlassCard — a BOIA: a superfície fundamental do design system, que na Maré
 * flutua sobre a água em vez de repousar num fundo neutro.
 *
 * Fundo translúcido + borda luminosa + `shadow-boia` (sombra rasa + o reflexo
 * colorido de refração por baixo). **Sem `backdrop-filter`, de propósito:** com
 * a Maré o fundo passa a mudar a cada quadro, e refiltrar 5–8 regiões por tela
 * seria um custo permanente. Visualmente não faz falta porque o mar por trás é
 * difuso e de baixíssimo contraste por construção.
 */
```

e substitua:

```tsx
          'relative rounded-glass border border-border-glass backdrop-blur-xl',
          'text-text-primary shadow-glass',
```

por:

```tsx
          'relative rounded-glass border border-border-glass',
          'text-text-primary shadow-boia',
```

- [ ] **Passo 2: Reservatório — blur do mockup, `.num` no valor e placa de contraste no rótulo**

Em `app/src/components/fluxo/Reservatorio.tsx`, substitua:

```tsx
        className="pointer-events-auto relative overflow-hidden border border-border-glass bg-surface-strong shadow-glass backdrop-blur-xl"
```

por:

```tsx
        className="pointer-events-auto relative overflow-hidden border border-border-glass bg-surface-strong shadow-glass backdrop-blur-[20px]"
```

Substitua a linha do valor principal:

```tsx
          <p className="mt-1 font-display text-[1.75rem] font-bold tabular-nums leading-none tracking-tight text-text-primary">
```

por:

```tsx
          <p className="num mt-1 text-[1.75rem] font-bold leading-none tracking-tight text-text-primary">
```

E substitua o bloco inteiro do rótulo do nível:

```tsx
        {/* Rótulo do nível — sobre a água, sempre escrito (cor não informa sozinha) */}
        <p
          className="absolute bottom-2 left-3.5 z-[3] text-[0.625rem] font-extrabold"
          style={{
            color: 'var(--agua-rotulo)',
            textShadow: 'var(--agua-rotulo-sombra)',
            opacity: 1 - Math.min(1, p * 1.6),
          }}
          aria-hidden={p > 0.6}
        >
          {nivel.rotulo}
        </p>
```

por:

```tsx
        {/*
          Rótulo do nível — sobre a água, sempre escrito (cor não informa sozinha).

          A PLACA por trás não é enfeite: medido no tema claro, branco sobre a
          água do Reservatório (`--agua-1` 0.62 sobre o vidro forte sobre o céu
          da Maré) dá ≈2,4:1 e `text-shadow` não conserta — reprova AA por larga
          margem. Com esta placa de `rgb(23 26 45 / 0.55)` o par vai a ≈6,8:1,
          preservando o branco sobre água que o mockup mostra. É o mesmo remédio
          que o spec §4.3 já escolheu para a pílula do total do dia.
        */}
        <p
          data-rotulo-nivel
          className="absolute bottom-2 left-3.5 z-[3] rounded-pill px-2 py-0.5 text-[0.625rem] font-extrabold"
          style={{
            color: 'var(--agua-rotulo)',
            textShadow: 'var(--agua-rotulo-sombra)',
            backgroundColor: 'rgb(23 26 45 / 0.55)',
            opacity: 1 - Math.min(1, p * 1.6),
          }}
          aria-hidden={p > 0.6}
        >
          {nivel.rotulo}
        </p>
```

- [ ] **Passo 3: Verificar o passo de acessibilidade**

Rode `npm run test:visual -- fluxo-visual.spec.ts` e confira que continuam verdes:
- "Respiro: o reservatório encolhe ao rolar e volta ao subir" (a altura do cartão não mudou:
  `ALTURA_RESERVADA`, `ALTURA_CHILDREN` e `MARGEM_CHILDREN` continuam literais intocados);
- "o botão do reservatório continua acessível nos dois estados";
- "a navegação de mês continua clicável com a página no topo".

Confira também **por inspeção** que nenhum valor da Maré entrou nas contas de altura do
`Reservatorio.tsx` (`grep -n "ALTURA_RESERVADA\|ALTURA_CHILDREN\|MARGEM_CHILDREN" app/src/components/fluxo/Reservatorio.tsx`
→ os mesmos 5 usos de hoje, com os mesmos números).

- [ ] **Passo 4: Portões e commit**

Rode: `npm run lint` → `npm run build` → `npm test`

```bash
git add app/src/components/ui/GlassCard.tsx app/src/components/fluxo/Reservatorio.tsx
git commit -m "mare: cartao vira boia (sem blur, com reflexo) e Reservatorio ganha o brilho do numero"
```

**Pronto quando:** todos os cards do app perderam o vidro fosco e ganharam o reflexo colorido por
baixo; o rótulo do nível tem uma placa escura sob o texto branco; suíte verde.

---

## Tarefa 5: `StatTile` com balanço e `.num`, e o centro do donut

**Files:**
- Modify: `app/src/components/charts/StatTile.tsx`
- Modify: `app/src/components/charts/DonutGastosPorCategoria.tsx`

**Interfaces:**
- Consumes: `.num`, `.boia-balanco*` (Tarefa 2); `GlassCard` boia (Tarefa 4).
- Produces, para as Tarefas 9–11: `StatTileProps` ganha
  `balanco?: 0 | 1 | 2` — **opcional**; quando ausente, o tile não balança.

**Teto de movimento:** o balanço existe **só nos `StatTile`**, no máximo 3 por tela. Com 8 cartões
oscilando a tela vira gelatina e a leitura sofre. `AnalisesPage` tem 4 tiles e **não** recebe
`balanco` — fica estática de propósito.

- [ ] **Passo 1: `StatTile`**

Em `app/src/components/charts/StatTile.tsx`, substitua o bloco final do type + os mapas:

```tsx
  /** Série para a mini tendência no rodapé do card. */
  sparkline?: number[];
  className?: string;
};

const setaPorDirecao: Record<NonNullable<StatDelta['direcao']>, string> = {
  subiu: '▲',
  desceu: '▼',
  estavel: '—',
};
```

por:

```tsx
  /** Série para a mini tendência no rodapé do card. */
  sparkline?: number[];
  /**
   * Índice do balanço da boia (0, 1 ou 2). Cada índice tem duração e atraso
   * diferentes, para os tiles não pulsarem em uníssono. Omitir = tile parado —
   * é o padrão, e o teto é de 3 tiles balançando por tela.
   */
  balanco?: 0 | 1 | 2;
  className?: string;
};

const setaPorDirecao: Record<NonNullable<StatDelta['direcao']>, string> = {
  subiu: '▲',
  desceu: '▼',
  estavel: '—',
};

const classeDoBalanco: Record<0 | 1 | 2, string> = {
  0: 'boia-balanco',
  1: 'boia-balanco boia-balanco-2',
  2: 'boia-balanco boia-balanco-3',
};
```

Substitua a assinatura e a raiz do componente:

```tsx
export function StatTile({
  label,
  valor,
  delta,
  icone,
  cor = 'var(--color-accent)',
  sparkline,
  className,
}: StatTileProps) {
  return (
    <GlassCard padding="none" className={cn('flex flex-col gap-3 p-5', className)}>
```

por:

```tsx
export function StatTile({
  label,
  valor,
  delta,
  icone,
  cor = 'var(--color-accent)',
  sparkline,
  balanco,
  className,
}: StatTileProps) {
  return (
    <GlassCard
      padding="none"
      className={cn(
        'flex flex-col gap-3 p-5',
        balanco === undefined ? undefined : classeDoBalanco[balanco],
        className,
      )}
    >
```

E substitua a linha do valor:

```tsx
      <p className="text-2xl font-bold tabular-nums leading-tight text-text-primary">{valor}</p>
```

por:

```tsx
      <p className="num text-2xl font-bold leading-tight text-text-primary">{valor}</p>
```

- [ ] **Passo 2: Centro do donut**

Em `app/src/components/charts/DonutGastosPorCategoria.tsx`, substitua:

```tsx
          <span className="text-lg font-bold tabular-nums text-text-primary sm:text-xl">
            {formatBRL(totalExibido)}
          </span>
```

por:

```tsx
          <span className="num text-lg font-bold text-text-primary sm:text-xl">
            {formatBRL(totalExibido)}
          </span>
```

- [ ] **Passo 3: Verificar o passo de movimento reduzido**

Rode `npm run build` e depois, com o dev server em pé (`npm run dev`), abra
`http://localhost:5173/__preview/gastos` com **"Emular prefers-reduced-motion: reduce"** ligado no
DevTools (Rendering) e confirme por inspeção: nenhum tile se move. A regra que desliga está em
`@media (prefers-reduced-motion: reduce)` no `index.css` — **não** em variante Tailwind, porque
`.boia-balanco` é regra sem camada e venceria `motion-reduce:animate-none`.

- [ ] **Passo 4: Portões e commit**

Rode: `npm run lint` → `npm run build` → `npm test`

```bash
git add app/src/components/charts/StatTile.tsx app/src/components/charts/DonutGastosPorCategoria.tsx
git commit -m "mare: StatTile ganha balanco opcional e os numeros ganham a face submersa"
```

**Pronto quando:** `tsc -b` verde (a prop nova é opcional, então nenhuma página quebra); nenhum
tile balança ainda (ninguém passa `balanco` até a Tarefa 9).

---

## Tarefa 6: O Leme — o redesenho do Leque Magnético

**Files:**
- Modify: `app/src/components/fluxo/acoesCriacao.tsx`
- Modify: `app/src/components/fluxo/LequeMagnetico.tsx`
- Modify: `app/tests/visual/leque-toque.spec.ts` (**só acréscimo** + 2 comentários)

**Interfaces:**
- Consumes: `limitesDaFatia`, `centroDaFatia`, `caminhoDoSetor`, `fatiaSelecionada`,
  `anguloDoPonteiro` (Tarefa 1); `[data-leme]`, `[data-leme-letreiro]` (Tarefa 2).
- Produces:
  - `AcaoLeque = { id: string; rotulo: string; dica: string; Icone: LucideIcon; onExecutar: () => void }`
  - `acaoLocal(id, onExecutar, rotulo?)` e `acaoRemota(navegar, id)` — **assinaturas inalteradas**,
    então as 4 páginas não mudam nada nesta tarefa.

**Decisão do dono, já tomada — não re-discutir:** **as fatias NÃO são clicáveis.** O contêiner e
todas as fatias ficam com `pointer-events: none`, exatamente como as bolhas de hoje. Motivos:
(1) o gesto usa `setPointerCapture` no FAB, então enquanto o dedo está apertado **todo** evento de
ponteiro vai para o botão e `pointerenter` numa fatia nunca dispararia; (2) fatias clicáveis
abririam um **segundo caminho de `click`** que o escudo (armado no `pointerup` do FAB) não cobre —
reabrindo exatamente a classe de bug recém-corrigida; (3) todo destino do Leme continua alcançável
sem gesto. O mockup diverge neste ponto e **o mockup perde**.

- [ ] **Passo 1: `acoesCriacao.tsx` — ícones como componente e o mapa de dicas**

Substitua o bloco de import (linhas 1–5) **na íntegra** — repare que `ReactNode` sai (o arquivo
deixa de ter JSX, e `noUnusedLocals` derruba o build com import órfão):

```tsx
import type { LucideIcon } from 'lucide-react';
import { Coins, Flag, Landmark, Receipt, Tag, Target, Wallet } from 'lucide-react';
import type { NavigateFunction } from 'react-router-dom';
import { paths } from '../../routes/paths';
import type { AcaoLeque } from './LequeMagnetico';
```

Substitua o bloco `ICONE_DE`:

```tsx
const ICONE_DE: Record<IdCriacao, ReactNode> = {
  gasto: <Receipt size={19} aria-hidden />,
  orcamento: <Target size={19} aria-hidden />,
  movimentacao: <Wallet size={19} aria-hidden />,
  meta: <Flag size={19} aria-hidden />,
  aporte: <Coins size={19} aria-hidden />,
  conta: <Landmark size={19} aria-hidden />,
  categoria: <Tag size={19} aria-hidden />,
};
```

por:

```tsx
/**
 * O COMPONENTE do ícone, não o elemento pronto: o Leme desenha a mesma ação em
 * 22px no anel principal e em 16px no secundário, então quem escolhe o tamanho
 * é quem renderiza.
 */
const ICONE_DE: Record<IdCriacao, LucideIcon> = {
  gasto: Receipt,
  orcamento: Target,
  movimentacao: Wallet,
  meta: Flag,
  aporte: Coins,
  conta: Landmark,
  categoria: Tag,
};

/**
 * A segunda linha do letreiro do Leme. Textos do mockup aprovado — são a única
 * informação NOVA da direção, e existem porque o Leme nomeia uma fatia por vez
 * (contra as 5 etiquetas simultâneas das bolhas antigas).
 */
const DICA_DE: Record<IdCriacao, string> = {
  gasto: 'abre o formulário de gasto',
  orcamento: 'teto por categoria no mês',
  movimentacao: 'entrada ou saída na carteira',
  meta: 'objetivo de poupança',
  aporte: 'guardar dinheiro numa meta',
  conta: 'banco ou carteira física',
  categoria: 'organize seus lançamentos',
};
```

Substitua as duas fábricas:

```tsx
/** Ação que já vive NESTA aba: executa direto, sem navegar. */
export function acaoLocal(id: IdCriacao, onExecutar: () => void, rotulo?: string): AcaoLeque {
  return { id, rotulo: rotulo ?? ROTULO_DE[id], icone: ICONE_DE[id], onExecutar };
}
```

por:

```tsx
/** Ação que já vive NESTA aba: executa direto, sem navegar. */
export function acaoLocal(id: IdCriacao, onExecutar: () => void, rotulo?: string): AcaoLeque {
  return {
    id,
    rotulo: rotulo ?? ROTULO_DE[id],
    dica: DICA_DE[id],
    Icone: ICONE_DE[id],
    onExecutar,
  };
}
```

e

```tsx
export function acaoRemota(navegar: NavigateFunction, id: IdCriacao): AcaoLeque {
  return {
    id,
    rotulo: ROTULO_DE[id],
    icone: ICONE_DE[id],
    onExecutar: () => navegar(ROTA_DE[id], { state: { abrirCriacao: id } }),
  };
}
```

por:

```tsx
export function acaoRemota(navegar: NavigateFunction, id: IdCriacao): AcaoLeque {
  return {
    id,
    rotulo: ROTULO_DE[id],
    dica: DICA_DE[id],
    Icone: ICONE_DE[id],
    onExecutar: () => navegar(ROTA_DE[id], { state: { abrirCriacao: id } }),
  };
}
```

- [ ] **Passo 2: `LequeMagnetico.tsx` — bloco de import e constantes**

Substitua as linhas 1–43 (do primeiro `import` até o `const MS_ESCUDO_CLIQUE = 400;`) por:

```tsx
import {
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { Plus } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import {
  anguloDoPonteiro,
  caminhoDoSetor,
  centroDaFatia,
  fatiaSelecionada,
  limitesDaFatia,
} from '../../lib/leque';
import { cn } from '../ui/utils';

export type AcaoLeque = {
  id: string;
  /** Texto lido e exibido. É o nome acessível do destino, e o título do letreiro. */
  rotulo: string;
  /** Segunda linha do letreiro ("abre o formulário de gasto"). */
  dica: string;
  /** Componente do ícone: o Leme o desenha em 22px (anel principal) e 16px (secundário). */
  Icone: LucideIcon;
  onExecutar: () => void;
};

/**
 * ÂNCORA DO DISCO — a conta que não pode divergir da conta da detecção.
 *
 * O SVG é 260×260 com o centro em (216, 216). Posicionado com `right: 0` e
 * `bottom: calc(5rem + env(safe-area-inset-bottom))`:
 *   centro, da direita = 260 − 216 = 44px  → e o FAB: right-4 (16) + 28 = 44px ✓
 *   centro, da base    = 5rem + safe + (260 − 216) = 80 + 44 = 124px + safe
 *                        e o FAB: 6rem + safe + 28 = 96 + 28 = 124px + safe ✓
 * Se as duas contas divergirem, o usuário mira numa fatia e dispara outra.
 */
const LADO_LEME = 260;
const CENTRO_LEME = 216;

/** Anel principal: fatias grandes, só de ícone. */
const R1_PRINCIPAL = 64;
const R2_PRINCIPAL = 170;
const R_ICONE_PRINCIPAL = 118;
const TAMANHO_ICONE_PRINCIPAL = 22;

/** Anel secundário: faixa externa fina, revelada por permanência. */
const R1_SECUNDARIO = 176;
const R2_SECUNDARIO = 204;
const R_ICONE_SECUNDARIO = 190;
const TAMANHO_ICONE_SECUNDARIO = 16;

/** Meio do vão entre os anéis (170 e 176): daqui para fora a mira é do externo. */
const LIMITE_ENTRE_ANEIS = 173;

/** Deslocamento mínimo para o gesto virar "arrastar" em vez de "tocar". */
const LIMIAR_ARRASTO = 12;
/** Permanência (ms) que revela o anel secundário. Só afeta quem procura mais opções. */
const MS_ANEL_SECUNDARIO = 350;
/**
 * Janela (ms) em que o `click` de compatibilidade do toque ainda pode chegar.
 * No Chrome do Android ele vem quase junto do `pointerup`; a folga é para o
 * caso de o navegador atrasar, e o escudo se desarma sozinho ao expirar para
 * nunca engolir um clique legítimo posterior.
 */
const MS_ESCUDO_CLIQUE = 400;
```

- [ ] **Passo 3: Trocar `BolhaLeque` pela `FatiaLeme`**

⚠️ **Não toque** no bloco entre `type Mira = …` e o fim de `armarEscudo()` (o escudo de clique
fantasma no escopo do módulo, com todo o comentário). Ele fica **byte-idêntico**.

Substitua **todo** o bloco de `/**\n * Uma bolha do leque.` até o `}` que fecha `BolhaLeque`
(hoje linhas 106–155) por:

```tsx
/**
 * Uma fatia do Leme: o setor sólido + o ícone no meio dele.
 *
 * Nada aqui é interativo (`pointer-events: none` vem do contêiner): o setor
 * DESENHADO é exatamente o setor que `fatiaSelecionada` escolhe, e a seleção é
 * só por ÂNGULO a partir do centro do FAB. Ver §4.4.2 do spec.
 */
function FatiaLeme({
  acao,
  indice,
  total,
  r1,
  r2,
  raioIcone,
  tamanhoIcone,
  ativa,
}: {
  acao: AcaoLeque;
  indice: number;
  total: number;
  r1: number;
  r2: number;
  raioIcone: number;
  tamanhoIcone: number;
  ativa: boolean;
}) {
  const { inicio, fim } = limitesDaFatia(indice, total);
  const centro = centroDaFatia(indice, total, raioIcone);
  const meio = tamanhoIcone / 2;
  return (
    <g style={{ color: ativa ? 'var(--accent-contrast)' : 'var(--text-primary)' }}>
      <path
        d={caminhoDoSetor(r1, r2, inicio, fim, CENTRO_LEME, CENTRO_LEME)}
        fill={ativa ? 'var(--accent-strong)' : 'var(--glass-bg-strong)'}
        stroke="var(--glass-border-strong)"
        strokeWidth={1}
        className="transition-[fill] duration-[var(--duration-fast)] ease-glass motion-reduce:transition-none"
      />
      <g
        transform={`translate(${CENTRO_LEME + centro.x - meio} ${CENTRO_LEME + centro.y - meio})`}
      >
        <acao.Icone size={tamanhoIcone} strokeWidth={2} aria-hidden />
      </g>
    </g>
  );
}
```

- [ ] **Passo 4: Trocar o JSX do componente**

Substitua **todo** o `return (…)` de `LequeMagnetico` (hoje linhas 278–328, do `return (` até o
`);` antes do `}` final) por:

```tsx
  // O letreiro nasce já preenchido com a ação padrão no instante em que o leque
  // abre — nunca vazio. `mira === null` é o estado "ainda não arrastou".
  const listaMirada = mira?.anel === 'secundario' ? acoesSecundarias : acoes;
  const acaoMirada = mira === null ? acoes[0] : listaMirada[mira.indice];

  return (
    <>
      {aberto ? (
        <div
          aria-hidden
          className="fixed inset-0 z-40 bg-[rgb(18_16_34/0.38)] backdrop-blur-[3px] sm:hidden"
        />
      ) : null}

      {aberto ? (
        <div
          aria-hidden
          data-leme-letreiro
          className={cn(
            'fixed right-4 z-[46] max-w-[min(320px,calc(100vw_-_32px))] sm:hidden',
            'rounded-glass-sm border border-border-glass-strong bg-surface-strong px-4 py-3',
            'text-right shadow-glass backdrop-blur-[16px]',
          )}
          style={{ bottom: 'calc(21.5rem + env(safe-area-inset-bottom))' }}
        >
          {/*
            `aria-hidden` e SEM `aria-live` (o mockup usa `aria-live="polite"`):
            o Leme inteiro é uma camada de ponteiro que leitor de tela não
            alcança, e uma região viva aqui só produziria tempestade de anúncios
            durante o arrasto. O nome de cada ação continua exposto pelo
            `aria-label` do FAB e pelas telas de origem.
          */}
          <p className="num text-xl font-bold leading-tight tracking-tight text-text-primary">
            {acaoMirada.rotulo}
          </p>
          <p className="mt-0.5 text-[0.72rem] font-semibold text-text-secondary">
            {acaoMirada.dica}
          </p>
        </div>
      ) : null}

      {aberto ? (
        <div
          aria-hidden
          data-leme
          className="pointer-events-none fixed right-0 z-[45] sm:hidden"
          style={{
            width: `${LADO_LEME}px`,
            height: `${LADO_LEME}px`,
            bottom: 'calc(5rem + env(safe-area-inset-bottom))',
          }}
        >
          <svg viewBox={`0 0 ${LADO_LEME} ${LADO_LEME}`} className="block h-full w-full">
            {acoes.map((acao, i) => (
              <FatiaLeme
                key={acao.id}
                acao={acao}
                indice={i}
                total={acoes.length}
                r1={R1_PRINCIPAL}
                r2={R2_PRINCIPAL}
                raioIcone={R_ICONE_PRINCIPAL}
                tamanhoIcone={TAMANHO_ICONE_PRINCIPAL}
                ativa={mira?.anel === 'principal' && mira.indice === i}
              />
            ))}
            {mostrarSecundario
              ? acoesSecundarias.map((acao, i) => (
                  <FatiaLeme
                    key={acao.id}
                    acao={acao}
                    indice={i}
                    total={acoesSecundarias.length}
                    r1={R1_SECUNDARIO}
                    r2={R2_SECUNDARIO}
                    raioIcone={R_ICONE_SECUNDARIO}
                    tamanhoIcone={TAMANHO_ICONE_SECUNDARIO}
                    ativa={mira?.anel === 'secundario' && mira.indice === i}
                  />
                ))
              : null}
          </svg>
        </div>
      ) : null}

      <button
        ref={botao}
        type="button"
        onPointerDown={aoPressionar}
        onPointerMove={aoMover}
        onPointerUp={aoSoltar}
        onPointerCancel={limpar}
        onClick={aoClicar}
        aria-label={acoes[0]?.rotulo ?? 'Adicionar'}
        className={cn(
          'fixed bottom-[calc(6rem_+_env(safe-area-inset-bottom))] right-4 z-50 flex size-14 touch-none',
          'items-center justify-center rounded-pill bg-accent-strong text-accent-contrast shadow-accent-glow',
          'transition-transform duration-[var(--duration-fast)] ease-glass active:scale-95',
          'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2 sm:hidden',
        )}
      >
        <Plus size={26} strokeWidth={2.5} aria-hidden />
      </button>
    </>
  );
```

- [ ] **Passo 5: Ajustar o comentário do JSDoc do componente e o `LIMITE_ENTRE_ANEIS` no `aoMover`**

Nenhuma linha de `aoPressionar`, `aoMover`, `aoSoltar`, `aoClicar` ou `limpar` muda: `aoMover` já
lê a constante `LIMITE_ENTRE_ANEIS`, que passou de 140 para 173 no Passo 2. **Confirme por
inspeção** que `aoSoltar` continua começando com `armarEscudo();` e que o FAB continua com
`touch-none`.

No JSDoc de `LequeMagnetico`, substitua a linha:

```tsx
 * - Arrastar → seleciona pelo ÂNGULO (não pela distância dentro do anel) e
```

por:

```tsx
 * - Arrastar → seleciona pelo ÂNGULO do setor sob o polegar (não pela distância
 *   dentro do anel; a distância só escolhe QUAL anel) e
```

- [ ] **Passo 6: Acrescentar o teste novo em `leque-toque.spec.ts`**

⚠️ Os 5 testes existentes ficam **byte-idênticos**. Acrescente ao **fim** do arquivo:

```ts

test('o Leme é decoração: sem alvo de ponteiro, sem foco, e o FAB mantém touch-action none', async ({
  page,
}) => {
  // Critério 7 do spec. As três asserções cobrem a decisão do dono ("as fatias
  // NÃO são clicáveis") e a invariante do gesto que já quebrou em toque real.
  await prepararGastos(page, 390);

  const fab = page.getByRole('button', { name: 'Novo gasto', exact: true });
  expect(await fab.evaluate((el) => getComputedStyle(el).touchAction)).toBe('none');

  const caixa = await fab.boundingBox();
  expect(caixa).not.toBeNull();
  const centro = { x: caixa!.x + caixa!.width / 2, y: caixa!.y + caixa!.height / 2 };

  // Abre o leque com o ponteiro apertado. Ainda sem sair do centro: o letreiro
  // tem de NASCER preenchido com a ação padrão.
  await page.mouse.move(centro.x, centro.y);
  await page.mouse.down();

  const leme = page.locator('[data-leme]');
  await expect(leme).toBeVisible();
  expect(await leme.evaluate((el) => getComputedStyle(el).pointerEvents)).toBe('none');
  expect(await page.locator('[data-leme] path[tabindex]').count()).toBe(0);
  expect(await page.locator('[data-leme] path[role]').count()).toBe(0);
  await expect(page.locator('[data-leme-letreiro]')).toContainText('Novo gasto');

  // Agora mira o CENTRO do setor 1 de 5 (27°), a 104px — dentro do anel
  // principal (64..170) e acima da zona morta. O letreiro tem de renomear.
  const rad = (27 * Math.PI) / 180;
  await page.mouse.move(centro.x - 20, centro.y - 24);
  await page.mouse.move(centro.x - Math.sin(rad) * 104, centro.y - Math.cos(rad) * 104);
  await expect(page.locator('[data-leme-letreiro]')).toContainText('Definir orçamento');
  await expect(page.locator('[data-leme-letreiro]')).toContainText('teto por categoria no mês');

  await page.mouse.up();
  await expect(page.getByRole('dialog')).toBeVisible();
});
```

- [ ] **Passo 7: Corrigir os dois comentários que a nova partição tornou falsos**

No mesmo arquivo, substitua:

```ts
  // Fatia 1 de 5 (22,5°) = "Definir orçamento", ação LOCAL: abre diálogo aqui
  // mesmo, sem navegar, que é o cenário deste teste.
```

por:

```ts
  // 22,5° cai no setor 1 de 5 (passo 18°, setor 1 = [18°, 36°)) = "Definir
  // orçamento", ação LOCAL: abre diálogo aqui mesmo, sem navegar, que é o
  // cenário deste teste. O raio 104 fica confortavelmente dentro do anel
  // principal (64..170).
```

e substitua:

```ts
  // Arrasto de toque até a fatia 2 de 5 (45°) = "Nova movimentação", REMOTA.
```

por:

```ts
  // Arrasto de toque até o setor 2 de 5 (45° cai em [36°, 54°)) = "Nova
  // movimentação", REMOTA.
```

- [ ] **Passo 8: Rodar e conferir o que não pode ter mudado**

Rode: `npm run test:visual -- leque-toque.spec.ts`
Esperado: **6 PASSAM** — os 5 antigos sem edição de asserção nenhuma, mais o novo.

Rode: `npm run test:visual -- layout-responsivo.spec.ts`
Esperado: verde (o FAB de Metas continua com o mesmo nome acessível e a mesma ação).

- [ ] **Passo 9: Verificar movimento reduzido e contraste do letreiro**

Com `npm run dev` e o DevTools em "prefers-reduced-motion: reduce", abra
`/__preview/gastos` em 390px e confirme: o disco e o letreiro **aparecem sem mola** (as regras
`[data-leme]`/`[data-leme-letreiro]` caem no `@media` do `index.css`), e o comportamento de seleção
é idêntico. Confirme também, nos dois temas, que o texto do letreiro (`--text-primary` sobre
`--glass-bg-strong`) é confortavelmente legível — a medição formal fica na Tarefa 13.

- [ ] **Passo 10: Portões e commit**

Rode: `npm run lint` → `npm run build` → `npm test`
Esperado: verdes, **70 testes**.

```bash
git add app/src/components/fluxo/acoesCriacao.tsx app/src/components/fluxo/LequeMagnetico.tsx app/tests/visual/leque-toque.spec.ts
git commit -m "leme: quarto-de-disco com fatias de icone e letreiro unico no lugar das bolhas"
```

**Pronto quando:** arrastar a partir do FAB pinta a fatia mirada e o letreiro a nomeia; nenhuma
fatia é focável ou clicável; os 5 testes antigos de toque continuam verdes.

---

## Tarefa 7: O Fio e os nós em `ListaGastos`

**Files:**
- Modify: `app/src/features/gastos/components/ListaGastos.tsx`
- Modify: `app/tests/visual/mare.spec.ts` (acréscimo)

**Interfaces:**
- Consumes: `.num`, `.no-categoria`, `micro-bolha` (Tarefa 2).
- Produces: nada externo — `ListaGastosProps` fica **idêntica**.

**Geometria (do mockup):** seção `relative pl-[22px]`; fio em `left-[7px]`, `top-[26px]`,
`bottom-[4px]`, 2px de largura, `opacity-50`; nó do dia de 16px no cabeçalho com `-ml-[22px]`; nó
da categoria de 10px em `left:-19px` do `<li>`. As três medidas se encontram no eixo x = 8px.

**Acessibilidade:** tudo `aria-hidden`. Nenhum `role`, nenhum texto e nenhuma ordem de foco novos —
a árvore de acessibilidade da lista tem de sair **idêntica** à de hoje.

- [ ] **Passo 1: Escrever os testes que ainda falham**

Acrescente ao fim de `app/tests/visual/mare.spec.ts`:

```ts

test('o Fio não muda a árvore de acessibilidade da lista', async ({ page }) => {
  await prepararGastos(page, 390);
  const secao = page.getByRole('region', { name: /^Gastos de / }).first();
  await expect(secao).toBeVisible();

  // Todo elemento do Fio é decorativo: nenhum entra na árvore, nenhum é focável.
  const decorativos = secao.locator('[aria-hidden="true"], .no-categoria');
  expect(await decorativos.count()).toBeGreaterThan(0);
  expect(
    await secao.locator('[aria-hidden="true"] :is(a, button, input, [tabindex])').count(),
    'o Fio introduziu um elemento focável dentro de um bloco aria-hidden',
  ).toBe(0);

  // O primeiro item continua sendo um botão com o mesmo nome acessível de hoje.
  await expect(
    secao.getByRole('button', { name: /^Editar gasto .+, R\$/ }).first(),
  ).toBeVisible();
});

test('o teto de micro-bolhas é 3, mesmo com a lista inteira na tela', async ({ page }) => {
  await prepararGastos(page, 390);
  const itens = await page.locator('.no-categoria').count();
  expect(itens, 'a lista de mocks encolheu — o teste perdeu o alvo').toBeGreaterThanOrEqual(10);
  expect(await page.locator('.no-categoria[data-bolha]').count()).toBeLessThanOrEqual(3);
});

test('o total do dia é uma pílula de água com texto de alto contraste', async ({ page }) => {
  await prepararGastos(page, 390);
  const pilula = page.locator('[data-pilula-dia]').first();
  await expect(pilula).toContainText('R$');

  // Desvio consciente do mockup: ele usa branco sobre a água (≈2,5:1 no claro).
  // Aqui a pílula tem de usar EXATAMENTE a mesma cor de texto do valor principal
  // do Reservatório — que é `--text-primary`. Comparar computados, e não um hex
  // literal, mantém a asserção estrita e válida nos dois temas.
  const corPilula = await pilula.evaluate((el) => getComputedStyle(el).color);
  const corPrimaria = await page
    .locator('[data-testid="reservatorio"] p.num')
    .first()
    .evaluate((el) => getComputedStyle(el).color);
  expect(corPilula).toBe(corPrimaria);

  // E a água da pílula é a versão SOFT dos tokens, nunca --agua-1/--agua-2.
  const fundo = await pilula.evaluate((el) => (el as HTMLElement).style.backgroundImage);
  expect(fundo).toContain('--accent-soft');
  expect(fundo).toContain('--positive-soft');
});
```

- [ ] **Passo 2: Rodar e ver falhar**

Rode: `npm run test:visual -- mare.spec.ts`
Esperado: os três novos falham (`.no-categoria` e `[data-pilula-dia]` com contagem 0).

- [ ] **Passo 3: `ItemGasto` ganha o nó**

Em `app/src/features/gastos/components/ListaGastos.tsx`, substitua a assinatura e o `const cor`:

```tsx
function ItemGasto({
  transacao,
  categoria,
  conta,
  onEditar,
}: {
  transacao: Transacao;
  categoria?: Categoria;
  conta?: Conta;
  onEditar?: (transacao: Transacao) => void;
}) {
  const cor = categoria?.cor ?? '#8A90A6';
```

por:

```tsx
function ItemGasto({
  transacao,
  categoria,
  conta,
  onEditar,
  microBolha,
  indiceNoGrupo,
}: {
  transacao: Transacao;
  categoria?: Categoria;
  conta?: Conta;
  onEditar?: (transacao: Transacao) => void;
  /**
   * Teto de custo: só os 3 primeiros itens do PRIMEIRO grupo de dia soltam
   * micro-bolha. Vem por prop, nunca por seletor global — uma lista de 60
   * lançamentos não pode virar 60 animações infinitas.
   */
  microBolha: boolean;
  indiceNoGrupo: number;
}) {
  const cor = categoria?.cor ?? '#8A90A6';
```

Substitua o valor do item para ganhar `.num`:

```tsx
        <span className="font-semibold tabular-nums text-negative">
          − {formatBRL(transacao.valor)}
        </span>
```

por:

```tsx
        <span className="num font-semibold text-negative">
          − {formatBRL(transacao.valor)}
        </span>
```

E substitua os dois retornos finais:

```tsx
  if (!onEditar) {
    return <li className="flex items-center gap-3 py-3">{conteudo}</li>;
  }

  return (
    <li>
      <button
```

por:

```tsx
  // O nó da categoria: a bolha que amarra o item ao Fio, na cor que já colore o
  // ícone do lançamento. Decorativo — o nome da categoria continua escrito na
  // legenda do item, então a cor nunca informa sozinha.
  const no = (
    <span
      aria-hidden
      className="no-categoria"
      data-bolha={microBolha ? String(indiceNoGrupo) : undefined}
      style={{ backgroundColor: cor, color: cor }}
    />
  );

  if (!onEditar) {
    return (
      <li className="relative flex items-center gap-3 py-3">
        {no}
        {conteudo}
      </li>
    );
  }

  return (
    <li className="relative">
      {no}
      <button
```

- [ ] **Passo 4: `ListaGastos` ganha o Fio, o nó do dia e a pílula**

Substitua **todo** o corpo de `ListaGastos` (do `return (` até o `);` final) por:

```tsx
  return (
    <div className="flex flex-col gap-5">
      {grupos.map((grupo, indiceGrupo) => (
        <section
          key={grupo.data}
          aria-label={`Gastos de ${formatDiaMes(grupo.data)}`}
          className="relative pl-[22px]"
        >
          {/* O Fio: a prumada de correnteza que costura o dia. Absoluto, logo
              zero altura no fluxo; a única medida nova no fluxo é o pl-[22px]
              CONSTANTE desta seção. */}
          <span
            aria-hidden
            className="absolute bottom-[4px] left-[7px] top-[26px] w-0.5 rounded-full opacity-50"
            style={{ backgroundImage: 'linear-gradient(180deg, var(--accent), var(--positive))' }}
          />
          <div className="-ml-[22px] mb-2 flex items-center gap-2">
            <span
              aria-hidden
              className="size-4 shrink-0 rounded-full"
              style={{
                backgroundImage:
                  'radial-gradient(circle at 35% 30%, var(--accent), var(--positive))',
                boxShadow: '0 0 0 3px var(--accent-soft)',
              }}
            />
            <h3 className="text-xs font-semibold uppercase tracking-wide text-text-secondary">
              {formatDiaMes(grupo.data)}
            </h3>
            {/*
              Desvio consciente do mockup: ele pinta a pílula com
              `linear-gradient(90deg, var(--agua-1), var(--agua-2))` e texto
              branco — medido, ≈2,5:1 no tema claro, e `text-shadow` não
              conserta. Aqui a água é a versão SOFT dos mesmos tokens e o texto é
              `--text-primary`: mesma ideia (o total do dia vira um selo de
              água), contraste de sobra.

              `backgroundImage` e não `background`: o CSSOM serializa
              atalho-com-`var()` como string vazia, e o teste lê este valor.
            */}
            <span
              data-pilula-dia
              className="num ml-auto rounded-pill px-2.5 py-[3px] text-[0.7rem] font-bold text-text-primary"
              style={{
                backgroundImage:
                  'linear-gradient(90deg, var(--accent-soft), var(--positive-soft))',
              }}
            >
              {formatBRL(grupo.total)}
            </span>
          </div>
          <ul className="divide-y divide-border-glass">
            {grupo.itens.map((t, indice) => (
              <ItemGasto
                key={t.id}
                transacao={t}
                categoria={t.categoria_id ? categoriaPorId.get(t.categoria_id) : undefined}
                conta={contaPorId.get(t.conta_id)}
                onEditar={onEditar}
                microBolha={indiceGrupo === 0 && indice < 3}
                indiceNoGrupo={indice}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
```

- [ ] **Passo 5: Rodar e ver passar**

Rode: `npm run test:visual -- mare.spec.ts`
Esperado: os três novos PASSAM.

- [ ] **Passo 6: Verificar os passos de acessibilidade e de movimento reduzido**

- Com o DevTools em "prefers-reduced-motion: reduce", confirme que nenhuma micro-bolha se move
  (regra no `@media` do `index.css`, porque `.no-categoria[data-bolha]::after` é sem camada).
- Rode `npm run lint` e confirme **zero avisos `jsx-a11y`** (o padrão do projeto desde a Fase 22).
- Confirme por inspeção que a cor da categoria **não é o único portador**: o nome da categoria
  continua escrito na legenda de cada item (`{legenda}`).

- [ ] **Passo 7: Portões e commit**

Rode: `npm run lint` → `npm run build` → `npm test`
Esperado: verdes, **73 testes**.

```bash
git add app/src/features/gastos/components/ListaGastos.tsx app/tests/visual/mare.spec.ts
git commit -m "fio: a lista de gastos vira linha do tempo com nos por dia e por categoria"
```

**Pronto quando:** a lista de Gastos mostra a prumada com nós; só 3 micro-bolhas na tela inteira;
a árvore de acessibilidade da lista é a de hoje.

---

## Tarefa 8: O Fio e os nós em `ListaMovimentacoes`

**Files:**
- Modify: `app/src/features/carteira/components/ListaMovimentacoes.tsx`

**Interfaces:**
- Consumes: as mesmas regras CSS da Tarefa 2.
- Produces: nada — `ListaMovimentacoesProps` fica **idêntica**.

**Diferença deliberada frente a Gastos:** o total do dia em Carteira é o **líquido com sinal e
cor** (`+ R$ …` verde / `− R$ …` vermelho). Ele **não** vira pílula de água: trocar sua cor por
`--text-primary` apagaria um canal de informação que hoje existe, e o spec §6.2 não pede a pílula
aqui. Muda só o alinhamento (`ml-auto` no lugar de `justify-between`). Entradas usam `--positive`
no nó, como manda o spec §6.2.

- [ ] **Passo 1: `ItemMovimentacao` ganha o nó**

Substitua a assinatura e as duas primeiras linhas do corpo:

```tsx
function ItemMovimentacao({
  transacao,
  categoria,
  conta,
  onEditar,
}: {
  transacao: Transacao;
  categoria?: Categoria;
  conta?: Conta;
  onEditar?: (transacao: Transacao) => void;
}) {
  const entrada = transacao.tipo === 'entrada';
  const cor = categoria?.cor ?? '#8A90A6';
```

por:

```tsx
function ItemMovimentacao({
  transacao,
  categoria,
  conta,
  onEditar,
  microBolha,
  indiceNoGrupo,
}: {
  transacao: Transacao;
  categoria?: Categoria;
  conta?: Conta;
  onEditar?: (transacao: Transacao) => void;
  /** Teto de custo: só os 3 primeiros itens do PRIMEIRO grupo de dia. */
  microBolha: boolean;
  indiceNoGrupo: number;
}) {
  const entrada = transacao.tipo === 'entrada';
  const cor = categoria?.cor ?? '#8A90A6';
  // Entrada é dinheiro subindo: o nó dela é sempre positivo, mesmo sem categoria.
  const corDoNo = entrada ? 'var(--positive)' : cor;
```

Substitua o valor do item para ganhar `.num`:

```tsx
        <span
          className={
            'font-semibold tabular-nums ' + (entrada ? 'text-positive' : 'text-negative')
          }
        >
```

por:

```tsx
        <span
          className={'num font-semibold ' + (entrada ? 'text-positive' : 'text-negative')}
        >
```

E substitua os dois retornos:

```tsx
  if (!onEditar) {
    return <li className="flex items-center gap-3 py-3">{conteudo}</li>;
  }

  const rotulo = `Editar ${entrada ? 'entrada' : 'saída'} ${transacao.descricao}, ${formatBRL(
    transacao.valor,
  )}`;

  return (
    <li>
      <button
```

por:

```tsx
  const no = (
    <span
      aria-hidden
      className="no-categoria"
      data-bolha={microBolha ? String(indiceNoGrupo) : undefined}
      style={{ backgroundColor: corDoNo, color: corDoNo }}
    />
  );

  if (!onEditar) {
    return (
      <li className="relative flex items-center gap-3 py-3">
        {no}
        {conteudo}
      </li>
    );
  }

  const rotulo = `Editar ${entrada ? 'entrada' : 'saída'} ${transacao.descricao}, ${formatBRL(
    transacao.valor,
  )}`;

  return (
    <li className="relative">
      {no}
      <button
```

- [ ] **Passo 2: `ListaMovimentacoes` ganha o Fio e o nó do dia**

Substitua **todo** o corpo de `ListaMovimentacoes` (do `return (` até o `);` final) por:

```tsx
  return (
    <div className="flex flex-col gap-5">
      {grupos.map((grupo, indiceGrupo) => (
        <section
          key={grupo.data}
          aria-label={`Movimentações de ${formatDiaMes(grupo.data)}`}
          className="relative pl-[22px]"
        >
          <span
            aria-hidden
            className="absolute bottom-[4px] left-[7px] top-[26px] w-0.5 rounded-full opacity-50"
            style={{ backgroundImage: 'linear-gradient(180deg, var(--accent), var(--positive))' }}
          />
          <div className="-ml-[22px] mb-2 flex items-center gap-2">
            <span
              aria-hidden
              className="size-4 shrink-0 rounded-full"
              style={{
                backgroundImage:
                  'radial-gradient(circle at 35% 30%, var(--accent), var(--positive))',
                boxShadow: '0 0 0 3px var(--accent-soft)',
              }}
            />
            <h3 className="text-xs font-semibold uppercase tracking-wide text-text-secondary">
              {formatDiaMes(grupo.data)}
            </h3>
            {/* O líquido do dia mantém sinal E cor: aqui a cor carrega
                informação que a pílula de água apagaria. */}
            <span
              className={
                'num ml-auto text-xs ' +
                (grupo.saldo > 0
                  ? 'text-positive'
                  : grupo.saldo < 0
                    ? 'text-negative'
                    : 'text-text-muted')
              }
            >
              {formatLiquido(grupo.saldo)}
            </span>
          </div>
          <ul className="divide-y divide-border-glass">
            {grupo.itens.map((t, indice) => (
              <ItemMovimentacao
                key={t.id}
                transacao={t}
                categoria={t.categoria_id ? categoriaPorId.get(t.categoria_id) : undefined}
                conta={contaPorId.get(t.conta_id)}
                onEditar={onEditar}
                microBolha={indiceGrupo === 0 && indice < 3}
                indiceNoGrupo={indice}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
```

- [ ] **Passo 3: Verificar o passo de "cor nunca é o único portador"**

Confirme por inspeção que o líquido do dia continua com o **sinal escrito** (`+ ` / `− `, vindos de
`formatLiquido`) além da cor, e que cada item continua com `+ `/`− ` no valor. Nada de informação
existente saiu da tela.

- [ ] **Passo 4: Rodar o teste de overflow de Carteira e os portões**

Rode: `npm run test:visual -- layout-responsivo.spec.ts`
Esperado: "carteira não estoura a 320px" verde (a seção ganhou `pl-[22px]` **constante**, e o nó do
dia é negativo em margem, não em largura).

Rode: `npm run lint` → `npm run build` → `npm test`

```bash
git add app/src/features/carteira/components/ListaMovimentacoes.tsx
git commit -m "fio: a lista de movimentacoes recebe a mesma linha do tempo, com o no de entrada positivo"
```

**Pronto quando:** Carteira mostra o Fio com os mesmos 22px de Gastos; o líquido do dia continua
colorido e com sinal; suíte verde.

---

## Tarefa 9: Gastos publica o nível e ganha o balanço

**Files:**
- Modify: `app/src/features/gastos/pages/GastosPage.tsx`
- Modify: `app/tests/visual/mare.spec.ts` (reativar o teste do Passo 7 da Tarefa 3)

**Interfaces:**
- Consumes: `useMar` (Tarefa 3), `StatTileProps.balanco` (Tarefa 5).
- Produces: nada.

- [ ] **Passo 1: Importar `useMar`**

Substitua o bloco de import de `components/fluxo` (linhas 7–16) na íntegra:

```tsx
import {
  Eclusa,
  GotaCriacao,
  LequeMagnetico,
  Reservatorio,
  acaoLocal,
  acaoRemota,
  comportamentoDeScroll,
  useAberturaPorRota,
  useMar,
} from '../../../components/fluxo';
```

- [ ] **Passo 2: Publicar o nível**

Logo **abaixo** do `useMemo` que produz `nivelAgua` (o bloco que termina em
`}, [orcamentosDoMes, totalMes]);`), acrescente:

```tsx

  // O mesmo NivelAgua que o Reservatório já desenha, publicado para o Mar do
  // AppShell. Nenhum dado novo, nenhuma consulta nova.
  useMar(nivelAgua);
```

- [ ] **Passo 3: Balanço nos 3 tiles**

Substitua as três aberturas de `<StatTile`:

```tsx
            <StatTile
              label="Gasto no período"
```

por

```tsx
            <StatTile
              balanco={0}
              label="Gasto no período"
```

```tsx
            <StatTile
              label="Mês anterior"
```

por

```tsx
            <StatTile
              balanco={1}
              label="Mês anterior"
```

```tsx
            <StatTile
              label="Maior categoria"
```

por

```tsx
            <StatTile
              balanco={2}
              label="Maior categoria"
```

- [ ] **Passo 4: Reativar o teste do nível**

Em `app/tests/visual/mare.spec.ts`, substitua:

```ts
// eslint-disable-next-line -- reativado na Tarefa 9, quando Gastos publica o nível
test.fixme('o nível do mar é transform, nunca height', async ({ page }) => {
```

por:

```ts
test('o nível do mar é transform, nunca height', async ({ page }) => {
```

- [ ] **Passo 5: Acrescentar o teste dos três estados da água**

Ao fim de `app/tests/visual/mare.spec.ts`, acrescente:

```ts

test('o corpo d’água muda de tinta com o estado do orçamento, e o rótulo escrito acompanha', async ({
  page,
}) => {
  // Estado por estado, com o denominador vindo da rede: os mocks reais somam
  // R$ 3.221,94 em julho/2026. Limites 3900 → 83% (normal), 3600 → 89% (alerta,
  // LIMIAR_QUASE_ORCAMENTO = 0.85), 3000 → 107% (excedido).
  const orcamentoUnico = (limite: number) => [
    {
      id: 'orc-teste',
      usuario_id: 'usuario-mock',
      criado_em: '2026-07-10T12:00:00.000Z',
      atualizado_em: '2026-07-10T12:00:00.000Z',
      categoria_id: 'cat-mercado',
      mes_referencia: '2026-07',
      limite,
    },
  ];

  const casos = [
    { limite: 3900, token: '--mare-agua', rotulo: /% do orçamento do mês/ },
    { limite: 3600, token: '--mare-agua-alerta', rotulo: /% do orçamento do mês/ },
    { limite: 3000, token: '--mare-agua-excedida', rotulo: /Orçamento do mês estourado/ },
  ];

  for (const caso of casos) {
    await prepararGastos(page, 390);
    await page.route('**/rest/v1/orcamentos*', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(orcamentoUnico(caso.limite)),
      }),
    );
    await page.reload({ waitUntil: 'networkidle' });

    const esperado = await page.evaluate(
      (nome) => getComputedStyle(document.documentElement).getPropertyValue(nome).trim(),
      caso.token,
    );
    expect(esperado, `token ${caso.token} não existe`).not.toBe('');

    // `style.backgroundImage` (longhand) e não `style.background`: o CSSOM
    // serializa atalho-com-`var()` como string vazia.
    const aplicado = await page
      .locator('[data-mare-agua] > div')
      .first()
      .evaluate((el) => (el as HTMLElement).style.backgroundImage);
    expect(aplicado, `limite ${caso.limite}`).toContain(caso.token);

    // Cor nunca é o único portador: o estado vem ESCRITO no rótulo do nível.
    await expect(page.locator('[data-testid="reservatorio"]')).toContainText(caso.rotulo);
    await page.unroute('**/rest/v1/orcamentos*');
  }
});
```

- [ ] **Passo 6: Rodar e ver passar**

Rode: `npm run test:visual -- mare.spec.ts`
Esperado: **todos PASSAM**, incluindo o do `transform` (agora Gastos publica o nível) e o dos três
estados.

- [ ] **Passo 7: Portões e commit**

Rode: `npm run lint` → `npm run build` → `npm test`
Esperado: verdes, **74 testes** (nenhum mais em `fixme`).

```bash
git add app/src/features/gastos/pages/GastosPage.tsx app/tests/visual/mare.spec.ts
git commit -m "mare: Gastos publica o nivel do mes no mar e os tres tiles ganham balanco"
```

**Pronto quando:** `/gastos` mostra a linha d'água na altura do orçamento consumido e ela desce ao
mudar de mês; os 3 tiles balançam fora de fase.

---

## Tarefa 10: Carteira publica o nível e ganha o balanço

**Files:**
- Modify: `app/src/features/carteira/pages/CarteiraPage.tsx`

**Interfaces:** consome `useMar` e `balanco`. Produz nada.

**Semântica do nível em Carteira:** "cheio" é ruim (gastou tudo que entrou), mas `nivelDeProporcao`
satura em 1 e **nunca** devolve `alerta`/`excedido` — logo o corpo d'água é sempre `--mare-agua`,
sem tinta de alerta. Quem qualifica é o rótulo escrito, como hoje. **Não** invente estado aqui.

- [ ] **Passo 1: Importar `useMar`**

Substitua o bloco de import de `components/fluxo` (linhas 7–15) na íntegra:

```tsx
import {
  GotaCriacao,
  LequeMagnetico,
  Reservatorio,
  acaoLocal,
  acaoRemota,
  comportamentoDeScroll,
  useAberturaPorRota,
  useMar,
} from '../../../components/fluxo';
```

- [ ] **Passo 2: Publicar o nível**

Logo **abaixo** do `useMemo` que produz `nivelAgua` (termina em `[saidasMes, entradasMes],\n  );`),
acrescente:

```tsx

  // O mesmo nível que o Reservatório já mostra. Em Carteira o estado é sempre
  // `normal` (nivelDeProporcao satura em 1), então o mar não ganha tinta de
  // alerta — quem qualifica é o rótulo escrito.
  useMar(nivelAgua);
```

- [ ] **Passo 3: Balanço nos 3 tiles**

Substitua:

```tsx
            <StatTile
              label="Entradas no mês"
```
por
```tsx
            <StatTile
              balanco={0}
              label="Entradas no mês"
```

```tsx
            <StatTile
              label="Saídas no mês"
```
por
```tsx
            <StatTile
              balanco={1}
              label="Saídas no mês"
```

```tsx
            <StatTile
              label="Resultado do mês"
```
por
```tsx
            <StatTile
              balanco={2}
              label="Resultado do mês"
```

- [ ] **Passo 4: Verificar por inspeção que nada saiu da tela**

Abra `/__preview/carteira` e confirme: saldo geral + a nota "cartão de crédito não entra", cartões
de conta, os 3 indicadores, o gráfico `FluxoMensal` de 6 meses, o filtro todas/entrada/saída, a
contagem de lançamentos, o estado vazio e os diálogos — todos presentes, com os mesmos textos.

- [ ] **Passo 5: Portões e commit**

Rode: `npm run lint` → `npm run build` → `npm test`

```bash
git add app/src/features/carteira/pages/CarteiraPage.tsx
git commit -m "mare: Carteira publica o nivel de entradas usadas e ganha o balanco nos indicadores"
```

**Pronto quando:** `/carteira` tem linha d'água sempre na tinta neutra; suíte verde.

---

## Tarefa 11: Metas publica o nível e ganha o balanço

**Files:**
- Modify: `app/src/features/metas/pages/MetasPage.tsx`

**Interfaces:** consome `useMar` e `balanco`. Produz nada.

**Sem Fio em Metas:** a página não tem lista cronológica — os aportes vivem dentro do
`DetalheMetaDialog`. Forçar o Fio num grid de cards seria decoração sem estrutura para costurar.

- [ ] **Passo 1: Importar `useMar`**

Substitua o bloco de import de `components/fluxo` (linhas 5–13) na íntegra:

```tsx
import {
  GotaCriacao,
  LequeMagnetico,
  Reservatorio,
  acaoLocal,
  acaoRemota,
  comportamentoDeScroll,
  useAberturaPorRota,
  useMar,
} from '../../../components/fluxo';
```

- [ ] **Passo 2: Publicar o nível**

Logo **abaixo** do `useMemo` que produz `nivelAgua` (termina em
`[resumo.guardado, resumo.alvos],\n  );`), acrescente:

```tsx

  // Guardado sobre a soma dos alvos — o mesmo nível do Reservatório desta aba.
  useMar(nivelAgua);
```

- [ ] **Passo 3: Balanço nos 3 tiles**

Substitua:

```tsx
            <StatTile
              label="Total guardado"
```
por
```tsx
            <StatTile
              balanco={0}
              label="Total guardado"
```

```tsx
            <StatTile
              label="Soma dos alvos"
```
por
```tsx
            <StatTile
              balanco={1}
              label="Soma dos alvos"
```

```tsx
            <StatTile
              label="Metas ativas"
```
por
```tsx
            <StatTile
              balanco={2}
              label="Metas ativas"
```

- [ ] **Passo 4: Verificar que a ação padrão do leque não mudou**

Rode: `npm run test:visual -- layout-responsivo.spec.ts`
Esperado: "metas: o FAB dispara a ação padrão da aba" verde — a ação padrão continua sendo
**Nova meta** (decisão do dono), agora na fatia **de cima** do Leme.

- [ ] **Passo 5: Portões e commit**

Rode: `npm run lint` → `npm run build` → `npm test`

```bash
git add app/src/features/metas/pages/MetasPage.tsx
git commit -m "mare: Metas publica o nivel guardado e ganha o balanco nos indicadores"
```

**Pronto quando:** `/metas` tem linha d'água proporcional ao guardado; o grid de cards e o
`DetalheMetaDialog` estão intactos.

---

## Tarefa 12: Ajustes — a Maré sem mentir dado

**Files:**
- Modify: `app/src/features/ajustes/pages/AjustesPage.tsx`
- Modify: `app/tests/visual/mare.spec.ts` (acréscimo)

**Interfaces:** consome `shadow-boia` (Tarefa 2). Produz nada.

Ajustes **não tem número-síntese** e por isso **não tem Reservatório** — e não vai ganhar um. O
`contasAtivas` que a página calcula é contagem de mobiliário, não saúde financeira; promovê-lo a
"nível" seria inventar um medidor. A Maré se manifesta lá como **calmaria**: mesmo céu, mesmo
mergulho ao rolar, **sem linha d'água, sem superfície e sem bolhas**. A página **não chama
`useMar`** — a calmaria é o padrão.

**Limitação de teste, assumida e documentada.** `/ajustes` é rota **protegida** e **não tem rota
de preview** no `router.tsx` (só existem `/__preview/gastos|carteira|metas|analises`). Sem sessão,
navegar até lá cai no login — e a regra dura do projeto proíbe criar usuário real no Supabase de
produção. Então o critério 10 do spec é coberto em duas metades: a **calmaria em tela real** é
verificada em `/__preview/analises` (mesma condição: página sem `useMar`, dentro do mesmo
`AppShell`), e a parte específica de Ajustes ("não tem Reservatório e não inventa medidor") é
verificada por **asserção estática** sobre o código.

- [ ] **Passo 1: Escrever o teste que ainda falha**

Acrescente ao fim de `app/tests/visual/mare.spec.ts`:

```ts

test('uma tela sem número-síntese fica em calmaria: céu e mergulho, sem linha d’água', async ({
  page,
}) => {
  // Análises é a única tela de calmaria com rota de preview. Vale para Ajustes e
  // Consultor pela mesma razão: nenhuma delas chama `useMar`, e a calmaria é o
  // estado PADRÃO do contexto — a ausência da linha é a mensagem.
  await page.goto('/__preview/analises');
  await page.setViewportSize({ width: 390, height: 780 });
  await page.reload({ waitUntil: 'networkidle' });

  await expect(page.locator('[data-mare]')).toHaveCount(1);
  await expect(page.locator('[data-mare-fundo]')).toHaveCount(1);
  expect(await page.locator('[data-mare-agua]').count()).toBe(0);
  expect(await page.locator('[data-mare-superficie]').count()).toBe(0);
  expect(await page.locator('[data-mare-bolha]').count()).toBe(0);
  expect(await page.locator('[data-testid="reservatorio"]').count()).toBe(0);

  // E o mergulho continua funcionando: é o mesmo mundo, sem nada para medir.
  await page.evaluate(() => window.scrollTo(0, 900));
  await page.waitForTimeout(400);
  const opacidade = Number(
    await page.locator('[data-mare-fundo]').evaluate((el) => getComputedStyle(el).opacity),
  );
  expect(opacidade).toBeGreaterThan(0);
});
```

- [ ] **Passo 2: Rodar e ver falhar (ou não)**

Rode: `npm run test:visual -- mare.spec.ts`
Esperado: **PASSA já agora** — Análises nunca publicou nível. Esse é o ponto: o teste é a rede de
proteção contra alguém publicar um "nível decorativo" numa tela sem denominador. Se ele **falhar**,
alguém já quebrou o princípio "nível é dado ou não existe" — pare e investigue.

Complemente com a asserção estática (rode e cole a saída no relatório da tarefa):

```bash
grep -n "Reservatorio\|useMar\|nivelDe" app/src/features/ajustes/pages/AjustesPage.tsx
grep -n "Reservatorio\|useMar\|nivelDe" app/src/features/analises/pages/AnalisesPage.tsx
grep -n "Reservatorio\|useMar\|nivelDe" app/src/features/consultor/pages/ConsultorPage.tsx
```
Esperado: **nenhuma linha** nos três. O `contasAtivas` que Ajustes calcula é contagem de
mobiliário, não saúde financeira — promovê-lo a "nível" seria inventar um medidor.

- [ ] **Passo 3: O `<header>` e o `tablist` viram boias**

Em `app/src/features/ajustes/pages/AjustesPage.tsx`, substitua:

```tsx
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
          Ajustes
        </h1>
        <p className="mt-1 text-sm text-text-secondary">
          Gerencie suas contas, categorias e a segurança da conta.
        </p>
      </header>
```

por:

```tsx
      {/* O cabeçalho passa a ser uma boia: sobre o mar, texto solto some. Mesmo
          h1, mesmo subtítulo — só a superfície é nova. */}
      <header className="rounded-glass border border-border-glass bg-surface p-5 shadow-boia">
        <h1 className="text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
          Ajustes
        </h1>
        <p className="mt-1 text-sm text-text-secondary">
          Gerencie suas contas, categorias e a segurança da conta.
        </p>
      </header>
```

E substitua a classe do `tablist`:

```tsx
        className="flex gap-1 rounded-glass border border-border-glass bg-surface p-1"
```

por:

```tsx
        className="flex gap-1 rounded-glass border border-border-glass bg-surface p-1 shadow-boia"
```

- [ ] **Passo 4: Rodar e ver passar**

Rode: `npm run test:visual -- mare.spec.ts`
Esperado: todos PASSAM. O visual de Ajustes (o `<header>` e o `tablist` como boias) é conferido a
olho — não há rota de preview para ele, e criar sessão em teste é proibido.

- [ ] **Passo 5: Verificar o passo de "nada removido"**

Confirme por inspeção em `/ajustes`: `<h1>Ajustes</h1>` e o subtítulo, as três abas com
`role="tablist"`/`tab`, as listas de contas e categorias com editar/arquivar/excluir, o card de
2FA, os diálogos, e as **5 ações do leque sem anel secundário** (a página não passa
`acoesSecundarias` — e isso continua assim).

- [ ] **Passo 6: Portões e commit**

Rode: `npm run lint` → `npm run build` → `npm test`
Esperado: verdes, **75 testes**.

```bash
git add app/src/features/ajustes/pages/AjustesPage.tsx app/tests/visual/mare.spec.ts
git commit -m "mare: Ajustes vira boia em calmaria, sem inventar medidor"
```

**Pronto quando:** `/ajustes` tem cabeçalho e abas flutuando sobre um mar sem linha d'água.

---

## Tarefa 13: Contraste medido, movimento reduzido, overflow e fechamento

**Files:**
- Create: `app/tests/visual/helpers/contraste.ts`
- Modify: `app/tests/visual/mare.spec.ts` (acréscimo)

**Interfaces:**
- Consumes: tudo o que veio antes.
- Produces:
  - `corNoPonto(page: Page, x: number, y: number): Promise<[number, number, number]>`
  - `corDeFundoDe(page: Page, seletor: string): Promise<[number, number, number]>`
  - `corDoTextoDe(page: Page, seletor: string): Promise<[number, number, number]>`
  - `corDeToken(page: Page, nome: string): Promise<[number, number, number]>`
  - `razaoDeContraste(a: [number, number, number], b: [number, number, number]): number`
  - (`prepararGastos(page, largura, tema?)` já ganhou o 3º parâmetro na Tarefa 3.)

**Por que amostragem de pixel real e não `getComputedStyle`:** o fundo sob qualquer texto da Maré é
a composição de camadas translúcidas (céu + água + véu do mergulho + vidro da boia).
`getComputedStyle` devolve `rgba(0,0,0,0)` para todas elas. A única medição honesta é ler o pixel
que o compositor produziu.

- [ ] **Passo 1: Criar `app/tests/visual/helpers/contraste.ts`**

```ts
import type { Page } from 'playwright/test';

export type Rgb = [number, number, number];

/**
 * Cor REAL do pixel na viewport, lida do compositor.
 *
 * `getComputedStyle` não serve aqui: o fundo da Maré é a composição de céu +
 * água + véu do mergulho + vidro da boia, todas translúcidas, e a API devolve
 * `rgba(0,0,0,0)` para cada uma. Então: screenshot de 1×1 → data URL → canvas
 * da própria página → `getImageData`. Sem dependência nova, sem taint (data:
 * URL é same-origin).
 *
 * `animations: 'disabled'` cancela as animações infinitas para o quadro inicial
 * — sem isso, uma bolha passando pelo ponto amostrado tornaria a medida
 * irreprodutível.
 */
export async function corNoPonto(page: Page, x: number, y: number): Promise<Rgb> {
  const png = await page.screenshot({
    clip: { x, y, width: 1, height: 1 },
    animations: 'disabled',
  });
  const base64 = png.toString('base64');
  const rgb = await page.evaluate(
    (dados) =>
      new Promise<number[]>((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const tela = document.createElement('canvas');
          tela.width = 1;
          tela.height = 1;
          const ctx = tela.getContext('2d');
          if (ctx === null) {
            reject(new Error('sem contexto 2d'));
            return;
          }
          ctx.drawImage(img, 0, 0);
          const d = ctx.getImageData(0, 0, 1, 1).data;
          resolve([d[0], d[1], d[2]]);
        };
        img.onerror = () => reject(new Error('falha ao decodificar o screenshot'));
        img.src = `data:image/png;base64,${dados}`;
      }),
    base64,
  );
  return [rgb[0], rgb[1], rgb[2]];
}

/**
 * Cor composta ATRÁS do texto de um elemento.
 *
 * O truque: apaga o glifo (`color: transparent`) e a sombra (`text-shadow:
 * none` — ela é pintada mesmo com cor transparente e poluiria a amostra), lê o
 * pixel do centro da caixa, e restaura.
 */
export async function corDeFundoDe(page: Page, seletor: string): Promise<Rgb> {
  const alvo = page.locator(seletor).first();
  // O `clip` do screenshot é relativo à VIEWPORT: um alvo fora dela produziria
  // uma medida errada em silêncio. Trazer para a tela e conferir os limites.
  await alvo.scrollIntoViewIfNeeded();
  const caixa = await alvo.boundingBox();
  if (caixa === null) throw new Error(`elemento sem caixa visível: ${seletor}`);
  const janela = page.viewportSize();
  const px = Math.round(caixa.x + caixa.width / 2);
  const py = Math.round(caixa.y + caixa.height / 2);
  if (janela !== null && (px < 0 || py < 0 || px >= janela.width || py >= janela.height)) {
    throw new Error(`ponto de amostra fora da viewport para ${seletor}: (${px}, ${py})`);
  }
  await alvo.evaluate((el) => {
    const node = el as HTMLElement;
    node.dataset.corAnterior = node.style.color;
    node.dataset.sombraAnterior = node.style.textShadow;
    node.style.color = 'transparent';
    node.style.textShadow = 'none';
  });
  const cor = await corNoPonto(page, px, py);
  await alvo.evaluate((el) => {
    const node = el as HTMLElement;
    node.style.color = node.dataset.corAnterior ?? '';
    node.style.textShadow = node.dataset.sombraAnterior ?? '';
    delete node.dataset.corAnterior;
    delete node.dataset.sombraAnterior;
  });
  return cor;
}

function deTexto(valor: string): Rgb {
  const limpo = valor.trim();
  if (limpo.startsWith('#')) {
    const hex = limpo.length === 4
      ? limpo
          .slice(1)
          .split('')
          .map((c) => c + c)
          .join('')
      : limpo.slice(1);
    return [
      Number.parseInt(hex.slice(0, 2), 16),
      Number.parseInt(hex.slice(2, 4), 16),
      Number.parseInt(hex.slice(4, 6), 16),
    ];
  }
  const nums = limpo.match(/-?\d+(\.\d+)?/g) ?? [];
  if (nums.length < 3) throw new Error(`cor não reconhecida: ${valor}`);
  return [Number(nums[0]), Number(nums[1]), Number(nums[2])];
}

/** Cor declarada do texto de um elemento (opaca, então `getComputedStyle` basta). */
export async function corDoTextoDe(page: Page, seletor: string): Promise<Rgb> {
  const valor = await page
    .locator(seletor)
    .first()
    .evaluate((el) => getComputedStyle(el).color);
  return deTexto(valor);
}

/** Valor de um token do design system, resolvido na raiz do documento. */
export async function corDeToken(page: Page, nome: string): Promise<Rgb> {
  const valor = await page.evaluate(
    (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(),
    nome,
  );
  if (valor === '') throw new Error(`token inexistente: ${nome}`);
  return deTexto(valor);
}

function canalLinear(v: number): number {
  const s = v / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

function luminancia([r, g, b]: Rgb): number {
  return 0.2126 * canalLinear(r) + 0.7152 * canalLinear(g) + 0.0722 * canalLinear(b);
}

/** Razão de contraste WCAG 2.x entre duas cores opacas. */
export function razaoDeContraste(a: Rgb, b: Rgb): number {
  const la = luminancia(a);
  const lb = luminancia(b);
  const claro = Math.max(la, lb);
  const escuro = Math.min(la, lb);
  return (claro + 0.05) / (escuro + 0.05);
}
```

- [ ] **Passo 2: Escrever os testes de fechamento**

Acrescente ao fim de `app/tests/visual/mare.spec.ts`:

```ts

test('contraste AA nos dois temas, com o mergulho saturado', async ({ page }) => {
  for (const tema of ['claro', 'escuro'] as const) {
    await prepararGastos(page, 390, tema);

    // (c) primeiro, no TOPO: o rótulo do nível só existe com o Reservatório
    // expandido, e ali o mergulho ainda está em zero — é a condição real de uso.
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(400);
    const rotulo = '[data-rotulo-nivel]';
    const fundoRotulo = await corDeFundoDe(page, rotulo);
    const corRotulo = await corDoTextoDe(page, rotulo);
    expect(
      razaoDeContraste(corRotulo, fundoRotulo),
      `(${tema}) rótulo do nível sobre a água do Reservatório`,
    ).toBeGreaterThanOrEqual(4.5);

    // (a) --text-secondary sobre o CANVAS NU, com o mergulho SATURADO: é o pior
    // caso do tema claro, onde o véu escurece um fundo que já era claro. A calha
    // esquerda do <main> (px-4 = 16px) não tem boia nenhuma por cima, só o Mar.
    await page.evaluate(() => window.scrollTo(0, 900));
    await page.waitForTimeout(400);
    expect(
      await page.evaluate(() => window.scrollY),
      'a página não tem curso para saturar o mergulho — o teste perdeu o pior caso',
    ).toBeGreaterThanOrEqual(700);
    const canvas = await corNoPonto(page, 6, 400);
    const secundario = await corDeToken(page, '--text-secondary');
    expect(
      razaoDeContraste(secundario, canvas),
      `(${tema}) --text-secondary sobre o canvas — se reprovar, a alavanca é o alfa de --mare-agua-funda, NUNCA clarear o token de texto`,
    ).toBeGreaterThanOrEqual(4.5);

    // (b) --text-muted sobre a BOIA — é o único lugar onde ele tem permissão de
    // existir no tema claro (§5.5). A legenda "categoria · conta" do item.
    const legenda = '[aria-label^="Editar gasto"] p.text-text-muted';
    const fundoBoia = await corDeFundoDe(page, legenda);
    const muted = await corDoTextoDe(page, legenda);
    expect(
      await page.evaluate(() => window.scrollY),
      'a lista subiu para fora do curso do mergulho',
    ).toBeGreaterThanOrEqual(700);
    expect(
      razaoDeContraste(muted, fundoBoia),
      `(${tema}) --text-muted sobre a boia`,
    ).toBeGreaterThanOrEqual(4.5);

    // (d) o texto da pílula do total do dia.
    const fundoPilula = await corDeFundoDe(page, '[data-pilula-dia]');
    const corPilula = await corDoTextoDe(page, '[data-pilula-dia]');
    expect(
      razaoDeContraste(corPilula, fundoPilula),
      `(${tema}) pílula do total do dia`,
    ).toBeGreaterThanOrEqual(4.5);
  }
});

test('movimento reduzido desliga TODA animação ambiente e o mergulho', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await prepararGastos(page, 390);

  const nomeDaAnimacao = (seletor: string) =>
    page.locator(seletor).first().evaluate((el) => getComputedStyle(el).animationName);

  // Faixas da superfície do mar, ondas do Reservatório e balanço das boias.
  expect(await nomeDaAnimacao('[data-mare-superficie] > div')).toBe('none');
  expect(await nomeDaAnimacao('[data-testid="reservatorio"] div[class*="animate-"]')).toBe('none');
  expect(await nomeDaAnimacao('.boia-balanco')).toBe('none');

  // As bolhas não são renderizadas.
  const bolhas = page.locator('[data-mare-bolha]');
  expect(await bolhas.count()).toBeGreaterThan(0);
  for (let i = 0; i < (await bolhas.count()); i += 1) {
    expect(await bolhas.nth(i).evaluate((el) => getComputedStyle(el).display)).toBe('none');
  }

  // O listener do mergulho nem foi registrado: rolar não acende o véu.
  await page.evaluate(() => window.scrollTo(0, 900));
  await page.waitForTimeout(400);
  expect(
    await page.locator('[data-mare-fundo]').evaluate((el) => getComputedStyle(el).opacity),
  ).toBe('0');

  // Mas o Respiro CONTINUA funcionando: é gesto do usuário, não animação.
  expect(
    (await page.getByTestId('reservatorio').boundingBox())?.height ?? 0,
  ).toBeLessThan(70);
});

test('sem overflow horizontal em 320, 390 e 1024 — inclusive com o Leme aberto', async ({
  page,
}) => {
  for (const largura of [320, 390, 1024]) {
    await prepararGastos(page, largura);
    expect(await temOverflowHorizontal(page), `largura ${largura}, leque fechado`).toBe(false);

    // A partir de `sm` (640px) o Leme não existe (`sm:hidden`), então o FAB nem
    // entra na árvore de acessibilidade e `getByRole` não o encontra.
    const fab = page.getByRole('button', { name: 'Novo gasto', exact: true });
    if ((await fab.count()) === 0) continue;
    const caixa = await fab.boundingBox();
    if (caixa === null) continue;
    const cx = caixa.x + caixa.width / 2;
    const cy = caixa.y + caixa.height / 2;

    // Abre o Leme e mede com ele na tela. O ponteiro sai do centro só 31px:
    // passa do LIMIAR_ARRASTO (12) mas fica DENTRO da zona morta (64), então a
    // mira é `null` e soltar não dispara ação nenhuma.
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx - 20, cy - 24);
    await expect(page.locator('[data-leme]')).toBeVisible();
    expect(await temOverflowHorizontal(page), `largura ${largura}, Leme aberto`).toBe(false);

    await page.mouse.up();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
});

test('nada de informação existente saiu da tela de Gastos', async ({ page }) => {
  await prepararGastos(page, 390);
  const textos = [
    'Lançamentos',
    'Por categoria',
    'Orçamentos',
    'Gasto no período',
    'Mês anterior',
    'Maior categoria',
  ];
  for (const t of textos) {
    await expect(page.getByText(t, { exact: false }).first(), t).toBeVisible();
  }
  // As eclusas mantêm dado, semântica e texto de estado.
  const progressbar = page.getByRole('progressbar', { name: /Orçamento de/ }).first();
  await expect(progressbar).toBeVisible();
  await expect(progressbar).toHaveAttribute('aria-valuetext', /R\$/);
  await expect(progressbar.locator('xpath=..')).toContainText(/R\$.* de R\$/);
  // O Reservatório mantém overline, número, delta e rótulo do nível.
  const reservatorio = page.getByTestId('reservatorio');
  await expect(reservatorio).toContainText('GASTOS');
  await expect(reservatorio).toContainText('R$');
  await expect(reservatorio).toContainText('% do orçamento do mês');
});
```

E, no topo de `app/tests/visual/mare.spec.ts`, substitua o bloco de import na íntegra:

```ts
import { test, expect } from 'playwright/test';
import { corDeFundoDe, corDeToken, corDoTextoDe, corNoPonto, razaoDeContraste } from './helpers/contraste';
import { temOverflowHorizontal } from './helpers/mock-rest';
import { prepararGastos } from './helpers/gastos';
```

- [ ] **Passo 3: Rodar e diagnosticar**

Rode: `npm run test:visual -- mare.spec.ts`

Se **(a) reprovar no tema claro**: baixe o alfa de `--mare-agua-funda` claro em `index.css`, de
`0.07/0.08` para `0.05/0.06`, e rode de novo. **Nunca clarear `--text-secondary` ou
`--text-muted`.**
Se **(c) reprovar**: aumente o alfa da placa do rótulo do nível no `Reservatorio.tsx`, de
`rgb(23 26 45 / 0.55)` para `rgb(23 26 45 / 0.70)`.
Se **(b) ou (d) reprovar**: **pare e reporte** — significa que uma camada nova está entre o texto e
a boia, e a causa precisa ser encontrada, não compensada.

- [ ] **Passo 4: Conferir os portões do projeto**

Rode, de dentro de `app/`, e cole a saída no relatório final:

```bash
npm run lint
npm run build
npm test
```

Esperado: `lint` com **zero avisos `jsx-a11y`**; `build` verde (`check:csp` + `tsc -b` strict +
`vite build`); `test` verde. Contagem final esperada: **79 testes** (61 de origem + 3 novos em
`leque.spec.ts` + 1 em `leque-toque.spec.ts` + 14 em `mare.spec.ts`).

- [ ] **Passo 5: Limpeza — conferir que nada morto ficou para trás**

```bash
grep -rn "posicaoNoArco\|PosicaoBolha\|BolhaLeque\|RAIO_BOLHA\|CENTRO_DIREITA\|CENTRO_BASE_PX" app/src app/tests
grep -rn "backdrop-blur" app/src/components/ui/GlassCard.tsx
grep -rn "shadow-glass\b" app/src/components/ui/GlassCard.tsx
```
Esperado: **os três sem nenhuma linha de saída**.

- [ ] **Passo 6: Verificação que nenhum agente pode fazer**

Peça ao dono para abrir o app publicado **no celular real** e conferir, nesta ordem:
1. arrastar a partir do FAB seleciona a fatia mirada (mira e disparo coincidem);
2. tocar seco no FAB abre o diálogo **sem** o calendário do campo de data abrir sozinho;
3. o Reservatório **não treme** ao rolar devagar entrando pela metade do curso;
4. rolar até o fim escurece o fundo sem engasgo perceptível.
Só depois disso o item entra no `ROADMAP.md` como entregue.

- [ ] **Passo 7: Commit e publicação**

```bash
git add app/tests/visual/helpers/contraste.ts app/tests/visual/mare.spec.ts
git commit -m "mare: contraste medido em pixel real, movimento reduzido e overflow com o Leme aberto"
git push
```

⚠️ **`git push` publica** (auto-deploy da Vercel a partir de `origin/master`). Só empurre com os
três portões verdes.

- [ ] **Passo 8: Fechar o registro**

- Atualize o `ROADMAP.md` com a entrega da fase MARÉ (item novo, no padrão dos anteriores).
- Apague `docs/superpowers/CONTINUAR-AQUI.md` — o próprio handoff pede isso ("Apagar este arquivo
  quando a identidade MARÉ estiver entregue").
- Registre no ROADMAP as pendências que a Maré **deixa abertas de propósito**: refração real,
  cáusticas, marola/contagem animada na gota, destaque do lançamento novo na lista (o Fio abre
  caminho: o nó do item novo pulsando uma vez), chips de período dentro do Respiro, Fio em Metas, e
  a navegação de mês com o header compacto. O **feixe direcional do Leme** entra como
  **cancelado**, não adiado: com fatias sólidas que se pintam inteiras, ele perdeu a razão de
  existir.

```bash
git add ROADMAP.md
git rm docs/superpowers/CONTINUAR-AQUI.md
git commit -m "roadmap: registra a entrega da fase MARE e as pendencias que ela deixa"
git push
```

**Pronto quando:** os três portões verdes com 79 testes, o dono confirmou no celular real, e o
ROADMAP registra a fase.

---

## Riscos conhecidos e o Plano B de cada um

| Risco | Gatilho | Plano B |
|---|---|---|
| `backdrop-filter` do Reservatório sobre um fundo que agora anima | Trace do DevTools mostra refiltro por quadro | Congelar a animação das faixas de superfície enquanto a linha d'água estiver dentro da faixa vertical do Reservatório. **Nunca desligar a linha d'água.** |
| 5 animações infinitas permanentes (2 faixas + 5 bolhas + 3 balanços + 2 ondas do Reservatório) | Queixa de bateria em aparelho modesto | Pausar o Mar com `IntersectionObserver`/`visibilitychange` — mesmo risco já registrado no ROADMAP para as ondas. |
| Perda do blur no `GlassCard` fora da Maré (Login, MFA, Compartilhar) | O dono reclamar do visual dessas 3 telas | Variante `boia` no `GlassCard`, **não** trazer o blur de volta para dentro da Maré. |
| Mergulho e leitura de listas longas | Lista de 80 lançamentos fica toda no fundo escuro | É por desenho, mas é a hipótese menos testada: se incomodar, reduzir `CURSO_MERGULHO` é errado (satura mais cedo); a alavanca é o alfa de `--mare-agua-funda`. |
| A geometria do Leme muda a mira | Quem já usa sente as pontas mais estreitas | É o preço de o desenhado e o selecionado serem a mesma coisa. Não reverter sem medir. |
| Sem cobertura de gesto touch real além do que já existe | Risco herdado | O Passo 7 da Tarefa 13 (celular real) é a mitigação; a suíte não substitui. |
