# Fase Empresa 6 — Hierarquia de cargos por nível — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fechar o furo I3 (escrita de `categorias` sem verbo) e dar aos cargos um eixo próprio de hierarquia — uma coluna `nivel` que decide quem pode criar, editar e apagar qual cargo.

**Architecture:** Quatro migrations pequenas e independentes. `permissao_cargo` ganha dois verbos numa migration isolada (o Postgres não deixa usar valor de enum novo na mesma transação em que ele nasce). O fix do I3 vem sozinho e pode ir a produção antes do resto. Depois entram a coluna `nivel` mais dois predicados `security definer`, e por fim as policies de `cargos`, que passam a exigir **verbo E nível E subconjunto de verbos** em vez de `espacos_meus_como_dono()` puro. Como criar/editar cargo são escritas diretas de tabela (não RPC), a guarda inteira vive nas policies — nenhuma RPC nova é necessária.

**Tech Stack:** Postgres 17.6 (Supabase) com RLS; PGlite para provar SQL em teste; React 19 + TanStack Query + Tailwind; runner do `playwright` (import de `playwright/test`, **não** `@playwright/test`).

**Spec:** `docs/superpowers/specs/2026-08-26-empresa6-hierarquia-de-cargos-design.md` (suposições S1–S5 aprovadas pelo dono sem ressalvas em 26/08/2026).

## Global Constraints

- **Comandos de qualidade rodam de dentro de `app/`:** `npm run lint` (zero avisos `jsx-a11y`), `npm run build` (`check:csp && tsc -b && vite build`, TypeScript strict), `npm test` (projetos `unit` e `visual`).
- **Import de teste é `from 'playwright/test'`.** `@playwright/test` não está instalado.
- **Migrations ficam em `supabase/migrations/`** (raiz do repo, **não** dentro de `app/`); rollbacks em `supabase/migrations/rollback/`.
- **Acentos em migration vão como escape Unicode** (`U&'Alimenta\00E7\00E3o'`), nunca o caractere. Os `comment on` seguem ASCII puro — é a convenção visível em toda a 0040/0041.
- **Migration aplicada é imutável na sua lógica executável.** 0030/0040 estão em produção: corrige-se por migration nova com `drop policy if exists` + `create policy`, nunca editando o arquivo antigo.
- **`nivel`: menor = mais forte.** 1 é o mais forte. Empates permitidos. Sem teto. `check (nivel >= 1)`.
- **A regra de autoridade sobre cargo é sempre a conjunção dos três:** ser dono **ou** (ter `gerir_cargos` **e** o alvo ter `nivel` estritamente maior **e** os `permissoes` do alvo serem subconjunto dos meus).
- **Commits vão direto no branch de trabalho**, um por tarefa, no formato `tipo(escopo): descrição` em português sem acento na primeira linha, terminando com `Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>`.
- **Nenhum teste cria usuário real** no Supabase de produção. Os testes de SQL usam PGlite; `criarUsuario` do helper escreve em `auth.users` de um banco em memória.

---

## Estrutura de arquivos

| Arquivo | Responsabilidade | Tarefa |
|---|---|---|
| `supabase/migrations/0042_verbos_de_gestao.sql` (novo) | **Só** os dois `alter type ... add value`. Nada mais pode entrar aqui. | 1 |
| `supabase/migrations/rollback/0042_down.sql` (novo) | Documenta que `alter type ... drop value` não existe no Postgres. | 1 |
| `app/src/lib/permissoes.ts` (modificar) | Lista `PERMISSOES` e rótulos em português — fonte única do texto que o admin lê. | 1, 5 |
| `app/tests/permissoes.spec.ts` (modificar) | Declaração das exceções temporárias e sua remoção. | 1, 2, 4 |
| `supabase/migrations/0043_verbo_na_categoria.sql` (novo) | Fix do I3: republica as 3 policies de escrita de `categorias` com a perna do verbo. | 2 |
| `supabase/migrations/rollback/0043_down.sql` (novo) | Devolve as policies da 0040. | 2 |
| `app/tests/migration-0043.spec.ts` (novo) | 5 testes do I3. | 2 |
| `supabase/migrations/0044_nivel_do_cargo.sql` (novo) | Coluna `nivel`, backfill, e os dois predicados `security definer`. | 3 |
| `supabase/migrations/rollback/0044_down.sql` (novo) | Derruba predicados e coluna. | 3 |
| `app/tests/migration-0044.spec.ts` (novo) | 3 testes da coluna e dos predicados. | 3 |
| `supabase/migrations/0045_hierarquia_de_cargos.sql` (novo) | Republica `cargos_insert/update/delete` com verbo + nível + subconjunto. | 4 |
| `supabase/migrations/rollback/0045_down.sql` (novo) | Devolve as policies dono-only da 0030. | 4 |
| `app/tests/migration-0045.spec.ts` (novo) | 11 testes simétricos de autoridade. | 4 |
| `app/src/lib/services/hierarquia.ts` (modificar) | `Cargo.nivel`, `EntradaDeCargo.nivel`, `apagarCargo`. | 5 |
| `app/src/lib/hooks/useHierarquia.ts` (modificar) | `useApagarCargo`. | 5 |
| `app/src/features/empresa/components/EditorDeCargo.tsx` (modificar) | Campo de nível no formulário. | 6 |
| `app/src/features/empresa/pages/HierarquiaPage.tsx` (modificar) | Gates de criar/editar deixam de ser só-dono; botão e confirmação de apagar. | 7 |

### Desvio deliberado do spec §5

O spec previa **uma** migration `0043` fazendo tudo. Este plano usa **quatro** (0042–0045). Motivo: o fix do I3 fica independente e pode ir a produção sem esperar a hierarquia; migrations pequenas são o hábito medido do repo (0041 = 175 linhas); e cada uma ganha seu próprio ciclo de teste e seu próprio portão de revisão.

### A armadilha de ordenação que define a Tarefa 1

`app/tests/permissoes.spec.ts` faz duas coisas que interagem mal com uma migration de enum isolada:

1. **compara a ordem de `PERMISSOES` com a ordem do enum no banco** — se a Tarefa 1 acrescentasse os valores só no SQL, esse teste ficaria vermelho até a Tarefa 5;
2. **exige que todo verbo tenha ponto de aplicação** em `supabase/migrations/`, `supabase/functions/` ou `app/src/lib/` — e `gerir_categorias` só ganha o dele na Tarefa 2, `gerir_cargos` só na Tarefa 4.

Por isso a Tarefa 1 acrescenta os valores **no enum e em `PERMISSOES` juntos**, e declara os dois como exceção temporária no formato que o arquivo já usa para `usar_consultor`. As Tarefas 2 e 4 **removem cada uma a sua exceção** ao criar a policy que consome o verbo. Assim a suíte fica verde em todo commit e a dívida se cobra sozinha.

---

## Task 1: Os dois verbos no enum e na lista

**Files:**
- Create: `supabase/migrations/0042_verbos_de_gestao.sql`
- Create: `supabase/migrations/rollback/0042_down.sql`
- Modify: `app/src/lib/permissoes.ts:31-39` (lista) e `:53-61` (rótulos)
- Modify: `app/tests/permissoes.spec.ts` (perto da linha 187, onde `usar_consultor` já está declarado)

**Interfaces:**
- Consumes: nada.
- Produces: os valores `'gerir_categorias'` e `'gerir_cargos'` do enum `public.permissao_cargo`, consumidos pelas Tarefas 2 e 4; o tipo `Permissao` de `permissoes.ts` passa a incluir os dois literais.

- [ ] **Step 1: Ler o formato da exceção existente antes de escrever**

Abra `app/tests/permissoes.spec.ts` em torno da linha 187 e leia como `usar_consultor` está declarado como exceção temporária. **Copie o formato existente — não invente uma estrutura nova.** O arquivo é a fonte da verdade do formato; este plano não o reproduz porque reproduzi-lo de memória arriscaria divergir do real.

- [ ] **Step 2: Escrever a migration 0042**

Crie `supabase/migrations/0042_verbos_de_gestao.sql`. Ela contém **exclusivamente** os dois `alter type`. Nenhuma policy, função, `update` ou `do $$` pode mencionar os valores novos aqui — o Postgres recusa usar um valor de enum na mesma transação em que ele foi acrescentado.

```sql
-- ============================================================================
-- 0042 -- Dois verbos novos em `permissao_cargo`, e SO isso.
--
-- ## Por que uma migration so para isto
-- O Postgres NAO permite USAR um valor de enum na MESMA transacao em que ele
-- foi acrescentado (erro 55P04, "unsafe use of new value of enum type"). Como
-- as policies que consomem estes dois verbos vivem nas migrations 0043 e 0045,
-- os `alter type` tem de ficar sozinhos, numa migration anterior. Nao
-- acrescente NADA a este arquivo: qualquer policy, funcao ou update que
-- mencione 'gerir_categorias' ou 'gerir_cargos' aqui quebra a aplicacao.
--
-- ## Os dois verbos
-- `gerir_categorias` -- fecha o I3 da revisao final da Fase Empresa 5: a 0040
-- deixou a escrita de `categorias` gateada SO por escopo, sem nenhuma perna de
-- verbo, entao qualquer membro com escopo `setor`/`tudo` cria e apaga
-- categoria do setor. A 0043 exige este verbo junto do escopo.
-- `gerir_cargos` -- o verbo que a 0045 exige (junto com o nivel do cargo) para
-- criar, editar ou apagar cargo. Hoje isso e dono-only, sem verbo nenhum.
--
-- Idempotente (`if not exists`). PG 17.6 (Supabase); provado no PGlite via
-- app/tests/permissoes.spec.ts.
-- ============================================================================

alter type public.permissao_cargo add value if not exists 'gerir_categorias';
alter type public.permissao_cargo add value if not exists 'gerir_cargos';
```

- [ ] **Step 3: Escrever o rollback 0042**

Crie `supabase/migrations/rollback/0042_down.sql`. Ele é honesto sobre não poder desfazer nada:

```sql
-- ============================================================================
-- ROLLBACK DA 0042 -- ESTE ARQUIVO NAO E UMA MIGRATION.
--
-- ATENCAO -- ELE NAO DESFAZ NADA, E ISSO E UMA LIMITACAO DO POSTGRES, NAO UM
-- ESQUECIMENTO. Nao existe `alter type ... drop value`. Um valor acrescentado
-- a um enum e permanente; a unica forma de remove-lo seria recriar o tipo
-- inteiro (drop type + create type), o que exigiria derrubar e recriar TODAS
-- as colunas e funcoes que o referenciam -- `cargos.permissoes`,
-- `espacos_onde_posso(permissao_cargo)`, `pode_outorgar_cargo` e as policies
-- de `transacoes`/`categorias`/`cargos`. Isso e destrutivo demais para um
-- rollback e nao esta implementado aqui de proposito.
--
-- O que fazer se a Fase Empresa 6 for revertida: rode os rollbacks da 0045,
-- 0044 e 0043 (nessa ordem). Os dois valores de enum ficam no banco sem
-- nenhuma policy consultando-os -- inertes, exatamente como `usar_consultor`
-- ja esta hoje. Isso nao abre buraco: verbo sem ponto de aplicacao nao
-- concede nada.
-- ============================================================================

-- Intencionalmente vazio. Ver o cabecalho.
```

