---
tipo: plano
fase: Fase 21
status: concluida
data: 2026-07-29
projeto: meus-gastos
tags: [meus-gastos, plano]
---

> Relacionado: [[ROADMAP]] · bugs de produto

# Fase 21 — Bugs de produto: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> ✅ **ESTADO EM 2026-07-30: ENTREGUE.** As 8 tarefas foram implementadas e commitadas
> (commits `0d9ae63`..`da7f284` + fechamento), a suíte (27 testes) está verde e a migration
> 0017 foi **aplicada em produção** em 2026-07-30 via conexão direta ao Postgres (pooler
> `sa-east-1`), com smoke test ao vivo: aporte apagado reabre a meta; meta reaberta não
> refecha. Backfill em produção: 2 metas arquivadas viraram override, zero reaberturas
> (`metas_reabertas_0017` vazia). Este arquivo permanece como registro do desenho.

**Goal:** Corrigir os dois bugs de produto da Fase 21 (meta concluída que não volta a ativa;
propostas de memória que somem no reload e são apagadas do banco), remover o `preload` do HSTS,
e montar a primeira suíte de testes automatizados do projeto.

**Architecture:** `metas.status` deixa de ser escrito pelo cliente e passa a ser propriedade
exclusiva de um gatilho no banco (migration `0017`), que o deriva da soma dos aportes — exceto
quando existe decisão humana registrada numa coluna nova, `status_manual`. No Consultor, a
releitura do histórico deixa de descartar propostas de tipo desconhecido, o que hoje faz uma
regravação de coluna inteira apagá-las do banco.

**Tech Stack:** React 19 + TypeScript + Vite (PWA), Supabase (Postgres + Auth + Realtime + RLS),
Vercel. Testes: runner do `playwright` 1.61.1 (já instalado) + `@electric-sql/pglite` (novo).

---

## Global Constraints

- **Nenhum teste pode criar usuário real** no Supabase de produção (ref `ngqebrprfnxbkrcbptns`).
- **Nenhum token do Supabase em arquivo versionado** — use `$SUPABASE_ACCESS_TOKEN`.
- `lib/` é a **única porta** para o backend. Telas não importam `@supabase/supabase-js` direto.
- Commits vão direto no `master`. **Todo push publica** (auto-deploy da Vercel).
- Só ferramentas grátis.
- O idioma do código, dos comentários e dos commits é **português do Brasil**.
- Rodar de `app/`: `npm run lint` (oxlint) e `npm run build` (`check:csp && tsc -b && vite build`).
  Não existe script `typecheck` separado — o `tsc -b` mora dentro do `build`.
- O import do runner de teste é `from 'playwright/test'`. **`@playwright/test` NÃO está instalado.**

---

## O que já foi feito (2026-07-29) — investigação e validação

Nada disso é código no app; é conhecimento validado que este plano consome.

**Causas raiz confirmadas por leitura de código + verificação adversarial:**

- **Bug 1.** `metas.status` é coluna persistida (`0003_tables.sql:113`), mas o progresso é
  derivado (não existe coluna `valor_atual`). A única escrita automática de status
  (`useMetasData.ts:96-105`) é unidirecional: conclui, nunca reabre. `editarMeta`,
  `editarAporte` e `removerAporte` mudam a soma ou o alvo e não tocam em status.
  `CardMeta.tsx:58` e `DetalheMetaDialog.tsx:78` resolvem o conflito com `||`, então o flag
  persistido stale sempre vence o derivado correto.
- **Bug 2.** `TIPOS_PROPOSTA` (`useConsultor.ts:53-61`) lista 7 dos 9 tipos — faltam
  `lembrar_fato` e `esquecer_fato`, acrescentados na Fase 4. `propostaArmazenadaParaChat:65`
  devolve `null` para eles e o `.filter` da 74 descarta.
  **A parte grave, que o diagnóstico inicial negou e a verificação adversarial provou:**
  `atualizarStatusProposta:416` regrava o array **inteiro** a partir da versão em memória (já
  mutilada) e `atualizarPropostas` (`services/mensagens.ts:32`) faz `update({ propostas })` sem
  merge. Numa mensagem com `[transacao, lembrar_fato]`, basta recarregar e **confirmar ou
  descartar** a proposta vizinha para a de memória ser apagada do banco em definitivo.
  `descartarProposta` passa pelo mesmo caminho.

