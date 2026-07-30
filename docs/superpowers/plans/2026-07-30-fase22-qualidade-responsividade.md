---
tipo: plano
fase: Fase 22
status: concluida
data: 2026-07-30
projeto: meus-gastos
tags: [meus-gastos, plano]
---

> Relacionado: [[ROADMAP]] · qualidade

# Fase 22 — Qualidade + Responsividade: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> ⚠️ **ESTADO EM 2026-07-30: PLANO ESCRITO, NADA IMPLEMENTADO.** Todo o conteúdo abaixo
> foi investigado e VERIFICADO ao vivo (servidor de dev + Playwright + injeção de CSS/rede),
> mas nenhuma linha do app mudou ainda. A implementação começa na Tarefa 1.

**Goal:** Fechar os 4 itens de qualidade técnica do ROADMAP (TypeScript strict, code-splitting,
lote de a11y, CI) e os 3 bugs de responsividade/acabamento visual achados na investigação de
2026-07-30 (overflow horizontal na faixa 1024–1280px, tabela `sr-only` que estufa o scroll,
FAB flutuante colidindo com conteúdo) — mais uma correção de UX que a investigação revelou como
redundância estrutural (botão "criar" do cabeçalho + FAB sempre visível, nunca ativos ao mesmo
tempo, mas o FAB sobrepondo conteúdo por estar sempre lá).

**Architecture:** Nenhuma mudança de arquitetura de dados. É tudo cliente: TS config, Vite/router
(code-splitting), CSS/layout (as 3 correções visuais), um componente novo compartilhado (FAB que
aparece só ao rolar, usado pelas 3 páginas que hoje duplicam o mesmo botão fixo), config de lint
(`jsx-a11y`) e uma automação nova (GitHub Actions) rodando lint+build+teste — incluindo um projeto
NOVO de teste com browser real (Playwright + Chromium) para travar as 3 correções de layout contra
regressão, já que elas não são detectáveis por `tsc`/lint nem pelos testes puros da Fase 21.

**Tech Stack:** React 19 + TypeScript + Vite (PWA). `playwright` 1.61.1 (runner de teste, agora com
DOIS projetos: o `unit` puro em Node já existente da Fase 21, e um novo `visual` com Chromium real).
`oxlint` 1.71 (ganha o plugin `jsx-a11y`). GitHub Actions (novo).

---

## Global Constraints

- **Nenhum teste pode criar usuário real** no Supabase de produção (ref `ngqebrprfnxbkrcbptns`).
- **Nenhum token do Supabase em arquivo versionado** — use `$SUPABASE_ACCESS_TOKEN`.
- `lib/` é a **única porta** para o backend. Telas não importam `@supabase/supabase-js` direto.
- Commits vão direto no `master`. **Todo push publica** (auto-deploy da Vercel).
- Só ferramentas grátis. GitHub Actions no plano free do repo privado tem minutos incluídos —
  ficar de olho no consumo, mas não há custo para o volume deste projeto.
- O idioma do código, dos comentários e dos commits é **português do Brasil**.
- Rodar de `app/`: `npm run lint` (oxlint), `npm run build` (`check:csp && tsc -b && vite build`),
  `npm test` (agora roda os projetos `unit` E `visual` — ver Tarefa 6).
- O import do runner de teste é `from 'playwright/test'`. **`@playwright/test` NÃO está instalado.**

---

## O que já foi investigado (2026-07-30) — verificado, não suposto

Nada disso é código no app; é conhecimento validado por execução real (servidor `vite dev` +
Playwright headless), que este plano consome.

**TypeScript strict — risco zero, medido.** Rodei `tsc --project tsconfig.app.json --strict
--noEmit` (140 arquivos processados) e `tsc --project tsconfig.node.json --strict --noEmit`
via linha de comando, SEM tocar nos `tsconfig.*.json` reais. **Zero erros nos dois.** O código já
era escrito com cuidado suficiente (as flags soltas que já existiam — `noUnusedLocals`,
`noUnusedParameters` — cobriam boa parte do que `strict` adicionaria). A Tarefa 1 é só virar a
chave.

**Code-splitting — confirmado por build real.** `npm run build` gera hoje **um bundle único de
1,16 MB (325 KB gzip)**, com warning do Vite. `router.tsx` importa as 6 telas protegidas de forma
eager. Nenhum `lazy()`/`Suspense` existe no projeto.

**Overflow horizontal 1024–1280px — causa raiz confirmada ao vivo.** Populei as rotas
`/__preview/gastos` e `/__preview/analises` com dado denso (interceptando `**/rest/v1/*` com os
fixtures de `mock.ts` via `page.route`, sem tocar em nenhum arquivo) e medi
`document.documentElement.scrollWidth` em 7 larguras (320 a 1920px). Overflow real em **1024px e
1280px** — exatamente a faixa em que a sidebar do `AppShell` liga (`lg:flex`, breakpoint 1024px).
Confirmei a causa injetando `main { min-width: 0 !important; }` ao vivo: `scrollWidth` caiu de
1360px para exatamente 1024px (igual à janela). **Causa: `AppShell.tsx:124`, o `<main
className="flex-1 ...">` não tem `min-w-0`** — o item flex nunca encolhe abaixo da largura natural
do conteúdo (grid de 3 `StatTile` + chips de filtro + legenda do donut), e a página inteira ganha
scroll horizontal em vez do conteúdo se conter nos próprios scrolls internos.