- [ ] **Step 4: Acrescentar os verbos em `permissoes.ts`**

Em `app/src/lib/permissoes.ts:31-39`, a lista passa a ser (a ordem tem de bater com a do enum, e os valores novos entram **no fim**, porque `alter type add value` sem `before`/`after` acrescenta no fim):

```ts
export const PERMISSOES = [
  'lancar',
  'anexar_nota',
  'editar_proprio',
  'editar_alheio',
  'apagar_lancamento',
  'gerir_pessoas',
  'usar_consultor',
  'gerir_categorias',
  'gerir_cargos',
] as const;
```

E em `ROTULO_PERMISSAO` (`:53-61`), acrescente as duas entradas — rótulo descreve o que a pessoa PODE, não o nome técnico:

```ts
  gerir_categorias: 'Criar e apagar categorias do setor',
  gerir_cargos: 'Criar e apagar cargos abaixo do dela',
```

Atualize também o docblock do topo do arquivo (`:8-15`), que hoje diz "UMA temporária (`usar_consultor`)": passam a ser três temporárias até as Tarefas 2 e 4 removerem as duas novas.

- [ ] **Step 5: Declarar as duas exceções temporárias**

Em `app/tests/permissoes.spec.ts`, no mesmo lugar e formato de `usar_consultor` (lido no Step 1), declare:

- `gerir_categorias` — motivo: "ponto de aplicação chega na 0043 (Tarefa 2 do plano da Fase Empresa 6)".
- `gerir_cargos` — motivo: "ponto de aplicação chega na 0045 (Tarefa 4 do plano da Fase Empresa 6)".

- [ ] **Step 6: Rodar a suíte e confirmar verde**

Rode de dentro de `app/`: `npm test -- --project=unit`
Esperado: PASS. Em especial o teste de ordem `PERMISSOES` × enum e o de ponto de aplicação. Se o de ordem falhar, a ordem da lista TS divergiu do enum — confira que os dois valores estão no **fim** dos dois lugares.

- [ ] **Step 7: Lint e build**

Rode de dentro de `app/`: `npm run lint && npm run build`
Esperado: ambos PASS, zero avisos.

- [ ] **Step 8: Commit**

```bash
git add supabase/migrations/0042_verbos_de_gestao.sql supabase/migrations/rollback/0042_down.sql app/src/lib/permissoes.ts app/tests/permissoes.spec.ts
git commit -m "feat(0042): dois verbos novos no enum permissao_cargo

gerir_categorias e gerir_cargos entram sozinhos numa migration propria --
o Postgres nao deixa usar valor de enum recem-criado na mesma transacao.
Ambos declarados como excecao temporaria no spec ate as policies que os
consomem chegarem (0043 e 0045).

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Task 2: Fix do I3 — categoria exige verbo, não só escopo

**Files:**
- Create: `supabase/migrations/0043_verbo_na_categoria.sql`
- Create: `supabase/migrations/rollback/0043_down.sql`
- Create: `app/tests/migration-0043.spec.ts`
- Modify: `app/tests/permissoes.spec.ts` (remover a exceção de `gerir_categorias`)

**Interfaces:**
- Consumes: `'gerir_categorias'` (Tarefa 1); `public.espacos_onde_posso(public.permissao_cargo)` da 0032.
- Produces: nada que tarefas posteriores consumam. Esta tarefa é independente das 3, 4, 5, 6 e 7 — pode ir a produção sozinha.

**Nota importante antes de começar:** o teste `migration-0040.spec.ts:243` ("membro com escopo SETOR cria categoria do PROPRIO setor") **não vai quebrar**, e não deve ser alterado. Ele chama `bancoComMigrationsReais(40)`, que fixa a época do banco na migration 40 e nunca enxerga a 0043. Ele documenta o comportamento **daquela época**, corretamente. O teste novo desta tarefa prova a época 43.

- [ ] **Step 1: Escrever o teste que falha**

Crie `app/tests/migration-0043.spec.ts`. As três primeiras linhas do import e o `arquivoRollback` são copiados de `migration-0041.spec.ts:17-24` porque `arquivoRollback` **não é exportado** pelo helper — cada spec o declara localmente.

```ts
/**
 * Prende o fechamento do I3 da revisao final da Fase Empresa 5: a 0040 gateou
 * a escrita de `categorias` SO por escopo (`0040:253-303`), sem nenhuma perna
 * de verbo, contra a decisao f do SS7 do spec da Fase 5. Qualquer membro com
 * escopo `setor` ou `tudo` criava e apagava categoria do setor, mesmo sem
 * nenhum verbo administrativo. A 0043 exige `gerir_categorias` JUNTO do
 * escopo.
 *
 * Os testes de `migration-0040.spec.ts` que provam o comportamento antigo
 * continuam corretos e NAO foram alterados: eles chamam
 * `bancoComMigrationsReais(40)`, que fixa a epoca do banco na 40 e nunca
 * enxerga esta migration.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'playwright/test';
import type { PGlite } from '@electric-sql/pglite';
import { bancoComMigrationsReais, comoUsuario, criarUsuario, erroDe, pastaDasMigrations } from './helpers/pglite-rls';

function arquivoRollback(nome: string): string {
  return readFileSync(join(pastaDasMigrations(), 'rollback', nome), 'utf8');
}

/**
 * Empresa com dono, setor Comercial, e DOIS membros de escopo `setor` no
 * Comercial: um SEM `gerir_categorias` (`semVerbo`) e um COM (`comVerbo`).
 * A diferenca entre os dois e exatamente o que a 0043 introduz.
 */
async function cenarioVerboNaCategoria(db: PGlite) {
  const dono = await criarUsuario(db, { email: 'dona@acme.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme', false) returning id`,
  );
  const espaco = esp[0].id;
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`,
    [espaco, dono],
  );
  const { rows: set } = await db.query<{ id: string }>(
    `insert into public.setores (espaco_id, nome) values ($1,'Comercial') returning id`, [espaco],
  );
  const setor = set[0].id;
  const { rows: cgSem } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1,'Analista','setor','{lancar}') returning id`, [espaco],
  );
  const { rows: cgCom } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1,'Coordenador','setor','{lancar,gerir_categorias}') returning id`, [espaco],
  );
  const semVerbo = await criarUsuario(db, { email: 'sem@acme.local' });
  const comVerbo = await criarUsuario(db, { email: 'com@acme.local' });
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
     values ($1,$2,'lancador',$3,$4), ($1,$5,'lancador',$6,$4)`,
    [espaco, semVerbo, cgSem[0].id, setor, comVerbo, cgCom[0].id],
  );
  return { dono, espaco, setor, semVerbo, comVerbo };
}

test('escopo SETOR sem gerir_categorias NAO cria categoria do proprio setor (I3 fechado)', async () => {
  const db = await bancoComMigrationsReais(43);
  const c = await cenarioVerboNaCategoria(db);
  await comoUsuario(db, c.semVerbo, async () => {
    const erro = await erroDe(() => db.query(
      `insert into public.categorias (espaco_id, nome, icone, cor, tipo, setor_id)
       values ($1,'Comissao','percent','#6d5efc','despesa',$2)`, [c.espaco, c.setor]));
    expect(erro.code).toBe('42501');
  });
});

test('escopo SETOR COM gerir_categorias cria categoria do proprio setor', async () => {
  const db = await bancoComMigrationsReais(43);
  const c = await cenarioVerboNaCategoria(db);
  await comoUsuario(db, c.comVerbo, async () => {
    await db.query(
      `insert into public.categorias (espaco_id, nome, icone, cor, tipo, setor_id)
       values ($1,'Comissao','percent','#6d5efc','despesa',$2)`, [c.espaco, c.setor]);
  });
  const { rows } = await db.query(`select id from public.categorias where nome = 'Comissao'`);
  expect(rows.length).toBe(1);
});

test('escopo SETOR sem o verbo NAO apaga categoria do setor -- prova por CONTAGEM', async () => {
  const db = await bancoComMigrationsReais(43);
  const c = await cenarioVerboNaCategoria(db);
  const { rows: cat } = await db.query<{ id: string }>(
    `insert into public.categorias (espaco_id, nome, icone, cor, tipo, setor_id)
     values ($1,'Comissao','percent','#6d5efc','despesa',$2) returning id`, [c.espaco, c.setor]);
  await comoUsuario(db, c.semVerbo, async () => {
    // DELETE barrado pelo `using` da policy NAO levanta erro -- volta zero
    // linhas em silencio. Um teste que so esperasse excecao passaria verde
    // contra um buraco aberto.
    await db.query(`delete from public.categorias where id = $1`, [cat[0].id]);
  });
  const { rows } = await db.query(`select id from public.categorias where id = $1`, [cat[0].id]);
  expect(rows.length, 'o delete cego de quem nao tem o verbo nao pode ter pegado a categoria').toBe(1);
});

test('categoria BASICA continua dono-only, mesmo com gerir_categorias -- nao-regressao', async () => {
  const db = await bancoComMigrationsReais(43);
  const c = await cenarioVerboNaCategoria(db);
  await comoUsuario(db, c.comVerbo, async () => {
    const erro = await erroDe(() => db.query(
      `insert into public.categorias (espaco_id, nome, icone, cor, tipo)
       values ($1,'Nova basica','tag','#6d5efc','despesa')`, [c.espaco]));
    expect(erro.code).toBe('42501');
  });
});

test('o rollback da 0043 devolve a policy da 0040 -- escopo sozinho volta a bastar', async () => {
  const db = await bancoComMigrationsReais(43);
  const c = await cenarioVerboNaCategoria(db);
  await db.exec(arquivoRollback('0043_down.sql'));
  await comoUsuario(db, c.semVerbo, async () => {
    // Depois do rollback o I3 volta -- prova que o rollback restaurou a
    // expressao VELHA, nao uma intermediaria.
    await db.query(
      `insert into public.categorias (espaco_id, nome, icone, cor, tipo, setor_id)
       values ($1,'Comissao','percent','#6d5efc','despesa',$2)`, [c.espaco, c.setor]);
  });
  const { rows } = await db.query(`select id from public.categorias where nome = 'Comissao'`);
  expect(rows.length).toBe(1);
});
```

- [ ] **Step 2: Rodar e confirmar que falha**

Rode de dentro de `app/`: `npm test -- --project=unit -g "migration-0043"`
Esperado: FAIL. Os arquivos `0043_verbo_na_categoria.sql` e `rollback/0043_down.sql` ainda não existem, então `bancoComMigrationsReais(43)` sobe um banco na época 40 e o primeiro teste falha porque o insert **passa** (`erroDe` lança quando a consulta passa).

- [ ] **Step 3: Escrever a migration 0043**

Crie `supabase/migrations/0043_verbo_na_categoria.sql`. As três policies de escrita da 0040 são republicadas com a perna do verbo dentro do ramo `setor_id is not null`. A policy `categorias_select` **não é tocada** — ver quem vê continua sendo escopo puro, que é o desenho correto.

