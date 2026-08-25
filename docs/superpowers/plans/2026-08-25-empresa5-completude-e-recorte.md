# Fase Empresa 5 — Completude e recorte · Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fechar as dívidas 14, 15, 22, 24, 26 e o par 17/18 — a Hierarquia vira a casa da gestão de pessoas, Pendências ganha aging, a empresa ganha aba de Contas e Análises, e o recorte por setor passa a valer para aportes e categorias.

**Architecture:** Cinco ondas em ordem de risco crescente. As Ondas 1-3 e 5 são frontend mais duas RPCs; a Onda 4 é a única com mudança de schema. Duas migrations no total (0039, 0040), cada uma com seu `rollback/NNNN_down.sql` e seu `app/tests/migration-NNNN.spec.ts` em PGlite. O motor de permissão da 0032 (`espacos_meus`, `espacos_meus_como_dono`, `espacos_onde_posso`, `espacos_escopo_tudo`, `meus_setores`, `espacos_escopo_setor`) é reusado inteiro — nenhuma função de conjunto nova. O Volt Pessoal só perde uma coisa: o Remover de membro, que muda de casa.

**Tech Stack:** React 19 + TS strict, Tailwind v4 (tokens), lucide-react, TanStack Query, Playwright (`unit`/`visual`/`visual-empresa`), Supabase (REST + RPC), PGlite para provar SQL.

**Spec:** `docs/superpowers/specs/2026-08-25-empresa5-completude-e-recorte-design.md` (commits `bfced12` e `5a4b74b`) — decisões do dono de 25/08; **em conflito, o spec vence.**

## Global Constraints

- **Modelo: implementadores e revisores em Sonnet** — ordem explícita do dono (25/08, por orçamento). Só o spec rodou em Opus. Declarar o modelo em todo despacho.
- Agentes rodam TODO comando de teste em **PRIMEIRO PLANO** (nunca `run_in_background` — travou 3 tasks na Fase 3) e commitam em etapas.
- Import de teste é `from 'playwright/test'` — **`@playwright/test` NÃO está instalado**.
- Todo teste de migration passa a **época** para o helper: `bancoComMigrationsReais(39)` / `(40)`. Sem o número, o spec quebra quando uma migration futura renomear coluna.
- **Setup fora de `comoUsuario` é o padrão; asserção fora é defeito** — roda como superusuário e bypassa RLS (armadilha 5.4). Nunca aninhar `comoUsuario`.
- Migration: `security definer` + `set search_path = ''` + as **três** instruções de privilégio (`revoke from public`, `revoke from anon`, `grant execute to authenticated`) na MESMA transação. Grant fino sempre **depois** de qualquer martelo em massa (0016).
- Acentos em texto que vai para o banco por **escape Unicode** (`U&'n\00E3o'`); todo `comment on` em **ASCII puro**.
- Todo bloco de migration termina com **auto-verificação** (`do $$ ... raise exception se o objeto não existe`) e `notify pgrst, 'reload schema'`. "COMMIT ok" não é prova (caso 0018).
- Cores SEMPRE via tokens (`bg-surface`, `text-accent`, `--color-*`). Nenhum hex solto.
- `cn()` NÃO usa tailwind-merge — a classe da base vence a passada. Para provar estilo, medir `getComputedStyle`, nunca comparar `className`.
- Dinheiro soma em **centavos inteiros** (`Math.round(v*100)`); float só na exibição.
- `lib/` é a única porta ao backend — tela nunca importa `@supabase/supabase-js`.
- `prefers-reduced-motion` respeitado em toda animação nova. Ícones lucide-react. Copy pt-BR com acentos corretos.
- Toda tela e todo teste novo cita a numeração do microprocesso (`12.2`, `12.4`, `2.6`…) no docblock e no nome — `docs/MAPA-DE-PROCESSOS.md`.
- **`frontend-design` é obrigatória** nas Tasks 8, 9, 14 e 16 (UI nova). O hook `gate-frontend-design.sh` tem matcher só `Write` e é cego para UI nova em arquivo existente — escrever a skill no brief, não confiar no hook.
- **PROIBIDO:** push ou merge em `master` · `sed -i` em arquivo CRLF (docs se editam com Python em modo binário) · `git checkout --` para desfazer prova por mutação · criar usuário real em produção por teste (`page.route` + `route.fulfill`, nunca `route.continue()`).
- **Toda página de empresa é `lazy()` em `app/src/features/empresa/lazy.ts`, NUNCA em `router.tsx`** — o motivo está no docblock daquele arquivo (`react(only-export-components)` mais o barril estático `features/empresa/index.ts`). Molde: `export const PendenciasPage = lazy(() => import('./pages/PendenciasPage').then((m) => ({ default: m.PendenciasPage })));`
- **`Eyebrow` NÃO é componente compartilhado** — é uma função local de 9 linhas copiada verbatim em cinco arquivos (`PainelPage:25`, `DrePage:20`, `LancamentosPage:21`, `HierarquiaPage:58`, `GastoPorSetor:31`). Tela nova **copia a função**, não importa. Assinatura: `{ codigo: string; texto: string }` — `codigo` é a numeração do microprocesso, `texto` é o nome curto em minúsculo (o CSS aplica `uppercase`).
- **Mudar a lista de navegação quebra, de propósito, os specs que cravam a contagem de itens.** Ao acrescentar aba, rodar **todos** os specs de casca (`tests/visual-empresa/empresa-shell-item-ativo.spec.ts`, `nav-por-permissao.spec.ts`, e qualquer `empresa-shell*` em `tests/visual/`) e atualizar a contagem em cada um — nunca afrouxar a asserção.
- **GATES DO DONO (parar e perguntar, nunca presumir):** aplicar a **0039** (Task 4) · aplicar a **0040** (Task 13). Autorização genérica de ausência NÃO cobre migration.
- **GATE DE RISCO (parar e escalar, não improvisar):** Task 10. Se a prova falhar, o desenho da Onda 4 muda e o dono precisa saber antes de gastar as Tasks 11-14.
- Portas 5183/5184 são do Playwright — fechar dev servers antes de suíte visual. `VOLT_PORTA`/`VOLT_PORTA_EMPRESA` existem para não colidir entre worktrees.
- **Baselines de partida** (25/08, HEAD `e56d7af`, reconferidas na árvore mesclada): `lint` 0 erro e nenhum `jsx-a11y` · `build` limpo · `unit` **601 passed** · `visual-empresa` **128 passed** · `visual` **210 passed / 2 skipped / 0 failed** (`--workers=1`). Nenhuma pode regredir; contagens novas vão no relatório da task que as mudou.
- Fixture manual: conta QA dona e funcionário QA, espaço `2cf2bc68-eb4c-4e60-93cd-6dad889486c0` (credenciais na memória do assistente, nunca em arquivo).

## Duas armadilhas que este plano nomeia porque custariam a fase

1. **O enum `escopo_cargo` compara AO CONTRÁRIO do que a regra precisa.** Ele foi declarado `('tudo', 'setor', 'proprios')` (`0030_setores_e_cargos.sql:41`), e o Postgres ordena enum pela **ordem de declaração** — então `'tudo' < 'setor' < 'proprios'`. A regra de outorga precisa do inverso (`proprios < setor < tudo`, como `RANK_ESCOPO` em `autorizacao.ts`). **Nunca comparar `escopo` com `<`/`>` direto.** A Task 2 cria `public.rank_escopo()` justamente para isso, e o teste que prende a inversão é obrigatório.
2. **A policy de SELECT também roda quando um UPDATE/DELETE lê a linha pelo `WHERE`** (armadilha 5.5). Isso **falsifica prova por mutação**: o teste fica vermelho pela razão errada. Ao provar `aportes_update`/`aportes_delete`, quebre a policy da operação alvo e confirme que o erro é o dela, não o do SELECT.

## Estrutura de arquivos da fase

```
supabase/migrations/
  0039_autoridade_de_pessoas.sql              [C] rank_escopo + pode_outorgar_cargo + 3 RPCs
  0040_recorte_por_setor.sql                  [C] policies de aportes + comment metas + categorias.setor_id
  rollback/0039_down.sql                      [C]
  rollback/0040_down.sql                      [C]
  0038_metas_por_setor.sql                    [M] só o TEXTO do cabeçalho (nada executável)
app/tests/
  migration-0039.spec.ts                      [C]
  migration-0040.spec.ts                      [C]
  aging.spec.ts                               [C]
  analises-empresa.spec.ts                    [C] agregação por janela
  visual-empresa/hierarquia-autoridade.spec.ts [C]
  visual-empresa/aging-pendencias.spec.ts     [C]
  visual-empresa/contas-empresa.spec.ts       [C]
  visual-empresa/categorias-por-setor.spec.ts [C]
  visual-empresa/analises-empresa.spec.ts     [C]
  visual-empresa/anexo-nota.spec.ts           [M] clipe deixa de ser "em breve"
app/src/
  lib/aging.ts                                [C] faixas de vencimento (puro)
  lib/analisesEmpresa.ts                      [C] agregação por janela (puro)
  lib/services/espacos.ts                     [M] removerMembro vira RPC
  lib/services/categorias.ts                  [M] setor_id no CRUD
  lib/hooks/useEspacoGestao.ts                [M] useRemoverMembro pela RPC
  lib/hooks/useAnalisesEmpresa.ts             [C]
  lib/permissoes.ts                           [M] podeGerirPessoas + limite de outorga (puro)
  types/categoria.ts                          [M] setor_id
  types/conta.ts                              [M] ContaInput sai de features/ajustes
  routes/paths.ts                             [M] empresaContas, empresaAnalises (+ previews)
  routes/router.tsx                           [M] 4 rotas novas (2 protegidas, 2 de preview)
  features/empresa/
    lazy.ts                                   [M] ContasPage, AnalisesEmpresaPage
    AppShellEmpresa.tsx                       [M] duas abas novas na nav
    components/ListaDeLancamentos.tsx         [M] clipe real; faixa de aging
    components/DrawerDetalhes.tsx             [M] anexo real
    components/FaixaDeAging.tsx               [C] cabeçalho de faixa
    components/CategoriasDoSetor.tsx          [C] CRUD de categoria dentro do setor
    pages/PendenciasPage.tsx                  [M] faixas + edicaoInline
    pages/PessoasPage.tsx                     [M] autoridade do gerente + Remover
    pages/HierarquiaPage.tsx                  [M] AbaSetores hospeda categorias
    pages/ContasPage.tsx                      [C]
    pages/AnalisesEmpresaPage.tsx             [C]
  features/espacos/components/SecaoMembros.tsx [M] o Remover SAI daqui
```

---

# ONDA 1 — A Hierarquia é a casa das pessoas (dívidas 26, 14, 15)

### Task 1: Religar o clipe e o drawer de anexo de NF (dívida 26)

O bucket `notas` e as três policies de `storage.objects` estão em produção desde 25/08. `lib/services/anexos.ts` está pronto. Só o componente segue com o bloco "em breve" fixo.

**Files:**
- Modify: `app/src/features/empresa/components/ListaDeLancamentos.tsx` (o clipe, hoje `disabled` incondicional)
- Modify: `app/src/features/empresa/components/DrawerDetalhes.tsx` (nunca chama `aoAnexar`/`aoRemoverAnexo`)
- Test: `app/tests/visual-empresa/anexo-nota.spec.ts`

**Interfaces:**
- Consumes: `subirNota`/`removerNota` de `app/src/lib/services/anexos.ts` (já existentes; ler as assinaturas antes de escrever)
- Produces: nada que tasks posteriores consumam

- [ ] **Step 1: Ler os três arquivos e anotar as assinaturas reais**

Ler `app/src/lib/services/anexos.ts` inteiro, e localizar em `ListaDeLancamentos.tsx` o bloco do clipe (procurar por `disabled` junto de `em breve`) e em `DrawerDetalhes.tsx` o bloco equivalente. Anotar no relatório as assinaturas exatas de `subirNota`/`removerNota` — os steps seguintes dependem delas.

- [ ] **Step 2: Escrever o teste que prende o religamento**

Em `app/tests/visual-empresa/anexo-nota.spec.ts`, acrescentar (não substituir os testes existentes):

```ts
test('o clipe de anexar nota NAO esta mais desabilitado', async ({ page }) => {
  await injetarSessaoFake(page, UID);
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Acme', pessoal: false }]);
  await interceptarRest(page, 'transacoes', [TRANSACAO_MOCK]);

  await page.goto('/empresa/lancamentos');
  const clipe = page.getByRole('button', { name: /anexar nota/i }).first();
  await expect(clipe).toBeVisible();
  await expect(clipe).toBeEnabled();
  await expect(clipe).not.toHaveAttribute('title', /em breve/i);
});
```

Reusar as constantes `UID`/`EMPRESA_ID`/mock de transação que o arquivo já define; se ele usar outros nomes, adotar os dele.

- [ ] **Step 3: Rodar o teste e confirmar que ele FALHA**

Run: `npx playwright test --project=visual-empresa tests/visual-empresa/anexo-nota.spec.ts -g "NAO esta mais desabilitado"`
Expected: FAIL — o clipe está `disabled`.

- [ ] **Step 4: Trocar o bloco "em breve" pelo input real**

Em `ListaDeLancamentos.tsx`, remover o `disabled` fixo e o `title="em breve"`; o clipe passa a acionar um `<input type="file" accept="image/*,application/pdf" className="sr-only" />` associado por `ref`, chamando `subirNota` no `onChange`. Em `DrawerDetalhes.tsx`, ligar a seção de anexo aos callbacks `aoAnexar`/`aoRemoverAnexo` já previstos nas props. Erro de upload vira mensagem inline (nunca `alert`), no padrão de erro que o arquivo já usa.

- [ ] **Step 5: Rodar o teste e confirmar que ele PASSA**

Run: `npx playwright test --project=visual-empresa tests/visual-empresa/anexo-nota.spec.ts`
Expected: PASS, incluindo os testes que já existiam no arquivo.

- [ ] **Step 6: Rodar lint, build e a suíte de empresa inteira**

Run: `npm run lint && npm run build && npx playwright test --project=visual-empresa`
Expected: 0 erro de lint, build limpo, ≥128 passed.

- [ ] **Step 7: Commit**

```bash
git add app/src/features/empresa/components/ListaDeLancamentos.tsx app/src/features/empresa/components/DrawerDetalhes.tsx app/tests/visual-empresa/anexo-nota.spec.ts
git commit -m "fix(empresa): religa o clipe e o drawer de anexo de NF (dívida 26)"
```

---

### Task 2: Migration 0039, Bloco A — `rank_escopo` e `pode_outorgar_cargo` em plpgsql

Porta para o banco a regra de outorga que hoje só existe em `supabase/functions/criar-funcionario/autorizacao.ts` (`podeOutorgarCargoOuSetor`), ratificada pelo dono em 22/08.

**Files:**
- Create: `supabase/migrations/0039_autoridade_de_pessoas.sql` (só o Bloco A nesta task)
- Create: `app/tests/migration-0039.spec.ts`

**Interfaces:**
- Consumes: `public.espaco_membros`, `public.cargos`, os enums `public.escopo_cargo` e `public.permissao_cargo`
- Produces:
  - `public.rank_escopo(p public.escopo_cargo) returns int` — `proprios`→0, `setor`→1, `tudo`→2
  - `public.pode_outorgar_cargo(p_espaco uuid, p_cargo uuid, p_setor uuid) returns boolean` — `true` se o chamador pode outorgar esse par cargo/setor naquele espaço. **Não** responde "o chamador tem autoridade nesta tela"; só o limite da outorga. As Tasks 3 combinam as duas perguntas.

- [ ] **Step 1: Ler a regra que está sendo portada**

