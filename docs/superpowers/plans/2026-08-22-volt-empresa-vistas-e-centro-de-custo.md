# Volt Empresa — Vistas Financeiras e Centro de Custo

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dar corpo às seis abas vazias do Volt Empresa e levar Orçamentos e Metas a nível de centro de custo, para que o MVP de 25/08 seja demonstrável de ponta a ponta.

**Architecture:** As quatro vistas financeiras são projeções da tabela `transacoes`, não produtos novos — o eixo é `tipo` × `efetivada` × período, e o recorte por setor desce do RLS que a hierarquia já constrói. Uma lista parametrizada e uma função de agregação pura servem as cinco telas; Orçamentos e Metas ganham `setor_id` com policy de escopo própria.

**Tech Stack:** React 19 + TypeScript strict · TanStack Query · Tailwind · runner do `playwright` (`unit` com PGlite, `visual` com Chromium) · PostgreSQL 17.6 (Supabase) · Deno (Edge Functions).

**Spec:** `docs/superpowers/specs/2026-08-22-volt-empresa-mvp-design.md`

## Pré-requisitos — trabalho governado por OUTRO plano

As entregas 1 a 5 do spec **não estão neste plano**. Elas pertencem a
`docs/superpowers/plans/2026-08-20-empresa2b-cargos-e-permissoes.md`, com ledger
próprio em `.superpowers/sdd/2026-08-20-empresa2b-cargos-e-permissoes/progress.md`.

Antes da Task 1 deste plano, aquele precisa ter entregue:

| # | O quê | Estado em 22/08 |
|---|---|---|
| 1 | Onda 4+5 — guarda de outorga, 8 itens | ⏸️ item 1 pela metade no WIP `24e8b43`; 6 testes vermelhos |
| 2 | Deploy da `criar-funcionario` + validação pela Management API | ⬜ destravado (token restaurado em 22/08) |
| 3 | Task 7 — aba Hierarquia | ⬜ brief pronto |
| 4 | Task 6 — trocar cargo · migration **0035** | ⬜ |
| 5 | Task 8 — desligar/religar · migration **0036** | ⬜ |

**Dependência dura:** as Tasks 8 e 10 deste plano criam as migrations **0037** e
**0038**. Se as 0035/0036 ainda não existirem, a numeração colide. Conferir
`ls supabase/migrations/ | tail -3` antes de criar qualquer migration e ajustar
o número para o próximo livre, atualizando as referências no próprio arquivo.

## Global Constraints

Valem para todas as tarefas. Cada uma já custou uma sessão neste projeto.

- **`lib/` é a única porta para o backend.** Tela não importa `@supabase/supabase-js`. O `.githooks/pre-commit` barra.
- **Nenhum teste cria usuário real** no Supabase de produção (ref `ngqebrprfnxbkrcbptns`). Em teste de browser, interceptar `**/auth/v1/signup` com `page.route` + `route.fulfill`; **nunca** `route.continue()`.
- **Nenhum token do Supabase em arquivo versionado** — placeholder `$SUPABASE_ACCESS_TOKEN`.
- **Import de teste é `from 'playwright/test'`** — `@playwright/test` NÃO está instalado.
- **TypeScript strict ligado.** `npm run build` roda `check:csp && tsc -b && vite build`.
- **Zero avisos `jsx-a11y`** é o padrão desde a Fase 22; não reintroduzir.
- **`cn()` não usa tailwind-merge:** a classe da base do componente vence a que você passa. Para provar estilo, medir `getComputedStyle` — **nunca** comparar `className`.
- **Somas de dinheiro em centavos inteiros** (`Math.round(v * 100)`), para bater com o `numeric` exato do Postgres.
- **Asserção fora de `comoUsuario` roda como superusuário** e bypassa RLS. Setup fora é o padrão; asserção fora é defeito.
- **Prova por mutação desfeita com `sed` inverso — NUNCA `git checkout --`** (regra 1.2 do ROADMAP; isso já apagou trabalho neste projeto).
- **`frontend-design` é obrigatória em toda UI nova ou reformulada**, e vai escrita no brief: o `gate-frontend-design.sh` tem matcher só `Write` e é cego para UI em arquivo existente.
- **Portas do Playwright** são `VOLT_PORTA` (5183) e `VOLT_PORTA_EMPRESA` (5184). Duas frentes na mesma porta colidem mesmo em worktrees diferentes.
- **Migrations não paralelizam:** numeração sequencial, aplicação serializada, instrução por instrução pelo pooler, com ensaio a seco antes.
- **Acentos em migration:** escape Unicode (`U&'Alimenta\00E7\00E3o'`), nunca o caractere literal.

---

## File Structure

**Criados:**

| Arquivo | Responsabilidade |
|---|---|
| `app/src/features/empresa/pages/LancamentosPage.tsx` | Lançamentos da empresa — lista, filtro e criação |
| `app/src/features/empresa/components/ListaDeLancamentos.tsx` | Lista parametrizada; base de Lançamentos, A pagar, A receber e Conferência |
| `app/src/features/empresa/pages/TitulosPage.tsx` | A pagar e A receber — a mesma página, parametrizada por `tipo` |
| `app/src/features/empresa/pages/ConferenciaPage.tsx` | Pendentes, com ação de marcar conferido |
| `app/src/features/empresa/pages/DrePage.tsx` | Receita × despesa por categoria no período |
| `app/src/features/empresa/pages/PainelPage.tsx` | Resumo dos agregados + atalhos |
| `app/src/features/empresa/components/EstadoEmConstrucao.tsx` | Estado desenhado para aba ainda não construída |
| `app/src/lib/agregacao.ts` | Funções puras de agregação — sem React, sem rede |
| `app/tests/agregacao.spec.ts` | Prova das funções puras (unit) |
| `app/tests/filtro-transacoes.spec.ts` | Prova do filtro estendido (unit) |
| `app/tests/visual/empresa-vistas.spec.ts` | Regressão visual das cinco vistas |
| `supabase/migrations/0037_orcamento_por_setor.sql` | `orcamentos.setor_id` + policies de escopo |
| `supabase/migrations/0038_meta_por_setor.sql` | `metas.setor_id` + responsável + policies |
| `app/tests/migration-0037.spec.ts` | RLS de orçamento nos dois sentidos (PGlite) |
| `app/tests/migration-0038.spec.ts` | RLS de meta nos dois sentidos (PGlite) |

**Modificados:**

| Arquivo | Mudança |
|---|---|
| `app/src/lib/services/transacoes.ts:7-31` | `efetivada` e `setorId` no filtro; extrair a montagem para função pura |
| `app/src/routes/paths.ts:56-62` | rotas novas de empresa |
| `app/src/routes/router.tsx:288-294` | trocar as seis `<div>` pelas páginas reais |
| `app/src/features/empresa/lazy.ts` | `lazy()` de cada página nova |
| `app/src/features/empresa/AppShellEmpresa.tsx:33-40` | item de navegação para Lançamentos |
| `app/src/types/orcamento.ts` · `types/meta.ts` · `types/database.ts` | `setor_id` e `responsavel_id` |