```sql
-- ============================================================================
-- 0043 -- Escrita de categoria exige VERBO, nao so escopo (fix do I3).
--
-- ## O buraco
-- A 0040 (JA EM PRODUCAO) gateou `categorias_insert/update/delete` so pelo
-- escopo do cargo: qualquer membro ativo com escopo `setor` ou `tudo` cria e
-- apaga categoria daquele setor, mesmo sem nenhum verbo administrativo. O
-- spec da Fase 5 (SS7, decisao f) previa restricao a "gerente, com guarda de
-- verbo"; a policy nao implementou a segunda metade. O proprio arquivo da
-- 0040 registra a pergunta em aberto (0040:191-208), e o comentario de
-- app/tests/migration-0040.spec.ts:233-242 nomeia o achado.
--
-- ## Por que isso importa mais do que parece
-- `escopo` foi desenhado como filtro de VISIBILIDADE de `transacoes` -- o
-- proprio codigo declara isso em app/src/lib/permissoes.ts:43-47 ("'ve' e
-- 'pode' sao coisas diferentes"). Gatear uma acao DESTRUTIVA por um eixo de
-- visibilidade e o erro de fundo: um cargo "Auditor" com escopo `tudo` e zero
-- verbos e alguem que enxerga a empresa inteira e nao manda em nada -- e a
-- policy da 0040 o deixava apagar categoria de qualquer setor.
--
-- ## O conserto
-- A perna do ramo `setor_id is not null` ganha um `and` de
-- `espacos_onde_posso('gerir_categorias')`. Dois eixos, como em 0039/0041
-- (`gerir_pessoas` E `pode_outorgar_cargo`), nunca um so.
--
-- ## Por que uma migration NOVA e nao editar a 0040
-- 0040 esta APLICADA EM PRODUCAO. Convencao do repo (0038/0041): migration
-- aplicada e imutavel na sua logica executavel, corrigida so por uma nova.
--
-- ⚠️ NAO SIMPLIFICAR para um OR plano -- o mesmo aviso da 0040:237-241. A
-- perna do escopo tem de ficar DENTRO do ramo `setor_id is not null`; solta,
-- ela deixaria um nao-dono escrever a categoria BASICA da empresa.
--
-- `categorias_select` NAO e tocada: quem VE continua sendo decidido so pelo
-- escopo, que e exatamente o trabalho para o qual o escopo foi desenhado.
--
-- Idempotente. PG 17.6 (Supabase); provado no PGlite
-- (app/tests/migration-0043.spec.ts).
-- ============================================================================

drop policy if exists categorias_insert on public.categorias;
create policy categorias_insert on public.categorias
  for insert to authenticated
  with check (
    espaco_id in (select public.espacos_meus())
    and (
      ( setor_id is null
        and espaco_id in (select public.espacos_meus_como_dono()) )
      or ( setor_id is not null
           and espaco_id in (select public.espacos_onde_posso('gerir_categorias'))
           and ( espaco_id in (select public.espacos_escopo_tudo())
                 or setor_id in (select public.meus_setores()) ) )
    )
  );

drop policy if exists categorias_update on public.categorias;
create policy categorias_update on public.categorias
  for update to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and (
      ( setor_id is null
        and espaco_id in (select public.espacos_meus_como_dono()) )
      or ( setor_id is not null
           and espaco_id in (select public.espacos_onde_posso('gerir_categorias'))
           and ( espaco_id in (select public.espacos_escopo_tudo())
                 or setor_id in (select public.meus_setores()) ) )
    )
  )
  with check (
    espaco_id in (select public.espacos_meus())
    and (
      ( setor_id is null
        and espaco_id in (select public.espacos_meus_como_dono()) )
      or ( setor_id is not null
           and espaco_id in (select public.espacos_onde_posso('gerir_categorias'))
           and ( espaco_id in (select public.espacos_escopo_tudo())
                 or setor_id in (select public.meus_setores()) ) )
    )
  );

drop policy if exists categorias_delete on public.categorias;
create policy categorias_delete on public.categorias
  for delete to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and (
      ( setor_id is null
        and espaco_id in (select public.espacos_meus_como_dono()) )
      or ( setor_id is not null
           and espaco_id in (select public.espacos_onde_posso('gerir_categorias'))
           and ( espaco_id in (select public.espacos_escopo_tudo())
                 or setor_id in (select public.meus_setores()) ) )
    )
  );

-- Auto-verificacao: `categorias` continua com 4 policies (select intocada +
-- as 3 republicadas), e as 3 de escrita mencionam o verbo novo.
do $$
declare
  v_total int;
  v_com_verbo int;
begin
  select count(*) into v_total
    from pg_policies where schemaname = 'public' and tablename = 'categorias';
  if v_total <> 4 then
    raise exception 'esperava 4 policies em categorias, achei %', v_total;
  end if;
  select count(*) into v_com_verbo
    from pg_policies
   where schemaname = 'public' and tablename = 'categorias'
     and coalesce(qual, '') || coalesce(with_check, '') like '%gerir_categorias%';
  if v_com_verbo <> 3 then
    raise exception 'esperava 3 policies de escrita citando gerir_categorias, achei %', v_com_verbo;
  end if;
end $$;
```

- [ ] **Step 4: Escrever o rollback 0043**

Crie `supabase/migrations/rollback/0043_down.sql`. Ele republica as três policies **exatamente** como a 0040 as deixou (copiadas literalmente de `0040:252-303`), sem a perna do verbo:

```sql
-- ============================================================================
-- ROLLBACK DA 0043 -- ESTE ARQUIVO NAO E UMA MIGRATION.
--
-- Devolve `categorias_insert/update/delete` ao corpo EXATO da 0040 -- a versao
-- com o I3 aberto (escopo sozinho basta para escrever categoria de setor).
--
-- ATENCAO -- ISTO REABRE O I3. So usar se o dono decidir reverter a Fase
-- Empresa 6.
--
-- ATENCAO 2 -- ISTO NAO DESFAZ categorias ja criadas ou apagadas. So tira a
-- guarda; linhas ja alteradas continuam como ficaram.
--
-- Idempotente. PG 17.6 (Supabase); mesmo par migration/rollback provado no
-- PGlite (app/tests/migration-0043.spec.ts).
-- ============================================================================

drop policy if exists categorias_insert on public.categorias;
create policy categorias_insert on public.categorias
  for insert to authenticated
  with check (
    espaco_id in (select public.espacos_meus())
    and (
      ( setor_id is null
        and espaco_id in (select public.espacos_meus_como_dono()) )
      or ( setor_id is not null
           and ( espaco_id in (select public.espacos_escopo_tudo())
                 or setor_id in (select public.meus_setores()) ) )
    )
  );

drop policy if exists categorias_update on public.categorias;
create policy categorias_update on public.categorias
  for update to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and (
      ( setor_id is null
        and espaco_id in (select public.espacos_meus_como_dono()) )
      or ( setor_id is not null
           and ( espaco_id in (select public.espacos_escopo_tudo())
                 or setor_id in (select public.meus_setores()) ) )
    )
  )
  with check (
    espaco_id in (select public.espacos_meus())
    and (
      ( setor_id is null
        and espaco_id in (select public.espacos_meus_como_dono()) )
      or ( setor_id is not null
           and ( espaco_id in (select public.espacos_escopo_tudo())
                 or setor_id in (select public.meus_setores()) ) )
    )
  );

drop policy if exists categorias_delete on public.categorias;
create policy categorias_delete on public.categorias
  for delete to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and (
      ( setor_id is null
        and espaco_id in (select public.espacos_meus_como_dono()) )
      or ( setor_id is not null
           and ( espaco_id in (select public.espacos_escopo_tudo())
                 or setor_id in (select public.meus_setores()) ) )
    )
  );
```

- [ ] **Step 5: Rodar e confirmar que passa**

Rode de dentro de `app/`: `npm test -- --project=unit -g "migration-0043"`
Esperado: PASS, 5 testes.

- [ ] **Step 6: Remover a exceção de `gerir_categorias`**

Em `app/tests/permissoes.spec.ts`, remova a declaração de exceção temporária de `gerir_categorias` criada na Tarefa 1 — o verbo agora tem ponto de aplicação (3 policies na 0043). Atualize o docblock de `permissoes.ts:8-15` para refletir que restam duas temporárias.

- [ ] **Step 7: Rodar a suíte inteira**

Rode de dentro de `app/`: `npm test -- --project=unit && npm run lint && npm run build`
Esperado: tudo PASS. Confirme especialmente que `migration-0040.spec.ts` continua verde — se ele ficou vermelho, alguém mexeu num arquivo que a época 40 enxerga, o que não deveria acontecer.

- [ ] **Step 8: Commit**

```bash
git add supabase/migrations/0043_verbo_na_categoria.sql supabase/migrations/rollback/0043_down.sql app/tests/migration-0043.spec.ts app/tests/permissoes.spec.ts app/src/lib/permissoes.ts
git commit -m "fix(0043): escrita de categoria exige verbo, nao so escopo (I3)

A 0040 gateou categorias_insert/update/delete so por escopo, deixando
qualquer membro com escopo setor/tudo criar e apagar categoria do setor
sem nenhum verbo administrativo. Agora exige gerir_categorias junto do
escopo -- dois eixos, como em 0039/0041.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Task 3: A coluna `nivel` e os dois predicados

**Files:**
- Create: `supabase/migrations/0044_nivel_do_cargo.sql`
- Create: `supabase/migrations/rollback/0044_down.sql`
- Create: `app/tests/migration-0044.spec.ts`

**Interfaces:**
- Consumes: nada da Tarefa 2 (independente dela).
- Produces:
  - coluna `public.cargos.nivel integer not null default 5 check (nivel >= 1)`;
  - `public.meu_nivel_de_cargo(p_espaco uuid) returns integer` — `stable security definer`, devolve `null` para quem não tem cargo;
  - `public.verbos_do_meu_cargo(p_espaco uuid) returns public.permissao_cargo[]` — `stable security definer`, devolve `null` para quem não tem cargo.

  As duas funções são consumidas pelas policies da Tarefa 4; a coluna é consumida pela Tarefa 5 (TS) em diante.

- [ ] **Step 1: Escrever o teste que falha**

Crie `app/tests/migration-0044.spec.ts`:

```ts
/**
 * A coluna `cargos.nivel` e os dois predicados que a Tarefa 4 usa nas policies
 * (spec 2026-08-26 SS4). Convencao: MENOR = MAIS FORTE, 1 e o mais forte,
 * empates permitidos, sem teto.
 *
 * O terceiro teste prende uma propriedade fragil de proposito: os predicados
 * devolvem `null` para quem nao tem cargo, e `null` em comparacao numerica e
 * falso -- e assim que "membro sem cargo nao gere cargo nenhum" cai de graca
 * nas policies da 0045. Quem trocar isso por um `coalesce` abre um buraco sem
 * nenhum outro teste reclamar.
 */
import { expect, test } from 'playwright/test';
import type { PGlite } from '@electric-sql/pglite';
import { bancoComMigrationsReais, comoUsuario, criarUsuario } from './helpers/pglite-rls';

