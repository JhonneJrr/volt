# Comercial — carteira de clientes e funil de oportunidades (fase 1) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Abrir o setor 4 do mapa (Comercial — CRM e prospecção) com uma aba nova de duas sub-abas: a **carteira de clientes** (`4.1`) e o **funil de oportunidades** agrupado por estágio (`4.2`/`4.7`), respondendo numa linha quanto vale o pipeline em aberto.

**Architecture:** Duas tabelas novas (`public.clientes` e `public.oportunidades`, migration `0052`) ligadas por FK **composta** `(espaco_id, cliente_id) → clientes (espaco_id, id)` com `on delete restrict`, RLS no molde da `0030`/`0051` — lê qualquer membro, escreve só o dono. Toda a conta vive em funções puras em `app/src/lib/comercial.ts` (centavos inteiros; grupos vazios preservados). `lib/services/clientes.ts` e `lib/services/oportunidades.ts` são a única porta ao backend, e `lib/hooks/useComercial.ts` as envolve com `criarHooksCrud({ avisos })` — update otimista com rollback e toast. Na UI nasce a **10ª aba** (`/empresa/comercial`), com `ComercialPage` (sub-abas Clientes | Oportunidades, estado em `?aba=`), `ClientesDoEspaco.tsx`, `OportunidadesDoEspaco.tsx` e dois diálogos. `transacoes` **não é tocada**.

**Tech Stack:** Postgres 17.6 (Supabase) + PGlite para provar SQL; React 19 + TypeScript strict, TanStack Query, react-router (`useSearchParams`), Tailwind (tokens do tema empresa), Playwright (`playwright/test`, projetos `unit`, `visual-empresa`, `visual`).

**Spec:** `docs/superpowers/specs/2026-09-03-comercial-fase1-design.md` (commit `a94ce3c`) — 1072 linhas, com as decisões do `/conselho` de 03/09. **Não re-litigar** nada da §2 nem da §2.1.

> ## ⚠️ O DONO ESTAVA AUSENTE quando a spec foi escrita — e continua
>
> Toda decisão de produto deste plano está `assumida, revisar na volta do dono`
> (spec §13, formato entrevista). O plano **executa** essas decisões porque a
> alternativa é ficar parado; ele **não** as ratifica. A Tarefa 14 (fecho) é
> obrigada a escrever, no topo do `RETOMAR-AQUI.md`, uma seção **"Decisões
> tomadas sem o dono"** apontando para a §13 da spec, mais o roteiro de
> validação manual. Sem isso a fase não está fechada.

---

## Global Constraints

Valem para **todas** as tarefas. Cada tarefa herda esta seção inteira.

**Banco e migration**

- A migration é a **`0052`** (a mais alta hoje é `0051_projetos.sql`), com rollback em `supabase/migrations/rollback/0052_down.sql`.
- **Arquivo em ASCII puro** — sem acento em comentário, em `comment on` ou em qualquer literal. Defesa contra a armadilha da `0018` (acento decodificado errado virou `Alimenta<FFFD><FFFD>o` no banco). Nesta migration **não há nenhum texto acentuado a gravar** (sem seed, sem preset — doutrina da `0030:6-9`); se algum vier a ser acrescentado, vai como escape Unicode `U&'...\00E7...'`.
- **A `0052` é escrita e provada SÓ em PGlite. NENHUMA tarefa de execução deste plano aplica a `0052` em produção.** A aplicação é a Tarefa 15, que está fora da execução e só roda com autorização explícita do dono na hora.
- Grants finos **depois** de qualquer martelo, no mesmo bloco (regra do `CLAUDE.md`).
- `with check` explícito nas policies de UPDATE — blindagem, não conserto.
- `espacos_meus()` e `espacos_meus_como_dono()` já existem (`0022:181,197`, republicadas em `0032:55,68`). **Nenhuma função nova.**

**Código**

- `lib/` é a **única porta** ao backend. Componentes não importam `@supabase/supabase-js`.
- **Nenhuma checagem de permissão do lado do app.** Quem decide é o banco (princípio escrito em `services/hierarquia.ts:9-15`). O que a UI faz é **não oferecer** o que a policy recusaria — coisa diferente de autorizar.
- **Somas de dinheiro em centavos inteiros** (`Math.round(v * 100)`), como `lib/agregacao.ts:17-19`.
- `cn()` **não** usa tailwind-merge: classe da base do componente vence a que você passa.
- TypeScript strict; zero avisos novos de `jsx-a11y`.
- ⚠️ **Colisão de identificador, medida:** `Proposta`, `PropostaChat`, `PropostaArmazenada` e `TipoProposta` **já existem** e são do Consultor IA (`features/consultor/propostas.ts:12-13`, `features/consultor/types.ts`). **Nenhum identificador desta fase pode reusar esses nomes.** `proposta` é valor do enum **no banco**; o tipo TS é `EstagioOportunidade`, e não existe tipo `Proposta` nesta fase.

**Testes (política vigente do dono, 02/09 — `feedback-testes-de-fumaca-volt`)**

- **Unit nas funções puras** + **unit da migration em PGlite (4 casos)** + **UM (1) teste de fumaça de browser** para a fase inteira. Nada de simular ponteiro, arrasto, hover ou fluxo de formulário inteiro no browser.
- **Todo `expect` negativo precisa de âncora positiva na mesma prova** (`feedback-teste-verde-falso`). Um teste que só afirma ausência passa quando a tela não renderiza nada.
- Import é `from 'playwright/test'` — `@playwright/test` **não** está instalado.
- **Nunca rodar duas suítes ao mesmo tempo** (nem `npm test`, que roda as três juntas). Contenção pelo dev server já produziu 174 e 128 falsas falhas em 27/08 e uma falsa falha isolada em 28/08. **Uma suíte por vez, em foreground.**
- `| tail` mascara o exit code do Playwright. **Leia a linha `N failed`**, nunca o status.

**Textos fixos (copiar literalmente)**

| Onde | Texto |
|---|---|
| Sub-abas | `Clientes` · `Oportunidades` (default `oportunidades`) |
| Rótulo de microprocesso, painel Clientes | `codigo="4.1"` `texto="carteira de clientes"` |
| Rótulo de microprocesso, painel Oportunidades | `codigo="4.2 · 4.7"` `texto="funil comercial"` |
| Vazio, clientes | `Nenhum cliente cadastrado ainda.` |
| Vazio, clientes, complemento (só dono) | `Cadastre quem a empresa atende — é o cliente que amarra as oportunidades do funil.` |
| Vazio, oportunidades | `Nenhuma oportunidade no funil ainda.` |
| Vazio, oportunidades, complemento (só dono) | `Cadastre um negócio em aberto com o valor estimado — o funil soma o que está em jogo.` |
| Erro genérico, clientes | `Não consegui carregar os clientes agora.` |
| Erro genérico, oportunidades | `Não consegui carregar as oportunidades agora.` |
| Erro "tabela ausente", clientes | `A carteira de clientes ainda não foi publicada nesta empresa. Fale com quem cuida do sistema.` |
| Erro "tabela ausente", oportunidades | `O funil comercial ainda não foi publicado nesta empresa. Fale com quem cuida do sistema.` |
| Aviso de colisão de nome (nunca erro) | `já existe um cliente com esse nome — confira se não é o mesmo` |
| Rodapé de Clientes | `1 cliente` / `N clientes` |
| Rodapé do funil | `pipeline: R$ X em 1 oportunidade aberta` / `… em N oportunidades abertas` |
| Rótulos de estágio | `Lead` · `Qualificado` · `Proposta` · `Ganho` · `Perdido` |
| Vazio de célula | `—` |
| Botões | `Novo cliente` · `Nova oportunidade` · `Salvar cliente` · `Salvar oportunidade` · `Salvar alterações` · `Excluir cliente` · `Excluir oportunidade` · `Cancelar` |
| Toasts | `Cliente criado` · `Cliente salvo` · `Cliente apagado` · `Oportunidade criada` · `Oportunidade salva` · `Oportunidade apagada` |
| Erros de formulário | `Dê um nome ao cliente.` · `Dê um título à oportunidade.` · `Escolha o cliente desta oportunidade.` · `Valor inválido — use um número maior ou igual a zero.` |
| Tradução do `23001`/`23503` da FK | `Este cliente tem oportunidades registradas — encerre-as antes de apagar.` |

**Commits**

- Um commit por tarefa, mensagem em **pt-BR sem acento** (padrão do repo), **sem `Co-Authored-By`** e **sem nenhuma menção a IA**.
- **NENHUM `git push` neste plano.** A ordem vigente do dono é não publicar.
- **Não tocar `scratchpad/`** (aparece como `??` no `git status` e assim deve ficar).

**Degradação enquanto a `0052` não estiver em produção**

A fila de migrations locais não aplicadas passa a **DUAS** (`0051` + `0052`). O padrão já existe e se reusa, sem inventar nada:

1. `ehTabelaAusente(erro)` (extraída na Tarefa 3) reconhece `PGRST205` / `PGRST204` / `42P01`.
2. Cada painel mostra o cartão de erro com a frase de **tabela ausente** (tabela acima), `role="alert"` — feio, honesto, sem tela branca.
3. Com a query em erro, o botão de cadastro **não aparece** — nunca oferecer um insert que vai falhar.
4. A sub-aba inativa não é montada, então o erro de uma não alcança a outra.

**Pisos do portão de fecho (medidos hoje)**

| Suíte | Piso atual | Depois desta fase |
|---|---|---|
| `unit` | 857 | ≥ **868** (4 da migration `0052` + 5 das puras + 1 de `tabelaAusente` + 1 de `mensagemDoBanco`) |
| `visual-empresa` | 495 (494 + `projetos.spec.ts`) | **496** (o smoke novo) |
| `visual` | 218 + 2 skip | **218 + 2 skip** (só o número de itens de `empresa-shell.spec.ts` muda, não a contagem de testes) |

**Falha conhecida, pré-existente, NÃO é regressão:** `visual-empresa/eixo-saida-entrada.spec.ts:155` cai em strict-mode violation (dois links homônimos). Já registrada como dívida; não conserte aqui e não a conte como regressão.

**Flake conhecido:** `visual/mare.spec.ts` depende de `waitForTimeout` fixo e falha sob CPU disputada. **Re-rode isolada antes de investigar.**

---

## Direção de design (frontend-design — REQUIRED SUB-SKILL nas Tarefas 7, 8 e 10)

O Volt Empresa **já tem** uma direção estética aprovada pelo dono: dashboard de terminal financeiro, tema claro, roxo do Volt. Esta fase **não abre** essa decisão; encaixa-se nela.

- **Cor:** só tokens existentes — `bg-surface`, `bg-surface-sunken`, `border-border-glass`, `text-text-primary` / `text-text-secondary` / `text-text-muted`, `text-positive`, `text-negative`, `accent-strong`. **Nenhum hex novo, nenhum token novo.**
- **Sem cor categórica por estágio.** É a dívida 53, que o dono confirmou em 02/09 que fica: a paleta categórica de setor já colide com a semântica de dinheiro ("Vendas" no índice 7 sai VERMELHO). **Estágio ganha peso tipográfico e ORDEM, nunca cor.** A única cor semântica é `text-positive`/`text-negative`, e só sobre dinheiro de verdade.
- **Tipo:** número **sempre** em `font-dado` + `num` (tabular), alinhado à direita. Rótulo de coluna, eyebrow e cabeçalho de grupo em `text-[9.5px] font-semibold tracking-[0.16em] uppercase text-text-muted` — o vocabulário de `RotuloDeMicroprocesso`.
- **Layout:** tabela de verdade (`<table>` com `<caption class="sr-only">`) dentro de `GlassCard padding="none" className="overflow-x-auto"`, `min-w-[720px]`, `<tfoot>` separado por hairline. Casco reusado de `ProjetosDoEspaco.tsx:104-296`.
- **A ousadia fica em UM lugar só: o aviso de colisão de nome** no `AddClienteDialog` (Tarefa 7). Ele aparece **abaixo do campo, em tom de aviso, e o botão de salvar continua habilitado** — é a diferença entre um sistema que ajuda e um que manda. Todo o resto (tabelas, grupos, rodapés, barra de sub-abas) é quieto de propósito.
- **Movimento:** só a transição do painel de sub-aba (fade curto + `translate-y-1`), com `motion-reduce:transition-none`, no idioma que `Eclusa.tsx:96` / `Mar.tsx:136` já usam. Nada de biblioteca de animação.
- **Piso de qualidade, sem anunciar:** foco visível (`focus-visible:outline-2 focus-visible:outline-accent`), alvo de toque `min-h-11` nas abas, tabela rolável no mobile, `prefers-reduced-motion` respeitado.
- ⚠️ A cor de `RotuloDeMicroprocesso` é `text-text-muted` e **não muda**: `contraste-tokens.spec.ts` mede este componente sobre `bg-base` exigindo 4,5:1.

---

### Task 1: Migration `0052` — `clientes`, `oportunidades`, FK composta, RLS e grants (SÓ em PGlite)

**Files:**
- Create: `supabase/migrations/0052_comercial.sql`
- Create: `supabase/migrations/rollback/0052_down.sql`
- Test: `app/tests/migration-0052.spec.ts`

**Interfaces:**
- Produces: enum `public.estagio_oportunidade` (`lead`, `qualificado`, `proposta`, `ganho`, `perdido`, **nesta ordem**); tabela `public.clientes` (`id, espaco_id, nome, email, telefone, observacoes, criado_em`); tabela `public.oportunidades` (`id, espaco_id, cliente_id, titulo, estagio, valor_estimado, data_prevista, data_fechamento, responsavel_id, observacoes, motivo_perda, criado_em`); constraint `fk_oportunidade_cliente` (composta, `on delete restrict`); índices `uq_clientes_espaco_id`, `idx_clientes_nome_por_espaco`, `uq_oportunidades_espaco_id`, `idx_oportunidades_espaco_estagio`, `idx_oportunidades_cliente`; **oito** policies (`clientes_select|insert|update|delete`, `oportunidades_select|insert|update|delete`).

⚠️ **Esta tarefa NÃO toca produção.** Ela cria arquivos e os prova em PGlite. A aplicação é a Tarefa 15, fora da execução.

⚠️ **O caso 4 DEVE nascer vermelho por falta da FK.** Os Steps 3 e 4 existem só para isso: a migration é escrita **primeiro sem** o bloco `fk_oportunidade_cliente`, o teste roda e o caso 4 falha, e **só então** a FK entra. É a única forma de provar que o `23001` vem da FK que esta fase criou. Pular o Step 4 invalida a prova.

- [ ] **Step 1: Escrever o teste que falha**

```ts
// app/tests/migration-0052.spec.ts
import { expect, test } from 'playwright/test';
import type { PGlite } from '@electric-sql/pglite';
import {
  bancoComMigrationsReais,
  comoUsuario,
  criarUsuario,
  erroDe,
} from './helpers/pglite-rls';

/**
 * As tabelas `clientes` e `oportunidades` (migration 0052, fase 1 de Comercial
 * -- setor 4 do mapa, microprocessos `4.1` captacao de leads, `4.2`
 * qualificacao, `4.5` (valor da proposta) e `4.7` registro de ganho ou perda).
 *
 * QUATRO provas de COMPORTAMENTO sob o papel `authenticated`, porque a policy e
 * o UNICO lugar desta fase onde um erro nao aparece na tela: a UI so mostra ou
 * esconde botao, quem recusa de verdade e o banco.
 *
 * Molde enxuto de `migration-0051.spec.ts`. Ler: qualquer membro do espaco.
 * Escrever: so o dono -- a decisao da 0030:108-114 para `setores`/`cargos`,
 * repetida pela 0051 para `projetos`.
 *
 * ⚠️ O QUE ESTE ARQUIVO NAO PROVA, de proposito (divida 69, corte do dono em
 * 03/09, mantido aqui): isolamento entre espacos, cascade de `espacos` e o
 * `rollback/0052_down.sql`. Nao suponha cobertura que nao existe.
 */

async function espacoComDonoEMembro(db: PGlite) {
  const dono = await criarUsuario(db, { email: `dona-${Date.now()}-${Math.random()}@com052.local` });
  const membro = await criarUsuario(db, { email: `membro-${Date.now()}-${Math.random()}@com052.local` });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme 052', false) returning id`,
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

/** Cria um cliente e uma oportunidade dele, como o dono. Devolve os dois ids. */
async function carteiraDoDono(db: PGlite, dono: string, espaco: string) {
  return comoUsuario(db, dono, async () => {
    const { rows: c } = await db.query<{ id: string }>(
      `insert into public.clientes (espaco_id, nome, email) values ($1, 'Padaria Central', 'contato@padaria.local') returning id`,
      [espaco],
    );
    const { rows: o } = await db.query<{ id: string }>(
      `insert into public.oportunidades (espaco_id, cliente_id, titulo, valor_estimado)
       values ($1, $2, 'Fornecimento mensal', 15000.00) returning id`,
      [espaco, c[0].id],
    );
    return { clienteId: c[0].id, oportunidadeId: o[0].id };
  });
}