**Tabela `sr-only` estufando o scroll — causa raiz é um quirk conhecido de CSS.** A 320/360/390px,
4 componentes de gráfico têm um `<table className="sr-only">` (resumo acessível pra leitor de
tela): `ComparativoCategorias.tsx:383`, `EvolucaoPatrimonio.tsx:297`, `FluxoMensal.tsx:242` e
`ProjecaoMeta.tsx:337`. (`DonutGastosPorCategoria.tsx` também usa `sr-only`, mas só num `<span>` de
estado de carregamento — não tem tabela, não precisa de fix.) O utilitário `sr-only` do Tailwind
seta `width: 1px`, mas **tabelas com `table-layout: auto`
(o padrão) se recusam a encolher abaixo da largura mínima do conteúdo, mesmo com `width` explícito
menor** — medi `getComputedStyle(tabela).width` = **307,7px** de verdade, não 1px. Injetei
`table-layout: fixed !important` ao vivo: `scrollWidth` caiu de 348px para 320px (exato). Fix: uma
propriedade CSS por tabela.

**FAB colidindo com conteúdo — causa raiz confirmada por medição de retângulo, e o dono do
projeto identificou a raiz de produto por trás dela.** Medi via `getBoundingClientRect()`: o FAB
de Metas (`fixed`, 56×56px, `bottom-[6rem+safe-area]`, `right-4`) ocupa x=248–304/y=548–604 a
320×700px; o card "Metas ativas" ocupa x=16–304/y=545–697. Sobrepõem de verdade (teste de
interseção de retângulo = true). **Achado mais importante: o mesmo par "botão no cabeçalho
(escondido no mobile) + FAB fixo (só no mobile)" existe IDÊNTICO em `GastosPage.tsx`,
`CarteiraPage.tsx` e `MetasPage.tsx`** (mesma classe Tailwind character-by-character nas 3). O
botão do cabeçalho (`hidden sm:inline-flex`) e o FAB (`sm:hidden`) nunca aparecem ao mesmo tempo —
mas o FAB fica sempre visível no mobile, mesmo quando o cabeçalho (que cumpriria o mesmo papel) já
está na tela. **Decisão do dono (2026-07-30):** o FAB deve aparecer só quando o botão de criação do
cabeçalho sai da vista do usuário ao rolar — não antes.

**Achado secundário, não corrigido como fix de layout (é do lote de a11y, tarefa própria):** os seletores de
ícone (`AddContaDialog.tsx:188`, `AddCategoriaDialog.tsx:142`, grid de 8 colunas) rendem botões de
**~28px** a 320px de largura de diálogo — abaixo do alvo de toque confortável (~44px). Não quebra
layout (usa `aspect-square`, encolhe sem overflow), é ergonomia de toque. Corrigido na Tarefa 7
(a11y) trocando pra `grid-cols-6 sm:grid-cols-8`.

**Rotas `/__preview/*` — FORA DO ESCOPO desta fase, documentado como risco residual.** Elas pararam
de mostrar dado mock (os hooks reais foram plugados no Supabase depois que essas rotas foram
criadas) e hoje caem em 401 + estado vazio. É dev-tooling, não afeta produção, e não bloqueia nada
deste plano — decidir o destino delas fica para quando o dono priorizar.

**a11y — medido com o plugin desligado hoje.** Rodei `oxlint --jsx-a11y-plugin src` (o plugin não
está ligado no `.oxlintrc.json`): **41 avisos**. 35 são `prefer-tag-over-role`, quase todos em
componentes de design system customizados (diálogo, radio estilizado, listbox) que não podem virar
tag nativa sem perder o visual — **decisão: desligar essa regra globalmente**, não é "falta
corrigir", é incompatível com o design system por design. Sobram **6 avisos reais**, todos em 3
arquivos, com causa raiz individual (ver Tarefa 7): `IconeSelect.tsx` tem 4 (1 real + 3
falso-positivo de um padrão ARIA correto — ver Tarefa 7), `DesafioMfa.tsx` tem 1 (decisão: manter,
documentar por quê), `AddContaDialog.tsx` tem 1 (limitação de profundidade do linter, fix
defensivo).

---

## File Structure

**Criar:**
- `.github/workflows/ci.yml` — lint + build + teste em todo push/PR.
- `app/src/routes/RouteFallback.tsx` — fallback do `Suspense` das rotas com `lazy()`.
- `app/src/components/ui/BotaoCriarFlutuante.tsx` — FAB compartilhado + hook `useFabAoRolar`.
- `app/playwright.config.ts` — projetos `unit` (Node, o que já existe) e `visual` (Chromium real).
- `app/tests/visual/helpers/mock-rest.ts` — intercepta `**/rest/v1/<tabela>` com fixtures de
  `mock.ts`, reaproveitando a técnica validada na investigação.
- `app/tests/visual/layout-responsivo.spec.ts` — regressão dos 3 bugs de layout consertados aqui.

**Modificar:** `app/tsconfig.app.json`, `app/tsconfig.node.json`, `app/.oxlintrc.json`,
`app/package.json`, `app/src/routes/router.tsx`, `app/src/routes/AppLayout.tsx`,
`app/src/routes/AppShell.tsx`, `app/src/components/charts/{ComparativoCategorias,EvolucaoPatrimonio,FluxoMensal,ProjecaoMeta}.tsx`,
`app/src/features/gastos/pages/GastosPage.tsx`, `app/src/features/carteira/pages/CarteiraPage.tsx`,
`app/src/features/metas/pages/MetasPage.tsx`, `app/src/components/ui/IconeSelect.tsx`,
`app/src/features/auth/pages/DesafioMfa.tsx`,
`app/src/features/ajustes/components/{AddContaDialog,AddCategoriaDialog}.tsx`, `ROADMAP.md`.

