# Fase Empresa 3 — Identidade e Completude · Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Aplicar a identidade visual do protótipo v4 ao Volt Empresa real e fechar as lacunas funcionais aprovadas (fusão de abas, seletor de mês, Ctrl+K, editar pendente/tipo, Sair).

**Architecture:** Tudo escopado à porta empresa via a classe `.tema-empresa` (já existente) e componentes novos em `app/src/features/empresa/`; gráficos em SVG próprio, sem lib; estado de mês num contexto do shell. O app Pessoal não muda 1px de comportamento visual.

**Tech Stack:** React 19 + TS strict, Tailwind v4 (tokens via CSS vars), lucide-react, Playwright (projetos `unit`/`visual`/`visual-empresa`), Supabase (NENHUMA mudança de banco nesta fase).

**Spec:** `docs/superpowers/specs/2026-08-24-empresa3-identidade-e-completude-design.md` — decisões do dono de 24/08 estão lá; em conflito, o spec vence.

**Referência visual normativa:** `.superpowers/brainstorm/prototipo-funcional/index.html` (protótipo v4, nota 10/10 do dono). Copiar valores e comportamentos DE LÁ, não inventar.

## Global Constraints

- **Modelo:** implementadores e revisores em **Sonnet** (dono autorizou 24/08; declarar o modelo em todo despacho). **1 rodada de revisão por task; re-revisão SÓ nas Tasks 4 e 10.**
- **Portão por ONDA, não por task** (ver "Portões" no fim). Task individual roda só lint + os arquivos de teste que ela tocou.
- Copy em pt-BR com acentos corretos; código/identificadores como o repo já faz.
- Cores SEMPRE via tokens (`var(--...)` / classes `bg-surface`, `text-accent`...). Nenhum hex solto em componente.
- `cn()` NÃO usa tailwind-merge — classe da base vence a passada (armadilha conhecida).
- Dinheiro soma em **centavos inteiros** (`Math.round(v*100)`), regra do projeto.
- Ícones: **lucide-react** (já instalado). Sem emoji em UI.
- `prefers-reduced-motion` respeitado em TODA animação nova, com fallback estático.
- **PROIBIDO:** push/merge em master, aplicar migration, tocar `supabase/` — fora desta fase.
- **PROIBIDO:** `sed -i` em arquivo CRLF (converte o arquivo inteiro); docs se editam com python modo binário.
- Portas 5183/5184 são do Playwright — fechar dev servers antes de suíte visual; suíte `visual` roda ISOLADA e, em falha, re-rodar `--workers=1` antes de reportar (flakies conhecidos: `mare.spec.ts:279/:305`, `nota-fiscal.spec.ts:188`).
- Baselines a bater no fim: `unit ≥ 571` · `visual 206+2 skipped` · `visual-empresa ≥ 80` (contagens de specs de empresa VÃO mudar com a fusão — a task que muda atualiza) · `lint` 0 erro / ≤36 warnings · `build` limpo.
- Agentes rodam em PRIMEIRO PLANO e commitam em etapas.

## Estrutura de arquivos da fase

```
app/src/
  index.css                                  [M] tokens v4 em .tema-empresa
  lib/format.ts                              [M] periodoDoMes()
  lib/agregacao.ts                           [M] serieMensal()
  lib/filtroTransacoes.ts                    [M] ordem?: 'asc'|'desc'
  lib/services/transacoes.ts                 [M] order pela ordem
  features/empresa/
    AppShellEmpresa.tsx                      [M] ITENS 7, topbar, provedores
    MesAtivoEmpresa.tsx                      [C] contexto do mês
    components/
      TopbarEmpresa.tsx                      [C] saudação/mês/busca/avatar
      MenuAvatar.tsx                         [C] menu com Sair
      ToggleTemaEmpresa.tsx                  [C] tema + transição circular
      PaletaComandos.tsx                     [C] Ctrl+K
      graficos/RioFluxo.tsx                  [C] butterfly do fluxo
      graficos/CascataDre.tsx                [C] waterfall da DRE
      graficos/AgendaVencimentos.tsx         [C] agenda com espinha
      graficos/FitaCaixa.tsx                 [C] fita de registradora
      OrcadoXRealizado.tsx                   [M] barras-bala
      ListaDeLancamentos.tsx                 [M] sinal/cor/ícone/dia
    pages/
      PendenciasPage.tsx                     [C] absorve Titulos+Conferencia
      TitulosPage.tsx, ConferenciaPage.tsx   [D] apagadas na Task 4
      PainelPage.tsx                         [M] dashboard do protótipo
      DrePage.tsx, OrcamentoPage.tsx,
      LancamentosPage.tsx                    [M] mês ativo + reskin
  features/gastos/
    AddGastoDialog.tsx                       [M] editar tipo/pendente
    useGastosData.ts                         [M] PATCH com tipo/efetivada
    components/ListaGastos.tsx               [M] exporta agruparPorDia
  routes/paths.ts, routes/router.tsx         [M] pendencias + redirects
```

