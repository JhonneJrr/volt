# Projetos — ficha de investimento × retorno (fase 1: simular) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Abrir o setor 7 do mapa (Operações — projetos e OS) por uma ficha que **simula**: o dono digita quanto investiu e quanto espera receber, e a tela responde saldo previsto e margem — por projeto e para a carteira inteira — dentro de uma aba Orçamento que passa a ter três sub-abas (Gasto | Receita | Projetos).

**Architecture:** Uma tabela nova (`public.projetos`, migration `0051`) com RLS no molde exato da `0030` — lê qualquer membro, escreve só o dono. Toda a conta vive em duas funções puras em `app/src/lib/projetos.ts` (centavos inteiros, `margem: null` quando não há receita prevista); `lib/services/projetos.ts` é a única porta ao backend e `lib/hooks/useProjetos.ts` a envolve em React Query com toasts. Na UI, `OrcamentoPage.tsx` ganha a barra de sub-abas copiada de `PendenciasPage.tsx` (estado em `?aba=`), e o painel novo `ProjetosDoEspaco.tsx` desenha a lista/ficha; `AddProjetoDialog.tsx` é o formulário do dono. `transacoes` **não é tocada** — medir é a fase 2.

**Tech Stack:** Postgres 17.6 (Supabase) + PGlite para provar SQL; React 19 + TypeScript strict, TanStack Query, react-router (`useSearchParams`), Tailwind (tokens do tema empresa), Playwright (`playwright/test`, projetos `unit`, `visual-empresa`, `visual`).

**Spec:** `docs/superpowers/specs/2026-09-03-projetos-fase1-design.md` (commit `fa374a1`) — decisões do dono em 03/09 por AskUserQuestion, **não re-litigar**.

---

## Global Constraints

Valem para **todas** as tarefas. Cada tarefa herda esta seção inteira.

**Banco e migration**

- A migration é a **`0051`** (a mais alta hoje é `0050_cargo_admin_protegido.sql`), com rollback em `supabase/migrations/rollback/0051_down.sql`.
- **Arquivo em ASCII puro** — sem acento em comentário, em `comment on` ou em qualquer literal. É o que a `0030` faz, e é a defesa contra a armadilha da `0018` (acento decodificado errado virou `Alimenta<FFFD><FFFD>o` no banco). Se um acento for inevitável, vai como escape Unicode `U&'...\00E7...'`.
- **A `0051` é escrita e provada SÓ em PGlite nesta fase. NENHUMA tarefa deste plano aplica a `0051` em produção.** A aplicação é a Tarefa 11, marcada, que só roda com autorização explícita do dono na hora.
- Grants finos **depois** de qualquer martelo, no mesmo bloco (regra do `CLAUDE.md`, comentada na `0030:159-164`).
- `with check` explícito nas policies de UPDATE — blindagem, não conserto.

**Código**

- `lib/` é a **única porta** ao backend. Componentes não importam `@supabase/supabase-js`.
- **Nenhuma checagem de permissão do lado do app.** Quem decide é o banco (mesmo princípio escrito em `services/hierarquia.ts:9-15`). O que a UI faz é **não oferecer** o que a policy recusaria — coisa diferente de autorizar.
- **Somas de dinheiro em centavos inteiros** (`Math.round(v * 100)`), como `lib/agregacao.ts:17-19`.
- `cn()` **não** usa tailwind-merge: classe da base do componente vence a que você passa. Não tente sobrescrever `padding` de `GlassCard` por `className`.
- TypeScript strict; zero avisos novos de `jsx-a11y`.

**Testes (política vigente do dono, 02/09 — `feedback-testes-de-fumaca-volt`)**

- **Unit nas funções puras** + **unit da migration em PGlite** + **UM (1) teste de fumaça de browser** para a fase inteira. Nada de simular ponteiro, arrasto, hover ou fluxo de formulário inteiro no browser.
- **Todo `expect` negativo precisa de âncora positiva na mesma prova** (`feedback-teste-verde-falso`). Um teste que só afirma ausência passa quando a tela não renderiza nada.
- Import é `from 'playwright/test'` — `@playwright/test` **não** está instalado.
- **Nunca rodar duas suítes ao mesmo tempo** (nem `npm test`, que roda as três juntas). Contenção pelo dev server já produziu 174 e 128 falsas falhas em 27/08 e uma falsa falha isolada em 28/08. **Uma suíte por vez, em foreground.**
- `| tail` mascara o exit code do Playwright. **Leia a linha `N failed`**, nunca o status.

**Textos fixos (copiar literalmente)**

| Onde | Texto |
|---|---|
| Título do painel | `Projetos` |
| Rótulo de microprocesso | `codigo="1.6 · 7.7"` `texto="investimento × retorno"` |
| Subtítulo obrigatório | `simulação — números digitados, não apurados` |
| Vazio | `Nenhum projeto cadastrado ainda.` |
| Vazio, complemento (só dono) | `Cadastre um projeto com o quanto você investiu e o quanto espera receber — a ficha calcula o saldo e a margem.` |
| Erro genérico | `Não consegui carregar os projetos agora.` |
| Erro "tabela ausente" | `A ficha de projetos ainda não foi publicada nesta empresa. Fale com quem cuida do sistema.` |
| Selo | `encerrado` |
| Margem indefinida | `—` |
| Linha viva sem receita | `sem receita prevista — margem indefinida` |
| Botões | `Novo projeto` · `Salvar projeto` · `Salvar alterações` · `Excluir projeto` · `Cancelar` |
| Toasts | `Projeto criado` · `Projeto salvo` · `Projeto apagado` |
| Erros de formulário | `Dê um nome ao projeto.` · `Valor inválido — use um número maior ou igual a zero.` · `A data de fim não pode ser antes do início.` |

**Commits**

- Um commit por tarefa, mensagem em **pt-BR sem acento** (padrão do repo), **sem `Co-Authored-By`** e **sem nenhuma menção a IA**.
- **NENHUM `git push` neste plano.** A ordem vigente do dono é não publicar.

**Ordem de publicação e degradação (decisão desta fase)**

Enquanto a tabela não existir em produção, o `select` de `projetos` volta erro do PostgREST (`PGRST205`, "Could not find the table ... in the schema cache" — a mesma família que mordeu o `setor_id` antes da `0037`). A decisão, implementada na Tarefa 6, é:

1. `ehTabelaAusente(erro)` (função pura, Tarefa 2) reconhece `PGRST205` / `PGRST204` / `42P01`.
2. O painel Projetos mostra o cartão de erro com o texto **"tabela ausente"** acima, `role="alert"` — feio, mas honesto, e sem tela branca.
3. Com a query em erro, o botão **"Novo projeto" não aparece** — nunca oferecer um insert que vai falhar.
4. As sub-abas **Gasto** e **Receita** continuam intactas: só o painel ativo é montado, então o erro de Projetos não alcança as outras duas.

**Pisos do portão de fecho (medidos hoje)**

| Suíte | Piso atual | Depois desta fase |
|---|---|---|
| `unit` | 847 | ≥ 859 (5 da migration + 7 das puras) |
| `visual-empresa` | 494 | 495 (o smoke novo; `metas-de-receita` continua com 1) |
| `visual` | 218 + 2 skip | 218 + 2 skip (intocada) |

**Falha conhecida, pré-existente, NÃO é regressão:** `visual-empresa/eixo-saida-entrada.spec.ts:155` cai em strict-mode violation (dois links "Venda de setembro" na página). Já está registrada como dívida; não conserte dentro desta fase e não a conte como regressão no fecho.

---

## Direção de design (frontend-design — leia antes das Tarefas 5, 6 e 7)

O Volt Empresa **já tem** uma direção estética aprovada pelo dono: dashboard de terminal financeiro, tema claro, roxo do Volt. Esta fase **não abre** essa decisão; ela se encaixa nela. O que segue é o plano de tokens da fase, para que as três tarefas de UI cheguem à mesma página.

- **Cor:** só os tokens que já existem — `bg-surface`, `border-border-glass`, `text-text-primary` / `text-text-secondary` / `text-text-muted`, `text-positive`, `text-negative`, `accent-strong` (o sublinhado da aba ativa). **Nenhum hex novo.**
- **Tipo:** número **sempre** em `font-dado` + `num` (tabular), alinhado à direita. Rótulo de coluna e eyebrow em `text-[9.5px] font-semibold tracking-[0.16em] uppercase text-text-muted` — o mesmo tratamento de `RotuloDeMicroprocesso`, que é o vocabulário da casa.
- **Layout:** a ficha é uma **tabela** de verdade (`<table>` com `<caption class="sr-only">`), não um mosaico de cartões: seis colunas comparáveis linha a linha é exatamente o que uma tabela faz melhor que qualquer outra forma. Ela mora num `GlassCard padding="none" className="overflow-x-auto"` — o mesmo casco que `OrcadoXRealizado.tsx:164` usa, e é o que garante que o conteúdo largo role dentro do cartão em vez de estourar a página no celular.
- **Estrutura:** o `<tfoot>` consolidado separado por uma hairline (`border-t border-border-glass`) — a soma da carteira é do mesmo tipo que as linhas acima, então merece a mesma tabela, não um cartão separado.
- **A ousadia fica em UM lugar só:** a **linha viva** dentro do diálogo (Tarefa 5), que recalcula saldo e margem a cada tecla enquanto o dono digita. É literalmente o pedido do cliente acontecendo na frente dele. Todo o resto — lista, selo, rodapé, barra de sub-abas — é quieto de propósito. Nada de gradiente novo, nada de ícone decorativo, nada de biblioteca de animação.
- **Movimento:** só a transição do painel de sub-aba (fade curto + `translate-y-1`), com `motion-reduce:transition-none`, no idioma que `Eclusa.tsx:96` / `Mar.tsx:136` já usam.
- **Piso de qualidade, sem anunciar:** foco visível (`focus-visible:outline-2 focus-visible:outline-accent`), alvo de toque `min-h-11` nas abas, tabela rolável no mobile, `prefers-reduced-motion` respeitado.

---

### Task 1: Migration `0051` — tabela `projetos`, índices, RLS, grants (SÓ em PGlite)

**Files:**
- Create: `supabase/migrations/0051_projetos.sql`
- Create: `supabase/migrations/rollback/0051_down.sql`
- Test: `app/tests/migration-0051.spec.ts`

**Interfaces:**
- Produces: tabela `public.projetos` com as colunas `id, espaco_id, nome, valor_investido, receita_prevista, data_inicio, data_fim, criado_em`; índices `uq_projetos_espaco_id (espaco_id, id)` e `idx_projetos_espaco_criado (espaco_id, criado_em desc)`; policies `projetos_select` (qualquer membro) e `projetos_insert` / `projetos_update` / `projetos_delete` (só dono).

⚠️ **Esta tarefa NÃO toca produção.** Ela cria arquivos e os prova em PGlite. A aplicação é a Tarefa 11.

- [ ] **Step 1: Escrever o teste que falha**

```ts
// app/tests/migration-0051.spec.ts
import { expect, test } from 'playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PGlite } from '@electric-sql/pglite';
import {
  bancoComMigrationsReais,
  comoUsuario,
  criarUsuario,
  erroDe,
  pastaDasMigrations,
} from './helpers/pglite-rls';

/**
 * A tabela `projetos` (migration 0051, fase 1 de Projetos -- microprocessos
 * `1.6` decisao de investimento e `7.7` encerramento e margem). Cinco provas de
 * COMPORTAMENTO sob o papel `authenticated`, porque a policy e o UNICO lugar
 * desta fase onde um erro nao aparece na tela: a UI so mostra ou esconde botao,
 * quem recusa de verdade e o banco.
 *
 * Molde enxuto da `migration-0049.spec.ts`. Ler: qualquer membro do espaco.
 * Escrever: so o dono -- exatamente a decisao da 0030:108-114 para
 * `setores`/`cargos`, e pelo mesmo motivo pratico.
 */

function arquivoRollback(nome: string): string {
  return readFileSync(join(pastaDasMigrations(), 'rollback', nome), 'utf8');
}

async function espacoComDonoEMembro(db: PGlite) {
  const dono = await criarUsuario(db, { email: `dona-${Date.now()}-${Math.random()}@proj051.local` });
  const membro = await criarUsuario(db, { email: `membro-${Date.now()}-${Math.random()}@proj051.local` });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme 051', false) returning id`,
  );
  const espaco = esp[0].id;
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`,
    [espaco, dono],
  );
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'membro')`,
    [espaco, membro],
  );
  return { dono, membro, espaco };
}