---

## Tarefas

Ordem deliberada: strict primeiro (zero risco, medido); os 3 fixes de layout HTML/CSS antes do FAB
(mais simples, desbloqueiam a Tarefa 6); FAB depois (é o mais novo, precisa de componente); infra
de teste visual DEPOIS de já existirem os 3 bugs corrigidos, pra nascer verde; a11y e
code-splitting são independentes, ficam por último; CI fecha, rodando tudo.

### Tarefa 1: TypeScript strict

**Files:** Modify `app/tsconfig.app.json`, `app/tsconfig.node.json`

- [ ] **Passo 1:** em `app/tsconfig.app.json`, dentro de `compilerOptions`, acrescentar
      `"strict": true,` (antes de `"noUnusedLocals"`).
- [ ] **Passo 2:** o mesmo em `app/tsconfig.node.json`.
- [ ] **Passo 3:** `cd app && npm run build` — esperado: verde, **zero erros novos** (medido antes
      de escrever este plano). Se algo aparecer, é porque o código mudou desde 2026-07-30; corrija
      caso a caso — não desligue a flag.
- [ ] **Passo 4:** `npm test` — esperado: os 27 testes da Fase 21 continuam passando (não usam os
      `tsconfig.*.json` do app, mas confirma que nada quebrou).
- [ ] **Passo 5:** commit.

### Tarefa 2: Corrigir o overflow horizontal (1024–1280px)

**Files:** Modify `app/src/routes/AppShell.tsx:124`

- [ ] **Passo 1:** trocar
      `className="flex-1 px-4 pb-[calc(7rem_+_env(safe-area-inset-bottom))] pt-5 sm:px-6 lg:px-10 lg:pb-10 lg:pt-8"`
      por
      `className="min-w-0 flex-1 px-4 pb-[calc(7rem_+_env(safe-area-inset-bottom))] pt-5 sm:px-6 lg:px-10 lg:pb-10 lg:pt-8"`
      no `<main>`.
- [ ] **Passo 2:** `npm run build` (garante que o `tsc`/Vite continuam verdes; isso é CSS, não
      afeta tipos).
- [ ] **Passo 3:** verificação manual — `npm run dev`, abrir `http://localhost:5173/__preview/gastos`
      numa janela de **1024px** de largura (DevTools → responsive mode) e confirmar que não há
      mais scroll horizontal na página inteira (os chips de categoria podem continuar com scroll
      horizontal PRÓPRIO — isso é esperado e correto).
- [ ] **Passo 4:** commit (a regressão automatizada vem na Tarefa 6).

### Tarefa 3: `table-layout: fixed` nas tabelas `sr-only`

**Files:** Modify `app/src/components/charts/ComparativoCategorias.tsx:383`,
`EvolucaoPatrimonio.tsx:297`, `FluxoMensal.tsx:242`, `ProjecaoMeta.tsx:337`

Causa raiz (ver "O que já foi investigado"): tabelas com `table-layout: auto` ignoram um `width`
explícito menor que o conteúdo. `table-layout: fixed` faz a largura especificada valer de verdade.

- [ ] **Passo 1:** em `ComparativoCategorias.tsx:383`, trocar
      ```tsx
      <table className="sr-only" aria-label="Comparativo de gasto por categoria entre períodos">
      ```
      por
      ```tsx
      <table
        className="sr-only"
        style={{ tableLayout: 'fixed' }}
        aria-label="Comparativo de gasto por categoria entre períodos"
      >
      ```
- [ ] **Passo 2:** em `EvolucaoPatrimonio.tsx:297`, trocar
      ```tsx
      <table className="sr-only" aria-label="Evolução do saldo/patrimônio mês a mês">
      ```
      por
      ```tsx
      <table
        className="sr-only"
        style={{ tableLayout: 'fixed' }}
        aria-label="Evolução do saldo/patrimônio mês a mês"
      >
      ```
- [ ] **Passo 3:** em `FluxoMensal.tsx:242`, trocar
      ```tsx
      <table className="sr-only" aria-label="Fluxo mensal de entradas e saídas">
      ```
      por
      ```tsx
      <table
        className="sr-only"
        style={{ tableLayout: 'fixed' }}
        aria-label="Fluxo mensal de entradas e saídas"
      >
      ```
- [ ] **Passo 4:** em `ProjecaoMeta.tsx:337`, trocar
      ```tsx
      <table className="sr-only" aria-label="Evolução do acumulado de aportes da meta">
      ```
      por
      ```tsx
      <table
        className="sr-only"
        style={{ tableLayout: 'fixed' }}
        aria-label="Evolução do acumulado de aportes da meta"
      >
      ```
- [ ] **Passo 5:** `npm run build`.
- [ ] **Passo 6:** verificação manual — `npm run dev`, abrir `/__preview/carteira` numa janela de
      **375px**, DevTools → Elements → selecionar a `<table class="sr-only">` → aba Computed →
      confirmar `width` próximo de 0/1px (não mais ~300px).
- [ ] **Passo 7:** commit.

### Tarefa 4: FAB some quando o botão do cabeçalho está visível, aparece ao rolar

**Files:** Create `app/src/components/ui/BotaoCriarFlutuante.tsx`; Modify
`app/src/features/gastos/pages/GastosPage.tsx`, `app/src/features/carteira/pages/CarteiraPage.tsx`,
`app/src/features/metas/pages/MetasPage.tsx`