---

# ONDA A — Fundações

### Task 1: Tokens v4 e fontes

**Files:**
- Modify: `app/src/index.css` (bloco `.tema-empresa` e `.dark .tema-empresa`, semeados em 24/08 — localizar por `grep -n "tema-empresa" app/src/index.css`)
- Modify: onde o Inter é carregado (descobrir no Step 1)

**Interfaces:**
- Produces: tokens `--bg-base --glass-bg --glass-bg-strong --glass-bg-hover --glass-border --text-primary/-secondary/-muted --accent/-strong/-soft --positive/-soft --negative/-soft` com os valores v4 dentro de `.tema-empresa`; tokens NOVOS globais `--alerta`, `--alerta-soft` (âmbar) + ponte `@theme` `--color-alerta`, `--color-alerta-soft`; fontes `Sora` e `JetBrains Mono` disponíveis; utilitários `font-numero` (Sora) e `font-dado` (JetBrains Mono) na ponte `@theme` (`--font-numero`, `--font-dado`).

- [ ] **Step 1: Descobrir o mecanismo de fontes.** `grep -rn "Inter" app/index.html app/src/main.tsx app/src/index.css | head`. Se for `@fontsource`, `npm i @fontsource/sora @fontsource/jetbrains-mono` e importar os pesos 600/700 (Sora) e 500/700 (Mono) no MESMO lugar do Inter. Se for `<link>` no `index.html`, acrescentar as famílias ao MESMO link. `npm run build` precisa passar (o `check:csp` acusa host novo — se acusar, usar o caminho @fontsource).
- [ ] **Step 2: Substituir os valores do bloco `.tema-empresa`** pelos do protótipo (abrir `.superpowers/brainstorm/prototipo-funcional/index.html`, bloco `:root` = claro e `html.dark` = escuro). Mapeamento: `--canvas→--bg-base` (e simplificar `--bg-canvas` para gradiente com indigo/pink/amber do protótipo), `--surface→--glass-bg` (claro: `#ffffff` sólido; strong `#ffffff`; hover `#f7f5fd`), `--border→--glass-border` (`rgb(20 18 31 / 0.07)`), `--ink*→--text-*`, `--indigo*→--accent*`, `--green→--positive` `#0e8a55`, `--red→--negative` `#c22a45`. Escuro idem com os valores `html.dark` do protótipo. Acrescentar dentro dos dois blocos: `--radius-glass: 24px` NÃO existe? conferir o nome real do token de raio na ponte (`grep -n "radius" app/src/index.css`) e sobrescrever o token certo para 24px só no `.tema-empresa`.
- [ ] **Step 3: Tokens novos globais.** No `:root` base: `--alerta: #e79a1f; --alerta-soft: rgb(240 167 59 / 0.16);` no `.dark`: `--alerta: #f0b254; --alerta-soft: rgb(240 167 59 / 0.14);`. Na ponte `@theme`: `--color-alerta: var(--alerta); --color-alerta-soft: var(--alerta-soft); --font-numero: 'Sora', var(--font-sans); --font-dado: 'JetBrains Mono', ui-monospace, monospace;`.
- [ ] **Step 4:** `npm run lint && npm run build` verdes. Abrir `http://localhost:5184` (modo empresa) e conferir a olho: canvas lavanda, cartões brancos, ThemeToggle alterna. Fechar o server.
- [ ] **Step 5: Commit** `feat(empresa): tokens v4 da identidade nova em .tema-empresa`

### Task 2: Contexto de mês, topbar, menu do avatar e toggle de tema