async function contarProjetos(db: PGlite, espaco: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.projetos where espaco_id = $1`,
    [espaco],
  );
  return rows[0].n;
}

test('dono insere e le o proprio projeto -- e os CHECKs barram o lixo', async () => {
  const db = await bancoComMigrationsReais(51);
  const c = await espacoComDonoEMembro(db);
  await comoUsuario(db, c.dono, async () => {
    // Ancora positiva: o caminho normal grava.
    await db.query(
      `insert into public.projetos (espaco_id, nome, valor_investido, receita_prevista)
       values ($1, 'Obra Cliente X', 10000.00, 25000.00)`,
      [c.espaco],
    );
    const { rows } = await db.query<{ nome: string; valor_investido: string }>(
      `select nome, valor_investido from public.projetos where espaco_id = $1`,
      [c.espaco],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].nome).toBe('Obra Cliente X');

    // Nome so de espaco: 23514 (projetos_nome_nao_vazio).
    const vazio = await erroDe(() =>
      db.query(`insert into public.projetos (espaco_id, nome) values ($1, '   ')`, [c.espaco]),
    );
    expect(vazio.code).toBe('23514');

    // NaN passa pelo `check (>= 0)` em numeric -- quem barra e o
    // projetos_valores_nao_nan (mesma rede que a 0017 teve de por em `metas`).
    const nan = await erroDe(() =>
      db.query(
        `insert into public.projetos (espaco_id, nome, valor_investido) values ($1, 'NaN', 'NaN'::numeric)`,
        [c.espaco],
      ),
    );
    expect(nan.code).toBe('23514');

    // Fim antes do inicio: projetos_periodo_coerente.
    const periodo = await erroDe(() =>
      db.query(
        `insert into public.projetos (espaco_id, nome, data_inicio, data_fim)
         values ($1, 'Invertido', '2026-09-10', '2026-09-01')`,
        [c.espaco],
      ),
    );
    expect(periodo.code).toBe('23514');
  });
  // O lixo nao entrou; o bom entrou.
  expect(await contarProjetos(db, c.espaco)).toBe(1);
});

test('membro comum do mesmo espaco LE o projeto do dono', async () => {
  const db = await bancoComMigrationsReais(51);
  const c = await espacoComDonoEMembro(db);
  await comoUsuario(db, c.dono, async () => {
    await db.query(
      `insert into public.projetos (espaco_id, nome) values ($1, 'Obra visivel')`,
      [c.espaco],
    );
  });
  await comoUsuario(db, c.membro, async () => {
    const { rows } = await db.query<{ nome: string }>(`select nome from public.projetos`);
    expect(rows).toHaveLength(1);
    expect(rows[0].nome).toBe('Obra visivel');
  });
});

test('membro comum tentando INSERIR e recusado -- 42501, e o dono continua inserindo', async () => {
  const db = await bancoComMigrationsReais(51);
  const c = await espacoComDonoEMembro(db);
  await comoUsuario(db, c.membro, async () => {
    const erro = await erroDe(() =>
      db.query(`insert into public.projetos (espaco_id, nome) values ($1, 'Do membro')`, [c.espaco]),
    );
    expect(erro.code).toBe('42501');
  });
  // Ancora positiva na MESMA prova: a policy recusa o membro, nao a tabela toda.
  await comoUsuario(db, c.dono, async () => {
    await db.query(`insert into public.projetos (espaco_id, nome) values ($1, 'Do dono')`, [c.espaco]);
  });
  expect(await contarProjetos(db, c.espaco)).toBe(1);
});

test('usuario de OUTRO espaco ve zero linhas -- ausencia, nao erro', async () => {
  const db = await bancoComMigrationsReais(51);
  const c = await espacoComDonoEMembro(db);
  await comoUsuario(db, c.dono, async () => {
    await db.query(`insert into public.projetos (espaco_id, nome) values ($1, 'Segredo')`, [c.espaco]);
  });
  const forasteiro = await criarUsuario(db, { email: 'fora@proj051.local' });
  const { rows: outro } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Outra Acme', false) returning id`,
  );
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`,
    [outro[0].id, forasteiro],
  );
  await comoUsuario(db, forasteiro, async () => {
    // O select NAO estoura -- devolve lista vazia. A distincao entre "erro" e
    // "ausencia" e a que `rls-invariante.spec.ts` documenta no cabecalho.
    const { rows } = await db.query(`select id from public.projetos`);
    expect(rows).toHaveLength(0);
  });
  // Ancora positiva: a linha existe de verdade, so nao para ele.
  expect(await contarProjetos(db, c.espaco)).toBe(1);
});

test('apagar o espaco leva os projetos junto (cascade), e o rollback derruba a tabela', async () => {
  const db = await bancoComMigrationsReais(51);
  const c = await espacoComDonoEMembro(db);
  await comoUsuario(db, c.dono, async () => {
    await db.query(`insert into public.projetos (espaco_id, nome) values ($1, 'Some junto')`, [c.espaco]);
  });
  expect(await contarProjetos(db, c.espaco)).toBe(1);

  await db.query(`delete from public.espacos where id = $1`, [c.espaco]);
  expect(await contarProjetos(db, c.espaco)).toBe(0);

  // O rollback e DESTRUTIVO de propriedade: depois dele a tabela nao existe.
  await db.exec(arquivoRollback('0051_down.sql'));
  const sumiu = await erroDe(() => db.query(`select 1 from public.projetos`));
  expect(sumiu.code).toBe('42P01');
});
```

- [ ] **Step 2: Rodar e ver falhar**

```
cd app && npx playwright test --project=unit tests/migration-0051.spec.ts
```
Esperado: **FAIL** — `relation "public.projetos" does not exist` (42P01) nos cinco testes.

- [ ] **Step 3: Escrever a migration**

```sql
-- supabase/migrations/0051_projetos.sql
-- ============================================================================
-- 0051 -- PROJETOS (fase 1: simular)
--
-- Abre o setor 7 do mapa de processos (Operacoes -- projetos e OS), que nao
-- tinha cobertura nenhuma. Microprocessos `1.6` (decisao de investimento) e
-- `7.7` (encerramento e margem). Spec:
-- docs/superpowers/specs/2026-09-03-projetos-fase1-design.md
--
-- ESCOPO DESTA MIGRATION: uma tabela transversal ao espaco (SEM setor_id, por
-- decisao do dono em 03/09) com os DOIS numeros DIGITADOS -- quanto foi
-- investido e quanto se espera receber. `transacoes` NAO e tocada: carimbar
-- `transacoes.projeto_id` para APURAR o realizado e a fase 2, e nasce de
-- brainstorm proprio.
--
-- ARQUIVO EM ASCII PURO, sem acento em lugar nenhum -- inclusive nos
-- `comment on`. Ver a armadilha da 0018 no CLAUDE.md: acento em migration vai
-- como escape Unicode ou nao vai.
--
-- Molde bloco a bloco: 0030_setores_e_cargos.sql. PG 17.6 (Supabase).
-- Idempotente (`if not exists` / `drop policy if exists`).
-- ============================================================================


-- === Bloco A: a tabela ======================================================
-- numeric(14,2): o mesmo tipo de `orcamentos.limite` e `metas.valor_alvo`
--   (schema.sql:242,257). Dinheiro nunca em float.
-- default 0: da para cadastrar o projeto antes de saber os dois numeros. A
--   ficha mostra "R$ 0,00" honestamente, em vez de um campo obrigatorio
--   artificial.
-- SEM `atualizado_em`: o gatilho `set_atualizado_em` e aplicado por uma lista
--   fixa de tabelas (schema.sql:449) que nao inclui as novas -- uma coluna
--   `atualizado_em` sem gatilho seria uma coluna que MENTE. `setores`/`cargos`
--   (0030) tambem nao tem.
-- SEM enum de status: a UI deriva "encerrado" de
--   `data_fim is not null and data_fim <= hoje`. Estado derivado nunca diverge
--   do dado; um enum exigiria gatilho de reconciliacao, como `metas.status` ja
--   exigiu na 0017.
create table if not exists public.projetos (
  id               uuid          primary key default gen_random_uuid(),
  espaco_id        uuid          not null references public.espacos (id) on delete cascade,
  nome             text          not null,
  valor_investido  numeric(14,2) not null default 0 check (valor_investido >= 0),
  receita_prevista numeric(14,2) not null default 0 check (receita_prevista >= 0),
  data_inicio      date,
  data_fim         date,
  criado_em        timestamptz   not null default now(),
  constraint projetos_nome_nao_vazio check (length(btrim(nome)) > 0),
  -- Em numeric, `NaN >= 0` e VERDADEIRO -- o check de faixa sozinho nao barra
  -- NaN. Mesma rede que a 0017 teve de por em `metas` (schema.sql:270), la
  -- NOT VALID porque veio sobre dado legado; aqui nasce validada.
  constraint projetos_valores_nao_nan check (valor_investido <> 'NaN'::numeric
                                         and receita_prevista <> 'NaN'::numeric),
  constraint projetos_periodo_coerente check (data_fim is null or data_inicio is null
                                              or data_fim >= data_inicio)
);

comment on table public.projetos is
  'Ficha de investimento x retorno por projeto (setor 7 do mapa, microprocessos 1.6 e 7.7). Fase 1: os dois valores sao DIGITADOS, nao apurados de transacoes.';
comment on column public.projetos.valor_investido is
  'Quanto foi investido, em reais. Digitado pelo dono -- nao vem de transacoes nesta fase.';
comment on column public.projetos.receita_prevista is
  'Quanto se espera receber, em reais. Digitado pelo dono. Saldo previsto = receita_prevista - valor_investido.';
comment on column public.projetos.data_fim is
  'Fim previsto ou real. A UI deriva "encerrado" de data_fim <= hoje -- nao existe coluna de status.';


-- === Bloco B: indices =======================================================
-- Alvo da FK COMPOSTA da fase 2 (`transacoes.projeto_id`). Mesmo papel do
-- uq_setores_espaco_id da 0030:70-72: sem ele, uma FK de coluna unica deixaria
-- um lancamento apontar para projeto de OUTRO espaco. NAO serve a nada nesta
-- fase -- entra agora porque custa uma linha, nao muda comportamento nenhum, e
-- poupa uma migration inteira da fase 2. Precedente literal: 0030:70-72, que
-- criou o indice de `setores` para ser alvo da 0031.
create unique index if not exists uq_projetos_espaco_id
  on public.projetos (espaco_id, id);

-- Ordem da lista: mais recente primeiro.
create index if not exists idx_projetos_espaco_criado
  on public.projetos (espaco_id, criado_em desc);


-- === Bloco C: RLS ===========================================================
-- LER: qualquer membro do espaco. ESCREVER: so o dono. E literalmente o que a
-- 0030:108-114 decidiu para `setores`/`cargos`, e pelo mesmo motivo pratico: a
-- tela precisa listar para todo mundo, mas o cadastro e do dono.
--
-- POR QUE NAO UM VERBO `gerir_projetos`: (1) custa DUAS migrations --
-- `alter type ... add value` nao pode ser usado na mesma transacao em que o
-- valor nasceu, 55P04, ver o cabecalho da 0042; (2) `permissoes.spec.ts`
-- reprova verbo sem mecanismo real (doutrina da 0030:11-16, "checkbox que nao
-- governa nada e promessa falsa"); (3) abrir a escrita depois e UMA migration
-- que reescreve tres policies -- o caro seria o contrario.
--
-- CONSEQUENCIA ASSUMIDA POR ESCRITO: como projeto e transversal (sem
-- setor_id), um funcionario de escopo `setor` -- que so enxerga os LANCAMENTOS
-- do setor dele -- ve TODOS os projetos da empresa. Isso e desenho, nao
-- vazamento: informacao estrategica agregada, sem nome de pessoa e sem
-- lancamento individual. A regra dura "RLS e por LINHA, nao por coluna" (a que
-- obrigou a RPC `membros_do_espaco` para nao vazar CPF) nao se aplica aqui: a
-- linha inteira pode ser lida.
alter table public.projetos enable row level security;

drop policy if exists projetos_select on public.projetos;
create policy projetos_select on public.projetos
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));

drop policy if exists projetos_insert on public.projetos;
create policy projetos_insert on public.projetos
  for insert to authenticated
  with check (espaco_id in (select public.espacos_meus_como_dono()));

-- USING e WITH CHECK explicitos: o Postgres ja aplicaria o USING a linha nova
-- se o WITH CHECK fosse omitido -- escrever os dois e blindagem para quando o
-- USING mudar, nao conserto. Ver o CLAUDE.md.
drop policy if exists projetos_update on public.projetos;
create policy projetos_update on public.projetos
  for update to authenticated
  using      (espaco_id in (select public.espacos_meus_como_dono()))
  with check (espaco_id in (select public.espacos_meus_como_dono()));

drop policy if exists projetos_delete on public.projetos;
create policy projetos_delete on public.projetos
  for delete to authenticated
  using (espaco_id in (select public.espacos_meus_como_dono()));


-- === Bloco D: grants, e eles vao DEPOIS de qualquer martelo =================
-- A 0016 fez `grant ... on all tables ... to authenticated`. Qualquer
-- reexecucao dela (ou do bloco de grants do schema.sql) desfaz revoke feito
-- antes. Regra do CLAUDE.md: grant fino sempre DEPOIS do martelo, no mesmo
-- bloco. Aqui nao ha revoke de coluna -- quem recorta e a RLS do Bloco C.
grant select, insert, update, delete on public.projetos to authenticated;
revoke all on public.projetos from anon;
```