**Decisão do dono (2026-07-30):** o FAB é redundante com o botão "criar" do cabeçalho — os dois
nunca aparecem juntos (`hidden sm:inline-flex` vs. `sm:hidden`), mas o FAB fica sempre visível no
mobile mesmo quando o cabeçalho (que cumpre o mesmo papel) está na tela. O FAB deve nascer
escondido e só aparecer quando o usuário rolar o cabeçalho pra fora da vista.

**Interfaces produzidas:**
- `useFabAoRolar<T extends HTMLElement>(): { sentinelaRef: RefObject<T>; visivel: boolean }`
- `BotaoCriarFlutuante({ label, onClick, visivel }: { label: string; onClick: () => void; visivel: boolean })`

- [ ] **Passo 1:** criar `app/src/components/ui/BotaoCriarFlutuante.tsx`:

```tsx
import { useEffect, useRef, useState } from 'react';
import { Plus } from 'lucide-react';

/**
 * Observa uma sentinela (colocada logo após o cabeçalho da página) e diz se ela
 * já saiu da tela. Usado para só mostrar o FAB quando o botão "criar" do
 * cabeçalho (escondido no mobile) não está mais visível — sem isso os dois
 * cumprem o mesmo papel ao mesmo tempo, e o FAB some sempre encostado no topo
 * de qualquer conteúdo que caiba na dobra.
 */
export function useFabAoRolar<T extends HTMLElement>() {
  const sentinelaRef = useRef<T>(null);
  const [visivel, setVisivel] = useState(false);

  useEffect(() => {
    const alvo = sentinelaRef.current;
    if (!alvo) return;
    const observer = new IntersectionObserver(
      ([entrada]) => setVisivel(!entrada.isIntersecting),
      { threshold: 0 },
    );
    observer.observe(alvo);
    return () => observer.disconnect();
  }, []);

  return { sentinelaRef, visivel };
}

export type BotaoCriarFlutuanteProps = {
  label: string;
  onClick: () => void;
  /** Controla show/hide por opacidade — nunca desmonta, pra não perder a transição. */
  visivel: boolean;
};

/**
 * FAB de "criar" — substitui o botão do cabeçalho quando ele sai da vista no
 * mobile (ver `useFabAoRolar`). Some (não desmonta) enquanto o cabeçalho está
 * visível, para não sobrepor conteúdo à toa.
 */
export function BotaoCriarFlutuante({ label, onClick, visivel }: BotaoCriarFlutuanteProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-hidden={!visivel}
      tabIndex={visivel ? 0 : -1}
      className={cn(
        'fixed bottom-[calc(6rem_+_env(safe-area-inset-bottom))] right-4 z-40 flex size-14 items-center justify-center rounded-pill bg-accent-strong text-accent-contrast shadow-accent-glow transition-[transform,filter,opacity] duration-[var(--duration-fast)] ease-glass hover:brightness-110 active:scale-95 focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2 sm:hidden',
        visivel ? 'opacity-100' : 'pointer-events-none opacity-0',
      )}
    >
      <Plus size={26} strokeWidth={2.5} aria-hidden />
    </button>
  );
}
```

      Falta o import de `cn` — adicionar `import { cn } from './utils';` no topo (mesmo padrão dos
      outros arquivos de `components/ui`).

- [ ] **Passo 2:** em `GastosPage.tsx`:
      1. `Plus` continua importado e usado (linhas 286, 355, 395 — botão do cabeçalho e outros
         botões "+" da página; só a linha 442, a do FAB, sai). Acrescentar
         `import { BotaoCriarFlutuante, useFabAoRolar } from '../../../components/ui';`.
      2. Dentro do componente, logo após pegar os outros hooks: `const { sentinelaRef, visivel:
         fabVisivel } = useFabAoRolar<HTMLElement>();`.
      3. No `<header className="flex flex-wrap items-center justify-between gap-4">` (linha 258),
         acrescentar `ref={sentinelaRef}`: `<header ref={sentinelaRef} className="flex flex-wrap
         items-center justify-between gap-4">`. (O próprio cabeçalho é a sentinela — nenhum nó
         novo entra no fluxo do `flex flex-col gap-6` da página, então não sobra espaço extra.)
      4. Substituir o bloco `{/* FAB — mobile */} <button ...>...</button>` (linhas 435–443) por:
         `<BotaoCriarFlutuante label="Adicionar gasto" onClick={() => setDialogAberto(true)} visivel={fabVisivel} />`.
- [ ] **Passo 3:** em `CarteiraPage.tsx`:
      1. `Plus` continua importado e usado (linha 224 — botão do cabeçalho; só a linha 332, a do
         FAB, sai). Acrescentar
         `import { BotaoCriarFlutuante, useFabAoRolar } from '../../../components/ui';`.
      2. Dentro do componente: `const { sentinelaRef, visivel: fabVisivel } =
         useFabAoRolar<HTMLElement>();`.
      3. No `<header className="flex flex-wrap items-center justify-between gap-4">` (linha 196),
         acrescentar `ref={sentinelaRef}`.
      4. Substituir o bloco `{/* FAB — mobile */} <button ...>...</button>` (linhas 325–333) por:
         `<BotaoCriarFlutuante label="Adicionar movimentação" onClick={() => setDialogAberto(true)} visivel={fabVisivel} />`.