/** Dono, um cargo N3 com dois verbos, e um membro nesse cargo. */
async function cenarioNivel(db: PGlite) {
  const dono = await criarUsuario(db, { email: 'dona@acme.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme', false) returning id`,
  );
  const espaco = esp[0].id;
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`,
    [espaco, dono],
  );
  const { rows: cg } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
     values ($1,'Diretor','setor','{lancar,gerir_cargos}',3) returning id`, [espaco],
  );
  const diretor = await criarUsuario(db, { email: 'dir@acme.local' });
  const semCargo = await criarUsuario(db, { email: 'nada@acme.local' });
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id)
     values ($1,$2,'lancador',$3), ($1,$4,'lancador',null)`,
    [espaco, diretor, cg[0].id, semCargo],
  );
  return { dono, espaco, cargoDiretor: cg[0].id, diretor, semCargo };
}

test('cargo criado sem nivel explicito cai no default 5 -- backfill conservador', async () => {
  const db = await bancoComMigrationsReais(44);
  const c = await cenarioNivel(db);
  const { rows } = await db.query<{ nivel: number }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1,'Sem nivel','proprios','{lancar}') returning nivel`, [c.espaco]);
  expect(rows[0].nivel).toBe(5);
});

test('meu_nivel_de_cargo e verbos_do_meu_cargo devolvem o cargo do chamador', async () => {
  const db = await bancoComMigrationsReais(44);
  const c = await cenarioNivel(db);
  await comoUsuario(db, c.diretor, async () => {
    const { rows } = await db.query<{ nivel: number; verbos: string[] }>(
      `select public.meu_nivel_de_cargo($1) as nivel,
              public.verbos_do_meu_cargo($1) as verbos`, [c.espaco]);
    expect(rows[0].nivel).toBe(3);
    expect(rows[0].verbos).toContain('gerir_cargos');
  });
});

test('membro SEM cargo recebe null dos dois predicados -- e null nao passa em comparacao', async () => {
  const db = await bancoComMigrationsReais(44);
  const c = await cenarioNivel(db);
  await comoUsuario(db, c.semCargo, async () => {
    const { rows } = await db.query<{ nivel: number | null; comparacao: boolean | null }>(
      `select public.meu_nivel_de_cargo($1) as nivel,
              (9 > public.meu_nivel_de_cargo($1)) as comparacao`, [c.espaco]);
    expect(rows[0].nivel).toBe(null);
    // A propriedade que as policies da 0045 dependem: comparar com null nao da
    // true. Se alguem envolver o predicado num `coalesce`, este teste cai.
    expect(rows[0].comparacao).toBe(null);
  });
});
```

- [ ] **Step 2: Rodar e confirmar que falha**

Rode de dentro de `app/`: `npm test -- --project=unit -g "migration-0044"`
Esperado: FAIL. A coluna `nivel` não existe, então o `insert` da fixture morre com `42703` (undefined column).

- [ ] **Step 3: Escrever a migration 0044**

Crie `supabase/migrations/0044_nivel_do_cargo.sql`:

```sql
-- ============================================================================
-- 0044 -- `cargos.nivel`: o eixo PROPRIO de hierarquia entre cargos.
--
-- ## Por que um eixo novo em vez de reusar o que existe
-- Ate aqui a unica ordenacao entre cargos era DERIVADA do conteudo, em
-- `pode_outorgar_cargo` (0039:104-159): verbos do alvo subconjunto dos meus E
-- `rank_escopo(alvo) <= rank_escopo(meu)`. Duas limitacoes:
--   1. e uma ordem PARCIAL, e dois cargos identicos EMPATAM -- e empate PASSA
--      no teste "nao e maior". O dono pediu "diretor nao apaga outro diretor",
--      que exige dominancia ESTRITA;
--   2. `rank_escopo` ordena VISIBILIDADE, nao chefia. Usar escopo como escada
--      seria repetir o erro do I3 (ver 0043): um cargo "Auditor" com escopo
--      `tudo` e zero verbos ficaria "acima" de um gerente.
-- Dai uma coluna dedicada.
--
-- ## A convencao, e ela e contra-intuitiva -- leia antes de comparar
-- MENOR = MAIS FORTE. 1 e o mais forte. "Estritamente mais fraco que o meu" e
-- `alvo.nivel > meu_nivel`, com o SINAL DE MAIOR. Empates sao permitidos (nao
-- ha indice unico): "Diretor Financeiro" e "Diretor de RH" podem dividir o
-- grau 3 e nenhum manda no outro. Nao ha teto.
--
-- ## O backfill e conservador de proposito
-- Todo cargo existente vai para o default 5 -- todos empatados, e a regra
-- estrita entao nega tudo entre eles. NENHUM cargo ganha autoridade sobre
-- outro por efeito colateral de migration; o dono ajusta os niveis uma vez, na
-- tela. Conceder autoridade por inferencia (semear o nivel a partir do escopo,
-- por exemplo) e exatamente o que produziu o I3, e um backfill errado e
-- silencioso. Aprovado pelo dono como S3 do spec.
--
-- ## Os dois predicados
-- Seguem o padrao de `espacos_onde_posso` (0032:95-110): `stable`,
-- `security definer`, `set search_path = ''`. Ambos devolvem NULL para quem
-- nao tem cargo -- e `null` em comparacao numerica e falso, que e como
-- "membro sem cargo nao gere cargo nenhum" cai de graca nas policies da 0045.
-- NAO envolva o retorno em `coalesce`: isso transformaria "sem cargo" em um
-- nivel concreto e abriria buraco. `app/tests/migration-0044.spec.ts` prende
-- essa propriedade.
--
-- Idempotente. PG 17.6 (Supabase); provado no PGlite.
-- ============================================================================

alter table public.cargos
  add column if not exists nivel integer not null default 5;

do $$ begin
  alter table public.cargos add constraint cargos_nivel_positivo check (nivel >= 1);
exception when duplicate_object then null; end $$;

comment on column public.cargos.nivel is
  'Grau de autoridade do cargo: MENOR = MAIS FORTE (1 e o mais forte). '
  'Empates sao permitidos e nao ha teto. E o UNICO eixo de hierarquia entre '
  'cargos -- `escopo` e visibilidade de transacoes, nunca chefia (ver 0043). '
  '"Estritamente mais fraco que o meu" e `alvo.nivel > meu_nivel`.';

create or replace function public.meu_nivel_de_cargo(p_espaco uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select c.nivel
    from public.espaco_membros m
    join public.cargos c
      on c.espaco_id = m.espaco_id and c.id = m.cargo_id
   where m.espaco_id = p_espaco
     and m.usuario_id = (select auth.uid())
     and m.ativo
$$;

comment on function public.meu_nivel_de_cargo(uuid) is
  'Nivel do cargo do chamador neste espaco, ou NULL se ele nao tem cargo '
  '(ou nao esta ativo). O NULL e load-bearing: comparacao com null e falsa, '
  'e e assim que membro sem cargo nao gere cargo nenhum. Nao use coalesce.';

create or replace function public.verbos_do_meu_cargo(p_espaco uuid)
returns public.permissao_cargo[]
language sql
stable
security definer
set search_path = ''
as $$
  select c.permissoes
    from public.espaco_membros m
    join public.cargos c
      on c.espaco_id = m.espaco_id and c.id = m.cargo_id
   where m.espaco_id = p_espaco
     and m.usuario_id = (select auth.uid())
     and m.ativo
$$;

comment on function public.verbos_do_meu_cargo(uuid) is
  'Verbos do cargo do chamador neste espaco, ou NULL se ele nao tem cargo. '
  'Usada pela 0045 na perna de contencao `alvo.permissoes <@ os meus` -- a '
  'mesma regra que pode_outorgar_cargo (0039:152) ja aplica na outorga.';

grant execute on function public.meu_nivel_de_cargo(uuid)  to authenticated;
grant execute on function public.verbos_do_meu_cargo(uuid) to authenticated;

-- Auto-verificacao: a coluna existe com o default certo, a constraint existe,
-- e as duas funcoes estao publicadas.
do $$
declare
  v_default text;
  v_check   int;
  v_funcs   int;
begin
  select column_default into v_default
    from information_schema.columns
   where table_schema = 'public' and table_name = 'cargos' and column_name = 'nivel';
  if v_default is null or v_default not like '5%' then
    raise exception 'cargos.nivel sem default 5 (achei %)', coalesce(v_default, '<nulo>');
  end if;
  select count(*) into v_check
    from pg_constraint where conname = 'cargos_nivel_positivo';
  if v_check <> 1 then raise exception 'constraint cargos_nivel_positivo ausente'; end if;
  select count(*) into v_funcs
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('meu_nivel_de_cargo', 'verbos_do_meu_cargo');
  if v_funcs <> 2 then raise exception 'esperava 2 predicados, achei %', v_funcs; end if;
end $$;
```

- [ ] **Step 4: Escrever o rollback 0044**

Crie `supabase/migrations/rollback/0044_down.sql`:

```sql
-- ============================================================================
-- ROLLBACK DA 0044 -- ESTE ARQUIVO NAO E UMA MIGRATION.
--
-- Derruba os dois predicados e a coluna `cargos.nivel`.
--
-- ATENCAO -- ISTO PERDE DADO: os niveis que o dono tiver ajustado na tela
-- somem junto com a coluna, e nao ha como recupera-los.
--
-- ORDEM: rode o rollback da 0045 ANTES deste. As policies da 0045 referenciam
-- a coluna e as funcoes; derrubar a coluna com elas de pe da erro de
-- dependencia (2BP01).
--
-- Idempotente. PG 17.6 (Supabase).
-- ============================================================================

drop function if exists public.verbos_do_meu_cargo(uuid);
drop function if exists public.meu_nivel_de_cargo(uuid);

alter table public.cargos drop constraint if exists cargos_nivel_positivo;
alter table public.cargos drop column if exists nivel;
```

- [ ] **Step 5: Rodar e confirmar que passa**

Rode de dentro de `app/`: `npm test -- --project=unit -g "migration-0044"`
Esperado: PASS, 3 testes.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/0044_nivel_do_cargo.sql supabase/migrations/rollback/0044_down.sql app/tests/migration-0044.spec.ts
git commit -m "feat(0044): coluna cargos.nivel e os dois predicados de autoridade

Eixo proprio de hierarquia entre cargos -- menor = mais forte, empates
permitidos, sem teto. Backfill conservador: todo cargo existente vai para
o default 5, ninguem ganha autoridade por efeito colateral de migration.
Os predicados devolvem null para quem nao tem cargo, de proposito.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Task 4: As policies de `cargos` — verbo, nível e subconjunto

**Files:**
- Create: `supabase/migrations/0045_hierarquia_de_cargos.sql`
- Create: `supabase/migrations/rollback/0045_down.sql`
- Create: `app/tests/migration-0045.spec.ts`
- Modify: `app/tests/permissoes.spec.ts` (remover a exceção de `gerir_cargos`)
- Modify: `app/src/lib/permissoes.ts` (docblock: não há mais exceção da Fase 6)

**Interfaces:**
- Consumes: `'gerir_cargos'` (Tarefa 1); `public.meu_nivel_de_cargo(uuid)` e `public.verbos_do_meu_cargo(uuid)` (Tarefa 3); `public.espacos_onde_posso(public.permissao_cargo)` e `public.espacos_meus_como_dono()` da 0030/0032.
- Produces: as policies `cargos_insert`, `cargos_update`, `cargos_delete` com a regra completa. A Tarefa 7 (UI) espelha essa regra na tela.

- [ ] **Step 1: Escrever os testes que falham**

Crie `app/tests/migration-0045.spec.ts`. São 11 testes, simétricos — cada regra provada nos dois sentidos. Nenhum deles é dispensável: cada um distingue a regra correta de uma versão errada específica.

```ts
/**
 * A autoridade sobre a tabela `cargos` (spec 2026-08-26 SS3, decisoes a/b/c).
 * Ate a 0044 escrever cargo era `espacos_meus_como_dono()` puro. A 0045 abre
 * para quem tem `gerir_cargos` E esta ESTRITAMENTE acima do cargo alvo E cujos
 * verbos contem os do alvo.
 *
 * Cada teste abaixo distingue a regra certa de UM erro concreto:
 *  - "cria N4 ok" pina a DIRECAO da comparacao (`>` e nao `<`);
 *  - "nao cria N3" pina a ESTRITEZA (`>` e nao `>=`) -- e o caso do empate,
 *    o unico que separa as duas;
 *  - "nao promove N4 para N3" pina que o `with check` olha a linha NOVA, nao
 *    so a velha (sem isso, escalada de privilegio em um passo);
 *  - "nao edita o proprio cargo" prova a propriedade que cai de graca da
 *    estriteza -- meu nivel nao e maior que ele mesmo;
 *  - "sem gerir_cargos nao faz nada" pina que nivel sozinho nao basta (S1);
 *  - "nao cria cargo com verbo que nao tem" pina a contencao de array (S2);
 *  - "membro sem cargo nao faz nada" pina o null dos predicados (S5).
 *
 * UPDATE e DELETE barrados pelo `using` NAO levantam erro -- voltam zero
 * linhas em silencio. Por isso as provas negativas dessas duas acoes sao por
 * CONTAGEM, nunca por `erroDe`.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'playwright/test';
import type { PGlite } from '@electric-sql/pglite';
import { bancoComMigrationsReais, comoUsuario, criarUsuario, erroDe, pastaDasMigrations } from './helpers/pglite-rls';

function arquivoRollback(nome: string): string {
  return readFileSync(join(pastaDasMigrations(), 'rollback', nome), 'utf8');
}

/**
 * Dono; cargo Diretor N3 com `gerir_cargos`; cargo DiretorRH N3 SEM
 * `gerir_cargos` (o empate); cargo Gerente N4. Um usuario em cada um dos dois
 * primeiros, mais um membro sem cargo nenhum.
 */
async function cenarioHierarquia(db: PGlite) {
  const dono = await criarUsuario(db, { email: 'dona@acme.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme', false) returning id`,
  );
  const espaco = esp[0].id;
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`,
    [espaco, dono],
  );
  const { rows: cgDir } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
     values ($1,'Diretor','tudo','{lancar,gerir_cargos}',3) returning id`, [espaco],
  );
  const { rows: cgRH } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
     values ($1,'Diretor RH','setor','{lancar}',3) returning id`, [espaco],
  );
  const { rows: cgGer } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
     values ($1,'Gerente','setor','{lancar}',4) returning id`, [espaco],
  );
  const diretor = await criarUsuario(db, { email: 'dir@acme.local' });
  const diretorRH = await criarUsuario(db, { email: 'rh@acme.local' });
  const semCargo = await criarUsuario(db, { email: 'nada@acme.local' });
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id)
     values ($1,$2,'lancador',$3), ($1,$4,'lancador',$5), ($1,$6,'lancador',null)`,
    [espaco, diretor, cgDir[0].id, diretorRH, cgRH[0].id, semCargo],
  );
  return {
    dono, espaco, diretor, diretorRH, semCargo,
    cargoDiretor: cgDir[0].id, cargoRH: cgRH[0].id, cargoGerente: cgGer[0].id,
  };
}

test('diretor N3 com gerir_cargos CRIA cargo N4', async () => {
  const db = await bancoComMigrationsReais(45);
  const c = await cenarioHierarquia(db);
  await comoUsuario(db, c.diretor, async () => {
    await db.query(
      `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
       values ($1,'Supervisor','setor','{lancar}',4)`, [c.espaco]);
  });
  const { rows } = await db.query(`select id from public.cargos where nome = 'Supervisor'`);
  expect(rows.length).toBe(1);
});

test('diretor N3 NAO cria cargo N3 -- o empate e o caso que separa > de >=', async () => {
  const db = await bancoComMigrationsReais(45);
  const c = await cenarioHierarquia(db);
  await comoUsuario(db, c.diretor, async () => {
    const erro = await erroDe(() => db.query(
      `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
       values ($1,'Par','setor','{lancar}',3)`, [c.espaco]));
    expect(erro.code).toBe('42501');
  });
});

test('diretor N3 NAO promove um cargo N4 para N3 -- o with check olha a linha NOVA', async () => {
  const db = await bancoComMigrationsReais(45);
  const c = await cenarioHierarquia(db);
  await comoUsuario(db, c.diretor, async () => {
    // Escalada em um passo: editar um cargo que ele PODE editar (N4) para um
    // nivel que ele NAO poderia criar (N3). Sem a guarda no `with check`,
    // isto passaria -- o `using` sozinho aprova, porque olha a linha velha.
    const erro = await erroDe(() => db.query(
      `update public.cargos set nivel = 3 where id = $1`, [c.cargoGerente]));
    expect(erro.code).toBe('42501');
  });
  const { rows } = await db.query<{ nivel: number }>(
    `select nivel from public.cargos where id = $1`, [c.cargoGerente]);
  expect(rows[0].nivel).toBe(4);
});

test('diretor N3 NAO edita o PROPRIO cargo -- ninguem se auto-promove', async () => {
  const db = await bancoComMigrationsReais(45);
  const c = await cenarioHierarquia(db);
  await comoUsuario(db, c.diretor, async () => {
    // Barrado pelo `using` (linha velha, nivel 3, nao e > 3): zero linhas, SEM
    // erro. Prova por contagem.
    await db.query(`update public.cargos set nome = 'Diretor Supremo' where id = $1`,
      [c.cargoDiretor]);
  });
  const { rows } = await db.query<{ nome: string }>(
    `select nome from public.cargos where id = $1`, [c.cargoDiretor]);
  expect(rows[0].nome, 'o proprio cargo do chamador nao pode ter mudado').toBe('Diretor');
});

test('diretor N3 APAGA cargo N4', async () => {
  const db = await bancoComMigrationsReais(45);
  const c = await cenarioHierarquia(db);
  await comoUsuario(db, c.diretor, async () => {
    await db.query(`delete from public.cargos where id = $1`, [c.cargoGerente]);
  });
  const { rows } = await db.query(`select id from public.cargos where id = $1`, [c.cargoGerente]);
  expect(rows.length).toBe(0);
});

test('diretor N3 NAO apaga outro cargo N3 -- prova por CONTAGEM', async () => {
  const db = await bancoComMigrationsReais(45);
  const c = await cenarioHierarquia(db);
  await comoUsuario(db, c.diretor, async () => {
    await db.query(`delete from public.cargos where id = $1`, [c.cargoRH]);
  });
  const { rows } = await db.query(`select id from public.cargos where id = $1`, [c.cargoRH]);
  expect(rows.length, 'delete barrado pelo using volta zero linhas sem erro').toBe(1);
});

test('quem tem nivel mas NAO tem gerir_cargos nao cria nada -- nivel sozinho nao basta', async () => {
  const db = await bancoComMigrationsReais(45);
  const c = await cenarioHierarquia(db);
  await comoUsuario(db, c.diretorRH, async () => {
    const erro = await erroDe(() => db.query(
      `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
       values ($1,'Assistente','proprios','{lancar}',6)`, [c.espaco]));
    expect(erro.code).toBe('42501');
  });
});

test('diretor NAO cria cargo com verbo que ele mesmo nao tem', async () => {
  const db = await bancoComMigrationsReais(45);
  const c = await cenarioHierarquia(db);
  await comoUsuario(db, c.diretor, async () => {
    // Sem a contencao de array, o diretor deixaria no catalogo um cargo fraco
    // carregando gerir_pessoas -- uma armadilha para o dono atribuir sem ver.
    const erro = await erroDe(() => db.query(
      `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
       values ($1,'Cavalo de Troia','setor','{lancar,gerir_pessoas}',6)`, [c.espaco]));
    expect(erro.code).toBe('42501');
  });
});

test('membro SEM cargo nao cria cargo -- o null dos predicados barra', async () => {
  const db = await bancoComMigrationsReais(45);
  const c = await cenarioHierarquia(db);
  await comoUsuario(db, c.semCargo, async () => {
    const erro = await erroDe(() => db.query(
      `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
       values ($1,'Qualquer','proprios','{lancar}',9)`, [c.espaco]));
    expect(erro.code).toBe('42501');
  });
});

test('dono continua criando nivel 1 e apagando qualquer cargo -- nao-regressao', async () => {
  const db = await bancoComMigrationsReais(45);
  const c = await cenarioHierarquia(db);
  await comoUsuario(db, c.dono, async () => {
    await db.query(
      `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
       values ($1,'Admin master','tudo','{lancar,gerir_cargos,gerir_pessoas}',1)`, [c.espaco]);
    await db.query(`delete from public.cargos where id = $1`, [c.cargoDiretor]);
  });
  const { rows: novo } = await db.query(`select id from public.cargos where nome = 'Admin master'`);
  expect(novo.length).toBe(1);
  const { rows: sumiu } = await db.query(`select id from public.cargos where id = $1`, [c.cargoDiretor]);
  expect(sumiu.length).toBe(0);
});

test('o rollback da 0045 devolve cargos a dono-only', async () => {
  const db = await bancoComMigrationsReais(45);
  const c = await cenarioHierarquia(db);
  await db.exec(arquivoRollback('0045_down.sql'));
  await comoUsuario(db, c.diretor, async () => {
    // Depois do rollback nem o cargo N4 (que ele criava antes) passa: a
    // policy da 0030 exige ser dono, ponto.
    const erro = await erroDe(() => db.query(
      `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
       values ($1,'Supervisor','setor','{lancar}',4)`, [c.espaco]));
    expect(erro.code).toBe('42501');
  });
});
```