Ler `supabase/functions/criar-funcionario/autorizacao.ts` da linha de `RANK_ESCOPO` até o fim de `podeOutorgarCargoOuSetor`. A migration tem de reproduzir os mesmos vereditos, incluindo os fail-closed (`permissoes`/`escopo` nulo em qualquer lado ⇒ recusa).

- [ ] **Step 2: Escrever os testes que falham**

Criar `app/tests/migration-0039.spec.ts` com o docblock explicando que ele prende a paridade entre a regra do banco e a da Edge Function, e estes testes:

```ts
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, criarUsuario } from './helpers/pglite-rls';

/** Monta uma empresa com dono, um cargo e um setor. Devolve os ids. */
async function empresaBase(db: Awaited<ReturnType<typeof bancoComMigrationsReais>>) {
  const dono = await criarUsuario(db, { email: 'dona@acme.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme', false) returning id`,
  );
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`,
    [esp[0].id, dono],
  );
  const { rows: set } = await db.query<{ id: string }>(
    `insert into public.setores (espaco_id, nome) values ($1,'Comercial') returning id`,
    [esp[0].id],
  );
  return { dono, espaco: esp[0].id, setor: set[0].id };
}

test('rank_escopo inverte a ordem NATIVA do enum -- proprios < setor < tudo', async () => {
  const db = await bancoComMigrationsReais(39);
  const { rows } = await db.query<{ p: number; s: number; t: number; nativo: boolean }>(`
    select public.rank_escopo('proprios') as p,
           public.rank_escopo('setor')    as s,
           public.rank_escopo('tudo')     as t,
           ('tudo'::public.escopo_cargo < 'proprios'::public.escopo_cargo) as nativo
  `);
  expect(rows[0].p).toBe(0);
  expect(rows[0].s).toBe(1);
  expect(rows[0].t).toBe(2);
  // A prova de que rank_escopo precisa existir: o enum nativo ordena ao contrário.
  expect(rows[0].nativo).toBe(true);
});

test('o dono outorga qualquer cargo e qualquer setor', async () => {
  const db = await bancoComMigrationsReais(39);
  const { dono, espaco, setor } = await empresaBase(db);
  const { rows: cg } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1,'Gerente','tudo','{lancar,gerir_pessoas}') returning id`,
    [espaco],
  );
  await comoUsuario(db, dono, async () => {
    const { rows } = await db.query<{ ok: boolean }>(
      `select public.pode_outorgar_cargo($1,$2,$3) as ok`, [espaco, cg[0].id, setor],
    );
    expect(rows[0].ok).toBe(true);
  });
});

test('gerente NAO outorga escopo maior que o dele -- setor nao da tudo', async () => {
  const db = await bancoComMigrationsReais(39);
  const { espaco, setor } = await empresaBase(db);
  const { rows: cgGerente } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1,'Gerente','setor','{lancar,gerir_pessoas}') returning id`, [espaco],
  );
  const { rows: cgForte } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1,'Diretor','tudo','{lancar}') returning id`, [espaco],
  );
  const gerente = await criarUsuario(db, { email: 'gerente@acme.local' });
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
     values ($1,$2,'lancador',$3,$4)`, [espaco, gerente, cgGerente[0].id, setor],
  );
  await comoUsuario(db, gerente, async () => {
    const { rows } = await db.query<{ ok: boolean }>(
      `select public.pode_outorgar_cargo($1,$2,$3) as ok`, [espaco, cgForte[0].id, setor],
    );
    expect(rows[0].ok).toBe(false);
  });
});

test('gerente NAO outorga permissao que ele nao tem', async () => {
  const db = await bancoComMigrationsReais(39);
  const { espaco, setor } = await empresaBase(db);
  const { rows: cgGerente } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1,'Gerente','setor','{lancar,gerir_pessoas}') returning id`, [espaco],
  );
  const { rows: cgAlvo } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1,'Auditor','setor','{lancar,apagar_lancamento}') returning id`, [espaco],
  );
  const gerente = await criarUsuario(db, { email: 'gerente2@acme.local' });
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
     values ($1,$2,'lancador',$3,$4)`, [espaco, gerente, cgGerente[0].id, setor],
  );
  await comoUsuario(db, gerente, async () => {
    const { rows } = await db.query<{ ok: boolean }>(
      `select public.pode_outorgar_cargo($1,$2,$3) as ok`, [espaco, cgAlvo[0].id, setor],
    );
    expect(rows[0].ok).toBe(false);
  });
});

test('gerente NAO outorga fora do proprio setor', async () => {
  const db = await bancoComMigrationsReais(39);
  const { espaco, setor } = await empresaBase(db);
  const { rows: outro } = await db.query<{ id: string }>(
    `insert into public.setores (espaco_id, nome) values ($1,'Operacoes') returning id`, [espaco],
  );
  const { rows: cg } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1,'Gerente','setor','{lancar,gerir_pessoas}') returning id`, [espaco],
  );
  const gerente = await criarUsuario(db, { email: 'gerente3@acme.local' });
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
     values ($1,$2,'lancador',$3,$4)`, [espaco, gerente, cg[0].id, setor],
  );
  await comoUsuario(db, gerente, async () => {
    const { rows } = await db.query<{ ok: boolean }>(
      `select public.pode_outorgar_cargo($1,$2,$3) as ok`, [espaco, cg[0].id, outro[0].id],
    );
    expect(rows[0].ok).toBe(false);
  });
});

test('sem sessao, pode_outorgar_cargo devolve false -- fail-closed', async () => {
  const db = await bancoComMigrationsReais(39);
  const { espaco, setor } = await empresaBase(db);
  const { rows } = await db.query<{ ok: boolean }>(
    `select public.pode_outorgar_cargo($1,null,$2) as ok`, [espaco, setor],
  );
  expect(rows[0].ok).toBe(false);
});

test('membro DESLIGADO nao outorga nada', async () => {
  const db = await bancoComMigrationsReais(39);
  const { espaco, setor } = await empresaBase(db);
  const { rows: cg } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1,'Gerente','setor','{lancar,gerir_pessoas}') returning id`, [espaco],
  );
  const ex = await criarUsuario(db, { email: 'ex@acme.local' });
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id, ativo)
     values ($1,$2,'lancador',$3,$4,false)`, [espaco, ex, cg[0].id, setor],
  );
  await comoUsuario(db, ex, async () => {
    const { rows } = await db.query<{ ok: boolean }>(
      `select public.pode_outorgar_cargo($1,$2,$3) as ok`, [espaco, cg[0].id, setor],
    );
    expect(rows[0].ok).toBe(false);
  });
});
```

- [ ] **Step 3: Rodar e confirmar que TODOS falham**

Run: `npx playwright test --project=unit tests/migration-0039.spec.ts`
Expected: FAIL — `42883 function public.rank_escopo(...) does not exist`.

- [ ] **Step 4: Escrever o Bloco A da migration**

Criar `supabase/migrations/0039_autoridade_de_pessoas.sql`. Cabeçalho no padrão da 0036 (ASCII puro, explicando **por que** cada guarda existe, com destaque para a inversão do enum). Depois:

```sql
-- === Bloco A: rank_escopo e pode_outorgar_cargo ==============================
create or replace function public.rank_escopo(p public.escopo_cargo)
returns int
language sql
immutable
set search_path = ''
as $$
  select case p
           when 'proprios'::public.escopo_cargo then 0
           when 'setor'::public.escopo_cargo    then 1
           when 'tudo'::public.escopo_cargo     then 2
         end
$$;

comment on function public.rank_escopo(public.escopo_cargo) is
  'Ordem de FORCA do escopo: proprios(0) < setor(1) < tudo(2). Existe porque '
  'o enum foi declarado (tudo, setor, proprios) na 0030 e o Postgres ordena '
  'enum pela ordem de DECLARACAO -- comparar escopo com < daria o INVERSO da '
  'regra. Nunca comparar escopo_cargo diretamente.';

create or replace function public.pode_outorgar_cargo(
  p_espaco uuid,
  p_cargo  uuid,
  p_setor  uuid
) returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid          uuid := (select auth.uid());
  v_papel        text;
  v_meu_setor    uuid;
  v_meu_cargo    uuid;
  v_minhas_perms public.permissao_cargo[];
  v_meu_escopo   public.escopo_cargo;
  v_perms_alvo   public.permissao_cargo[];
  v_escopo_alvo  public.escopo_cargo;
begin
  if v_uid is null then return false; end if;

  select m.papel::text, m.setor_id, m.cargo_id
    into v_papel, v_meu_setor, v_meu_cargo
    from public.espaco_membros m
   where m.espaco_id = p_espaco and m.usuario_id = v_uid and m.ativo;
  if not found then return false; end if;

  if v_papel = 'dono' then return true; end if;

  -- Eixo do SETOR: nulo, ou exatamente o setor do PROPRIO vinculo. Vinculo
  -- com setor nulo so aceita alvo nulo -- `is distinct from` porque `<>` com
  -- NULL avalia NULL e o `if` nao dispararia.
  if p_setor is not null and p_setor is distinct from v_meu_setor then
    return false;
  end if;

  if p_cargo is null then return true; end if;

  select c.permissoes, c.escopo into v_minhas_perms, v_meu_escopo
    from public.cargos c where c.id = v_meu_cargo and c.espaco_id = p_espaco;
  if v_minhas_perms is null or v_meu_escopo is null then return false; end if;

  select c.permissoes, c.escopo into v_perms_alvo, v_escopo_alvo
    from public.cargos c where c.id = p_cargo and c.espaco_id = p_espaco;
  if v_perms_alvo is null or v_escopo_alvo is null then return false; end if;

  -- `<@` e contencao de array: as permissoes do alvo cabem nas do chamador.
  if not (v_perms_alvo <@ v_minhas_perms) then return false; end if;

  if public.rank_escopo(v_escopo_alvo) > public.rank_escopo(v_meu_escopo) then
    return false;
  end if;

  return true;
end $$;

comment on function public.pode_outorgar_cargo(uuid, uuid, uuid) is
  'Limite da OUTORGA -- espelho em plpgsql de podeOutorgarCargoOuSetor em '
  'supabase/functions/criar-funcionario/autorizacao.ts (regra ratificada pelo '
  'dono em 2026-08-22). NAO responde se o chamador tem autoridade na tela: '
  'so se o par cargo/setor cabe no que ele ja tem. Fail-closed em tudo.';

revoke all on function public.rank_escopo(public.escopo_cargo) from public;
revoke all on function public.rank_escopo(public.escopo_cargo) from anon;
grant execute on function public.rank_escopo(public.escopo_cargo) to authenticated;

revoke all on function public.pode_outorgar_cargo(uuid, uuid, uuid) from public;
revoke all on function public.pode_outorgar_cargo(uuid, uuid, uuid) from anon;
grant execute on function public.pode_outorgar_cargo(uuid, uuid, uuid) to authenticated;
```

- [ ] **Step 5: Rodar e confirmar que TODOS passam**

Run: `npx playwright test --project=unit tests/migration-0039.spec.ts`
Expected: 7 passed.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/0039_autoridade_de_pessoas.sql app/tests/migration-0039.spec.ts
git commit -m "feat(db): 0039 Bloco A — regra de outorga em plpgsql (dívida 14, spec §4)"
```

---

### Task 3: Migration 0039, Blocos B/C/D — as três RPCs com a guarda nova

**Files:**
- Modify: `supabase/migrations/0039_autoridade_de_pessoas.sql` (acrescentar Blocos B, C, D e a auto-verificação)
- Create: `supabase/migrations/rollback/0039_down.sql`
- Modify: `app/tests/migration-0039.spec.ts`

**Interfaces:**
- Consumes: `public.pode_outorgar_cargo` (Task 2), `public.espacos_meus_como_dono()` e `public.espacos_onde_posso(public.permissao_cargo)` (0032)
- Produces:
  - `public.definir_cargo_do_membro(uuid, uuid, uuid, uuid) returns void` — assinatura **inalterada** (0035), guarda nova
  - `public.definir_ativo_do_membro(uuid, uuid, boolean) returns void` — assinatura **inalterada** (0036), guarda nova
  - `public.remover_membro_do_espaco(p_espaco uuid, p_usuario uuid) returns void` — **nova**; `app/src/lib/services/espacos.ts` a consome na Task 5

**Contrato de erro das três, idêntico:** `28000` sessão ausente · `42501` chamador não é dono nem tem `gerir_pessoas` neste espaço · `22023` guarda de negócio (dono intocável, alvo é o próprio chamador, outorga acima do limite, `p_ativo` nulo) · `P0002` alvo não é membro deste espaço.

- [ ] **Step 1: Escrever os testes que falham**

Acrescentar a `app/tests/migration-0039.spec.ts`. Um helper e os casos:

```ts
/** Empresa com dono, setor Comercial, cargo Gerente (setor + gerir_pessoas),
 *  um gerente e um analista, ambos no Comercial. */
async function empresaComGerente(db: Awaited<ReturnType<typeof bancoComMigrationsReais>>) {
  const base = await empresaBase(db);
  const { rows: cgG } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1,'Gerente','setor','{lancar,gerir_pessoas}') returning id`, [base.espaco],
  );
  const { rows: cgA } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1,'Analista','proprios','{lancar}') returning id`, [base.espaco],
  );
  const gerente = await criarUsuario(db, { email: 'g@acme.local' });
  const analista = await criarUsuario(db, { email: 'a@acme.local' });
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
     values ($1,$2,'lancador',$3,$4), ($1,$5,'lancador',$6,$4)`,
    [base.espaco, gerente, cgG[0].id, base.setor, analista, cgA[0].id],
  );
  return { ...base, gerente, analista, cargoGerente: cgG[0].id, cargoAnalista: cgA[0].id };
}

test('gerente com gerir_pessoas TROCA o cargo de alguem do proprio setor', async () => {
  const db = await bancoComMigrationsReais(39);
  const e = await empresaComGerente(db);
  await comoUsuario(db, e.gerente, async () => {
    await db.query(`select public.definir_cargo_do_membro($1,$2,$3,$4)`,
      [e.espaco, e.analista, e.cargoAnalista, e.setor]);
    const { rows } = await db.query<{ cargo_id: string }>(
      `select cargo_id from public.espaco_membros where usuario_id = $1 and espaco_id = $2`,
      [e.analista, e.espaco]);
    expect(rows[0].cargo_id).toBe(e.cargoAnalista);
  });
});