```sql
-- supabase/migrations/rollback/0051_down.sql
-- ============================================================================
-- ROLLBACK DA 0051 -- ESTE ARQUIVO NAO E UMA MIGRATION.
--
-- Desfaz a 0051 DERRUBANDO A TABELA `public.projetos`. E DESTRUTIVO: todo
-- projeto cadastrado some junto, e nao ha copia em lugar nenhum (a fase 1 nao
-- escreve nada em `transacoes`). So rode isto se a aba Projetos tiver sido
-- revertida junto e o dono tiver dito, naquela conversa, que os dados podem ir.
--
-- As quatro policies, os dois indices e os comentarios caem com a tabela --
-- por isso nao ha `drop policy` avulso aqui.
--
-- Idempotente (`if exists`). PG 17.6 (Supabase).
-- ============================================================================

drop table if exists public.projetos;
```

- [ ] **Step 4: Rodar e ver passar**

```
cd app && npx playwright test --project=unit tests/migration-0051.spec.ts
```
Esperado: **5 passed**. Depois, a suíte `unit` inteira uma vez, para garantir que nenhuma migration a jusante quebrou:
```
cd app && npx playwright test --project=unit
```
Esperado: **≥ 852 passed, 0 failed**.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/0051_projetos.sql supabase/migrations/rollback/0051_down.sql app/tests/migration-0051.spec.ts
git commit -m "feat(db): migration 0051 -- tabela projetos, RLS le-todos/escreve-dono, provada em PGlite (fase Projetos, T1)"
```

**Critério de pronto:** os dois arquivos SQL existem, são ASCII puro (`LC_ALL=C grep -n '[^ -~]' supabase/migrations/0051_projetos.sql` não devolve nada), os cinco testes passam, a suíte `unit` inteira está verde, **e nada foi enviado a produção**.

---

### Task 2: `app/src/lib/projetos.ts` — as funções puras

**Files:**
- Create: `app/src/lib/projetos.ts`
- Test: `app/tests/projetos.spec.ts`

**Interfaces:**
- Produces:
```ts
export type ResultadoDoProjeto = {
  investidoCent: number;
  previstoCent: number;
  saldoCent: number;      // previstoCent - investidoCent
  margem: number | null;  // saldoCent / previstoCent; null quando previstoCent === 0
};
export function resultadoDoProjeto(valorInvestido: number, receitaPrevista: number): ResultadoDoProjeto;
export function resultadoDaCarteira(projetos: { valor_investido: number; receita_prevista: number }[]): ResultadoDoProjeto;
export function projetoEncerrado(dataFim: string | null, hojeISO: string): boolean;
export function ehTabelaAusente(erro: unknown): boolean;
```

- [ ] **Step 1: Escrever o teste que falha**

```ts
// app/tests/projetos.spec.ts
import { expect, test } from 'playwright/test';
import {
  ehTabelaAusente,
  projetoEncerrado,
  resultadoDaCarteira,
  resultadoDoProjeto,
} from '../src/lib/projetos';

/**
 * A conta da ficha de projeto (fase 1 de Projetos, `1.6` / `7.7`). Tudo em
 * centavos inteiros -- e a regra dura do CLAUDE.md, e e o que faz a soma bater
 * com o `numeric` exato do Postgres.
 */

test('lucro: investido 100, previsto 250 -> saldo 150 e margem 0,6', () => {
  const r = resultadoDoProjeto(100, 250);
  expect(r.investidoCent).toBe(10_000);
  expect(r.previstoCent).toBe(25_000);
  expect(r.saldoCent).toBe(15_000);
  expect(r.margem).toBeCloseTo(0.6, 10);
});

test('prejuizo: previsto menor que investido -> saldo e margem negativos', () => {
  const r = resultadoDoProjeto(500, 200);
  expect(r.saldoCent).toBe(-30_000);
  expect(r.margem).toBeCloseTo(-1.5, 10);
});

test('sem receita prevista: margem e NULL, e o saldo e o investido negativo', () => {
  const r = resultadoDoProjeto(80, 0);
  // Ancora POSITIVA junto do negativo: nao basta "nao e numero" -- o saldo
  // continua sendo um fato, e ele tem de estar certo.
  expect(r.saldoCent).toBe(-8_000);
  expect(r.margem).toBeNull();
});

test('centavos que quebram em float somam exato', () => {
  // 0.1 + 0.2 em float da 0.30000000000000004. Em centavos, 10 + 20 = 30.
  const r = resultadoDaCarteira([
    { valor_investido: 0.1, receita_prevista: 0 },
    { valor_investido: 0.2, receita_prevista: 0 },
  ]);
  expect(r.investidoCent).toBe(30);
  expect(r.saldoCent).toBe(-30);
});

test('carteira: tres projetos somam antes de dividir', () => {
  const r = resultadoDaCarteira([
    { valor_investido: 100, receita_prevista: 250 },
    { valor_investido: 500, receita_prevista: 200 },
    { valor_investido: 0, receita_prevista: 50 },
  ]);
  expect(r.investidoCent).toBe(60_000);
  expect(r.previstoCent).toBe(50_000);
  expect(r.saldoCent).toBe(-10_000);
  expect(r.margem).toBeCloseTo(-0.2, 10);
});

test('carteira vazia: zeros e margem indefinida', () => {
  const r = resultadoDaCarteira([]);
  expect(r.saldoCent).toBe(0);
  expect(r.margem).toBeNull();
});

test('encerrado e ausencia de tabela: cada afirmacao negativa com a positiva ao lado', () => {
  // Encerrado: data_fim no passado OU hoje. Sem data, nunca.
  expect(projetoEncerrado('2026-09-01', '2026-09-03')).toBe(true);
  expect(projetoEncerrado('2026-09-03', '2026-09-03')).toBe(true);
  expect(projetoEncerrado('2026-12-31', '2026-09-03')).toBe(false);
  expect(projetoEncerrado(null, '2026-09-03')).toBe(false);

  // Tabela ausente: a familia PGRST205/PGRST204/42P01 e SO ela.
  expect(ehTabelaAusente({ code: 'PGRST205' })).toBe(true);
  expect(ehTabelaAusente({ code: '42P01' })).toBe(true);
  expect(ehTabelaAusente({ code: 'PGRST116' })).toBe(false);
  expect(ehTabelaAusente(new Error('rede caiu'))).toBe(false);
  expect(ehTabelaAusente(null)).toBe(false);
});
```

- [ ] **Step 2: Rodar e ver falhar**

```
cd app && npx playwright test --project=unit tests/projetos.spec.ts
```
Esperado: **FAIL** — não encontra o módulo `../src/lib/projetos`.

- [ ] **Step 3: Implementar**

```ts
// app/src/lib/projetos.ts
import type { DataISO } from '../types';

/**
 * A conta da ficha de projeto (fase 1 de Projetos, 03/09/2026 -- microprocessos
 * `1.6` decisao de investimento e `7.7` encerramento e margem).
 *
 * Nada de React, nada de Supabase aqui: e o que torna o teste barato e o que
 * permite a linha VIVA do diálogo recalcular a cada tecla sem custo nenhum.
 *
 * TUDO EM CENTAVOS INTEIROS (`Math.round(v * 100)`) -- regra dura do
 * CLAUDE.md, mesmo padrao de `lib/agregacao.ts:17-19`. Float diverge do
 * `numeric` exato do Postgres com dado comum (0.1 + 0.2).
 */

export type ResultadoDoProjeto = {
  investidoCent: number;
  previstoCent: number;
  /** previstoCent - investidoCent. */
  saldoCent: number;
  /**
   * saldoCent / previstoCent. `null` -- NUNCA 0 -- quando nao ha receita
   * prevista: margem zero e margem indefinida sao fatos diferentes, e escrever
   * "0%" seria afirmar algo falso. A UI escreve "—" nesse caso.
   */
  margem: number | null;
};

/** Reais -> centavos inteiros. Valor nao-finito vira 0 em vez de contaminar a soma. */
function cent(valor: number): number {
  return Number.isFinite(valor) ? Math.round(valor * 100) : 0;
}

function montar(investidoCent: number, previstoCent: number): ResultadoDoProjeto {
  const saldoCent = previstoCent - investidoCent;
  return {
    investidoCent,
    previstoCent,
    saldoCent,
    margem: previstoCent === 0 ? null : saldoCent / previstoCent,
  };
}

/** A ficha de UM projeto: os dois numeros digitados viram saldo previsto e margem. */
export function resultadoDoProjeto(valorInvestido: number, receitaPrevista: number): ResultadoDoProjeto {
  return montar(cent(valorInvestido), cent(receitaPrevista));
}

/**
 * A carteira inteira. SOMA antes de dividir -- a margem da carteira e o saldo
 * total sobre o previsto total, nao a media das margens (que daria peso igual a
 * um projeto de R$ 100 e a um de R$ 100.000).
 */
export function resultadoDaCarteira(
  projetos: { valor_investido: number; receita_prevista: number }[],
): ResultadoDoProjeto {
  let investidoCent = 0;
  let previstoCent = 0;
  for (const p of projetos) {
    investidoCent += cent(p.valor_investido);
    previstoCent += cent(p.receita_prevista);
  }
  return montar(investidoCent, previstoCent);
}

/**
 * "Encerrado" e DERIVADO, nao armazenado (decisao da spec §2.1): nao existe
 * coluna de status em `projetos`, entao nada pode divergir do dado. Compare em
 * `YYYY-MM-DD` -- as duas datas ja estao nesse formato e a ordem lexicografica
 * coincide com a cronologica. Quem chama passa `hojeBrasilISO()`.
 */
export function projetoEncerrado(dataFim: DataISO | null, hojeISO: string): boolean {
  return dataFim !== null && dataFim <= hojeISO;
}

/**
 * O erro e "a tabela `projetos` ainda nao existe neste banco"?
 *
 * Enquanto a 0051 nao for aplicada em producao, o PostgREST responde `PGRST205`
 * ("Could not find the table ... in the schema cache") -- a mesma familia que
 * mordeu o `setor_id` antes da 0037. Isso NAO e a mesma coisa que "a rede
 * caiu", e o painel diz frases diferentes para os dois casos: uma manda falar
 * com quem cuida do sistema, a outra manda tentar de novo. Confundir os dois
 * seria mandar o dono esperar por algo que nunca vai chegar sozinho.
 *
 * `42P01` entra porque e o codigo do Postgres cru (o que o PGlite devolve e o
 * que uma RPC propagaria); `PGRST204` e o irmao de COLUNA ausente, que apareceria
 * se a 0051 fosse aplicada pela metade.
 */
export function ehTabelaAusente(erro: unknown): boolean {
  if (typeof erro !== 'object' || erro === null) return false;
  const codigo = (erro as { code?: unknown }).code;
  return codigo === 'PGRST205' || codigo === 'PGRST204' || codigo === '42P01';
}
```

- [ ] **Step 4: Rodar e ver passar**

```
cd app && npx playwright test --project=unit tests/projetos.spec.ts
```
Esperado: **7 passed**.

- [ ] **Step 5: Commit**

```bash
git add app/src/lib/projetos.ts app/tests/projetos.spec.ts
git commit -m "feat(empresa): resultadoDoProjeto e resultadoDaCarteira em centavos inteiros, margem null sem receita (fase Projetos, T2)"
```

**Critério de pronto:** 7 testes verdes; `margem` é `null` (nunca `0`) quando `previstoCent === 0`; nenhum import de React ou Supabase no arquivo.

---

### Task 3: `app/src/lib/services/projetos.ts` — a porta ao backend

**Files:**
- Create: `app/src/lib/services/projetos.ts`

**Interfaces:**
- Consumes: nada das tarefas anteriores.
- Produces:
```ts
export interface Projeto {
  id: UUID;
  nome: string;
  valor_investido: number;
  receita_prevista: number;
  data_inicio: DataISO | null;
  data_fim: DataISO | null;
  criado_em: DataHoraISO;
}
export interface EntradaDeProjeto {
  nome: string;
  valor_investido?: number;
  receita_prevista?: number;
  data_inicio?: DataISO | null;
  data_fim?: DataISO | null;
}
export function listarProjetos(espacoId: UUID): Promise<Projeto[]>;
export function criarProjeto(espacoId: UUID, entrada: EntradaDeProjeto): Promise<Projeto>;
export function atualizarProjeto(projetoId: UUID, entrada: EntradaDeProjeto): Promise<Projeto>;
export function apagarProjeto(projetoId: UUID): Promise<void>;
```

**Prova desta tarefa:** não há teste próprio, e é decisão consciente. A política vigente é "unit nas puras + um smoke"; este arquivo é uma casca fina sobre o `supabase` client, sem lógica para provar — a conta está na Tarefa 2 (unit), a policy na Tarefa 1 (PGlite) e o caminho de tela na Tarefa 9 (smoke). O portão aqui é `tsc -b` + `oxlint`.

- [ ] **Step 1: Ver o portão falhar**

```
cd app && npx tsc -b
```
Anote o resultado atual (deve estar limpo). Depois de criar o arquivo com um erro de tipo qualquer ele falharia — o que interessa é que o `tsc` **roda e é lido** nesta tarefa, não pulado.

- [ ] **Step 2: Escrever o serviço**

```ts
// app/src/lib/services/projetos.ts
import { supabase } from '../supabase';
import type { DataHoraISO, DataISO, UUID } from '../../types';