- [ ] **Step 2: Rodar e confirmar que falha**

Rode de dentro de `app/`: `npm test -- --project=unit -g "migration-0045"`
Esperado: FAIL. Sem a 0045, `cargos_insert` continua dono-only, então o primeiro teste falha (o diretor não cria nada).

- [ ] **Step 3: Escrever a migration 0045**

Crie `supabase/migrations/0045_hierarquia_de_cargos.sql`:

```sql
-- ============================================================================
-- 0045 -- Criar, editar e apagar cargo deixa de ser exclusivo do dono.
--
-- ## O que muda
-- A 0030 (Bloco D) fechou `cargos_insert/update/delete` em
-- `espacos_meus_como_dono()` puro, com o motivo escrito la: o motor que le
-- `permissoes` so nascia na 0032, e uma dependencia circular entre 0030 e 0032
-- quebraria o ensaio a seco. Esse impedimento nao existe mais.
--
-- ## A regra, e ela e a conjuncao dos TRES -- nunca de um so
-- Ser dono, OU:
--   1. ter o verbo `gerir_cargos` (`espacos_onde_posso`, 0032);
--   2. o cargo alvo estar ESTRITAMENTE ABAIXO do meu: `nivel > meu_nivel`.
--      Lembre a convencao da 0044: MENOR = MAIS FORTE, entao "mais fraco" e
--      numero MAIOR. Estrito, nunca `>=`: empate NAO passa -- e o que da
--      "diretor nao apaga outro diretor";
--   3. os verbos do alvo caberem nos meus: `permissoes <@ verbos_do_meu_cargo`
--      -- a mesma contencao de array que `pode_outorgar_cargo` (0039:152) ja
--      aplica na outorga. Sem ela, um diretor deixaria no catalogo um cargo de
--      nivel fraco carregando `gerir_pessoas`: ele mesmo nao conseguiria
--      atribui-lo (a 0039 barra), mas o cargo ficaria la como armadilha para o
--      dono atribuir sem perceber.
-- Exigir os tres e o padrao ja estabelecido em 0039/0041 e restaurado pela
-- 0043. Gatear por UM eixo so foi exatamente o que produziu o I3.
--
-- ## Duas propriedades que caem de graca, e por isso sao fragis
--  - NINGUEM EDITA O PROPRIO CARGO: meu cargo tem o meu nivel, e meu nivel nao
--    e maior que ele mesmo. Nao ha teste de identidade na policy; a estriteza
--    ja resolve. Nao "simplifique" o `>` para `>=`.
--  - MEMBRO SEM CARGO NAO FAZ NADA: `meu_nivel_de_cargo` devolve null, e
--    `nivel > null` e null, que nao passa. Nao envolva em `coalesce`.
-- As duas estao presas em app/tests/migration-0045.spec.ts.
--
-- ## O DONO nunca e alvo
-- Ele nao tem nivel -- esta acima de todos por PAPEL, nao por numero. A perna
-- do dono curto-circuita para permitido; e nenhum cargo dele existe para ser
-- alvo, porque dono nao precisa de cargo. Mesmo raciocinio da blindagem que a
-- 0041 deu a `definir_cargo_do_membro`.
--
-- ## O que esta migration NAO faz
-- Nao toca `pode_outorgar_cargo` nem `cargoNaoMaiorQue`. Sao duas reguas com
-- trabalhos diferentes: `nivel` governa o CATALOGO (linhas de `cargos`);
-- `pode_outorgar_cargo` governa ATRIBUIR um cargo a uma pessoa. Nao unifique.
-- Tambem nao toca `cargos_select` (leitura continua sendo de qualquer membro)
-- nem as policies de `setores` (continuam dono-only -- e divida registrada).
--
-- ⚠️ NAO SIMPLIFICAR para um OR plano entre as pernas do dono e do cargo: elas
-- tem condicoes diferentes, e achatar esse tipo de expressao ja produziu
-- buraco na 0040 (ver o aviso em 0040:237-241).
--
-- Idempotente. PG 17.6 (Supabase); provado no PGlite.
-- ============================================================================

drop policy if exists cargos_insert on public.cargos;
create policy cargos_insert on public.cargos
  for insert to authenticated
  with check (
    espaco_id in (select public.espacos_meus_como_dono())
    or (
      espaco_id in (select public.espacos_onde_posso('gerir_cargos'))
      and nivel > public.meu_nivel_de_cargo(espaco_id)
      and permissoes <@ public.verbos_do_meu_cargo(espaco_id)
    )
  );

drop policy if exists cargos_update on public.cargos;
create policy cargos_update on public.cargos
  for update to authenticated
  using (
    espaco_id in (select public.espacos_meus_como_dono())
    or (
      espaco_id in (select public.espacos_onde_posso('gerir_cargos'))
      and nivel > public.meu_nivel_de_cargo(espaco_id)
      and permissoes <@ public.verbos_do_meu_cargo(espaco_id)
    )
  )
  with check (
    espaco_id in (select public.espacos_meus_como_dono())
    or (
      espaco_id in (select public.espacos_onde_posso('gerir_cargos'))
      and nivel > public.meu_nivel_de_cargo(espaco_id)
      and permissoes <@ public.verbos_do_meu_cargo(espaco_id)
    )
  );

drop policy if exists cargos_delete on public.cargos;
create policy cargos_delete on public.cargos
  for delete to authenticated
  using (
    espaco_id in (select public.espacos_meus_como_dono())
    or (
      espaco_id in (select public.espacos_onde_posso('gerir_cargos'))
      and nivel > public.meu_nivel_de_cargo(espaco_id)
      and permissoes <@ public.verbos_do_meu_cargo(espaco_id)
    )
  );

-- Auto-verificacao: `cargos` continua com 4 policies e as 3 de escrita citam
-- o predicado de nivel.
do $$
declare
  v_total int;
  v_com_nivel int;
begin
  select count(*) into v_total
    from pg_policies where schemaname = 'public' and tablename = 'cargos';
  if v_total <> 4 then
    raise exception 'esperava 4 policies em cargos, achei %', v_total;
  end if;
  select count(*) into v_com_nivel
    from pg_policies
   where schemaname = 'public' and tablename = 'cargos'
     and coalesce(qual, '') || coalesce(with_check, '') like '%meu_nivel_de_cargo%';
  if v_com_nivel <> 3 then
    raise exception 'esperava 3 policies de escrita citando meu_nivel_de_cargo, achei %', v_com_nivel;
  end if;
end $$;
```