---

## Task 1: O filtro ganha `efetivada` e `setorId`

Sem isto, A pagar e A receber não têm como existir: hoje `FiltroTransacoes`
(`lib/services/transacoes.ts:7-13`) só conhece conta, categoria, tipo e período.

A montagem do filtro sai para uma função pura, para poder ser provada sem banco
e sem mock do cliente Supabase.

**Files:**
- Modify: `app/src/lib/services/transacoes.ts:7-31`
- Test: `app/tests/filtro-transacoes.spec.ts` (criar)

**Interfaces:**
- Consumes: nada de tasks anteriores.
- Produces: `FiltroTransacoes` com `efetivada?: boolean` e `setorId?: UUID | null`; `aplicarFiltroTransacoes<T extends AlvoDeFiltro>(consulta: T, filtro: FiltroTransacoes): T`.

- [ ] **Step 1: Escrever o teste que falha**

```ts
// app/tests/filtro-transacoes.spec.ts
import { expect, test } from 'playwright/test';
import { aplicarFiltroTransacoes } from '../src/lib/services/transacoes';

/** Espião mínimo: registra cada (coluna, valor) que o filtro pediu. */
function espiao() {
  const chamadas: Array<[string, string, unknown]> = [];
  const alvo = {
    eq(coluna: string, valor: unknown) { chamadas.push(['eq', coluna, valor]); return alvo; },
    is(coluna: string, valor: unknown) { chamadas.push(['is', coluna, valor]); return alvo; },
    gte(coluna: string, valor: unknown) { chamadas.push(['gte', coluna, valor]); return alvo; },
    lte(coluna: string, valor: unknown) { chamadas.push(['lte', coluna, valor]); return alvo; },
  };
  return { alvo, chamadas };
}

test('efetivada:false vira eq(efetivada,false) — o eixo de A pagar/A receber', () => {
  const { alvo, chamadas } = espiao();
  aplicarFiltroTransacoes(alvo, { efetivada: false });
  expect(chamadas).toContainEqual(['eq', 'efetivada', false]);
});

test('efetivada ausente NAO filtra por efetivada — Lancamentos mostra tudo', () => {
  const { alvo, chamadas } = espiao();
  aplicarFiltroTransacoes(alvo, { tipo: 'saida' });
  expect(chamadas.some(([, c]) => c === 'efetivada')).toBe(false);
});

test('setorId null usa is(), nao eq() — nulo em SQL nao compara com igual', () => {
  const { alvo, chamadas } = espiao();
  aplicarFiltroTransacoes(alvo, { setorId: null });
  expect(chamadas).toContainEqual(['is', 'setor_id', null]);
});

test('setorId com valor usa eq()', () => {
  const { alvo, chamadas } = espiao();
  aplicarFiltroTransacoes(alvo, { setorId: 'abc-123' });
  expect(chamadas).toContainEqual(['eq', 'setor_id', 'abc-123']);
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd app && npm test -- --project=unit filtro-transacoes`
Expected: FAIL — `aplicarFiltroTransacoes` não é exportada.

- [ ] **Step 3: Implementar**

Em `app/src/lib/services/transacoes.ts`, substituir a interface e extrair a montagem:

```ts
/** Filtros usados pela aba Gastos (categoria/período), pela Carteira (conta/tipo) e pelas vistas de empresa (efetivada/setor). */
export interface FiltroTransacoes {
  contaId?: UUID;
  categoriaId?: UUID;
  tipo?: TipoTransacao;
  dataInicio?: DataISO;
  dataFim?: DataISO;
  /** `false` = pendente (A pagar / A receber / Conferência). Ausente = não filtra. */
  efetivada?: boolean;
  /** `null` filtra por setor NULO (`is`), não por igualdade. Ausente = não filtra. */
  setorId?: UUID | null;
}

/** O mínimo do construtor de consulta que o filtro usa — permite provar sem banco. */
export interface AlvoDeFiltro {
  eq(coluna: string, valor: unknown): this;
  is(coluna: string, valor: unknown): this;
  gte(coluna: string, valor: unknown): this;
  lte(coluna: string, valor: unknown): this;
}

/**
 * Função pura: recebe o construtor e devolve ele com o filtro aplicado.
 * `efetivada` usa `!== undefined` de propósito — `if (filtro.efetivada)` engoliria
 * `false`, que é justamente o valor que A pagar e A receber precisam.
 */
export function aplicarFiltroTransacoes<T extends AlvoDeFiltro>(consulta: T, filtro: FiltroTransacoes): T {
  let c = consulta;
  if (filtro.contaId) c = c.eq('conta_id', filtro.contaId);
  if (filtro.categoriaId) c = c.eq('categoria_id', filtro.categoriaId);
  if (filtro.tipo) c = c.eq('tipo', filtro.tipo);
  if (filtro.dataInicio) c = c.gte('data', filtro.dataInicio);
  if (filtro.dataFim) c = c.lte('data', filtro.dataFim);
  if (filtro.efetivada !== undefined) c = c.eq('efetivada', filtro.efetivada);
  if (filtro.setorId !== undefined) {
    c = filtro.setorId === null ? c.is('setor_id', null) : c.eq('setor_id', filtro.setorId);
  }
  return c;
}
```

E `listarTransacoes` passa a usá-la:

```ts
export async function listarTransacoes(espacoId: UUID, filtro: FiltroTransacoes = {}): Promise<Transacao[]> {
  const base = supabase
    .from(TABELA)
    .select('*')
    .eq('espaco_id', espacoId)
    .order('data', { ascending: false });

  const { data, error } = await aplicarFiltroTransacoes(base, filtro);
  if (error) throw error;
  return data ?? [];
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `cd app && npm test -- --project=unit filtro-transacoes`
Expected: PASS — 4 testes.

- [ ] **Step 5: Prova por mutação**

Trocar `if (filtro.efetivada !== undefined)` por `if (filtro.efetivada)` e rodar
de novo: o teste "efetivada:false vira eq" **tem de ficar vermelho**. Se não
ficar, o teste não alcança o comportamento — conserte o teste, não a mutação.

Desfazer com `sed` inverso, **nunca** `git checkout --`:

```bash
cd app && sed -i 's/if (filtro.efetivada) c = c.eq/if (filtro.efetivada !== undefined) c = c.eq/' src/lib/services/transacoes.ts
```

- [ ] **Step 6: Regressão do que já existia**

Run: `cd app && npm test -- --project=unit transacoes carteira gastos`
Expected: PASS — a extração não pode ter mudado comportamento de quem já usava o filtro.

- [ ] **Step 7: Commit**

```bash
git add app/src/lib/services/transacoes.ts app/tests/filtro-transacoes.spec.ts
git commit -m "feat(empresa): filtro de transacoes ganha efetivada e setor