/**
 * Projetos -- a ficha de investimento x retorno (fase 1, 03/09/2026,
 * microprocessos `1.6` e `7.7`; migration 0051).
 *
 * ── Quem pode escrever ──────────────────────────────────────────────────────
 * Ler e de qualquer membro do espaco; criar, editar e apagar e SO do dono
 * (policies da 0051, no molde da 0030). Estas funcoes NAO conferem nada disso
 * do lado do app, de proposito: quem decide e o banco, e um `if` daqui so
 * duplicaria a regra num lugar que o atacante controla -- mesmo principio
 * escrito em `services/hierarquia.ts:9-15`.
 *
 * A tela ESCONDE as acoes de quem nao e dono (`useMeuVinculo`), o que e coisa
 * diferente: nao oferecer o que a policy recusaria e cortesia, nao seguranca.
 *
 * ⚠️ Enquanto a 0051 nao estiver aplicada em producao, `listarProjetos` rejeita
 * com `PGRST205`. Quem trata isso e o painel, via `ehTabelaAusente`
 * (`lib/projetos.ts`) -- este arquivo propaga o erro cru, sem traduzir e sem
 * engolir.
 */

export interface Projeto {
  id: UUID;
  nome: string;
  /** Reais. `numeric(14,2)` no banco -- some SEMPRE em centavos (`lib/projetos.ts`). */
  valor_investido: number;
  /** Reais, digitado -- nao apurado de `transacoes`. Apurar e a fase 2. */
  receita_prevista: number;
  data_inicio: DataISO | null;
  data_fim: DataISO | null;
  criado_em: DataHoraISO;
}

/**
 * O que o formulario envia, na criacao E na edicao.
 *
 * Campo OMITIDO tem significados diferentes nos dois casos, e a diferenca
 * precisa estar escrita (mesma armadilha documentada em `EntradaDeCargo`):
 * em `criarProjeto`, omitir deixa o DEFAULT DO BANCO valer (`0` nos dois
 * valores, `null` nas duas datas); em `atualizarProjeto`, omitir e UPDATE
 * PARCIAL -- nao mexe naquela coluna. Passar `null` explicito numa data e
 * diferente de omitir: `null` APAGA a data.
 */
export interface EntradaDeProjeto {
  nome: string;
  valor_investido?: number;
  receita_prevista?: number;
  data_inicio?: DataISO | null;
  data_fim?: DataISO | null;
}

const COLUNAS = 'id, nome, valor_investido, receita_prevista, data_inicio, data_fim, criado_em';

/** Mais recente primeiro -- a ordem que `idx_projetos_espaco_criado` (0051) serve. */
export async function listarProjetos(espacoId: UUID): Promise<Projeto[]> {
  const { data, error } = await supabase
    .from('projetos')
    .select(COLUNAS)
    .eq('espaco_id', espacoId)
    .order('criado_em', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

/** Spread condicional: campo omitido deixa o banco decidir, em vez de gravar `undefined`. */
function payload(entrada: EntradaDeProjeto) {
  return {
    nome: entrada.nome.trim(),
    ...(entrada.valor_investido !== undefined ? { valor_investido: entrada.valor_investido } : {}),
    ...(entrada.receita_prevista !== undefined ? { receita_prevista: entrada.receita_prevista } : {}),
    ...(entrada.data_inicio !== undefined ? { data_inicio: entrada.data_inicio } : {}),
    ...(entrada.data_fim !== undefined ? { data_fim: entrada.data_fim } : {}),
  };
}

export async function criarProjeto(espacoId: UUID, entrada: EntradaDeProjeto): Promise<Projeto> {
  const { data, error } = await supabase
    .from('projetos')
    .insert({ espaco_id: espacoId, ...payload(entrada) })
    .select(COLUNAS)
    .single();
  if (error) throw error;
  return data;
}

/**
 * O `espaco_id` nao entra no `.eq()` porque a policy de UPDATE ja recorta por
 * espaco. Zero linhas vira `PGRST116` pelo `.single()`, e o `throw` propaga --
 * nao e retorno mudo. Mesma forma de `atualizarSetor`.
 */
export async function atualizarProjeto(projetoId: UUID, entrada: EntradaDeProjeto): Promise<Projeto> {
  const { data, error } = await supabase
    .from('projetos')
    .update(payload(entrada))
    .eq('id', projetoId)
    .select(COLUNAS)
    .single();
  if (error) throw error;
  return data;
}

export async function apagarProjeto(projetoId: UUID): Promise<void> {
  const { error } = await supabase.from('projetos').delete().eq('id', projetoId);
  if (error) throw error;
}
```

- [ ] **Step 3: Rodar o portão**

```
cd app && npm run lint && npm run build
```
Esperado: lint sem avisos novos; build limpo (`check:csp && tsc -b && vite build`).

- [ ] **Step 4: Commit**

```bash
git add app/src/lib/services/projetos.ts
git commit -m "feat(empresa): service de projetos -- listar, criar, atualizar parcial e apagar, sem checagem de permissao no cliente (fase Projetos, T3)"
```

**Critério de pronto:** `npm run build` limpo; nenhum `if` de permissão no arquivo; `atualizarProjeto` faz UPDATE parcial (campo omitido não zera coluna).

---

### Task 4: `app/src/lib/hooks/useProjetos.ts` — React Query + toasts

**Files:**
- Create: `app/src/lib/hooks/useProjetos.ts`
- Modify: `app/src/lib/hooks/index.ts` (uma linha de `export *`, ao fim da lista)

**Interfaces:**
- Consumes: `listarProjetos`, `criarProjeto`, `atualizarProjeto`, `apagarProjeto`, `Projeto`, `EntradaDeProjeto` (Tarefa 3).
- Produces:
```ts
export const CHAVE_PROJETOS: readonly ['projetos'];
export function useProjetos(espacoId: UUID | null): UseQueryResult<Projeto[]>;
export function useCriarProjeto(espacoId: UUID): UseMutationResult<Projeto, Error, EntradaDeProjeto>;
export function useAtualizarProjeto(espacoId: UUID): UseMutationResult<Projeto, Error, { projetoId: UUID; entrada: EntradaDeProjeto }>;
export function useApagarProjeto(espacoId: UUID): UseMutationResult<void, Error, UUID>;
```

**Prova desta tarefa:** `tsc -b` + `oxlint`, pela mesma razão da Tarefa 3 (casca fina, sem lógica própria). A prova de comportamento é o smoke da Tarefa 9.

- [ ] **Step 1: Escrever o hook**

```ts
// app/src/lib/hooks/useProjetos.ts
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  apagarProjeto,
  atualizarProjeto,
  criarProjeto,
  listarProjetos,
  type EntradaDeProjeto,
} from '../services/projetos';
import { avisar } from '../avisos';
import type { UUID } from '../../types';

/**
 * Projetos por espaco (fase 1 de Projetos, 03/09/2026).
 *
 * O `espacoId` entra na chave logo depois da base (`['projetos', espacoId]`)
 * pelo mesmo motivo das seis entidades re-chaveadas na 0024: espaco e trocavel
 * em tempo de execucao e, sem o id na chave, trocar de empresa serviria o cache
 * da anterior -- projetos de outra empresa na tela, sem nenhuma requisicao de
 * rede para denunciar.
 *
 * A CHAVE FICA AQUI, e nao em `query-keys.ts`, de proposito: aquele arquivo e a
 * fabrica das seis entidades financeiras re-chaveadas pela 0024 (ver o docblock
 * dele). `CHAVE_SETORES`/`CHAVE_CARGOS` ja vivem fora dele, e projetos e irmao
 * deles em forma.
 *
 * As tres mutacoes exigem `espacoId` no hook, nao na chamada: e ele que diz
 * qual lista invalidar. Quem chama o obtem de `useEspacoAtivo()`.
 *
 * Invalidam SO `CHAVE_PROJETOS` -- ao contrario de `useApagarSetor`, nenhuma
 * outra tabela aponta para `projetos` nesta fase (`transacoes` nao foi tocada).
 * Quando a fase 2 criar `transacoes.projeto_id`, `useApagarProjeto` passa a
 * precisar invalidar as transacoes junto, pelo mesmo motivo de `useApagarCargo`.
 */

/** Base da chave dos projetos de um espaco. */
export const CHAVE_PROJETOS = ['projetos'] as const;

export function useProjetos(espacoId: UUID | null) {
  return useQuery({
    queryKey: [...CHAVE_PROJETOS, espacoId],
    queryFn: () => listarProjetos(espacoId as UUID),
    enabled: espacoId !== null,
    // Sem `retry: false`: enquanto a 0051 nao estiver em producao o PGRST205
    // sera reentado como qualquer erro e acabara em `isError`, que e onde o
    // painel mostra a mensagem honesta. Nao vale um caso especial aqui.
  });
}

export function useCriarProjeto(espacoId: UUID) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (entrada: EntradaDeProjeto) => criarProjeto(espacoId, entrada),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [...CHAVE_PROJETOS, espacoId] });
      // Aviso flutuante (spec 2026-09-01-avisos §3.4). SEM `onError` aqui: quem
      // chama ja mostra o erro inline, com o formulario aberto.
      avisar.sucesso('Projeto criado');
    },
  });
}

export function useAtualizarProjeto(espacoId: UUID) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (v: { projetoId: UUID; entrada: EntradaDeProjeto }) =>
      atualizarProjeto(v.projetoId, v.entrada),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [...CHAVE_PROJETOS, espacoId] });
      // spec avisos §3.4
      avisar.sucesso('Projeto salvo');
    },
  });
}

export function useApagarProjeto(espacoId: UUID) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (projetoId: UUID) => apagarProjeto(projetoId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [...CHAVE_PROJETOS, espacoId] });
      // spec avisos §3.4
      avisar.sucesso('Projeto apagado');
    },
  });
}
```

- [ ] **Step 2: Exportar no barril**

Em `app/src/lib/hooks/index.ts`, acrescentar **ao fim** da lista de `export *`:

```ts
export * from './useProjetos';
```

- [ ] **Step 3: Rodar o portão**

```
cd app && npm run lint && npm run build
```
Esperado: limpo nos dois.

- [ ] **Step 4: Commit**

```bash
git add app/src/lib/hooks/useProjetos.ts app/src/lib/hooks/index.ts
git commit -m "feat(empresa): useProjetos com chave por espaco e toasts nas tres mutacoes (fase Projetos, T4)"
```

**Critério de pronto:** build limpo; `CHAVE_PROJETOS` **não** foi para `query-keys.ts`; as três mutações invalidam `[...CHAVE_PROJETOS, espacoId]` e avisam por toast.

---

### Task 5: `AddProjetoDialog.tsx` — o formulário do dono, com a linha viva

**REQUIRED SUB-SKILL:** carregue `frontend-design` antes de escrever o JSX. A linha viva é **o** elemento memorável da fase (ver "Direção de design" acima); é ela que precisa da atenção, e é o único lugar onde a fase gasta ousadia.

**Files:**
- Create: `app/src/features/empresa/components/AddProjetoDialog.tsx`

**Interfaces:**
- Consumes: `resultadoDoProjeto` (T2), `EntradaDeProjeto`/`Projeto` (T3).
- Produces:
```ts
export function AddProjetoDialog(props: {
  open: boolean;
  onClose: () => void;
  onSalvar: (entrada: EntradaDeProjeto) => void;
  onExcluir?: () => void;
  registroEmEdicao?: Projeto | null;
  erro?: string | null;
}): JSX.Element;
```

**Por que arquivo novo e não reuso de `AddOrcamentoDialog`** (decisão da spec §5.3, não re-litigar): aquele arquivo é **compartilhado com o app pessoal** — o próprio docblock avisa — e a forma dele é *categoria + mês + um valor*. Projeto não tem nenhum dos três e tem duas datas. Reusar exigiria tornar categoria e mês opcionais e empilhar uma terceira camada de `rotulos`: mais parametrização do que código economizado, arriscando o Volt pessoal por nada. O que **é** reusado são as peças: `Dialog`, `Button`, `Input`, `InputMoeda`, `parseValorBRL`/`numeroParaMascara`, `BotaoDestrutivo`, o `useId` do form e o `useEffect` que sincroniza campos ao abrir.

- [ ] **Step 1: Escrever o componente**

```tsx
// app/src/features/empresa/components/AddProjetoDialog.tsx
import { useEffect, useId, useState } from 'react';
import type { FormEvent } from 'react';
import { Button, Input, InputMoeda } from '../../../components/ui';
import { Dialog } from '../../gastos/components/Dialog';
import { BotaoDestrutivo } from '../../gastos/components/ConfirmDialog';
import { formatBRL, formatPercent, numeroParaMascara, parseValorBRL } from '../../../lib/format';
import { resultadoDoProjeto } from '../../../lib/projetos';
import type { EntradaDeProjeto, Projeto } from '../../../lib/services/projetos';