- [ ] **Step 4: Escrever o rollback 0045**

Crie `supabase/migrations/rollback/0045_down.sql`. Ele republica as três policies **exatamente** como a 0030 as deixou (copiadas de `0030:130-156`):

```sql
-- ============================================================================
-- ROLLBACK DA 0045 -- ESTE ARQUIVO NAO E UMA MIGRATION.
--
-- Devolve `cargos_insert/update/delete` ao corpo EXATO da 0030 (Bloco D):
-- escrever cadastro de cargo volta a ser exclusivo do dono.
--
-- ATENCAO -- ISTO NAO DESFAZ cargos ja criados, editados ou apagados por
-- delegacao enquanto a 0045 esteve em vigor. So tira a delegacao.
--
-- ATENCAO 2 -- a coluna `cargos.nivel` CONTINUA existindo depois deste
-- rollback (ela e da 0044). Isso e proposital: rodar so este arquivo desfaz a
-- delegacao sem perder os niveis que o dono ajustou. Para remover a coluna
-- tambem, rode o rollback da 0044 DEPOIS deste.
--
-- Idempotente. PG 17.6 (Supabase); mesmo par migration/rollback provado no
-- PGlite (app/tests/migration-0045.spec.ts).
-- ============================================================================

drop policy if exists cargos_insert on public.cargos;
create policy cargos_insert on public.cargos
  for insert to authenticated
  with check (espaco_id in (select public.espacos_meus_como_dono()));

drop policy if exists cargos_update on public.cargos;
create policy cargos_update on public.cargos
  for update to authenticated
  using      (espaco_id in (select public.espacos_meus_como_dono()))
  with check (espaco_id in (select public.espacos_meus_como_dono()));

drop policy if exists cargos_delete on public.cargos;
create policy cargos_delete on public.cargos
  for delete to authenticated
  using (espaco_id in (select public.espacos_meus_como_dono()));
```

- [ ] **Step 5: Rodar e confirmar que passa**

Rode de dentro de `app/`: `npm test -- --project=unit -g "migration-0045"`
Esperado: PASS, 11 testes.

- [ ] **Step 6: Remover a exceção de `gerir_cargos`**

Em `app/tests/permissoes.spec.ts`, remova a declaração de exceção temporária de `gerir_cargos` — o verbo tem ponto de aplicação agora. Em `app/src/lib/permissoes.ts:8-15`, o docblock volta a dizer que há **uma** exceção permanente (`anexar_nota`) e **uma** temporária (`usar_consultor`), como antes da Fase 6.

- [ ] **Step 7: Suíte inteira**

Rode de dentro de `app/`: `npm test -- --project=unit && npm run lint && npm run build`
Esperado: tudo PASS.

- [ ] **Step 8: Commit**

```bash
git add supabase/migrations/0045_hierarquia_de_cargos.sql supabase/migrations/rollback/0045_down.sql app/tests/migration-0045.spec.ts app/tests/permissoes.spec.ts app/src/lib/permissoes.ts
git commit -m "feat(0045): criar, editar e apagar cargo deixa de ser exclusivo do dono

Quem tem gerir_cargos e esta estritamente acima do cargo alvo (nivel
maior = mais fraco), com os verbos do alvo contidos nos seus, passa a
gerir o catalogo. Estrito, entao empate nao passa e ninguem edita o
proprio cargo. Onze testes simetricos, com prova por contagem no update
e no delete, que falham em silencio sob RLS.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Task 5: A camada TypeScript — `nivel`, `apagarCargo`, `useApagarCargo`

**Files:**
- Modify: `app/src/lib/services/hierarquia.ts:9-14` (docblock), `:26-31` (`Cargo`), `:49-53` (`EntradaDeCargo`), `:75-103` (selects e `criarCargo`), `:134-147` (`atualizarCargo`); acrescentar `apagarCargo` no fim
- Modify: `app/src/lib/hooks/useHierarquia.ts` (acrescentar `useApagarCargo`)

**Interfaces:**
- Consumes: coluna `nivel` (Tarefa 3); policies da Tarefa 4.
- Produces:
  - `interface Cargo { id: UUID; nome: string; escopo: Escopo; permissoes: Permissao[]; nivel: number }`
  - `interface EntradaDeCargo { nome: string; escopo?: Escopo; permissoes?: Permissao[]; nivel?: number }`
  - `async function apagarCargo(cargoId: UUID): Promise<void>` — lança se zero linhas
  - `function useApagarCargo(espacoId: UUID)` — mutation que recebe `cargoId: UUID`

  As Tarefas 6 e 7 consomem os quatro.

- [ ] **Step 1: Acrescentar `nivel` aos tipos e aos selects**

Em `app/src/lib/services/hierarquia.ts`:

```ts
export interface Cargo {
  id: UUID;
  nome: string;
  escopo: Escopo;
  permissoes: Permissao[];
  /** Grau de autoridade — MENOR = MAIS FORTE. Ver o comment da coluna (0044). */
  nivel: number;
}
```

Em `EntradaDeCargo`, acrescente o campo mantendo a semântica condicional já documentada no docblock (`:33-48`) — omitir na criação deixa o default do banco (5) valer; omitir na edição não mexe na coluna:

```ts
export interface EntradaDeCargo {
  nome: string;
  escopo?: Escopo;
  permissoes?: Permissao[];
  nivel?: number;
}
```

Os três `.select(...)` de cargo (`:78`, `:99`, `:143`) passam de `'id, nome, escopo, permissoes'` para `'id, nome, escopo, permissoes, nivel'`.

Em `criarCargo` (`:88-98`) e `atualizarCargo` (`:137-141`), acrescente o mesmo spread condicional que `escopo`/`permissoes` já usam:

```ts
      ...(entrada.nivel !== undefined ? { nivel: entrada.nivel } : {}),