- [ ] **Passo 4:** em `MetasPage.tsx`:
      1. `Plus` continua importado e usado (linha 164 — botão do cabeçalho; só a linha 234, a do
         FAB, sai). Acrescentar
         `import { BotaoCriarFlutuante, useFabAoRolar } from '../../../components/ui';`.
      2. Dentro do componente: `const { sentinelaRef, visivel: fabVisivel } =
         useFabAoRolar<HTMLElement>();`.
      3. No `<header className="flex flex-wrap items-center justify-between gap-4">` (linha 153),
         acrescentar `ref={sentinelaRef}`.
      4. Substituir o bloco `{/* FAB — mobile */} <button ...>...</button>` (linhas 227–235) por:
         `<BotaoCriarFlutuante label="Nova meta" onClick={() => setNovaMetaAberta(true)} visivel={fabVisivel} />`.
- [ ] **Passo 5:** exportar os dois novos símbolos em `app/src/components/ui/index.ts`:
      ```ts
      export { BotaoCriarFlutuante, useFabAoRolar } from './BotaoCriarFlutuante';
      export type { BotaoCriarFlutuanteProps } from './BotaoCriarFlutuante';
      ```
- [ ] **Passo 6:** `npm run build` e `npm run lint`.
- [ ] **Passo 7:** verificação manual — `npm run dev`, abrir `/__preview/metas` a 320px: ao carregar
      (topo da página), o FAB **não** deve aparecer; rolar pra baixo até o cabeçalho sumir — o FAB
      deve aparecer com transição suave; rolar de volta ao topo — o FAB some de novo.
- [ ] **Passo 8:** commit.

### Tarefa 5: Ícones de seletor com alvo de toque maior no mobile

**Files:** Modify `app/src/features/ajustes/components/AddContaDialog.tsx:188`,
`app/src/features/ajustes/components/AddCategoriaDialog.tsx:142`

- [ ] **Passo 1:** em `AddContaDialog.tsx:188`, trocar `className="grid grid-cols-8 gap-2"` por
      `className="grid grid-cols-6 gap-2 sm:grid-cols-8"`.
- [ ] **Passo 2:** o mesmo em `AddCategoriaDialog.tsx:142`.
- [ ] **Passo 3:** `npm run build`.
- [ ] **Passo 4:** commit.

### Tarefa 6: Infra de teste visual (Playwright + Chromium) e regressão dos 3 fixes de layout

**Files:** Create `app/playwright.config.ts`, `app/tests/visual/helpers/mock-rest.ts`,
`app/tests/visual/layout-responsivo.spec.ts`; Modify `app/package.json`

**Por quê:** os bugs das Tarefas 2–4 não são detectáveis por `tsc` nem por lint — só aparecem
renderizando de verdade num browser com viewport controlado. Sem um teste que trave isso, um PR
futuro pode reintroduzir o `min-w-0` que falta, ou tirar o `table-layout: fixed`, e ninguém
percebe até o próximo pente-fino manual.

**Interfaces produzidas:**
- `interceptarRest(page: Page, tabela: string, dados: unknown[]): Promise<void>` — registra
  `page.route` para `**/rest/v1/<tabela>*` devolvendo `dados` como JSON.
- `importarMock<T>(page: Page, caminho: string): Promise<T>` — `import()` do módulo `mock.ts` via
  o próprio dev server, dentro do contexto da página.

- [ ] **Passo 1:** criar `app/tests/visual/helpers/mock-rest.ts`:

```ts
import type { Page } from 'playwright/test';

/** Faz a página importar um módulo `mock.ts` do próprio servidor de dev (Vite serve TS transformado). */
export async function importarMock<T>(page: Page, caminhoAbsoluto: string): Promise<T> {
  return page.evaluate(async (mod) => {
    const m = await import(/* @vite-ignore */ mod);
    return m as unknown;
  }, caminhoAbsoluto) as Promise<T>;
}

/** Intercepta `**/rest/v1/<tabela>*` (PostgREST) devolvendo `dados` como o corpo JSON. */
export async function interceptarRest(page: Page, tabela: string, dados: unknown[]): Promise<void> {
  await page.route(`**/rest/v1/${tabela}*`, (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(dados) }),
  );
}

/** scrollWidth do documento excede a largura da janela em mais de 1px? */
export async function temOverflowHorizontal(page: Page): Promise<boolean> {
  return page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
}
```

- [ ] **Passo 2:** criar `app/playwright.config.ts`:

```ts
import { defineConfig, devices } from 'playwright/test';

export default defineConfig({
  testDir: './tests',
  // SEM fullyParallel: o padrão (só arquivos diferentes em paralelo, testes do
  // MESMO arquivo em série) é o que `migration-0017.spec.ts` (Fase 21) já
  // pressupõe — ele guarda estado mutável entre testes e usa
  // `test.describe.configure({ mode: 'serial' })`. Ligar fullyParallel aqui
  // não quebraria isso (o describe serial tem precedência), mas não traz
  // benefício real pra uma suíte deste tamanho e é risco à toa.
  webServer: {
    command: 'npm run dev -- --port 5183 --strictPort',
    url: 'http://localhost:5183',
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
  use: {
    baseURL: 'http://localhost:5183',
  },
  projects: [
    {
      // Os testes puros da Fase 21 (PGlite, funções de lib/) — sem browser.
      name: 'unit',
      testIgnore: /visual[\\/]/,
    },
    {
      // Regressão de layout — precisa de um browser real pra medir scrollWidth/rects.
      name: 'visual',
      testMatch: /visual[\\/].*\.spec\.ts/,
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
```

- [ ] **Passo 3:** criar `app/tests/visual/layout-responsivo.spec.ts`:

```ts
import { test, expect } from 'playwright/test';
import { importarMock, interceptarRest, temOverflowHorizontal } from './helpers/mock-rest';

test.describe('overflow horizontal na faixa da sidebar (Tarefa 2)', () => {
  for (const largura of [1024, 1280]) {
    test(`gastos não estoura a ${largura}px`, async ({ page }) => {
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
      await page.setViewportSize({ width: largura, height: 800 });
      await page.reload({ waitUntil: 'networkidle' });
      expect(await temOverflowHorizontal(page)).toBe(false);
    });
  }
});

test.describe('tabela sr-only não estufa o scroll em telas estreitas (Tarefa 3)', () => {
  test('carteira não estoura a 320px', async ({ page }) => {
    await page.goto('/__preview/carteira');
    const mock = await importarMock<{
      categoriasMock: unknown[];
      contasMock: unknown[];
      transacoesMock: unknown[];
    }>(page, '/src/features/carteira/mock.ts');
    await interceptarRest(page, 'categorias', mock.categoriasMock);
    await interceptarRest(page, 'contas', mock.contasMock);
    await interceptarRest(page, 'transacoes', mock.transacoesMock);
    await page.setViewportSize({ width: 320, height: 700 });
    await page.reload({ waitUntil: 'networkidle' });
    expect(await temOverflowHorizontal(page)).toBe(false);
  });
});

test.describe('FAB não sobrepõe conteúdo em repouso (Tarefa 4)', () => {
  test('metas: FAB começa escondido e aparece só ao rolar', async ({ page }) => {
    await page.goto('/__preview/metas');
    const mock = await importarMock<{ metasMock: unknown[]; aportesMock: unknown[] }>(
      page,
      '/src/features/metas/mock.ts',
    );
    await interceptarRest(page, 'metas', mock.metasMock);
    await interceptarRest(page, 'aportes', mock.aportesMock);
    await page.setViewportSize({ width: 320, height: 700 });
    await page.reload({ waitUntil: 'networkidle' });

    // Seletor por atributo, não por role: `getByRole` exclui elementos
    // `aria-hidden="true"` da árvore de acessibilidade, então não acharia o FAB
    // no estado escondido para checar o próprio atributo. `aria-label` é único
    // pro FAB — o botão do cabeçalho usa texto visível, não aria-label.
    const fab = page.locator('button[aria-label="Nova meta"]');
    await expect(fab).toHaveAttribute('aria-hidden', 'true');

    await page.mouse.wheel(0, 400);
    await page.waitForTimeout(200);
    await expect(fab).toHaveAttribute('aria-hidden', 'false');
  });
});
```

- [ ] **Passo 4:** `npx playwright install chromium` (baixa o browser; só roda uma vez por máquina).
- [ ] **Passo 5:** em `app/package.json`, acrescentar dois scripts de conveniência ao lado de
      `"test"` (útil pra rodar só os visuais durante o desenvolvimento, sem esperar a suíte
      inteira — `npm test` sozinho continua rodando os dois projetos):
      ```json
      "test:unit": "playwright test --project=unit",
      "test:visual": "playwright test --project=visual",
      ```
- [ ] **Passo 6:** `npm test` — esperado: os 27 testes `unit` da Fase 21 continuam passando, mais
      os **4 novos testes `visual`** (2 da faixa 1024/1280 + 1 do sr-only + 1 do FAB), todos verdes.
      Se algum falhar, é sinal de que alguma das Tarefas 2–4 não foi aplicada corretamente — não
      ajuste o teste para acomodar, corrija a página.
- [ ] **Passo 7:** commit (incluir nota no `.gitignore` de `app/` se o Playwright gerar
      `test-results/` fora do já ignorado — conferir, a Fase 21 já ignorou `test-results/`).

### Tarefa 7: Lote de acessibilidade

**Files:** Modify `app/.oxlintrc.json`, `app/src/components/ui/IconeSelect.tsx`,
`app/src/features/auth/pages/DesafioMfa.tsx`,
`app/src/features/ajustes/components/AddContaDialog.tsx`

- [ ] **Passo 1:** em `app/.oxlintrc.json`, ligar o plugin e desligar a regra incompatível com o
      design system customizado:
      ```json
      {
        "$schema": "./node_modules/oxlint/configuration_schema.json",
        "plugins": ["react", "typescript", "oxc", "jsx-a11y"],
        "rules": {
          "react/rules-of-hooks": "error",
          "react/only-export-components": ["warn", { "allowConstantExport": true }],
          "jsx-a11y/prefer-tag-over-role": "off"
        }
      }
      ```
      **Por quê desligar só essa regra:** ela pede pra trocar `role="dialog"`/`role="radio"`/
      `role="listbox"`/`role="progressbar"`/`role="status"`/`role="group"` pelos elementos nativos
      correspondentes (`<dialog>`, `<input type=radio>`, `<datalist>`, `<progress>`, `<output>`,
      `<fieldset>`). Todo o design system deste projeto (glass, cores, animações) é feito em cima
      de `<div>`/`<button>` com `role` — trocar por tag nativa jogaria fora o visual inteiro. É
      incompatibilidade de propósito com o rule, não dívida técnica.
- [ ] **Passo 2:** `IconeSelect.tsx:163` — trocar `aria-invalid` (role `button` não suporta essa
      ARIA prop) por `aria-describedby` apontando pro texto de erro, que já existe visualmente mas
      não estava associado ao controle:
      ```tsx
      // no topo do componente, ao lado de `listaId`:
      const erroId = `${baseId}-erro`;
      ```
      No `<button>` (linha 163), trocar `aria-invalid={Boolean(error) || undefined}` por
      `aria-describedby={error ? erroId : undefined}`.
      No `<span>` de erro (linha 247), adicionar `id={erroId}`:
      ```tsx
      {error ? (
        <span id={erroId} className="text-sm text-negative">{error}</span>
      ) : null}
      ```