**Decisões do dono (2026-07-29):**

1. O bug 1 tem os **dois** lados no escopo: (a) meta travada em 'concluida', e (b) não existe
   controle para reabrir uma meta que bateu o alvo.
2. `metas.status` continua **materializado, reconciliado por trigger no banco**.
3. O bug 2 corrige **também a perda de dado**, não só a allowlist.
4. Entrega **única**, não fatiada.

**Harness de teste — provado empiricamente, não suposto:**

- `@electric-sql/pglite@0.5.4` roda **PostgreSQL 18.3 real** em WASM: plpgsql, triggers, enums,
  `numeric(14,2)`, `gen_random_uuid()`, blocos `do $$ ... exception`. 25 MB, 1 pacote, zero deps
  transitivas. Boot ~3,9 s (use **uma instância por arquivo de spec**, não uma por teste).
- Funciona **offline**: provado derrubando `fetch`, `http`, `https`, `net` e `dns` antes de
  importar. Não há como um teste vazar para produção.
- O runner do `playwright` roda teste unitário puro (16 ms) **sem subir browser**, e roda PGlite
  dentro dele.
- **Docker está instalado mas com o daemon desligado; não há `supabase/config.toml` nem CLI.**
  As 16 migrations foram sempre aplicadas direto na produção. PGlite é o que torna a 0017
  testável antes do deploy.

**Migration 0017 — estado.** Uma primeira versão passou em 64 asserções e depois foi atacada por
três agentes rodando SQL real. Eles acharam 15 defeitos, 2 críticos. Os artefatos estão em
`docs/superpowers/plans/fase21-artefatos/`. **A versão daquele diretório é a PRÉ-correção** —
os patches estão listados na Tarefa 4 e precisam ser aplicados e reprovados antes de virar
migration de verdade.

**Achados que mudam o escopo do fix:**

- 🔴 **O banco e o front discordam com dados comuns.** O gatilho soma em `numeric` exato; o
  front soma em float IEEE-754. Medido: 10 aportes de R$ 0,10 num alvo de R$ 1,00 → banco
  conclui, front não (`0.9999999999999999`). 81 aportes de R$ 0,10 num alvo de R$ 8,10 → idem.
  **O banco está certo; `lib/metas.ts` precisa somar em centavos inteiros.** Sem isso, a Fase 21
  entrega a mesma classe de bug que veio matar.
- 🔴 **O backfill fecharia todas as metas reabertas** — ele preserva 'arquivada' e 'concluida' e
  não preserva 'ativa'. Ver Tarefa 4, patch 3.
- 🟡 **`AnelProgressoMeta.tsx:38-39`** calcula "concluída" por conta própria e escreve a palavra
  no miolo do anel. Sem prop de override, uma meta reaberta continua com anel verde dizendo
  "Concluída" e o botão Reabrir parece quebrado.
- 🟡 **`supabase/schema.sql`** é o build do zero e o `README.md` manda colar ele inteiro no
  dashboard. Como o fix remove a escrita de status do cliente, um banco novo criado só por esse
  arquivo nasceria **sem gatilho e sem escritor** — nenhuma meta jamais concluiria, em silêncio.
- 🟡 **`textoProjecao` tem um call site com 1 argumento** (`detectarInsights.ts:165`). Se ganhar
  um 2º parâmetro obrigatório, `tsc -b` quebra o build. Tem que ser opcional.
- 🟡 **A escrita do cliente velho em `status` vira no-op lógico, mas não físico** — reescreve a
  linha, bumpa `atualizado_em` e dispara Realtime. Suprimir isso faria o PostgREST devolver 0
  linhas e quebraria o `.select().single()` de `services/metas.ts:21`. **Decisão: não suprimir,
  documentar.**