test('gerente NAO se promove a um cargo maior -- 22023, nao 42501', async () => {
  const db = await bancoComMigrationsReais(39);
  const e = await empresaComGerente(db);
  const { rows: forte } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1,'Diretor','tudo','{lancar,gerir_pessoas}') returning id`, [e.espaco]);
  await comoUsuario(db, e.gerente, async () => {
    const erro = await erroDe(() => db.query(
      `select public.definir_cargo_do_membro($1,$2,$3,$4)`,
      [e.espaco, e.analista, forte[0].id, e.setor]));
    expect(erro.code).toBe('22023');
  });
});

test('membro comum SEM gerir_pessoas leva 42501', async () => {
  const db = await bancoComMigrationsReais(39);
  const e = await empresaComGerente(db);
  await comoUsuario(db, e.analista, async () => {
    const erro = await erroDe(() => db.query(
      `select public.definir_ativo_do_membro($1,$2,false)`, [e.espaco, e.gerente]));
    expect(erro.code).toBe('42501');
  });
});

test('gerente DESLIGA alguem do proprio setor', async () => {
  const db = await bancoComMigrationsReais(39);
  const e = await empresaComGerente(db);
  await comoUsuario(db, e.gerente, async () => {
    await db.query(`select public.definir_ativo_do_membro($1,$2,false)`, [e.espaco, e.analista]);
    const { rows } = await db.query<{ ativo: boolean }>(
      `select ativo from public.espaco_membros where usuario_id = $1 and espaco_id = $2`,
      [e.analista, e.espaco]);
    expect(rows[0].ativo).toBe(false);
  });
});

test('ninguem desliga a SI MESMO -- nem o gerente', async () => {
  const db = await bancoComMigrationsReais(39);
  const e = await empresaComGerente(db);
  await comoUsuario(db, e.gerente, async () => {
    const erro = await erroDe(() => db.query(
      `select public.definir_ativo_do_membro($1,$2,false)`, [e.espaco, e.gerente]));
    expect(erro.code).toBe('22023');
    expect(erro.message.toLowerCase()).toContain('si mesmo');
  });
});

test('a linha do DONO segue intocavel para o gerente', async () => {
  const db = await bancoComMigrationsReais(39);
  const e = await empresaComGerente(db);
  await comoUsuario(db, e.gerente, async () => {
    const erro = await erroDe(() => db.query(
      `select public.definir_ativo_do_membro($1,$2,false)`, [e.espaco, e.dono]));
    expect(erro.code).toBe('22023');
    expect(erro.message.toLowerCase()).toContain('dono');
  });
});

test('remover_membro_do_espaco apaga o vinculo e DEIXA a conta', async () => {
  const db = await bancoComMigrationsReais(39);
  const e = await empresaComGerente(db);
  await comoUsuario(db, e.gerente, async () => {
    await db.query(`select public.remover_membro_do_espaco($1,$2)`, [e.espaco, e.analista]);
  });
  const { rows: vinc } = await db.query(
    `select 1 from public.espaco_membros where usuario_id = $1 and espaco_id = $2`,
    [e.analista, e.espaco]);
  expect(vinc.length).toBe(0);
  const { rows: conta } = await db.query(`select 1 from auth.users where id = $1`, [e.analista]);
  expect(conta.length).toBe(1);
});

test('ninguem remove a SI MESMO', async () => {
  const db = await bancoComMigrationsReais(39);
  const e = await empresaComGerente(db);
  await comoUsuario(db, e.gerente, async () => {
    const erro = await erroDe(() => db.query(
      `select public.remover_membro_do_espaco($1,$2)`, [e.espaco, e.gerente]));
    expect(erro.code).toBe('22023');
  });
});

test('remover alvo que nao e membro deste espaco da P0002, nao sucesso mudo', async () => {
  const db = await bancoComMigrationsReais(39);
  const e = await empresaComGerente(db);
  const forasteiro = await criarUsuario(db, { email: 'fora@outra.local' });
  await comoUsuario(db, e.dono, async () => {
    const erro = await erroDe(() => db.query(
      `select public.remover_membro_do_espaco($1,$2)`, [e.espaco, forasteiro]));
    expect(erro.code).toBe('P0002');
  });
});

test('gerente NAO remove quem esta em OUTRO setor', async () => {
  const db = await bancoComMigrationsReais(39);
  const e = await empresaComGerente(db);
  const { rows: outro } = await db.query<{ id: string }>(
    `insert into public.setores (espaco_id, nome) values ($1,'Operacoes') returning id`, [e.espaco]);
  const alheio = await criarUsuario(db, { email: 'alheio@acme.local' });
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
     values ($1,$2,'lancador',$3,$4)`, [e.espaco, alheio, e.cargoAnalista, outro[0].id]);
  await comoUsuario(db, e.gerente, async () => {
    const erro = await erroDe(() => db.query(
      `select public.remover_membro_do_espaco($1,$2)`, [e.espaco, alheio]));
    expect(erro.code).toBe('22023');
  });
});

test('sem sessao, as tres RPCs dao 28000', async () => {
  const db = await bancoComMigrationsReais(39);
  const e = await empresaComGerente(db);
  for (const chamada of [
    `select public.definir_cargo_do_membro($1,$2,null,null)`,
    `select public.definir_ativo_do_membro($1,$2,false)`,
    `select public.remover_membro_do_espaco($1,$2)`,
  ]) {
    const erro = await erroDe(() => db.query(chamada, [e.espaco, e.analista]));
    expect(erro.code, chamada).toBe('28000');
  }
});

test('p_ativo nulo continua dando 22023, nunca 23502 cru', async () => {
  const db = await bancoComMigrationsReais(39);
  const e = await empresaComGerente(db);
  await comoUsuario(db, e.dono, async () => {
    const erro = await erroDe(() => db.query(
      `select public.definir_ativo_do_membro($1,$2,null)`, [e.espaco, e.analista]));
    expect(erro.code).toBe('22023');
    expect(erro.code).not.toBe('23502');
  });
});

test('o rollback derruba so a RPC nova e devolve as duas antigas a guarda de dono', async () => {
  const db = await bancoComMigrationsReais(39);
  const e = await empresaComGerente(db);
  await db.exec(arquivoRollback('0039_down.sql'));
  await comoUsuario(db, e.gerente, async () => {
    const erro = await erroDe(() => db.query(
      `select public.remover_membro_do_espaco($1,$2)`, [e.espaco, e.analista]));
    expect(erro.code).toBe('42883');
  });
  await comoUsuario(db, e.gerente, async () => {
    const erro = await erroDe(() => db.query(
      `select public.definir_ativo_do_membro($1,$2,false)`, [e.espaco, e.analista]));
    expect(erro.code).toBe('42501');
  });
});
```

Acrescentar no topo do arquivo o import de `erroDe` e o helper `arquivoRollback` (copiar de `migration-0036.spec.ts:54-56`).

- [ ] **Step 2: Rodar e confirmar que os novos falham**

Run: `npx playwright test --project=unit tests/migration-0039.spec.ts`
Expected: os 7 da Task 2 passam; os 13 novos falham.

- [ ] **Step 3: Escrever os Blocos B, C e D**

Acrescentar a `0039_autoridade_de_pessoas.sql`. As três funções compartilham este preâmbulo (repetido em cada uma — plpgsql não tem macro, e uma quarta função só para o preâmbulo esconderia a guarda de quem revisa):

```sql
  if v_uid is null then
    raise exception 'sessao ausente' using errcode = '28000';
  end if;

  -- Dono OU o verbo. `espacos_onde_posso` ja curto-circuita o ramo `dono`, mas
  -- a primeira perna fica explicita porque e ela que documenta a regra.
  -- `not exists`, nunca `not in`: com p_espaco nulo, `null not in (...)` avalia
  -- NULL e a guarda ficaria muda (achado da revisao da Task 6 da 2B).
  if not exists (select 1 from public.espacos_meus_como_dono() e where e = p_espaco)
     and not exists (select 1 from public.espacos_onde_posso('gerir_pessoas'::public.permissao_cargo) e
                      where e = p_espaco)
  then
    raise exception 'apenas o dono ou quem tem gerir_pessoas administra membros'
      using errcode = '42501';
  end if;
```

**Bloco B — `definir_cargo_do_membro`.** Corpo idêntico ao da 0035 (mesmo `update`, mesmo `if not found` ⇒ `P0002`), trocando a guarda dono-only pelo preâmbulo acima e acrescentando, **depois** da autorização e **antes** do `update`:

```sql
  if not public.pode_outorgar_cargo(p_espaco, p_cargo, p_setor) then
    raise exception U&'voc\00EA n\00E3o pode dar um cargo ou setor maior que o seu'
      using errcode = '22023';
  end if;
```

Não há guarda de auto-alvo aqui, de propósito: `pode_outorgar_cargo` já impede subir o próprio cargo, e trocar o próprio para um igual ou menor não trava ninguém fora.

**Bloco C — `definir_ativo_do_membro`.** Corpo da 0036, com o preâmbulo novo e, na ordem: guarda de `p_ativo` nulo (`22023`), guarda de **auto-alvo** (nova), guarda do dono intocável (já existia), guarda de outorga sobre o vínculo ATUAL do alvo (nova), `update`, `P0002`.

```sql
  if p_usuario = v_uid then
    raise exception U&'ningu\00E9m desliga ou religa a si mesmo -- pe\00E7a a outro administrador'
      using errcode = '22023';
  end if;
```

```sql
  -- Outorga sobre o vinculo ATUAL do alvo: so desliga quem voce poderia ter
  -- cadastrado. O dono passa direto (pode_outorgar_cargo devolve true).
  if not exists (
    select 1 from public.espaco_membros m
     where m.espaco_id = p_espaco and m.usuario_id = p_usuario
       and public.pode_outorgar_cargo(p_espaco, m.cargo_id, m.setor_id)
  ) then
    raise exception U&'voc\00EA s\00F3 administra pessoas do seu pr\00F3prio setor'
      using errcode = '22023';
  end if;
```

⚠️ Esta guarda precisa vir **depois** da guarda do dono intocável, senão um gerente que alveja o dono receberia a mensagem de setor em vez da de dono — e o teste que checa `toContain('dono')` ficaria vermelho pela razão errada. E precisa vir **antes** do `update`, senão o `P0002` mascara.

**Bloco D — `remover_membro_do_espaco`, nova.** Mesmo preâmbulo, mesmas guardas do Bloco C (auto-alvo, dono intocável, outorga sobre o vínculo atual) e então:

```sql
  delete from public.espaco_membros
   where espaco_id = p_espaco and usuario_id = p_usuario;

  if not found then
    raise exception 'membro nao encontrado neste espaco' using errcode = 'P0002';
  end if;
```

`comment on` explicando que a policy `espaco_membros_delete` (dono-only, 0024) **fica como está** — ela é o anteparo de último recurso para um DELETE direto do cliente; o caminho do produto passa por esta RPC, que é `security definer` e por isso a ignora. As três instruções de privilégio para cada função.

**Auto-verificação, ao final do arquivo:**

```sql
do $$
declare v_f text;
begin
  foreach v_f in array array[
    'public.rank_escopo(public.escopo_cargo)',
    'public.pode_outorgar_cargo(uuid,uuid,uuid)',
    'public.definir_cargo_do_membro(uuid,uuid,uuid,uuid)',
    'public.definir_ativo_do_membro(uuid,uuid,boolean)',
    'public.remover_membro_do_espaco(uuid,uuid)'
  ] loop
    if to_regprocedure(v_f) is null then
      raise exception '0039 incompleta: % nao existe', v_f;
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';
```

- [ ] **Step 4: Escrever o rollback**

Criar `supabase/migrations/rollback/0039_down.sql`, no formato de `rollback/0036_down.sql` (cabeçalho em ASCII dizendo que NÃO é migration). Ele: dropa `remover_membro_do_espaco`, `pode_outorgar_cargo` e `rank_escopo`; e **republica** `definir_cargo_do_membro` e `definir_ativo_do_membro` nos corpos da 0035/0036 (copiar verbatim daqueles arquivos) — dropar seria destruir função que existia antes da 0039. O cabeçalho avisa que o rollback **não** desfaz trocas de cargo nem desligamentos já gravados.

- [ ] **Step 5: Rodar a suíte da 0039 inteira**

Run: `npx playwright test --project=unit tests/migration-0039.spec.ts`
Expected: 20 passed.

- [ ] **Step 6: Rodar a varredura de permissão e a suíte unit**

Run: `npx playwright test --project=unit`
Expected: ≥601 passed. `permissoes.spec.ts` continua verde — `gerir_pessoas` ganhou mais um ponto de aplicação, e ele não está em `MOTOR_PENDENTE` nem em `INERTE_POR_DECISAO`.

- [ ] **Step 7: Commit**

```bash
git add supabase/migrations/0039_autoridade_de_pessoas.sql supabase/migrations/rollback/0039_down.sql app/tests/migration-0039.spec.ts
git commit -m "feat(db): 0039 — as três RPCs de membro aceitam gerir_pessoas no limite da outorga (dívidas 14 e 15, spec §4)"
```

---

### Task 4: ⚠️ GATE DO DONO — ensaio a seco e aplicação da 0039

**Nada nesta task é irreversível sem a palavra dele na conversa.** Autorização genérica de ausência não cobre migration.

**Files:**
- Modify: `docs/ROADMAP-EMPRESA.md` (registrar a aplicação)

- [ ] **Step 1: Ensaio a seco — listar as instruções e conferir contra o arquivo**

Rodar o separador de instruções sobre `0039_autoridade_de_pessoas.sql` e **imprimir a lista numerada**. Conferir, uma a uma, contra o arquivo. O caso 0019 é o motivo: o separador descartou em silêncio todo comando precedido de comentário e reportou 14 quando eram 24. **Se a contagem não bater, PARAR** — não aplicar.

- [ ] **Step 2: Parar e pedir autorização ao dono**

Apresentar: a lista do ensaio a seco, o que a migration muda em produção, e que o rollback existe e foi provado. **Esperar o "sim" explícito.** Sem resposta, a task para aqui e a Onda 1 fica sem a Task 5 — não é bloqueio da fase, é bloqueio desta onda.

- [ ] **Step 3: Aplicar, instrução por instrução, pelo pooler**

Pooler `aws-1-sa-east-1.pooler.supabase.com:5432`, usuário `postgres.<ref>`, senha do arquivo de credenciais. **Uma instrução por vez, conferindo `rowCount`.** Dentro de transação. "COMMIT ok" não é prova (caso 0018).

- [ ] **Step 4: Reler o catálogo e confirmar**

Consultar `to_regprocedure` das cinco funções e o `prosecdef`/`proconfig` de cada uma (tem de ter `search_path=`). Registrar a saída no relatório.

- [ ] **Step 5: Commit do registro**

```bash
git add docs/ROADMAP-EMPRESA.md
git commit -m "docs(empresa): 0039 aplicada em produção, autorizada pelo dono"
```

---

### Task 5: A autoridade e o Remover na Hierarquia

**Files:**
- Modify: `app/src/lib/permissoes.ts` (função pura de limite de outorga no cliente)
- Modify: `app/src/lib/services/espacos.ts:137` (`removerMembro` passa a chamar a RPC)
- Modify: `app/src/lib/hooks/useEspacoGestao.ts:154`
- Modify: `app/src/features/empresa/pages/PessoasPage.tsx` (`podeEditar`, selects recortados, botão Remover)
- Modify: `app/src/features/espacos/components/SecaoMembros.tsx` (o Remover **sai**)
- Test: `app/tests/visual-empresa/hierarquia-autoridade.spec.ts` (novo), `app/tests/permissoes.spec.ts` (rodar)

**Interfaces:**
- Consumes: `public.remover_membro_do_espaco(uuid, uuid)` (Task 3)
- Produces: `podeOutorgar(meuCargo, cargoAlvo, meuSetor, setorAlvo, souDono): boolean` em `app/src/lib/permissoes.ts` — o espelho **de exibição** da regra do banco; nunca a defesa.

- [ ] **Step 1: Escrever o teste puro do espelho de outorga**

Em `app/tests/permissoes.spec.ts`, acrescentar testes de `podeOutorgar` cobrindo os mesmos seis vereditos da Task 2 (dono sempre, setor alheio não, permissão a mais não, escopo maior não, dado faltando não, desligado não). Usar exatamente os mesmos cenários, para que a paridade banco↔cliente seja verificável lendo os dois arquivos lado a lado.

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `npx playwright test --project=unit tests/permissoes.spec.ts`
Expected: FAIL — `podeOutorgar` não existe.

- [ ] **Step 3: Implementar `podeOutorgar` em `lib/permissoes.ts`**

Reproduzir `podeOutorgarCargoOuSetor` de `criar-funcionario/autorizacao.ts`, com `RANK_ESCOPO = { proprios: 0, setor: 1, tudo: 2 }` — **nunca** ordenar por índice do enum. Acrescentar, no docblock, o ponteiro cruzado: esta função e `public.pode_outorgar_cargo` (0039) e `podeOutorgarCargoOuSetor` (Edge Function) são **três** expressões da mesma regra; divergência entre elas é buraco de autoridade, e os três arquivos apontam um para o outro.

- [ ] **Step 4: Rodar e confirmar que passa**

Run: `npx playwright test --project=unit tests/permissoes.spec.ts`
Expected: PASS.

- [ ] **Step 5: Trocar o DELETE direto pela RPC**

Em `app/src/lib/services/espacos.ts`, `removerMembro` deixa de fazer `.from('espaco_membros').delete()` e passa a `supabase.rpc('remover_membro_do_espaco', { p_espaco: espacoId, p_usuario: usuarioId })`. O truque do `.select()` (que existia porque DELETE barrado por RLS devolve 204 mudo) **sai junto** — a RPC levanta `P0002`, não fica muda. Traduzir os códigos por `mensagemDoBanco` (já usado no arquivo): `42501` e `22023` viram frases em pt-BR, `P0002` vira "essa pessoa não está mais nesta empresa; recarregue a página".

- [ ] **Step 6: Escrever o teste visual da autoridade**

Criar `app/tests/visual-empresa/hierarquia-autoridade.spec.ts`, no padrão de `consultor-empresa.spec.ts` (rede de contenção primeiro, `injetarSessaoFake`, `interceptarPerfilAcesso({ tipoConta: 'trabalho' })`, `interceptarRest` para `espacos`/`espaco_membros`/`cargos`/`setores`). Três testes:

```ts
test('gerente com gerir_pessoas VE os controles de cargo, setor e Desligar', async ({ page }) => {
  // mock: eu = gerente, cargo escopo 'setor' com gerir_pessoas, setor Comercial
  await page.goto('/empresa/pessoas');
  await expect(page.getByRole('combobox', { name: /cargo de Carla/i })).toBeVisible();
  await expect(page.getByRole('button', { name: /desligar Carla/i })).toBeVisible();
});