**Files:**
- Modify: `app/src/lib/format.ts` (`periodoDoMesCorrente` em ~:195-207)
- Create: `app/src/features/empresa/MesAtivoEmpresa.tsx`
- Create: `app/src/features/empresa/components/TopbarEmpresa.tsx`
- Create: `app/src/features/empresa/components/MenuAvatar.tsx`
- Create: `app/src/features/empresa/components/ToggleTemaEmpresa.tsx`
- Modify: `app/src/features/empresa/AppShellEmpresa.tsx` (envolver `<main>` com provedor + topbar; trocar ThemeToggle do rodapé do nav pelo ToggleTemaEmpresa)
- Test: junto do teste que já cobre `periodoDoMesCorrente` (`grep -rln "periodoDoMesCorrente" app --include=*.spec.*`; se não houver, criar `app/src/lib/format.spec.ts` no padrão dos specs de `lib/`)

**Interfaces:**
- Produces:
  ```ts
  // lib/format.ts — a atual periodoDoMesCorrente() passa a delegar
  export function periodoDoMes(ano: number, mes: number): { dataInicio: string; dataFim: string; rotulo: string }
  // MesAtivoEmpresa.tsx
  export function ProvedorMesAtivo({ children }: { children: ReactNode }): JSX.Element
  export function useMesAtivo(): {
    ano: number; mes: number;               // mes 1-12
    periodo: { dataInicio: string; dataFim: string; rotulo: string };
    mesReferencia: string;                  // 'AAAA-MM'
    ehMesCorrente: boolean;
    anterior(): void; proximo(): void;      // proximo é no-op no mês corrente
  }
  // ToggleTemaEmpresa.tsx
  export function alternarTemaCircular(x: number, y: number): void  // usada pela Task 11
  ```

- [ ] **Step 1: teste de `periodoDoMes`** — casos: (2026, 8) → `dataInicio '2026-08-01'`, `dataFim '2026-08-31'`, rótulo contendo "agosto"; (2024, 2) → `'2024-02-29'` (bissexto); (2026, 12) → `'2026-12-31'`. Rodar, FAIL.
- [ ] **Step 2:** implementar `periodoDoMes` extraindo o corpo de `periodoDoMesCorrente` (mesmas chaves de retorno — `PainelPage` destrutura `dataInicio, dataFim, rotulo`); `periodoDoMesCorrente()` vira `periodoDoMes(hoje.getFullYear(), hoje.getMonth()+1)`. Testes PASS; suite `unit` do arquivo verde.
- [ ] **Step 3: `MesAtivoEmpresa.tsx`** — `useState({ano, mes})` iniciando no corrente; `anterior/proximo` com clamp no corrente; deriva `periodo` via `periodoDoMes`, `mesReferencia` = `` `${ano}-${String(mes).padStart(2,'0')}` ``. Context + hook com erro claro se usado fora do provedor (mesmo padrão de `useEspacoAtivo` em `lib/espacoAtivoContexto.ts`).
- [ ] **Step 4: `MenuAvatar.tsx`** — botão redondo (gradiente `linear-gradient(135deg, var(--accent), #e14f9a)`) com menu `role="menu"` no clique (e abre também em `onMouseEnter`, fecha em `mouseleave` com atraso de 300ms): item único **"Sair"** com ícone `LogOut`, chamando o hook de sair do projeto (`grep -rn "useSair" app/src/lib` — importar de onde `ProtectedRoute.tsx` importa). Esc fecha, foco visível. Estrutura de lista pronta para itens futuros (array `ITENS_MENU`).
- [ ] **Step 5: `ToggleTemaEmpresa.tsx`** — usa `useTheme()` (exportado de `components/ui`); visual pill sol/lua do protótipo; `alternarTemaCircular(x,y)`: se `document.startViewTransition` não existir ou reduced-motion, só alterna; senão anima `clipPath: circle()` no `::view-transition-new(root)` (copiar a função `flipTheme` do protótipo, adaptada ao `useTheme`). O CSS `::view-transition-old(root), ::view-transition-new(root) { animation: none; }` entra em `index.css` DENTRO de um comentário identificando a fase. O `ThemeToggle` compartilhado NÃO muda.
- [ ] **Step 6: `TopbarEmpresa.tsx`** — props `{ nomeEmpresa: string; aoBuscar?: () => void }`. Saudação por horário (Bom dia/Boa tarde/Boa noite + ícone `Sunrise/Sun/MoonStar`), nome da empresa embaixo; seletor `‹ {rotulo} ›` via `useMesAtivo` (botões `ChevronLeft/Right`, `proximo` desabilitado quando `ehMesCorrente`); botão de busca (só renderiza se `aoBuscar` veio — a Task 11 liga) com `kbd Ctrl K`; `MenuAvatar` à direita. Alturas/estilos do protótipo (`.topbar`, `.mes-nav`, `.searchbtn`).
- [ ] **Step 7: `AppShellEmpresa.tsx`** — envolver o conteúdo com `<ProvedorMesAtivo>`; renderizar `<TopbarEmpresa nomeEmpresa={empresaDoUsuario?.nome ?? ''}/>` no topo do `<main>` (apenas no ramo em que o app está funcionando — mesmo ramo do `<Outlet/>` com espaço resolvido); trocar o `<ThemeToggle/>` do rodapé do nav por `<ToggleTemaEmpresa/>`.
- [ ] **Step 8:** `npm run lint`; rodar os specs visuais que citam a casca (`grep -rln "nav-empresa\|VOLT" app/tests | head`) e ajustar o que a topbar quebrou NESTES arquivos apenas.
- [ ] **Step 9: Commit** `feat(empresa): topbar com mês ativo, menu do avatar com Sair e tema circular`