```

Atualize o docblock do topo do arquivo (`:9-14`), que hoje afirma "criar e editar é só do DONO — as policies da 0030 exigem `espacos_meus_como_dono()` e a 0032 não as reabre nesta fase". Isso deixou de ser verdade na 0045: passa a ser dono **ou** quem tem `gerir_cargos` e está estritamente acima do cargo alvo. O resto do parágrafo (que estas funções não conferem nada disso de propósito, porque quem decide é o banco) continua valendo e deve ficar.

- [ ] **Step 2: Escrever `apagarCargo`**

Acrescente no fim de `app/src/lib/services/hierarquia.ts`. O ponto sutil está no comentário — e é diferente de `atualizarCargo`, que ganha o erro de graça pelo `.single()`:

```ts
/**
 * Apaga um cargo. Os membros que o tinham NÃO são apagados: a FK composta de
 * `espaco_membros` é `on delete set null (cargo_id)` (0031:73-79), então eles
 * ficam SEM cargo — o que os leva ao piso do motor de permissão (0032), sem
 * verbo nenhum. Quem chama tem de avisar isso ao usuário antes de confirmar.
 *
 * ⚠️ DELETE barrado pela RLS não dá erro — o PostgREST devolve 200 com zero
 * linhas. Isso é diferente de `atualizarCargo`, que usa `.single()` e ganha um
 * `PGRST116` de graça quando a policy recusa. Por isso este pede as linhas
 * afetadas de volta (`.select('id')`) e traduz "nenhuma linha" em erro: sem
 * isso, um cargo que a policy recusou apagar sumiria da tela por invalidação
 * de cache e voltaria no próximo carregamento, sem nenhuma mensagem.
 */
export async function apagarCargo(cargoId: UUID): Promise<void> {
  const { data, error } = await supabase
    .from('cargos')
    .delete()
    .eq('id', cargoId)
    .select('id');
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error('Você não tem autoridade para apagar este cargo.');
  }
}
```

- [ ] **Step 3: Escrever `useApagarCargo`**

Em `app/src/lib/hooks/useHierarquia.ts`, acrescente `apagarCargo` ao import de `../services/hierarquia` e o hook no fim do arquivo, seguindo o formato exato dos três que já existem:

```ts
export function useApagarCargo(espacoId: UUID) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (cargoId: UUID) => apagarCargo(cargoId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [...CHAVE_CARGOS, espacoId] });
    },
  });
}
```

- [ ] **Step 4: Verificar tipos e lint**

Rode de dentro de `app/`: `npm run lint && npm run build`
Esperado: PASS. O `tsc -b` vai apontar todo lugar que constrói um `Cargo` sem `nivel` — corrija-os usando o valor real vindo do banco, **nunca** com um literal chutado.

- [ ] **Step 5: Rodar a suíte**

Rode de dentro de `app/`: `npm test`
Esperado: PASS, incluindo o projeto `visual`. Se algum teste visual monta um `Cargo` de mentira, acrescente `nivel` ao mock.

- [ ] **Step 6: Commit**

```bash
git add app/src/lib/services/hierarquia.ts app/src/lib/hooks/useHierarquia.ts
git commit -m "feat(hierarquia): nivel nos tipos de cargo e o servico de apagar

apagarCargo traduz zero linhas em erro -- DELETE barrado pela RLS volta
200 sem erro nenhum, diferente de atualizarCargo, que ganha PGRST116 de
graca pelo .single().

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Task 6: O campo de nível no editor de cargo

**Files:**
- Modify: `app/src/features/empresa/components/EditorDeCargo.tsx` (props, estado, formulário, cálculo de `hasMudanca`)

**Interfaces:**
- Consumes: `Cargo.nivel` e `EntradaDeCargo.nivel` (Tarefa 5).
- Produces: `EditorDeCargoProps` ganha `nivelMinimo: number` — o menor nível que este usuário pode atribuir (`1` para o dono, `meuNivel + 1` para os outros). A Tarefa 7 calcula e passa esse valor.

**Antes de começar:** invoque a skill `frontend-design`. É criação de UI, e `CLAUDE.md` a torna obrigatória nesse caso. O campo tem de conviver com o `fieldset` de escopo (radios) e o de permissões (checkboxes) sem virar um terceiro bloco visualmente pesado.

- [ ] **Step 1: Acrescentar a prop e o estado**

Em `EditorDeCargoProps`, acrescente:

```ts
  /**
   * Menor nível que ESTE usuário pode atribuir. 1 para o dono; `meuNivel + 1`
   * para quem gere cargos por delegação — a policy `cargos_insert`/`_update`
   * (0045) exige `nivel > meu_nivel`, e oferecer o que o RLS recusaria é o
   * mesmo defeito de "+ Novo oferecido a quem o RLS recusa" que esta tela já
   * evita no recorte de leitura.
   */
  nivelMinimo: number;
```

No corpo do componente, ao lado dos outros três estados:

```ts
  const idNivel = useId();
  const [nivel, setNivel] = useState(cargo.nivel);
```

- [ ] **Step 2: Acrescentar o campo ao formulário**

Dentro do primeiro `<div className="flex flex-wrap items-end justify-between gap-3">`, ao lado do `Input` de nome (que hoje está num `<div className="max-w-xs flex-1">`), acrescente um campo numérico. O rótulo explica a convenção em português — "menor é mais forte" é contra-intuitivo e não pode ficar só no código:

```tsx
        <div className="w-32">
          <Input
            id={idNivel}
            type="number"
            min={nivelMinimo}
            label="Grau"
            value={String(nivel)}
            onChange={(e) => {
              limparFeedback();
              setNivel(Number(e.target.value));
            }}
          />
          <p className="mt-1 text-xs text-text-muted">
            1 é o mais forte. Um cargo só mexe em graus maiores que o dele.
          </p>
        </div>
```

Se o componente `Input` não aceitar `type`/`min`, acrescente essas props a ele em vez de trocar por um `<input>` cru — a tela toda usa `Input` e a consistência de foco visível e rótulo depende disso.

- [ ] **Step 3: Incluir o nível em `hasMudanca` e no salvar**

`hasMudanca` (hoje `nomeMudou || escopoMudou || permissoesMudaram`) ganha uma quarta parcela, senão o botão Salvar fica desabilitado quando só o nível mudou:

```ts
  const nivelMudou = nivel !== cargo.nivel;
  const hasMudanca = nomeMudou || escopoMudou || permissoesMudaram || nivelMudou;
```

E a chamada em `salvar()` passa a mandar os quatro campos — este editor manda tudo sempre preenchido, como o docblock do componente já explica:

```ts
      await aoSalvar({ nome, escopo, nivel, permissoes: PERMISSOES.filter((p) => permissoes.has(p)) });
```

- [ ] **Step 4: Lint, build e testes**

Rode de dentro de `app/`: `npm run lint && npm run build && npm test`
Esperado: PASS, zero avisos `jsx-a11y`. O `tsc -b` vai reclamar de `HierarquiaPage.tsx` não passar `nivelMinimo` — isso é esperado e a Tarefa 7 resolve. Se você precisar do build verde para commitar, passe `nivelMinimo={1}` provisoriamente em `HierarquiaPage.tsx` e corrija na Tarefa 7; anote isso na mensagem de commit.

- [ ] **Step 5: Commit**

```bash
git add app/src/features/empresa/components/EditorDeCargo.tsx app/src/features/empresa/pages/HierarquiaPage.tsx
git commit -m "feat(hierarquia): campo de grau no editor de cargo

O rotulo diz a convencao em portugues -- menor e mais forte e
contra-intuitivo demais para ficar so no comentario do banco. O min do
campo espelha a policy da 0045; a defesa de verdade continua sendo o RLS.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Task 7: A tela — delegação e o fluxo de apagar

**Files:**
- Modify: `app/src/features/empresa/pages/HierarquiaPage.tsx:340-410` (gates e handlers) e `:450-475` (gatilho "Novo cargo")

**Interfaces:**
- Consumes: `useApagarCargo` (Tarefa 5); `nivelMinimo` de `EditorDeCargo` (Tarefa 6); `Cargo.nivel` (Tarefa 5).
- Produces: nada. É a última tarefa de código.

**Antes de começar:** invoque a skill `frontend-design` — o diálogo de confirmação é UI nova.

- [ ] **Step 1: Calcular a autoridade sobre cargo**

Perto de onde `souDono` e `meuCargo` já são derivados (`:96` e arredores), acrescente:

```ts
  const meuNivel = meuCargo?.nivel ?? null;
  const gerirCargos = meuCargo?.permissoes.includes('gerir_cargos') ?? false;
  /**
   * Espelho de EXIBIÇÃO da policy `cargos_insert`/`_update`/`_delete` (0045).
   * NUNCA a defesa: quem decide é o RLS. Serve para não oferecer o que o
   * servidor recusaria — a mesma regra do recorte de leitura acima.
   */
  function possoMexerEm(cargo: Cargo): boolean {
    if (souDono) return true;
    if (!gerirCargos || meuNivel === null) return false;
    return cargo.nivel > meuNivel;
  }
  const possoCriarCargo = souDono || (gerirCargos && meuNivel !== null);
  const nivelMinimo = souDono || meuNivel === null ? 1 : meuNivel + 1;
```

- [ ] **Step 2: Trocar os gates de `souDono`**

Três lugares:

1. `:394-404` — o editor deixa de ser exclusivo do dono:

```tsx
          {possoMexerEm(selecionado) ? (
            <EditorDeCargo
              key={selecionado.id}
              cargo={selecionado}
              nivelMinimo={nivelMinimo}
              aoSalvar={salvar}
              salvando={atualizarCargo.isPending}
              aoDuplicar={duplicar}
              duplicando={criarCargo.isPending}
            />
          ) : (
            <DetalheCargoSomenteLeitura cargo={selecionado} />
          )}