- 🟢 **O desenho de locks está provado.** `FOR NO KEY UPDATE` (e não `FOR UPDATE`) evita deadlock
  com o `FOR KEY SHARE` que a FK composta da 0016 segura, e ainda serializa dois gatilhos na
  mesma meta. Provado com transações preparadas num dataDir persistente.
- 🟢 **RLS aguenta.** Testado com papéis `anon`/`authenticated`/`service_role` reais e
  `auth.uid()` lendo do JWT: arquivar/desarquivar pela porta dos fundos, cross-user, UPSERT,
  CTE com `RETURNING`, MERGE, savepoints e fuzz coluna a coluna — nada furou.

**Dado já perdido não volta.** Mensagens que traziam uma proposta de memória ao lado de outra, e
nas quais o usuário confirmou ou descartou a vizinha depois de um reload, já tiveram o array
regravado sem ela. Não há backfill possível.

---

## File Structure

**Criar:**
- `app/tests/propostas.spec.ts` — testes puros da reidratação de propostas (bug 2).
- `app/tests/metas-derivado.spec.ts` — testes puros do cálculo de `concluida` em centavos.
- `app/tests/migration-0017.spec.ts` — testes da migration no PGlite.
- `app/tests/helpers/pglite-schema.ts` — monta a réplica do schema e aplica a 0017.
- `app/src/features/consultor/propostas.ts` — as funções puras extraídas de `useConsultor.ts`.
- `supabase/migrations/0017_status_meta_reconciliado.sql`.

**Modificar:** `app/package.json`, `app/src/features/consultor/{useConsultor.ts,types.ts}`,
`app/src/features/consultor/components/MensagemBolha.tsx`, `app/src/lib/metas.ts`,
`app/src/types/meta.ts`, `app/src/features/metas/{useMetasData.ts,projecaoTexto.ts}`,
`app/src/features/metas/components/{CardMeta.tsx,DetalheMetaDialog.tsx}`,
`app/src/features/metas/pages/MetasPage.tsx`, `app/src/components/charts/AnelProgressoMeta.tsx`,
`app/src/features/analises/useAnalisesData.ts`,
`app/src/features/consultor/detectarInsights.ts`, `app/vercel.json`, `supabase/schema.sql`,
`ROADMAP.md`.

---

## Tarefas

Ordem deliberada: a suíte de testes vem primeiro porque valida todo o resto; o bug 2 vem antes do
bug 1 porque está apagando dado agora e é independente.

### Tarefa 1: Suíte de testes (a primeira do projeto)

**Files:** Create `app/tests/exemplo.spec.ts`; Modify `app/package.json`

- [ ] **Passo 1:** `cd app && npm i -D @electric-sql/pglite`
- [ ] **Passo 2:** acrescentar aos scripts do `package.json`:
      `"test": "playwright test"`. Não criar `playwright.config.ts` com `projects` de browser —
      sem isso o runner não sobe browser nenhum.
- [ ] **Passo 3:** escrever `app/tests/exemplo.spec.ts` com um teste trivial
      (`import { test, expect } from 'playwright/test'`) e um que abre PGlite e roda `select 1`.
- [ ] **Passo 4:** `npm test` — esperado: 2 passed.
- [ ] **Passo 5:** confirmar que `npm run build` continua verde (`app/tsconfig.app.json` tem
      `"include": ["src"]`, então `app/tests/` fica fora do `tsc -b` — verificar que é isso mesmo
      que acontece).
- [ ] **Passo 6:** commit.

### Tarefa 2: Bug 2 — propostas de memória (allowlist + releitura sem perda)

**Files:** Create `app/src/features/consultor/propostas.ts`, `app/tests/propostas.spec.ts`;
Modify `useConsultor.ts:53-91`, `types.ts:122-126`, `MensagemBolha.tsx:50-63`