**PORTÃO DA ONDA A** (executor da Task 2 roda ao final): `npm run lint && npm run build && npm test -- --project=unit && npm test -- --project=visual-empresa`. Corrigir em lote as expectativas visuais quebradas pela topbar antes de declarar a onda fechada.

---

# ONDA B — Estrutura

### Task 3: Lista rica e PendenciasPage

**Files:**
- Modify: `app/src/features/gastos/components/ListaGastos.tsx` (exportar `agruparPorDia`, hoje função de módulo em ~:14)
- Modify: `app/src/features/empresa/components/ListaDeLancamentos.tsx` (props em :12-18; render do valor em ~:69)
- Modify: `app/src/lib/filtroTransacoes.ts` + `app/src/lib/services/transacoes.ts` (`.order('data', { ascending: false })` em :15)
- Create: `app/src/features/empresa/pages/PendenciasPage.tsx`
- Test: spec visual novo `app/tests/visual-empresa/pendencias.spec.ts` (padrão dos vizinhos — copiar a estrutura de mock de rede de um spec existente da pasta)

**Interfaces:**
- Consumes: `useMesAtivo` (Task 2) — **não usa**: pendência não filtra por mês (é atemporal), deixar comentário dizendo isso.
- Produces: `PendenciasPage` com sub-aba controlada por `?aba=pagar|receber|conferir` (default `pagar`); `FiltroTransacoes.ordem?: 'asc'|'desc'` (default `desc` — preserva o Pessoal).

- [ ] **Step 1:** `ordem` no filtro: tipo em `filtroTransacoes.ts`; em `services/transacoes.ts` `.order('data', { ascending: filtro.ordem === 'asc' })`. Conferir com `grep -rn "listarTransacoes\|useTransacoes(" app/src --include=*.ts*` que nenhum chamador quebra (parâmetro novo é opcional).
- [ ] **Step 2:** enriquecer `ListaDeLancamentos`: sinal e cor (`t.tipo === 'entrada' ? '+' : '−'`, `text-positive`/`text-negative`), ícone+cor da categoria (mesmo lookup que `ListaGastos` faz — copiar o trecho), agrupamento por dia via `agruparPorDia` importado, valores com `font-dado`. Não mudar a API das props (as 4 telas atuais continuam passando o mesmo).
- [ ] **Step 3: `PendenciasPage`** — usar o MESMO componente de sub-abas da Hierarquia (ver import em `HierarquiaPage.tsx:131`); ler/escrever `?aba=` com `useSearchParams`. Cabeçalho: 3 totalizadores (a pagar = soma pendentes saída; a receber = soma pendentes entrada; líquido = diferença, verde/vermelho) no estilo `.vt` do protótipo. Corpo por sub-aba: `ListaDeLancamentos` com `filtro={{ tipo:'saida', efetivada:false, ordem:'asc' }}` / `{{ tipo:'entrada', efetivada:false, ordem:'asc' }}` / `{{ efetivada:false, ordem:'asc' }}`, e em TODAS a `acao` Conferir (copiar de `ConferenciaPage.tsx:31-36`: `atualizar.mutate({ id: t.id, alteracoes: { efetivada: true } })`). Eyebrow do cartão: `12.1–12.4 · pendências`. Textos de vazio: reaproveitar os de `TitulosPage.tsx`/`ConferenciaPage.tsx` por sub-aba.
- [ ] **Step 4: montar a rota mínima** (senão o spec do Step 5 não tem onde navegar): `paths.empresaPendencias = '/empresa/pendencias'` em `paths.ts` e a rota lazy no `router.tsx`, ao lado das irmãs de empresa. As rotas antigas ficam DE PÉ por enquanto — a Task 4 é quem as troca por redirects.
- [ ] **Step 5:** spec visual: as 3 sub-abas renderizam, totalizadores somam certo com o mock, "Conferir" dispara PATCH `efetivada:true` (assert no corpo da rota interceptada), ordem ascendente por data. Rodar só este spec: PASS.
- [ ] **Step 6: Commit** `feat(empresa): PendenciasPage com sub-abas e lista rica`