/**
 * Cadastro e edicao de um projeto (fase 1 de Projetos, `1.6` / `7.7`).
 *
 * ARQUIVO NOVO, e nao reuso de `AddOrcamentoDialog` (spec §5.3): aquele e
 * COMPARTILHADO com o app pessoal e tem a forma "categoria + mes + um valor".
 * Projeto nao tem nenhum dos tres e tem duas datas. As PECAS sao reusadas; o
 * molde inteiro, nao.
 *
 * ⚠️ A LINHA VIVA (`data-testid="projeto-linha-viva"`) e o elemento memoravel
 * desta fase: ela recalcula saldo e margem a cada tecla, porque
 * `resultadoDoProjeto` e pura e sincrona. E literalmente o pedido do cliente
 * ("queria colocar o valor investido e ver quanto da pra lucrar") acontecendo
 * enquanto ele digita. Sem receita prevista ela diz "sem receita prevista --
 * margem indefinida", nunca "0%": margem zero e margem indefinida sao fatos
 * diferentes.
 *
 * A validacao de "fim >= inicio" acontece AQUI, antes da rede. O banco tambem
 * barra (`projetos_periodo_coerente`, 0051), mas erro de formulario nao deve
 * chegar ao usuario como um 23514.
 */

type Erros = { nome?: string; investido?: string; previsto?: string; periodo?: string };