- [ ] **Passo 3:** `IconeSelect.tsx` — as 3 restantes (`role="listbox"`/`role="option"` em
      `<ul>`/`<li>`, e o `onClick` sem handler de teclado no `<li>`) são o padrão **ARIA
      Authoring Practices Guide** recomendado para um listbox customizado com navegação por
      `aria-activedescendant` (container `<ul>` tem `tabIndex={-1}` e `onKeyDown`; os `<li>`
      individuais são só alvo de clique do mouse — o teclado nunca foca neles diretamente, navega
      pelo container). Documentar e desligar linha a linha, sem mudar o comportamento. **Nota:** os
      números de linha abaixo são os do arquivo ANTES do Passo 2 (que insere uma linha nova perto
      do topo) — localize pelo trecho de código citado, não só pelo número.
      - No `<ul ref={listaRef} id={listaId} role="listbox" ...>` (linha 199 antes do Passo 2),
        acrescentar um comentário e o disable na linha imediatamente anterior à tag:
        ```tsx
        {/* padrão ARIA APG "listbox" com aria-activedescendant — ul/li com role é o correto aqui */}
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-to-interactive-role
        <ul
        ```
      - No `<li key={opt.value} id={optId(i)} role="option" ... onClick={() => escolher(i)} ...>`
        (linha 217 antes do Passo 2):
        ```tsx
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-to-interactive-role
        // oxlint-disable-next-line jsx-a11y/click-events-have-key-events -- navegação por teclado é no <ul> pai (aria-activedescendant)
        <li
        ```
- [ ] **Passo 4:** `DesafioMfa.tsx:75` — o `autoFocus` no campo de código é intencional (o usuário
      acabou de confirmar login e a tela existe só para digitar o código; focar de cara é o
      comportamento esperado de qualquer app com 2FA). Manter e documentar:
      ```tsx
      {/* autoFocus intencional: tela de passo único, aberta por ação do próprio usuário — não é autofocus de carregamento de página. */}
      // oxlint-disable-next-line jsx-a11y/no-autofocus
      autoFocus
      ```
- [ ] **Passo 5:** `AddContaDialog.tsx:242` — o `<label>` tem texto (`"Incluir no saldo geral"`),
      mas aninhado 2 níveis dentro de `<span>`s, além do alcance de verificação do linter. Fix
      defensivo (nome acessível explícito, robusto a qualquer refatoração futura do texto interno):
      ```tsx
      <label
        aria-label="Incluir no saldo geral"
        className={cn(
      ```
- [ ] **Passo 6:** `npx oxlint --jsx-a11y-plugin src` (ou só `npm run lint`, já que o plugin agora
      está no `.oxlintrc.json`) — esperado: **zero avisos `jsx-a11y`**.
- [ ] **Passo 7:** `npm run build` e `npm test`.
- [ ] **Passo 8:** commit.

### Tarefa 8: Code-splitting por rota

**Files:** Create `app/src/routes/RouteFallback.tsx`; Modify `app/src/routes/router.tsx`,
`app/src/routes/AppLayout.tsx`

**Interfaces produzidas:**
- `RouteFallback(): JSX.Element` — fallback visual do `Suspense`, mesma linguagem visual dos
  skeletons já existentes (`animate-pulse rounded-glass bg-surface`).

- [ ] **Passo 1:** criar `app/src/routes/RouteFallback.tsx`:

```tsx
/**
 * Fallback do `Suspense` enquanto o chunk de uma rota lazy carrega. Reaproveita
 * a mesma linguagem visual dos skeletons de cada página (blocos
 * `animate-pulse`), só que genérico — o chunk normalmente chega rápido
 * (poucos KB, já pré-conectado), então isso raramente fica visível por mais
 * que uma fração de segundo.
 */
export function RouteFallback() {
  return (
    <div className="flex flex-col gap-6" role="status" aria-live="polite">
      <span className="sr-only">Carregando…</span>
      <div className="h-8 w-40 animate-pulse rounded-glass-sm bg-surface" />
      <div className="grid gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-28 animate-pulse rounded-glass bg-surface" />
        ))}
      </div>
      <div className="h-64 animate-pulse rounded-glass bg-surface" />
    </div>
  );
}
```

- [ ] **Passo 2:** em `router.tsx`, trocar os imports eager das 6 telas protegidas por `lazy()`:
      ```tsx
      import { lazy } from 'react';
      // remover: import { GastosPage } from '../features/gastos'; (e as outras 5)
      const GastosPage = lazy(() => import('../features/gastos').then((m) => ({ default: m.GastosPage })));
      const CarteiraPage = lazy(() => import('../features/carteira').then((m) => ({ default: m.CarteiraPage })));
      const MetasPage = lazy(() => import('../features/metas').then((m) => ({ default: m.MetasPage })));
      const AnalisesPage = lazy(() => import('../features/analises').then((m) => ({ default: m.AnalisesPage })));
      const ConsultorPage = lazy(() => import('../features/consultor').then((m) => ({ default: m.ConsultorPage })));
      const AjustesPage = lazy(() => import('../features/ajustes').then((m) => ({ default: m.AjustesPage })));
      ```
      `LoginPage`, `CompartilharPage` e `App` (showcase) continuam eager — são pequenas ou de
      primeira tela, não vale a pena fragmentar.