test('o select de cargo do gerente NAO oferece cargo maior que o dele', async ({ page }) => {
  // mock: cargos = [Analista(proprios), Gerente(setor), Diretor(tudo)]
  await page.goto('/empresa/pessoas');
  const select = page.getByRole('combobox', { name: /cargo de Carla/i });
  await expect(select.getByRole('option', { name: 'Analista' })).toHaveCount(1);
  await expect(select.getByRole('option', { name: 'Diretor' })).toHaveCount(0);
});

test('analista comum NAO ve nenhum controle de administracao', async ({ page }) => {
  // mock: eu = analista, cargo escopo 'proprios', sem gerir_pessoas
  await page.goto('/empresa/pessoas');
  await expect(page.getByRole('combobox', { name: /cargo de/i })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /desligar|remover/i })).toHaveCount(0);
});
```

- [ ] **Step 7: Rodar e confirmar que falham**

Run: `npx playwright test --project=visual-empresa tests/visual-empresa/hierarquia-autoridade.spec.ts`
Expected: FAIL — hoje `podeEditar` é `souDono && ...`.

- [ ] **Step 8: Abrir a autoridade em `PessoasPage.tsx`**

Trocar `podeEditar = souDono && membro.papel !== 'dono'` por `podeAdministrar = (souDono || temVerbo(meuCargo, 'gerir_pessoas')) && membro.papel !== 'dono' && membro.usuario_id !== usuarioId`. As opções do `<select>` de cargo passam por `podeOutorgar`; as de setor, pelo próprio setor quando não se é dono. O botão **Remover** aparece ao lado de Desligar sob a mesma condição, com `ConfirmDialog` (o mesmo de `SecaoMembros`) cujo texto diz, sem eufemismo, o que se perde e o que fica:

> *"Remover Carla da empresa apaga o vínculo dela — cargo e setor. **Os lançamentos que ela fez continuam aqui**, e a conta pessoal dela não é afetada. Diferente de Desligar, isto não tem volta."*

- [ ] **Step 9: Tirar o Remover do app Pessoal**

Em `app/src/features/espacos/components/SecaoMembros.tsx`, remover o botão `UserMinus`, o `ConfirmDialog` e o `useRemoverMembro`. No lugar, uma linha de texto apontando para a Hierarquia: *"A gestão de pessoas da empresa fica na aba Hierarquia."* Rodar toda a suíte `visual` que renderiza a Ajustes — **regra 1 da Fase 3**: task que altera uma tela roda todo spec que a renderiza, não só os que ela escreveu.

- [ ] **Step 10: Rodar o portão da onda**

Run: `npm run lint && npm run build && npx playwright test --project=unit && npx playwright test --project=visual-empresa && npx playwright test --project=visual --workers=1`
Expected: lint 0 erro · build limpo · unit ≥601 · visual-empresa ≥131 · visual 210+2 skipped.

- [ ] **Step 11: Commit**

```bash
git add app/src/lib/permissoes.ts app/src/lib/services/espacos.ts app/src/lib/hooks/useEspacoGestao.ts app/src/features/empresa/pages/PessoasPage.tsx app/src/features/espacos/components/SecaoMembros.tsx app/tests/permissoes.spec.ts app/tests/visual-empresa/hierarquia-autoridade.spec.ts
git commit -m "feat(empresa): gerente administra pessoas do próprio setor e o Remover muda de casa (dívidas 14 e 15, spec §4, decisões d/f)"
```

---

# ONDA 2 — Aging em Pendências (`12.2`, `12.6`)

⚠️ **A correção de ordenação NÃO entra.** Ela já foi feita pela Fase 4 (`PendenciasPage.tsx:93-94` passa `ordem: 'asc'`; `services/transacoes.ts:21` traduz para `ascending: true`), e `visual-empresa/pendencias.spec.ts` já a prende. Ver o aviso no §5 do spec.

### Task 6: `lib/aging.ts` — as faixas de vencimento, puras

**Files:**
- Create: `app/src/lib/aging.ts`
- Test: `app/tests/aging.spec.ts`

**Interfaces:**
- Produces:
  ```ts
  export type FaixaId = 'a_vencer' | 'vence_em_5' | 'vencido_30' | 'vencido_60' | 'vencido_60_mais';
  export interface Faixa { id: FaixaId; rotulo: string; itens: Transacao[]; total: number; }
  export function diasAteVencer(iso: string, hojeISO: string): number;
  export function faixaDe(dias: number): FaixaId;
  export function seloDeVencimento(dias: number): string;
  export function agruparPorFaixa(itens: Transacao[], hojeISO: string): Faixa[];
  ```
  `total` em reais, somado em **centavos inteiros**. `agruparPorFaixa` devolve as faixas **na ordem de urgência decrescente** (`vencido_60_mais` primeiro) e **omite faixa vazia**.

- [ ] **Step 1: Escrever os testes**

Criar `app/tests/aging.spec.ts`. `diasAteVencer` e `seloDeVencimento` são extração literal de `AgendaVencimentos.tsx:20-30` e `:63` — o teste tem de prender que a extração não mudou o comportamento, inclusive a armadilha do fuso.

```ts
import { expect, test } from 'playwright/test';
import { agruparPorFaixa, diasAteVencer, faixaDe, seloDeVencimento } from '../src/lib/aging';

test('diasAteVencer nao volta um dia por causa do fuso -- nunca new Date(string)', () => {
  expect(diasAteVencer('2026-08-25', '2026-08-25')).toBe(0);
  expect(diasAteVencer('2026-08-26', '2026-08-25')).toBe(1);
  expect(diasAteVencer('2026-08-24', '2026-08-25')).toBe(-1);
});

test('as fronteiras de faixa, exatas', () => {
  expect(faixaDe(6)).toBe('a_vencer');
  expect(faixaDe(5)).toBe('vence_em_5');
  expect(faixaDe(0)).toBe('vence_em_5');   // vence HOJE ainda nao venceu
  expect(faixaDe(-1)).toBe('vencido_30');
  expect(faixaDe(-30)).toBe('vencido_30');
  expect(faixaDe(-31)).toBe('vencido_60');
  expect(faixaDe(-60)).toBe('vencido_60');
  expect(faixaDe(-61)).toBe('vencido_60_mais');
});

test('o selo repete a copy que AgendaVencimentos ja usa', () => {
  expect(seloDeVencimento(3)).toBe('em 3d');
  expect(seloDeVencimento(-12)).toBe('venceu há 12d');
});

test('agruparPorFaixa soma em centavos inteiros e omite faixa vazia', () => {
  const t = (id: string, data: string, valor: number) =>
    ({ id, data, valor } as unknown as Parameters<typeof agruparPorFaixa>[0][number]);
  const faixas = agruparPorFaixa(
    [t('a', '2026-08-24', 0.1), t('b', '2026-08-24', 0.2), t('c', '2026-09-30', 5)],
    '2026-08-25',
  );
  expect(faixas.map((f) => f.id)).toEqual(['vencido_30', 'a_vencer']);
  expect(faixas[0].total).toBe(0.3); // 0.1 + 0.2 em float daria 0.30000000000000004
});

test('a ordem e de urgencia decrescente -- o mais vencido primeiro', () => {
  const t = (id: string, data: string) =>
    ({ id, data, valor: 1 } as unknown as Parameters<typeof agruparPorFaixa>[0][number]);
  const faixas = agruparPorFaixa(
    [t('novo', '2026-12-01'), t('velho', '2026-01-01'), t('medio', '2026-08-01')],
    '2026-08-25',
  );
  expect(faixas.map((f) => f.id)).toEqual(['vencido_60_mais', 'vencido_30', 'a_vencer']);
});
```

- [ ] **Step 2: Rodar e confirmar que falham**

Run: `npx playwright test --project=unit tests/aging.spec.ts`
Expected: FAIL — módulo não existe.

- [ ] **Step 3: Implementar `lib/aging.ts`**

Mover `dataLocal` e `diasAte` de `AgendaVencimentos.tsx` para cá (renomeando `diasAte` → `diasAteVencer`), mais `faixaDe`, `seloDeVencimento` e `agruparPorFaixa`. Docblock citando `12.2` (régua de cobrança) e `12.6` (tratativa de inadimplência).

- [ ] **Step 4: Fazer `AgendaVencimentos.tsx` consumir o módulo**

Trocar as funções locais pelos imports. **Nada muda visualmente** — é extração pura. Rodar `visual-empresa/painel-hub.spec.ts` para provar.

- [ ] **Step 5: Rodar e confirmar que tudo passa**

Run: `npx playwright test --project=unit tests/aging.spec.ts && npx playwright test --project=visual-empresa tests/visual-empresa/painel-hub.spec.ts`
Expected: ambos PASS.

- [ ] **Step 6: Commit**

```bash
git add app/src/lib/aging.ts app/tests/aging.spec.ts app/src/features/empresa/components/graficos/AgendaVencimentos.tsx
git commit -m "feat(empresa): lib/aging — faixas de vencimento extraídas da agenda (12.2/12.6, spec §5)"
```

---

### Task 7: As faixas em Pendências, e a edição inline (dívida 24)

**Files:**
- Create: `app/src/features/empresa/components/FaixaDeAging.tsx`
- Modify: `app/src/features/empresa/pages/PendenciasPage.tsx`
- Test: `app/tests/visual-empresa/aging-pendencias.spec.ts` (novo)

**Interfaces:**
- Consumes: `agruparPorFaixa`, `Faixa` de `app/src/lib/aging.ts` (Task 6); `ListaDeLancamentos` com a prop `edicaoInline` (assinatura já existente — ler antes de usar)
- Produces: `FaixaDeAging({ faixa }: { faixa: Faixa })` — o cabeçalho com rótulo, contagem e soma

- [ ] **Step 1: Escrever o teste visual**

Criar `app/tests/visual-empresa/aging-pendencias.spec.ts`. Mock de `transacoes` filtro-aware, no padrão de `pendencias.spec.ts`, com títulos em quatro faixas diferentes e uma data fixa.

```ts
test('as tres sub-abas agrupam por faixa, com contagem e soma no cabecalho', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-08-25T12:00:00'));
  // …mocks…
  await page.goto('/empresa/pendencias?aba=pagar');
  const faixas = page.getByRole('heading', { level: 3 });
  await expect(faixas.nth(0)).toHaveText(/Vencido há mais de 60 dias · 1 título · R\$/);
  await expect(faixas.nth(1)).toHaveText(/Vencido 1–30 dias · 2 títulos · R\$/);
  await expect(faixas.nth(2)).toHaveText(/A vencer/);
});

test('faixa sem titulo NAO aparece', async ({ page }) => {
  // mock com só um título, a vencer
  await page.goto('/empresa/pendencias?aba=receber');
  await expect(page.getByRole('heading', { level: 3, name: /Vencido/ })).toHaveCount(0);
});

test('Pendencias ganha edicao inline -- dar baixa sem trocar de aba (dívida 24)', async ({ page }) => {
  let patch: Record<string, unknown> | null = null;
  await page.route('**/rest/v1/transacoes*', async (rota) => {
    if (rota.request().method() === 'PATCH') {
      patch = rota.request().postDataJSON() as Record<string, unknown>;
      return rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    }
    return rota.fallback();
  });
  await page.goto('/empresa/pendencias?aba=pagar');
  await page.getByRole('switch', { name: /marcar como efetivada/i }).first().click();
  await expect.poll(() => patch, 'o PATCH deveria ter saído').not.toBeNull();
  expect((patch as Record<string, unknown>).efetivada).toBe(true);
});