Extrai a montagem para funcao pura, provada sem banco por espiao.
`efetivada` compara com !== undefined porque `if (filtro.efetivada)`
engoliria false, que e o eixo de A pagar e A receber.
`setorId: null` usa is(), nao eq() -- nulo em SQL nao compara com igual."
```

---

## Task 2: A lista parametrizada

Uma lista serve quatro telas (Lançamentos, A pagar, A receber, Conferência). O
spec proíbe cinco páginas copiadas — duplicação verbatim de bloco de lógica é
defeito de revisão neste projeto.

**Files:**
- Create: `app/src/features/empresa/components/ListaDeLancamentos.tsx`
- Test: `app/tests/visual/empresa-vistas.spec.ts` (criar)

**Interfaces:**
- Consumes: `FiltroTransacoes` da Task 1.
- Produces: `<ListaDeLancamentos filtro={...} vazio={...} acao={...} />`, onde `acao?: { rotulo: string; aoClicar: (t: Transacao) => void }` habilita o botão por linha que a Conferência usa.

- [ ] **Step 1: Ler a skill de design antes de escrever UI**

Invocar `frontend-design`. Não é opcional e não é decorativo: o
`gate-frontend-design.sh` tem matcher só `Write` e **não** vai te lembrar em
arquivo existente. A direção estética já existe no app — leia
`features/gastos/components/ListaGastos.tsx` e siga a mesma gramática visual,
sem inventar uma nova.

- [ ] **Step 2: Escrever o teste visual que falha**

```ts
// app/tests/visual/empresa-vistas.spec.ts
import { expect, test } from 'playwright/test';

const PORTA = process.env.VOLT_PORTA_EMPRESA ?? '5184';
const BASE = `http://localhost:${PORTA}`;

test('A pagar lista so saida pendente, e o total confere', async ({ page }) => {
  await page.route('**/rest/v1/transacoes*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { id: '1', tipo: 'saida', efetivada: false, valor: 150.5, descricao: 'Fornecedor A', data: '2026-08-30', categoria_id: null, conta_id: 'c1', espaco_id: 'usuario-mock', setor_id: null, origem: 'manual', origem_metadata: null, boleto_url: null, criado_por: null, criado_em: '', atualizado_em: '' },
        { id: '2', tipo: 'saida', efetivada: false, valor: 49.5, descricao: 'Fornecedor B', data: '2026-09-02', categoria_id: null, conta_id: 'c1', espaco_id: 'usuario-mock', setor_id: null, origem: 'manual', origem_metadata: null, boleto_url: null, criado_por: null, criado_em: '', atualizado_em: '' },
      ]),
    });
  });

  await page.goto(`${BASE}/__preview/empresa-pagar`);

  // Ancora positiva ANTES de qualquer toHaveCount(0):
  // sem ela, uma pagina em branco passaria no teste.
  await expect(page.getByText('Fornecedor A')).toBeVisible();
  await expect(page.getByText('Fornecedor B')).toBeVisible();
  await expect(page.getByTestId('total-a-pagar')).toHaveText('R$ 200,00');
});
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `cd app && npm test -- --project=visual empresa-vistas`
Expected: FAIL — rota `/__preview/empresa-pagar` não existe.

- [ ] **Step 4: Implementar o componente**

```tsx
// app/src/features/empresa/components/ListaDeLancamentos.tsx
import { useMemo } from 'react';
import { GlassCard, Button } from '../../../components/ui';
import { formatBRL } from '../../../lib/format';
import { useTransacoes } from '../../../lib/hooks';
import type { FiltroTransacoes } from '../../../lib/services';
import type { Transacao } from '../../../types';

export interface AcaoDeLinha {
  rotulo: string;
  aoClicar: (t: Transacao) => void;
}

export interface ListaDeLancamentosProps {
  filtro: FiltroTransacoes;
  /** Frase mostrada quando não há nada — específica da tela, nunca genérica. */
  vazio: string;
  /** `data-testid` do total, para o teste ancorar sem depender de texto solto. */
  idDoTotal: string;
  acao?: AcaoDeLinha;
}

export function ListaDeLancamentos({ filtro, vazio, idDoTotal, acao }: ListaDeLancamentosProps) {
  const { data: itens, isPending, isError } = useTransacoes(filtro);

  // Centavos inteiros: soma em float diverge do numeric exato do Postgres.
  const total = useMemo(
    () => (itens ?? []).reduce((s, t) => s + Math.round(t.valor * 100), 0) / 100,
    [itens],
  );

  if (isPending) return <GlassCard><p className="p-4 text-sm">Carregando…</p></GlassCard>;
  if (isError) return <GlassCard><p className="p-4 text-sm">Não consegui carregar agora. Recarregue a página.</p></GlassCard>;
  if (!itens || itens.length === 0) return <GlassCard><p className="p-4 text-sm">{vazio}</p></GlassCard>;

  return (
    <GlassCard>
      <ul className="divide-y divide-white/10">
        {itens.map((t) => (
          <li key={t.id} className="flex items-center gap-3 p-4">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{t.descricao || 'Sem descrição'}</p>
              <p className="text-xs opacity-70">{t.data}</p>
            </div>
            <span className="text-sm tabular-nums">{formatBRL(t.valor)}</span>
            {acao ? (
              <Button type="button" onClick={() => acao.aoClicar(t)}>{acao.rotulo}</Button>
            ) : null}
          </li>
        ))}
      </ul>
      <div className="flex justify-between border-t border-white/10 p-4 text-sm font-semibold">
        <span>Total</span>
        <span data-testid={idDoTotal} className="tabular-nums">{formatBRL(total)}</span>
      </div>
    </GlassCard>
  );
}
```

- [ ] **Step 5: Commit parcial**

```bash
git add app/src/features/empresa/components/ListaDeLancamentos.tsx app/tests/visual/empresa-vistas.spec.ts
git commit -m "feat(empresa): lista de lancamentos parametrizada

Uma lista serve Lancamentos, A pagar, A receber e Conferencia. Total somado
em centavos inteiros. O teste ainda falha: falta a rota, que vem na Task 3."
```

O teste segue vermelho aqui de propósito — a rota chega na Task 3. Não marque
esta task como concluída sem dizer isso no relatório.

---

## Task 3: A pagar e A receber

A mesma página, parametrizada por `tipo`. Duas rotas, um arquivo.

**Files:**
- Create: `app/src/features/empresa/pages/TitulosPage.tsx`
- Modify: `app/src/routes/paths.ts:56-62`, `app/src/routes/router.tsx:288-294`, `app/src/features/empresa/lazy.ts`
- Test: `app/tests/visual/empresa-vistas.spec.ts` (o da Task 2 passa a verde)

**Interfaces:**
- Consumes: `<ListaDeLancamentos />` da Task 2.
- Produces: `<TitulosPage tipo="saida" | "entrada" />`; rotas `paths.empresaPagar` e `paths.empresaReceber` renderizando conteúdo real.

- [ ] **Step 1: A página**