### Task 4: Rotas, redirects e navegação de 7 ⚠️ re-revisão obrigatória

**Files:**
- Modify: `app/src/routes/paths.ts` (+`empresaPendencias`), `app/src/routes/router.tsx` (rotas de empresa em ~:505-513)
- Delete: `app/src/features/empresa/pages/TitulosPage.tsx`, `ConferenciaPage.tsx`
- Modify: `app/src/features/empresa/AppShellEmpresa.tsx` (ITENS :41-51)
- Modify: specs que asseguram a nav (levantar no Step 3)

- [ ] **Step 1:** a rota de Pendências já existe (Task 3, Step 4). Trocar as 3 rotas antigas por `<Navigate to={paths.empresaPendencias + '?aba=pagar'} replace />` (e `receber`/`conferir` respectivamente) — nas DUAS árvores (protegida e `__preview`, se existirem lá: `grep -n "TitulosPage\|ConferenciaPage" app/src/routes/router.tsx`).
- [ ] **Step 2:** ITENS do `AppShellEmpresa`: remover A pagar/A receber/Conferência; incluir `{ para: paths.empresaPendencias, rotulo: 'Pendências', Icone: Hourglass }` entre Lançamentos e DRE. Apagar as 2 páginas antigas e todo import morto (`npm run build` acusa sobras).
- [ ] **Step 3: lote de specs da nav** — `grep -rn "toHaveCount(9)\|toHaveCount(8)\|A pagar\|A receber\|Conferência" app/tests --include=*.spec.ts -l` e corrigir cada um para a nav de 7 e para as rotas novas (deep link antigo deve aterrissar na sub-aba certa — cobrir com 1 assert de redirect).
- [ ] **Step 4:** `npm test -- --project=visual-empresa` inteiro: verde (contagem nova anotada no relatório da task).
- [ ] **Step 5: Commit** `feat(empresa): navegação de 7 abas — Pendências absorve pagar/receber/conferência`

### Task 5: Mês ativo nas 4 telas

**Files:**
- Modify: `PainelPage.tsx` (:73-77), `DrePage.tsx` (:77-78), `LancamentosPage.tsx` (:81-84), `OrcamentoPage.tsx` (:23)

- [ ] **Step 1:** nas 4, trocar `useMemo(periodoDoMesCorrente, [])` por `const { periodo } = useMesAtivo()` (destruturar as mesmas chaves); em `OrcamentoPage`, `mesReferencia` vem de `useMesAtivo().mesReferencia`. Remover imports mortos.
- [ ] **Step 2:** conferir a reatividade: trocar o mês na topbar ao vivo (dev server) atualiza as 4 telas. Specs visuais dessas telas: ajustar apenas se algum mockar o relógio/mês fixo (grep `periodoDoMesCorrente` em tests).
- [ ] **Step 3: Commit** `feat(empresa): as 4 telas de período seguem o mês ativo da topbar`

**PORTÃO DA ONDA B**: mesmo comando da Onda A + lote visual.

---

# ONDA C — Dashboard do Painel

### Task 6: `serieMensal` e RioFluxo

**Files:**
- Modify: `app/src/lib/agregacao.ts` · Test: no spec de agregação existente (`grep -rln "agregarPorCategoria" app --include=*.spec.*`)
- Create: `app/src/features/empresa/components/graficos/RioFluxo.tsx`