test('trocar o mes na topbar NAO esvazia Pendencias -- pendencia e atemporal', async ({ page }) => {
  await page.goto('/empresa/pendencias?aba=pagar');
  const antes = await page.getByRole('listitem').count();
  await page.getByRole('button', { name: /mês anterior/i }).click();
  await expect(page.getByRole('listitem')).toHaveCount(antes);
});
```

O último teste é rede de contenção: o comentário de `PendenciasPage.tsx:25-28` diz que `useMesAtivo` não é consumido de propósito, e essa decisão não tem teste hoje. Ajustar o seletor do botão de mês ao que a `TopbarEmpresa` de fato expõe.

- [ ] **Step 2: Rodar e confirmar que falham**

Run: `npx playwright test --project=visual-empresa tests/visual-empresa/aging-pendencias.spec.ts`
Expected: FAIL.

- [ ] **Step 3: Escrever `FaixaDeAging.tsx`**

Cabeçalho `<h3>` com rótulo, contagem ("1 título" / "N títulos" — singular e plural corretos) e soma em `formatBRL`. Cor do rótulo por token, na mesma escala que `AgendaVencimentos` já usa: `text-negative` para as três faixas de vencido, `text-alerta` para `vence_em_5`, `text-text-muted` para `a_vencer`. Invocar a skill `frontend-design` antes de escrever.

- [ ] **Step 4: Plugar em `PendenciasPage.tsx`**

Cada sub-aba passa a mapear `agruparPorFaixa(itens, hojeBrasilISO())` e renderizar `<FaixaDeAging>` + `<ListaDeLancamentos>` por faixa. Acrescentar `edicaoInline` às três sub-abas (a prop já existe no componente; ler a assinatura e passar o mesmo objeto que `LancamentosPage` monta). Atualizar o docblock da página: as faixas atendem `12.2`/`12.6`, e a decisão de ignorar o mês ativo continua valendo e **agora tem teste**.

- [ ] **Step 5: Rodar o teste novo e o antigo de Pendências**

Run: `npx playwright test --project=visual-empresa tests/visual-empresa/aging-pendencias.spec.ts tests/visual-empresa/pendencias.spec.ts`
Expected: ambos PASS — `pendencias.spec.ts` não pode regredir.

- [ ] **Step 6: Portão da onda**

Run: `npm run lint && npm run build && npx playwright test --project=unit && npx playwright test --project=visual-empresa`
Expected: lint 0 erro · build limpo · unit ≥606 · visual-empresa ≥135.

- [ ] **Step 7: Commit**

```bash
git add app/src/features/empresa/components/FaixaDeAging.tsx app/src/features/empresa/pages/PendenciasPage.tsx app/tests/visual-empresa/aging-pendencias.spec.ts
git commit -m "feat(empresa): aging em faixas e edição inline em Pendências (12.2/12.6, dívida 24, spec §5)"
```

---

# ONDA 3 — Contas da empresa (`12.4`, `12.5`)

**Sem migration.** `contas` já é por espaço (0024) e `contas_delete` já é dono-only (`0032:518-521`). Os hooks `useContas`/`useCriarConta`/`useAtualizarConta`/`useRemoverConta` já existem e já são por espaço (`app/src/lib/hooks/useContas.ts`). Falta a tela.

### Task 8: A aba Contas — rota, navegação e a lista

**Files:**
- Create: `app/src/features/empresa/pages/ContasPage.tsx`
- Modify: `app/src/routes/paths.ts` (`empresaContas: '/empresa/contas'` e `previewEmpresaContas`)
- Modify: `app/src/routes/router.tsx`
- Modify: `app/src/features/empresa/AppShellEmpresa.tsx:58-66`
- Test: `app/tests/visual-empresa/contas-empresa.spec.ts` (novo)

**Interfaces:**
- Consumes:
  - `useContas()` → `UseQueryResult<Conta[]>` (`lib/hooks/useContas.ts:9`)
  - `useTransacoes` — para derivar o saldo
  - `CartaoConta({ conta, saldo }: SaldoConta)` (`features/carteira/components/CartaoConta.tsx:28`) — **puramente apresentacional, sem callbacks**. `SaldoConta = { conta: Conta; saldo: number }`, e `saldo` é **derivado**: `saldo_inicial + entradas − saídas`, em centavos inteiros. Cartão de crédito é caso especial dentro do componente (`fatura = Math.max(-saldo, 0)`) — não replicar isso fora dele.
- Produces: `ContasPage` (export nomeado), `paths.empresaContas`, `ContasPage` em `features/empresa/lazy.ts`

⚠️ **Não levantar a `CarteiraPage` do Pessoal.** São 423 linhas presas a `CardInvestimentos`, `EvolucaoPatrimonio`, `Reservatorio`, `GotaCriacao` e `LequeMagnetico`. Esta tela é composição nova.

- [ ] **Step 1: Ler os quatro moldes da navegação**

Uma aba nova toca **quatro** arquivos, não dois. Ler e anotar cada molde no relatório:
1. `routes/paths.ts:84-90` e `:112-113` — duas constantes por aba (a rota e a `previewEmpresa*`); o objeto é `as const`.
2. `features/empresa/lazy.ts:42-44` — o `lazy()` mora **aqui**, nunca em `router.tsx`.
3. `routes/router.tsx:496-527` — a rota protegida, dentro do bloco `{ element: <RequerModoEmpresa />, children: [...] }`; e `:392-413` — o molde completo da rota de preview, que embrulha `AppShellEmpresa` num `ContextoEspacoAtivo.Provider` com `espacoId: 'usuario-mock'`.
4. `features/empresa/AppShellEmpresa.tsx:56-68` — a lista é a **função** `itensParaNav(podeGerirPessoas)`, não um array de módulo; item no formato `{ para, rotulo, Icone }`.

- [ ] **Step 2: Escrever o teste visual**

Criar `app/tests/visual-empresa/contas-empresa.spec.ts`:

```ts
test('a aba Contas existe na navegacao e abre', async ({ page }) => {
  // …sessão + perfil + espacos…
  await page.goto('/empresa');
  await page.getByRole('link', { name: 'Contas' }).click();
  await expect(page).toHaveURL(/\/empresa\/contas$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Contas' })).toBeVisible();
});

test('a tela lista as contas do espaco e mostra o saldo de cada uma', async ({ page }) => {
  await interceptarRest(page, 'contas', [
    { id: 'c1', espaco_id: EMPRESA_ID, nome: 'Caixa', tipo: 'carteira', icone: 'wallet', cor: '#6d5efc', saldo_inicial: 0, principal: true },
    { id: 'c2', espaco_id: EMPRESA_ID, nome: 'Itaú PJ', tipo: 'corrente', icone: 'landmark', cor: '#6d5efc', saldo_inicial: 1000, principal: false },
  ]);
  await page.goto('/empresa/contas');
  await expect(page.getByText('Caixa')).toBeVisible();
  await expect(page.getByText('Itaú PJ')).toBeVisible();
});

test('o papel da aba aparece acima do titulo -- padrao Eyebrow das outras abas', async ({ page }) => {
  await page.goto('/empresa/contas');
  await expect(page.getByText(/onde o dinheiro está/i)).toBeVisible();
});
```

Ajustar as colunas do mock de `contas` ao que `types/conta.ts` de fato declara — **ler o tipo antes**, não copiar deste plano às cegas.

- [ ] **Step 3: Rodar e confirmar que falham**

Run: `npx playwright test --project=visual-empresa tests/visual-empresa/contas-empresa.spec.ts`
Expected: FAIL — rota inexistente.

- [ ] **Step 4: Invocar `frontend-design` e escrever `ContasPage.tsx`**

`<h1>Contas</h1>` mais o `Eyebrow` de página **copiado como função local** (é o padrão do projeto — ver Global Constraints), com `codigo="12.4–12.5"` e `texto="contas"`. Grade de `CartaoConta`, com o `saldo` de cada conta derivado das transações em centavos inteiros. Loading e erro por seção no padrão de `GlassCard` que `PainelPage` usa. Estado vazio honesto: a empresa sempre tem ao menos a "Caixa" do seed, então lista vazia é falha de rede, não ausência. Docblock citando `12.4` e `12.5`.

- [ ] **Step 5: Path, lazy, rotas e navegação**

`paths.ts`: `empresaContas: '/empresa/contas'` e `previewEmpresaContas: '/__preview/empresa-contas'`, cada uma com o comentário de sempre. `features/empresa/lazy.ts`: o `lazy()` da página. `router.tsx`: a rota protegida **e** a de preview (copiar o molde de `previewEmpresaPendencias`, `:392-413`). `AppShellEmpresa.tsx`: acrescentar `{ para: paths.empresaContas, rotulo: 'Contas', Icone: Landmark }` dentro de `itensParaNav`, **depois de Pendências e antes de DRE** — o dinheiro antes da apuração. Sem recorte por permissão: toda pessoa da empresa vê onde o dinheiro está.

- [ ] **Step 6: Rodar e confirmar que passam**

Run: `npx playwright test --project=visual-empresa tests/visual-empresa/contas-empresa.spec.ts tests/visual-empresa/empresa-shell-item-ativo.spec.ts tests/visual-empresa/nav-por-permissao.spec.ts`
Expected: PASS. Os dois últimos existem porque a nav mudou — **regra 1 da Fase 3**. `empresa-shell-item-ativo.spec.ts:65` é flaky conhecido sob paralelismo: se falhar, re-rodar isolado antes de reportar.

- [ ] **Step 7: Commit**

```bash
git add app/src/features/empresa/pages/ContasPage.tsx app/src/routes/paths.ts app/src/routes/router.tsx app/src/features/empresa/AppShellEmpresa.tsx app/tests/visual-empresa/contas-empresa.spec.ts
git commit -m "feat(empresa): oitava aba Contas — onde o dinheiro está (12.4/12.5, spec §6, decisão e)"
```

---

### Task 9: Criar, editar e remover conta

**Files:**
- Modify: `app/src/features/empresa/pages/ContasPage.tsx`
- Test: `app/tests/visual-empresa/contas-empresa.spec.ts`

**Interfaces:**
- Consumes:
  - `useCriarConta()` → `mutate(novo: NovaConta)` · `useAtualizarConta()` → `mutate({ id, alteracoes })` · `useRemoverConta()` → `mutate(id)` (`lib/hooks/useContas.ts:34-46`)
  - `AddContaDialog({ open, onClose, onSalvar, registroEmEdicao?, onExcluir? })` (`features/ajustes/components/AddContaDialog.tsx:22-39`) — é um dialog limpo, sem acoplamento à tela de Ajustes; dá para importar como está. Mas `ContaInput`, o tipo do `onSalvar`, mora em `features/ajustes/useAjustesData.ts:33-41` — **mover o tipo para `app/src/types/` e reexportar**, para a tela de empresa não importar de dentro de uma feature do Pessoal. O `arquivada: false` que o seam de Ajustes injeta (`useAjustesData.ts:86`) tem de ser injetado aqui também.

- [ ] **Step 1: Escrever os testes**

```ts
test('criar conta manda o espaco_id certo no corpo', async ({ page }) => {
  let corpo: Record<string, unknown> | null = null;
  await page.route('**/rest/v1/contas*', async (rota) => {
    if (rota.request().method() === 'POST') {
      corpo = rota.request().postDataJSON() as Record<string, unknown>;
      return rota.fulfill({ status: 201, contentType: 'application/json', body: '[]' });
    }
    return rota.fallback();
  });
  await page.goto('/empresa/contas');
  await page.getByRole('button', { name: /nova conta/i }).click();
  await page.getByRole('textbox', { name: /nome/i }).fill('Bradesco PJ');
  await page.getByRole('button', { name: /salvar/i }).click();
  await expect.poll(() => corpo).not.toBeNull();
  expect((corpo as Record<string, unknown>).espaco_id).toBe(EMPRESA_ID);
});

test('quem NAO e dono nao ve o botao de remover conta', async ({ page }) => {
  // mock: eu = analista, cargo escopo 'proprios'
  await page.goto('/empresa/contas');
  await expect(page.getByRole('button', { name: /remover conta/i })).toHaveCount(0);
});

test('o dono ve o remover, e ele pede confirmacao antes', async ({ page }) => {
  // mock: eu = dono
  await page.goto('/empresa/contas');
  await page.getByRole('button', { name: /remover conta Itaú PJ/i }).click();
  await expect(page.getByRole('dialog')).toContainText(/não tem volta|permanente/i);
});
```

O teste do corpo do POST é a doutrina do projeto: "a tela renderizando não é essa prova" — 21 testes ficaram verdes na Fase 4 enquanto um campo vazava para o wire.

- [ ] **Step 2: Rodar e confirmar que falham**

Run: `npx playwright test --project=visual-empresa tests/visual-empresa/contas-empresa.spec.ts -g "criar conta|remover"`
Expected: FAIL.

- [ ] **Step 3: Implementar o CRUD na tela**

Botão "Nova conta" abrindo o dialog; editar pelo cartão; remover só quando `souDono` — a policy `contas_delete` (0032) recusaria os outros, e oferecer botão a quem o RLS recusa é a dívida que a Fase 3 nomeou ("+ Novo oferecido a quem o RLS recusa"). `ConfirmDialog` no remover.

- [ ] **Step 4: Rodar e confirmar que passam**

Run: `npx playwright test --project=visual-empresa tests/visual-empresa/contas-empresa.spec.ts`
Expected: 6 passed.

- [ ] **Step 5: Portão da onda**

Run: `npm run lint && npm run build && npx playwright test --project=unit && npx playwright test --project=visual-empresa`
Expected: lint 0 erro · build limpo · unit ≥606 · visual-empresa ≥141.

- [ ] **Step 6: Commit**

```bash
git add app/src/features/empresa/pages/ContasPage.tsx app/tests/visual-empresa/contas-empresa.spec.ts
git commit -m "feat(empresa): CRUD de conta bancária na aba Contas, remover só do dono (spec §6)"
```

---

# ONDA 4 — O recorte por setor (dívidas 17, 18, 22)

### Task 10: ⚠️ GATE DE RISCO — provar que a RLS de `metas` vale dentro do `exists`

**Este é o risco nº 1 do spec.** O Bloco A da 0040 inteiro depende de uma coisa que **não pode ser presumida**: quando a policy de `aportes` faz `exists (select 1 from public.metas m where ...)`, o Postgres aplica as policies de `metas` a essa subquery. Se não aplicar — ou se o PGlite divergir da produção nisso —, o desenho cai.

**Files:**
- Create: `app/tests/migration-0040.spec.ts` (só o teste-prova nesta task)

**Interfaces:**
- Produces: um veredito, não código. Se **passar**, as Tasks 11-14 seguem como planejadas. Se **falhar**, PARAR e escalar ao dono: o plano B é espelhar as policies da 0038 dentro de `aportes`, o que é mais caro e reintroduz a duplicação que o desenho evitou.

- [ ] **Step 1: Escrever a prova**

Criar `app/tests/migration-0040.spec.ts` com docblock explicando que este teste é o alicerce da onda. Ele monta o cenário **sem nenhuma migration nova** — usa a 0038 como está — e cria uma policy de sonda descartável sobre `aportes`:

```ts
test('PROVA DO ALICERCE: a RLS de metas se aplica dentro de um exists na policy de aportes', async () => {
  const db = await bancoComMigrationsReais(38);
  const dono = await criarUsuario(db, { email: 'dona@acme.local' });
  const analista = await criarUsuario(db, { email: 'ana@acme.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme', false) returning id`);
  const { rows: setor } = await db.query<{ id: string }>(
    `insert into public.setores (espaco_id, nome) values ($1,'Comercial') returning id`, [esp[0].id]);
  const { rows: cargo } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1,'Analista','proprios','{lancar}') returning id`, [esp[0].id]);
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`,
    [esp[0].id, dono]);
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
     values ($1,$2,'lancador',$3,$4)`, [esp[0].id, analista, cargo[0].id, setor[0].id]);

  // Meta DO SETOR Comercial. O analista tem escopo `proprios`, entao a 0038
  // ja NAO deve deixa-lo ver esta meta -- primeiro asserimos isso.
  const { rows: meta } = await db.query<{ id: string }>(
    `insert into public.metas (espaco_id, nome, valor_alvo, setor_id)
     values ($1,'Meta Comercial',1000,$2) returning id`, [esp[0].id, setor[0].id]);
  await db.query(
    `insert into public.aportes (espaco_id, meta_id, valor, data) values ($1,$2,100,'2026-08-01')`,
    [esp[0].id, meta[0].id]);

  await comoUsuario(db, analista, async () => {
    const { rows } = await db.query(`select id from public.metas`);
    expect(rows.length, 'pre-condicao: a 0038 ja esconde a meta do setor alheio').toBe(0);
  });

  // A SONDA: policy de aportes que delega inteiramente para metas.
  await db.exec(`
    drop policy if exists aportes_select on public.aportes;
    create policy aportes_select on public.aportes
      for select to authenticated
      using (exists (select 1 from public.metas m where m.id = aportes.meta_id));
  `);

  await comoUsuario(db, analista, async () => {
    const { rows } = await db.query(`select id from public.aportes`);
    expect(rows.length, 'SE ISTO FALHAR, o Bloco A da 0040 nao se sustenta').toBe(0);
  });

  // E o dono, que VE a meta, continua vendo o aporte.
  await comoUsuario(db, dono, async () => {
    const { rows } = await db.query(`select id from public.aportes`);
    expect(rows.length).toBe(1);
  });
});
```

- [ ] **Step 2: Rodar a prova**

Run: `npx playwright test --project=unit tests/migration-0040.spec.ts -g "PROVA DO ALICERCE"`
Expected: PASS.

- [ ] **Step 3: Se FALHAR, parar e escalar**

Não improvisar plano B. Relatar ao dono: o que falhou exatamente, o que a asserção mediu, e que o plano B (espelhar as policies da 0038 dentro de `aportes`) custa mais e reintroduz duplicação. **Esperar a decisão dele.** Se passar, seguir para a Task 11.

- [ ] **Step 4: Commit da prova**

```bash
git add app/tests/migration-0040.spec.ts
git commit -m "test(db): prova de que a RLS de metas vale dentro do exists — alicerce da Onda 4 (risco nº1 do spec)"
```

---

### Task 11: Migration 0040, Blocos A e B — `aportes` herda o recorte, e o comentário da 0038 para de mentir

**Files:**
- Create: `supabase/migrations/0040_recorte_por_setor.sql` (Blocos A e B nesta task)
- Modify: `supabase/migrations/0038_metas_por_setor.sql` (**só o texto do cabeçalho** — nenhuma instrução muda)
- Modify: `app/tests/migration-0040.spec.ts`

**Interfaces:**
- Consumes: `public.espacos_meus()` (0032), as policies de `metas` da 0038
- Produces: as quatro policies `aportes_select/insert/update/delete`, recortadas por herança

⚠️ A FK `aportes_meta_fkey` é **composta** desde a 0016 (`(espaco_id, meta_id)`), então não existe aporte apontando meta de outro espaço. A perna `espaco_id in (select espacos_meus())` fica assim mesmo, como segunda barreira — o mesmo padrão que a 0037 usa.

- [ ] **Step 1: Escrever os testes das quatro operações**

Acrescentar a `app/tests/migration-0040.spec.ts` um helper `cenarioAportes(db)` que monta dono + analista de escopo `proprios` + meta do setor Comercial + um aporte nela (o mesmo setup da Task 10, extraído), e quatro testes com `bancoComMigrationsReais(40)`:

```ts
test('analista de escopo proprios NAO LE aporte de meta que ele nao ve', async () => {
  const db = await bancoComMigrationsReais(40);
  const c = await cenarioAportes(db);
  await comoUsuario(db, c.analista, async () => {
    const { rows } = await db.query(`select id from public.aportes`);
    expect(rows.length).toBe(0);
  });
});