```tsx
// app/src/features/empresa/pages/TitulosPage.tsx
import { ListaDeLancamentos } from '../components/ListaDeLancamentos';
import type { TipoTransacao } from '../../../types';

const COPIA = {
  saida: {
    titulo: 'A pagar',
    subtitulo: 'Saídas ainda não liquidadas, das mais próximas de vencer.',
    vazio: 'Nenhuma conta em aberto. Toda saída lançada já foi liquidada.',
    idDoTotal: 'total-a-pagar',
  },
  entrada: {
    titulo: 'A receber',
    subtitulo: 'Entradas previstas que ainda não caíram.',
    vazio: 'Nada a receber em aberto no momento.',
    idDoTotal: 'total-a-receber',
  },
} as const satisfies Record<TipoTransacao, { titulo: string; subtitulo: string; vazio: string; idDoTotal: string }>;

export function TitulosPage({ tipo }: { tipo: TipoTransacao }) {
  const copia = COPIA[tipo];
  return (
    <section className="flex flex-col gap-4">
      <header>
        <h1 className="text-xl font-semibold">{copia.titulo}</h1>
        <p className="text-sm opacity-70">{copia.subtitulo}</p>
      </header>
      <ListaDeLancamentos
        filtro={{ tipo, efetivada: false }}
        vazio={copia.vazio}
        idDoTotal={copia.idDoTotal}
      />
    </section>
  );
}
```

- [ ] **Step 2: As rotas de preview e as protegidas**

Em `paths.ts`, junto das outras de preview:

```ts
  previewEmpresaPagar: '/__preview/empresa-pagar',
  previewEmpresaReceber: '/__preview/empresa-receber',
```

Em `lazy.ts`:

```ts
export const TitulosPage = lazy(() =>
  import('./pages/TitulosPage').then((m) => ({ default: m.TitulosPage })),
);
```

Em `router.tsx`, trocar as duas `<div>` (linhas 289-290):

```tsx
          { path: paths.empresaPagar, element: <TitulosPage tipo="saida" /> },
          { path: paths.empresaReceber, element: <TitulosPage tipo="entrada" /> },
```

E acrescentar as rotas de preview espelhando **exatamente** o bloco de
`previewEmpresaPessoas` (`router.tsx:228-245`) — inclusive o
`ContextoEspacoAtivo.Provider` com `espacoId: 'usuario-mock'`. Sem o provider a
página fica com `espacoId: null` e nunca consulta nada, e o teste falharia por
motivo errado.

- [ ] **Step 3: Rodar o teste da Task 2**

Run: `cd app && npm test -- --project=visual empresa-vistas`
Expected: PASS — inclusive `total-a-pagar` = `R$ 200,00`.

- [ ] **Step 4: Prova por mutação do filtro**

Trocar `efetivada: false` por `efetivada: true` na `TitulosPage` e rodar: o
teste **tem de** ficar vermelho (a lista viria vazia). Desfazer com `sed`
inverso.

- [ ] **Step 5: Commit**

```bash
git add app/src/features/empresa/pages/TitulosPage.tsx app/src/routes/paths.ts app/src/routes/router.tsx app/src/features/empresa/lazy.ts
git commit -m "feat(empresa): abas A pagar e A receber com dado real

Uma pagina parametrizada por tipo, servida pela lista da task anterior.
Substitui as <div> de uma palavra em router.tsx:289-290."
```

---

## Task 4: Conferência — o que a Conciliação virou

Conciliação bancária real pressupõe extrato importado (OFX/Open Finance) e é
projeto próprio. Esta tela lista o pendente e permite marcar como conferido,
virando `efetivada = true`. O spec declara isso na seção 4 — não é uma redução
silenciosa.

**Files:**
- Create: `app/src/features/empresa/pages/ConferenciaPage.tsx`
- Modify: `app/src/routes/paths.ts`, `app/src/routes/router.tsx:291`, `app/src/features/empresa/lazy.ts`
- Test: `app/tests/visual/empresa-vistas.spec.ts` (acrescentar)

**Interfaces:**
- Consumes: `<ListaDeLancamentos />` (Task 2) com a prop `acao`; `useAtualizarTransacao` de `lib/hooks`.
- Produces: rota `paths.empresaConciliacao` com conteúdo real.

- [ ] **Step 1: O teste que falha — e ele prova a MUTAÇÃO, não a tela**

```ts
test('conferir um lancamento manda efetivada=true para a linha certa', async ({ page }) => {
  const patches: Array<{ url: string; corpo: unknown }> = [];

  await page.route('**/rest/v1/transacoes*', async (route) => {
    if (route.request().method() === 'PATCH') {
      patches.push({ url: route.request().url(), corpo: JSON.parse(route.request().postData() ?? '{}') });
      await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { id: 'alvo-1', tipo: 'saida', efetivada: false, valor: 10, descricao: 'Boleto luz', data: '2026-08-25', categoria_id: null, conta_id: 'c1', espaco_id: 'usuario-mock', setor_id: null, origem: 'manual', origem_metadata: null, boleto_url: null, criado_por: null, criado_em: '', atualizado_em: '' },
      ]),
    });
  });

  await page.goto(`${BASE}/__preview/empresa-conferencia`);
  await expect(page.getByText('Boleto luz')).toBeVisible();   // ancora positiva
  await page.getByRole('button', { name: 'Conferir' }).click();

  await expect.poll(() => patches.length).toBe(1);
  expect(patches[0]?.corpo).toMatchObject({ efetivada: true });
  expect(patches[0]?.url).toContain('alvo-1');   // a linha CERTA, nao qualquer uma
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd app && npm test -- --project=visual empresa-vistas`
Expected: FAIL — rota `/__preview/empresa-conferencia` não existe.

- [ ] **Step 3: Implementar**

```tsx
// app/src/features/empresa/pages/ConferenciaPage.tsx
import { ListaDeLancamentos } from '../components/ListaDeLancamentos';
import { useAtualizarTransacao } from '../../../lib/hooks';

export function ConferenciaPage() {
  const atualizar = useAtualizarTransacao();

  return (
    <section className="flex flex-col gap-4">
      <header>
        <h1 className="text-xl font-semibold">Conferência</h1>
        <p className="text-sm opacity-70">
          Lançamentos ainda não conferidos. Conferir marca o lançamento como
          liquidado — não importa extrato bancário.
        </p>
      </header>
      <ListaDeLancamentos
        filtro={{ efetivada: false }}
        vazio="Nada pendente de conferência."
        idDoTotal="total-a-conferir"
        acao={{
          rotulo: 'Conferir',
          aoClicar: (t) => atualizar.mutate({ id: t.id, alteracoes: { efetivada: true } }),
        }}
      />
    </section>
  );
}
```

⚠️ Confira a assinatura real de `useAtualizarTransacao` em `lib/hooks/` antes de
escrever a chamada — ela vem de `criarHooksCrud` (`lib/hooks/crud.ts`) e o
formato do argumento pode não ser `{ id, alteracoes }`. Ajuste o código à
assinatura que existe; **não** mude o hook para caber neste plano.