export function AddProjetoDialog({
  open,
  onClose,
  onSalvar,
  onExcluir,
  registroEmEdicao = null,
  erro = null,
}: {
  open: boolean;
  onClose: () => void;
  onSalvar: (entrada: EntradaDeProjeto) => void;
  onExcluir?: () => void;
  registroEmEdicao?: Projeto | null;
  erro?: string | null;
}) {
  const formId = useId();
  const editando = registroEmEdicao !== null;

  const [nome, setNome] = useState('');
  const [investido, setInvestido] = useState('');
  const [previsto, setPrevisto] = useState('');
  const [inicio, setInicio] = useState('');
  const [fim, setFim] = useState('');
  const [erros, setErros] = useState<Erros>({});

  // Sincroniza os campos ao abrir: pre-preenche em edicao, limpa em criacao.
  // Mesma forma de `AddOrcamentoDialog.tsx:106-119`.
  useEffect(() => {
    if (!open) return;
    if (registroEmEdicao) {
      setNome(registroEmEdicao.nome);
      setInvestido(numeroParaMascara(registroEmEdicao.valor_investido));
      setPrevisto(numeroParaMascara(registroEmEdicao.receita_prevista));
      setInicio(registroEmEdicao.data_inicio ?? '');
      setFim(registroEmEdicao.data_fim ?? '');
    } else {
      setNome('');
      setInvestido('');
      setPrevisto('');
      setInicio('');
      setFim('');
    }
    setErros({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, registroEmEdicao?.id]);

  // Campo vazio conta como 0 -- a ficha mostra "R$ 0,00" honestamente, e o
  // `default 0` da 0051 existe justamente para isso.
  const investidoNum = investido.trim() === '' ? 0 : parseValorBRL(investido);
  const previstoNum = previsto.trim() === '' ? 0 : parseValorBRL(previsto);
  const previa = resultadoDoProjeto(
    Number.isFinite(investidoNum) ? investidoNum : 0,
    Number.isFinite(previstoNum) ? previstoNum : 0,
  );

  function handleSubmit(evento: FormEvent) {
    evento.preventDefault();
    const novos: Erros = {};
    if (nome.trim() === '') novos.nome = 'Dê um nome ao projeto.';
    if (!Number.isFinite(investidoNum) || investidoNum < 0)
      novos.investido = 'Valor inválido — use um número maior ou igual a zero.';
    if (!Number.isFinite(previstoNum) || previstoNum < 0)
      novos.previsto = 'Valor inválido — use um número maior ou igual a zero.';
    if (inicio !== '' && fim !== '' && fim < inicio)
      novos.periodo = 'A data de fim não pode ser antes do início.';

    if (Object.keys(novos).length > 0) {
      setErros(novos);
      return;
    }

    onSalvar({
      nome: nome.trim(),
      valor_investido: investidoNum,
      receita_prevista: previstoNum,
      data_inicio: inicio === '' ? null : inicio,
      data_fim: fim === '' ? null : fim,
    });
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      titulo={editando ? 'Editar projeto' : 'Novo projeto'}
      descricao={
        editando
          ? 'Ajuste os números da simulação deste projeto.'
          : 'Quanto você investiu e quanto espera receber. A ficha calcula o resto.'
      }
      footer={
        <div className="flex flex-col gap-3">
          <div className="flex gap-3">
            <Button variant="secondary" fullWidth onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" form={formId} fullWidth>
              {editando ? 'Salvar alterações' : 'Salvar projeto'}
            </Button>
          </div>
          {editando && onExcluir ? (
            <BotaoDestrutivo onClick={onExcluir}>Excluir projeto</BotaoDestrutivo>
          ) : null}
        </div>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        <Input
          label="Nome"
          value={nome}
          autoComplete="off"
          placeholder="Obra Cliente X"
          onChange={(e) => {
            setNome(e.target.value);
            if (erros.nome) setErros((p) => ({ ...p, nome: undefined }));
          }}
          error={erros.nome}
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <InputMoeda
            label="Valor investido"
            value={investido}
            onChange={setInvestido}
            error={erros.investido}
          />
          <InputMoeda
            label="Receita prevista"
            value={previsto}
            onChange={setPrevisto}
            error={erros.previsto}
          />
        </div>

        {/* A LINHA VIVA -- o elemento memoravel da fase. `aria-live="polite"`
            para que quem usa leitor de tela receba o resultado sem precisar
            sair do campo; `role` nenhum, porque nao e alerta nem status de
            processo -- e o proprio conteudo mudando. */}
        <p
          data-testid="projeto-linha-viva"
          aria-live="polite"
          className="num font-dado rounded-control border border-border-glass bg-surface px-3 py-2.5 text-sm text-text-secondary"
        >
          {previa.margem === null ? (
            'sem receita prevista — margem indefinida'
          ) : (
            <>
              saldo previsto{' '}
              <strong className={previa.saldoCent >= 0 ? 'text-positive' : 'text-negative'}>
                {formatBRL(previa.saldoCent / 100)}
              </strong>{' '}
              · margem{' '}
              <strong className={previa.margem >= 0 ? 'text-positive' : 'text-negative'}>
                {formatPercent(previa.margem)}
              </strong>
            </>
          )}
        </p>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Início"
            type="date"
            value={inicio}
            onChange={(e) => {
              setInicio(e.target.value);
              if (erros.periodo) setErros((p) => ({ ...p, periodo: undefined }));
            }}
          />
          <Input
            label="Fim"
            type="date"
            value={fim}
            onChange={(e) => {
              setFim(e.target.value);
              if (erros.periodo) setErros((p) => ({ ...p, periodo: undefined }));
            }}
            error={erros.periodo}
          />
        </div>

        {erro ? (
          <p
            role="alert"
            className="rounded-control border border-negative/40 bg-negative/10 px-3 py-2 text-sm text-negative"
          >
            {erro}
          </p>
        ) : null}
      </form>
    </Dialog>
  );
}
```

- [ ] **Step 2: Conferir a API real dos componentes reusados**

`Input` e `InputMoeda` são `src/components/ui/Input.tsx` / `InputMoeda.tsx`. Confira as props reais (`label`, `error`, `hint`, e o `onChange` de `InputMoeda`, que recebe a **string já mascarada**, não o evento):

```
cd app && grep -n "export interface InputProps" -A 20 src/components/ui/Input.tsx
cd app && sed -n '1,25p' src/components/ui/InputMoeda.tsx
```
Ajuste o JSX ao que existir. **Não invente prop**; se `Input` não aceitar `label`, use o padrão que `AddOrcamentoDialog.tsx` usa nos campos dele.

- [ ] **Step 3: Rodar o portão**

```
cd app && npm run lint && npm run build
```
Esperado: limpo. Zero avisos `jsx-a11y` novos (todo campo com rótulo associado).

- [ ] **Step 4: Commit**

```bash
git add app/src/features/empresa/components/AddProjetoDialog.tsx
git commit -m "feat(empresa): dialogo de projeto com linha viva de saldo e margem a cada tecla (fase Projetos, T5)"
```

**Critério de pronto:** build e lint limpos; a linha viva mostra "sem receita prevista — margem indefinida" com receita 0 e nunca "0%"; "fim < início" é barrado no formulário, antes da rede.

---

### Task 6: `ProjetosDoEspaco.tsx` — a lista/ficha e o rodapé consolidado

**REQUIRED SUB-SKILL:** carregue `frontend-design` antes de escrever o JSX (regra do projeto para UI nova). A direção já está fixada em "Direção de design" acima: tabela quieta, números em `font-dado num`, a ousadia fica na Tarefa 5. Não reabra a direção; aplique-a.

**Files:**
- Create: `app/src/features/empresa/components/ProjetosDoEspaco.tsx`

**Interfaces:**
- Consumes: `resultadoDoProjeto`, `resultadoDaCarteira`, `projetoEncerrado`, `ehTabelaAusente` (T2); `useProjetos`, `useCriarProjeto`, `useAtualizarProjeto`, `useApagarProjeto` (T4); `AddProjetoDialog` (T5).
- Produces: `export function ProjetosDoEspaco(props: { espacoId: UUID | null }): JSX.Element` — renderiza `data-testid="projetos"`.

- [ ] **Step 1: Escrever o componente**

```tsx
// app/src/features/empresa/components/ProjetosDoEspaco.tsx
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Button, GlassCard, cn } from '../../../components/ui';
import { RotuloDeMicroprocesso } from './RotuloDeMicroprocesso';
import { AddProjetoDialog } from './AddProjetoDialog';
import {
  useApagarProjeto,
  useAtualizarProjeto,
  useCriarProjeto,
  useMeuVinculo,
  useProjetos,
} from '../../../lib/hooks';
import { ehTabelaAusente, projetoEncerrado, resultadoDaCarteira, resultadoDoProjeto } from '../../../lib/projetos';
import { formatBRL, formatData, formatPercent, hojeBrasilISO } from '../../../lib/format';
import { mensagemDoBanco } from '../../../lib/onboarding';
import type { Projeto } from '../../../lib/services/projetos';
import type { UUID } from '../../../types';

/**
 * A ficha de investimento x retorno da empresa (fase 1 de Projetos, 03/09/2026
 * -- microprocessos `1.6` decisao de investimento e `7.7` encerramento e
 * margem, `docs/MAPA-DE-PROCESSOS.md`). Abre o setor 7 do mapa, que nao tinha
 * cobertura nenhuma.
 *
 * ⚠️ SIMULACAO, e o subtitulo diz isso na cara: os dois numeros sao DIGITADOS,
 * nao apurados de `transacoes`. Sem essa linha, "lucro" nesta tela seria lido
 * como lucro apurado -- que e exatamente o que a fase 2 vai fazer e esta nao
 * faz.
 *
 * LISTA SIMPLES DE PROPOSITO: sem busca, sem paginacao, sem ordenacao
 * alternativa. A empresa alvo tem uma a duas dezenas de projetos. Quando passar
 * disso, entram busca por nome e paginacao -- nao antes.
 *
 * O ENCERRADO NAO SAI DA LISTA e nao muda de ordem: ele e justamente o
 * historico que responde "esse projeto deu lucro?". So ganha um selo discreto.
 *
 * DEGRADACAO ENQUANTO A 0051 NAO ESTIVER EM PRODUCAO: o select volta PGRST205 e
 * o painel mostra a mensagem de "ainda nao publicada", diferente da de rede
 * caida -- e ESCONDE "Novo projeto", porque nao se oferece um insert que vai
 * falhar. As sub-abas Gasto e Receita nao sao afetadas: so o painel ativo e
 * montado (`OrcamentoPage`).
 */
export function ProjetosDoEspaco({ espacoId }: { espacoId: UUID | null }) {
  const projetos = useProjetos(espacoId);
  const { vinculo, isPending: vinculoPending } = useMeuVinculo();
  // Enquanto o vinculo nao resolveu, NINGUEM recebe a acao -- nunca oferecer o
  // que a policy pode recusar (mesma disciplina de `PendenciasPage.tsx:126-127`).
  const ehDono = !vinculoPending && vinculo?.papel === 'dono';

  const criar = useCriarProjeto(espacoId as UUID);
  const atualizar = useAtualizarProjeto(espacoId as UUID);
  const apagar = useApagarProjeto(espacoId as UUID);

  const [aberto, setAberto] = useState(false);
  const [emEdicao, setEmEdicao] = useState<Projeto | null>(null);
  const [erroForm, setErroForm] = useState<string | null>(null);

  const lista = projetos.data ?? [];
  const hoje = hojeBrasilISO();
  const carteira = resultadoDaCarteira(lista);
  const tabelaAusente = projetos.isError && ehTabelaAusente(projetos.error);
  const podeCadastrar = ehDono && !projetos.isError;

  function abrirNovo() {
    setEmEdicao(null);
    setErroForm(null);
    setAberto(true);
  }

  function abrirEdicao(p: Projeto) {
    setEmEdicao(p);
    setErroForm(null);
    setAberto(true);
  }

  function salvar(entrada: Parameters<typeof criar.mutate>[0]) {
    setErroForm(null);
    const aoErrar = (e: unknown) => setErroForm(mensagemDoBanco(e));
    const aoConcluir = () => setAberto(false);
    if (emEdicao) {
      atualizar.mutate(
        { projetoId: emEdicao.id, entrada },
        { onSuccess: aoConcluir, onError: aoErrar },
      );
    } else {
      criar.mutate(entrada, { onSuccess: aoConcluir, onError: aoErrar });
    }
  }

  return (
    <GlassCard padding="none" data-testid="projetos" className="overflow-x-auto">
      <div className="flex flex-col gap-1 px-5 pt-5 sm:px-6 sm:pt-6">
        <RotuloDeMicroprocesso codigo="1.6 · 7.7" texto="investimento × retorno" />
        <div className="flex flex-wrap items-start justify-between gap-3 pt-2">
          <div>
            <h2 className="text-lg font-semibold text-text-primary">Projetos</h2>
            {/* Obrigatorio, nao decorativo -- ver o docblock. */}
            <p className="text-sm text-text-muted">simulação — números digitados, não apurados</p>
          </div>
          {podeCadastrar ? (
            <Button type="button" onClick={abrirNovo}>
              <Plus size={16} aria-hidden /> Novo projeto
            </Button>
          ) : null}
        </div>
      </div>

      {projetos.isPending ? (
        <div className="p-5 sm:p-6" role="status" aria-live="polite">
          <span className="sr-only">Carregando os projetos…</span>
          <div className="h-24 animate-pulse rounded-glass-sm bg-surface-sunken" />
        </div>
      ) : projetos.isError ? (
        // Nunca uma tabela pela metade com "—" que se le como fato.
        <p role="alert" className="p-5 text-sm text-negative sm:p-6">
          {tabelaAusente
            ? 'A ficha de projetos ainda não foi publicada nesta empresa. Fale com quem cuida do sistema.'
            : 'Não consegui carregar os projetos agora.'}
        </p>
      ) : lista.length === 0 ? (
        <div className="p-5 sm:p-6">
          <p className="text-sm text-text-secondary">Nenhum projeto cadastrado ainda.</p>
          {ehDono ? (
            <p className="pt-1 text-sm text-text-muted">
              Cadastre um projeto com o quanto você investiu e o quanto espera receber — a ficha
              calcula o saldo e a margem.
            </p>
          ) : null}
        </div>
      ) : (
        <table className="w-full min-w-[720px] border-collapse text-sm">
          <caption className="sr-only">
            Projetos da empresa, com valor investido, receita prevista, saldo previsto e margem.
          </caption>
          <thead>
            <tr className="num font-dado border-b border-border-glass text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase">
              <th scope="col" className="px-5 py-3 text-left sm:px-6">Projeto</th>
              <th scope="col" className="px-3 py-3 text-right">Investido</th>
              <th scope="col" className="px-3 py-3 text-right">Receita prevista</th>
              <th scope="col" className="px-3 py-3 text-right">Saldo previsto</th>
              <th scope="col" className="px-3 py-3 text-right">Margem</th>
              <th scope="col" className="px-5 py-3 text-right sm:px-6">Período</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((p) => {
              const r = resultadoDoProjeto(p.valor_investido, p.receita_prevista);
              const encerrado = projetoEncerrado(p.data_fim, hoje);
              const periodo = [p.data_inicio, p.data_fim]
                .filter((d): d is string => d !== null)
                .map(formatData)
                .join(' – ');
              return (
                <tr key={p.id} className="border-b border-border-glass/60 last:border-b-0">
                  <th scope="row" className="px-5 py-3 text-left font-medium text-text-primary sm:px-6">
                    <span className="flex flex-wrap items-center gap-2">
                      {ehDono ? (
                        <button
                          type="button"
                          onClick={() => abrirEdicao(p)}
                          className="rounded-control text-left underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
                        >
                          {p.nome}
                        </button>
                      ) : (
                        p.nome
                      )}
                      {encerrado ? (
                        <span className="num font-dado rounded-pill bg-surface px-2 py-0.5 text-[10px] tracking-[0.1em] text-text-muted uppercase">
                          encerrado
                        </span>
                      ) : null}
                    </span>
                  </th>
                  <td className="num font-dado px-3 py-3 text-right text-text-secondary">
                    {formatBRL(p.valor_investido)}
                  </td>
                  <td className="num font-dado px-3 py-3 text-right text-text-secondary">
                    {formatBRL(p.receita_prevista)}
                  </td>
                  <td
                    className={cn(
                      'num font-dado px-3 py-3 text-right font-semibold',
                      r.saldoCent >= 0 ? 'text-positive' : 'text-negative',
                    )}
                  >
                    {formatBRL(r.saldoCent / 100)}
                  </td>
                  <td
                    className={cn(
                      'num font-dado px-3 py-3 text-right',
                      r.margem === null
                        ? 'text-text-muted'
                        : r.margem >= 0
                          ? 'text-positive'
                          : 'text-negative',
                    )}
                  >
                    {/* "—", nunca "0%": margem zero e margem indefinida sao
                        fatos diferentes. */}
                    {r.margem === null ? '—' : formatPercent(r.margem)}
                  </td>
                  <td className="num font-dado px-5 py-3 text-right text-text-muted sm:px-6">
                    {periodo}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr
              data-testid="projetos-carteira"
              className="border-t border-border-glass bg-surface-sunken/40"
            >
              <th scope="row" className="num font-dado px-5 py-3 text-left text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase sm:px-6">
                carteira
              </th>
              <td className="num font-dado px-3 py-3 text-right text-text-secondary">
                {formatBRL(carteira.investidoCent / 100)}
              </td>
              <td className="num font-dado px-3 py-3 text-right text-text-secondary">
                {formatBRL(carteira.previstoCent / 100)}
              </td>
              <td
                className={cn(
                  'num font-dado px-3 py-3 text-right font-semibold',
                  carteira.saldoCent >= 0 ? 'text-positive' : 'text-negative',
                )}
              >
                {formatBRL(carteira.saldoCent / 100)}
              </td>
              <td
                className={cn(
                  'num font-dado px-3 py-3 text-right',
                  carteira.margem === null
                    ? 'text-text-muted'
                    : carteira.margem >= 0
                      ? 'text-positive'
                      : 'text-negative',
                )}
              >
                {carteira.margem === null ? '—' : formatPercent(carteira.margem)}
              </td>
              <td className="px-5 py-3 sm:px-6" />
            </tr>
          </tfoot>
        </table>
      )}

      {podeCadastrar || emEdicao ? (
        <AddProjetoDialog
          open={aberto}
          onClose={() => setAberto(false)}
          onSalvar={salvar}
          onExcluir={
            emEdicao
              ? () => {
                  apagar.mutate(emEdicao.id, { onSuccess: () => setAberto(false) });
                }
              : undefined
          }
          registroEmEdicao={emEdicao}
          erro={erroForm}
        />
      ) : null}
    </GlassCard>
  );
}
```

- [ ] **Step 2: Conferir os utilitários que o arquivo assume**

```
cd app && grep -n "export function mensagemDoBanco" -A 5 src/lib/onboarding.ts
cd app && grep -rn "rounded-glass-sm\|surface-sunken\|rounded-control\|rounded-pill" src/index.css src/styles 2>/dev/null | head
```
Se algum token não existir, troque pelo equivalente que o repo já usa (`OrcadoXRealizado.tsx` e `PendenciasPage.tsx` são as referências). **Não crie token novo.**

- [ ] **Step 3: Rodar o portão**

```
cd app && npm run lint && npm run build
```
Esperado: limpo, zero avisos `jsx-a11y` novos.

- [ ] **Step 4: Commit**

```bash
git add app/src/features/empresa/components/ProjetosDoEspaco.tsx
git commit -m "feat(empresa): painel de projetos com ficha por linha, selo de encerrado e rodape da carteira (fase Projetos, T6)"
```

**Critério de pronto:** build e lint limpos; o subtítulo "simulação — números digitados, não apurados" está na tela; margem sem receita mostra `—`; "Novo projeto" só aparece para o dono **e** some quando a query está em erro; o encerrado continua na lista, na mesma ordem.

---

### Task 7: `OrcamentoPage.tsx` — três sub-abas com transição

**REQUIRED SUB-SKILL:** carregue `frontend-design` antes de escrever o JSX (regra do projeto — esta é a transição de sub-abas que a fase promete ao dono).

**Files:**
- Modify: `app/src/features/empresa/pages/OrcamentoPage.tsx:1-52` (o arquivo inteiro)

**Interfaces:**
- Consumes: `ProjetosDoEspaco` (T6).
- Produces: `?aba=gasto|receita|projetos` na URL; painéis `id="painel-gasto|painel-receita|painel-projetos"` com `role="tabpanel"`; abas `id="aba-…"` com `role="tab"`.

⚠️ **Esta tarefa deixa `app/tests/visual-empresa/metas-de-receita.spec.ts` VERMELHO de propósito** — o teste afirma hoje que os cartões `orcado-realizado` e `metas-receita` estão visíveis ao mesmo tempo, o que deixa de ser verdade com sub-abas. **A Tarefa 8 é o conserto e não pode ser pulada.** Não feche a fase com ele vermelho.

- [ ] **Step 1: Ver o estado atual (o RED que esta tarefa cria)**

```
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/metas-de-receita.spec.ts
```
Esperado agora: **1 passed**. Anote — depois do Step 2 ele passa a falhar, e é a Tarefa 8 que o conserta.

- [ ] **Step 2: Reescrever a página**

```tsx
// app/src/features/empresa/pages/OrcamentoPage.tsx
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { cn } from '../../../components/ui';
import { useCategorias, useTransacoes } from '../../../lib/hooks';
import { useEspacoAtivo } from '../../../lib/espacoAtivoContexto';
import { useMesAtivo } from '../mesAtivoContexto';
import { OrcadoXRealizado } from '../components/OrcadoXRealizado';
import { ProjetosDoEspaco } from '../components/ProjetosDoEspaco';

/**
 * Orçamento por centro de custo (microprocesso `2.6`, análise orçado ×
 * realizado — ver `docs/MAPA-DE-PROCESSOS.md`) do mês corrente. Aba própria
 * desde a Task 14 — decisão do dono em 23/08, que reverteu o Ruling 12.
 *
 * Fase Metas de receita (02/09, `1.2` metas e budget): a página passou a ter
 * DOIS cartões do mesmo componente — tetos de gasto e metas de receita.
 *
 * Fase Projetos (03/09, `1.6` / `7.7`): os dois cartões empilhados viraram
 * TRÊS SUB-ABAS — Gasto | Receita | Projetos —, decisão do dono por
 * AskUserQuestion. O mecanismo é o que `PendenciasPage.tsx:103-116,427-453` já
 * usa, COPIADO e não inventado: `role="tablist"`, par
 * `aria-selected`/`aria-controls`, estado na URL via `?aba=` com
 * `replace: true`, e só o painel ativo MONTADO.
 *
 * DEFAULT `'gasto'`: sem `?aba=`, a tela é exatamente a de antes — quem tem a
 * aba nos favoritos não perde o teto de gasto.
 *
 * Montar só o painel ativo aqui NÃO economiza rede (as duas queries de
 * Gasto/Receita são da página, e o cache do React Query é o mesmo) — economiza
 * DOM e mantém UM padrão só na base. Para Projetos economiza rede de verdade:
 * `useProjetos` só dispara quando a sub-aba é aberta.
 */

const ABAS = [
  { id: 'gasto', rotulo: 'Gasto' },
  { id: 'receita', rotulo: 'Receita' },
  { id: 'projetos', rotulo: 'Projetos' },
] as const;

type AbaId = (typeof ABAS)[number]['id'];

function ehAbaId(valor: string | null): valor is AbaId {
  return valor === 'gasto' || valor === 'receita' || valor === 'projetos';
}

export function OrcamentoPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const abaParam = searchParams.get('aba');
  const aba: AbaId = ehAbaId(abaParam) ? abaParam : 'gasto';

  function irPara(nova: AbaId) {
    setSearchParams(
      (prev) => {
        const proximo = new URLSearchParams(prev);
        proximo.set('aba', nova);
        return proximo;
      },
      { replace: true },
    );
  }

  const { espacoId } = useEspacoAtivo();
  const { dataInicio, dataFim, rotulo } = useMesAtivo().periodo;
  const { mesReferencia } = useMesAtivo();
  const { data: itens, isPending, isError } = useTransacoes({ dataInicio, dataFim });
  const { data: categorias, isPending: categoriasPending, isError: categoriasError } = useCategorias();

  const comum = {
    espacoId,
    itens: itens ?? [],
    itensPending: isPending,
    itensError: isError,
    categorias,
    categoriasPending,
    categoriasError,
    mesReferencia,
    mesLabel: rotulo,
  };

  return (
    <div className="flex flex-col gap-6 p-6 lg:p-8">
      {/* header removido -- título vem da Topbar (AppShellEmpresa) */}

      <div role="tablist" aria-label="Orçamento" className="flex gap-6 border-b border-border-glass text-sm">
        {ABAS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={`aba-${item.id}`}
            aria-selected={aba === item.id}
            aria-controls={`painel-${item.id}`}
            onClick={() => irPara(item.id)}
            className={cn(
              'flex min-h-11 items-center border-b-2 px-0.5 font-medium transition-colors',
              'duration-[var(--duration-fast)] ease-glass',
              'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
              aba === item.id
                ? 'border-accent-strong text-text-primary'
                : 'border-transparent text-text-secondary hover:text-text-primary',
            )}
          >
            {item.rotulo}
          </button>
        ))}
      </div>

      <PainelQueEntra aba={aba}>
        {aba === 'gasto' && <OrcadoXRealizado {...comum} lado="gasto" />}
        {aba === 'receita' && <OrcadoXRealizado {...comum} lado="receita" />}
        {aba === 'projetos' && <ProjetosDoEspaco espacoId={espacoId} />}
      </PainelQueEntra>
    </div>
  );
}

/**
 * A transição pedida pelo dono: fade curto + subida de 4px na montagem de cada
 * painel. Nada de biblioteca de animação — é o idioma que `Eclusa.tsx:96` e
 * `Mar.tsx:136` já usam, com `motion-reduce:transition-none` para quem pediu
 * menos movimento no sistema.
 *
 * O `requestAnimationFrame` existe porque a classe inicial e a final precisam
 * cair em QUADROS diferentes; aplicadas no mesmo, o browser não interpola nada.
 */
function PainelQueEntra({ aba, children }: { aba: AbaId; children: ReactNode }) {
  const [entrou, setEntrou] = useState(false);

  useEffect(() => {
    setEntrou(false);
    const quadro = requestAnimationFrame(() => setEntrou(true));
    return () => cancelAnimationFrame(quadro);
  }, [aba]);

  return (
    <div
      id={`painel-${aba}`}
      role="tabpanel"
      aria-labelledby={`aba-${aba}`}
      className={cn(
        'transition-[opacity,transform] duration-[var(--duration-base)] ease-glass',
        'motion-reduce:transition-none',
        entrou ? 'translate-y-0 opacity-100' : 'translate-y-1 opacity-0',
      )}
    >
      {children}
    </div>
  );
}
```

- [ ] **Step 3: Ver a página no navegador e rodar o portão parcial**

```
cd app && npm run lint && npm run build
```
Esperado: limpo.

```
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/orcamento-centro.spec.ts
```
Esperado: **verde** — a sub-aba padrão é `gasto`, então o cartão `orcado-realizado` continua na carga. Se este teste cair, é regressão de verdade e o conserto é aqui, não no teste.

- [ ] **Step 4: Commit**

```bash
git add app/src/features/empresa/pages/OrcamentoPage.tsx
git commit -m "feat(empresa): orcamento em tres sub-abas -- gasto, receita e projetos -- com estado na URL e transicao (fase Projetos, T7)"
```

**Critério de pronto:** build e lint limpos; `orcamento-centro.spec.ts` verde; a URL muda para `?aba=projetos` ao clicar; `metas-de-receita.spec.ts` está vermelho **e isso está anotado para a Tarefa 8**.

---

### Task 8: Ajustar `metas-de-receita.spec.ts` às sub-abas

**Files:**
- Modify: `app/tests/visual-empresa/metas-de-receita.spec.ts:76-85`

Nenhum outro implementador toca este arquivo. O ajuste é **obrigatório**: sem ele a fase entrega a suíte vermelha (risco §10 da spec, o mais provável e o mais barato de evitar).

- [ ] **Step 1: Ver o vermelho que a Tarefa 7 deixou (o RED)**

```
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/metas-de-receita.spec.ts
```
Esperado: **1 failed** — `getByTestId('metas-receita')` não está visível, porque agora ele vive na sub-aba "Receita" e a página abre em "Gasto". Leia a linha `1 failed`; não confie no exit code.

- [ ] **Step 2: Ajustar o teste**

Substituir o bloco de asserções (a partir de `await page.goto(...)`) por:

```ts
  await page.goto('/__preview/empresa-orcamento');

  // Âncora positiva: na carga, a sub-aba padrão é "Gasto" e o cartão de gasto
  // (o de sempre) está de pé — a fase Projetos não trocou um pelo outro, só
  // separou os dois em sub-abas. Sem esta âncora, o teste passaria numa página
  // que não renderizou nada.
  await expect(page.getByTestId('orcado-realizado')).toBeVisible();

  // UM clique -- o teto do teste de fumaça (política do dono, 02/09).
  await page.getByRole('tab', { name: 'Receita' }).click();

  const cartaoMetas = page.getByTestId('metas-receita');
  await expect(cartaoMetas).toBeVisible();
  await expect(cartaoMetas).toContainText('meta batida');
```

E atualizar o docblock do arquivo, acrescentando ao fim:

```
 * ⚠️ Fase Projetos (03/09): os dois cartões deixaram de conviver na mesma
 * rolagem -- `OrcamentoPage` passou a ter três sub-abas (Gasto | Receita |
 * Projetos). O teste agora ancora no cartão de GASTO na carga (sub-aba padrão)
 * e chega ao de receita com UM clique. A afirmação antiga ("os dois visíveis ao
 * mesmo tempo") deixou de ser verdade por decisão de produto, não por defeito.
```

Ajustar também o nome do teste, que hoje diz "ao lado do de gasto":

```ts
test('Metas de receita: meta batida aparece na sub-aba Receita, com o cartão de gasto na carga (1.2/2.6)', async ({ page }) => {
```

- [ ] **Step 3: Rodar e ver passar**

```
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/metas-de-receita.spec.ts
```
Esperado: **1 passed**.

- [ ] **Step 4: Commit**

```bash
git add app/tests/visual-empresa/metas-de-receita.spec.ts
git commit -m "test(empresa): metas de receita chega pela sub-aba Receita, com o cartao de gasto como ancora na carga (fase Projetos, T8)"
```

**Critério de pronto:** 1 passed; a âncora positiva (`orcado-realizado` visível na carga) está no teste; o docblock diz por que a afirmação antiga caiu.

---

### Task 9: O teste de fumaça da fase — `visual-empresa/projetos.spec.ts`

**Files:**
- Create: `app/tests/visual-empresa/projetos.spec.ts`

Este é **o único** teste de browser da fase (política do dono). Um `goto`, **um** clique, três asserções. Sem formulário, sem arrasto, sem Painel.

- [ ] **Step 1: Escrever o teste**

```ts
// app/tests/visual-empresa/projetos.spec.ts
/**
 * Projetos -- ficha de investimento x retorno (fase 1, 03/09, microprocessos
 * `1.6` decisao de investimento e `7.7` encerramento e margem, ver
 * `docs/MAPA-DE-PROCESSOS.md`).
 *
 * UM teste de FUMAÇA só (política do dono, 02/09 — "testes bem menores"): a
 * sub-aba monta, a ficha calcula, e o selo de encerrado cai na linha certa. O
 * formulário, a linha viva enquanto digita e o rodapé consolidado o dono valida
 * à mão pelo roteiro do relatório final.
 *
 * Molde de mock de rede idêntico a `metas-de-receita.spec.ts` (mesma suíte),
 * mais `**\/rest/v1/projetos*`. `espaco_id` `'usuario-mock'` é o que a rota de
 * preview injeta (`router.tsx`, `previewEmpresaOrcamento`).
 */
import { expect, test } from 'playwright/test';

const MOMENTO_DOS_MOCKS = new Date('2026-09-15T12:00:00');

const PROJETO_ABERTO = {
  id: 'proj-aberto',
  nome: 'Obra Cliente Norte',
  valor_investido: 10000,
  receita_prevista: 25000,
  data_inicio: '2026-09-01',
  data_fim: null,
  espaco_id: 'usuario-mock',
  criado_em: '2026-09-02T10:00:00Z',
};

const PROJETO_ENCERRADO = {
  id: 'proj-encerrado',
  nome: 'Reforma da Matriz',
  valor_investido: 4000,
  receita_prevista: 5000,
  data_inicio: '2026-07-01',
  data_fim: '2026-08-31', // no passado em relação ao relógio congelado
  espaco_id: 'usuario-mock',
  criado_em: '2026-07-01T10:00:00Z',
};

test('Projetos: a ficha mostra saldo e margem, e o selo "encerrado" cai só na linha encerrada (1.6/7.7)', async ({
  page,
}) => {
  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  for (const tabela of ['categorias', 'setores', 'orcamentos', 'transacoes']) {
    await page.route(`**/rest/v1/${tabela}*`, (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
    );
  }
  await page.route('**/rest/v1/projetos*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([PROJETO_ABERTO, PROJETO_ENCERRADO]),
    }),
  );

  await page.goto('/__preview/empresa-orcamento');

  // UM clique -- o teto do teste de fumaça.
  await page.getByRole('tab', { name: 'Projetos' }).click();

  const painel = page.getByTestId('projetos');
  await expect(painel).toBeVisible();
  await expect(painel).toContainText('Obra Cliente Norte');

  // A conta: 25.000 - 10.000 = 15.000, margem 15.000/25.000 = 60,0%.
  await expect(painel).toContainText('R$ 15.000,00');
  await expect(painel).toContainText('60,0%');

  // O selo cai na linha ENCERRADA e NÃO na aberta. As duas linhas existem (as
  // duas âncoras positivas acima e abaixo), então "não contém" aqui é uma
  // afirmação sobre a linha certa, não sobre uma tela vazia.
  const linhaEncerrada = painel.getByRole('row').filter({ hasText: 'Reforma da Matriz' });
  const linhaAberta = painel.getByRole('row').filter({ hasText: 'Obra Cliente Norte' });
  await expect(linhaEncerrada).toContainText('encerrado');
  await expect(linhaAberta).toContainText('Obra Cliente Norte');
  await expect(linhaAberta).not.toContainText('encerrado');
});
```

- [ ] **Step 2: Rodar**

```
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/projetos.spec.ts
```
Esperado: **1 passed**.

Se falhar: **corrija a PÁGINA quando a falha for de comportamento** (o saldo saiu errado, o selo caiu na linha errada) e **corrija o TESTE só quando for seletor** (o nome do papel ARIA, o formato do percentual). Se `formatPercent(0.6)` sair como `"60,0%"` ou `"60%"`, confira em `src/lib/format.ts:54-70` e use o texto real — não force o formato só para o teste passar.

- [ ] **Step 3: Commit**

```bash
git add app/tests/visual-empresa/projetos.spec.ts
git commit -m "test(empresa): fumaca da aba Projetos -- ficha calcula saldo e margem, selo de encerrado na linha certa (fase Projetos, T9)"
```

**Critério de pronto:** 1 passed; exatamente **um** clique no teste; o `not.toContainText` tem âncora positiva na mesma prova.

---

### Task 10: Fecho — portão completo, ROADMAP, RETOMAR-AQUI, memória

**Files:**
- Modify: `docs/ROADMAP-EMPRESA.md` (PARTE 6, seção nova de dívidas)
- Modify: `RETOMAR-AQUI.md` (bloco no topo)
- Create: `C:\Users\felip\.claude\projects\C--Users-felip\memory\project_volt_fase_projetos.md`
- Modify: `C:\Users\felip\.claude\projects\C--Users-felip\memory\MEMORY.md` (uma linha)

- [ ] **Step 1: O portão, uma suíte por vez, em foreground**

Antes de cada rodada, confirme que **nenhum Playwright residual** está no ar:

```powershell
Get-Process node -ErrorAction SilentlyContinue | Select-Object Id, StartTime
```
Se houver processo `node` de rodada anterior, encerre antes. **Nunca rode duas suítes ao mesmo tempo** (nem `npm test`, que roda as três juntas): a contenção pelo dev server já produziu 174 e 128 falsas falhas em 27/08 e uma isolada em 28/08.

Na ordem, cada comando em **foreground, timeout 600000 ms**, lendo a linha `N passed` / `N failed` — nunca o exit code, nunca com `| tail`:

```
cd app && npm run lint
cd app && npm run build
cd app && npx playwright test --project=unit
cd app && npx playwright test --project=visual-empresa
cd app && npx playwright test --project=visual
```

Números esperados:

| Suíte | Piso antes | Esperado agora |
|---|---|---|
| `unit` | 847 | **≥ 859** (5 da migration 0051 + 7 das puras) |
| `visual-empresa` | 494 | **495** |
| `visual` | 218 + 2 skip | **218 + 2 skip** |

**Falha conhecida, pré-existente:** `visual-empresa/eixo-saida-entrada.spec.ts:155` — strict-mode violation, dois links "Venda de setembro". **Não é regressão desta fase** e não deve ser consertada aqui; ela já está registrada como dívida. Se ela for a **única** falha de `visual-empresa`, o portão está passado — anote isso por escrito no relatório.

**Se aparecerem dezenas de falhas de uma vez, ou uma falha que dependa de tempo fixo: re-rode a suíte SOZINHA antes de investigar qualquer coisa.** Duas ocorrências independentes em 27/08 e uma em 28/08 fazem disso fato do ambiente.

- [ ] **Step 2: Dívidas no `docs/ROADMAP-EMPRESA.md`**

Na PARTE 6, acrescentar (a numeração corrente vai até **68**; a fase abre a partir de **69**):

```markdown
### Da fase Projetos — ficha de investimento × retorno (03/09)

Spec: `docs/superpowers/specs/2026-09-03-projetos-fase1-design.md` · plano:
`docs/superpowers/plans/2026-09-03-projetos-fase1.md`. Abre o setor 7 do mapa
(Operações — projetos e OS), que não tinha cobertura nenhuma.

| # | Dívida | Por quê ficou |
|---|---|---|
| 69 | **A migration `0051` NÃO está aplicada em produção** — a tabela `projetos` não existe lá. A aba degrada para o cartão "ainda não foi publicada" e esconde "Novo projeto" | Aplicar exige autorização explícita do dono na hora + ensaio a seco + prova por comportamento (Tarefa 11 do plano). A ordem vigente é não publicar |
| 70 | **Fase 2 — "medir"**: carimbar `transacoes.projeto_id` (FK composta `(espaco_id, projeto_id) → projetos (espaco_id, id)`, `on delete set null` na forma de lista, molde `0031:97-103`), seletor de projeto no lançamento, `resultadoPorProjeto` em `lib/agregacao.ts` (molde de `resultadoPorSetor`, `agregacao.ts:313-327`) e a ficha mostrando previsto × realizado | O `uq_projetos_espaco_id` já foi criado pela `0051` como alvo. Nasce de brainstorm próprio, quando o dono escolher a fase |
| 71 | **Projeto é transversal**: funcionário de escopo `setor` vê TODOS os projetos da empresa | Desenho, não vazamento (spec §4) — informação agregada, sem nome de pessoa e sem lançamento. Conserto, se um dia virar problema: uma coluna de escopo + policy |
| 72 | **Escrita só do dono** — não há verbo `gerir_projetos` | Verbo custaria duas migrations (55P04) e `permissoes.spec.ts` reprova verbo sem mecanismo real. Reversível em UMA migration de três policies |
| 73 | **Lista sem busca nem paginação** | Empresa pequena (uma a duas dezenas de projetos). O comentário no componente diz quando isso muda |
| 74 | **Sem `atualizado_em` em `projetos`** | O gatilho `set_atualizado_em` é aplicado por lista fixa (`schema.sql:449`) que não inclui a tabela nova; coluna sem gatilho seria coluna que mente. Mesma escolha de `setores`/`cargos` |
```

- [ ] **Step 3: `RETOMAR-AQUI.md`**

Bloco **no topo**, com: fase fechada, os hashes das tarefas, os três números do portão, a falha pré-existente registrada, e — em destaque — **a `0051` não foi aplicada em produção e nada foi publicado (sem push)**.

- [ ] **Step 4: Memória**

Criar `project_volt_fase_projetos.md` (frontmatter no molde dos outros arquivos de `memory/`) cobrindo: o pedido literal do cliente em 02/09; as cinco decisões do dono de 03/09; o que a fase entregou; **o estado da 0051 (escrita e provada em PGlite, NÃO aplicada)**; e o que a fase 2 herda.

Acrescentar uma linha em `MEMORY.md`:

```markdown
- [project-volt-fase-projetos](project_volt_fase_projetos.md) — fase 1 de Projetos (03/09): ficha investimento × retorno em sub-aba do Orçamento; migration 0051 escrita e provada em PGlite, NAO aplicada em producao, sem push
```

- [ ] **Step 5: Commit**

```bash
git add docs/ROADMAP-EMPRESA.md RETOMAR-AQUI.md
git commit -m "docs: fecho da fase Projetos -- dividas 69-74 e retomada; 0051 fica sem aplicar em producao (fase Projetos, T10)"
```

- [ ] **Step 6: Relatório final ao dono — o roteiro manual de 5 passos**

O teste de fumaça cobre a montagem e a conta; o resto é dele. Entregue estes cinco passos, nesta ordem:

1. Abrir **Orçamento** e conferir que a tela abre em **Gasto**, igual à de antes; trocar para **Receita** e **Projetos** vendo a URL mudar (`?aba=…`) e o painel entrar com o fade curto.
2. Clicar em **Novo projeto**, digitar um nome e os dois valores — **olhar a linha viva** recalculando saldo e margem a cada tecla.
3. Salvar e conferir a linha na ficha: investido, receita prevista, saldo, margem e o toast "Projeto criado".
4. Editar o projeto, pôr uma **data de fim no passado**, salvar, e ver o selo **encerrado** aparecer **sem** a linha sair do lugar nem mudar de ordem.
5. Cadastrar um segundo projeto e conferir o **rodapé "carteira"**: investido, previsto, saldo e margem da carteira inteira.

**Critério de pronto:** os três números do portão anotados por escrito; ROADMAP, RETOMAR-AQUI e memória atualizados; **nenhum `git push`**; a `0051` **não** aplicada em produção.

---

### Task 11: Aplicar a `0051` em produção — ⚠️ EXIGE AUTORIZAÇÃO EXPLÍCITA DO DONO NA HORA

**Esta tarefa NÃO faz parte da execução do plano.** Ela existe escrita para que, quando o dono disparar, ninguém improvise. Commit e push não implicam aplicação; a ordem vigente é **não publicar**.

**Pré-condições, todas obrigatórias:**

1. O dono autorizou **naquela conversa**, com estas palavras ou equivalente. Autorização de fase anterior não conta, e este plano não é autorização.
2. As Tarefas 1–10 estão fechadas e o portão verde.
3. O front e a migration andam juntos: se a `0051` for aplicada, a aba Projetos deve ir junto no mesmo empurrão.

**Procedimento — não pule nenhum passo:**

- [ ] **Passo 1 — Ensaio a seco, ANTES de qualquer escrita.** Imprima a lista de instruções que o aplicador separou do arquivo e **confira uma a uma contra `0051_projetos.sql`**. Foi assim que se pegou a `0019` descartando **em silêncio** todo comando precedido de comentário (14 reportadas, 24 reais) — teria criado a tabela **sem RLS, sem policies**, com o log dizendo "sucesso". A `0051` tem comentários antes de quase toda instrução: ela é exatamente o caso que aquele separador engoliria.
- [ ] **Passo 2 — Conexão.** Pooler `aws-1-sa-east-1.pooler.supabase.com:5432` (note **`aws-1`**, não `aws-0`), usuário `postgres.<ref>`, via `pg`, com o script **ao lado do `node_modules` que tem o `pg`** (`NODE_PATH` não funciona com ESM). Credenciais pelo **`tail -1`** do arquivo de credenciais — ele tem DOIS `sbp_` e o **primeiro é o revogado**. Nenhum token em arquivo versionado.
- [ ] **Passo 3 — Instrução por instrução, dentro de `BEGIN/COMMIT`** (o pooler 5432 é session mode, transação funciona), **conferindo o `rowCount` de cada uma**. **NUNCA o arquivo inteiro numa query só**: em 31/07 a `0018` foi enviada assim, o Postgres respondeu **COMMIT ok** e **nada mudou**. Um commit bem-sucedido não é prova de que algo mudou.
- [ ] **Passo 4 — Prova por COMPORTAMENTO, não por log.** Releia o banco: a tabela existe; `relrowsecurity` está ligado em `pg_class`; as **quatro** policies aparecem em `pg_policy`; os dois índices existem. Depois, pelo PostgREST: um `select` em `projetos` que devolve lista (como o dono) **e** um `insert` como não-dono que devolve **42501**. As duas provas juntas — a positiva e a negativa — ou não está provado.
- [ ] **Passo 5 — Conferir a tela.** A aba Projetos deixa de mostrar "ainda não foi publicada" e passa a listar; "Novo projeto" reaparece para o dono.

**Se o Passo 1 acusar divergência (menos instruções do que o arquivo tem): PARE.** Não tente contornar o separador. Conserte o aplicador, refaça o ensaio a seco e só então aplique.

---

## Self-review

**Cobertura da spec** — §2 decisões (T1 schema transversal, T7 sub-abas, T6 R$ e %) · §2.1 (T1 sem enum de status, T6 encerrado na lista, T6 lista simples, T1 sem unique de nome) · §3 migration (T1) · §4 RLS e ausência de verbo (T1, comentado no SQL) · §5.1 sub-abas (T7) · §5.2 painel (T6) · §5.3 diálogo (T5) · §5.4 service e hook (T3, T4) · §6 funções puras (T2) · §7 testes (T1, T2, T8, T9) · §8 produção (T11 + a decisão de degradação nas Global Constraints e T6) · §9 fase 2 (dívida 70 em T10) · §10 riscos (T8 é o conserto do mais provável; os outros viram dívidas 69/71/73) · §11 fecho (T10).

**Um implementador por arquivo** — `0051_projetos.sql`/`0051_down.sql`/`migration-0051.spec.ts` (T1) · `lib/projetos.ts`/`tests/projetos.spec.ts` (T2) · `services/projetos.ts` (T3) · `useProjetos.ts`+`hooks/index.ts` (T4) · `AddProjetoDialog.tsx` (T5) · `ProjetosDoEspaco.tsx` (T6) · `OrcamentoPage.tsx` (T7) · `metas-de-receita.spec.ts` (T8) · `visual-empresa/projetos.spec.ts` (T9) · docs e memória (T10). **Nenhum arquivo aparece em duas tarefas.**

**Consistência de tipos** — `ResultadoDoProjeto` com `investidoCent`/`previstoCent`/`saldoCent`/`margem` é usado com esses nomes exatos em T5 e T6. `Projeto` e `EntradaDeProjeto` nascem em T3 e são consumidos com esses nomes em T4, T5 e T6. `CHAVE_PROJETOS` nasce em T4 e não é referenciada em nenhum outro lugar. `ehTabelaAusente` nasce em T2 e é consumida só em T6.
</content>
</invoke>