**Interfaces:**
- Produces:
  ```ts
  export interface PontoMensal { mesRef: string; rotulo: string; entradas: number; saidas: number }
  export function serieMensal(
    transacoes: ReadonlyArray<{ data: string; valor: number; tipo: 'entrada' | 'saida' }>,
    fim: { ano: number; mes: number }, meses?: number /* default 6 */
  ): PontoMensal[]
  // RioFluxo
  export function RioFluxo({ serie }: { serie: PontoMensal[] }): JSX.Element
  ```

- [ ] **Step 1: testes de `serieMensal`** (FAIL primeiro): janela de 6 meses termina em `fim` e vem em ordem cronológica; transação fora da janela é ignorada; soma em centavos (caso `0.1+0.2`); mês sem transação vem zerado; rótulo tipo `ago`.
- [ ] **Step 2:** implementar (agrupar por `t.data.slice(0,7)`, acumular em centavos, dividir no fim). PASS.
- [ ] **Step 3: `RioFluxo`** — portar o SVG do protótipo (função `desenharRio` de `.superpowers/brainstorm/prototipo-funcional/index.html`) para React: paths suavizados, hachura via `<pattern>`, gridlines com escala calculada do máximo da série, linha do saldo pontilhada com halo, tooltip em estado local (cartão claro com os 3 valores em `formatBRL`), correnteza com `<animateMotion>` APENAS se `!matchMedia('(prefers-reduced-motion: reduce)').matches`. Sem lib. `role="img"` + `aria-label` descritivo.
- [ ] **Step 4:** `npm run lint && npm run build`; commit `feat(empresa): serieMensal e o gráfico-rio do fluxo de caixa`

### Task 7: PainelPage vira o dashboard

**Files:**
- Modify: `app/src/features/empresa/pages/PainelPage.tsx` (reescrita)
- Create: `graficos/AgendaVencimentos.tsx`, `graficos/FitaCaixa.tsx`
- Modify: specs visuais do painel (`grep -rln "painel" app/tests/visual-empresa* app/tests --include=*.spec.ts`)

**Interfaces:**
- Consumes: `useMesAtivo`, `serieMensal`, `RioFluxo`, `useTransacoes`, `useInsightProativo` (ler assinatura no cabeçalho de `app/src/features/consultor/useInsightProativo.ts` antes de usar), `paths.empresaConsultor`, `paths.empresaPendencias`.

- [ ] **Step 1: dados** — além das queries atuais, janela de 6 meses: `useTransacoes({ dataInicio: <primeiro dia de (mês ativo − 5)>, dataFim: periodo.dataFim })` (calcular com `periodoDoMes`); `serie = serieMensal(janela, {ano, mes})`. Pendentes: as duas queries `efetivada:false` que já existem (:76-77).
- [ ] **Step 2: layout do protótipo** — hero (número-manchete = saldo do mês ativo com contagem animada via `requestAnimationFrame`, gated por reduced-motion; mini-stats entradas/saídas com ícone em círculo soft) + `RioFluxo` ao lado; embaixo `AgendaVencimentos` e card do Consultor (insight do `useInsightProativo` + 2 chips que `navigate(paths.empresaConsultor)`; se o hook não tiver insight, card mostra convite "Pergunte ao Consultor"); `FitaCaixa` na base. Eyebrows: `12.5 · fluxo de caixa`, `12.1–12.3 · vencimentos`, `1.5 · consultor`, `13.1 · lançamentos`. Cartões `GlassCard` (os tokens novos já o vestem).
- [ ] **Step 3: `AgendaVencimentos`** — recebe `titulos: Transacao[]` (pendentes das duas queries, merge ordenado por `data` asc): espinha vertical, ponto por tipo (accent p/ entrada, negative p/ saída), nome, `data` formatada (`toLocaleDateString('pt-BR', { weekday:'short', day:'numeric', month:'short' })`), selo `em Xd` (âmbar se ≤5; **"venceu há Xd" em negative se negativo**), valor assinado `font-dado`. Clique na linha → `navigate(paths.empresaPendencias + '?aba=' + (entrada?'receber':'pagar'))`. Vazio: "Nenhum título em aberto."
- [ ] **Step 4: `FitaCaixa`** — últimos 8 lançamentos da janela (ordem `criado_em` desc): faixa horizontal `font-dado` com separadores tracejados, selo `pendente` âmbar quando `!efetivada`, marquee CSS pausável no hover; com reduced-motion vira `overflow-x:auto` estático (padrão do protótipo). Tesourinha `Scissors` na borda.
- [ ] **Step 5:** atualizar os specs visuais do painel para o novo conteúdo (asserts semânticos: saldo pelo `formatBRL` do mock, presença da agenda/fita por `role`/texto, NÃO por classe). Rodar esses arquivos: PASS.
- [ ] **Step 6: Commit** `feat(empresa): Painel vira o dashboard — rio, agenda, fita e consultor`