- [ ] **Step 4: Rotas** — preview `previewEmpresaConferencia` (com o
`ContextoEspacoAtivo.Provider`, como na Task 3) e a protegida em
`router.tsx:291`, trocando a `div` de Conciliação.

- [ ] **Step 5: Rodar e ver passar**

Run: `cd app && npm test -- --project=visual empresa-vistas`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add app/src/features/empresa/pages/ConferenciaPage.tsx app/src/routes app/src/features/empresa/lazy.ts app/tests/visual/empresa-vistas.spec.ts
git commit -m "feat(empresa): aba Conferencia, com prova da mutacao"
```

---

## Task 5: Agregação pura e a aba DRE

A DRE é agregação, não tela: a lógica sai para função pura em `lib/`, provada
sem React e sem rede. A tela só desenha o que a função devolve.

**Files:**
- Create: `app/src/lib/agregacao.ts`, `app/tests/agregacao.spec.ts`, `app/src/features/empresa/pages/DrePage.tsx`
- Modify: `app/src/routes/paths.ts`, `app/src/routes/router.tsx:292`, `app/src/features/empresa/lazy.ts`

**Interfaces:**
- Consumes: `Transacao` de `types`.
- Produces: `agregarPorCategoria(itens: Transacao[]): LinhaDre[]` e `resultado(itens: Transacao[]): { receita: number; despesa: number; saldo: number }`, com `LinhaDre = { categoriaId: string | null; receita: number; despesa: number; saldo: number }`.

- [ ] **Step 1: O teste que falha**

```ts
// app/tests/agregacao.spec.ts
import { expect, test } from 'playwright/test';
import { agregarPorCategoria, resultado } from '../src/lib/agregacao';
import type { Transacao } from '../src/types';

function t(p: Partial<Transacao>): Transacao {
  return { id: 'x', espaco_id: 'e', conta_id: 'c', categoria_id: null, valor: 0, tipo: 'saida', descricao: '', data: '2026-08-01', origem: 'manual', origem_metadata: null, boleto_url: null, efetivada: true, setor_id: null, criado_por: null, criado_em: '', atualizado_em: '', ...p } as Transacao;
}

test('soma receita e despesa por categoria, sem misturar', () => {
  const linhas = agregarPorCategoria([
    t({ categoria_id: 'a', tipo: 'entrada', valor: 100 }),
    t({ categoria_id: 'a', tipo: 'saida', valor: 30 }),
    t({ categoria_id: 'b', tipo: 'saida', valor: 70 }),
  ]);
  expect(linhas.find((l) => l.categoriaId === 'a')).toMatchObject({ receita: 100, despesa: 30, saldo: 70 });
  expect(linhas.find((l) => l.categoriaId === 'b')).toMatchObject({ receita: 0, despesa: 70, saldo: -70 });
});

test('centavos: 0.1 + 0.2 nao pode virar 0.30000000000000004', () => {
  const r = resultado([t({ tipo: 'entrada', valor: 0.1 }), t({ tipo: 'entrada', valor: 0.2 })]);
  expect(r.receita).toBe(0.3);
});