**Interfaces produzidas:**
- `propostaArmazenadaParaChat(prop: PropostaArmazenada): PropostaChat` — **nunca devolve null**
- `mensagemParaChat(m: Mensagem): ChatMessage`
- `propostasDe(msg: ChatMessage): PropostaArmazenada[]`
- `PropostaChat` ganha `desconhecida?: boolean`

- [ ] **Passo 1: teste que falha** — `app/tests/propostas.spec.ts`:

```ts
import { test, expect } from 'playwright/test';
import { mensagemParaChat, propostasDe } from '../src/features/consultor/propostas';

const msg = (propostas: unknown[]) =>
  ({ id: 'm1', papel: 'assistant', conteudo: 'oi', propostas }) as never;

test('proposta de memoria sobrevive a releitura', () => {
  const chat = mensagemParaChat(msg([{ id: 'p1', tipo: 'lembrar_fato', dados: { conteudo: 'x' }, status: 'pendente' }]));
  expect(chat.propostas).toHaveLength(1);
});

test('releitura seguida de regravacao nao perde a proposta de memoria', () => {
  const original = [
    { id: 'p1', tipo: 'transacao', dados: {}, status: 'pendente' },
    { id: 'p2', tipo: 'lembrar_fato', dados: { conteudo: 'ganho 8 mil' }, status: 'pendente' },
  ];
  const chat = mensagemParaChat(msg(original));
  expect(propostasDe(chat)).toHaveLength(2);
  expect(propostasDe(chat).map((p) => p.tipo)).toContain('lembrar_fato');
});

test('tipo desconhecido e preservado mas marcado', () => {
  const chat = mensagemParaChat(msg([{ id: 'p9', tipo: 'tipo_do_futuro', dados: {}, status: 'pendente' }]));
  expect(chat.propostas?.[0]?.desconhecida).toBe(true);
  expect(propostasDe(chat)).toHaveLength(1);
});
```

- [ ] **Passo 2:** `cd app && npm test -- propostas` — esperado: FAIL, módulo não existe.
- [ ] **Passo 3:** criar `app/src/features/consultor/propostas.ts` com as três funções movidas de
      `useConsultor.ts` (linhas 53-91), **sem nenhum import de `lib/supabase`** — só tipos. A
      allowlist vira exaustiva por construção:

```ts
const TIPOS_PROPOSTA_CONHECIDOS = {
  transacao: true, aporte: true, meta: true, ajuste_meta: true,
  edicao_transacao: true, exclusao_transacao: true, orcamento: true,
  lembrar_fato: true, esquecer_fato: true,
} satisfies Record<TipoProposta, true>;

const TIPOS_PROPOSTA: ReadonlySet<string> = new Set(Object.keys(TIPOS_PROPOSTA_CONHECIDOS));

export function propostaArmazenadaParaChat(prop: PropostaArmazenada): PropostaChat {
  const base = {
    id: prop.id,
    proposta: { tipo: prop.tipo, dados: prop.dados } as Proposta,
    status: prop.status,
  };
  return TIPOS_PROPOSTA.has(prop.tipo) ? base : { ...base, desconhecida: true };
}
```

`mensagemParaChat` deixa de filtrar: `(m.propostas ?? []).map(propostaArmazenadaParaChat)`.
`propostasDe` fica igual — já faz round-trip fiel de `id`/`tipo`/`dados`/`status`.

- [ ] **Passo 4:** em `types.ts`, acrescentar a `PropostaChat`:
      `/** true quando esta versão do app não sabe renderizar `proposta.tipo`. O item continua no
      array (e é regravado intacto), só não vira card. */ desconhecida?: boolean;`
- [ ] **Passo 5:** em `useConsultor.ts`, apagar as três funções e importar de `./propostas`.
      Em `confirmarProposta` e `descartarProposta`, acrescentar `|| alvo.desconhecida` à guarda.
- [ ] **Passo 6:** em `MensagemBolha.tsx`, trocar a guarda da linha 50 e o `.map` da 52 para
      filtrar `desconhecida` antes de renderizar.