**PORTÃO DA ONDA C**: idem A + lote.

---

# ONDA D — DRE, Orçamento, edição

### Task 8: Cascata na DRE

**Files:** Create `graficos/CascataDre.tsx` · Modify `DrePage.tsx` · specs da DRE (grep "dre" em tests)

- [ ] **Step 1: `CascataDre({ receita, despesa }: { receita: number; despesa: number })`** — ⚠️ o modelo real só tem `receita`/`despesa` (sem "custos"): a cascata tem **3 degraus** — Receita → Despesas → Resultado — adaptação honesta registrada em comentário. SVG com eixo (gridlines 0/½/máx), degraus ligados por fio tracejado, valor `font-dado` sobre cada barra, tooltip por degrau (valor + % da receita), animação de subida com reduced-motion off. Cores: receita accent, despesas negative-soft/negative, resultado positive (negative se prejuízo — cobrir os dois casos).
- [ ] **Step 2:** `DrePage`: cascata no topo (dados dos 3 cartões que a página já calcula), rodapé "Margem líquida X% " (saldo/receita; receita 0 → "—"), tabela por categoria continua abaixo. Eyebrow `2.3 · dre gerencial`.
- [ ] **Step 3:** ajustar specs da DRE; rodar; commit `feat(empresa): cascata na DRE com margem`

### Task 9: Barras-bala no Orçamento

**Files:** Modify `OrcadoXRealizado.tsx` (render das linhas; agregação e CRUD INTACTOS — a soma foi decisão do dono na Task 19, não tocar) · specs de orçamento

- [ ] **Step 1:** cada centro vira o bloco do protótipo: cabeçalho nome + `R$ gasto de R$ limite` (`font-dado`); barra com preenchimento `%` (accent-soft <75, alerta-soft 75–100, hachura vermelha `repeating-linear-gradient` >100); frase-lógica embaixo: `X% usado — faltam R$ Y para o teto` / `estourou em R$ Z (X%)`. Rodapé: `N de M centros dentro do orçado`. Rótulo do nulo continua **"Sem centro definido"** (decisão da Task 19).
- [ ] **Step 2:** specs de orçamento ajustados; rodar; commit `feat(empresa): orçado × realizado em barras-bala com frases-lógica`

### Task 10: Editar pendente e tipo ⚠️ re-revisão obrigatória

**Files:** Modify `AddGastoDialog.tsx` (:114-230, :257+, :325+) · `useGastosData.ts` (`editarGasto` ~:199) · testes que travam o corpo do PATCH (levantar no Step 1)

- [ ] **Step 1:** levantar as travas atuais: `grep -rn "editando\|efetivada\|tipo" app/src/features/gastos/useGastosData.ts | head -30` e `grep -rln "editarGasto" app --include=*.spec.*`. Ler os asserts sobre o corpo do PATCH.
- [ ] **Step 2 (teste primeiro):** atualizar/criar teste: editar com `{ tipo:'entrada', pendente:true }` gera PATCH contendo `tipo:'entrada'` e `efetivada:false`; editar SEM tocar nos campos não os envia (não sobrescrever à toa). FAIL.
- [ ] **Step 3:** `AddGastoDialog`: remover os guards `!editando` do seletor de tipo e do checkbox (mantêm o guard `permitirEscolherTipo`/`permitirPendente` — o Pessoal não passa essas props e fica intacto); no efeito de edição (~:158-165), inicializar `setPendente(!registroEmEdicao.efetivada)`; no payload, `...(permitirEscolherTipo ? { tipo } : {})` e idem pendente. `useGastosData.editarGasto`: repassar `tipo` e `efetivada` (derivada de `input.pendente`) quando presentes no input. **Comentário obrigatório no código:** "reverte a decisão das Tasks 15/17 por ordem do dono (24/08) — spec Empresa 3 §6.3".
- [ ] **Step 4:** testes PASS; rodar também o spec visual de lançamentos. Commit `feat(empresa): editar lançamento permite trocar tipo e pendência (ordem do dono 24/08)`