test('analista NAO INSERE aporte em meta que ele nao ve', async () => {
  const db = await bancoComMigrationsReais(40);
  const c = await cenarioAportes(db);
  await comoUsuario(db, c.analista, async () => {
    const erro = await erroDe(() => db.query(
      `insert into public.aportes (espaco_id, meta_id, valor, data) values ($1,$2,50,'2026-08-02')`,
      [c.espaco, c.meta]));
    expect(erro.code).toBe('42501');
  });
});

test('analista NAO APAGA aporte de meta que ele nao ve -- delete cego apaga zero linhas', async () => {
  const db = await bancoComMigrationsReais(40);
  const c = await cenarioAportes(db);
  await comoUsuario(db, c.analista, async () => {
    await db.query(`delete from public.aportes where id = $1`, [c.aporte]);
  });
  // Leitura FORA de comoUsuario, como superusuario: a linha tem de continuar la.
  const { rows } = await db.query(`select id from public.aportes where id = $1`, [c.aporte]);
  expect(rows.length, 'o delete cego do analista nao pode ter pegado a linha').toBe(1);
});

test('analista NAO EDITA aporte de meta que ele nao ve', async () => {
  const db = await bancoComMigrationsReais(40);
  const c = await cenarioAportes(db);
  await comoUsuario(db, c.analista, async () => {
    await db.query(`update public.aportes set valor = 999 where id = $1`, [c.aporte]);
  });
  const { rows } = await db.query<{ valor: string }>(
    `select valor from public.aportes where id = $1`, [c.aporte]);
  expect(Number(rows[0].valor)).toBe(100);
});

test('o dono continua lendo, inserindo, editando e apagando o aporte', async () => {
  const db = await bancoComMigrationsReais(40);
  const c = await cenarioAportes(db);
  await comoUsuario(db, c.dono, async () => {
    const { rows } = await db.query(`select id from public.aportes`);
    expect(rows.length).toBe(1);
    await db.query(`update public.aportes set valor = 150 where id = $1`, [c.aporte]);
    await db.query(
      `insert into public.aportes (espaco_id, meta_id, valor, data) values ($1,$2,20,'2026-08-03')`,
      [c.espaco, c.meta]);
    await db.query(`delete from public.aportes where id = $1`, [c.aporte]);
  });
});

test('quem tem escopo SETOR do Comercial ve o aporte da meta do Comercial', async () => {
  const db = await bancoComMigrationsReais(40);
  const c = await cenarioAportes(db);
  const { rows: cg } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1,'Coordenador','setor','{lancar}') returning id`, [c.espaco]);
  const coord = await criarUsuario(db, { email: 'coord@acme.local' });
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
     values ($1,$2,'lancador',$3,$4)`, [c.espaco, coord, cg[0].id, c.setor]);
  await comoUsuario(db, coord, async () => {
    const { rows } = await db.query(`select id from public.aportes`);
    expect(rows.length).toBe(1);
  });
});

test('o comment de metas.setor_id no CATALOGO deixa de dizer "empresa inteira"', async () => {
  const db = await bancoComMigrationsReais(40);
  const { rows } = await db.query<{ d: string }>(`
    select col_description('public.metas'::regclass,
             (select attnum from pg_attribute
               where attrelid = 'public.metas'::regclass and attname = 'setor_id')) as d
  `);
  expect(rows[0].d.toLowerCase()).not.toContain('empresa inteira');
  expect(rows[0].d.toLowerCase()).toContain('diretoria');
});
```

⚠️ **Os testes de `update`/`delete` asseguram FORA de `comoUsuario` de propósito** — um `update`/`delete` barrado por RLS não levanta erro, casa zero linhas em silêncio (armadilha 5.5). Ler de volta dentro da mesma sessão do analista provaria nada, porque o SELECT dele também está barrado.

- [ ] **Step 2: Rodar e confirmar que falham**

Run: `npx playwright test --project=unit tests/migration-0040.spec.ts`
Expected: FAIL — a 0040 não existe; hoje a policy de 2024 deixa o analista fazer tudo.

- [ ] **Step 3: Escrever os Blocos A e B**

Criar `supabase/migrations/0040_recorte_por_setor.sql`. Cabeçalho ASCII explicando a decisão **c** do dono (pacote 2) e **por que** a herança é por `exists` e não por cópia da 0038.

```sql
-- === Bloco A: aportes herda o recorte da meta ================================
-- O `exists` abaixo LE public.metas, e essa leitura passa pela RLS de metas
-- (recortada por setor/escopo na 0038). Nao ha copia da regra de escopo aqui:
-- se a visibilidade de metas mudar amanha, aportes acompanha sozinho. A prova
-- de que a subquery de fato respeita a RLS de metas esta em
-- app/tests/migration-0040.spec.ts ("PROVA DO ALICERCE").
--
-- A perna `espaco_id in (espacos_meus())` fica como segunda barreira, no mesmo
-- padrao da 0037 -- a FK composta aportes_meta_fkey (0016) ja impede aporte de
-- um espaco apontar meta de outro, mas defesa em profundidade nao custa nada
-- aqui.

drop policy if exists aportes_select on public.aportes;
create policy aportes_select on public.aportes
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and exists (select 1 from public.metas m where m.id = aportes.meta_id)
  );

drop policy if exists aportes_insert on public.aportes;
create policy aportes_insert on public.aportes
  for insert to authenticated
  with check (
    espaco_id in (select public.espacos_meus())
    and exists (select 1 from public.metas m where m.id = aportes.meta_id)
  );

drop policy if exists aportes_update on public.aportes;
create policy aportes_update on public.aportes
  for update to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and exists (select 1 from public.metas m where m.id = aportes.meta_id)
  )
  with check (
    espaco_id in (select public.espacos_meus())
    and exists (select 1 from public.metas m where m.id = aportes.meta_id)
  );

drop policy if exists aportes_delete on public.aportes;
create policy aportes_delete on public.aportes
  for delete to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and exists (select 1 from public.metas m where m.id = aportes.meta_id)
  );


-- === Bloco B: o comentario de metas.setor_id para de mentir ==================
-- Duas metades, porque uma so nao resolve: o cabecalho do ARQUIVO 0038 no repo
-- (corrigido nesta mesma task) e o CATALOGO da producao, que so muda por este
-- comment on. Zero mudanca de comportamento -- decisao `c` do dono: `setor_id`
-- nulo continua restrito a dono e escopo `tudo`.
comment on column public.metas.setor_id is
  'Setor a que a meta pertence. NULO = meta da DIRETORIA: visivel so ao dono e '
  'a quem tem escopo tudo -- NAO e "meta da empresa inteira", apesar do que o '
  'cabecalho original da 0038 dizia. Comportamento inalterado desde a 0038; '
  'so o texto foi corrigido, na 0040.';
```

E corrigir o **texto** do cabeçalho de `0038_metas_por_setor.sql` (linhas ~34-40, onde diz "meta da empresa inteira"), acrescentando uma nota de que a 0040 corrigiu o catálogo. Nenhuma instrução executável da 0038 muda.

- [ ] **Step 4: Rodar e confirmar que passam**

Run: `npx playwright test --project=unit tests/migration-0040.spec.ts`
Expected: 8 passed (a prova do alicerce mais os 7 novos).

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/0040_recorte_por_setor.sql supabase/migrations/0038_metas_por_setor.sql app/tests/migration-0040.spec.ts
git commit -m "feat(db): 0040 Blocos A/B — aportes herda o recorte da meta e o comentário da 0038 para de mentir (dívidas 17 e 18, spec §7)"
```

---

### Task 12: Migration 0040, Bloco C — `categorias` ganha setor

**Files:**
- Modify: `supabase/migrations/0040_recorte_por_setor.sql`
- Create: `supabase/migrations/rollback/0040_down.sql`
- Modify: `app/tests/migration-0040.spec.ts`

**Interfaces:**
- Produces: `public.categorias.setor_id uuid` (nulo permitido) + FK composta `fk_categoria_setor` + as quatro policies recortadas

**A exceção que este bloco carrega, e que o revisor tem de entender:** em `metas`/`orcamentos`/`aportes`, `setor_id` nulo é **restrito** a dono/escopo `tudo`. Em `categorias`, nulo é **aberto na leitura** e **restrito na escrita ao dono**. Sem isso, as 7 categorias do seed de PJ (todas com setor nulo) sumiriam para todo funcionário e o app quebraria. Categoria é vocabulário compartilhado, não valor recortado — decisão registrada no §7 do spec.

- [ ] **Step 1: Escrever os testes**

```ts
test('categoria BASICA (setor nulo) e visivel a QUALQUER membro -- a excecao do bloco C', async () => {
  const db = await bancoComMigrationsReais(40);
  const c = await cenarioAportes(db);
  await db.query(
    `insert into public.categorias (espaco_id, nome, icone, cor, tipo) values ($1,'Aluguel','house','#6d5efc','despesa')`,
    [c.espaco]);
  await comoUsuario(db, c.analista, async () => {
    const { rows } = await db.query(`select id from public.categorias where nome = 'Aluguel'`);
    expect(rows.length, 'sem esta excecao as 7 do seed sumiriam para todo funcionario').toBe(1);
  });
});

test('categoria de OUTRO setor nao aparece para quem nao ve aquele setor', async () => {
  const db = await bancoComMigrationsReais(40);
  const c = await cenarioAportes(db);
  await db.query(
    `insert into public.categorias (espaco_id, nome, icone, cor, tipo, setor_id)
     values ($1,'Comissao','percent','#6d5efc','despesa',$2)`, [c.espaco, c.setor]);
  await comoUsuario(db, c.analista, async () => {
    const { rows } = await db.query(`select id from public.categorias where nome = 'Comissao'`);
    expect(rows.length).toBe(0);
  });
});

test('gerente CRIA categoria do PROPRIO setor -- decisao f do dono', async () => {
  const db = await bancoComMigrationsReais(40);
  const c = await cenarioComGerente(db);
  await comoUsuario(db, c.gerente, async () => {
    await db.query(
      `insert into public.categorias (espaco_id, nome, icone, cor, tipo, setor_id)
       values ($1,'Comissao','percent','#6d5efc','despesa',$2)`, [c.espaco, c.setor]);
  });
  const { rows } = await db.query(`select id from public.categorias where nome = 'Comissao'`);
  expect(rows.length).toBe(1);
});

test('gerente NAO cria categoria de outro setor', async () => {
  const db = await bancoComMigrationsReais(40);
  const c = await cenarioComGerente(db);
  const { rows: outro } = await db.query<{ id: string }>(
    `insert into public.setores (espaco_id, nome) values ($1,'Operacoes') returning id`, [c.espaco]);
  await comoUsuario(db, c.gerente, async () => {
    const erro = await erroDe(() => db.query(
      `insert into public.categorias (espaco_id, nome, icone, cor, tipo, setor_id)
       values ($1,'Frete','truck','#6d5efc','despesa',$2)`, [c.espaco, outro[0].id]));
    expect(erro.code).toBe('42501');
  });
});

test('gerente NAO cria nem apaga categoria BASICA -- vocabulario da empresa e do dono', async () => {
  const db = await bancoComMigrationsReais(40);
  const c = await cenarioComGerente(db);
  const { rows: basica } = await db.query<{ id: string }>(
    `insert into public.categorias (espaco_id, nome, icone, cor, tipo)
     values ($1,'Aluguel','house','#6d5efc','despesa') returning id`, [c.espaco]);
  await comoUsuario(db, c.gerente, async () => {
    const erro = await erroDe(() => db.query(
      `insert into public.categorias (espaco_id, nome, icone, cor, tipo)
       values ($1,'Nova basica','tag','#6d5efc','despesa')`, [c.espaco]));
    expect(erro.code).toBe('42501');
    await db.query(`delete from public.categorias where id = $1`, [basica[0].id]);
  });
  const { rows } = await db.query(`select id from public.categorias where id = $1`, [basica[0].id]);
  expect(rows.length, 'o delete cego do gerente nao pode ter pegado a basica').toBe(1);
});

test('apagar o SETOR devolve a categoria dele para basica, nao a destroi', async () => {
  const db = await bancoComMigrationsReais(40);
  const c = await cenarioAportes(db);
  const { rows: cat } = await db.query<{ id: string }>(
    `insert into public.categorias (espaco_id, nome, icone, cor, tipo, setor_id)
     values ($1,'Comissao','percent','#6d5efc','despesa',$2) returning id`, [c.espaco, c.setor]);
  await db.query(`delete from public.setores where id = $1`, [c.setor]);
  const { rows } = await db.query<{ setor_id: string | null }>(
    `select setor_id from public.categorias where id = $1`, [cat[0].id]);
  expect(rows.length).toBe(1);
  expect(rows[0].setor_id).toBeNull();
});

test('a FK e COMPOSTA -- categoria nao aponta setor de outra empresa', async () => {
  const db = await bancoComMigrationsReais(40);
  const c = await cenarioAportes(db);
  const { rows: outraEmp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Concorrente', false) returning id`);
  const { rows: setorAlheio } = await db.query<{ id: string }>(
    `insert into public.setores (espaco_id, nome) values ($1,'Vendas') returning id`, [outraEmp[0].id]);
  const erro = await erroDe(() => db.query(
    `insert into public.categorias (espaco_id, nome, icone, cor, tipo, setor_id)
     values ($1,'Vazamento','tag','#6d5efc','despesa',$2)`, [c.espaco, setorAlheio[0].id]));
  expect(erro.code).toBe('23503');
});

test('o rollback devolve as policies antigas e derruba a coluna', async () => {
  const db = await bancoComMigrationsReais(40);
  await db.exec(arquivoRollback('0040_down.sql'));
  const { rows } = await db.query(
    `select 1 from information_schema.columns
      where table_schema='public' and table_name='categorias' and column_name='setor_id'`);
  expect(rows.length).toBe(0);
});
```

`cenarioComGerente` é `cenarioAportes` mais um gerente com cargo de escopo `setor` no Comercial — extrair como helper no mesmo arquivo.

- [ ] **Step 2: Rodar e confirmar que falham**

Run: `npx playwright test --project=unit tests/migration-0040.spec.ts`
Expected: os 8 anteriores passam; os 8 novos falham.

- [ ] **Step 3: Escrever o Bloco C**

```sql
-- === Bloco C: categorias ganha setor =========================================
alter table public.categorias add column if not exists setor_id uuid;