async function contar(db: PGlite, tabela: 'clientes' | 'oportunidades', espaco: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.${tabela} where espaco_id = $1`,
    [espaco],
  );
  return rows[0].n;
}

test('membro comum do mesmo espaco LE o cliente e a oportunidade do dono', async () => {
  const db = await bancoComMigrationsReais(52);
  const c = await espacoComDonoEMembro(db);
  await carteiraDoDono(db, c.dono, c.espaco);

  await comoUsuario(db, c.membro, async () => {
    const { rows: clientes } = await db.query<{ nome: string }>(`select nome from public.clientes`);
    expect(clientes).toHaveLength(1);
    expect(clientes[0].nome).toBe('Padaria Central');

    const { rows: oport } = await db.query<{ titulo: string; estagio: string }>(
      `select titulo, estagio from public.oportunidades`,
    );
    expect(oport).toHaveLength(1);
    expect(oport[0].titulo).toBe('Fornecimento mensal');
    // `default 'lead'` -- o negocio nasce no topo do funil.
    expect(oport[0].estagio).toBe('lead');
  });
});

test('dono cria, edita e apaga os dois -- e os CHECKs barram o lixo', async () => {
  const db = await bancoComMigrationsReais(52);
  const c = await espacoComDonoEMembro(db);
  const ids = await carteiraDoDono(db, c.dono, c.espaco);

  await comoUsuario(db, c.dono, async () => {
    // Ancora positiva: o caminho normal edita.
    await db.query(
      `update public.oportunidades set estagio = 'ganho', data_fechamento = '2026-09-30' where id = $1`,
      [ids.oportunidadeId],
    );
    const { rows } = await db.query<{ estagio: string; data_fechamento: string }>(
      `select estagio, data_fechamento::text from public.oportunidades where id = $1`,
      [ids.oportunidadeId],
    );
    expect(rows[0].estagio).toBe('ganho');
    // NAO ha check acoplando estagio a data_fechamento (spec 4.3): quem
    // preenche e a UI. Este expect prova que o banco ACEITOU a combinacao.
    expect(rows[0].data_fechamento).toBe('2026-09-30');

    // Nome so de espaco: 23514 (clientes_nome_nao_vazio).
    const nomeVazio = await erroDe(() =>
      db.query(`insert into public.clientes (espaco_id, nome) values ($1, '   ')`, [c.espaco]),
    );
    expect(nomeVazio.code).toBe('23514');

    // Titulo so de espaco: 23514 (oportunidades_titulo_nao_vazio).
    const tituloVazio = await erroDe(() =>
      db.query(
        `insert into public.oportunidades (espaco_id, cliente_id, titulo) values ($1, $2, '  ')`,
        [c.espaco, ids.clienteId],
      ),
    );
    expect(tituloVazio.code).toBe('23514');

    // Em numeric, `NaN >= 0` e VERDADEIRO -- o check de faixa sozinho nao
    // barra NaN. Quem barra e o oportunidades_valor_nao_nan (mesma rede que a
    // 0017 pos em `metas` e a 0051 em `projetos`).
    const nan = await erroDe(() =>
      db.query(
        `insert into public.oportunidades (espaco_id, cliente_id, titulo, valor_estimado)
         values ($1, $2, 'NaN', 'NaN'::numeric)`,
        [c.espaco, ids.clienteId],
      ),
    );
    expect(nan.code).toBe('23514');

    // A ORDEM importa por causa do `restrict`: oportunidade ANTES do cliente.
    // O caso 4 prova a ordem inversa.
    await db.query(`delete from public.oportunidades where id = $1`, [ids.oportunidadeId]);
    await db.query(`delete from public.clientes where id = $1`, [ids.clienteId]);
  });

  // O lixo nao entrou; o bom entrou e depois saiu.
  expect(await contar(db, 'clientes', c.espaco)).toBe(0);
  expect(await contar(db, 'oportunidades', c.espaco)).toBe(0);
});

test('membro comum nao escreve em nenhuma das duas -- 42501, e o dono continua escrevendo', async () => {
  const db = await bancoComMigrationsReais(52);
  const c = await espacoComDonoEMembro(db);
  const ids = await carteiraDoDono(db, c.dono, c.espaco);

  await comoUsuario(db, c.membro, async () => {
    const insert = await erroDe(() =>
      db.query(`insert into public.clientes (espaco_id, nome) values ($1, 'Do membro')`, [c.espaco]),
    );
    expect(insert.code).toBe('42501');

    // UPDATE recusado pela policy nao levanta 42501 no Postgres -- ele afeta
    // ZERO linhas em silencio (a policy filtra a linha do USING). A prova
    // honesta e a contagem de linhas afetadas, com a leitura confirmando que o
    // dado NAO mudou.
    const upd = await db.query(`update public.oportunidades set titulo = 'sequestrado' where id = $1`, [
      ids.oportunidadeId,
    ]);
    expect(upd.affectedRows).toBe(0);

    const del = await db.query(`delete from public.clientes where id = $1`, [ids.clienteId]);
    expect(del.affectedRows).toBe(0);
  });

  // Ancora positiva na MESMA prova: a policy recusa o MEMBRO, nao a tabela
  // toda -- o dono edita e apaga sem problema.
  await comoUsuario(db, c.dono, async () => {
    const upd = await db.query(`update public.oportunidades set titulo = 'Fornecimento anual' where id = $1`, [
      ids.oportunidadeId,
    ]);
    expect(upd.affectedRows).toBe(1);
  });
  const { rows } = await db.query<{ titulo: string }>(
    `select titulo from public.oportunidades where id = $1`,
    [ids.oportunidadeId],
  );
  expect(rows[0].titulo).toBe('Fornecimento anual');
  expect(await contar(db, 'clientes', c.espaco)).toBe(1);
});

test('apagar cliente com oportunidade viva devolve 23001 -- e sucede depois que ela sai', async () => {
  const db = await bancoComMigrationsReais(52);
  const c = await espacoComDonoEMembro(db);
  const ids = await carteiraDoDono(db, c.dono, c.espaco);

  await comoUsuario(db, c.dono, async () => {
    // 🔴 O CODIGO E `23001` (restrict_violation), NAO `23503`. `23503` e
    // `foreign_key_violation`, o que um NO ACTION postergado da; RESTRICT
    // imediato levanta restrict_violation. A 0049:25 afirma `23503` para
    // `restrict`, e aquela linha descreve o cenario dela (FKs preexistentes),
    // nao este. Medido em PGlite pelo conselho de 03/09.
    const barrado = await erroDe(() =>
      db.query(`delete from public.clientes where id = $1`, [ids.clienteId]),
    );
    expect(barrado.code).toBe('23001');
    // A mensagem carrega o NOME da constraint -- e disso que `mensagemDoBanco`
    // depende para nao traduzir o 23503 de outra FK (Tarefa 4).
    expect(barrado.message).toContain('fk_oportunidade_cliente');

    // Ancora positiva: tirada a oportunidade, o MESMO delete sucede. Sem isto,
    // um banco que recusasse todo delete passaria no expect acima.
    await db.query(`delete from public.oportunidades where id = $1`, [ids.oportunidadeId]);
    await db.query(`delete from public.clientes where id = $1`, [ids.clienteId]);
  });

  expect(await contar(db, 'clientes', c.espaco)).toBe(0);
});
```

- [ ] **Step 2: Rodar e ver falhar**

```
cd app && npx playwright test --project=unit tests/migration-0052.spec.ts
```
Esperado: **4 failed** — `relation "public.clientes" does not exist` (42P01) nos quatro.

- [ ] **Step 3: Escrever a migration SEM a FK composta (o RED do caso 4)**

Escreva `supabase/migrations/0052_comercial.sql` com **todo** o conteúdo abaixo **EXCETO o bloco `fk_oportunidade_cliente`**, que fica para o Step 4.

```sql
-- supabase/migrations/0052_comercial.sql
-- ============================================================================
-- 0052 -- COMERCIAL (fase 1): carteira de clientes + funil de oportunidades
--
-- Abre o setor 4 do mapa de processos (Comercial -- CRM e prospeccao), que nao
-- tinha cobertura nenhuma: um grep por cliente/lead/oportunidade em
-- `supabase/` inteiro devolvia UM match, e era prosa num README.
-- Microprocessos `4.1` captacao de leads, `4.2` qualificacao, `4.5` (so o
-- VALOR da proposta) e `4.7` registro de ganho ou perda. Spec:
-- docs/superpowers/specs/2026-09-03-comercial-fase1-design.md
--
-- ⚠️ TRES AVISOS QUE PRECISAM ESTAR AQUI, e nao em documento a parte:
--
-- 1. CADASTRO PROVISORIO. `clientes` da fase 1 e o minimo para o funil.
--    `endereco`/`municipio`, que `10.4` (emissao da fatura) e `11.4` (emissao
--    da NFS-e) vao exigir, chegam por ALTER TABLE + retrabalho de tela. O
--    cadastro DEFINITIVO e o `5.5` do mapa. Isto e escolha, nao esquecimento.
--
-- 2. `documento` (CPF/CNPJ) FICOU DE FORA DE PROPOSITO. Sob RLS le-todos-do-
--    espaco, o CPF de um cliente PESSOA FISICA ficaria legivel por todo membro.
--    RLS e por LINHA, nao por coluna -- a mesma regra que obrigou a RPC
--    `security definer` `membros_do_espaco` a nao vazar CPF junto com o nome.
--    Volta na fase 2, junto com mascaramento e unique parcial.
--
-- 3. FUNIL TRANSVERSAL. Nao ha `setor_id` aqui: um funcionario de escopo
--    `setor` ve TODAS as oportunidades da empresa, com valores. E desenho, nao
--    vazamento -- a linha inteira pode ser lida e nao ha dado pessoal nela (ver
--    o aviso 2). Consequencia assumida por escrito.
--
-- ARQUIVO EM ASCII PURO, sem acento em lugar nenhum -- inclusive nos
-- `comment on`. Ver a armadilha da 0018 no CLAUDE.md. Nao ha texto acentuado a
-- gravar nesta migration (sem seed, sem preset -- doutrina da 0030:6-9).
--
-- Molde bloco a bloco: 0030_setores_e_cargos.sql, com os aprendizados da 0051.
-- PG 17.6 (Supabase). Idempotente (`if not exists` / `drop policy if exists`).
-- ============================================================================


-- === Bloco A: o enum ========================================================
-- CREATE TYPE novo + uso na MESMA transacao e PERMITIDO: a 0030 cria
-- `escopo_cargo` em :41 e usa em :80, mesmo arquivo. O 55P04 (ver o cabecalho
-- da 0042:4-10) e sobre ALTER TYPE ADD VALUE em enum EXISTENTE. Logo: UMA
-- migration, nao duas.
--
-- ⚠️ A ORDEM DOS VALORES E CONTRATO DE APRESENTACAO. `agruparPorEstagio`
-- (app/src/lib/comercial.ts) ordena por ela e a UI nao guarda uma segunda
-- lista. Acrescentar valor NO MEIO depois exigiria
-- `alter type ... add value ... before` -- e ai sim vale o 55P04, em migration
-- propria.
--
-- Os cinco nomes saem literalmente do mapa (docs/MAPA-DE-PROCESSOS.md:58).
do $$ begin
  create type public.estagio_oportunidade as enum
    ('lead', 'qualificado', 'proposta', 'ganho', 'perdido');
exception when duplicate_object then null;
end $$;


-- === Bloco B: clientes ======================================================
-- SEM `atualizado_em`: o gatilho `set_atualizado_em` e aplicado por uma LISTA
--   FIXA de tabelas (schema.sql:449) que nao inclui tabelas novas -- uma coluna
--   `atualizado_em` sem gatilho e uma coluna que MENTE. Mesma escolha de
--   `setores`/`cargos` (0030) e `projetos` (0051).
-- `on delete cascade` no espaco_id: apagar a empresa leva a carteira, como em
--   `setores` (0030:57) e `projetos` (0051:40).
-- `observacoes` absorve o `4.3` (diagnostico do cliente) em texto livre. Um
--   diagnostico estruturado e entidade propria com forma que ninguem sabe
--   ainda; texto livre registra a maior parte do valor a uma fracao do custo.
create table if not exists public.clientes (
  id          uuid        primary key default gen_random_uuid(),
  espaco_id   uuid        not null references public.espacos (id) on delete cascade,
  nome        text        not null,
  email       text,
  telefone    text,
  observacoes text,
  criado_em   timestamptz not null default now(),
  constraint clientes_nome_nao_vazio check (length(btrim(nome)) > 0)
);

comment on table public.clientes is
  'Carteira de clientes da empresa (setor 4 do mapa, microprocesso 4.1). Cadastro PROVISORIO: sem documento, sem endereco -- ver o cabecalho do arquivo.';
comment on column public.clientes.observacoes is
  'Diagnostico do cliente (4.3) em texto livre. Estruturar isso e fase 2.';

-- NAO e unico (decisao do conselho, 03/09): duas "Padaria Central" reais
-- coexistem, e um unique transformaria um fato do mundo em erro sem conserto
-- pelo produto. A colisao vira AVISO na UI, nunca bloqueio. `lower(nome)`
-- porque quem consulta este indice e a busca da tela e o aviso de colisao --
-- os dois comparam sem caixa.
create index if not exists idx_clientes_nome_por_espaco
  on public.clientes (espaco_id, lower(nome));

-- ALVO REAL da FK composta do Bloco C (nao especulativo), e alvo futuro de
-- `transacoes.cliente_id` (fase 2). Padrao de propriedade da Fase 19;
-- precedente literal 0030:71-72.
create unique index if not exists uq_clientes_espaco_id
  on public.clientes (espaco_id, id);


-- === Bloco C: oportunidades =================================================
-- `titulo` NAO e unico: oportunidade e EVENTO NO TEMPO -- "Renovacao Acme"
--   existe em 2026 e em 2027. Mesmo raciocinio que recusou unicidade em
--   `projetos`.
-- `data_fechamento` existe e NAO ha check acoplando-a a `estagio`: o idioma de
--   UPDATE parcial deste repo grava CAMPO A CAMPO, entao um update que so move
--   `estagio` para 'ganho' violaria o check e devolveria 23514 na cara do
--   usuario. A UI preenche a data; o banco nao policia a combinacao.
-- `valor_estimado numeric(14,2) not null default 0`: mesmo tipo de
--   `orcamentos.limite` e `metas.valor_alvo` (schema.sql:242,257) e de
--   `projetos.valor_investido` (0051:42). Dinheiro nunca em float. O default 0
--   deixa cadastrar o lead antes de saber o valor.
-- `motivo_perda` e TEXTO LIVRE: motivos reais variam por ramo, e um enum errado
--   forca o usuario a escolher a opcao menos falsa -- dado pior que nenhum.
create table if not exists public.oportunidades (
  id              uuid          primary key default gen_random_uuid(),
  espaco_id       uuid          not null references public.espacos (id) on delete cascade,
  cliente_id      uuid          not null,
  titulo          text          not null,
  estagio         public.estagio_oportunidade not null default 'lead',
  valor_estimado  numeric(14,2) not null default 0 check (valor_estimado >= 0),
  data_prevista   date,
  data_fechamento date,
  responsavel_id  uuid,
  observacoes     text,
  motivo_perda    text,
  criado_em       timestamptz   not null default now(),
  constraint oportunidades_titulo_nao_vazio check (length(btrim(titulo)) > 0),
  -- Em numeric, `NaN >= 0` e VERDADEIRO: o check de faixa sozinho nao barra
  -- NaN. Mesma rede que a 0017 pos em `metas` (schema.sql:270, NOT VALID la
  -- porque veio sobre dado legado) e a 0051 em `projetos` (0051:51-52).
  constraint oportunidades_valor_nao_nan check (valor_estimado <> 'NaN'::numeric)
);

comment on table public.oportunidades is
  'Funil comercial (setor 4 do mapa, microprocessos 4.2 e 4.7; 4.4/4.5/4.6 cobertos em parte por observacoes e valor_estimado). Transversal ao espaco: sem setor_id, de proposito.';
comment on column public.oportunidades.responsavel_id is
  'Metadado de negocio. NAO entra em policy nenhuma -- molde literal de metas.responsavel_id (0038:61-71).';
comment on column public.oportunidades.data_fechamento is
  'Preenchida pela UI quando o estagio vira ganho ou perdido. O banco NAO policia a combinacao -- ver o comentario do Bloco C.';

-- NUNCA cascade: apagar a conta do vendedor nao pode apagar o negocio da
-- empresa. Sem FK composta: `auth.users` nao tem `espaco_id` para casar --
-- mesmo padrao de `transacoes.criado_por` (0023) e `metas.responsavel_id`
-- (0038:131-136).
do $$ begin
  alter table public.oportunidades
    add constraint fk_oportunidade_responsavel
    foreign key (responsavel_id) references auth.users (id) on delete set null;
exception when duplicate_object then null;
end $$;

-- Alvo da FK COMPOSTA da fase 2 (`oportunidade_eventos.oportunidade_id`). NAO
-- serve a nada nesta fase -- entra agora porque custa uma linha e poupa uma
-- migration inteira depois. Precedente literal: 0030:71-72 (para a 0031) e
-- 0051:74-75 (para a fase 2 de Projetos).
create unique index if not exists uq_oportunidades_espaco_id
  on public.oportunidades (espaco_id, id);

-- A lista AGRUPA por estagio.
create index if not exists idx_oportunidades_espaco_estagio
  on public.oportunidades (espaco_id, estagio);

-- Este indice serve a MANUTENCAO DA FK do Bloco C1: sem ele, cada
-- `delete from clientes` varre `oportunidades` inteira para checar o RESTRICT.
-- Mesmo raciocinio de 0031:105-111 -- e, como la, NAO e para a policy.
create index if not exists idx_oportunidades_cliente
  on public.oportunidades (espaco_id, cliente_id);


-- === Bloco D: RLS ===========================================================
-- LER: qualquer membro do espaco. ESCREVER: so o dono. E literalmente o que a
-- 0030:108-114 decidiu para `setores`/`cargos` e o que a 0051:83-85 repetiu
-- para `projetos`, pelo mesmo motivo pratico: a tela precisa listar para todo
-- mundo, mas o cadastro e do dono.
--
-- POR QUE NAO UM VERBO `gerir_comercial`: (1) aqui o 55P04 SE APLICA -- seria
-- `alter type ... add value` num enum EXISTENTE (`permissao_cargo`), e o
-- cabecalho da 0042:4-10 exige que esses fiquem sozinhos numa migration
-- anterior as policies que os consomem; (2) `permissoes.spec.ts:246-257`
-- reprova verbo sem ponto de aplicacao, e `MOTOR_PENDENTE` esta hoje VAZIA --
-- reabri-la para uma tela de cadastro e regressao de processo (doutrina da
-- 0030:11-16, "checkbox que nao governa nada e promessa falsa"); (3) abrir a
-- escrita depois e UMA migration reescrevendo tres policies; tirar valor de
-- enum e que e caro.
--
-- ⚠️ RISCO ASSUMIDO, MAIOR AQUI QUE EM PROJETOS: um projeto o dono cadastra uma
-- vez por trimestre; uma OPORTUNIDADE um vendedor mexe TODO DIA. Se o Volt for
-- vendido a uma empresa com equipe comercial de verdade, "so o dono edita" e
-- inviavel na semana 1. E a decisao com maior chance de o dono reverter.
alter table public.clientes      enable row level security;
alter table public.oportunidades enable row level security;

drop policy if exists clientes_select on public.clientes;
create policy clientes_select on public.clientes
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));

drop policy if exists clientes_insert on public.clientes;
create policy clientes_insert on public.clientes
  for insert to authenticated
  with check (espaco_id in (select public.espacos_meus_como_dono()));

-- USING e WITH CHECK explicitos: o Postgres ja aplicaria o USING a linha nova
-- se o WITH CHECK fosse omitido -- escrever os dois e BLINDAGEM para quando o
-- USING mudar, nao conserto. Ver o CLAUDE.md.
drop policy if exists clientes_update on public.clientes;
create policy clientes_update on public.clientes
  for update to authenticated
  using      (espaco_id in (select public.espacos_meus_como_dono()))
  with check (espaco_id in (select public.espacos_meus_como_dono()));

drop policy if exists clientes_delete on public.clientes;
create policy clientes_delete on public.clientes
  for delete to authenticated
  using (espaco_id in (select public.espacos_meus_como_dono()));

drop policy if exists oportunidades_select on public.oportunidades;
create policy oportunidades_select on public.oportunidades
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));

drop policy if exists oportunidades_insert on public.oportunidades;
create policy oportunidades_insert on public.oportunidades
  for insert to authenticated
  with check (espaco_id in (select public.espacos_meus_como_dono()));

drop policy if exists oportunidades_update on public.oportunidades;
create policy oportunidades_update on public.oportunidades
  for update to authenticated
  using      (espaco_id in (select public.espacos_meus_como_dono()))
  with check (espaco_id in (select public.espacos_meus_como_dono()));

drop policy if exists oportunidades_delete on public.oportunidades;
create policy oportunidades_delete on public.oportunidades
  for delete to authenticated
  using (espaco_id in (select public.espacos_meus_como_dono()));


-- === Bloco E: grants, e eles vao DEPOIS de qualquer martelo =================
-- A 0016 fez `grant ... on all tables ... to authenticated`. Qualquer
-- reexecucao dela (ou do bloco de grants do schema.sql) desfaz revoke feito
-- antes. Regra do CLAUDE.md: grant fino sempre DEPOIS do martelo, no mesmo
-- bloco. Aqui nao ha revoke de coluna -- quem recorta e a RLS do Bloco D.
grant select, insert, update, delete on public.clientes      to authenticated;
grant select, insert, update, delete on public.oportunidades to authenticated;
revoke all on public.clientes      from anon;
revoke all on public.oportunidades from anon;
```

E o rollback, que existe **por convenção do diretório** e **não é provado por teste nesta fase**:

```sql
-- supabase/migrations/rollback/0052_down.sql
-- ============================================================================
-- ROLLBACK DA 0052 -- ESTE ARQUIVO NAO E UMA MIGRATION.
--
-- Desfaz a 0052 DERRUBANDO `public.oportunidades` e `public.clientes`. E
-- DESTRUTIVO: toda a carteira e todo o funil somem junto, e nao ha copia em
-- lugar nenhum (a fase 1 nao escreve nada em `transacoes`). So rode isto se a
-- aba Comercial tiver sido revertida junto e o dono tiver dito, naquela
-- conversa, que os dados podem ir.
--
-- A ORDEM IMPORTA: `oportunidades` primeiro, porque a FK composta
-- `fk_oportunidade_cliente` e `on delete restrict` -- derrubar `clientes`
-- antes falha.
--
-- As oito policies, os cinco indices e os comentarios caem com as tabelas --
-- por isso nao ha `drop policy` avulso aqui. O TYPE cai por ultimo, porque a
-- coluna `estagio` depende dele.
--
-- ⚠️ ESTE ARQUIVO NAO TEM TESTE. O corte de casos do teste de migration foi
-- ordem do dono em 03/09 (divida 69) e vale igual aqui. Nao suponha cobertura.
--
-- Idempotente (`if exists`). PG 17.6 (Supabase).
-- ============================================================================

drop table if exists public.oportunidades;
drop table if exists public.clientes;
drop type  if exists public.estagio_oportunidade;
```

Rode e **leia o vermelho que interessa**:

```
cd app && npx playwright test --project=unit tests/migration-0052.spec.ts
```
Esperado: **3 passed, 1 failed**. O que falha é `apagar cliente com oportunidade viva devolve 23001 …`, com a mensagem `a consulta deveria ter falhado, mas passou` (é o que `erroDe` lança quando a query sucede, `tests/helpers/pglite-rls.ts:234`). **Se os quatro passarem neste ponto, PARE: a FK entrou sem querer e a prova do `23001` está vazia.**

- [ ] **Step 4: Acrescentar a FK composta — o GREEN do caso 4**

No `0052_comercial.sql`, **logo depois** do `create table public.oportunidades (...)` e **antes** do bloco `fk_oportunidade_responsavel`:

```sql
-- === Bloco C1: a FK composta ================================================
-- FORMA DE LISTA DE COLUNAS (PG 15+) -- molde 0031:97-103, com o porque da
-- forma de lista em 0031:67-72. A FK composta e o que impede uma oportunidade
-- de apontar para cliente de OUTRO espaco.
--
-- `on delete restrict` E BARATO E ESPECIFICO AQUI, ao contrario do que a 0049
-- concluiu para `setores`: la as CINCO FKs de setor_id JA EXISTIAM com set
-- null (trocar exigiria dropar e recriar constraint em `transacoes`, a maior
-- tabela do banco) e o erro nao diria QUAL das cinco barrou. Aqui a FK NASCE
-- agora (nada a dropar, nada a lockar) e ha UMA tabela referenciando.
-- `cascade` esta fora de questao: apagar um cliente nao pode apagar o
-- historico de negocios ganhos com ele.
--
-- ⚠️ O ERRO E `23001` (restrict_violation), NAO `23503`. `23503` e
-- `foreign_key_violation` -- o que um NO ACTION postergado da. Medido em
-- PGlite em 03/09. `mensagemDoBanco` traduz os DOIS, guardada pelo NOME desta
-- constraint (app/src/lib/onboarding.ts).
do $$ begin
  alter table public.oportunidades
    add constraint fk_oportunidade_cliente
    foreign key (espaco_id, cliente_id) references public.clientes (espaco_id, id)
    on delete restrict;
exception when duplicate_object then null;
end $$;
```

- [ ] **Step 5: Rodar e ver passar**

```
cd app && npx playwright test --project=unit tests/migration-0052.spec.ts
```
Esperado: **4 passed**.

Depois, a suíte `unit` inteira uma vez, para garantir que nenhuma migration a jusante quebrou:
```
cd app && npx playwright test --project=unit
```
Esperado: **≥ 861 passed, 0 failed**.

- [ ] **Step 6: Conferir que o arquivo é ASCII puro**

```
cd "C:/Users/felip/Documents/app financ/.claude/worktrees/empresa-polimento" && LC_ALL=C grep -n '[^ -~]' supabase/migrations/0052_comercial.sql supabase/migrations/rollback/0052_down.sql
```
Esperado: **nenhuma linha**. Se aparecer alguma, troque o caractere (inclusive o `⚠️` dos comentários — use `ATENCAO:`).

- [ ] **Step 7: Commit**

```bash
git add supabase/migrations/0052_comercial.sql supabase/migrations/rollback/0052_down.sql app/tests/migration-0052.spec.ts
git commit -m "feat(db): migration 0052 -- clientes e oportunidades, FK composta com restrict, RLS le-todos/escreve-dono, provada em PGlite (fase Comercial, T1)"
```

**Critério de pronto:** os dois arquivos SQL existem e são ASCII puro; os 4 testes passam; **o caso do `23001` foi visto VERMELHO no Step 3 e verde no Step 5** (sem isso a prova não vale); a suíte `unit` inteira está verde; **nada foi enviado a produção**.

---

### Task 2: `app/src/lib/comercial.ts` — as funções puras

**Files:**
- Create: `app/src/lib/comercial.ts`
- Test: `app/tests/comercial.spec.ts`

**Interfaces:**
- Consumes: nada.
- Produces:
```ts
export const ESTAGIOS: readonly EstagioOportunidade[];
export type EstagioOportunidade = 'lead' | 'qualificado' | 'proposta' | 'ganho' | 'perdido';
export function oportunidadeAberta(estagio: EstagioOportunidade): boolean;
export function rotuloDoEstagio(estagio: EstagioOportunidade): string;
export function agruparPorEstagio<T extends { estagio: EstagioOportunidade; valor_estimado: number }>(
  oportunidades: readonly T[],
): { estagio: EstagioOportunidade; itens: T[]; totalCent: number }[];
export function totalDoFunil(
  oportunidades: readonly { estagio: EstagioOportunidade; valor_estimado: number }[],
): { abertasCent: number; quantidadeAbertas: number };
```

⚠️ **`taxaDeConversao` NÃO entra nesta fase** (spec §6): nada na UI a exibe, e a métrica honesta ("taxa por etapa") depende do histórico de estágio, que é fase 2. Função pura sem consumidor é código que nasce sem prova de uso.

- [ ] **Step 1: Escrever o teste que falha**

```ts
// app/tests/comercial.spec.ts
import { expect, test } from 'playwright/test';
import {
  ESTAGIOS,
  agruparPorEstagio,
  oportunidadeAberta,
  rotuloDoEstagio,
  totalDoFunil,
} from '../src/lib/comercial';

/**
 * A conta do funil comercial (fase 1 de Comercial, `4.2` / `4.7`). Tudo em
 * centavos inteiros -- regra dura do CLAUDE.md, e e o que faz a soma bater com
 * o `numeric` exato do Postgres.
 */

test('a ordem de ESTAGIOS e o contrato de apresentacao, e ela espelha o enum da 0052', () => {
  expect([...ESTAGIOS]).toEqual(['lead', 'qualificado', 'proposta', 'ganho', 'perdido']);
  // Cinco rotulos, nao vazios e distintos entre si.
  const rotulos = ESTAGIOS.map(rotuloDoEstagio);
  expect(rotulos).toEqual(['Lead', 'Qualificado', 'Proposta', 'Ganho', 'Perdido']);
  expect(new Set(rotulos).size).toBe(5);
});

test('aberta = ainda no funil; ganho e perdido saem -- e os tres abertos continuam abertos', () => {
  expect(oportunidadeAberta('lead')).toBe(true);
  expect(oportunidadeAberta('qualificado')).toBe(true);
  expect(oportunidadeAberta('proposta')).toBe(true);
  // Os negativos, com as tres ancoras positivas acima na MESMA prova.
  expect(oportunidadeAberta('ganho')).toBe(false);
  expect(oportunidadeAberta('perdido')).toBe(false);
});

test('totalDoFunil soma em centavos: 0,07 x3 da exato, e ganho/perdido ficam de fora', () => {
  // 0.07 + 0.07 + 0.07 em float da 0.21000000000000002. Em centavos, 7+7+7=21.
  const r = totalDoFunil([
    { estagio: 'lead', valor_estimado: 0.07 },
    { estagio: 'qualificado', valor_estimado: 0.07 },
    { estagio: 'proposta', valor_estimado: 0.07 },
    { estagio: 'ganho', valor_estimado: 999 },
    { estagio: 'perdido', valor_estimado: 888 },
  ]);
  expect(r.abertasCent).toBe(21);
  // Ancora positiva do lado da contagem: sao TRES abertas, nao cinco nem zero.
  expect(r.quantidadeAbertas).toBe(3);
});

test('funil vazio: zero e zero', () => {
  const r = totalDoFunil([]);
  expect(r.abertasCent).toBe(0);
  expect(r.quantidadeAbertas).toBe(0);
});

test('agruparPorEstagio mantem o grupo VAZIO na lista -- e os cheios com subtotal certo', () => {
  const grupos = agruparPorEstagio([
    { estagio: 'lead', valor_estimado: 100, titulo: 'A' },
    { estagio: 'lead', valor_estimado: 250.5, titulo: 'B' },
    { estagio: 'ganho', valor_estimado: 1000, titulo: 'C' },
  ]);

  // Cinco grupos, na ordem de ESTAGIOS -- o funil mostra o buraco.
  expect(grupos.map((g) => g.estagio)).toEqual(['lead', 'qualificado', 'proposta', 'ganho', 'perdido']);

  // Ancora positiva: os grupos CHEIOS estao certos.
  const lead = grupos[0];
  expect(lead.itens.map((i) => i.titulo)).toEqual(['A', 'B']);
  expect(lead.totalCent).toBe(35_050);
  const ganho = grupos[3];
  expect(ganho.itens).toHaveLength(1);
  expect(ganho.totalCent).toBe(100_000);

  // E so entao o negativo: "qualificado" continua na lista, vazio.
  const qualificado = grupos[1];
  expect(qualificado.itens).toHaveLength(0);
  expect(qualificado.totalCent).toBe(0);
});
```

- [ ] **Step 2: Rodar e ver falhar**

```
cd app && npx playwright test --project=unit tests/comercial.spec.ts
```
Esperado: **FAIL** — não encontra o módulo `../src/lib/comercial`.

- [ ] **Step 3: Implementar**

```ts
// app/src/lib/comercial.ts

/**
 * A conta do funil comercial (fase 1 de Comercial, 03/09/2026 -- setor 4 do
 * mapa, microprocessos `4.2` qualificacao e `4.7` registro de ganho ou perda).
 *
 * Nada de React, nada de Supabase aqui: e o que torna o teste barato.
 *
 * TUDO EM CENTAVOS INTEIROS (`Math.round(v * 100)`) -- regra dura do
 * CLAUDE.md, mesmo padrao de `lib/agregacao.ts:17-19`. Float diverge do
 * `numeric` exato do Postgres com dado comum (0,07 + 0,07 + 0,07).
 *
 * `taxaDeConversao` NAO existe de proposito: nada na UI desta fase a exibe, e
 * a metrica honesta ("taxa por etapa") depende do historico de estagio, que e
 * fase 2. Funcao pura sem consumidor nasce sem prova de uso.
 */

/**
 * ⚠️ ESTA ORDEM E CONTRATO. Ela espelha, valor a valor, o enum
 * `public.estagio_oportunidade` da migration 0052 -- e e por ela que
 * `agruparPorEstagio` ordena os grupos na tela. A UI NAO guarda uma segunda
 * lista: ela itera o resultado de `agruparPorEstagio`.
 */
export const ESTAGIOS = ['lead', 'qualificado', 'proposta', 'ganho', 'perdido'] as const;

export type EstagioOportunidade = (typeof ESTAGIOS)[number];

/**
 * `Record<EstagioOportunidade, string>` e a prova de EXAUSTIVIDADE: acrescentar
 * um valor ao enum sem dar rotulo a ele vira erro de compilacao aqui, e nao um
 * `undefined` na tela.
 */
const ROTULOS: Record<EstagioOportunidade, string> = {
  lead: 'Lead',
  qualificado: 'Qualificado',
  proposta: 'Proposta',
  ganho: 'Ganho',
  perdido: 'Perdido',
};

/** Rotulo em portugues para a tela. Uma fonte so. */
export function rotuloDoEstagio(estagio: EstagioOportunidade): string {
  return ROTULOS[estagio];
}

/**
 * Aberta = ainda NO funil. `ganho` e `perdido` sao os dois desfechos do `4.7`
 * e saem do pipeline -- continuam na lista (sao o historico), mas nao entram
 * na soma do que esta em jogo.
 */
export function oportunidadeAberta(estagio: EstagioOportunidade): boolean {
  return estagio !== 'ganho' && estagio !== 'perdido';
}

/** Reais -> centavos inteiros. Valor nao-finito vira 0 em vez de contaminar a soma. */
function cent(valor: number): number {
  return Number.isFinite(valor) ? Math.round(valor * 100) : 0;
}

/**
 * Os cinco grupos, na ordem de `ESTAGIOS`, COM OS VAZIOS INCLUIDOS.
 *
 * Devolver o grupo vazio nao e detalhe: um funil sem nenhum "qualificado" e um
 * FATO que a tela precisa mostrar -- some-lo esconderia exatamente o gargalo
 * que o funil existe para revelar.
 */
export function agruparPorEstagio<T extends { estagio: EstagioOportunidade; valor_estimado: number }>(
  oportunidades: readonly T[],
): { estagio: EstagioOportunidade; itens: T[]; totalCent: number }[] {
  return ESTAGIOS.map((estagio) => {
    const itens = oportunidades.filter((o) => o.estagio === estagio);
    let totalCent = 0;
    for (const item of itens) totalCent += cent(item.valor_estimado);
    return { estagio, itens, totalCent };
  });
}

/**
 * O pipeline: soma e contagem SO das abertas. E a resposta de uma linha a
 * pergunta que um funil existe para responder -- quanto esta em jogo agora.
 */
export function totalDoFunil(
  oportunidades: readonly { estagio: EstagioOportunidade; valor_estimado: number }[],
): { abertasCent: number; quantidadeAbertas: number } {
  let abertasCent = 0;
  let quantidadeAbertas = 0;
  for (const o of oportunidades) {
    if (!oportunidadeAberta(o.estagio)) continue;
    abertasCent += cent(o.valor_estimado);
    quantidadeAbertas += 1;
  }
  return { abertasCent, quantidadeAbertas };
}
```

- [ ] **Step 4: Rodar e ver passar**

```
cd app && npx playwright test --project=unit tests/comercial.spec.ts
```
Esperado: **5 passed**.

- [ ] **Step 5: Commit**

```bash
git add app/src/lib/comercial.ts app/tests/comercial.spec.ts
git commit -m "feat(empresa): funcoes puras do funil -- agrupar por estagio com grupos vazios e total das abertas em centavos (fase Comercial, T2)"
```

**Critério de pronto:** 5 testes verdes; `agruparPorEstagio` devolve **sempre 5 grupos**; nenhum import de React ou Supabase no arquivo; **não existe** `taxaDeConversao` nem nenhum identificador chamado `Proposta`.

---

### Task 3: extrair `ehTabelaAusente` para `app/src/lib/tabelaAusente.ts`

**Files:**
- Create: `app/src/lib/tabelaAusente.ts`
- Modify: `app/src/lib/projetos.ts:75-93` (troca a implementação por um re-export)
- Test: `app/tests/tabelaAusente.spec.ts`

**Interfaces:**
- Produces: `export function ehTabelaAusente(erro: unknown): boolean;` em `lib/tabelaAusente.ts`, **re-exportado** por `lib/projetos.ts`.

**Por que este refactor, e por que ele é mínimo:** a função é genérica (`PGRST205`/`PGRST204`/`42P01`) e a aba Comercial precisa dela pelo mesmo motivo que Projetos. **`app/tests/projetos.spec.ts` NÃO é editado** — ele importa `ehTabelaAusente` de `../src/lib/projetos` e continuar verde **é** a prova de que o re-export funciona. Nenhuma outra tarefa toca `lib/projetos.ts`.

- [ ] **Step 1: Escrever o teste que falha**

```ts
// app/tests/tabelaAusente.spec.ts
import { expect, test } from 'playwright/test';
import { ehTabelaAusente } from '../src/lib/tabelaAusente';
import { ehTabelaAusente as ehTabelaAusenteViaProjetos } from '../src/lib/projetos';

/**
 * `ehTabelaAusente` saiu de `lib/projetos.ts` para modulo proprio na fase
 * Comercial (03/09): ela e generica, e as DUAS abas degradam por ela enquanto
 * a 0051 e a 0052 nao estiverem em producao.
 *
 * O re-export em `lib/projetos.ts` fica de pe de proposito -- e o que mantem
 * `projetos.spec.ts` e `ProjetosDoEspaco.tsx` intactos.
 */

test('a familia PGRST205/PGRST204/42P01 e SO ela -- e o re-export aponta para a mesma funcao', () => {
  expect(ehTabelaAusente({ code: 'PGRST205' })).toBe(true);
  expect(ehTabelaAusente({ code: 'PGRST204' })).toBe(true);
  expect(ehTabelaAusente({ code: '42P01' })).toBe(true);

  // Os negativos, com as tres ancoras positivas acima na MESMA prova.
  expect(ehTabelaAusente({ code: 'PGRST116' })).toBe(false);
  expect(ehTabelaAusente(new Error('rede caiu'))).toBe(false);
  expect(ehTabelaAusente(null)).toBe(false);

  // O re-export nao e uma copia: e a MESMA referencia de funcao.
  expect(ehTabelaAusenteViaProjetos).toBe(ehTabelaAusente);
});
```

- [ ] **Step 2: Rodar e ver falhar**

```
cd app && npx playwright test --project=unit tests/tabelaAusente.spec.ts
```
Esperado: **FAIL** — não encontra o módulo `../src/lib/tabelaAusente`.

- [ ] **Step 3: Criar o módulo**

```ts
// app/src/lib/tabelaAusente.ts

/**
 * O erro e "esta tabela ainda nao existe neste banco"?
 *
 * Morava em `lib/projetos.ts` ate 03/09; saiu para modulo proprio na fase
 * Comercial, porque a pergunta nao tem nada de projeto -- `clientes` e
 * `oportunidades` degradam por ela pelo mesmo motivo. `lib/projetos.ts`
 * RE-EXPORTA daqui, para nao mexer em quem ja importava de la.
 *
 * Enquanto a 0051 e a 0052 nao forem aplicadas em producao, o PostgREST
 * responde `PGRST205` ("Could not find the table ... in the schema cache") --
 * a mesma familia que mordeu o `setor_id` antes da 0037. Isso NAO e a mesma
 * coisa que "a rede caiu", e os paineis dizem frases diferentes para os dois
 * casos: uma manda falar com quem cuida do sistema, a outra manda tentar de
 * novo. Confundir os dois seria mandar o dono esperar por algo que nunca vai
 * chegar sozinho.
 *
 * `42P01` entra porque e o codigo do Postgres cru (o que o PGlite devolve e o
 * que uma RPC propagaria); `PGRST204` e o irmao de COLUNA ausente, que
 * apareceria se uma migration fosse aplicada pela metade.
 */
export function ehTabelaAusente(erro: unknown): boolean {
  if (typeof erro !== 'object' || erro === null) return false;
  const codigo = (erro as { code?: unknown }).code;
  return codigo === 'PGRST205' || codigo === 'PGRST204' || codigo === '42P01';
}
```

- [ ] **Step 4: Trocar a implementação em `lib/projetos.ts` pelo re-export**

Apagar o docblock e o corpo de `ehTabelaAusente` (hoje em `app/src/lib/projetos.ts:75-93`) e pôr, no lugar:

```ts
/**
 * Re-export: a funcao mora em `lib/tabelaAusente.ts` desde a fase Comercial
 * (03/09) -- ela e generica, e a aba Comercial degrada por ela do mesmo jeito.
 * Continua exportada daqui de proposito, para `ProjetosDoEspaco.tsx` e
 * `tests/projetos.spec.ts` seguirem intactos.
 */
export { ehTabelaAusente } from './tabelaAusente';
```

- [ ] **Step 5: Rodar os dois arquivos e ver passar**

```
cd app && npx playwright test --project=unit tests/tabelaAusente.spec.ts tests/projetos.spec.ts
```
Esperado: **8 passed** (1 do novo + 7 de `projetos.spec.ts`, que **não foi editado**).

- [ ] **Step 6: Portão**

```
cd app && npm run lint && npm run build
```
Esperado: limpo nos dois.

- [ ] **Step 7: Commit**

```bash
git add app/src/lib/tabelaAusente.ts app/src/lib/projetos.ts app/tests/tabelaAusente.spec.ts
git commit -m "refactor(empresa): ehTabelaAusente vira modulo proprio, com re-export em lib/projetos (fase Comercial, T3)"
```

**Critério de pronto:** `tests/projetos.spec.ts` continua verde **sem uma linha editada**; `ehTabelaAusenteViaProjetos === ehTabelaAusente`; build e lint limpos.

---

### Task 4: `mensagemDoBanco` traduz o `23001`/`23503` da FK — com a guarda pelo nome da constraint

**Files:**
- Modify: `app/src/lib/onboarding.ts:320-334` (bloco novo depois de `const bruta`, antes do `return bruta`)
- Modify: `app/tests/onboarding.spec.ts` (um teste novo ao fim do arquivo)

**Interfaces:**
- Consumes: nada.
- Produces: `mensagemDoBanco` passa a devolver `'Este cliente tem oportunidades registradas — encerre-as antes de apagar.'` para erro cujo `code` é `23001` **ou** `23503` **e** cuja `message` contém `fk_oportunidade_cliente`.

⚠️ **A guarda pelo nome da constraint não é zelo, é necessidade medida.** `mensagemDoBanco` é chamada de **sete** telas (`OnboardingPage.tsx:182`, `CategoriasDoSetor.tsx:330`, `CriacaoInline.tsx:136`, `DialogoCriarFuncionario.tsx:106,454`, `EditorDeCargo.tsx:164,173`, `EstadosDaTela.tsx:23`, `ProjetosDoEspaco.tsx:84`), e `23503` **já é produzido por outras coisas** — a FK composta da `0031` no vínculo de funcionário (com tripwire em `criar-funcionario.spec.ts:781-789`) e `espacos.ts:52`. Uma tradução cega de `23503` faria a tela de **cargos** falar em "oportunidades".

- [ ] **Step 1: Escrever o teste que falha**

Acrescentar ao **fim** de `app/tests/onboarding.spec.ts`:

```ts
test('a FK do cliente vira frase em PT -- mas so quando a constraint e a dela', () => {
  // 23001 = restrict_violation, o que `on delete restrict` levanta de verdade
  // (medido em PGlite, 03/09; a 0049:25 diz 23503 para OUTRO cenario).
  expect(
    mensagemDoBanco({
      code: '23001',
      message:
        'update or delete on table "clientes" violates foreign key constraint "fk_oportunidade_cliente" on table "oportunidades"',
    }),
  ).toBe('Este cliente tem oportunidades registradas — encerre-as antes de apagar.');

  // 23503 entra junto porque um NO ACTION postergado o produziria, e a frase
  // certa e a mesma -- desde que seja a MESMA constraint.
  expect(
    mensagemDoBanco({
      code: '23503',
      message: 'violates foreign key constraint "fk_oportunidade_cliente"',
    }),
  ).toBe('Este cliente tem oportunidades registradas — encerre-as antes de apagar.');

  // A ANCORA que prova que a guarda funciona: `23503` de OUTRA constraint (a
  // FK composta da 0031, no vinculo de funcionario) NAO pode falar em
  // oportunidades -- `mensagemDoBanco` serve sete telas.
  const outra = 'insert or update on table "espaco_membros" violates foreign key constraint "fk_membro_cargo"';
  expect(mensagemDoBanco({ code: '23503', message: outra })).toBe(outra);
});
```

- [ ] **Step 2: Rodar e ver falhar**

```
cd app && npx playwright test --project=unit tests/onboarding.spec.ts
```
Esperado: **1 failed** — o primeiro `expect` devolve a mensagem crua do Postgres em vez da frase em PT. Leia a linha `1 failed`; não confie no exit code.

- [ ] **Step 3: Implementar a tradução**

Em `app/src/lib/onboarding.ts`, **depois** do bloco que calcula `const bruta` / `const minuscula` (hoje `:320-324`) e **antes** de `if (minuscula.includes('não autenticado') …)`:

```ts
  // ── A FK do cliente (fase Comercial, 03/09, migration 0052) ───────────────
  // `on delete restrict` levanta `23001` (restrict_violation) — NÃO `23503`,
  // que é `foreign_key_violation`, o que um NO ACTION postergado dá. Medido em
  // PGlite pelo conselho de 03/09; a `0049:25` afirma `23503` para `restrict`
  // descrevendo o cenário DELA (FKs preexistentes), não este.
  //
  // ⚠️ A condição é o código E O NOME DA CONSTRAINT, e isso não é zelo: esta
  // função serve SETE telas, e `23503` já é produzido por outras FKs (a
  // composta da 0031 no vínculo de funcionário, com tripwire em
  // `criar-funcionario.spec.ts:781-789`; e `espacos.ts:52`). Sem a guarda, a
  // tela de cargos passaria a falar em "oportunidades".
  if ((codigo === '23001' || codigo === '23503') && bruta.includes('fk_oportunidade_cliente')) {
    return 'Este cliente tem oportunidades registradas — encerre-as antes de apagar.';
  }
```

- [ ] **Step 4: Rodar e ver passar**

```
cd app && npx playwright test --project=unit tests/onboarding.spec.ts
```
Esperado: todos verdes, **um a mais** que antes.

- [ ] **Step 5: Portão e commit**

```
cd app && npm run lint && npm run build
```

```bash
git add app/src/lib/onboarding.ts app/tests/onboarding.spec.ts
git commit -m "feat(empresa): mensagemDoBanco traduz 23001 e 23503 da fk_oportunidade_cliente, guardada pelo nome da constraint (fase Comercial, T4)"
```

**Critério de pronto:** o `23503` de outra constraint continua devolvendo a mensagem crua (é a âncora); build e lint limpos; nenhum outro código de erro passou a ser traduzido.

---

### Task 5: tipos do banco e os dois services — a porta ao backend

**Files:**
- Modify: `app/src/types/database.ts` (bloco de tipos novo perto de `LinhaProjeto:60-83`, e duas entradas em `Tables` ao lado de `projetos:207-216`)
- Create: `app/src/lib/services/clientes.ts`
- Create: `app/src/lib/services/oportunidades.ts`

**Interfaces:**
- Consumes: `EstagioOportunidade` (T2).
- Produces:
```ts
// services/clientes.ts
export interface Cliente {
  id: UUID; espaco_id: UUID; nome: string;
  email: string | null; telefone: string | null; observacoes: string | null;
  criado_em: DataHoraISO;
}
export interface EntradaDeCliente {
  nome: string; email?: string | null; telefone?: string | null; observacoes?: string | null;
}
export type AlteracaoDeCliente = Partial<EntradaDeCliente>;
export function listarClientes(espacoId: UUID): Promise<Cliente[]>;
export function criarCliente(espacoId: UUID, entrada: EntradaDeCliente): Promise<Cliente>;
export function atualizarCliente(clienteId: UUID, alteracoes: AlteracaoDeCliente): Promise<Cliente>;
export function apagarCliente(clienteId: UUID): Promise<void>;

// services/oportunidades.ts
export interface Oportunidade {
  id: UUID; espaco_id: UUID; cliente_id: UUID; titulo: string;
  estagio: EstagioOportunidade; valor_estimado: number;
  data_prevista: DataISO | null; data_fechamento: DataISO | null;
  responsavel_id: UUID | null; observacoes: string | null; motivo_perda: string | null;
  criado_em: DataHoraISO;
  /** join `cliente:clientes(nome)`; `null` na linha otimista, até o refetch. */
  cliente: { nome: string } | null;
}
export interface EntradaDeOportunidade {
  titulo: string; cliente_id: UUID;
  estagio?: EstagioOportunidade; valor_estimado?: number;
  data_prevista?: DataISO | null; data_fechamento?: DataISO | null;
  responsavel_id?: UUID | null; observacoes?: string | null; motivo_perda?: string | null;
}
export type AlteracaoDeOportunidade = Partial<EntradaDeOportunidade>;
export function listarOportunidades(espacoId: UUID): Promise<Oportunidade[]>;
export function criarOportunidade(espacoId: UUID, entrada: EntradaDeOportunidade): Promise<Oportunidade>;
export function atualizarOportunidade(oportunidadeId: UUID, alteracoes: AlteracaoDeOportunidade): Promise<Oportunidade>;
export function apagarOportunidade(oportunidadeId: UUID): Promise<void>;
```

**Prova desta tarefa:** não há teste próprio, e é decisão consciente — a política vigente é "unit nas puras + PGlite + um smoke", e estes arquivos são casca fina sobre o client do Supabase, sem lógica a provar. A conta está na T2, a policy na T1 e o caminho de tela na T13. **O portão aqui é `tsc -b` + `oxlint`.**

- [ ] **Step 1: Tipos do banco**

Em `app/src/types/database.ts`, **depois** do bloco de `AtualizarProjeto` (`:80-83`), acrescentar:

```ts
/**
 * `public.clientes` e `public.oportunidades` (migration 0052) — a carteira e o
 * funil (fase 1 de Comercial, setor 4 do mapa). Tabelas transversais ao
 * espaço, sem `setor_id`. Ler é de qualquer membro; escrever é só do dono.
 *
 * `EstagioOportunidade` vem de `lib/comercial.ts` porque é lá que mora a ORDEM
 * dos estágios, que é contrato de apresentação (`agruparPorEstagio`). O módulo
 * não importa nada, então não há ciclo.
 *
 * SEM `documento` e SEM `endereco`/`municipio` de propósito — ver o cabeçalho
 * da `0052`.
 */
type LinhaCliente = {
  id: UUID;
  espaco_id: UUID;
  nome: string;
  email: string | null;
  telefone: string | null;
  observacoes: string | null;
  criado_em: DataHoraISO;
};

/** `id` e `criado_em` têm default no banco; `espaco_id` e `nome` são de quem escreve. */
type NovoCliente = Pick<LinhaCliente, 'espaco_id' | 'nome'> & Partial<LinhaCliente>;

/** Update parcial — campo omitido não mexe na coluna. */
type AtualizarCliente = Partial<Pick<LinhaCliente, 'nome' | 'email' | 'telefone' | 'observacoes'>>;

type LinhaOportunidade = {
  id: UUID;
  espaco_id: UUID;
  cliente_id: UUID;
  titulo: string;
  estagio: EstagioOportunidade;
  valor_estimado: number;
  data_prevista: DataISO | null;
  data_fechamento: DataISO | null;
  responsavel_id: UUID | null;
  observacoes: string | null;
  motivo_perda: string | null;
  criado_em: DataHoraISO;
};

/** `estagio` e `valor_estimado` têm default no banco (`'lead'` e `0`). */
type NovaOportunidade = Pick<LinhaOportunidade, 'espaco_id' | 'cliente_id' | 'titulo'> &
  Partial<LinhaOportunidade>;

type AtualizarOportunidade = Partial<
  Pick<
    LinhaOportunidade,
    | 'cliente_id'
    | 'titulo'
    | 'estagio'
    | 'valor_estimado'
    | 'data_prevista'
    | 'data_fechamento'
    | 'responsavel_id'
    | 'observacoes'
    | 'motivo_perda'
  >
>;
```

No topo do arquivo, junto dos outros `import type`:

```ts
import type { EstagioOportunidade } from '../lib/comercial';
```

E, dentro de `Tables`, **depois** do bloco `projetos` (`:207-216`):

```ts
      // ── Comercial (0052) ───────────────────────────────────────────────────
      // Mesma forma de `projetos`: LER é de qualquer membro, ESCREVER é só do
      // dono (policies da 0052). INSERT/UPDATE existem no tipo porque o app
      // tenta — é o RLS que recusa quem não pode, não o compilador.
      clientes: {
        Row: LinhaCliente;
        Insert: NovoCliente;
        Update: AtualizarCliente;
        Relationships: [];
      };
      oportunidades: {
        Row: LinhaOportunidade;
        Insert: NovaOportunidade;
        Update: AtualizarOportunidade;
        Relationships: [];
      };
```

- [ ] **Step 2: `services/clientes.ts`**

```ts
// app/src/lib/services/clientes.ts
import { supabase } from '../supabase';
import type { DataHoraISO, UUID } from '../../types';

/**
 * Clientes -- a carteira da empresa (fase 1 de Comercial, 03/09/2026,
 * microprocesso `4.1`; migration 0052).
 *
 * ── Quem pode escrever ──────────────────────────────────────────────────────
 * Ler e de qualquer membro do espaco; criar, editar e apagar e SO do dono
 * (policies da 0052, no molde da 0030). Estas funcoes NAO conferem nada disso
 * do lado do app, de proposito: quem decide e o banco, e um `if` daqui so
 * duplicaria a regra num lugar que o atacante controla -- mesmo principio
 * escrito em `services/hierarquia.ts:9-15`.
 *
 * ⚠️ Enquanto a 0052 nao estiver aplicada em producao, `listarClientes` rejeita
 * com `PGRST205`. Quem trata isso e o painel, via `ehTabelaAusente`
 * (`lib/tabelaAusente.ts`) -- este arquivo propaga o erro cru, sem traduzir e
 * sem engolir.
 *
 * ⚠️ `apagarCliente` pode rejeitar com `23001` (restrict_violation) quando o
 * cliente ainda tem oportunidade viva. `mensagemDoBanco` traduz, guardada pelo
 * nome da constraint `fk_oportunidade_cliente`.
 */

export interface Cliente {
  id: UUID;
  espaco_id: UUID;
  nome: string;
  email: string | null;
  telefone: string | null;
  /** Diagnostico do cliente (`4.3`) em texto livre. */
  observacoes: string | null;
  criado_em: DataHoraISO;
}

/**
 * O que o formulario envia na CRIACAO. Campo omitido deixa o default do banco
 * valer (`null` nos tres opcionais).
 */
export interface EntradaDeCliente {
  nome: string;
  email?: string | null;
  telefone?: string | null;
  observacoes?: string | null;
}

/**
 * O que o formulario envia na EDICAO. Omitir e UPDATE PARCIAL -- nao mexe
 * naquela coluna; passar `null` explicito APAGA o campo. A diferenca precisa
 * estar escrita (mesma armadilha documentada em `EntradaDeCargo`).
 */
export type AlteracaoDeCliente = Partial<EntradaDeCliente>;

const COLUNAS = 'id, espaco_id, nome, email, telefone, observacoes, criado_em';

/** Mais recente primeiro. */
export async function listarClientes(espacoId: UUID): Promise<Cliente[]> {
  const { data, error } = await supabase
    .from('clientes')
    .select(COLUNAS)
    .eq('espaco_id', espacoId)
    .order('criado_em', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

/** Spread condicional: campo omitido deixa o banco decidir, em vez de gravar `undefined`. */
function payload(entrada: AlteracaoDeCliente) {
  return {
    ...(entrada.nome !== undefined ? { nome: entrada.nome.trim() } : {}),
    ...(entrada.email !== undefined ? { email: entrada.email } : {}),
    ...(entrada.telefone !== undefined ? { telefone: entrada.telefone } : {}),
    ...(entrada.observacoes !== undefined ? { observacoes: entrada.observacoes } : {}),
  };
}

export async function criarCliente(espacoId: UUID, entrada: EntradaDeCliente): Promise<Cliente> {
  const { data, error } = await supabase
    .from('clientes')
    .insert({ espaco_id: espacoId, nome: entrada.nome.trim(), ...payload(entrada) })
    .select(COLUNAS)
    .single();
  if (error) throw error;
  return data;
}

/**
 * O `espaco_id` nao entra no `.eq()` porque a policy de UPDATE ja recorta por
 * espaco. Zero linhas vira `PGRST116` pelo `.single()`, e o `throw` propaga --
 * `mensagemDoBanco` ja traduz esse codigo como falta de permissao.
 */
export async function atualizarCliente(clienteId: UUID, alteracoes: AlteracaoDeCliente): Promise<Cliente> {
  const { data, error } = await supabase
    .from('clientes')
    .update(payload(alteracoes))
    .eq('id', clienteId)
    .select(COLUNAS)
    .single();
  if (error) throw error;
  return data;
}

export async function apagarCliente(clienteId: UUID): Promise<void> {
  const { error } = await supabase.from('clientes').delete().eq('id', clienteId);
  if (error) throw error;
}
```

- [ ] **Step 3: `services/oportunidades.ts`**

```ts
// app/src/lib/services/oportunidades.ts
import { supabase } from '../supabase';
import type { EstagioOportunidade } from '../comercial';
import type { DataHoraISO, DataISO, UUID } from '../../types';

/**
 * Oportunidades -- o funil comercial (fase 1 de Comercial, 03/09/2026,
 * microprocessos `4.2` e `4.7`, com `4.4`/`4.5`/`4.6` cobertos em parte por
 * `observacoes` e `valor_estimado`; migration 0052).
 *
 * Mesma politica de `clientes.ts`: ler e de qualquer membro, escrever e so do
 * dono, e NENHUMA checagem de permissao acontece aqui.
 *
 * O NOME DO CLIENTE vem pelo SELECT ANINHADO do PostgREST
 * (`cliente:clientes(nome)`), que so e possivel porque a FK composta da 0052
 * existe. E leitura, nao escrita: `payload()` nunca manda `cliente` de volta.
 */

export interface Oportunidade {
  id: UUID;
  espaco_id: UUID;
  cliente_id: UUID;
  titulo: string;
  estagio: EstagioOportunidade;
  /** Reais. `numeric(14,2)` no banco -- some SEMPRE em centavos (`lib/comercial.ts`). */
  valor_estimado: number;
  data_prevista: DataISO | null;
  /** Preenchida pela UI quando o estagio vira ganho/perdido. O banco nao policia. */
  data_fechamento: DataISO | null;
  /** Metadado de negocio -- NAO entra em policy nenhuma (molde `0038:61-71`). */
  responsavel_id: UUID | null;
  observacoes: string | null;
  motivo_perda: string | null;
  criado_em: DataHoraISO;
  /**
   * Join do PostgREST. `null` na LINHA OTIMISTA (o hook nao tem como resolver o
   * nome antes do servidor responder) -- a tabela mostra "—" por um instante e
   * o `onSettled` de `criarHooksCrud` revalida. Borda conhecida e aceita.
   */
  cliente: { nome: string } | null;
}

export interface EntradaDeOportunidade {
  titulo: string;
  /** `NOT NULL` no banco: nao ha oportunidade sem cliente. */
  cliente_id: UUID;
  estagio?: EstagioOportunidade;
  valor_estimado?: number;
  data_prevista?: DataISO | null;
  data_fechamento?: DataISO | null;
  responsavel_id?: UUID | null;
  observacoes?: string | null;
  motivo_perda?: string | null;
}

/** Update parcial — campo omitido não mexe na coluna; `null` explícito apaga. */
export type AlteracaoDeOportunidade = Partial<EntradaDeOportunidade>;

const COLUNAS =
  'id, espaco_id, cliente_id, titulo, estagio, valor_estimado, data_prevista, data_fechamento, responsavel_id, observacoes, motivo_perda, criado_em, cliente:clientes(nome)';

/** Mais recente primeiro. Quem AGRUPA por estagio e `agruparPorEstagio`, na tela. */
export async function listarOportunidades(espacoId: UUID): Promise<Oportunidade[]> {
  const { data, error } = await supabase
    .from('oportunidades')
    .select(COLUNAS)
    .eq('espaco_id', espacoId)
    .order('criado_em', { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as Oportunidade[];
}

function payload(entrada: AlteracaoDeOportunidade) {
  return {
    ...(entrada.titulo !== undefined ? { titulo: entrada.titulo.trim() } : {}),
    ...(entrada.cliente_id !== undefined ? { cliente_id: entrada.cliente_id } : {}),
    ...(entrada.estagio !== undefined ? { estagio: entrada.estagio } : {}),
    ...(entrada.valor_estimado !== undefined ? { valor_estimado: entrada.valor_estimado } : {}),
    ...(entrada.data_prevista !== undefined ? { data_prevista: entrada.data_prevista } : {}),
    ...(entrada.data_fechamento !== undefined ? { data_fechamento: entrada.data_fechamento } : {}),
    ...(entrada.responsavel_id !== undefined ? { responsavel_id: entrada.responsavel_id } : {}),
    ...(entrada.observacoes !== undefined ? { observacoes: entrada.observacoes } : {}),
    ...(entrada.motivo_perda !== undefined ? { motivo_perda: entrada.motivo_perda } : {}),
  };
}

export async function criarOportunidade(
  espacoId: UUID,
  entrada: EntradaDeOportunidade,
): Promise<Oportunidade> {
  const { data, error } = await supabase
    .from('oportunidades')
    .insert({
      espaco_id: espacoId,
      cliente_id: entrada.cliente_id,
      titulo: entrada.titulo.trim(),
      ...payload(entrada),
    })
    .select(COLUNAS)
    .single();
  if (error) throw error;
  return data as unknown as Oportunidade;
}

export async function atualizarOportunidade(
  oportunidadeId: UUID,
  alteracoes: AlteracaoDeOportunidade,
): Promise<Oportunidade> {
  const { data, error } = await supabase
    .from('oportunidades')
    .update(payload(alteracoes))
    .eq('id', oportunidadeId)
    .select(COLUNAS)
    .single();
  if (error) throw error;
  return data as unknown as Oportunidade;
}

export async function apagarOportunidade(oportunidadeId: UUID): Promise<void> {
  const { error } = await supabase.from('oportunidades').delete().eq('id', oportunidadeId);
  if (error) throw error;
}
```

**Sobre os `as unknown as Oportunidade`:** o tipo gerado do `select` aninhado do PostgREST não coincide com a interface (o cliente do Supabase modela relação aninhada como array ou objeto conforme a cardinalidade que ele infere). O `as` fica **só** nas três funções que usam `COLUNAS` com join, com este comentário no arquivo; se o `tsc` aceitar sem o `as`, **tire-o** — não deixe cast que não é preciso.

- [ ] **Step 4: Rodar o portão**

```
cd app && npm run lint && npm run build
```
Esperado: lint sem avisos novos; build limpo (`check:csp && tsc -b && vite build`).

- [ ] **Step 5: Commit**

```bash
git add app/src/types/database.ts app/src/lib/services/clientes.ts app/src/lib/services/oportunidades.ts
git commit -m "feat(empresa): services de clientes e oportunidades com update parcial e join do nome do cliente (fase Comercial, T5)"
```

**Critério de pronto:** `npm run build` limpo; nenhum `if` de permissão nos dois arquivos; `atualizar*` faz UPDATE parcial (campo omitido não zera coluna); a consulta de oportunidades traz `cliente:clientes(nome)`.

---

### Task 6: `app/src/lib/hooks/useComercial.ts` — React Query com `criarHooksCrud({ avisos })`

**Files:**
- Create: `app/src/lib/hooks/useComercial.ts`
- Modify: `app/src/lib/hooks/index.ts` (uma linha de `export *`, ao fim da lista)

**Interfaces:**
- Consumes: tudo de `services/clientes.ts` e `services/oportunidades.ts` (T5).
- Produces:
```ts
export const CHAVE_CLIENTES: readonly ['clientes'];
export const CHAVE_OPORTUNIDADES: readonly ['oportunidades'];
export function useClientes(espacoId: UUID | null): UseQueryResult<Cliente[]>;
export function useOportunidades(espacoId: UUID | null): UseQueryResult<Oportunidade[]>;
export function useCriarCliente(espacoId: UUID | null): UseMutationResult<Cliente, Error, EntradaDeCliente>;
export function useAtualizarCliente(espacoId: UUID | null): UseMutationResult<Cliente, Error, { id: string; alteracoes: AlteracaoDeCliente }>;
export function useApagarCliente(espacoId: UUID | null): UseMutationResult<void, Error, string>;
export function useCriarOportunidade(espacoId: UUID | null): UseMutationResult<Oportunidade, Error, EntradaDeOportunidade>;
export function useAtualizarOportunidade(espacoId: UUID | null): UseMutationResult<Oportunidade, Error, { id: string; alteracoes: AlteracaoDeOportunidade }>;
export function useApagarOportunidade(espacoId: UUID | null): UseMutationResult<void, Error, string>;
```

⚠️ **A forma de chamada das mutações vem de `criarHooksCrud`, não de `useProjetos`:** `useCriar` recebe `mutate(novo)`, `useAtualizar` recebe `mutate({ id, alteracoes })` e `useRemover` recebe `mutate(id)` (`lib/hooks/crud.ts:104-162`). **Não é `{ projetoId, entrada }`** — quem copiar de `ProjetosDoEspaco.tsx` sem olhar vai errar isto.

**Prova desta tarefa:** `tsc -b` + `oxlint`, pela mesma razão da T5 (casca fina, sem lógica própria). A prova de comportamento é o smoke da T13.

- [ ] **Step 1: Escrever o hook**

```ts
// app/src/lib/hooks/useComercial.ts
import { useQuery } from '@tanstack/react-query';
import {
  apagarCliente,
  atualizarCliente,
  criarCliente,
  listarClientes,
  type AlteracaoDeCliente,
  type Cliente,
  type EntradaDeCliente,
} from '../services/clientes';
import {
  apagarOportunidade,
  atualizarOportunidade,
  criarOportunidade,
  listarOportunidades,
  type AlteracaoDeOportunidade,
  type EntradaDeOportunidade,
  type Oportunidade,
} from '../services/oportunidades';
import { criarHooksCrud, exigirEspaco } from './crud';
import type { UUID } from '../../types';

/**
 * Clientes e oportunidades por espaco (fase 1 de Comercial, 03/09/2026).
 *
 * O `espacoId` entra na chave logo depois da base (`['clientes', espacoId]`)
 * pelo mesmo motivo das seis entidades re-chaveadas na 0024: espaco e trocavel
 * em tempo de execucao e, sem o id na chave, trocar de empresa serviria o cache
 * da anterior -- carteira de outra empresa na tela, sem nenhuma requisicao de
 * rede para denunciar.
 *
 * AS CHAVES FICAM AQUI, e nao em `lib/query-keys.ts`, de proposito: aquele
 * arquivo e a fabrica das SEIS entidades financeiras re-chaveadas pela 0024
 * (ver o docblock dele), e `CHAVE_SETORES`/`CHAVE_CARGOS` ja vivem fora dele.
 *
 * ── Por que `criarHooksCrud`, e nao o molde de `useProjetos` ────────────────
 * `criarHooksCrud` (`hooks/crud.ts:97-165`) da de graca o UPDATE OTIMISTA com
 * ROLLBACK que `useProjetos` nao tem: a linha aparece na hora, SOME se a policy
 * recusar, e o toast explica por que. E o comportamento certo justamente
 * porque a escrita e so do dono -- e um membro comum que tentasse escrever
 * veria a linha desaparecer com uma frase, em vez de nada acontecer.
 *
 * ── `montarOtimista` proprio, nao `baseOtimistaEspaco` ──────────────────────
 * O helper (`crud.ts:51-59`) preenche `criado_em` E `atualizado_em`, e NENHUMA
 * das duas tabelas tem `atualizado_em` (divida 84). Sao cinco linhas por
 * entidade. O `espaco_id` vai com o valor REAL, nunca placeholder -- `crud.ts:
 * 43-46` explica: a lista otimista fica cacheada sob uma chave que carrega o
 * espaco, e um valor falso faria a linha parecer de outro espaco.
 */

/** Base da chave dos clientes de um espaco. */
export const CHAVE_CLIENTES = ['clientes'] as const;

/** Base da chave das oportunidades de um espaco. */
export const CHAVE_OPORTUNIDADES = ['oportunidades'] as const;

export function useClientes(espacoId: UUID | null) {
  return useQuery({
    queryKey: [...CHAVE_CLIENTES, espacoId],
    queryFn: () => listarClientes(espacoId as UUID),
    enabled: espacoId !== null,
    // Sem `retry: false`: enquanto a 0052 nao estiver em producao o PGRST205
    // sera reentado como qualquer erro e acabara em `isError`, que e onde o
    // painel mostra a mensagem honesta. Nao vale um caso especial aqui.
  });
}

export function useOportunidades(espacoId: UUID | null) {
  return useQuery({
    queryKey: [...CHAVE_OPORTUNIDADES, espacoId],
    queryFn: () => listarOportunidades(espacoId as UUID),
    enabled: espacoId !== null,
  });
}

/**
 * A fabrica roda a cada render -- barato, e e o preco de o espaco ser um valor
 * de runtime em vez de constante de modulo. Mesma forma de `useContas.ts:24-37`.
 */
function crudDeClientes(espacoId: string | null) {
  return criarHooksCrud<Cliente, EntradaDeCliente, AlteracaoDeCliente>(
    {
      baseKey: [...CHAVE_CLIENTES, espacoId],
      criar: (novo) => criarCliente(exigirEspaco(espacoId) as UUID, novo),
      atualizar: (id, alteracoes) => atualizarCliente(id as UUID, alteracoes),
      remover: (id) => apagarCliente(id as UUID),
      montarOtimista: (novo) => ({
        id: crypto.randomUUID() as UUID,
        espaco_id: (espacoId ?? '') as UUID,
        nome: novo.nome.trim(),
        email: novo.email ?? null,
        telefone: novo.telefone ?? null,
        observacoes: novo.observacoes ?? null,
        criado_em: new Date().toISOString(),
      }),
    },
    // Textos declarados UMA vez (spec Avisos §3.3).
    { avisos: { criar: 'Cliente criado', atualizar: 'Cliente salvo', remover: 'Cliente apagado' } },
  );
}

function crudDeOportunidades(espacoId: string | null) {
  return criarHooksCrud<Oportunidade, EntradaDeOportunidade, AlteracaoDeOportunidade>(
    {
      baseKey: [...CHAVE_OPORTUNIDADES, espacoId],
      criar: (novo) => criarOportunidade(exigirEspaco(espacoId) as UUID, novo),
      atualizar: (id, alteracoes) => atualizarOportunidade(id as UUID, alteracoes),
      remover: (id) => apagarOportunidade(id as UUID),
      montarOtimista: (novo) => ({
        id: crypto.randomUUID() as UUID,
        espaco_id: (espacoId ?? '') as UUID,
        cliente_id: novo.cliente_id,
        titulo: novo.titulo.trim(),
        estagio: novo.estagio ?? 'lead',
        valor_estimado: novo.valor_estimado ?? 0,
        data_prevista: novo.data_prevista ?? null,
        data_fechamento: novo.data_fechamento ?? null,
        responsavel_id: novo.responsavel_id ?? null,
        observacoes: novo.observacoes ?? null,
        motivo_perda: novo.motivo_perda ?? null,
        criado_em: new Date().toISOString(),
        // O nome do cliente so o servidor resolve (e um join). A tabela mostra
        // "—" por um instante e o `onSettled` revalida.
        cliente: null,
      }),
    },
    {
      avisos: {
        criar: 'Oportunidade criada',
        atualizar: 'Oportunidade salva',
        remover: 'Oportunidade apagada',
      },
    },
  );
}

export function useCriarCliente(espacoId: UUID | null) {
  return crudDeClientes(espacoId).useCriar();
}

export function useAtualizarCliente(espacoId: UUID | null) {
  return crudDeClientes(espacoId).useAtualizar();
}

/**
 * Invalida SO a chave de clientes.
 *
 * ⚠️ Correcao consciente a um ponto da exploracao (spec §7.3), e a diferenca e
 * o `restrict`: `useApagarCargo` invalida duas chaves porque `cargos` usa
 * `on delete set null` (0031:73-79) e apagar um cargo MUDA EM SILENCIO linhas
 * de `espaco_membros`. Aqui, com `on delete restrict`, um delete que SUCEDE ja
 * prova que nao havia oportunidade referenciando o cliente -- nao ha segunda
 * lista para atualizar. (Borda conhecida: um cache local defasado pode exibir
 * por instantes uma oportunidade de um cliente que o servidor ja nao ve como
 * referenciado; corrige-se sozinho na proxima invalidacao, e nao vale um
 * wrapper.)
 */
export function useApagarCliente(espacoId: UUID | null) {
  return crudDeClientes(espacoId).useRemover();
}

export function useCriarOportunidade(espacoId: UUID | null) {
  return crudDeOportunidades(espacoId).useCriar();
}

export function useAtualizarOportunidade(espacoId: UUID | null) {
  return crudDeOportunidades(espacoId).useAtualizar();
}

export function useApagarOportunidade(espacoId: UUID | null) {
  return crudDeOportunidades(espacoId).useRemover();
}
```

- [ ] **Step 2: Exportar no barril**

Em `app/src/lib/hooks/index.ts`, acrescentar **ao fim** da lista de `export *`:

```ts
export * from './useComercial';
```

- [ ] **Step 3: Rodar o portão**

```
cd app && npm run lint && npm run build
```
Esperado: limpo nos dois. Se o `tsc` reclamar do `id as UUID` (o `ServicoCrud` tipa `id: string`), mantenha o cast — é o mesmo ajuste que `useContas.ts` faz para as entidades do espaço.

- [ ] **Step 4: Commit**

```bash
git add app/src/lib/hooks/useComercial.ts app/src/lib/hooks/index.ts
git commit -m "feat(empresa): hooks de clientes e oportunidades com criarHooksCrud, otimista com rollback e toasts (fase Comercial, T6)"
```

**Critério de pronto:** build limpo; as chaves **não** foram para `query-keys.ts`; `montarOtimista` **não** preenche `atualizado_em` (as tabelas não têm a coluna) e usa o `espaco_id` real; `useApagarCliente` invalida **só** a chave de clientes.

---

### Task 7: `AddClienteDialog.tsx` — o formulário do dono, com o aviso de colisão

**REQUIRED SUB-SKILL:** carregue `frontend-design` antes de escrever o JSX. **O aviso de colisão é O elemento memorável da fase** (ver "Direção de design" acima) — é ele que precisa de atenção, e é o único lugar onde a fase gasta ousadia. ⚠️ Não confie no hook `gate-frontend-design.sh`: ele não foi encontrado em 01/09 (dívida 7). Carregue a skill à mão.

**Files:**
- Create: `app/src/features/empresa/components/AddClienteDialog.tsx`

**Interfaces:**
- Consumes: `Cliente`, `EntradaDeCliente` (T5).
- Produces:
```ts
export function AddClienteDialog(props: {
  open: boolean;
  onClose: () => void;
  onSalvar: (entrada: EntradaDeCliente) => void;
  onExcluir?: () => void;
  registroEmEdicao?: Cliente | null;
  /** A lista já carregada, para o aviso de colisão. Nenhuma consulta nova. */
  clientes: readonly Cliente[];
  erro?: string | null;
}): JSX.Element;
```

**Por que arquivo novo:** o molde é `AddProjetoDialog.tsx` (225 linhas) — `Dialog` + `Input` + `BotaoDestrutivo` + `useId` no form + o `useEffect` que sincroniza campos ao abrir + o objeto `Erros`. As **peças** são reusadas; o molde inteiro, não.

- [ ] **Step 1: Escrever o componente**

```tsx
// app/src/features/empresa/components/AddClienteDialog.tsx
import { useEffect, useId, useState } from 'react';
import type { FormEvent } from 'react';
import { Button, Input } from '../../../components/ui';
import { Dialog } from '../../gastos/components/Dialog';
import { BotaoDestrutivo } from '../../gastos/components/ConfirmDialog';
import type { Cliente, EntradaDeCliente } from '../../../lib/services/clientes';

/**
 * Cadastro e edicao de um cliente (fase 1 de Comercial, `4.1`).
 *
 * ── O AVISO DE COLISAO, que e o elemento memoravel desta fase ───────────────
 * Nome de cliente NAO e unico (decisao do conselho, 03/09): duas "Padaria
 * Central" reais coexistem, e um `unique` transformaria um fato do mundo em
 * erro sem conserto pelo produto. Entao, ao digitar um nome que ja existe, o
 * formulario mostra um AVISO abaixo do campo -- em tom de aviso, nunca de erro
 * -- e O BOTAO DE SALVAR CONTINUA HABILITADO. E a diferenca entre um sistema
 * que ajuda e um que manda: quem sabe qual e qual e quem esta digitando.
 *
 * A comparacao e LOCAL, sobre a lista ja carregada -- nenhuma consulta nova,
 * nenhuma corrida com o servidor. Ela ignora caixa e espacos nas pontas, que e
 * exatamente o que o indice `idx_clientes_nome_por_espaco` (sobre
 * `lower(nome)`) serve do lado do banco.
 *
 * Em EDICAO, o proprio registro nao conta como colisao (senao todo salvar
 * viria com o aviso ligado).
 *
 * SEM campo de documento (CPF/CNPJ) de proposito -- ver o cabecalho da 0052.
 */

type Erros = { nome?: string };

/** Normaliza como o indice do banco compara: sem caixa, sem espacos nas pontas. */
function chaveDeNome(nome: string): string {
  return nome.trim().toLocaleLowerCase('pt-BR');
}

export function AddClienteDialog({
  open,
  onClose,
  onSalvar,
  onExcluir,
  registroEmEdicao = null,
  clientes,
  erro = null,
}: {
  open: boolean;
  onClose: () => void;
  onSalvar: (entrada: EntradaDeCliente) => void;
  onExcluir?: () => void;
  registroEmEdicao?: Cliente | null;
  clientes: readonly Cliente[];
  erro?: string | null;
}) {
  const formId = useId();
  const editando = registroEmEdicao !== null;

  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [telefone, setTelefone] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [erros, setErros] = useState<Erros>({});

  // Sincroniza os campos ao abrir: pre-preenche em edicao, limpa em criacao.
  // Mesma forma de `AddProjetoDialog.tsx:60-77`.
  useEffect(() => {
    if (!open) return;
    if (registroEmEdicao) {
      setNome(registroEmEdicao.nome);
      setEmail(registroEmEdicao.email ?? '');
      setTelefone(registroEmEdicao.telefone ?? '');
      setObservacoes(registroEmEdicao.observacoes ?? '');
    } else {
      setNome('');
      setEmail('');
      setTelefone('');
      setObservacoes('');
    }
    setErros({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, registroEmEdicao?.id]);

  const chave = chaveDeNome(nome);
  const colisao =
    chave === ''
      ? null
      : (clientes.find((c) => c.id !== registroEmEdicao?.id && chaveDeNome(c.nome) === chave) ?? null);

  function handleSubmit(evento: FormEvent) {
    evento.preventDefault();
    if (nome.trim() === '') {
      setErros({ nome: 'Dê um nome ao cliente.' });
      return;
    }
    // A colisao NAO barra o envio -- de proposito. Ver o docblock.
    onSalvar({
      nome: nome.trim(),
      email: email.trim() === '' ? null : email.trim(),
      telefone: telefone.trim() === '' ? null : telefone.trim(),
      observacoes: observacoes.trim() === '' ? null : observacoes.trim(),
    });
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      titulo={editando ? 'Editar cliente' : 'Novo cliente'}
      descricao={
        editando
          ? 'Ajuste os dados de contato deste cliente.'
          : 'Quem a empresa atende. É o cliente que amarra as oportunidades do funil.'
      }
      footer={
        <div className="flex flex-col gap-3">
          <div className="flex gap-3">
            <Button variant="secondary" fullWidth onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" form={formId} fullWidth>
              {editando ? 'Salvar alterações' : 'Salvar cliente'}
            </Button>
          </div>
          {editando && onExcluir ? (
            <BotaoDestrutivo onClick={onExcluir}>Excluir cliente</BotaoDestrutivo>
          ) : null}
        </div>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        <div className="flex flex-col gap-1.5">
          <Input
            label="Nome"
            value={nome}
            autoComplete="off"
            placeholder="Padaria Central"
            onChange={(e) => {
              setNome(e.target.value);
              if (erros.nome) setErros({});
            }}
            error={erros.nome}
          />
          {/* O AVISO -- abaixo do campo, em tom de aviso, e o salvar segue
              habilitado. `aria-live="polite"` porque ele aparece enquanto a
              pessoa digita; `role="status"`, NUNCA `role="alert"`: isto nao e
              erro, e informacao. */}
          {colisao ? (
            <p
              data-testid="cliente-colisao"
              role="status"
              aria-live="polite"
              className="rounded-control border border-border-glass bg-surface px-3 py-2 text-sm text-text-secondary"
            >
              já existe um cliente com esse nome — confira se não é o mesmo{' '}
              <strong className="text-text-primary">({colisao.nome})</strong>
            </p>
          ) : null}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="E-mail"
            type="email"
            value={email}
            autoComplete="off"
            placeholder="contato@empresa.com.br"
            onChange={(e) => setEmail(e.target.value)}
          />
          <Input
            label="Telefone"
            value={telefone}
            autoComplete="off"
            placeholder="(11) 90000-0000"
            onChange={(e) => setTelefone(e.target.value)}
          />
        </div>

        <Input
          label="Observações"
          value={observacoes}
          autoComplete="off"
          placeholder="O que ficou combinado, o que o cliente precisa"
          onChange={(e) => setObservacoes(e.target.value)}
        />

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

- [ ] **Step 2: Conferir os utilitários que o arquivo assume**

```
cd app && grep -rn "rounded-control\|border-border-glass" src/index.css src/styles 2>/dev/null | head
```
Se algum token não existir, troque pelo equivalente que o repo já usa (`AddProjetoDialog.tsx` é a referência viva). **Não crie token novo.**

- [ ] **Step 3: Rodar o portão**

```
cd app && npm run lint && npm run build
```
Esperado: limpo, **zero avisos `jsx-a11y` novos**.

- [ ] **Step 4: Commit**

```bash
git add app/src/features/empresa/components/AddClienteDialog.tsx
git commit -m "feat(empresa): dialogo de cliente com aviso de nome repetido que nao bloqueia o salvar (fase Comercial, T7)"
```

**Critério de pronto:** build e lint limpos; o aviso de colisão usa `role="status"` (nunca `alert`) e **o botão Salvar continua habilitado com ele na tela**; em edição o próprio registro não dispara o aviso; não existe campo de documento.

---

### Task 8: `AddOportunidadeDialog.tsx` — o formulário do funil

**REQUIRED SUB-SKILL:** carregue `frontend-design` antes de escrever o JSX (regra do projeto para toda UI nova; hook não confiável, dívida 7).

**Files:**
- Create: `app/src/features/empresa/components/AddOportunidadeDialog.tsx`

**Interfaces:**
- Consumes: `ESTAGIOS`, `rotuloDoEstagio`, `EstagioOportunidade` (T2); `Cliente` (T5); `Oportunidade`, `EntradaDeOportunidade` (T5); `MembroDoEspaco` (`types/espaco.ts:86`).
- Produces:
```ts
export function AddOportunidadeDialog(props: {
  open: boolean;
  onClose: () => void;
  onSalvar: (entrada: EntradaDeOportunidade) => void;
  onExcluir?: () => void;
  registroEmEdicao?: Oportunidade | null;
  clientes: readonly Cliente[];
  membros: readonly MembroDoEspaco[];
  erro?: string | null;
}): JSX.Element;
```

⚠️ **Não existe componente `Select` no repo.** `<select>` nativo com `className={CLASSE_SELECT_VIDRO}` é o idioma da casa (`PainelDePessoa.tsx:316-332`, `AddOrcamentoDialog.tsx:232`).

- [ ] **Step 1: Escrever o componente**

```tsx
// app/src/features/empresa/components/AddOportunidadeDialog.tsx
import { useEffect, useId, useState } from 'react';
import type { FormEvent } from 'react';
import { Button, CLASSE_SELECT_VIDRO, Input, InputMoeda } from '../../../components/ui';
import { Dialog } from '../../gastos/components/Dialog';
import { BotaoDestrutivo } from '../../gastos/components/ConfirmDialog';
import { ESTAGIOS, rotuloDoEstagio, type EstagioOportunidade } from '../../../lib/comercial';
import { hojeBrasilISO, numeroParaMascara, parseValorBRL } from '../../../lib/format';
import type { Cliente } from '../../../lib/services/clientes';
import type { EntradaDeOportunidade, Oportunidade } from '../../../lib/services/oportunidades';
import type { MembroDoEspaco } from '../../../types';

/**
 * Cadastro e edicao de uma oportunidade (fase 1 de Comercial, `4.2` / `4.7`;
 * `4.4`/`4.5`/`4.6` cobertos em parte por `observacoes` e `valor_estimado`).
 *
 * ── Tres regras que este arquivo carrega, e o porque ────────────────────────
 * 1. CLIENTE E OBRIGATORIO. `oportunidades.cliente_id` e `NOT NULL` na 0052 --
 *    nao existe negocio sem contraparte. O `<select>` vem da lista JA
 *    CARREGADA; nao ha consulta nova aqui.
 * 2. MOTIVO DA PERDA so aparece quando o estagio e `perdido`. Texto LIVRE, nao
 *    enum: motivos reais variam por ramo, e um enum errado forcaria o usuario a
 *    escolher a opcao menos falsa -- dado pior que nenhum.
 * 3. QUANDO O ESTAGIO VIRA `ganho` OU `perdido`, A UI GRAVA
 *    `data_fechamento = hojeBrasilISO()`. O banco NAO policia essa combinacao
 *    (0052, Bloco C): um check acoplado devolveria 23514 num update que so move
 *    o estagio, porque o idioma de UPDATE parcial deste repo grava campo a
 *    campo. Voltando o estagio para um aberto, a data e LIMPA (`null`) -- senao
 *    ficaria uma data de fechamento num negocio que nao fechou.
 *
 * O RESPONSAVEL vem de `membros_do_espaco` (a RPC), unico caminho: a RLS de
 * `perfis` nao deixa ler a linha do colega. E metadado -- NAO entra em policy
 * nenhuma (molde literal de `metas.responsavel_id`, 0038:61-71).
 *
 * ⚠️ Nenhum identificador aqui se chama `Proposta`: esse nome (e `TipoProposta`,
 * `PropostaChat`, `PropostaArmazenada`) ja e do Consultor IA. `proposta` e
 * valor do ENUM do banco; o tipo TS e `EstagioOportunidade`.
 */

type Erros = { titulo?: string; cliente?: string; valor?: string };

export function AddOportunidadeDialog({
  open,
  onClose,
  onSalvar,
  onExcluir,
  registroEmEdicao = null,
  clientes,
  membros,
  erro = null,
}: {
  open: boolean;
  onClose: () => void;
  onSalvar: (entrada: EntradaDeOportunidade) => void;
  onExcluir?: () => void;
  registroEmEdicao?: Oportunidade | null;
  clientes: readonly Cliente[];
  membros: readonly MembroDoEspaco[];
  erro?: string | null;
}) {
  const formId = useId();
  const editando = registroEmEdicao !== null;

  const [titulo, setTitulo] = useState('');
  const [clienteId, setClienteId] = useState('');
  const [estagio, setEstagio] = useState<EstagioOportunidade>('lead');
  const [valor, setValor] = useState('');
  const [prevista, setPrevista] = useState('');
  const [responsavel, setResponsavel] = useState('');
  const [motivoPerda, setMotivoPerda] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [erros, setErros] = useState<Erros>({});

  useEffect(() => {
    if (!open) return;
    if (registroEmEdicao) {
      setTitulo(registroEmEdicao.titulo);
      setClienteId(registroEmEdicao.cliente_id);
      setEstagio(registroEmEdicao.estagio);
      setValor(numeroParaMascara(registroEmEdicao.valor_estimado));
      setPrevista(registroEmEdicao.data_prevista ?? '');
      setResponsavel(registroEmEdicao.responsavel_id ?? '');
      setMotivoPerda(registroEmEdicao.motivo_perda ?? '');
      setObservacoes(registroEmEdicao.observacoes ?? '');
    } else {
      setTitulo('');
      setClienteId('');
      setEstagio('lead');
      setValor('');
      setPrevista('');
      setResponsavel('');
      setMotivoPerda('');
      setObservacoes('');
    }
    setErros({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, registroEmEdicao?.id]);

  // Campo vazio conta como 0 -- o `default 0` da 0052 existe justamente para
  // deixar cadastrar o lead antes de saber o valor.
  const valorNum = valor.trim() === '' ? 0 : parseValorBRL(valor);
  const fechado = estagio === 'ganho' || estagio === 'perdido';

  function handleSubmit(evento: FormEvent) {
    evento.preventDefault();
    const novos: Erros = {};
    if (titulo.trim() === '') novos.titulo = 'Dê um título à oportunidade.';
    if (clienteId === '') novos.cliente = 'Escolha o cliente desta oportunidade.';
    if (!Number.isFinite(valorNum) || valorNum < 0)
      novos.valor = 'Valor inválido — use um número maior ou igual a zero.';

    if (Object.keys(novos).length > 0) {
      setErros(novos);
      return;
    }

    onSalvar({
      titulo: titulo.trim(),
      cliente_id: clienteId as EntradaDeOportunidade['cliente_id'],
      estagio,
      valor_estimado: valorNum,
      data_prevista: prevista === '' ? null : prevista,
      // Regra 3 do docblock: a UI e quem carimba a data de fechamento.
      data_fechamento: fechado ? (registroEmEdicao?.data_fechamento ?? hojeBrasilISO()) : null,
      responsavel_id: responsavel === '' ? null : (responsavel as EntradaDeOportunidade['responsavel_id']),
      motivo_perda: estagio === 'perdido' && motivoPerda.trim() !== '' ? motivoPerda.trim() : null,
      observacoes: observacoes.trim() === '' ? null : observacoes.trim(),
    });
  }

  const idCliente = `${formId}-cliente`;
  const idEstagio = `${formId}-estagio`;
  const idResponsavel = `${formId}-responsavel`;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      titulo={editando ? 'Editar oportunidade' : 'Nova oportunidade'}
      descricao={
        editando
          ? 'Mova o estágio, ajuste o valor ou registre o desfecho.'
          : 'Um negócio em aberto: com quem, quanto vale e quando deve fechar.'
      }
      footer={
        <div className="flex flex-col gap-3">
          <div className="flex gap-3">
            <Button variant="secondary" fullWidth onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" form={formId} fullWidth>
              {editando ? 'Salvar alterações' : 'Salvar oportunidade'}
            </Button>
          </div>
          {editando && onExcluir ? (
            <BotaoDestrutivo onClick={onExcluir}>Excluir oportunidade</BotaoDestrutivo>
          ) : null}
        </div>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        <Input
          label="Título"
          value={titulo}
          autoComplete="off"
          placeholder="Fornecimento mensal"
          onChange={(e) => {
            setTitulo(e.target.value);
            if (erros.titulo) setErros((p) => ({ ...p, titulo: undefined }));
          }}
          error={erros.titulo}
        />

        <div className="flex flex-col gap-1.5">
          <label htmlFor={idCliente} className="text-xs font-semibold tracking-wide text-text-muted uppercase">
            Cliente
          </label>
          <select
            id={idCliente}
            className={CLASSE_SELECT_VIDRO}
            value={clienteId}
            onChange={(e) => {
              setClienteId(e.target.value);
              if (erros.cliente) setErros((p) => ({ ...p, cliente: undefined }));
            }}
          >
            <option value="">Escolha o cliente…</option>
            {clientes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </select>
          {erros.cliente ? (
            <p role="alert" className="text-sm text-negative">
              {erros.cliente}
            </p>
          ) : null}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={idEstagio} className="text-xs font-semibold tracking-wide text-text-muted uppercase">
              Estágio
            </label>
            <select
              id={idEstagio}
              className={CLASSE_SELECT_VIDRO}
              value={estagio}
              onChange={(e) => setEstagio(e.target.value as EstagioOportunidade)}
            >
              {ESTAGIOS.map((valorEstagio) => (
                <option key={valorEstagio} value={valorEstagio}>
                  {rotuloDoEstagio(valorEstagio)}
                </option>
              ))}
            </select>
          </div>
          <InputMoeda label="Valor estimado" value={valor} onChange={setValor} error={erros.valor} />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Data prevista"
            type="date"
            value={prevista}
            onChange={(e) => setPrevista(e.target.value)}
          />
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor={idResponsavel}
              className="text-xs font-semibold tracking-wide text-text-muted uppercase"
            >
              Responsável
            </label>
            <select
              id={idResponsavel}
              className={CLASSE_SELECT_VIDRO}
              value={responsavel}
              onChange={(e) => setResponsavel(e.target.value)}
            >
              <option value="">Sem responsável</option>
              {membros.map((m) => (
                <option key={m.usuario_id} value={m.usuario_id}>
                  {m.nome ?? 'Sem nome'}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* So quando o desfecho e perda. Texto livre -- ver a regra 2. */}
        {estagio === 'perdido' ? (
          <Input
            label="Motivo da perda"
            value={motivoPerda}
            autoComplete="off"
            placeholder="Preço, prazo, concorrente…"
            onChange={(e) => setMotivoPerda(e.target.value)}
          />
        ) : null}

        <Input
          label="Observações"
          value={observacoes}
          autoComplete="off"
          placeholder="Onde a negociação está"
          onChange={(e) => setObservacoes(e.target.value)}
        />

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

- [ ] **Step 2: Rodar o portão**

```
cd app && npm run lint && npm run build
```
Esperado: limpo, **zero avisos `jsx-a11y` novos** (cada `<select>` tem `<label htmlFor>` — é o que o plugin cobra).

- [ ] **Step 3: Commit**

```bash
git add app/src/features/empresa/components/AddOportunidadeDialog.tsx
git commit -m "feat(empresa): dialogo de oportunidade com estagio, cliente obrigatorio e motivo da perda condicional (fase Comercial, T8)"
```

**Critério de pronto:** build e lint limpos; cliente é obrigatório; "Motivo da perda" só existe quando o estágio é `perdido`; ao salvar em `ganho`/`perdido` a entrada leva `data_fechamento` preenchida, e ao voltar a um estágio aberto ela vai `null`.

---

### Task 9: `ClientesDoEspaco.tsx` — a carteira

**Files:**
- Create: `app/src/features/empresa/components/ClientesDoEspaco.tsx`

**Interfaces:**
- Consumes: `useClientes`, `useOportunidades`, `useCriarCliente`, `useAtualizarCliente`, `useApagarCliente` (T6); `AddClienteDialog` (T7); `oportunidadeAberta` (T2); `ehTabelaAusente` (T3); `mensagemDoBanco` (T4).
- Produces: `export function ClientesDoEspaco({ espacoId }: { espacoId: UUID | null }): JSX.Element;` com `data-testid="clientes"`.

**Decisões que este arquivo carrega:**

- **Guarda de `espacoId === null`** — o padrão do repo é `espacoId === null || isLoading` (`HierarquiaPage.tsx:532`). É o Minor (a) da dívida 76, que a fase de Projetos deixou aberto; **não repita o erro aqui**: sem a guarda, a tela afirma "Nenhum cliente cadastrado ainda." antes de a empresa resolver.
- **A coluna "Em aberto" vem de `useOportunidades`**, a MESMA chave que o painel do funil usa — o React Query dedupe. Enquanto essa query estiver pendente ou em erro, a célula mostra `—`, **nunca `0`**: um zero ali seria afirmação falsa.
- **Excluir nunca é direto no clique** — abre `ConfirmDialog` (molde `ProjetosDoEspaco.tsx:58-62,96-101`). Quando o delete voltar `23001`, o toast de `criarHooksCrud` já traz a frase traduzida na T4.

- [ ] **Step 1: Escrever o componente**

```tsx
// app/src/features/empresa/components/ClientesDoEspaco.tsx
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Button, GlassCard } from '../../../components/ui';
import { RotuloDeMicroprocesso } from './RotuloDeMicroprocesso';
import { AddClienteDialog } from './AddClienteDialog';
import { ConfirmDialog } from '../../gastos/components/ConfirmDialog';
import {
  useApagarCliente,
  useAtualizarCliente,
  useClientes,
  useCriarCliente,
  useMeuVinculo,
  useOportunidades,
} from '../../../lib/hooks';
import { oportunidadeAberta } from '../../../lib/comercial';
import { ehTabelaAusente } from '../../../lib/tabelaAusente';
import { mensagemDoBanco } from '../../../lib/onboarding';
import type { Cliente, EntradaDeCliente } from '../../../lib/services/clientes';
import type { UUID } from '../../../types';

/**
 * A carteira de clientes da empresa (fase 1 de Comercial, 03/09/2026 --
 * microprocesso `4.1` captacao de leads, com `4.3` diagnostico absorvido em
 * `observacoes`; ver `docs/MAPA-DE-PROCESSOS.md`). Abre o setor 4 do mapa, que
 * nao tinha cobertura nenhuma.
 *
 * ATE ESTA FASE O BANCO NAO TINHA NOCAO DE CONTRAPARTE: `transacoes` diz
 * quanto e de que categoria, nunca COM QUEM. Foi por essa falta que a regua de
 * cobranca (`12.2`) e a inadimplencia (`12.6`) ficaram adiadas.
 *
 * LISTA SIMPLES DE PROPOSITO: sem busca, sem paginacao, sem ordenacao
 * alternativa. A empresa alvo tem uma a duas dezenas de clientes. Quando passar
 * disso, entram busca por nome e paginacao -- nao antes.
 *
 * A COLUNA "Em aberto" nao faz consulta nova: ela deriva de `useOportunidades`,
 * a MESMA chave que o painel do funil usa (o React Query serve do cache). Se
 * essa query ainda nao respondeu ou falhou, a celula mostra "—", NUNCA "0" --
 * zero ali seria afirmacao falsa.
 *
 * DEGRADACAO ENQUANTO A 0052 NAO ESTIVER EM PRODUCAO: o select volta PGRST205 e
 * o painel mostra a frase de "ainda nao publicada", diferente da de rede caida
 * -- e ESCONDE "Novo cliente", porque nao se oferece um insert que vai falhar.
 */
export function ClientesDoEspaco({ espacoId }: { espacoId: UUID | null }) {
  const clientes = useClientes(espacoId);
  const oportunidades = useOportunidades(espacoId);
  const { vinculo, isPending: vinculoPending } = useMeuVinculo();
  // Enquanto o vinculo nao resolveu, NINGUEM recebe a acao -- nunca oferecer o
  // que a policy pode recusar (mesma disciplina de `ProjetosDoEspaco.tsx:46-49`).
  const ehDono = !vinculoPending && vinculo?.papel === 'dono';

  const criar = useCriarCliente(espacoId);
  const atualizar = useAtualizarCliente(espacoId);
  const apagar = useApagarCliente(espacoId);

  const [aberto, setAberto] = useState(false);
  const [emEdicao, setEmEdicao] = useState<Cliente | null>(null);
  const [erroForm, setErroForm] = useState<string | null>(null);
  // Excluir NUNCA e direto no clique -- so ABRE o ConfirmDialog.
  const [paraExcluir, setParaExcluir] = useState<Cliente | null>(null);

  const lista = clientes.data ?? [];
  const tabelaAusente = clientes.isError && ehTabelaAusente(clientes.error);
  const podeCadastrar = ehDono && !clientes.isError;
  // "Em aberto" so e um numero confiavel quando o funil carregou.
  const funilConfiavel = oportunidades.isSuccess;

  function abrirNovo() {
    setEmEdicao(null);
    setErroForm(null);
    setAberto(true);
  }

  function abrirEdicao(c: Cliente) {
    setEmEdicao(c);
    setErroForm(null);
    setAberto(true);
  }

  function salvar(entrada: EntradaDeCliente) {
    setErroForm(null);
    const aoErrar = (e: unknown) => setErroForm(mensagemDoBanco(e));
    const aoConcluir = () => setAberto(false);
    if (emEdicao) {
      atualizar.mutate(
        { id: emEdicao.id, alteracoes: entrada },
        { onSuccess: aoConcluir, onError: aoErrar },
      );
    } else {
      criar.mutate(entrada, { onSuccess: aoConcluir, onError: aoErrar });
    }
  }

  function abertasDoCliente(clienteId: UUID): number {
    return (oportunidades.data ?? []).filter((o) => o.cliente_id === clienteId && oportunidadeAberta(o.estagio))
      .length;
  }

  return (
    <GlassCard padding="none" data-testid="clientes" className="overflow-x-auto">
      <div className="flex flex-col gap-1 px-5 pt-5 sm:px-6 sm:pt-6">
        <RotuloDeMicroprocesso codigo="4.1" texto="carteira de clientes" />
        <div className="flex flex-wrap items-start justify-between gap-3 pt-2">
          <h2 className="text-lg font-semibold text-text-primary">Clientes</h2>
          {podeCadastrar ? (
            <Button type="button" onClick={abrirNovo}>
              <Plus size={16} aria-hidden /> Novo cliente
            </Button>
          ) : null}
        </div>
      </div>

      {espacoId === null || clientes.isLoading ? (
        <div className="p-5 sm:p-6" role="status" aria-live="polite">
          <span className="sr-only">Carregando os clientes…</span>
          <div className="h-24 animate-pulse rounded-glass-sm bg-surface-sunken" />
        </div>
      ) : clientes.isError && lista.length === 0 ? (
        // So substitui a tabela pelo alerta quando NAO ha dado bom para
        // mostrar -- um refetch que falha nao pode apagar uma lista que ja
        // carregou. Nunca uma tabela pela metade com "—" que se le como fato.
        <p role="alert" className="p-5 text-sm text-negative sm:p-6">
          {tabelaAusente
            ? 'A carteira de clientes ainda não foi publicada nesta empresa. Fale com quem cuida do sistema.'
            : 'Não consegui carregar os clientes agora.'}
        </p>
      ) : lista.length === 0 ? (
        <div className="p-5 sm:p-6">
          <p className="text-sm text-text-secondary">Nenhum cliente cadastrado ainda.</p>
          {ehDono ? (
            <p className="pt-1 text-sm text-text-muted">
              Cadastre quem a empresa atende — é o cliente que amarra as oportunidades do funil.
            </p>
          ) : null}
        </div>
      ) : (
        <table className="w-full min-w-[720px] border-collapse text-sm">
          <caption className="sr-only">
            Clientes da empresa, com e-mail, telefone e quantas oportunidades em aberto cada um tem.
          </caption>
          <thead>
            <tr className="num border-b border-border-glass text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase">
              <th scope="col" className="px-5 py-3 text-left sm:px-6">Cliente</th>
              <th scope="col" className="px-3 py-3 text-left">E-mail</th>
              <th scope="col" className="px-3 py-3 text-left">Telefone</th>
              <th scope="col" className="px-5 py-3 text-right sm:px-6">Em aberto</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((c) => (
              <tr key={c.id} className="border-b border-border-glass/60 last:border-0">
                <th scope="row" className="px-5 py-3 text-left font-medium text-text-primary sm:px-6">
                  {ehDono ? (
                    <button
                      type="button"
                      onClick={() => abrirEdicao(c)}
                      className="rounded-control text-left underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
                    >
                      {c.nome}
                    </button>
                  ) : (
                    c.nome
                  )}
                </th>
                <td className="px-3 py-3 text-left text-text-secondary">{c.email ?? '—'}</td>
                <td className="px-3 py-3 text-left text-text-secondary">{c.telefone ?? '—'}</td>
                <td className="num font-dado px-5 py-3 text-right text-text-secondary sm:px-6">
                  {funilConfiavel ? abertasDoCliente(c.id) : '—'}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr data-testid="clientes-total" className="border-t border-border-glass bg-surface-sunken/40">
              <th
                scope="row"
                className="num font-dado px-5 py-3 text-left text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase sm:px-6"
              >
                {lista.length === 1 ? '1 cliente' : `${lista.length} clientes`}
              </th>
              <td className="px-3 py-3" />
              <td className="px-3 py-3" />
              <td className="px-5 py-3 sm:px-6" />
            </tr>
          </tfoot>
        </table>
      )}

      {podeCadastrar || emEdicao ? (
        <AddClienteDialog
          open={aberto}
          onClose={() => setAberto(false)}
          onSalvar={salvar}
          onExcluir={
            emEdicao
              ? () => {
                  setAberto(false);
                  setParaExcluir(emEdicao);
                }
              : undefined
          }
          registroEmEdicao={emEdicao}
          clientes={lista}
          erro={erroForm}
        />
      ) : null}

      <ConfirmDialog
        open={paraExcluir !== null}
        onClose={() => setParaExcluir(null)}
        titulo="Excluir cliente"
        descricao={`"${paraExcluir?.nome ?? ''}" sai da carteira. Se ele tiver oportunidades registradas, o banco recusa — encerre-as antes.`}
        rotuloConfirmar="Excluir cliente"
        onConfirmar={() => {
          const alvo = paraExcluir;
          setParaExcluir(null);
          if (alvo) apagar.mutate(alvo.id);
        }}
      />
    </GlassCard>
  );
}
```

- [ ] **Step 2: Conferir a API real do `ConfirmDialog`**

```
cd app && grep -n "export function ConfirmDialog" -A 20 src/features/gastos/components/ConfirmDialog.tsx
```
Ajuste os nomes das props ao que o arquivo realmente expõe (o molde vivo é `ProjetosDoEspaco.tsx:286-293`). **Não invente prop nova**; se a API diferir, use a de lá literalmente.

- [ ] **Step 3: Rodar o portão**

```
cd app && npm run lint && npm run build
```
Esperado: limpo, zero avisos `jsx-a11y` novos.

- [ ] **Step 4: Commit**

```bash
git add app/src/features/empresa/components/ClientesDoEspaco.tsx
git commit -m "feat(empresa): painel da carteira de clientes com contagem de oportunidades em aberto e degradacao honesta (fase Comercial, T9)"
```

**Critério de pronto:** build e lint limpos; com `espacoId === null` a tela mostra o skeleton, **não** o vazio; "Em aberto" mostra `—` (nunca `0`) enquanto o funil não carregou; "Novo cliente" só aparece para o dono **e** some quando a query está em erro.

---

### Task 10: `OportunidadesDoEspaco.tsx` — a tabela AGRUPADA por estágio

**REQUIRED SUB-SKILL:** carregue `frontend-design` antes de escrever o JSX. **Esta é a tela da fase.** Releia a "Direção de design" acima, em especial: **sem cor categórica por estágio** (dívida 53, confirmada pelo dono em 02/09) — estágio ganha **peso tipográfico e ordem**, e a única cor semântica é `text-positive`/`text-negative` sobre dinheiro.

**Files:**
- Create: `app/src/features/empresa/components/OportunidadesDoEspaco.tsx`

**Interfaces:**
- Consumes: `agruparPorEstagio`, `rotuloDoEstagio`, `totalDoFunil` (T2); os hooks de T6; `useMembros` (`lib/hooks`, de `useEspacoGestao.ts:61`); `AddOportunidadeDialog` (T8); `ehTabelaAusente` (T3).
- Produces: `export function OportunidadesDoEspaco({ espacoId }: { espacoId: UUID | null }): JSX.Element;` com `data-testid="oportunidades"`, um `<tbody data-testid={`grupo-${estagio}`}>` por estágio e `data-testid="funil-total"` no rodapé.

**Não é kanban, e isso é política, não gosto:** a política de teste vigente é "unit nas puras + UM smoke; nada de simular ponteiro, arrasto, hover". O repo tem `dnd-kit`, mas arrastar é justamente o que não se prova. **Mudar de estágio é abrir o diálogo pelo título da linha** — um clique, que o smoke alcança. Kanban fica para a fase 2 (dívida 83).

- [ ] **Step 1: Escrever o componente**

```tsx
// app/src/features/empresa/components/OportunidadesDoEspaco.tsx
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Button, GlassCard } from '../../../components/ui';
import { RotuloDeMicroprocesso } from './RotuloDeMicroprocesso';
import { AddOportunidadeDialog } from './AddOportunidadeDialog';
import { ConfirmDialog } from '../../gastos/components/ConfirmDialog';
import {
  useApagarOportunidade,
  useAtualizarOportunidade,
  useClientes,
  useCriarOportunidade,
  useMembros,
  useMeuVinculo,
  useOportunidades,
} from '../../../lib/hooks';
import { agruparPorEstagio, rotuloDoEstagio, totalDoFunil } from '../../../lib/comercial';
import { ehTabelaAusente } from '../../../lib/tabelaAusente';
import { formatBRL, formatData } from '../../../lib/format';
import { mensagemDoBanco } from '../../../lib/onboarding';
import type { EntradaDeOportunidade, Oportunidade } from '../../../lib/services/oportunidades';
import type { UUID } from '../../../types';

/**
 * O funil comercial (fase 1 de Comercial, 03/09/2026 -- microprocessos `4.2`
 * qualificacao e `4.7` registro de ganho ou perda; `4.4` montagem da solucao,
 * `4.5` valor da proposta e `4.6` negociacao cobertos EM PARTE, por
 * `observacoes` e `valor_estimado`). Ver `docs/MAPA-DE-PROCESSOS.md:58`.
 *
 * ── UMA TABELA COM UM `<tbody>` POR ESTAGIO, nao um kanban ──────────────────
 * A ordem dos grupos vem de `ESTAGIOS` (`lib/comercial.ts`), que espelha o enum
 * da 0052. `agruparPorEstagio` devolve TAMBEM os grupos vazios, de proposito: um
 * funil sem nenhum "qualificado" e o fato que revela o gargalo.
 *
 * SEM COR CATEGORICA POR ESTAGIO (divida 53, o dono confirmou em 02/09 que
 * fica): a paleta categorica de setor ja colide com a semantica de dinheiro --
 * "Vendas", no indice 7, sai VERMELHO. Estagio ganha PESO TIPOGRAFICO e ORDEM.
 * A unica cor semantica aqui e `text-positive`/`text-negative`, e so sobre o
 * subtotal de ganho e de perdido, que e dinheiro de verdade.
 *
 * NAO E KANBAN, e isso e POLITICA, nao gosto: a politica de teste vigente e
 * "unit nas puras + UM smoke; nada de simular ponteiro, arrasto, hover". O repo
 * tem `dnd-kit`, mas arrastar e justamente o que nao se prova.
 *
 * LISTA SIMPLES DE PROPOSITO: sem busca, sem paginacao. Uma a duas dezenas de
 * negocios. Quando passar disso, entram busca e paginacao -- nao antes.
 *
 * O RESPONSAVEL vem da RPC `membros_do_espaco` (`useMembros`), unico caminho:
 * a RLS de `perfis` nao deixa ler a linha do colega.
 */
export function OportunidadesDoEspaco({ espacoId }: { espacoId: UUID | null }) {
  const oportunidades = useOportunidades(espacoId);
  const clientes = useClientes(espacoId);
  const membros = useMembros(espacoId);
  const { vinculo, isPending: vinculoPending } = useMeuVinculo();
  const ehDono = !vinculoPending && vinculo?.papel === 'dono';

  const criar = useCriarOportunidade(espacoId);
  const atualizar = useAtualizarOportunidade(espacoId);
  const apagar = useApagarOportunidade(espacoId);

  const [aberto, setAberto] = useState(false);
  const [emEdicao, setEmEdicao] = useState<Oportunidade | null>(null);
  const [erroForm, setErroForm] = useState<string | null>(null);
  const [paraExcluir, setParaExcluir] = useState<Oportunidade | null>(null);

  const lista = oportunidades.data ?? [];
  const grupos = agruparPorEstagio(lista);
  const funil = totalDoFunil(lista);
  const tabelaAusente = oportunidades.isError && ehTabelaAusente(oportunidades.error);
  // Sem cliente cadastrado nao ha o que cadastrar: `cliente_id` e NOT NULL.
  const temCliente = (clientes.data ?? []).length > 0;
  const podeCadastrar = ehDono && !oportunidades.isError && temCliente;

  function abrirNovo() {
    setEmEdicao(null);
    setErroForm(null);
    setAberto(true);
  }

  function abrirEdicao(o: Oportunidade) {
    setEmEdicao(o);
    setErroForm(null);
    setAberto(true);
  }

  function salvar(entrada: EntradaDeOportunidade) {
    setErroForm(null);
    const aoErrar = (e: unknown) => setErroForm(mensagemDoBanco(e));
    const aoConcluir = () => setAberto(false);
    if (emEdicao) {
      atualizar.mutate({ id: emEdicao.id, alteracoes: entrada }, { onSuccess: aoConcluir, onError: aoErrar });
    } else {
      criar.mutate(entrada, { onSuccess: aoConcluir, onError: aoErrar });
    }
  }

  function nomeDoResponsavel(id: UUID | null): string {
    if (id === null) return '—';
    return (membros.data ?? []).find((m) => m.usuario_id === id)?.nome ?? '—';
  }

  return (
    <GlassCard padding="none" data-testid="oportunidades" className="overflow-x-auto">
      <div className="flex flex-col gap-1 px-5 pt-5 sm:px-6 sm:pt-6">
        <RotuloDeMicroprocesso codigo="4.2 · 4.7" texto="funil comercial" />
        <div className="flex flex-wrap items-start justify-between gap-3 pt-2">
          <h2 className="text-lg font-semibold text-text-primary">Oportunidades</h2>
          {podeCadastrar ? (
            <Button type="button" onClick={abrirNovo}>
              <Plus size={16} aria-hidden /> Nova oportunidade
            </Button>
          ) : null}
        </div>
      </div>

      {espacoId === null || oportunidades.isLoading ? (
        <div className="p-5 sm:p-6" role="status" aria-live="polite">
          <span className="sr-only">Carregando o funil…</span>
          <div className="h-24 animate-pulse rounded-glass-sm bg-surface-sunken" />
        </div>
      ) : oportunidades.isError && lista.length === 0 ? (
        <p role="alert" className="p-5 text-sm text-negative sm:p-6">
          {tabelaAusente
            ? 'O funil comercial ainda não foi publicado nesta empresa. Fale com quem cuida do sistema.'
            : 'Não consegui carregar as oportunidades agora.'}
        </p>
      ) : lista.length === 0 ? (
        <div className="p-5 sm:p-6">
          <p className="text-sm text-text-secondary">Nenhuma oportunidade no funil ainda.</p>
          {ehDono ? (
            <p className="pt-1 text-sm text-text-muted">
              {temCliente
                ? 'Cadastre um negócio em aberto com o valor estimado — o funil soma o que está em jogo.'
                : 'Cadastre um cliente primeiro, na sub-aba Clientes — toda oportunidade pertence a alguém.'}
            </p>
          ) : null}
        </div>
      ) : (
        <table className="w-full min-w-[720px] border-collapse text-sm">
          <caption className="sr-only">
            Oportunidades da empresa agrupadas por estágio do funil, com cliente, valor estimado,
            responsável e data prevista.
          </caption>
          <thead>
            <tr className="num border-b border-border-glass text-[9.5px] font-semibold tracking-[0.16em] text-text-muted uppercase">
              <th scope="col" className="px-5 py-3 text-left sm:px-6">Título</th>
              <th scope="col" className="px-3 py-3 text-left">Cliente</th>
              <th scope="col" className="px-3 py-3 text-right">Valor estimado</th>
              <th scope="col" className="px-3 py-3 text-left">Responsável</th>
              <th scope="col" className="px-5 py-3 text-right sm:px-6">Prevista</th>
            </tr>
          </thead>

          {grupos.map((grupo) => (
            <tbody key={grupo.estagio} data-testid={`grupo-${grupo.estagio}`}>
              {/* Cabecalho do grupo: rotulo + subtotal. Peso e caixa alta
                  separam o grupo -- nao cor. */}
              <tr className="border-y border-border-glass bg-surface-sunken/40">
                <th
                  scope="colgroup"
                  colSpan={2}
                  className="px-5 py-2 text-left text-[9.5px] font-semibold tracking-[0.16em] text-text-primary uppercase sm:px-6"
                >
                  {rotuloDoEstagio(grupo.estagio)}
                  <span className="pl-2 font-normal text-text-muted normal-case">
                    {grupo.itens.length === 1 ? '1 negócio' : `${grupo.itens.length} negócios`}
                  </span>
                </th>
                <td className="num font-dado px-3 py-2 text-right font-semibold text-text-secondary">
                  {formatBRL(grupo.totalCent / 100)}
                </td>
                <td className="px-3 py-2" />
                <td className="px-5 py-2 sm:px-6" />
              </tr>

              {grupo.itens.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-3 text-sm text-text-muted sm:px-6">
                    {/* O grupo VAZIO fica na tela de proposito: e ele que
                        mostra o buraco do funil. */}
                    nenhum negócio nesta etapa
                  </td>
                </tr>
              ) : (
                grupo.itens.map((o) => (
                  <tr key={o.id} className="border-b border-border-glass/60 last:border-0">
                    <th scope="row" className="px-5 py-3 text-left font-medium text-text-primary sm:px-6">
                      {ehDono ? (
                        <button
                          type="button"
                          onClick={() => abrirEdicao(o)}
                          className="rounded-control text-left underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
                        >
                          {o.titulo}
                        </button>
                      ) : (
                        o.titulo
                      )}
                    </th>
                    <td className="px-3 py-3 text-left text-text-secondary">{o.cliente?.nome ?? '—'}</td>
                    <td className="num font-dado px-3 py-3 text-right text-text-secondary">
                      {formatBRL(o.valor_estimado)}
                    </td>
                    <td className="px-3 py-3 text-left text-text-secondary">
                      {nomeDoResponsavel(o.responsavel_id)}
                    </td>
                    <td className="num font-dado px-5 py-3 text-right text-text-muted sm:px-6">
                      {o.data_prevista === null ? '—' : formatData(o.data_prevista)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          ))}

          <tfoot>
            <tr data-testid="funil-total" className="border-t border-border-glass bg-surface-sunken/40">
              <th
                scope="row"
                colSpan={5}
                className="num font-dado px-5 py-3 text-left text-text-secondary sm:px-6"
              >
                {/* A resposta de uma linha a pergunta que um funil existe para
                    responder: quanto esta em jogo AGORA. Ganho e perdido nao
                    entram -- eles ja sairam do pipeline. */}
                pipeline: <strong className="text-text-primary">{formatBRL(funil.abertasCent / 100)}</strong>{' '}
                em{' '}
                {funil.quantidadeAbertas === 1
                  ? '1 oportunidade aberta'
                  : `${funil.quantidadeAbertas} oportunidades abertas`}
              </th>
            </tr>
          </tfoot>
        </table>
      )}

      {podeCadastrar || emEdicao ? (
        <AddOportunidadeDialog
          open={aberto}
          onClose={() => setAberto(false)}
          onSalvar={salvar}
          onExcluir={
            emEdicao
              ? () => {
                  setAberto(false);
                  setParaExcluir(emEdicao);
                }
              : undefined
          }
          registroEmEdicao={emEdicao}
          clientes={clientes.data ?? []}
          membros={membros.data ?? []}
          erro={erroForm}
        />
      ) : null}

      <ConfirmDialog
        open={paraExcluir !== null}
        onClose={() => setParaExcluir(null)}
        titulo="Excluir oportunidade"
        descricao={`"${paraExcluir?.titulo ?? ''}" sai do funil. Isso não pode ser desfeito.`}
        rotuloConfirmar="Excluir oportunidade"
        onConfirmar={() => {
          const alvo = paraExcluir;
          setParaExcluir(null);
          if (alvo) apagar.mutate(alvo.id);
        }}
      />
    </GlassCard>
  );
}
```

- [ ] **Step 2: Conferir a API real do `ConfirmDialog`** (mesmo comando da T9, Step 2) e ajustar as props ao que o arquivo expõe. **Não invente prop nova.**

- [ ] **Step 3: Rodar o portão**

```
cd app && npm run lint && npm run build
```
Esperado: limpo, zero avisos `jsx-a11y` novos.

- [ ] **Step 4: Commit**

```bash
git add app/src/features/empresa/components/OportunidadesDoEspaco.tsx
git commit -m "feat(empresa): funil em tabela agrupada por estagio, com subtotal por grupo e rodape do pipeline (fase Comercial, T10)"
```

**Critério de pronto:** build e lint limpos; **os cinco grupos aparecem sempre**, inclusive os vazios; nenhuma cor por estágio; o rodapé soma **só as abertas**; "Nova oportunidade" só aparece para o dono, com a query saudável **e** com pelo menos um cliente cadastrado.

---

### Task 11: A 10ª aba nasce — `ComercialPage`, rota, preview, `lazy` e o item de navegação

**Files:**
- Create: `app/src/features/empresa/pages/ComercialPage.tsx`
- Modify: `app/src/routes/paths.ts` (duas entradas: `empresaComercial` junto dos irmãos em `:99-117`; `previewEmpresaComercial` junto dos irmãos em `:139-147`)
- Modify: `app/src/features/empresa/lazy.ts` (um `lazy()` novo ao fim)
- Modify: `app/src/routes/router.tsx` (rota real ao lado de `paths.empresaContas:582`; rota de preview no molde de `previewEmpresaOrcamento:478-498`)
- Modify: `app/src/features/empresa/itensDeNavegacao.ts:60-69` (um item ao FIM do grupo `operacao`)

**Interfaces:**
- Consumes: `ClientesDoEspaco` (T9), `OportunidadesDoEspaco` (T10).
- Produces: `export function ComercialPage(): JSX.Element;`; `paths.empresaComercial === '/empresa/comercial'`; `paths.previewEmpresaComercial === '/__preview/empresa-comercial'`; `?aba=clientes|oportunidades` na URL; abas `id="aba-clientes|aba-oportunidades"` com `role="tab"`; painéis `id="painel-clientes|painel-oportunidades"` com `role="tabpanel"`.

⚠️ **Esta tarefa deixa 13 asserções de contagem de nav VERMELHAS de propósito.** Uma 10ª aba quebra `visual/empresa-shell.spec.ts`, `nav-retratil`, `nav-gaveta`, `nav-por-permissao` e `paleta`. **A Tarefa 12 é o conserto e não pode ser pulada.** Não feche a fase com elas vermelhas.

⚠️ **Acrescentar ao FIM do grupo `operacao`, nunca intercalar:** o docblock avisa que *"A ORDEM desta lista é contrato"* de duas superfícies (barra lateral e paleta `Ctrl+K`, `itensDeNavegacao.ts:51-53`). Ao fim do grupo, nenhum item existente muda de posição — só Hierarquia desliza do índice 8 para o 9, e a T12 trata isso.

⚠️ **Sem `emDesenvolvimento`** (`itensDeNavegacao.ts:47`): a aba nasce funcional.

- [ ] **Step 1: Ver o estado atual (o verde que esta tarefa vai quebrar)**

```
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/nav-retratil.spec.ts
```
Esperado agora: **tudo verde**. Anote o número — depois do Step 6 ele passa a falhar, e é a Tarefa 12 que conserta.

- [ ] **Step 2: `paths.ts`**

Junto dos irmãos de `/empresa/*`, depois de `empresaContas` (`:99`):

```ts
  /**
   * Comercial (fase 1 de Comercial, 03/09/2026) — a 10ª aba. Carteira de
   * clientes (`4.1`) e funil de oportunidades (`4.2`/`4.7`), o setor 4 do
   * `docs/MAPA-DE-PROCESSOS.md`, que não tinha cobertura nenhuma. Duas
   * sub-abas em `?aba=`, default `oportunidades`.
   */
  empresaComercial: '/empresa/comercial',
```

E junto dos irmãos de preview, depois de `previewEmpresaContas` (`:139`):

```ts
  /** Preview de DEV da aba Comercial (fase 1 de Comercial), sem sessão. Igual às outras `__preview`. */
  previewEmpresaComercial: '/__preview/empresa-comercial',
```

- [ ] **Step 3: `lazy.ts`**

Ao fim de `app/src/features/empresa/lazy.ts`:

```ts
/**
 * `ComercialPage` (fase 1 de Comercial, 03/09) — serve `empresaComercial`. Aba
 * nova: carteira de clientes + funil de oportunidades, em duas sub-abas. Mesmo
 * raciocínio de code-splitting das páginas acima: fora do barril estático
 * (`features/empresa/index.ts` reexporta de forma ESTÁTICA e traria o chunk
 * inteiro), `lazy()` próprio.
 */
export const ComercialPage = lazy(() =>
  import('./pages/ComercialPage').then((m) => ({ default: m.ComercialPage })),
);
```

- [ ] **Step 4: `ComercialPage.tsx`**

```tsx
// app/src/features/empresa/pages/ComercialPage.tsx
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { cn } from '../../../components/ui';
import { useEspacoAtivo } from '../../../lib/espacoAtivoContexto';
import { ClientesDoEspaco } from '../components/ClientesDoEspaco';
import { OportunidadesDoEspaco } from '../components/OportunidadesDoEspaco';

/**
 * Comercial — CRM e prospecção (setor 4 do `docs/MAPA-DE-PROCESSOS.md`, fase 1,
 * 03/09/2026). A 10ª aba do Volt Empresa, e a primeira cobertura do setor: um
 * grep por cliente/lead/oportunidade em `supabase/` inteiro devolvia UM match,
 * e era prosa num README.
 *
 * Microprocessos: `4.1` captação de leads e `4.2` qualificação (sub-aba
 * Oportunidades, junto com `4.7` registro de ganho ou perda), `4.1`/`4.3` na
 * sub-aba Clientes. `4.4` montagem da solução, `4.5` valor da proposta e `4.6`
 * negociação ficam cobertos EM PARTE — texto livre e valor estimado.
 *
 * DEFAULT `'oportunidades'`: é o funil que se abre todo dia; o cadastro de
 * cliente é meio, não fim.
 *
 * O mecanismo de sub-abas é o de `OrcamentoPage.tsx:35-113` (que copiou
 * `PendenciasPage.tsx:103-116,427-453`), COPIADO e não inventado:
 * `role="tablist"`, par `aria-selected`/`aria-controls`, estado na URL via
 * `?aba=` com `replace: true`, e só o painel ativo MONTADO — o que também faz o
 * erro de uma sub-aba não alcançar a outra enquanto a 0052 não estiver em
 * produção.
 */

const ABAS = [
  { id: 'clientes', rotulo: 'Clientes' },
  { id: 'oportunidades', rotulo: 'Oportunidades' },
] as const;

type AbaId = (typeof ABAS)[number]['id'];

function ehAbaId(valor: string | null): valor is AbaId {
  return valor === 'clientes' || valor === 'oportunidades';
}

export function ComercialPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const abaParam = searchParams.get('aba');
  const aba: AbaId = ehAbaId(abaParam) ? abaParam : 'oportunidades';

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

  return (
    <div className="flex flex-col gap-6 p-6 lg:p-8">
      {/* header removido -- título vem da Topbar (AppShellEmpresa) */}

      <div role="tablist" aria-label="Comercial" className="flex gap-6 border-b border-border-glass text-sm">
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
        {aba === 'clientes' && <ClientesDoEspaco espacoId={espacoId} />}
        {aba === 'oportunidades' && <OportunidadesDoEspaco espacoId={espacoId} />}
      </PainelQueEntra>
    </div>
  );
}

/**
 * Fade curto + subida de 4px na montagem de cada painel. Nada de biblioteca de
 * animação — é o idioma que `Eclusa.tsx:96` e `Mar.tsx:136` já usam, com
 * `motion-reduce:transition-none` para quem pediu menos movimento no sistema.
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

- [ ] **Step 5: `router.tsx` — a rota real e a de preview**

Import: acrescentar `ComercialPage` à lista que já vem de `features/empresa/lazy`.

Rota real, **depois** de `{ path: paths.empresaContas, element: <ContasPage /> }` (`:582`):

```tsx
          // Comercial (fase 1 de Comercial, 03/09) — a 10ª aba: carteira de
          // clientes e funil de oportunidades, o setor 4 do mapa.
          { path: paths.empresaComercial, element: <ComercialPage /> },
```

Rota de preview, no molde de `previewEmpresaOrcamento` (`:478-498`) — **com o `ContextoEspacoAtivo.Provider`**, sem o qual a página fica com `espacoId: null` e nunca consulta nada:

```tsx
  // Preview de DEV: a aba Comercial (fase 1 de Comercial), sem auth/realtime.
  // Mesmo raciocínio das rotas de preview acima — `ComercialPage` chama
  // `useClientes`/`useOportunidades`/`useMembros` de verdade, então sem um
  // ESPAÇO ATIVO aqui ela ficaria com `espacoId: null` e nunca consultaria nada.
  {
    path: paths.previewEmpresaComercial,
    element: (
      <ContextoEspacoAtivo.Provider
        value={{
          espacoId: 'usuario-mock',
          setEspacoId: () => {},
          ehPessoal: false,
          usuarioId: 'usuario-mock',
        }}
      >
        <AppShellEmpresa />
      </ContextoEspacoAtivo.Provider>
    ),
    errorElement: <RouteErro />,
    children: [{ index: true, element: <ComercialPage /> }],
  },
```

- [ ] **Step 6: `itensDeNavegacao.ts` — o item, ao FIM do grupo `operacao`**

No import do `lucide-react`, acrescentar `Target` (ordem alfabética do arquivo):

```ts
import {
  BarChart3, Hourglass, Landmark, LineChart, MessageSquare, PieChart, Receipt, Scale, Target, Users,
} from 'lucide-react';
```

E o item **depois** de `Contas` (`:64`), ainda dentro do grupo `operacao`:

```ts
    { para: paths.empresaComercial,   rotulo: 'Comercial',   Icone: Target,        grupo: 'operacao' },
```

Acrescentar ao docblock da função (depois do parágrafo da ordem) a linha que explica o crescimento:

```
 * O 10º item, "Comercial", entrou em 03/09 ao FIM do grupo `operacao` (fase 1
 * de Comercial, setor 4 do mapa). Ao fim do grupo, e não intercalado: assim
 * nenhum item existente muda de posição — só "Hierarquia" desliza do índice 8
 * para o 9, e as asserções de contagem foram ajustadas na mesma fase.
```

- [ ] **Step 7: Rodar o portão parcial e ver o VERMELHO esperado**

```
cd app && npm run lint && npm run build
```
Esperado: limpo.

```
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/nav-retratil.spec.ts
```
Esperado agora: **falhas de `toHaveCount(9)` recebendo 10**. Isso é o RED da Tarefa 12 — anote e siga.

- [ ] **Step 8: Commit**

```bash
git add app/src/features/empresa/pages/ComercialPage.tsx app/src/routes/paths.ts app/src/features/empresa/lazy.ts app/src/routes/router.tsx app/src/features/empresa/itensDeNavegacao.ts
git commit -m "feat(empresa): aba Comercial com sub-abas clientes e oportunidades, rota, preview e item de navegacao (fase Comercial, T11)"
```

**Critério de pronto:** build e lint limpos; `/empresa/comercial` abre em **Oportunidades** e a URL vira `?aba=clientes` ao clicar; o item está **ao fim do grupo `operacao`**, sem `emDesenvolvimento`; as asserções de nav estão vermelhas **e isso está anotado para a Tarefa 12**.

---

### Task 12: as 13 asserções de contagem da navegação (9→10 e 8→9)

**Files:**
- Modify: `app/tests/visual/empresa-shell.spec.ts:38,43-45,46,47`
- Modify: `app/tests/visual-empresa/nav-retratil.spec.ts:40,61,180,252`
- Modify: `app/tests/visual-empresa/nav-gaveta.spec.ts:160-164,271-273,289`
- Modify: `app/tests/visual-empresa/nav-por-permissao.spec.ts:71,103`
- Modify: `app/tests/visual-empresa/paleta.spec.ts:182,190,196,212,213,219,224`

Nenhum outro implementador toca estes cinco arquivos. O ajuste é **obrigatório**: sem ele a fase entrega a suíte vermelha (risco 1 da spec, o mais provável e o mais barato de evitar).

⚠️ **O 8 e o 9 têm significados DIFERENTES e não se ajustam com find-and-replace.** Duas populações distintas:

| Mede a nav… | Onde | Hoje | Vira |
|---|---|---|---|
| **SEM Hierarquia** (usuário sem `gerir_pessoas`, `itensDeNavegacao.ts:70-72`) | `nav-por-permissao.spec.ts:71` · `paleta.spec.ts:182,190` | **8** | **9** |
| **COM Hierarquia** | `empresa-shell.spec.ts:46,47` · `nav-retratil.spec.ts:40,61,180,252` · `nav-gaveta.spec.ts:164,273` · `nav-por-permissao.spec.ts:103` · `paleta.spec.ts:212,219` | **9** | **10** |

E há **duas asserções de ÍNDICE** em `paleta.spec.ts` que a tabela da spec não lista e que quebram junto, porque Hierarquia deslizou do índice 8 para o 9:

- `paleta.spec.ts:213` — `expect(rotulosDaBarra[8]).toBe('Hierarquia')` → **`[9]`**
- `paleta.spec.ts:224` — `await expect(destinos.nth(8)).toHaveText('Ir para Hierarquia')` → **`.nth(9)`**

- [ ] **Step 1: Ver o vermelho que a Tarefa 11 deixou (o RED)**

```
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/nav-retratil.spec.ts tests/visual-empresa/nav-gaveta.spec.ts tests/visual-empresa/nav-por-permissao.spec.ts tests/visual-empresa/paleta.spec.ts
```
Esperado: várias falhas, todas de contagem/índice. **Leia a linha `N failed`.** Anote quais testes falharam — a lista tem de bater com a tabela acima; se um teste que não está nela falhar, **pare e investigue**, porque aí é regressão de verdade.

- [ ] **Step 2: `visual/empresa-shell.spec.ts`**

Nome do teste (`:38`), comentário (`:43-45`) e as duas asserções:

```ts
test('os dez itens da navegação estão visíveis ao mesmo tempo', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/__preview/empresa');

  const itens = page.locator('[data-nav-empresa] a');
  // 10 desde a fase Comercial (03/09) — eram 9 desde a Task 16 (Análises), 8
  // desde a Task 8 (Contas), 7 desde a Task 4 (A pagar/A receber/Conferência
  // viraram um item só, "Pendências") — antes eram 9 (por outro motivo).
  await expect(itens).toHaveCount(10);
  for (let i = 0; i < 10; i += 1) {
    await expect(itens.nth(i)).toBeVisible();
  }
});
```

- [ ] **Step 3: `nav-retratil.spec.ts`** — trocar `toHaveCount(9)` por `toHaveCount(10)` nas linhas `:40`, `:61`, `:180` e `:252`. Nas linhas `:250-251`, o comentário diz "os 9 links continuam no DOM"; passa a **10**. Nada mais muda.

- [ ] **Step 4: `nav-gaveta.spec.ts`** — `toHaveCount(9)` → `toHaveCount(10)` em `:164` e `:273`. Ajustar os comentários que narram o número:

```
  // `not.toBeInViewport()` acima passa mesmo ANTES do React terminar de
  // montar os 10 links (vacuamente verdadeiro para um elemento ainda sem
  // filhos) — sem esperar os itens existirem, o `page.evaluate` abaixo corre
  // risco de rodar contra um `<nav>` ainda vazio (`querySelector` devolvendo
  // `null`). Ancorar nos 10 `<a>` antes de medir torna o teste determinístico.
```

```
  // 10 itens (Hierarquia incluída — o `beforeEach` deste arquivo concede
  // `gerir_pessoas`): o pior caso ficou MAIOR que os 608px que a tabela do
  // documento mediu com 9, o que só reforça o transbordamento que este teste
  // reproduz em 360×600.
```

E, em `:289`, o comentário "E o item 'Hierarquia' (9º, o outro apontado no achado)" vira **"(10º…)"**. **Não há asserção numérica de altura neste arquivo** — a única medida é `getComputedStyle(el).overflowY === 'auto'`, que não muda.

- [ ] **Step 5: `nav-por-permissao.spec.ts`** — as duas têm significados opostos:

```ts
test('RPC devolve [] (sem gerir_pessoas): nav SEM Hierarquia — 9 itens, não 10', async ({ page }) => {
```
`:71` → `toHaveCount(9)` (a nav **sem** Hierarquia, que ganhou Comercial). A linha seguinte, `expect(getByRole('link', { name: 'Hierarquia' })).toHaveCount(0)`, **fica como está** — é a âncora negativa, e a positiva é a contagem 9 logo acima.

`:103` → `toHaveCount(10)` (a nav **com** Hierarquia).

- [ ] **Step 6: `paleta.spec.ts`** — quatro contagens e duas de índice:

- `:182` `await expect(barraNaTela).toHaveCount(8);` → **`(9)`** (comentário `// Hierarquia recolhida.` fica).
- `:190` `await expect(destinos).toHaveCount(8);` → **`(9)`**.
- `:196` (nome do segundo teste) `'com gerir_pessoas: a paleta ganha o 9º destino, Hierarquia, no fim da lista, …'` → **`o 10º destino`**.
- `:212` `await expect(barraNaTela).toHaveCount(9);` → **`(10)`**.
- `:213` `expect(rotulosDaBarra[8]).toBe('Hierarquia');` → **`rotulosDaBarra[9]`**.
- `:219` `await expect(destinos).toHaveCount(9);` → **`(10)`**.
- `:224` `await expect(destinos.nth(8)).toHaveText('Ir para Hierarquia');` → **`.nth(9)`**.

E, **no primeiro teste** (o de 9 itens, sem Hierarquia), acrescentar **uma linha** logo depois de `const rotulosDaBarra = await barraNaTela.allTextContents();`:

```ts
  // A aba nova, pelo NOME e na posição contratada (fim do grupo `operacao`,
  // depois de Contas) — fase Comercial, 03/09. É aqui que "Comercial" ganha
  // prova em ROTA REAL: a rota de preview `/__preview/empresa-comercial` não
  // casa com `pathname.startsWith(item.para)` (`TopbarEmpresa.tsx:70-72`), então
  // o smoke da fase não consegue provar o título derivado da nav.
  expect(rotulosDaBarra[4]).toBe('Comercial');
```

- [ ] **Step 7: Rodar os cinco arquivos e ver passar**

```
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/nav-retratil.spec.ts tests/visual-empresa/nav-gaveta.spec.ts tests/visual-empresa/nav-por-permissao.spec.ts tests/visual-empresa/paleta.spec.ts
```
Esperado: **0 failed**.

```
cd app && npx playwright test --project=visual tests/visual/empresa-shell.spec.ts
```
Esperado: **0 failed**.

- [ ] **Step 8: Commit**

```bash
git add app/tests/visual/empresa-shell.spec.ts app/tests/visual-empresa/nav-retratil.spec.ts app/tests/visual-empresa/nav-gaveta.spec.ts app/tests/visual-empresa/nav-por-permissao.spec.ts app/tests/visual-empresa/paleta.spec.ts
git commit -m "test(empresa): nav passa a ter 10 itens (9 sem Hierarquia) e a paleta crava Comercial na posicao contratada (fase Comercial, T12)"
```

**Critério de pronto:** os cinco arquivos verdes; o **8** virou **9** só nos três lugares que medem a nav sem Hierarquia; as duas asserções de índice de `paleta.spec.ts` foram para `9`; a linha nova crava `'Comercial'` em `rotulosDaBarra[4]`.

---

### Task 13: O teste de fumaça da fase — `visual-empresa/comercial.spec.ts`

**Files:**
- Create: `app/tests/visual-empresa/comercial.spec.ts`

Este é **o único** teste de browser da fase (política do dono, 02/09). Um `goto`, **um** clique. Sem formulário, sem arrasto, sem hover.

⚠️ **Correção medida à spec §8.3, asserção 1.** A spec pede que o smoke prove que a topbar diz "Comercial". **Isso é impossível na rota de preview:** `TopbarEmpresa` deriva o título com `pathname.startsWith(item.para)` (`TopbarEmpresa.tsx:70-72`), e `/__preview/empresa-comercial` **não** começa com `/empresa/comercial` — a topbar cai no fallback `'Empresa'` (`:78`), como já acontece em toda rota `__preview`. A prova do nome mudou de lugar, e para melhor: ela agora vive em `paleta.spec.ts` (Tarefa 12, Step 6), em **rota real**, cravando `rotulosDaBarra[4] === 'Comercial'` e a igualdade entre barra e paleta. As asserções 2, 3 e 4 da spec ficam aqui.

- [ ] **Step 1: Escrever o teste**

```ts
// app/tests/visual-empresa/comercial.spec.ts
/**
 * Comercial -- carteira de clientes e funil de oportunidades (fase 1, 03/09,
 * setor 4 do `docs/MAPA-DE-PROCESSOS.md`; microprocessos `4.1` captacao de
 * leads, `4.2` qualificacao e `4.7` registro de ganho ou perda).
 *
 * UM teste de FUMAÇA só (política do dono, 02/09 — "testes bem menores"): as
 * duas sub-abas montam, o negócio cai sob o grupo do estágio dele, e o rodapé
 * do pipeline soma SÓ as abertas. O formulário, o aviso de nome repetido, a
 * troca de estágio e a recusa do `23001` o dono valida à mão pelo roteiro do
 * relatório final.
 *
 * ⚠️ A topbar NÃO diz "Comercial" aqui, e isso não é defeito: rota de preview
 * não casa com `pathname.startsWith(item.para)` (`TopbarEmpresa.tsx:70-72`), e
 * toda `__preview` cai no fallback 'Empresa'. Quem prova o nome do item é
 * `paleta.spec.ts`, em rota real.
 *
 * Molde de mock de rede idêntico a `metas-de-receita.spec.ts` (mesma suíte).
 * `espaco_id` `'usuario-mock'` é o que a rota de preview injeta (`router.tsx`,
 * `previewEmpresaComercial`).
 */
import { expect, test } from 'playwright/test';

const MOMENTO_DOS_MOCKS = new Date('2026-09-15T12:00:00');

const CLIENTE = {
  id: 'cli-1',
  espaco_id: 'usuario-mock',
  nome: 'Padaria Central',
  email: 'contato@padaria.local',
  telefone: '(11) 90000-0000',
  observacoes: null,
  criado_em: '2026-09-02T10:00:00Z',
};

const OPORTUNIDADE_ABERTA = {
  id: 'opo-1',
  espaco_id: 'usuario-mock',
  cliente_id: 'cli-1',
  titulo: 'Fornecimento mensal',
  estagio: 'lead',
  valor_estimado: 15000,
  data_prevista: '2026-10-10',
  data_fechamento: null,
  responsavel_id: null,
  observacoes: null,
  motivo_perda: null,
  criado_em: '2026-09-02T11:00:00Z',
  cliente: { nome: 'Padaria Central' },
};

const OPORTUNIDADE_GANHA = {
  ...OPORTUNIDADE_ABERTA,
  id: 'opo-2',
  titulo: 'Reforma do salao',
  estagio: 'ganho',
  valor_estimado: 40000,
  data_prevista: null,
  data_fechamento: '2026-09-10',
  criado_em: '2026-09-01T11:00:00Z',
};

test('Comercial: o negócio cai sob o grupo do estágio dele e o pipeline soma só as abertas (4.2/4.7)', async ({
  page,
}) => {
  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  for (const tabela of ['categorias', 'setores', 'orcamentos', 'transacoes', 'contas', 'espaco_membros']) {
    await page.route(`**/rest/v1/${tabela}*`, (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
    );
  }
  await page.route('**/rest/v1/rpc/membros_do_espaco*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.route('**/rest/v1/clientes*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CLIENTE]) }),
  );
  await page.route('**/rest/v1/oportunidades*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([OPORTUNIDADE_ABERTA, OPORTUNIDADE_GANHA]),
    }),
  );

  await page.goto('/__preview/empresa-comercial');

  // A sub-aba padrão é o funil -- é ele que se abre todo dia.
  const funil = page.getByTestId('oportunidades');
  await expect(funil).toBeVisible();

  // Cada negócio sob o grupo do estágio DELE. As duas âncoras positivas vêm
  // antes do negativo: as duas linhas existem, cada uma no seu grupo.
  const grupoLead = funil.getByTestId('grupo-lead');
  const grupoGanho = funil.getByTestId('grupo-ganho');
  await expect(grupoLead).toContainText('Fornecimento mensal');
  await expect(grupoGanho).toContainText('Reforma do salao');
  await expect(grupoLead).not.toContainText('Reforma do salao');

  // O grupo VAZIO continua na tela -- é ele que mostra o buraco do funil.
  await expect(funil.getByTestId('grupo-qualificado')).toContainText('nenhum negócio nesta etapa');

  // O rodapé soma SÓ as abertas: 15.000 entra, os 40.000 do ganho não.
  const rodape = funil.getByTestId('funil-total');
  await expect(rodape).toContainText('R$ 15.000,00');
  await expect(rodape).toContainText('1 oportunidade aberta');

  // UM clique -- o teto do teste de fumaça.
  await page.getByRole('tab', { name: 'Clientes' }).click();

  const carteira = page.getByTestId('clientes');
  await expect(carteira).toBeVisible();
  await expect(carteira).toContainText('Padaria Central');
  await expect(carteira).toContainText('1 cliente');
});
```

- [ ] **Step 2: Rodar**

```
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/comercial.spec.ts
```
Esperado: **1 passed**.

Se falhar: **corrija a PÁGINA quando a falha for de comportamento** (o negócio caiu no grupo errado, o pipeline somou o ganho) e **corrija o TESTE só quando for seletor ou formato** (o nome do papel ARIA, o formato do BRL). Se um endpoint não mockado estourar, acrescente-o ao laço — **não** relaxe uma asserção para o teste passar.

- [ ] **Step 3: Commit**

```bash
git add app/tests/visual-empresa/comercial.spec.ts
git commit -m "test(empresa): fumaca da aba Comercial -- negocio sob o grupo certo e pipeline so das abertas (fase Comercial, T13)"
```

**Critério de pronto:** 1 passed; exatamente **um** clique no teste; o `not.toContainText` tem duas âncoras positivas na mesma prova; nenhuma simulação de ponteiro, arrasto ou formulário.

---

### Task 14: Fecho — portão completo, ROADMAP, RETOMAR-AQUI (com "Decisões tomadas sem o dono") e memória

**Files:**
- Modify: `docs/ROADMAP-EMPRESA.md:2430-2436` (o cabeçalho da seção das dívidas 77–85, que hoje diz "SPEC, ainda não implementada")
- Modify: `RETOMAR-AQUI.md` (bloco no topo)
- Create: `C:\Users\felip\.claude\projects\C--Users-felip\memory\project_volt_fase_comercial.md`
- Modify: `C:\Users\felip\.claude\projects\C--Users-felip\memory\MEMORY.md` (uma linha)

⚠️ **As dívidas 77–85 JÁ ESTÃO no ROADMAP** — o commit da spec (`a94ce3c`) as registrou. **Não duplique a tabela.** O que muda aqui é o cabeçalho da seção e, se a execução tiver deixado dívida nova, uma linha a mais.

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
| `unit` | 857 | **≥ 868** (4 da migration `0052` + 5 das puras + 1 de `tabelaAusente` + 1 de `mensagemDoBanco`) |
| `visual-empresa` | 495 | **496** |
| `visual` | 218 + 2 skip | **218 + 2 skip** |

**Falha conhecida, pré-existente:** `visual-empresa/eixo-saida-entrada.spec.ts:155` — strict-mode violation por dois links homônimos. **Não é regressão desta fase**, não conserte aqui, e se ela for a **única** falha de `visual-empresa`, o portão está passado — anote isso por escrito no relatório.

**Flake conhecido:** `visual/mare.spec.ts` (`waitForTimeout` fixo). **Se aparecerem dezenas de falhas de uma vez, ou uma falha que dependa de tempo: re-rode a suíte SOZINHA antes de investigar qualquer coisa.**

- [ ] **Step 2: `docs/ROADMAP-EMPRESA.md` — trocar o cabeçalho da seção**

Substituir as linhas `:2430-2436` (o título com "SPEC, ainda não implementada" e o parágrafo que diz "O plano ainda não foi escrito") por:

```markdown
### Da fase Comercial — clientes e oportunidades (03/09) — IMPLEMENTADA, sem publicar

Spec: `docs/superpowers/specs/2026-09-03-comercial-fase1-design.md` · plano:
`docs/superpowers/plans/2026-09-03-comercial-fase1.md`. Abre o setor 4 do mapa
(Comercial — CRM e prospecção), que não tinha cobertura nenhuma. Decisões do
`/conselho` de 03/09. **O dono estava AUSENTE: toda decisão de produto está
`assumida, revisar na volta do dono`** — a §13 da spec as reúne em formato de
entrevista, e o `RETOMAR-AQUI.md` aponta para lá. A `0052` foi escrita e provada
**só em PGlite**; nada foi publicado e não houve `push`.
```

A tabela de 77 a 85 **fica como está**. Se a execução tiver deixado dívida nova (algo que uma tarefa não conseguiu fechar), acrescente-a como **86**, com o mesmo formato.

- [ ] **Step 3: `RETOMAR-AQUI.md` — bloco no topo, com as duas seções obrigatórias**

Bloco **no topo**, com: fase fechada, os hashes das 13 tarefas de execução, os três números do portão, a falha pré-existente registrada, e — em destaque — **as `0051` e `0052` não aplicadas em produção, nada publicado (sem push)**.

Mais estas duas seções, que **não são opcionais** (o dono está ausente):

```markdown
## ⚠️ Decisões tomadas sem o dono — leia antes de qualquer coisa

Nenhuma decisão de produto desta fase passou por `AskUserQuestion`. Todas estão
`assumidas, revisar na volta do dono`, e a lista completa, em formato de
entrevista (com a alternativa descartada e o custo de reverter cada uma), está
na **§13 de `docs/superpowers/specs/2026-09-03-comercial-fase1-design.md`** —
nove perguntas. Entre por lá.

As três mais prováveis de ele reverter, em ordem:

1. **Escrita só do dono, sem verbo `gerir_comercial`** (§13, pergunta 6). Um
   projeto se cadastra por trimestre; **uma oportunidade um vendedor mexe todo
   dia**. Reverter custa UMA migration reescrevendo três policies — nenhum dado
   migra.
2. **Nome de cliente não é único; colisão é aviso, não bloqueio** (pergunta 3).
   Duplicatas vão existir e esta fase não entrega ferramenta de mesclar.
3. **`documento` (CPF/CNPJ) fora da fase 1** (pergunta 2). Barato de trazer;
   a pergunta difícil junto é quem pode ver CPF de cliente.

## Roteiro de validação manual (5 passos)

1. Abrir **Comercial** e conferir que a tela abre em **Oportunidades**; trocar
   para **Clientes** vendo a URL mudar (`?aba=clientes`) e o painel entrar com o
   fade curto.
2. **Cadastrar um cliente.** Depois clicar em "Novo cliente" de novo e digitar o
   **mesmo nome**: o aviso *"já existe um cliente com esse nome — confira se não
   é o mesmo"* aparece abaixo do campo **e o botão Salvar continua habilitado**.
   Salvar mesmo assim — os dois têm de coexistir.
3. **Criar uma oportunidade** para esse cliente, com valor estimado, e conferir
   que ela nasce sob o grupo **Lead**.
4. Abrir a oportunidade pelo título, **mover o estágio para Ganho** e salvar:
   ela muda de grupo, e o rodapé **pipeline** deixa de contá-la (o valor cai e a
   contagem de abertas diminui).
5. Tentar **apagar o cliente** com a oportunidade viva: tem de aparecer *"Este
   cliente tem oportunidades registradas — encerre-as antes de apagar."*
   Apagar a oportunidade e repetir — aí o cliente sai.

**Se a aba mostrar "ainda não foi publicada":** é o esperado. A `0052` não foi
aplicada em produção, e a aplicação exige autorização explícita dele (Tarefa 15
do plano). Nesse estado, os passos 2 a 5 do roteiro rodam só depois da aplicação.
```

- [ ] **Step 4: Memória**

Criar `C:\Users\felip\.claude\projects\C--Users-felip\memory\project_volt_fase_comercial.md` (frontmatter no molde dos outros arquivos de `memory/`: `name`, `description`, `metadata` com `node_type: memory`, `type: project`) cobrindo:

- o que a fase abriu (setor 4, o primeiro registro de **contraparte** que o banco tem — a falta que adiou `12.2` e `12.6`);
- que o **dono estava ausente** e as decisões estão assumidas, com o ponteiro para a §13 da spec;
- as decisões do conselho C1–C6 em uma linha cada;
- o estado da **`0052`: escrita e provada em PGlite, NÃO aplicada** — e que a fila local passou a **duas** (`0051` + `0052`);
- o achado técnico que vale para a próxima fase: **`on delete restrict` devolve `23001`, não `23503`** (a `0049:25` diz o contrário para outro cenário);
- que a `mensagemDoBanco` de `23503` é **guardada pelo nome da constraint** porque ela serve sete telas;
- o que a fase 2 herda (dívida 83).

Acrescentar uma linha em `MEMORY.md`:

```markdown
- [project-volt-fase-comercial](project_volt_fase_comercial.md) — fase 1 de Comercial (03/09): aba nova com carteira de clientes e funil por estagio; decisoes tomadas SEM o dono (§13 da spec); migration 0052 provada em PGlite, NAO aplicada, sem push
```

- [ ] **Step 5: Commit**

```bash
git add docs/ROADMAP-EMPRESA.md RETOMAR-AQUI.md
git commit -m "docs: fecho da fase Comercial -- retomada com as decisoes tomadas sem o dono; 0052 fica sem aplicar em producao (fase Comercial, T14)"
```

- [ ] **Step 6: Relatório final ao dono**

Entregue os três números do portão por escrito, a falha pré-existente nomeada, o estado das duas migrations na fila, **o ponteiro para a §13 da spec** e o roteiro de 5 passos do Step 3. **Nada de `git push`.**

**Critério de pronto:** os três números anotados por escrito; ROADMAP, RETOMAR-AQUI e memória atualizados; o `RETOMAR-AQUI.md` tem a seção **"Decisões tomadas sem o dono"** e o roteiro manual; **nenhum `git push`**; a `0052` **não** aplicada em produção; `scratchpad/` intocado.

---

### Task 15: Aplicar a `0052` em produção — ⚠️ EXIGE AUTORIZAÇÃO EXPLÍCITA DO DONO NA HORA

**Esta tarefa NÃO faz parte da execução do plano.** Ela existe escrita para que, quando o dono disparar, ninguém improvise. Commit e push não implicam aplicação; a ordem vigente é **não publicar**.

**Pré-condições, todas obrigatórias:**

1. O dono autorizou **naquela conversa**, com estas palavras ou equivalente. Autorização de fase anterior não conta, e este plano **não é** autorização.
2. As Tarefas 1–14 estão fechadas e o portão verde.
3. **Decidir junto o que fazer com a `0051`**, que continua na fila: são **duas** migrations locais não aplicadas, e a ordem entre elas importa só por número — não há dependência de uma na outra.
4. Front e migration andam juntos: se a `0052` for aplicada, a aba Comercial vai junto no mesmo empurrão.

**Procedimento — não pule nenhum passo:**

- [ ] **Passo 1 — Ensaio a seco, ANTES de qualquer escrita.** Imprima a lista de instruções que o aplicador separou do arquivo e **confira uma a uma contra `0052_comercial.sql`**, contando o total esperado antes de olhar o relatado. Foi assim que se pegou a `0019` descartando **em silêncio** todo comando precedido de comentário (14 reportadas, 24 reais) — teria criado a tabela **sem RLS, sem policies**, com o log dizendo "sucesso". A `0052` tem comentário antes de quase toda instrução **e dois blocos `do $$ … $$;`**: é exatamente o caso que aquele separador engoliria.
- [ ] **Passo 2 — Conexão.** Pooler `aws-1-sa-east-1.pooler.supabase.com:5432` (note **`aws-1`**, não `aws-0`), usuário `postgres.<ref>`, via `pg`, com o script **ao lado do `node_modules` que tem o `pg`** (`NODE_PATH` não funciona com ESM). Credenciais pelo **`tail -1`** do arquivo de credenciais — ele tem DOIS `sbp_` e o **primeiro é o revogado**. Nenhum token em arquivo versionado.
- [ ] **Passo 3 — Instrução por instrução, dentro de `BEGIN/COMMIT`** (o pooler 5432 é session mode, transação funciona), **conferindo o `rowCount` de cada uma**. **NUNCA o arquivo inteiro numa query só**: em 31/07 a `0018` foi enviada assim, o Postgres respondeu **COMMIT ok** e **nada mudou**.
- [ ] **Passo 4 — Prova por COMPORTAMENTO, não por log.** Releia o banco: as **duas** tabelas existem; `relrowsecurity` ligado nas duas em `pg_class`; as **oito** policies em `pg_policy`; o enum `estagio_oportunidade` com **cinco** valores em `pg_enum`; a constraint `fk_oportunidade_cliente` em `pg_constraint` com `confdeltype = 'r'` (RESTRICT). Depois, pelo PostgREST: um `select` em `clientes` que devolve lista (como o dono), um `insert` como **não-dono** que devolve **42501**, e um `delete` de cliente com oportunidade viva que devolve **23001**. As provas positivas e as negativas juntas — ou não está provado.
- [ ] **Passo 5 — Conferir a tela.** A aba Comercial deixa de mostrar "ainda não foi publicada" e passa a listar; "Novo cliente" reaparece para o dono; e o roteiro manual de 5 passos (Tarefa 14, Step 3) roda inteiro.

**Se o Passo 1 acusar divergência (menos instruções do que o arquivo tem): PARE.** Não tente contornar o separador. Conserte o aplicador, refaça o ensaio a seco e só então aplique.

---

## Self-review

**Cobertura da spec** — §2 decisões C1–C6 (C1 e C2 em T1; C3 em T1 índice comum + T7 aviso; C4 e C5 no cabeçalho da `0052`, T1; C6 é a T12 inteira) · §2.1 (T1 enum na mesma migration, `responsavel_id` sem policy, `uq_oportunidades_espaco_id`, RLS espelhando `0030`/`0051`; T6 `criarHooksCrud({ avisos })`) · §3 tabela própria (T1) · §4 schema bloco a bloco (T1) · §4.5 rollback sem teste, declarado (T1) · §5 RLS e ausência de verbo (T1, comentado no SQL) · §6 funções puras (T2) · §7.0 aba nova, paths, lazy, router (T11) · §7.1 sub-abas (T11) · §7.2 tabela agrupada (T10) · §7.2b carteira e aviso de colisão (T9, T7) · §7.3 services e hooks, com a correção do `useApagarCliente` (T5, T6) · §7.4 diálogos (T7, T8) · §7.5 tipagem (T5) · §8.1 unit das puras (T2) · §8.2 PGlite com os 4 casos e o `23001` nascendo vermelho (T1) · §8.3 smoke (T13, com a correção medida da asserção 1, que migrou para T12) · §8.4 as 13 asserções (T12) · §8.5 `ehTabelaAusente` (T3) · §8.6 `mensagemDoBanco` com guarda (T4) · §8.7 portão (T14) · §9 degradação (Global Constraints + T9/T10) e a não-aplicação (T15) · §10 fase 2 (dívida 83, já no ROADMAP) · §11 riscos (T12 é o conserto do mais provável; os demais já são dívidas 77–85) · §12 dívidas (já registradas pelo commit da spec; T14 só troca o cabeçalho) · §13 decisões sem o dono (T14, seção obrigatória do `RETOMAR-AQUI`) · §14 fecho e roteiro manual (T14).

**Um implementador por arquivo** — `0052_comercial.sql` / `0052_down.sql` / `migration-0052.spec.ts` (T1) · `lib/comercial.ts` + `tests/comercial.spec.ts` (T2) · `lib/tabelaAusente.ts` + `lib/projetos.ts` + `tests/tabelaAusente.spec.ts` (T3) · `lib/onboarding.ts` + `tests/onboarding.spec.ts` (T4) · `types/database.ts` + `services/clientes.ts` + `services/oportunidades.ts` (T5) · `hooks/useComercial.ts` + `hooks/index.ts` (T6) · `AddClienteDialog.tsx` (T7) · `AddOportunidadeDialog.tsx` (T8) · `ClientesDoEspaco.tsx` (T9) · `OportunidadesDoEspaco.tsx` (T10) · `ComercialPage.tsx` + `paths.ts` + `lazy.ts` + `router.tsx` + `itensDeNavegacao.ts` (T11) · os cinco arquivos de teste de nav (T12) · `visual-empresa/comercial.spec.ts` (T13) · docs e memória (T14). **Nenhum arquivo aparece em duas tarefas.** `tests/projetos.spec.ts` não é editado por ninguém, de propósito — é a âncora do re-export da T3.

**Consistência de tipos** — `EstagioOportunidade` e `ESTAGIOS` nascem em T2 e são consumidos com esses nomes em T5, T8, T10 e no `types/database.ts` da T5. `Cliente`/`EntradaDeCliente`/`AlteracaoDeCliente` e `Oportunidade`/`EntradaDeOportunidade`/`AlteracaoDeOportunidade` nascem em T5 e são consumidos em T6, T7, T8, T9 e T10 com esses nomes. `CHAVE_CLIENTES`/`CHAVE_OPORTUNIDADES` nascem em T6 e não são referenciadas fora dele. `ehTabelaAusente` nasce em T3 e é consumida em T9 e T10. **A forma de chamada das mutações é a de `criarHooksCrud`** — `mutate(novo)`, `mutate({ id, alteracoes })`, `mutate(id)` — usada assim em T9 e T10, e **não** a forma `{ projetoId, entrada }` de `useProjetos`. Os `data-testid` cravados em T9 (`clientes`, `clientes-total`) e T10 (`oportunidades`, `grupo-<estagio>`, `funil-total`) são exatamente os que T13 procura.