**PORTÃO DA ONDA D** (toca componente compartilhado): Onda A + **`npm test -- --project=visual` ISOLADO** (Pessoal não pode regredir).

---

# ONDA E — Paleta e fecho

### Task 11: Paleta Ctrl+K

**Files:** Create `components/PaletaComandos.tsx` · Modify `AppShellEmpresa.tsx` (montar + estado aberto + atalho global) · `TopbarEmpresa` recebe `aoBuscar` · `LancamentosPage.tsx` (abrir diálogo se `?novo=1`) · spec novo `paleta.spec.ts`

- [ ] **Step 1: `PaletaComandos({ aberta, aoFechar })`** — overlay+painel do protótipo; `role="dialog"` `aria-modal`, foco preso, Esc fecha, clique no backdrop fecha. Ações fixas: `Ir para <cada uma das 7 abas>` (navigate), `Novo lançamento` (navigate `paths.empresaLancamentos + '?novo=1'`), `Alternar tema` (`alternarTemaCircular(centro da tela)` — import da Task 2). Busca: `useTransacoes({}, { enabled: aberta })`-equivalente (conferir a assinatura real do hook; se não houver `enabled`, buscar só quando abrir via estado) filtrada por `descricao.toLowerCase().includes(q)`, máx. 8, com valor assinado; selecionar → navega para Lançamentos. Teclado ↑↓⏎.
- [ ] **Step 2:** shell: `useState(aberta)`; listener global `Ctrl/Cmd+K` e `/` (fora de input) — copiar a lógica do protótipo; `TopbarEmpresa aoBuscar={abrir}`. `LancamentosPage`: `useSearchParams` → `?novo=1` abre o `AddGastoDialog` e limpa o param.
- [ ] **Step 3:** spec: abre por botão, navega por teclado, Esc fecha, `?novo=1` abre o diálogo. PASS. Commit `feat(empresa): paleta de comandos Ctrl+K`

### Task 12: Fecho — portão completo, lote final e documentos

**Files:** specs restantes · `docs/ROADMAP-EMPRESA.md` · `RETOMAR-AQUI.md` (⚠️ CRLF: editar com python binário)

- [ ] **Step 1: portão completo em série**, portas livres: `lint`, `build`, `unit`, `visual-empresa`, `visual --workers=1`. Qualquer vermelho: consertar antes de seguir (flaky conhecido: re-rodar série antes de reportar).
- [ ] **Step 2: lote final** de expectativas visuais que sobraram (grep por textos antigos: "A pagar" como aba, contagens, `Empresa inteira` NÃO deve reaparecer). Incluir aqui os **eyebrows das abas que não ganharam task própria** (spec §5): `HierarquiaPage` recebe `3.1 · matriz de alçadas` e `LancamentosPage` recebe `13.1 · lançamentos` no cabeçalho do cartão principal — mesmo padrão visual dos eyebrows do Painel (Task 7).
- [ ] **Step 3: docs** — `ROADMAP-EMPRESA.md` PARTE 6: acrescentar **Dívida 22 (categorias por setor)** com o texto do spec §7 (palavras do dono preservadas) e as dívidas condicionais (mini-Ajustes, opções de conta; 2FA marcado como "não fazer, decisão de 24/08"); PARTE 2: estado novo (7 abas, fase 3 entregue). `RETOMAR-AQUI.md`: reescrever o topo apontando para esta fase e o portão medido. Registrar contagens finais no relatório.
- [ ] **Step 4: Commit** `docs: fase Empresa 3 fechada — portão verde, dívidas 22+ registradas`

---

## Portões (resumo)

| Onda | Comando |
|---|---|
| A, B, C | `lint` + `build` + `unit` + `visual-empresa` |
| D | os acima + `visual` isolado (componente compartilhado foi tocado) |
| E (fecho) | tudo, com `visual --workers=1`, contagens registradas |

## Fora do plano (não fazer sem palavra do dono)

Migrations · merge/push em master · Dívida 22 (categorias por setor) · mini-Ajustes · opções de conta no avatar · 2FA (proibido) · Análises/Carteira da empresa · bottom nav mobile.