```

2. `:456-471` — o gatilho "Novo cargo". Troque `{souDono && (` por `{podeCriar && (` e passe `podeCriar={possoCriarCargo}` de `AbaCargos` para `ListaCargos`, ao lado da prop `souDono` que já é passada. Atualize também o comentário acima do bloco (`:453-455`), que hoje diz "Criar cargo é privilégio do DONO (policy `cargos_insert`, 0030)" — passou a ser dono ou quem tem `gerir_cargos` com nível, pela 0045.

3. `duplicar()` (`:363-371`) — a cópia herda o nível do original, senão ela nasce no default 5 e pode ficar mais forte que o original:

```ts
    const criado = await criarCargo.mutateAsync({
      nome: `${selecionado.nome} (cópia)`,
      escopo: selecionado.escopo,
      permissoes: selecionado.permissoes,
      nivel: selecionado.nivel,
    });
```

- [ ] **Step 3: Acrescentar o fluxo de apagar**

Instancie o hook junto dos outros (`const apagarCargo = useApagarCargo(espacoId);`) e acrescente o handler:

```ts
  async function apagar() {
    if (!selecionado) return;
    await apagarCargo.mutateAsync(selecionado.id);
    setSelecionadoId(null);
  }
```

O botão vive no painel da direita, junto do editor, e só aparece quando `possoMexerEm(selecionado)`. Ele abre uma confirmação que **diz quantas pessoas ficarão sem cargo** — o dado vem da lista de membros que a aba Pessoas já carrega; conte quantos têm `cargo_id === selecionado.id`. O texto da confirmação, em português direto:

> Apagar o cargo "Gerente"? **3 pessoas** ficarão sem cargo nenhum e perderão todas as permissões até você dar outro cargo a elas. Ninguém é removido da empresa.

Se a contagem de membros não estiver disponível nesta aba sem uma requisição nova, use o texto sem o número — "As pessoas que têm este cargo ficarão sem cargo nenhum e perderão todas as permissões até você dar outro a elas. Ninguém é removido da empresa." Não invente o número, e não acrescente uma requisição só para isso nesta tarefa.

Erros de `apagar()` seguem o mesmo tratamento de `salvar()`/`duplicar()`: `try/catch` com `mensagemDoBanco`, exibido em `role="alert"`. Falha em silêncio foi achado de revisão nesta tela uma vez (Importante 6 da Task 7 da Fase 5) e não se repete.

- [ ] **Step 4: Verificar a acessibilidade do diálogo**

O diálogo de confirmação precisa de foco preso, `Escape` para fechar, e foco visível no botão destrutivo. Siga o componente de diálogo que a aba Pessoas já usa (`DialogoCriarFuncionario.tsx`) em vez de escrever um novo. Lembre da armadilha do repo: **`cn()` não usa tailwind-merge** — classe da base do componente vence a que você passar, então `hidden sm:inline-flex` num `<Button>` não esconde nada.

- [ ] **Step 5: Lint, build e testes**

Rode de dentro de `app/`: `npm run lint && npm run build && npm test`
Esperado: tudo PASS, zero avisos `jsx-a11y`.

- [ ] **Step 6: Commit**

```bash
git add app/src/features/empresa/pages/HierarquiaPage.tsx
git commit -m "feat(hierarquia): delegacao de cargo na tela e fluxo de apagar

Os gates de souDono viram o espelho da policy da 0045. Apagar cargo nao
existia em lugar nenhum do sistema -- entra com confirmacao que diz o que
acontece com quem esta no cargo (fica sem cargo, ninguem e removido).

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Task 8: Aplicar as quatro migrations em produção

**Files:** nenhum. Esta tarefa opera sobre o banco.

**Interfaces:**
- Consumes: as quatro migrations das Tarefas 1–4.
- Produces: o banco de produção na época 45.

⚠️ **Esta tarefa concentra as armadilhas mais caras já registradas neste projeto.** Leia os quatro avisos abaixo antes de conectar.

- [ ] **Step 1: Conectar pelo caminho que funciona**

Conexão direta via `pg`, com o script **ao lado do `node_modules` que tem o `pg`** (`NODE_PATH` não funciona com ESM). Pooler em `aws-1-sa-east-1.pooler.supabase.com:5432` (note **`aws-1`**, não `aws-0`), usuário `postgres.<ref>`. O "Host do banco" do arquivo de credenciais (`db.<ref>`) **não resolve mais**. As credenciais vivem em `credenciais-supabase.secret.txt` (git-ignored) — **nenhum token vai para arquivo versionado**, use o placeholder `$SUPABASE_ACCESS_TOKEN` em qualquer coisa que você escreva.

- [ ] **Step 2: Ensaio a seco — LISTAR as instruções antes de aplicar**

Para cada uma das quatro migrations, imprima a lista de instruções que o seu separador produziu e **confira o número contra o arquivo, à mão**. Em 2026-08-01 o separador **descartou em silêncio** todo comando precedido por comentário e reportou 14 instruções onde havia 24 — se tivesse rodado, teria criado a tabela sem RLS, sem policies e sem trigger, com o log dizendo "sucesso". As quatro migrations deste plano são **densamente comentadas**, exatamente o formato que dispara esse bug.

Se a contagem não bater, **pare**. Não aplique.

- [ ] **Step 3: Aplicar a 0042 sozinha, e só ela**

`alter type ... add value` não pode compartilhar transação com nada que use os valores novos. Aplique a 0042 isoladamente e **confirme** antes de seguir:

```sql
select enumlabel from pg_enum
 where enumtypid = 'public.permissao_cargo'::regtype
 order by enumsortorder;
```
Esperado: 9 valores, com `gerir_categorias` e `gerir_cargos` no fim.

- [ ] **Step 4: Aplicar 0043, 0044 e 0045, instrução por instrução**

Envie **instrução por instrução** e confira o `rowCount` de cada uma. Em 2026-07-31 a 0018 foi enviada como um arquivo só, o Postgres respondeu **COMMIT ok** e **nada mudou** — nem a função, nem as linhas. Um commit bem-sucedido **não é prova** de que algo mudou.

O pooler 5432 é session mode, então `BEGIN`/`COMMIT` funcionam — a regra "instrução por instrução" é sobre o separador que engole comandos, não contra atomicidade. As três podem ir dentro de transação.

- [ ] **Step 5: Reler o banco e confirmar de fato**

Depois de aplicar, **leia o banco** — os blocos de auto-verificação dentro de cada migration já levantam exceção se algo não bateu, mas confirme por fora também:

```sql
select tablename, policyname from pg_policies
 where schemaname = 'public' and tablename in ('cargos','categorias')
 order by tablename, policyname;

select column_name, column_default from information_schema.columns
 where table_schema = 'public' and table_name = 'cargos' and column_name = 'nivel';

select proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and proname in ('meu_nivel_de_cargo','verbos_do_meu_cargo');
```

Esperado: 4 policies em cada tabela, `nivel` com default 5, e as duas funções presentes.

- [ ] **Step 6: Conferir que os grants finos sobreviveram**

`revoke`/grant fino é desfeito pelo grant em massa da 0016 (`grant ... on all tables ... to authenticated`). Confirme que os `grant execute` das duas funções novas estão de pé — se alguém rodar a 0016 ou o bloco de grants do `schema.sql` de novo, eles evaporam sem erro nenhum.

- [ ] **Step 7: Verificar na aplicação real**

Entre com a conta de teste e confirme, na aba Hierarquia: o campo de grau aparece, o dono cria e apaga cargo, e um cargo delegado só enxerga o botão nos cargos abaixo dele.

**MCP do Chrome é só leitura.** Navegar, `chrome_screenshot`, `chrome_console` e ler DOM: liberado. Clicar, preencher, submeter formulário ou injetar script **é proibido sem pedido explícito do dono na conversa** — ele se conecta ao Chrome já logado e pode criar, editar e apagar dados reais. Um screenshot que um agente olhou não protege ninguém amanhã; a rede de regressão é a suíte commitada.

- [ ] **Step 8: Atualizar o ROADMAP e registrar as dívidas**

Em `docs/ROADMAP-EMPRESA.md`, registre a Fase Empresa 6 como entregue e acrescente as três dívidas, **sem prazo**:

- **Arrastar para reordenar cargos** com renumeração automática em cascata (estilo Discord de verdade). Digitar o número resolve o essencial por muito menos custo.
- **Abrir ao cargo outras ações hoje só-dono** — criar setor, convidar pessoas. As policies de `setores` (0030:118-135) continuam `espacos_meus_como_dono()` puro.
- **Matriz recurso × ação** substituindo a lista de verbos nomeados. Fase própria.

Registre também, honestamente, o que **não** mudou: `anexar_nota` e `usar_consultor` continuam sem impedir nada. Ao apresentar ao cliente, a fala honesta é "hoje é o dono e os cargos com autoridade quem organizam cargo e setor" — e esses dois verbos só viram problema se alguém os marcar esperando bloqueio de verdade.

- [ ] **Step 9: Commit**

```bash
git add docs/ROADMAP-EMPRESA.md
git commit -m "docs(empresa6): fase entregue e as tres dividas registradas

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Orçamento de testes

O spec §8 estimou 14–18 testes novos. O plano tem **19**: 5 (I3) + 3 (coluna e predicados) + 11 (autoridade sobre cargo).

O dono pediu "sem testes excessivos". Foi assim que interpretei, e o que **cortei**:

- **"nível 3 não cria nível 2"** — saiu. A direção da comparação já fica presa por "nível 3 cria nível 4"; o caso que de fato distingue `>` de `>=` é o do **empate**, que ficou. Testar o caso estritamente mais forte provaria o mesmo fato de outro ângulo.
- **Prova por contagem do UPDATE no fix do I3** — saiu; a do DELETE ficou. A expressão da policy é idêntica nas três, e o modo de falha silenciosa é o mesmo.
- **Testes de UI para regras já provadas no RLS** — nenhum. A tela é espelho, e espelho não é defesa.

O que **não** foi cortado, e não deve ser: nenhuma prova negativa de escalada de privilégio. As três que mais importam são "não promove um cargo abaixo até o próprio nível", "não edita o próprio cargo" e "não cria cargo com verbo que não tem". A C1 de ontem foi um bug real que só apareceu porque o teste simétrico existia.

---

## Auto-revisão

**Cobertura do spec.** §1.1 (I3) → Tarefa 2. §1.2/§3a/§3b (dois eixos, dominância estrita) → Tarefa 4. §3c (o valor novo também é limitado) → Tarefa 4, teste "não promove N4 para N3". §3d (empates, sem teto) → Tarefa 3. §3e (dono fora do sistema) → Tarefa 4, perna do dono e teste de não-regressão. §3f (órfãos) → Tarefa 5 (docblock de `apagarCargo`) e Tarefa 7 (texto da confirmação). §3g (as duas réguas não se misturam) → Tarefa 4, cabeçalho da 0045; nenhuma tarefa toca `pode_outorgar_cargo`. §4 (modelo de dados e predicados) → Tarefa 3. §5 (duas migrations por causa do enum) → Tarefas 1–4, com o desvio documentado acima. §6 (TypeScript) → Tarefa 5. §7 (UI) → Tarefas 6 e 7. §8 (testes) → orçamento acima. §10 (armadilhas) → Tarefa 8. Dívidas → Tarefa 8, Step 8. **Sem lacunas.**

**Consistência de nomes.** `meu_nivel_de_cargo(uuid)` e `verbos_do_meu_cargo(uuid)` são criadas na Tarefa 3 e usadas com essa mesma assinatura na Tarefa 4. `apagarCargo(cargoId: UUID)` nasce na Tarefa 5 e é consumida por `useApagarCargo` na mesma tarefa e por `HierarquiaPage` na 7. `nivelMinimo` é produzida pela Tarefa 6 (prop) e calculada pela Tarefa 7. `Cargo.nivel` atravessa as Tarefas 5, 6 e 7 com o mesmo nome.

**Um ponto onde o plano manda ler em vez de copiar.** O Step 1 da Tarefa 1 pede para abrir `app/tests/permissoes.spec.ts` e copiar o formato da exceção de `usar_consultor` em vez de reproduzir o código aqui. É deliberado: não vi esse trecho literal, e inventar uma estrutura plausível seria pior que mandar ler a real.