- [ ] **Passo 3:** como as rotas de preview (`/__preview/*`) renderizam essas mesmas páginas FORA
      do `AppLayout`, cada uma delas precisa do próprio `<Suspense>` — senão a suspensão do
      `lazy()` não tem quem capturar, e a rota quebra. Envolver cada elemento de preview:
      ```tsx
      import { Suspense } from 'react';
      import { RouteFallback } from './RouteFallback';
      // ...
      {
        path: paths.previewGastos,
        element: (
          <AppShell>
            <Suspense fallback={<RouteFallback />}>
              <GastosPage />
            </Suspense>
          </AppShell>
        ),
      },
      ```
      Repetir para `previewCarteira`, `previewMetas`, `previewAnalises`.
- [ ] **Passo 4:** em `AppLayout.tsx`, envolver o `<Outlet />` (que é onde as 6 rotas protegidas
      renderizam) em UM ÚNICO `<Suspense>` — cobre todas de uma vez, não precisa repetir por rota:
      ```tsx
      import { Suspense } from 'react';
      import { RouteFallback } from './RouteFallback';
      // ...
      return (
        <AppShell>
          <Suspense fallback={<RouteFallback />}>
            <Outlet />
          </Suspense>
          <InstallPrompt />
        </AppShell>
      );
      ```
- [ ] **Passo 5:** `npm run build` — conferir no output que agora existem MÚLTIPLOS arquivos
      `dist/assets/*.js` (um por rota lazy) em vez do bundle único de 1,16 MB. O chunk principal
      (`index-*.js`) deve cair bem abaixo de 500 KB.
- [ ] **Passo 6:** `npm test` (os 4 testes visuais da Tarefa 6 continuam passando — eles esperam
      `networkidle`, então o carregamento assíncrono do chunk não deveria quebrar as asserções; se
      quebrar, aumentar o timeout do `waitForTimeout` depois do `reload`).
- [ ] **Passo 7:** verificação manual — `npm run dev`, abrir o DevTools → Network, navegar entre
      abas e confirmar que cada uma dispara o carregamento de um chunk JS novo só na primeira vez
      que é visitada.
- [ ] **Passo 8:** commit.

### Tarefa 9: CI

**Files:** Create `.github/workflows/ci.yml`

- [ ] **Passo 1:** criar `.github/workflows/ci.yml`:

```yaml
name: CI

on:
  push:
    branches: [master]
  pull_request:
    branches: [master]

jobs:
  qualidade:
    runs-on: ubuntu-latest
    defaults:
      run:
        working-directory: app
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
          cache-dependency-path: app/package-lock.json

      - name: Instalar dependências
        run: npm ci

      - name: Lint
        run: npm run lint

      - name: Build (inclui check:csp e tsc -b)
        run: npm run build
        env:
          VITE_SUPABASE_URL: https://ngqebrprfnxbkrcbptns.supabase.co
          VITE_SUPABASE_ANON_KEY: ${{ secrets.VITE_SUPABASE_ANON_KEY }}

      - name: Instalar Chromium (Playwright)
        run: npx playwright install --with-deps chromium

      - name: Testes (unit + visual)
        run: npm test
```

      **Nota sobre os secrets:** `VITE_SUPABASE_URL` não é segredo (já está em `vercel.json`/CSP,
      versionado); `VITE_SUPABASE_ANON_KEY` é a anon key pública (protegida por RLS, não por
      sigilo) — mesmo assim, guardá-la em **GitHub Actions secret** (`Settings → Secrets and
      variables → Actions`) em vez de hardcodar no workflow é a prática padrão e evita qualquer
      necessidade de decidir de novo se algum dia ela virar mais sensível. **Ação do dono:**
      cadastrar `VITE_SUPABASE_ANON_KEY` nos secrets do repo antes deste workflow rodar pela
      primeira vez (valor está em `credenciais-supabase.secret.txt`, git-ignored).
- [ ] **Passo 2:** commit e push — conferir na aba **Actions** do GitHub que o job roda e fecha
      verde.
- [ ] **Passo 3:** atualizar `ROADMAP.md` — Fase 22 ⏳ → ✅, registrar os 3 achados de
      responsividade (não estavam no escopo original do item do ROADMAP) e a extração do
      `BotaoCriarFlutuante`.
- [ ] **Passo 4:** commit e push.

---

## Riscos residuais conhecidos

- **Rotas `/__preview/*` continuam obsoletas** (não mostram mais dado mock, caem em 401 + estado
  vazio) — fora do escopo desta fase, ver "O que já foi investigado". O `mock-rest.ts` da Tarefa 6
  contorna isso via interceptação de rede só para o teste; não conserta a experiência de quem abrir
  essas rotas manualmente no navegador.
- **`AjustesPage` e `ConsultorPage` não foram varridas visualmente** (não têm rota de preview nem
  `mock.ts`, e simular sessão + MFA só para QA visual não valeu o esforço nesta investigação). A
  revisão de código não achou largura fixa em pixel que quebraria layout, mas não houve
  confirmação por screenshot como as outras 4 telas.
- **A regressão visual da Tarefa 6 cobre só os 3 bugs desta fase** (overflow 1024/1280, tabela
  `sr-only`, FAB) — não é uma suíte de regressão visual genérica (sem golden-image/snapshot). Um
  bug novo de responsividade não detectado aqui não vai pegar nenhum teste existente.
- **CI usa a anon key de produção real** (só ela, protegida por RLS) para o `check-csp-host.mjs`
  conferir o host — não há chamada de rede de verdade no build/lint; os testes visuais usam
  interceptação (`page.route`), nunca tocam o Supabase real.