test('categoria nula tem linha propria, nao some', () => {
  const linhas = agregarPorCategoria([t({ categoria_id: null, tipo: 'saida', valor: 5 })]);
  expect(linhas).toHaveLength(1);
  expect(linhas[0]?.categoriaId).toBe(null);
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd app && npm test -- --project=unit agregacao`
Expected: FAIL — módulo não existe.

- [ ] **Step 3: Implementar**

```ts
// app/src/lib/agregacao.ts
import type { Transacao } from '../types';

export interface LinhaDre {
  categoriaId: string | null;
  receita: number;
  despesa: number;
  saldo: number;
}

/** Centavos inteiros durante a soma; divide só na saída. Float diverge do numeric do Postgres. */
function emCentavos(valor: number): number {
  return Math.round(valor * 100);
}

export function agregarPorCategoria(itens: Transacao[]): LinhaDre[] {
  const mapa = new Map<string | null, { receita: number; despesa: number }>();
  for (const t of itens) {
    const atual = mapa.get(t.categoria_id) ?? { receita: 0, despesa: 0 };
    if (t.tipo === 'entrada') atual.receita += emCentavos(t.valor);
    else atual.despesa += emCentavos(t.valor);
    mapa.set(t.categoria_id, atual);
  }
  return [...mapa.entries()].map(([categoriaId, v]) => ({
    categoriaId,
    receita: v.receita / 100,
    despesa: v.despesa / 100,
    saldo: (v.receita - v.despesa) / 100,
  }));
}

export function resultado(itens: Transacao[]): { receita: number; despesa: number; saldo: number } {
  let receita = 0;
  let despesa = 0;
  for (const t of itens) {
    if (t.tipo === 'entrada') receita += emCentavos(t.valor);
    else despesa += emCentavos(t.valor);
  }
  return { receita: receita / 100, despesa: despesa / 100, saldo: (receita - despesa) / 100 };
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `cd app && npm test -- --project=unit agregacao`
Expected: PASS — 3 testes.

- [ ] **Step 5: Prova por mutação**

Trocar `Math.round(valor * 100)` por `valor` e rodar: o teste dos centavos
**tem de** ficar vermelho. Desfazer com `sed` inverso, nunca `git checkout --`:

```bash
cd app && sed -i 's/^  return valor;$/  return Math.round(valor * 100);/' src/lib/agregacao.ts
```

- [ ] **Step 6: A tela**

`DrePage.tsx` consome `useTransacoes({ dataInicio, dataFim })` do período
escolhido, passa por `agregarPorCategoria`, e desenha a tabela dentro de um
container com `overflow-x: auto` (constraint de responsividade — o corpo da
página nunca rola na horizontal). Cabeçalho com receita, despesa e saldo vindos
de `resultado()`. **Invocar `frontend-design` antes de escrever.**

- [ ] **Step 7: Rota** — `router.tsx:292`, trocando a `div` de DRE, mais o preview.

- [ ] **Step 8: Commit**

```bash
git add app/src/lib/agregacao.ts app/tests/agregacao.spec.ts app/src/features/empresa/pages/DrePage.tsx app/src/routes app/src/features/empresa/lazy.ts
git commit -m "feat(empresa): DRE gerencial por categoria (microprocesso 2.3)"
```

---

## Task 6: Painel

Resumo do que as outras vistas detalham: resultado do mês, o que está a pagar, o
que está a receber, e atalho para cada aba.

**Files:**
- Create: `app/src/features/empresa/pages/PainelPage.tsx`
- Modify: `app/src/routes/router.tsx:288`, `app/src/features/empresa/lazy.ts`

**Interfaces:**
- Consumes: `resultado()` da Task 5; `useTransacoes` com filtro.
- Produces: rota `paths.empresaPainel` com conteúdo real.

- [ ] **Step 1: `frontend-design` antes de escrever.** Esta é a primeira tela que o cliente vê ao entrar — é onde a ousadia visual deve se concentrar. As outras abas são tabelas; esta carrega o elemento memorável.

- [ ] **Step 2: Implementar** usando `StatTile` de `components/charts` (já existe, usado pela `GastosPage`) para os três números, e três atalhos para A pagar, A receber e DRE.

- [ ] **Step 3: Teste visual** — âncora positiva no valor do saldo **antes** de qualquer `toHaveCount(0)`: os três `toHaveCount(0)` do plano original da T7 passavam numa página em branco, e é o mesmo erro aqui.

- [ ] **Step 4: Commit**

```bash
git add app/src/features/empresa/pages/PainelPage.tsx app/src/routes app/src/features/empresa/lazy.ts app/tests/visual/empresa-vistas.spec.ts
git commit -m "feat(empresa): Painel com fluxo de caixa resumido (microprocesso 12.5)"
```

---

## Task 7: Lançamentos da empresa

A máquina que alimenta todas as vistas acima. **Não** é a `GastosPage`
reaproveitada inteira: aquela página é acoplada ao conceito FLUXO do app pessoal
(`Eclusa`, `GotaCriacao`, `LequeMagnetico`, `Reservatorio`,
`DonutGastosPorCategoria`, `AddOrcamentoDialog`). O que se reaproveita são os
**componentes**.

**Files:**
- Create: `app/src/features/empresa/pages/LancamentosPage.tsx`
- Modify: `app/src/features/empresa/AppShellEmpresa.tsx:33-40`, `paths.ts`, `router.tsx`, `lazy.ts`

**Interfaces:**
- Consumes: `ListaGastos`, `AddGastoDialog`, `FiltrosGastos` de `features/gastos/components/`; `useGastosData` de `features/gastos/`.
- Produces: rota `paths.empresaLancamentos`; item `{ para: paths.empresaLancamentos, rotulo: 'Lançamentos', Icone: Receipt }` na navegação.

- [ ] **Step 1: Conferir o que os componentes exigem.** Ler `features/gastos/components/ListaGastos.tsx` e `AddGastoDialog.tsx` e anotar as props reais. Se algum depender de orçamento (conceito pessoal), passar o mínimo ou extrair a parte reusável — **sem** quebrar a `GastosPage`, que continua no ar para o app pessoal.

- [ ] **Step 2: Medir a linha de base ANTES de mexer**

Run: `cd app && npm test -- --project=visual gastos`
Expected: PASS — **anote o número de testes**.

- [ ] **Step 3: Implementar a página**, reusando os componentes com `useGastosData`, que já resolve o espaço ativo por `useEspacoAtivo()` — no espaço de empresa ela lista os lançamentos da empresa sem código extra.

- [ ] **Step 4: Item de navegação** em `AppShellEmpresa.tsx`, entre `Painel` e `A pagar`.

- [ ] **Step 5: Regressão do app pessoal**

Run: `cd app && npm test -- --project=visual gastos`
Expected: PASS, **com o mesmo número do Step 2**. Se caiu, você quebrou a aba pessoal ao mexer nos componentes — conserte antes de seguir.

- [ ] **Step 6: Commit**

```bash
git add app/src/features/empresa app/src/routes
git commit -m "feat(empresa): aba Lancamentos, a base que alimenta as vistas"
```

---

## Task 8: Migration — orçamento por centro de custo

⚠️ **Esta é a task de maior risco do plano.** É da mesma família da Task 3 do
plano anterior, que levou **5h18 com 4 rodadas de correção**. É RLS, não UI.

**Nenhum verbo novo.** O enum `permissao_cargo` é fechado e
`app/tests/permissoes.spec.ts` exige ponto de aplicação para cada verbo — um
verbo novo sem mecanismo deixa a suíte vermelha de propósito. O recorte de
orçamento sai do **escopo** (`espacos_escopo_tudo` / `meus_setores`), como o de
`transacoes`.

**Files:**
- Create: `supabase/migrations/0037_orcamento_por_setor.sql`, `supabase/migrations/rollback/0037_down.sql`, `app/tests/migration-0037.spec.ts`
- Modify: `app/src/types/orcamento.ts`, `app/src/types/database.ts`

**Interfaces:**
- Consumes: `public.espacos_meus()`, `public.espacos_escopo_tudo()`, `public.meus_setores()`, `public.espacos_sem_setor()` — todas da 0032.
- Produces: coluna `orcamentos.setor_id uuid null` com FK composta; policies `orcamentos_select`, `orcamentos_insert`, `orcamentos_update`, `orcamentos_delete` recortadas por escopo.

- [ ] **Step 1: Remedir o estado real da tabela — medição velha não vale (regra 1.7)**

```bash
cd "/c/Users/felip/Documents/app financ/.claude/worktrees/empresa-2a"
ls supabase/migrations/ | tail -3          # confirme que 0035 e 0036 existem; se nao, ajuste a numeracao
grep -rn "alter table.*orcamentos" supabase/migrations/ | tail -10
grep -rn "policy.*orcamentos" supabase/migrations/ | tail -10
```

`0003_tables.sql:90-98` cria `orcamentos` com `usuario_id` e
`unique (usuario_id, categoria_id, mes_referencia)`, mas migrations posteriores
acrescentaram `espaco_id` (o tipo é `RegistroEspaco`). **Anote no relatório o
estado real que você encontrou** antes de escrever uma linha de SQL — inclusive
se a unicidade atual já considera `espaco_id`.

- [ ] **Step 2: O teste que falha, provando os DOIS sentidos**

Regra do projeto: testar só quem pode é não testar. O arquivo espelha
`app/tests/migration-0032.spec.ts` (PGlite). Casos obrigatórios:

1. dono do espaço **lê** orçamento de qualquer setor → visível;
2. membro com escopo `tudo` **lê** orçamento de outro setor → visível;
3. membro com escopo `setor` **lê** orçamento do próprio setor → visível;
4. membro com escopo `setor` **lê** orçamento de OUTRO setor → **invisível**;
5. membro com escopo `proprios` **lê** orçamento de qualquer setor → **invisível**;
6. empresa sem nenhum setor cadastrado → orçamento com `setor_id` nulo é visível (caso 3 da nota da 0031, via `espacos_sem_setor()`);
7. membro com escopo `setor` **escreve** orçamento em outro setor → **recusado**.

⚠️ Toda asserção dentro de `comoUsuario`. Asserção fora roda como superusuário e
bypassa RLS — é defeito, não atalho.

- [ ] **Step 3: Rodar e ver falhar**

Run: `cd app && npm test -- --project=unit migration-0037`
Expected: FAIL — a migration não existe.

- [ ] **Step 4: Escrever a migration**

Cabeçalho no padrão da 0031 (bloco de comentário explicando a decisão e os casos
de nulo). Corpo, seguindo o padrão de `transacoes_select` (`0032:286-302`):

```sql
alter table public.orcamentos
  add column if not exists setor_id uuid;

-- FK COMPOSTA, mesma razao da 0031: `setor_id uuid references setores(id)`
-- sozinho deixaria amarrar um orcamento da Acme a um setor da concorrente.
alter table public.orcamentos
  add constraint orcamentos_setor_do_mesmo_espaco
  foreign key (espaco_id, setor_id) references public.setores (espaco_id, id)
  on delete set null;

comment on column public.orcamentos.setor_id is
  'Centro de custo do orcamento (microprocesso 2.1). Nulo = orcamento da empresa inteira, ou espaco pessoal.';

drop policy if exists orcamentos_select on public.orcamentos;
create policy orcamentos_select on public.orcamentos
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or setor_id in (select public.meus_setores())
      or (setor_id is null and espaco_id in (select public.espacos_sem_setor()))
    )
  );
```

Repetir a mesma perna de escopo em `insert` (`with check`), `update`
(`using` **e** `with check`) e `delete`. **Policy de UPDATE sem `with check`
não é buraco** — o Postgres aplica o `using` à linha nova —, mas escreva o
`with check` explícito: é blindagem para quando o `using` mudar.

Escrever também `supabase/migrations/rollback/0037_down.sql`, no padrão de
`rollback/0031_down.sql`.

- [ ] **Step 5: Rodar e ver passar**

Run: `cd app && npm test -- --project=unit migration-0037`
Expected: PASS — os 7 casos.

- [ ] **Step 6: Prova por mutação da policy — obrigatória**

A regra 1.9b do ROADMAP não dispensa isto: prova por mutação em policy de
permissão foi **o único mecanismo** que pegou o roubo de autoria, que sobreviveu
a três versões da policy.

Apague a perna `or setor_id in (select public.meus_setores())` do `select` e
rode: o caso 3 **tem de** ficar vermelho. Depois apague
`espaco_id in (select public.espacos_escopo_tudo())` e rode: o caso 2 **tem de**
ficar vermelho. Se algum passar sem a perna, o teste não alcança a policy.

Desfazer com `sed` inverso ou reescrevendo a linha. **Nunca `git checkout --`.**

Cuidado com o falso vermelho: a policy de SELECT também se aplica quando um
UPDATE/DELETE lê a linha pelo `WHERE` (armadilha 5.5). Se um caso de escrita
ficar vermelho ao mutar o SELECT, confirme qual policy realmente reprovou antes
de concluir.

- [ ] **Step 7: Tipos**

`types/orcamento.ts` e `types/database.ts` ganham `setor_id: UUID | null`.
Se `NovaOrcamento` derivar de `CriacaoEspaco<Orcamento>`, conferir se `setor_id`
deve entrar em `CamposGeradosEspaco` (`common.ts:80`) ou ser `Omit` local — foi
a armadilha do item 5 da onda 4+5 com `transacoes.setor_id`.

- [ ] **Step 8: Commit**

```bash
git add supabase/migrations/0037_orcamento_por_setor.sql supabase/migrations/rollback/0037_down.sql app/tests/migration-0037.spec.ts app/src/types
git commit -m "feat(empresa): orcamento por centro de custo (microprocessos 2.1 e 2.6)

RLS provada nos dois sentidos, com prova por mutacao das duas pernas de
escopo. FK composta (espaco_id, setor_id) pela mesma razao da 0031.
Nenhum verbo novo: o enum permissao_cargo e fechado e o varredor de pontos
de aplicacao reprovaria verbo sem mecanismo."
```

- [ ] **Step 9: Aplicar em produção — instrução por instrução, com ensaio a seco**

Nunca mande o arquivo inteiro numa query só: em 31/07 a 0018 foi enviada assim,
o Postgres respondeu COMMIT ok e **nada mudou**. E liste as instruções antes de
aplicar: em 01/08 o separador descartou em silêncio todo comando precedido de
comentário, reportando 14 de 24.

Conexão pelo pooler `aws-1-sa-east-1.pooler.supabase.com:5432`, usuário
`postgres.ngqebrprfnxbkrcbptns`. Depois de aplicar, **releia o banco** e
confirme a coluna e as quatro policies.

---

## Task 9: Orçamento por centro — a tela

**Files:**
- Modify: a tela de orçamentos existente (localizar com `graphify explain "AddOrcamentoDialog"`), `app/src/lib/services/orcamentos.ts`
- Test: `app/tests/visual/orcamento-centro.spec.ts` (criar)

**Interfaces:**
- Consumes: `orcamentos.setor_id` da Task 8; `useSetores` (se existir — confirmar; senão, listar setores via `lib/services/hierarquia.ts`).
- Produces: seletor de centro de custo no diálogo de orçamento; comparativo orçado × realizado por setor.

- [ ] **Step 1: `frontend-design`.** Tela reformulada conta como UI nova para a skill, e o hook não vai te avisar (matcher só `Write`).

- [ ] **Step 2: Teste visual que prova o POST**, capturando `postData()` de `**/rest/v1/orcamentos*` e assertando que o corpo carrega `setor_id`. Prova por mutação: omitir `setor_id` do insert deixa o teste vermelho. É o mesmo formato do item 3 da onda 4+5.

- [ ] **Step 3: Seletor de setor** no diálogo, com opção "Empresa inteira" mapeando para `null`. No espaço **pessoal** o seletor não aparece — lá não há setor, e forçá-lo criaria cadastro que a pessoa física nunca pediu (mesma razão do caso 1 da nota da 0031).

- [ ] **Step 4: Orçado × realizado (microprocesso 2.6)** — reusar `agregarPorCategoria` da Task 5 para o realizado e comparar com o limite do orçamento do mesmo setor e mês.

- [ ] **Step 5: Regressão do app pessoal**

Run: `cd app && npm test -- --project=visual orcamento`
Expected: PASS — o Volt pessoal não pode piorar.

- [ ] **Step 6: Commit**

```bash
git add app/src app/tests
git commit -m "feat(empresa): centro de custo no orcamento, com orcado x realizado"
```

---

## Task 10: Migration — meta por setor e responsável

Mesmo risco e mesmo rigor da Task 8.

**Files:**
- Create: `supabase/migrations/0038_meta_por_setor.sql`, `supabase/migrations/rollback/0038_down.sql`, `app/tests/migration-0038.spec.ts`
- Modify: `app/src/types/meta.ts`, `app/src/types/database.ts`

**Interfaces:**
- Consumes: as mesmas funções da 0032 usadas na Task 8.
- Produces: `metas.setor_id uuid null` (FK composta) e `metas.responsavel_id uuid null` (references `auth.users`, **`on delete set null`** — nunca cascade: apagar a conta não pode apagar a meta da empresa); policies recortadas.

- [ ] **Step 1: Remedir** — `ls supabase/migrations/ | tail -3` e conferir o estado real de `metas`.

- [ ] **Step 2: Teste dos dois sentidos**, espelhando os 7 casos da Task 8, mais um específico: **meta com responsável apagado** (`responsavel_id` vira nulo) continua visível e não quebra a tela.

⚠️ `metas.status` é escrito pelo **gatilho do banco** (migration 0017); o cliente
só escreve `status_manual`. Não mexa nisso, e não escreva `status` no insert.

- [ ] **Step 3 a 6:** mesmos passos da Task 8 — rodar/falhar, escrever, rodar/passar, prova por mutação das duas pernas de escopo com `sed` inverso.

- [ ] **Step 7: Commit e aplicação** no mesmo rito da Task 8 (instrução por instrução, ensaio a seco, releitura do banco).

---

## Task 11: Metas da empresa — a tela

**Files:**
- Modify: `app/src/features/metas/pages/MetasPage.tsx`, `app/src/lib/services/metas.ts`
- Test: `app/tests/visual/meta-empresa.spec.ts` (criar)

**Interfaces:**
- Consumes: `metas.setor_id` e `metas.responsavel_id` da Task 10; `useMembros` (já existe, usado pela `PessoasPage`).
- Produces: campos de setor e responsável no formulário de meta; `metaEstaConcluida` de `lib/metas.ts` permanece o único critério de "concluída" na UI.

- [ ] **Step 1: `frontend-design`.**

- [ ] **Step 2:** Campos de setor e responsável, o de responsável alimentado por `useMembros`. No espaço pessoal, nenhum dos dois aparece.

- [ ] **Step 3: Teste visual** provando o POST com `setor_id` e `responsavel_id`, com prova por mutação.

- [ ] **Step 4: Regressão** — `npm test -- --project=visual metas`, sem queda.

- [ ] **Step 5: Commit** — `feat(empresa): metas por setor e responsavel (microprocesso 1.2)`.

---

## Task 12: Análises por setor, estados vazios e roteiro da demonstração

Batelada: são edições pequenas do mesmo formato, e a skill do SDD manda agrupá-las
num despacho só em vez de uma por tela.

**Files:**
- Create: `app/src/features/empresa/components/EstadoEmConstrucao.tsx`, `docs/ROTEIRO-DEMO-2508.md`
- Modify: `app/src/features/analises/pages/AnalisesPage.tsx`, `app/src/routes/router.tsx:293` (aba Consultor)

- [ ] **Step 1: `frontend-design`** — o estado "em construção" é a tela que o cliente vai encontrar se sair do roteiro. Ela precisa parecer decisão de produto, não obra abandonada: nomear o que virá e em que ordem, sem prometer data.

- [ ] **Step 2: `EstadoEmConstrucao`** recebe `titulo`, `oQueVira` e o microprocesso que cobrirá, e substitui a última `<div>` de uma palavra (Consultor, `router.tsx:293`).

- [ ] **Step 3: Análises recortada por setor** — os gráficos existentes sobre dado já filtrado pelo RLS. Nenhum código de permissão novo: se aparecer, é sinal de que você está recodificando o recorte que o banco já faz.

- [ ] **Step 4: Roteiro da demonstração** em `docs/ROTEIRO-DEMO-2508.md`, com o ciclo do critério de sucesso do spec (criar setor → cargo com escopo → cadastrar pessoa → entrar como ela → ver o lançamento sumir), os microprocessos cobertos por aba, e a frase pronta sobre o que é roadmap declarado.

- [ ] **Step 5: Verificação de que não sobrou nenhuma `div` de uma palavra**

```bash
cd "/c/Users/felip/Documents/app financ/.claude/worktrees/empresa-2a"
grep -nE 'element: <div>' app/src/routes/router.tsx || echo "OK: nenhuma div placeholder restante"
```

- [ ] **Step 6: Commit** — `feat(empresa): analises por setor, estados em construcao e roteiro da demo`.

---

## Task 13: O portão e a revisão ampla

- [ ] **Step 1: Portão completo**, de dentro de `app/`:

```bash
npm run lint && npm run build && npm test -- --project=unit
npm test -- --project=visual-empresa
npm test -- --project=visual
```

Linha de base a bater ou superar: `unit` **478** (era o número do commit
publicado; com as tasks acima o total sobe — o que não pode é haver falha),
`visual-empresa` **67**, `visual` **153**.

⚠️ Falha na suíte `visual` sob carga é frequentemente **timing**, não defeito:
`mare.spec.ts:279` e `:305`, `fluxo-visual.spec.ts:159`, `ditado-voz.spec.ts:80`
e possivelmente `nota-fiscal.spec.ts:188`. **Re-rode com `--workers=1` antes de
reportar qualquer uma como falha.**

- [ ] **Step 2: Revisão ampla da branch — NÃO CORTAR.** No modelo mais capaz, com `superpowers:requesting-code-review`. A T9b foi publicada sem ela e tinha 1 Crítico e 11 Importantes já no ar. Apontar o revisor para as linhas de minor diferido e de achado parqueado do ledger, para ele triar o que bloqueia merge.

- [ ] **Step 3: `superpowers:finishing-a-development-branch`** para decidir a integração. **Nada vai para `master` antes do portão inteiro verde** — `master` é auto-deploy para produção.

---

## Self-Review

**Cobertura do spec.** Entrega 6 → Task 7. Entrega 7 → Tasks 2, 3, 4, 5, 6.
Entrega 8 → Tasks 8, 9, 10, 11. Entrega 9 → Task 12. Entrega 10 → Task 13.
Entregas 1 a 5 → plano `2026-08-20-empresa2b-cargos-e-permissoes.md`, declaradas
como pré-requisito no cabeçalho. **Sem lacuna.**

**Placeholders.** Nenhum "TBD", "similar à Task N" ou "trate os casos de borda".
Onde o plano manda conferir algo no código (assinatura de
`useAtualizarTransacao`, props de `ListaGastos`, estado real de `orcamentos`),
é instrução deliberada de remedição — regra 1.7 — e não substituto de conteúdo:
o passo diz exatamente o que medir e o que fazer com a medida.

**Consistência de tipos.** `FiltroTransacoes` com `efetivada?: boolean` e
`setorId?: UUID | null` (Task 1) é o que as Tasks 2, 3 e 4 consomem.
`agregarPorCategoria`/`resultado` (Task 5) têm a mesma assinatura nas Tasks 6 e 9.
`ListaDeLancamentos` recebe `filtro`, `vazio`, `idDoTotal`, `acao` nas quatro
telas que a usam. As funções SQL citadas (`espacos_meus`, `espacos_escopo_tudo`,
`meus_setores`, `espacos_sem_setor`) existem na 0032, nas linhas 55, 116, 137 e
163 — nenhuma inventada.

**Risco declarado.** As Tasks 8 e 10 são da família da Task 3 do plano anterior
(5h18, 4 rodadas). Se o relógio apertar, a ordem de corte do spec (seção 10)
manda adiar a Task 10 e 11 (Metas) mantendo 8 e 9 (Orçamento) — é o que fala com
controladoria, que é quem o cliente atende.