comment on column public.categorias.setor_id is
  'Setor dono da categoria. NULO = categoria BASICA da empresa: TODO membro le '
  'e usa, e so o dono cria/edita/apaga. Esta e uma EXCECAO deliberada a regra '
  'de metas/orcamentos/aportes (onde nulo e restrito a dono e escopo tudo): as '
  '7 categorias do seed de PJ nascem com setor nulo, e aplicar a regra geral '
  'as tornaria invisiveis a todo funcionario, quebrando o app. Categoria e '
  'vocabulario compartilhado, nao valor recortado -- decisao do dono, 2026-08-25.';

-- FK COMPOSTA, mesma razao da 0031/0037/0038: `setor_id` sozinho deixaria uma
-- categoria da Acme apontar para um setor da concorrente, e a policy (que
-- compara setor_id contra meus_setores() sem checar o espaco do setor) passaria
-- a vazar categoria entre empresas. A FORMA DE LISTA DE COLUNAS no `on delete
-- set null` (PG15+) e obrigatoria: sem ela, apagar um setor anularia TODAS as
-- colunas da FK, `espaco_id` incluso.
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'fk_categoria_setor') then
    alter table public.categorias
      add constraint fk_categoria_setor
      foreign key (espaco_id, setor_id) references public.setores (espaco_id, id)
      on delete set null (setor_id);
  end if;
end $$;

drop policy if exists categorias_select on public.categorias;
create policy categorias_select on public.categorias
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and (
      setor_id is null                                        -- a basica, para todos
      or espaco_id in (select public.espacos_escopo_tudo())
      or setor_id in (select public.meus_setores())
    )
  );
```

As três de escrita repetem, verbatim, este predicado (o `with check` de INSERT, o par `using`/`with check` de UPDATE, o `using` de DELETE):

```sql
    espaco_id in (select public.espacos_meus())
    and (
      ( setor_id is null
        and espaco_id in (select public.espacos_meus_como_dono()) )
      or ( setor_id is not null
           and ( espaco_id in (select public.espacos_escopo_tudo())
                 or setor_id in (select public.meus_setores()) ) )
    )
```

⚠️ **Não simplificar isso para um OR plano.** A perna `espacos_escopo_tudo()` precisa ficar **dentro** do ramo `setor_id is not null`; solta, ela deixaria um não-dono de escopo `tudo` escrever categoria básica, contra a decisão do dono.

Auto-verificação ao final do arquivo: conferir que a coluna existe, que `fk_categoria_setor` existe e é composta (`array_length(conkey,1) = 2`), e que `pg_policies` tem 4 policies em `aportes` e 4 em `categorias`. E `notify pgrst, 'reload schema'`.

- [ ] **Step 4: Escrever o rollback**

`supabase/migrations/rollback/0040_down.sql`: republica as quatro policies de `aportes` na forma da 0024 (`espaco_id in (select espacos_meus())`, copiar verbatim de `0024_rechave_espacos.sql:371-388`), republica as quatro de `categorias` na forma da 0024, dropa `fk_categoria_setor` e a coluna `setor_id`, e restaura o `comment on column public.metas.setor_id` no texto antigo. Cabeçalho avisando que **apagar a coluna perde a atribuição de setor de toda categoria** — este rollback destrói dado, diferente do da 0039.

- [ ] **Step 5: Rodar a suíte da 0040 inteira**

Run: `npx playwright test --project=unit tests/migration-0040.spec.ts`
Expected: 16 passed.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/0040_recorte_por_setor.sql supabase/migrations/rollback/0040_down.sql app/tests/migration-0040.spec.ts
git commit -m "feat(db): 0040 Bloco C — categorias por setor, básicas abertas na leitura (dívida 22, spec §7, decisão f)"
```

---

### Task 13: ⚠️ GATE DO DONO — ensaio a seco e aplicação da 0040

Mesma estrutura da Task 4, com **dois avisos a mais** no pedido de autorização:

- A 0040 **altera tabela com dado em produção** (`categorias`), diferente da 0039, que só criou funções. A coluna é aditiva e nulável, e **não há backfill** — nenhum lançamento existente muda de comportamento.
- O rollback da 0040 **destrói dado** (apagar a coluna perde a atribuição de setor de toda categoria). O da 0039 não destruía nada. Dizer isso na hora de pedir, não depois.

- [ ] **Step 1: Ensaio a seco — listar as instruções e conferir contra o arquivo.** Se a contagem não bater, PARAR.
- [ ] **Step 2: Medir o estado atual em produção** — quantas categorias existem por espaço de empresa, e confirmar que todas têm `setor_id` inexistente (a coluna ainda não existe). Registrar os números; sem medida antes, não há como provar que a migration não mexeu em linha nenhuma.
- [ ] **Step 3: Parar e pedir autorização ao dono**, com a lista do ensaio a seco, os números da medição e os dois avisos acima. **Esperar o "sim" explícito.**
- [ ] **Step 4: Aplicar instrução por instrução pelo pooler**, conferindo `rowCount`, dentro de transação.
- [ ] **Step 5: Reler o catálogo** — a coluna, a FK composta (`conkey` com 2 elementos), as 8 policies, e o `col_description` novo de `metas.setor_id`. Reconferir que a contagem de categorias não mudou.
- [ ] **Step 6: Commit do registro**

```bash
git add docs/ROADMAP-EMPRESA.md
git commit -m "docs(empresa): 0040 aplicada em produção, autorizada pelo dono"
```

---

### Task 14: A gestão de categorias dentro do setor

**Files:**
- Modify: `app/src/types/categoria.ts` (`setor_id: string | null` em `Categoria`, `NovaCategoria`, `AtualizarCategoria`)
- Modify: `app/src/lib/services/categorias.ts` (o campo atravessa o CRUD)
- Create: `app/src/features/empresa/components/CategoriasDoSetor.tsx`
- Modify: `app/src/features/empresa/pages/HierarquiaPage.tsx` (a `AbaSetores` hospeda o novo componente)
- Test: `app/tests/visual-empresa/categorias-por-setor.spec.ts` (novo)

**Interfaces:**
- Consumes: `useCategorias`, `useCriarCategoria`, `useAtualizarCategoria`, `useRemoverCategoria` (`lib/hooks/useCategorias.ts` — o CRUD por espaço já existe, só falta o campo), `podeOutorgar`/`temVerbo` de `lib/permissoes.ts` (Task 5)
- Produces: `CategoriasDoSetor({ espacoId, setorId, souDono, meuSetorId })`

- [ ] **Step 1: Ler `AbaSetores` e decidir o encaixe**

`AbaSetores` é `HierarquiaPage.tsx:468-527` (o fim do arquivo). O ponto de encaixe é o `<GlassCard padding="sm">` das linhas ~501-504, hoje uma linha flat (nome do setor + `Badge "Seu setor"`): ele vira um card **expansível** com a lista de categorias daquele setor. Não é quarta sub-aba — o vínculo categoria↔setor tem de ficar óbvio pela disposição.

**Copiar a estrutura que a própria página já usa para "lista com detalhe por item":** `AbaCargos` (`:290`) + `ListaCargos` (`:381`) + `DetalheCargoSomenteLeitura` (`:442`). Não inventar outro padrão. Para o formulário de criação, reusar `CriacaoInline` (`:211-287`), que já existe e é compartilhada por cargo e setor — props `{ rotulo, aoCriar, className, renderGatilho }`, com `rotulo` em minúsculo.

⚠️ `AbaSetores` já recorta a **leitura** por conta própria: `visiveis = souDono ? todos : todos.filter(s => s.id === meuSetorId)`. Um gerente, portanto, só vê o próprio setor nesta aba — o botão "nova categoria em setor alheio" nem chega a ter onde aparecer. O teste que prova isso (Step 2, quarto caso) precisa mockar **o dono** vendo dois setores para ser significativo; com o gerente, ele passaria por acidente.

Um bloco fixo no topo da aba, **"Básicas da empresa"**, lista as de `setor_id` nulo.

- [ ] **Step 2: Escrever o teste visual**

```ts
test('cada setor lista as categorias dele, e as basicas ficam num bloco a parte', async ({ page }) => {
  await interceptarRest(page, 'setores', [{ id: 'set-com', espaco_id: EMPRESA_ID, nome: 'Comercial' }]);
  await interceptarRest(page, 'categorias', [
    { id: 'c1', espaco_id: EMPRESA_ID, nome: 'Aluguel', setor_id: null, tipo: 'despesa', icone: 'house', cor: '#6d5efc', arquivada: false },
    { id: 'c2', espaco_id: EMPRESA_ID, nome: 'Comissão', setor_id: 'set-com', tipo: 'despesa', icone: 'percent', cor: '#6d5efc', arquivada: false },
  ]);
  await page.goto('/empresa/pessoas?aba=setores');
  await expect(page.getByRole('heading', { name: /Básicas da empresa/i })).toBeVisible();
  const basicas = page.getByRole('group', { name: /Básicas da empresa/i });
  await expect(basicas.getByText('Aluguel')).toBeVisible();
  await expect(basicas.getByText('Comissão')).toHaveCount(0);
});

test('criar categoria no setor manda setor_id no corpo -- nao null', async ({ page }) => {
  let corpo: Record<string, unknown> | null = null;
  await page.route('**/rest/v1/categorias*', async (rota) => {
    if (rota.request().method() === 'POST') {
      corpo = rota.request().postDataJSON() as Record<string, unknown>;
      return rota.fulfill({ status: 201, contentType: 'application/json', body: '[]' });
    }
    return rota.fallback();
  });
  await page.goto('/empresa/pessoas?aba=setores');
  await page.getByRole('button', { name: /nova categoria em Comercial/i }).click();
  await page.getByRole('textbox', { name: /nome/i }).fill('Frete');
  await page.getByRole('button', { name: /salvar/i }).click();
  await expect.poll(() => corpo).not.toBeNull();
  expect((corpo as Record<string, unknown>).setor_id).toBe('set-com');
});

test('gerente NAO ve o botao de criar categoria BASICA', async ({ page }) => {
  // mock: eu = gerente do Comercial, escopo 'setor'
  await page.goto('/empresa/pessoas?aba=setores');
  await expect(page.getByRole('button', { name: /nova categoria básica/i })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /nova categoria em Comercial/i })).toBeVisible();
});

test('gerente nem enxerga o setor alheio -- entao nao ha onde criar categoria nele', async ({ page }) => {
  // mock: DOIS setores (Comercial, Operações), eu = gerente do Comercial.
  // `AbaSetores` ja recorta a leitura (`visiveis = souDono ? todos : ...`),
  // entao a assercao util e que Operações nao esta na tela — nao so o botao.
  await page.goto('/empresa/pessoas?aba=setores');
  await expect(page.getByText('Operações')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /nova categoria em Operações/i })).toHaveCount(0);
});

test('o DONO ve os dois setores e pode criar categoria em cada um', async ({ page }) => {
  // mock: dois setores, eu = dono. Este e o par positivo do teste acima —
  // sem ele, o anterior passaria mesmo se a aba tivesse quebrado e nao
  // renderizasse setor nenhum.
  await page.goto('/empresa/pessoas?aba=setores');
  await expect(page.getByRole('button', { name: /nova categoria em Comercial/i })).toBeVisible();
  await expect(page.getByRole('button', { name: /nova categoria em Operações/i })).toBeVisible();
  await expect(page.getByRole('button', { name: /nova categoria básica/i })).toBeVisible();
});
```

- [ ] **Step 3: Rodar e confirmar que falham**

Run: `npx playwright test --project=visual-empresa tests/visual-empresa/categorias-por-setor.spec.ts`
Expected: FAIL.

- [ ] **Step 4: Levar `setor_id` pelo tipo e pelo serviço**

`types/categoria.ts` e `lib/services/categorias.ts`. O `NovaCategoria` do lado **Pessoal** continua omitindo o campo (espaço pessoal não tem setor) — o campo é opcional na entrada e nulo por padrão, e nenhuma tela do Pessoal muda. Rodar a suíte `visual` inteira depois: `AddCategoriaDialog` é do Pessoal e a mudança de tipo o atravessa.

- [ ] **Step 4b: MEDIR o que acontece ao apagar categoria em uso — antes de expor o botão**

Risco nº 4 do spec: a decisão **f** amplia quem apaga categoria, e apagar categoria em uso mexe em lançamento existente. O docblock de `useAjustesData.ts:65-66` afirma que remover categoria deixa a transação sem categoria (`set null`) e faz **cascade em orçamentos** — isso é afirmação de documento, não medida. Provar em PGlite, num teste acrescentado a `app/tests/migration-0040.spec.ts`:

```ts
test('apagar categoria em uso: a transacao sobrevive sem categoria, e o orcamento CAI junto', async () => {
  const db = await bancoComMigrationsReais(40);
  const c = await cenarioAportes(db);
  const { rows: cat } = await db.query<{ id: string }>(
    `insert into public.categorias (espaco_id, nome, icone, cor, tipo)
     values ($1,'Aluguel','house','#6d5efc','despesa') returning id`, [c.espaco]);
  const { rows: tx } = await db.query<{ id: string }>(
    `insert into public.transacoes (espaco_id, categoria_id, valor, data, tipo, descricao)
     values ($1,$2,100,'2026-08-01','saida','Sala') returning id`, [c.espaco, cat[0].id]);
  await db.query(
    `insert into public.orcamentos (espaco_id, categoria_id, valor, mes_referencia)
     values ($1,$2,500,'2026-08-01')`, [c.espaco, cat[0].id]);

  await db.query(`delete from public.categorias where id = $1`, [cat[0].id]);

  const { rows: depois } = await db.query<{ categoria_id: string | null }>(
    `select categoria_id from public.transacoes where id = $1`, [tx[0].id]);
  expect(depois.length, 'a transacao NAO pode sumir junto com a categoria').toBe(1);
  expect(depois[0].categoria_id).toBeNull();

  const { rows: orc } = await db.query(`select id from public.orcamentos`);
  expect(orc.length, 'orcamento cai em cascade -- se isto mudar, o aviso da UI mente').toBe(0);
});
```

Ajustar as colunas de `transacoes`/`orcamentos` ao schema real antes de rodar. **Se o comportamento medido divergir do docblock, o texto do `ConfirmDialog` do Step 5 tem de descrever o que foi MEDIDO, não o que o docblock diz** — e a divergência vai no relatório da task.

- [ ] **Step 5: Invocar `frontend-design` e escrever `CategoriasDoSetor.tsx`**

Lista de categorias do setor com ícone e cor (reusar o padrão de `ListaGastos`, que já resolve isso), botão "Nova categoria em ⟨setor⟩" só quando `souDono || setorId === meuSetorId`, e o bloco "Básicas da empresa" com botão de criar **só para o dono**. Editar e remover com o mesmo recorte. Nenhum botão oferecido a quem o RLS recusa. O `ConfirmDialog` do remover diz o que o Step 4b **mediu** — não o que algum docblock afirma.

- [ ] **Step 6: Rodar e confirmar que passam**

Run: `npx playwright test --project=visual-empresa tests/visual-empresa/categorias-por-setor.spec.ts tests/visual-empresa/hierarquia-autoridade.spec.ts`
Expected: PASS.

- [ ] **Step 7: Portão da onda — inclui `visual` isolado**

Run: `npm run lint && npm run build && npx playwright test --project=unit && npx playwright test --project=visual-empresa && npx playwright test --project=visual --workers=1`
Expected: lint 0 erro · build limpo · unit ≥622 · visual-empresa ≥145 · visual 210+2 skipped. `visual` entra porque o tipo `Categoria` é compartilhado com o Pessoal.

- [ ] **Step 8: Commit**

```bash
git add app/src/types/categoria.ts app/src/lib/services/categorias.ts app/src/features/empresa/components/CategoriasDoSetor.tsx app/src/features/empresa/pages/HierarquiaPage.tsx app/tests/visual-empresa/categorias-por-setor.spec.ts
git commit -m "feat(empresa): categorias vivem dentro do setor, básicas num bloco à parte (dívida 22, spec §7)"
```