- [ ] **Passo 7:** `npm test -- propostas` (esperado: 3 passed), `npm run lint`, `npm run build`.
- [ ] **Passo 8:** commit.

### Tarefa 3: A soma em centavos (`lib/metas.ts`)

**Files:** Create `app/tests/metas-derivado.spec.ts`; Modify `app/src/lib/metas.ts`

Sem isso, banco e tela discordam com 10 aportes de R$ 0,10.

- [ ] **Passo 1: teste que falha:**

```ts
import { test, expect } from 'playwright/test';
import { calcularProjecaoMeta } from '../src/lib/metas';

test('10 aportes de 0,10 fecham um alvo de 1,00 (sem erro de float)', () => {
  const aportes = Array.from({ length: 10 }, (_, i) => ({ id: String(i), valor: 0.1, data: '2026-07-01' }));
  expect(calcularProjecaoMeta(aportes as never, 1).concluida).toBe(true);
});

test('81 aportes de 0,10 fecham um alvo de 8,10', () => {
  const aportes = Array.from({ length: 81 }, (_, i) => ({ id: String(i), valor: 0.1, data: '2026-07-01' }));
  expect(calcularProjecaoMeta(aportes as never, 8.1).concluida).toBe(true);
});
```

- [ ] **Passo 2:** `npm test -- metas-derivado` — esperado: FAIL nos dois.
- [ ] **Passo 3:** em `lib/metas.ts`, somar em centavos inteiros:
      `const valorAtual = validos.reduce((s, a) => s + Math.round(a.valor * 100), 0) / 100;`
      Comentar **por quê**: o banco soma em `numeric` exato e é a autoridade.
- [ ] **Passo 4:** `npm test -- metas-derivado` (2 passed) + `npm run build`.
- [ ] **Passo 5:** commit.

### Tarefa 4: Migration 0017 — consolidar e reprovar

**Files:** Create `supabase/migrations/0017_status_meta_reconciliado.sql`,
`app/tests/migration-0017.spec.ts`, `app/tests/helpers/pglite-schema.ts`;
Modify `supabase/schema.sql`

Partir de `docs/superpowers/plans/fase21-artefatos/0017_status_meta_reconciliado.sql` e aplicar
**todos** os patches abaixo. Os scripts dos atacantes, no mesmo diretório, contêm o SQL de cada
correção e os casos que provam.

- [ ] **Patch 1 (crítico) — overflow.** `v_total numeric;` e `v_alvo numeric;` (eram
      `numeric(14, 2)`). A soma de N parcelas não cabe no domínio de uma parcela; hoje isso aborta
      a própria migration em dado legado válido e deixa a meta impossível de editar para sempre.
- [ ] **Patch 2 (alto) — NaN.** Em `numeric`, NaN é maior que tudo e `check (valor >= 0)` não
      pega. CHECKs idempotentes (`valor <> 'NaN'::numeric`, `valor_alvo <> 'NaN'::numeric`) +
      `sum(a.valor) filter (where a.valor = a.valor)` nas duas funções.
- [ ] **Patch 3 (crítico) — o backfill fecha as metas reabertas.** Ele preserva 'arquivada' (F.1)
      e 'concluida' (F.2) e não preserva 'ativa'.
      **NÃO usar a correção proposta pelo atacante** (inferir reabertura do estado: "meta acima do
      alvo e ainda 'ativa' só pode ter sido reaberta por gente"). A premissa é falsa — o aporte
      pelo chat (`useConsultor.ts` case `'aporte'`) nunca fechou meta, então existem metas acima
      do alvo e 'ativa' que ninguém reabriu; congelá-las faria nunca mais concluírem.
      Fazer um bloco **F.2b simétrico ao F.2**: se a última decisão de status confirmada no rastro
      for `'ativa'`, grava `status_manual = 'ativa'`; sem rastro, deixa NULL.
- [ ] **Patch 4 (alto) — ordem dos rastros.** O `exists` de F.2 pergunta "existiu algum dia um
      rastro de 'concluida'?", então janeiro vence julho. Trocar por "qual foi a **última**
      decisão confirmada sobre `status`", ordenando por `mensagens.criado_em`.
- [ ] **Patch 5 (médio) — reescrita desnecessária.** F.1/F.2 reescrevem linhas cujo `status` não
      muda. Envolver o bloco F com `disable trigger trg_atualizado_em` / `enable`, garantindo que
      não fique desabilitado se o bloco falhar.
- [ ] **Patch 6 (médio) — auditoria.** O rastro mora em `mensagens`, que o dono apaga com um
      clique (`apagarConversaAtual` → cascade da 0013), então "sem rastro" é comum e a reabertura
      é irreversível. Criar `public.metas_reabertas_0017`, preenchida **antes** do backfill, com
      `revoke all ... from anon, authenticated`.
- [ ] **Patch 7 (baixo) — revoke que não revoga.** `from public, anon, authenticated`. Sem
      consequência hoje (as funções são `returns trigger` e o PostgREST não as expõe), mas a linha
      atual mente. Comentar isso.
- [ ] **Patch 8 (baixo) — TRUNCATE.** `truncate aportes` não dispara gatilho FOR EACH ROW e deixa
      metas presas. Gatilho de STATEMENT.
- [ ] **Patch 9 — NÃO suprimir a escrita física do cliente velho.** Mediram o trade-off: com a
      supressão, o PATCH no-op devolve 0 linhas e quebra o `.select().single()` de
      `services/metas.ts:21`. Em vez disso, **corrigir o comentário** que hoje diz "NO-OP
      inofensivo": é inofensivo para o valor, não para a linha.
- [ ] **Patch 10 — corrigir o comentário do cabeçalho** que afirma que a regra do gatilho "é a
      mesma de `metas.ts:123`". Só passa a ser verdade depois da Tarefa 3.
- [ ] **Passo 11:** portar `teste-0017.mjs` para `app/tests/migration-0017.spec.ts` usando
      `playwright/test`, com o schema em `app/tests/helpers/pglite-schema.ts` e **uma instância
      PGlite por arquivo** (`beforeAll`), limpando com `truncate` entre testes.
- [ ] **Passo 12:** acrescentar os casos dos três atacantes que hoje quebram.
- [ ] **Passo 13:** `npm test -- migration-0017` até 0 FAIL.
- [ ] **Passo 14:** aplicar os mesmos blocos em `supabase/schema.sql`, senão um banco novo nasce
      sem gatilho e sem escritor.
- [ ] **Passo 15:** commit (**sem aplicar em produção ainda**).

### Tarefa 5: Cliente — parar de escrever status e unificar o critério

**Files:** Modify `useMetasData.ts:86-108`, `types/meta.ts`, `CardMeta.tsx:58`,
`DetalheMetaDialog.tsx:78`, `MetasPage.tsx:97,109,117`, `AnelProgressoMeta.tsx`,
`useAnalisesData.ts:165,169-172`, `detectarInsights.ts:156`, `projecaoTexto.ts:19`

- [ ] **Passo 1:** apagar a auto-conclusão de `useMetasData.ts:96-105`. O banco passa a ser o
      dono. (Nota: essa escrita nem tinha a guarda `valor_alvo > 0`, divergindo de
      `lib/metas.ts:123`.)
- [ ] **Passo 2:** `types/meta.ts` ganha `status_manual: StatusMeta | null` em `Meta`.
      ⚠️ **Cuidado com `useMetas.ts:20`** (`montarOtimista: (novo) => ({ ...baseOtimista(), ...novo })`):
      um desenho anterior quebrou o `tsc -b` exatamente aqui. Rodar `npm run build` neste passo.
- [ ] **Passo 3:** `AnelProgressoMeta` ganha `concluida?: boolean` sobrepondo o cálculo interno
      (linhas 38-39), e o `aria-valuetext` da 51 acompanha. Sem isso, meta reaberta continua com
      anel verde escrito "Concluída".
- [ ] **Passo 4:** unificar o critério de "concluída" em todos os leitores —
      `MetasPage.tsx:109` e `:117`, `useAnalisesData.ts:170`, `detectarInsights.ts:156` — usando o
      mesmo critério dos cards. `textoProjecao` só pode ganhar 2º parâmetro **opcional**
      (`detectarInsights.ts:165` chama com um argumento).
- [ ] **Passo 5:** corrigir o "faltam R$ 0" em `CardMeta.tsx:112-116` e `DetalheMetaDialog.tsx:120`.
- [ ] **Passo 6:** `npm run lint`, `npm run build`, `npm test`.
- [ ] **Passo 7:** commit.

### Tarefa 6: UI de decisão — Reabrir / Concluir agora / Voltar ao automático

**Files:** Modify `DetalheMetaDialog.tsx` (rodapé), `useMetasData.ts`, `useConsultor.ts:315-319`

Sem "Concluir agora", reabrir vira via de mão única.

- [ ] **Passo 1:** `useMetasData` ganha `definirStatusManual(id, status: StatusMeta | null)`,
      escrevendo **só** `status_manual`.
- [ ] **Passo 2:** rodapé do `DetalheMetaDialog` (hoje só "Registrar aporte" e "Editar meta")
      ganha os botões conforme o estado atual.
- [ ] **Passo 3:** `useConsultor.ts` case `'ajuste_meta'` passa a mapear `alteracoes.status` →
      `status_manual` (o Consultor é decisão humana).
- [ ] **Passo 4:** teste + lint + build.
- [ ] **Passo 5:** commit.

### Tarefa 7: HSTS

**Files:** Modify `app/vercel.json:21`

Confirmado: `check-csp-host.mjs` lê **exclusivamente** o header `Content-Security-Policy` e nunca
toca no `Strict-Transport-Security`. Remover `preload` não quebra o build.

- [ ] **Passo 1:** `"max-age=63072000; includeSubDomains; preload"` → sem `preload`.
- [ ] **Passo 2:** `npm run check:csp` e `npm run build`.
- [ ] **Passo 3:** commit.

### Tarefa 8: Aplicar a 0017 em produção e verificar

- [ ] **Passo 1:** com a suíte verde, colar a 0017 no SQL Editor do dashboard (é como as 16
      anteriores foram aplicadas).
- [ ] **Passo 2:** conferir `metas_reabertas_0017` — quantas metas o backfill reabriu e quais.
- [ ] **Passo 3:** verificar na tela publicada: criar meta, aportar até fechar, apagar aporte
      (deve reabrir), reabrir à mão e aportar de novo (deve continuar ativa).
- [ ] **Passo 4:** atualizar `ROADMAP.md` — Fase 21 ⏳ → ✅, linha do tempo, próxima da fila.
- [ ] **Passo 5:** commit e push.

---

## Riscos residuais conhecidos

- **Janela do bundle velho.** Entre o deploy e o próximo reload do service worker, clientes
  instalados continuam rodando `useMetasData.ts:104`. A escrita vira no-op lógico (a posse das
  colunas garante), mas gera um evento Realtime extra por aporte que fecha meta.
- **Concorrência real não foi medida no PGlite** para todos os casos — só o desenho de locks foi
  provado, com transações preparadas.
- **Clobber entre abas** em `mensagens.propostas` continua de pé: duas abas decidindo propostas
  diferentes da mesma mensagem sofrem last-write-wins, porque `atualizarPropostas` regrava a
  coluna inteira. É pré-existente e ortogonal ao bug 2; registrar no ROADMAP, não corrigir aqui.
- **`metas.atualizado_em`** deixa de significar "o usuário editou esta meta". Nada lê esse campo
  hoje (`listarMetas` ordena por `criado_em`), mas qualquer sync incremental futuro nasce errado.
- **Conta compartilhada (Fase 16).** `status_manual` não guarda o autor da decisão; "eu decidi"
  fica ambíguo quando a propriedade deixar de ser single-owner.