---

# ONDA 5 — Análises no modo empresa (`2.5`, `2.6`, `2.4`)

### Task 15: `lib/analisesEmpresa.ts` — a agregação por janela, pura

**Files:**
- Create: `app/src/lib/analisesEmpresa.ts`
- Create: `app/src/lib/hooks/useAnalisesEmpresa.ts`
- Test: `app/tests/analises-empresa.spec.ts`

**Interfaces:**
- Consumes: `useTransacoes` (aceita `dataInicio`/`dataFim` arbitrários — é assim que o mês corrente já funciona), `useOrcamentos`, `useSetores`, `useCategorias`
- Produces:
  ```ts
  export type Janela = 3 | 6 | 12;
  export function periodoDaJanela(janela: Janela, hojeISO: string): { dataInicio: string; dataFim: string };
  // O ponto tem de ser CONSUMÍVEL por FluxoMensal sem adaptador: o
  // `PontoFluxoMensal` de `components/charts` é `{ mes, entradas, saidas }`
  // — usar esses nomes, não `receita`/`despesa`, e só ACRESCENTAR `resultado`.
  export function serieMensal(itens: Transacao[], janela: Janela, hojeISO: string):
    { mes: string; entradas: number; saidas: number; resultado: number }[];
  export function porSetorNaJanela(itens: Transacao[], setores: Setor[]): { nome: string; total: number }[];
  export function porCategoriaNaJanela(itens: Transacao[], categorias: Categoria[]): { nome: string; total: number }[];
  export function useAnalisesEmpresa(janela: Janela): { … }  // em useAnalisesEmpresa.ts
  ```
  Todas as somas em **centavos inteiros**. `serieMensal` devolve **todos** os meses da janela, inclusive os sem movimento (zerados) — buraco na série mente sobre a tendência.

- [ ] **Step 1: Escrever os testes**

```ts
test('periodoDaJanela cobre N meses inteiros, terminando no mes corrente', () => {
  expect(periodoDaJanela(3, '2026-08-25')).toEqual({ dataInicio: '2026-06-01', dataFim: '2026-08-31' });
  expect(periodoDaJanela(12, '2026-08-25')).toEqual({ dataInicio: '2025-09-01', dataFim: '2026-08-31' });
});

test('a virada de ano nao quebra a janela', () => {
  expect(periodoDaJanela(6, '2026-02-10')).toEqual({ dataInicio: '2025-09-01', dataFim: '2026-02-28' });
});

test('serieMensal devolve TODOS os meses da janela, zerando os sem movimento', () => {
  const s = serieMensal([{ data: '2026-08-10', valor: 100, tipo: 'entrada' } as never], 3, '2026-08-25');
  expect(s.map((p) => p.mes)).toEqual(['2026-06', '2026-07', '2026-08']);
  expect(s[0].entradas).toBe(0);
  expect(s[2].entradas).toBe(100);
});

test('o ponto e consumivel por FluxoMensal sem adaptador', () => {
  const s = serieMensal([], 3, '2026-08-25');
  // PontoFluxoMensal = { mes, entradas, saidas } — se os nomes divergirem,
  // alguem vai escrever um .map() de renomeio na página, e ele vai envelhecer.
  expect(Object.keys(s[0]).sort()).toEqual(['entradas', 'mes', 'resultado', 'saidas']);
});

test('resultado = entradas menos saidas, somado em centavos', () => {
  const s = serieMensal([
    { data: '2026-08-01', valor: 0.1, tipo: 'entrada' } as never,
    { data: '2026-08-02', valor: 0.2, tipo: 'saida' } as never,
  ], 3, '2026-08-25');
  expect(s[2].resultado).toBe(-0.1); // 0.1 - 0.2 em float daria -0.09999999999999998
});
```

- [ ] **Step 2: Rodar e confirmar que falham.** Run: `npx playwright test --project=unit tests/analises-empresa.spec.ts` — FAIL, módulo não existe.

- [ ] **Step 3: Implementar `lib/analisesEmpresa.ts`** — funções puras, sem `new Date(string)` (usar o mesmo `dataLocal` que `lib/aging.ts` expõe). Docblock citando `2.5` e `2.6`.

- [ ] **Step 4: Implementar `useAnalisesEmpresa.ts`** — no padrão de `useContas.ts`: `useQuery` com `queryKeys` por espaço, `enabled: espacoId !== null`, compondo os hooks existentes. Nada de recorte de permissão no cliente: a RLS já recorta, e recodificar aqui seria a segunda fonte de verdade.

- [ ] **Step 5: Rodar e confirmar que passam.** Expected: 4 passed.

- [ ] **Step 6: Commit**

```bash
git add app/src/lib/analisesEmpresa.ts app/src/lib/hooks/useAnalisesEmpresa.ts app/tests/analises-empresa.spec.ts
git commit -m "feat(empresa): agregação por janela de 3/6/12 meses (2.5/2.6, spec §8)"
```

---

### Task 16: A aba Análises

**Files:**
- Create: `app/src/features/empresa/pages/AnalisesEmpresaPage.tsx`
- Modify: `app/src/routes/paths.ts`, `app/src/routes/router.tsx`, `app/src/features/empresa/AppShellEmpresa.tsx`
- Test: `app/tests/visual-empresa/analises-empresa.spec.ts` (novo)

**Interfaces:**
- Consumes: `useAnalisesEmpresa` (Task 15); `EstadoVazioRecorte` (`features/empresa/components/EstadoVazioRecorte.tsx`, props `{ setorNome: string | null; mensagem: string }`, `data-testid="estado-vazio-recorte"`); `useMeuVinculo`; e de `app/src/components/charts`:
  - `FluxoMensal({ data: PontoFluxoMensal[], altura?, loading?, className? })` — `PontoFluxoMensal = { mes: string; entradas: number; saidas: number }`
  - `DonutGastosPorCategoria({ data: FatiaCategoria[], total?, labelTotal?, altura?, loading? })` — `FatiaCategoria = { categoria: string; valor: number; cor? }`
  - `StatTile({ label, valor, delta?, icone?, cor?, sparkline?, balanco? })` — ⚠️ `valor` e `delta.valor` são **strings já formatadas**; quem chama aplica `formatBRL`/`formatPercent`
  - `ComparativoCategorias({ data: ComparativoCategoriaItem[], labelAtual?, labelAnterior? })` — `ComparativoCategoriaItem = { categoria: string; atual: number; anterior: number; cor? }`

⚠️ **`ComparativoCategorias` é comparação entre DOIS períodos, não ranking de um.** Para "gasto por categoria na janela" o componente certo é `DonutGastosPorCategoria` (`{ categoria, valor }`). `ComparativoCategorias` só cabe se a tela comparar a janela atual contra a anterior — se for esse o desenho, a Task 15 tem de produzir os dois períodos, e isso **não** está no escopo dela. Na dúvida, usar o donut e não inventar o segundo período.

⚠️ **Não adaptar a `AnalisesPage` do Pessoal.** São 408 linhas de indicadores de pessoa física (taxa de poupança, patrimônio, investimentos). Reusar `components/charts`, que é neutro. **Nenhum indicador de pessoa física nesta tela.**

- [ ] **Step 1: Escrever o teste visual**

```ts
test('a aba Analises existe, abre, e a janela padrao e 6 meses', async ({ page }) => {
  await page.goto('/empresa');
  await page.getByRole('link', { name: 'Análises' }).click();
  await expect(page).toHaveURL(/\/empresa\/analises$/);
  await expect(page.getByRole('button', { name: '6 meses', pressed: true })).toBeVisible();
});

test('trocar a janela repede as transacoes com o periodo novo', async ({ page }) => {
  const urls: string[] = [];
  await page.route('**/rest/v1/transacoes*', async (rota) => {
    urls.push(rota.request().url());
    return rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });
  await page.goto('/empresa/analises');
  await page.getByRole('button', { name: '12 meses' }).click();
  await expect.poll(() => urls.some((u) => u.includes('2025-'))).toBe(true);
});

test('NENHUM indicador de pessoa fisica aparece', async ({ page }) => {
  await page.goto('/empresa/analises');
  await expect(page.getByText(/taxa de poupança|patrimônio|investimento/i)).toHaveCount(0);
});

test('analista de escopo proprios ve o vazio que EXPLICA o recorte, nao um vazio mudo', async ({ page }) => {
  // mock: eu = analista do Comercial, escopo 'proprios'; transacoes devolve []
  await page.goto('/empresa/analises');
  await expect(page.getByText(/Comercial/)).toBeVisible();
  await expect(page.getByText(/você vê apenas|seu setor/i)).toBeVisible();
});
```

O último teste é o achado A2 da Fase 4 em tela nova: recorte que funciona e parece bug. `EstadoVazioRecorte` não é opcional aqui.

- [ ] **Step 2: Rodar e confirmar que falham.** Expected: FAIL — rota inexistente.

- [ ] **Step 3: Invocar `frontend-design` e escrever a página**

Seletor de janela 3/6/12 (padrão 6, `aria-pressed` no ativo). `Eyebrow` de página **copiado como função local**, `codigo="2.5–2.6"`, `texto="tendência"`. Quatro blocos, cada um em `GlassCard` com loading e erro próprios, no padrão que `PainelPage` usa:

1. Entradas × saídas × resultado por mês — `FluxoMensal`, consumindo `serieMensal` **sem adaptador** (`2.5`).
2. Orçado × realizado ao longo da janela (`2.6`) — **não** duplica a aba Orçamento, que é do mês.
3. Gasto por setor na janela — `DonutGastosPorCategoria` serve, passando o nome do setor no campo `categoria`.
4. Gasto por categoria na janela — `DonutGastosPorCategoria`, `2.4` como **proxy declarado**: o docblock diz que este app não modela "contrato" como entidade, igual ao docblock da `AnalisesPage` do Pessoal.

`EstadoVazioRecorte` quando a janela volta vazia e `vinculo?.escopo !== 'tudo'` — passar `setorNome` só quando o nome já resolveu; o componente não julga escopo, só desenha o que recebe.

- [ ] **Step 4: Path, lazy, rotas e navegação** — `empresaAnalises: '/empresa/analises'` e `previewEmpresaAnalises`, o `lazy()` em `features/empresa/lazy.ts`, as duas rotas em `router.tsx` (protegida e preview), e o item em `itensParaNav` **depois de DRE e antes de Orçamento** (apurar → analisar → planejar), ícone `LineChart`. Sem recorte por permissão. Atualizar de novo a contagem de itens nos specs de casca.

- [ ] **Step 5: Rodar os testes novos e os da nav**

Run: `npx playwright test --project=visual-empresa tests/visual-empresa/analises-empresa.spec.ts tests/visual-empresa/empresa-shell-item-ativo.spec.ts tests/visual-empresa/nav-por-permissao.spec.ts`
Expected: PASS. Se `empresa-shell-item-ativo.spec.ts:65` flakar, re-rodar isolado.

- [ ] **Step 6: Commit**

```bash
git add app/src/features/empresa/pages/AnalisesEmpresaPage.tsx app/src/routes/paths.ts app/src/routes/router.tsx app/src/features/empresa/AppShellEmpresa.tsx app/tests/visual-empresa/analises-empresa.spec.ts
git commit -m "feat(empresa): aba Análises — a única tela de empresa que não é fotografia de um mês (2.5/2.6/2.4, spec §8)"
```

---

# FECHO

### Task 17: Portão completo e fecho da fase

**Files:**
- Modify: `docs/ROADMAP-EMPRESA.md` (PARTE 2, PARTE 3, PARTE 6)
- Modify: `RETOMAR-AQUI.md`
- Modify: `docs/MAPA-DE-PROCESSOS.md` (a tabela de abas ganha Contas e Análises)

- [ ] **Step 1: Rodar o portão completo, em série, sem paralelismo**

Run: `npm run lint && npm run build && npx playwright test --project=unit && npx playwright test --project=visual-empresa && npx playwright test --project=visual --workers=1`
Expected: lint 0 erro e nenhum `jsx-a11y` · build limpo · unit ≥626 · visual-empresa ≥149 · visual 210 passed / 2 skipped / 0 failed. **Registrar as contagens reais**, não as previstas.

- [ ] **Step 2: Fechar as dívidas no ROADMAP**

PARTE 6: marcar **14, 15, 17, 18, 22, 24, 26** como resolvidas, cada uma com a task que a fechou. **Não renumerar** — documentos antigos citam por número. A dívida **16** (polimento fino da Hierarquia) segue **aberta**: esta fase mexeu na Hierarquia mas não fez o polimento que o dono pediu em 22/08; cobrar dele na próxima vez que usar a tela. A dívida **19** segue parcialmente aberta: os três caminhos de criação do lado Pessoal continuam fixando `efetivada: true`.

- [ ] **Step 3: Atualizar o mapa de processos**

A tabela de `docs/MAPA-DE-PROCESSOS.md:22-34` ganha duas linhas — Contas (`12.4`/`12.5`) e Análises (`2.5`/`2.6`/`2.4`) — e a contagem de abas passa de 7 para 9. Editar com **Python em modo binário** (o arquivo é CRLF; `sed -i` converteria o arquivo inteiro para LF em silêncio).

- [ ] **Step 4: Reescrever `RETOMAR-AQUI.md`**

Estado novo, as duas migrations aplicadas (com data e a autorização de cada uma), as contagens medidas do portão, e o que ficou aberto. É ponteiro — não duplicar conteúdo do ROADMAP.

- [ ] **Step 5: Commit**

```bash
git add docs/ROADMAP-EMPRESA.md docs/MAPA-DE-PROCESSOS.md RETOMAR-AQUI.md
git commit -m "docs: fase Empresa 5 fechada — autoridade de pessoas, aging, Contas, recorte por setor, Análises"
```

- [ ] **Step 6: PARAR. O merge é do dono.**

Não fazer push nem merge em `master`. Apresentar ao dono: as contagens do portão, as dívidas fechadas, o que ficou aberto, e pedir a decisão de merge — **`master` é auto-deploy pela Vercel, todo push publica.**

---

## Portões (resumo)

| Onda | Comando | Piso |
|---|---|---|
| 1 | `lint` + `build` + `unit` + `visual-empresa` + **`visual` isolado** | `visual` porque `SecaoMembros` é tela do Pessoal |
| 2 | `lint` + `build` + `unit` + `visual-empresa` | — |
| 3 | `lint` + `build` + `unit` + `visual-empresa` | — |
| 4 | `lint` + `build` + `unit` + `visual-empresa` + **`visual` isolado** | `visual` porque o tipo `Categoria` é compartilhado |
| 5 (fecho) | tudo, `visual --workers=1`, contagens reais registradas | — |

## Seleção de modelo por task

| Task | Modelo | Nota |
|---|---|---|
| 1-17 | sonnet | implementadores e revisores — ordem do dono, 25/08, por orçamento |
| revisão final | o mais capaz disponível | convenção da skill — branch inteira, depois da Task 17 |

## Fora do plano (não fazer sem palavra nova do dono)

Régua de cobrança completa (contraparte, histórico de tratativa, disparo automático) · os três caminhos do Pessoal que fixam `efetivada: true` · diretor de vários setores (dívida 12) · 2FA (recusa explícita) · painel de Ajustes da empresa · regerar senha provisória (dívida 3) · bottom nav mobile glass · busca server-side e export CSV · `<Mare/>` na casca de empresa · setores 4-9 do mapa · integração com CRM/ERP (dívida 21) · posicionamento (dívida 20) · rotacionar PAT e senha do Postgres e atualizar `supabase/schema.sql` (PARTE 7) · migration além da 0039 e da 0040 · push ou merge em `master`.
