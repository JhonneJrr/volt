# Hierarquia A1 — a fundação e a grade — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Construir a fundação da nova Hierarquia — migration da cor do setor, camada `lib` que faltava, as duas funções puras da grade — e pôr a **matriz setor × grau** na tela como uma visão alternativa, sem tirar nada do que existe hoje.

**Architecture:** Uma função pura (`montarMatriz`) transforma membros + setores + cargos na estrutura da grade e é testada em Node, sem navegador; a grade é só desenho sobre ela. A migração da tela acontece por **adição, não por substituição**: a Hierarquia ganha um alternador "Abas / Grade" com **Abas como padrão**, então nenhum usuário e **nenhum dos ~2.100 linhas de teste que fixam a tela velha** muda de comportamento neste plano. Trocar o padrão e remover as abas é trabalho do plano A2, quando os painéis de edição existirem.

**Tech Stack:** React 19 + Tailwind v4 (tokens em `app/src/index.css`) + `@tanstack/react-query` + `lucide-react` + runner do `playwright` (`from 'playwright/test'`, **não** `@playwright/test`).

**Spec:** `docs/superpowers/specs/2026-08-27-reestruturacao-ui-ux-empresa-design.md` — Partes A (decisões transversais) e B (Hierarquia). Em conflito, o spec vence.

## Global Constraints

- **Comandos de qualidade rodam de dentro de `app/`:** `npm run lint` (oxlint, **zero avisos `jsx-a11y`**), `npm run build` (`check:csp && tsc -b && vite build`, TypeScript strict), `npm test` (projetos `unit`, `visual`, `visual-empresa`).
- **Import de teste é `from 'playwright/test'`.** `@playwright/test` não está instalado.
- **`cn()` deste projeto é `join(' ')` puro** (`app/src/components/ui/utils.ts`) — sem `tailwind-merge`. Classe da base do componente vence a que você passa, em silêncio. **Nenhuma string de classe copiada de template pronto.**
- **Piso de 44px em todo alvo focável dentro de `[data-hierarquia]`** — `app/tests/visual/hierarquia.spec.ts:134-152` reprova o que estiver abaixo. Quando o visual pedir algo menor, o **elemento focável** leva `min-h-11` e o visual menor vive dentro dele.
- **`data-hierarquia` continua na raiz da página** — âncora de `hierarquia.spec.ts:82`.
- **Nada que existe hoje pode sair da tela neste plano.** As três abas continuam funcionando e continuam sendo o padrão.
- **Nenhuma dependência nova.** `dnd-kit` é de plano posterior.
- **A tela nunca é a defesa.** Todo controle é espelho de exibição de uma policy real.
- **Migration não é aplicada por este plano.** O arquivo é criado e revisado; aplicar exige palavra explícita do dono, em passo próprio.
- **Commits:** `tipo(escopo): descricao` em português, **sem acento na primeira linha**, terminando com `Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>`.

---

## Estrutura de arquivos

| Arquivo | Responsabilidade | Tarefa |
|---|---|---|
| `supabase/migrations/0048_setor_cor_e_icone.sql` (novo) | `cor` e `icone` em `setores`. | 1 |
| `supabase/migrations/rollback/0048_down.sql` (novo) | Desfaz, destrutivo, documentado. | 1 |
| `app/src/lib/services/hierarquia.ts` (modificar) | `Setor` ganha `cor`/`icone`; `criarSetor` recebe objeto; `atualizarSetor` e `apagarSetor` novos. | 2 |
| `app/src/lib/hooks/useHierarquia.ts` (modificar) | Hooks das funções novas. | 2 |
| `app/src/features/empresa/hierarquia/montarMatriz.ts` (novo) | Função pura: dados → estrutura da grade. | 3 |
| `app/src/features/empresa/hierarquia/corDoSetor.ts` (novo) | Cor efetiva de um setor. | 4 |
| `app/src/features/empresa/components/CriacaoInline.tsx` (novo, extraído) | Popover de criação, hoje dentro do arquivo de rota. | 5 |
| `app/src/features/empresa/hierarquia/CartaoDePessoa.tsx` (novo) | Pessoa dentro da célula. | 6 |
| `app/src/features/empresa/hierarquia/GradeHierarquia.tsx` (novo) | A matriz. | 6 |
| `app/src/features/empresa/pages/HierarquiaPage.tsx` (modificar) | Alternador Abas/Grade; monta a grade. | 6 |

---

## Tarefa 1: Migration da cor e do ícone do setor

**O arquivo é criado, não aplicado.**

**Files:**
- Create: `supabase/migrations/0048_setor_cor_e_icone.sql`
- Create: `supabase/migrations/rollback/0048_down.sql`

**Interfaces:**
- Produces: colunas `setores.cor` e `setores.icone`, ambas `text` nullable.

- [ ] **Step 1: Conferir o número da próxima migration**

```bash
ls supabase/migrations/ | sort | tail -3
```

Esperado: a última é `0047_*`. Se não for, use o número seguinte ao que aparecer e ajuste o nome do arquivo em todos os passos.

- [ ] **Step 2: Escrever a migration**

Criar `supabase/migrations/0048_setor_cor_e_icone.sql`:

```sql
-- 0048 -- cor e icone do setor
--
-- Por que: setor e a espinha analitica do produto -- carimba `transacoes`,
-- recorta o RLS via `meus_setores()`, e e o eixo do grafico "gasto por setor"
-- e da DRE. Hoje a cor de cada barra desse grafico e acidente da posicao na
-- paleta: trocar o periodo pode trocar a cor do mesmo setor. Com cor
-- persistida, grafico, DRE, filtros e Hierarquia falam a mesma lingua.
-- Ver Parte A1 do spec 2026-08-27-reestruturacao-ui-ux-empresa-design.md.
--
-- `icone` entra junto porque resolve o setor em espaco apertado (lista,
-- celular, filtro) e e o mesmo par que `categorias` ja tem.
--
-- NAO destrutiva: as duas colunas sao nullable, sem default. Linha sem cor cai
-- num neutro deterministico calculado no cliente (`corDoSetor.ts`), entao nao
-- ha backfill obrigatorio.
--
-- Sem policy nova: as policies de `setores` (0030, 0040) recortam por espaco e
-- nao olham colunas. Sem grant novo: o grant em massa da 0016 ja cobre.

alter table public.setores add column if not exists cor text;

alter table public.setores add column if not exists icone text;

comment on column public.setores.cor is
  'Cor do setor em hex (#RRGGBB), escolhida no painel de setor. Nula = o cliente deriva um neutro estavel do id. Valores saem de CATEGORICAL_PALETTE (app/src/components/charts/palette.ts).';

comment on column public.setores.icone is
  'Nome de icone Lucide em kebab-case, mesma familia de ICONES_CATEGORIA (app/src/components/ui/Icone.tsx). Nulo = sem icone.';
```

- [ ] **Step 3: Escrever o rollback**

Criar `supabase/migrations/rollback/0048_down.sql`:

```sql
-- Desfaz a 0048. DESTRUTIVO: apaga a cor e o icone escolhidos de todo setor.
-- Nao ha como recuperar -- os valores nao vivem em nenhum outro lugar.
alter table public.setores drop column if exists icone;
alter table public.setores drop column if exists cor;
```

- [ ] **Step 4: Registrar o ensaio a seco (sem aplicar)**

⚠️ Armadilha registrada no `CLAUDE.md` (0018/0019): o separador de instruções já descartou em silêncio comandos precedidos de comentário, reportando 14 quando eram 24. Esta migration tem **4** instruções: dois `alter table`, dois `comment on`. Quem for aplicar no futuro **imprime a lista e confere contra o arquivo antes**.

Nada é aplicado nesta tarefa. Registre no relatório que a aplicação exige autorização explícita do dono.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/0048_setor_cor_e_icone.sql supabase/migrations/rollback/0048_down.sql
git commit -m "$(cat <<'EOF'
feat(db): migration 0048 -- cor e icone do setor

Nao destrutiva, nullable, sem backfill. Habilita a cor do setor a valer no
app inteiro (grafico, DRE, filtros, Hierarquia), que hoje e acidente da
posicao na paleta. NAO aplicada -- aplicar exige palavra do dono.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Tarefa 2: A camada `lib` do setor

**Depende da Tarefa 1** (os campos).

Hoje `Setor` é `{ id, nome }` e existe **só** `criarSetor` — não há editar nem apagar. O painel de setor (plano A2) precisa dos três, e o tipo precisa dos campos novos antes de qualquer tela usá-los.

**Files:**
- Modify: `app/src/lib/services/hierarquia.ts:22-25` (tipo), `:59-67` (`listarSetores`), `:69-77` (`criarSetor`)
- Modify: `app/src/lib/hooks/useHierarquia.ts:2-10` (imports), `:49-57` (`useCriarSetor`)
- Test: `app/tests/setor-servico.spec.ts` (novo)

**Interfaces:**
- Produces:
  ```ts
  interface Setor { id: UUID; nome: string; cor: string | null; icone: string | null }
  interface EntradaDeSetor { nome: string; cor?: string | null; icone?: string | null }
  function criarSetor(espacoId: UUID, entrada: EntradaDeSetor): Promise<Setor>
  function atualizarSetor(setorId: UUID, entrada: EntradaDeSetor): Promise<Setor>
  function apagarSetor(setorId: UUID): Promise<void>
  function useCriarSetor(espacoId: UUID)     // mutationFn: (entrada: EntradaDeSetor) => Promise<Setor>
  function useAtualizarSetor(espacoId: UUID) // mutationFn: ({ setorId, entrada }) => Promise<Setor>
  function useApagarSetor(espacoId: UUID)    // mutationFn: (setorId: UUID) => Promise<void>
  ```

### ⚠️ Por que `apagarSetor` recusa setor em uso

Medido nas migrations: **todo** FK de `setor_id` é `on delete set null` — `espaco_membros` e `transacoes` (`0031:84-85,100-101`), `orcamentos` (`0037:140-141`), `metas` (`0038:115-116`), `categorias` (`0040:229-230`).

Apagar um setor em uso **apaga o centro de custo de todo lançamento histórico dele**, em silêncio e sem volta — a DRE de meses fechados mudaria. Por isso a função conta antes de apagar e recusa com uma mensagem que diz o que impede. Reatribuir antes de apagar é fase própria, fora deste plano.

- [ ] **Step 1: Escrever o teste que falha**

Criar `app/tests/setor-servico.spec.ts` — Node puro, sem rede, no mesmo molde de tripwire por leitura de fonte que `criar-funcionario.spec.ts:576+` já usa:

```ts
import { test, expect } from 'playwright/test';
import { readFileSync } from 'node:fs';

const FONTE = readFileSync(new URL('../src/lib/services/hierarquia.ts', import.meta.url), 'utf8');

test('Setor carrega cor e icone', () => {
  expect(FONTE).toContain('cor: string | null');
  expect(FONTE).toContain('icone: string | null');
});

test('as tres funcoes de setor existem', () => {
  expect(FONTE).toContain('export async function criarSetor');
  expect(FONTE).toContain('export async function atualizarSetor');
  expect(FONTE).toContain('export async function apagarSetor');
});

test('listar, criar e atualizar selecionam os quatro campos', () => {
  const selects = FONTE.match(/'id, nome, cor, icone'/g) ?? [];
  expect(selects.length).toBe(3);
});

test('apagarSetor CONTA antes de apagar -- a ordem e o ponto', () => {
  const corpo = FONTE.slice(FONTE.indexOf('export async function apagarSetor'));
  const posContagem = corpo.indexOf("count: 'exact'");
  const posDelete = corpo.indexOf('.delete()');
  expect(posContagem, 'ha contagem').toBeGreaterThan(-1);
  expect(posDelete, 'ha delete').toBeGreaterThan(-1);
  expect(posContagem, 'contagem antes do delete').toBeLessThan(posDelete);
});

test('apagarSetor confere as CINCO tabelas que apontam para setor', () => {
  const corpo = FONTE.slice(FONTE.indexOf('TABELAS_QUE_USAM_SETOR'));
  for (const tabela of ['espaco_membros', 'transacoes', 'categorias', 'orcamentos', 'metas']) {
    expect(corpo, `confere ${tabela}`).toContain(`'${tabela}'`);
  }
});
```

- [ ] **Step 2: Rodar para ver falhar**

```bash
cd app && npx playwright test --project=unit tests/setor-servico.spec.ts
```

Esperado: FALHA — `cor: string | null` não existe no arquivo.

- [ ] **Step 3: Tipo, `listarSetores` e `criarSetor`**

Em `app/src/lib/services/hierarquia.ts`, substituir o bloco de `Setor` (linhas 22-25) por:

```ts
/** O setor como a tela precisa dele — `espaco_id` já é o filtro, não é dado. */
export interface Setor {
  id: UUID;
  nome: string;
  /**
   * Cor em hex (`#RRGGBB`), escolhida no painel de setor. `null` = ninguém
   * escolheu ainda, e quem desenha deriva um neutro estável do id
   * (`corDoSetor.ts`). Nunca inventar cor no ponto de uso: o mesmo setor tem
   * de sair da mesma cor no gráfico, na DRE e na Hierarquia.
   */
  cor: string | null;
  /** Ícone Lucide em kebab-case, mesma família de `ICONES_CATEGORIA`. */
  icone: string | null;
}

/** O que o painel de setor envia, na criação e na edição. */
export interface EntradaDeSetor {
  nome: string;
  cor?: string | null;
  icone?: string | null;
}
```

Em `listarSetores` (linha 62), trocar `.select('id, nome')` por `.select('id, nome, cor, icone')`.

Substituir `criarSetor` inteira (linhas 69-77) por:

```ts
export async function criarSetor(espacoId: UUID, entrada: EntradaDeSetor): Promise<Setor> {
  const { data, error } = await supabase
    .from('setores')
    .insert({
      espaco_id: espacoId,
      nome: entrada.nome.trim(),
      // Mesmo spread condicional de `criarCargo`: campo omitido deixa o banco
      // decidir (aqui, `null`), em vez de gravar `undefined`.
      ...(entrada.cor !== undefined ? { cor: entrada.cor } : {}),
      ...(entrada.icone !== undefined ? { icone: entrada.icone } : {}),
    })
    .select('id, nome, cor, icone')
    .single();
  if (error) throw error;
  return data;
}
```

- [ ] **Step 4: `atualizarSetor` e `apagarSetor`**

Acrescentar logo depois de `criarSetor`:

```ts
/**
 * Renomear, recolorir ou trocar o ícone. Campo omitido é UPDATE PARCIAL (não
 * mexe naquela coluna) — mesma semântica de `atualizarCargo`, e pelo mesmo
 * motivo: editar só o nome sem reescrever a cor é caso legítimo.
 *
 * O `espaco_id` não entra no `.eq()` porque a policy de UPDATE já recorta por
 * espaço. Zero linhas vira `PGRST116` pelo `.single()`, e o `throw` propaga —
 * não é retorno mudo.
 */
export async function atualizarSetor(setorId: UUID, entrada: EntradaDeSetor): Promise<Setor> {
  const { data, error } = await supabase
    .from('setores')
    .update({
      nome: entrada.nome.trim(),
      ...(entrada.cor !== undefined ? { cor: entrada.cor } : {}),
      ...(entrada.icone !== undefined ? { icone: entrada.icone } : {}),
    })
    .eq('id', setorId)
    .select('id, nome, cor, icone')
    .single();
  if (error) throw error;
  return data;
}

/** As cinco tabelas que apontam para `setores` — todas com `on delete set null`. */
const TABELAS_QUE_USAM_SETOR = [
  ['espaco_membros', 'pessoa', 'pessoas'],
  ['transacoes', 'lançamento', 'lançamentos'],
  ['categorias', 'categoria', 'categorias'],
  ['orcamentos', 'orçamento', 'orçamentos'],
  ['metas', 'meta', 'metas'],
] as const;

/**
 * Apaga um setor VAZIO. Recusa qualquer setor em uso, e a recusa é o ponto.
 *
 * ⚠️ Todo FK de `setor_id` é `on delete set null` — `espaco_membros` e
 * `transacoes` (0031:84-85,100-101), `orcamentos` (0037:140-141), `metas`
 * (0038:115-116), `categorias` (0040:229-230). Um DELETE num setor em uso não
 * apagaria só o setor: apagaria **o centro de custo de todo lançamento
 * histórico dele**, em silêncio, sem volta, mudando a DRE de meses fechados.
 *
 * Contar antes não é a defesa (o servidor é) — é não oferecer uma ação cujo
 * efeito real ninguém prevê olhando a tela. Reatribuir antes de apagar é fase
 * própria.
 */
export async function apagarSetor(setorId: UUID): Promise<void> {
  const emUso: string[] = [];
  for (const [tabela, singular, plural] of TABELAS_QUE_USAM_SETOR) {
    const { count, error } = await supabase
      .from(tabela)
      .select('*', { count: 'exact', head: true })
      .eq('setor_id', setorId);
    if (error) throw error;
    if (count !== null && count > 0) emUso.push(`${count} ${count === 1 ? singular : plural}`);
  }
  if (emUso.length > 0) {
    throw new Error(
      `Este setor ainda tem ${emUso.join(', ')}. Mova ou remova antes de apagar — ` +
        'apagar o setor apagaria o centro de custo dos lançamentos dele.',
    );
  }

  const { data, error } = await supabase.from('setores').delete().eq('id', setorId).select('id');
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error('Você não tem autoridade para apagar este setor.');
  }
}
```

- [ ] **Step 5: Os hooks**

Em `app/src/lib/hooks/useHierarquia.ts`, acrescentar `apagarSetor`, `atualizarSetor` e `type EntradaDeSetor` ao import de `../services/hierarquia`, e substituir `useCriarSetor` (linhas 49-57) por:

```ts
export function useCriarSetor(espacoId: UUID) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (entrada: EntradaDeSetor) => criarSetor(espacoId, entrada),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [...CHAVE_SETORES, espacoId] });
    },
  });
}

export function useAtualizarSetor(espacoId: UUID) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (v: { setorId: UUID; entrada: EntradaDeSetor }) =>
      atualizarSetor(v.setorId, v.entrada),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [...CHAVE_SETORES, espacoId] });
    },
  });
}

/**
 * Apagar setor invalida mais que a lista de setores. Mesmo com a guarda de
 * "só setor vazio", invalidam-se as chaves que leem `setor_id`: se a guarda um
 * dia afrouxar, o cache não fica mentindo. Mesma classe de conserto de
 * `useApagarCargo` abaixo.
 */
export function useApagarSetor(espacoId: UUID) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (setorId: UUID) => apagarSetor(setorId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: [...CHAVE_SETORES, espacoId] }),
        queryClient.invalidateQueries({ queryKey: [...CHAVE_VINCULOS, espacoId] }),
        queryClient.invalidateQueries({ queryKey: [...CHAVE_MEMBROS, espacoId] }),
      ]);
    },
  });
}
```

- [ ] **Step 6: Consertar os chamadores de `criarSetor`**

A assinatura mudou de `(nome: string)` para `(entrada: EntradaDeSetor)`.

```bash
cd app && grep -rn "useCriarSetor\|criarSetor" src/ --include=*.tsx --include=*.ts
```

Em **cada** chamador, trocar `mutateAsync(nome)` por `mutateAsync({ nome })`. Há pelo menos dois: `AbaSetores` em `HierarquiaPage.tsx` e o fluxo de criar funcionário — **`criar-funcionario-cargo.spec.ts` cobre o segundo e reprova se ele for esquecido.**

- [ ] **Step 7: Rodar até verde**

```bash
cd app && npx playwright test --project=unit tests/setor-servico.spec.ts
cd app && npm run lint && npm run build
cd app && npx playwright test --project=visual --grep "criar-funcionario|hierarquia"
```

Esperado: unit verde; build limpo; **os specs visuais continuam passando sem nenhum ajuste** — a mudança é de assinatura interna, nada visível mudou. Se algum precisar de ajuste, algo vazou para a UI e precisa ser investigado antes de seguir.

- [ ] **Step 8: Commit**

```bash
git add app/src/lib/services/hierarquia.ts app/src/lib/hooks/useHierarquia.ts app/tests/setor-servico.spec.ts app/src/features/empresa
git commit -m "$(cat <<'EOF'
feat(lib): setor ganha cor, icone, editar e apagar

Setor so tinha criar. apagarSetor recusa setor em uso e explica o que
impede: todo FK de setor_id e `on delete set null`, entao apagar um setor
em uso apagaria o centro de custo de todo lancamento historico dele, sem
volta e mudando a DRE de meses fechados.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Tarefa 3: `montarMatriz` — o coração, e é função pura

Toda a lógica da grade vive aqui e é testada sem navegador. A grade depois é só desenho.

**Files:**
- Create: `app/src/features/empresa/hierarquia/montarMatriz.ts`
- Test: `app/tests/montar-matriz.spec.ts` (novo)

**Interfaces:**
- Consumes: `Setor`, `Cargo` (`lib/services/hierarquia`).
- Produces: `montarMatriz(entrada: EntradaDaMatriz): MatrizDaHierarquia`, mais os tipos `PessoaNaMatriz`, `ColunaDeSetor`, `FaixaDeGrau`, `MatrizDaHierarquia` — assinaturas exatas no Step 3.

- [ ] **Step 1: Escrever o teste que falha**

Criar `app/tests/montar-matriz.spec.ts`:

```ts
import { test, expect } from 'playwright/test';
import { montarMatriz } from '../src/features/empresa/hierarquia/montarMatriz';
import type { Cargo, Setor } from '../src/lib/services/hierarquia';
import type { UUID } from '../src/types';

const s = (id: string, nome: string): Setor => ({ id: id as UUID, nome, cor: null, icone: null });
const c = (id: string, nome: string, nivel: number): Cargo => ({
  id: id as UUID, nome, nivel, escopo: 'proprios', permissoes: [],
});
const p = (nome: string, setorId: string | null, cargoId: string | null, ativo = true) => ({
  usuarioId: `u-${nome}` as UUID, nome, avatarUrl: null,
  setorId: setorId as UUID | null, cargoId: cargoId as UUID | null, ativo,
});

const SETORES = [s('s1', 'Comercial'), s('s2', 'Operações')];
const CARGOS = [
  c('c1', 'Diretora', 1), c('c2', 'Gerente', 3), c('c3', 'Gerente de Ops', 3), c('c4', 'Analista', 7),
];

test('as colunas sao os setores mais "Sem setor", nesta ordem', () => {
  const m = montarMatriz({ setores: SETORES, cargos: CARGOS, pessoas: [] });
  expect(m.colunas.map((col) => col.nome)).toEqual(['Comercial', 'Operações', 'Sem setor']);
  expect(m.colunas.at(-1)!.setorId).toBeNull();
});

test('as faixas sao os graus USADOS, crescentes', () => {
  const m = montarMatriz({ setores: SETORES, cargos: CARGOS, pessoas: [] });
  expect(m.faixas.map((f) => f.nivel)).toEqual([1, 3, 7]);
});

test('um grau com dois cargos vira UMA faixa com os dois', () => {
  const m = montarMatriz({ setores: SETORES, cargos: CARGOS, pessoas: [] });
  expect(m.faixas.find((f) => f.nivel === 3)!.cargos.map((x) => x.nome)).toEqual([
    'Gerente', 'Gerente de Ops',
  ]);
});

test('a posicao e rank DENSO -- graus 1, 4 e 50 viram 1, 2 e 3', () => {
  const esparsos = [c('a', 'A', 1), c('b', 'B', 4), c('c', 'C', 50)];
  const m = montarMatriz({ setores: SETORES, cargos: esparsos, pessoas: [] });
  expect(m.faixas.map((f) => f.nivel)).toEqual([1, 4, 50]);
  expect(m.faixas.map((f) => f.posicao)).toEqual([1, 2, 3]);
  expect(m.faixas.every((f) => f.totalDeFaixas === 3)).toBe(true);
});

test('a celula empilha duas pessoas do mesmo setor e grau', () => {
  const pessoas = [p('Diego', 's1', 'c4'), p('Marcos', 's1', 'c4'), p('Felipe', 's2', 'c4')];
  const m = montarMatriz({ setores: SETORES, cargos: CARGOS, pessoas });
  expect(m.pessoasEm('s1' as UUID, 7).map((x) => x.nome)).toEqual(['Diego', 'Marcos']);
  expect(m.pessoasEm('s2' as UUID, 7).map((x) => x.nome)).toEqual(['Felipe']);
});

test('dois cargos do mesmo grau caem na MESMA celula, cada pessoa com o cargo dela', () => {
  const pessoas = [p('Bruno', 's1', 'c2'), p('Elisa', 's1', 'c3')];
  const m = montarMatriz({ setores: SETORES, cargos: CARGOS, pessoas });
  expect(m.pessoasEm('s1' as UUID, 3).map((x) => x.cargoNome)).toEqual(['Gerente', 'Gerente de Ops']);
});

test('sem setor cai na coluna nula; sem cargo, na faixa nula', () => {
  const pessoas = [p('Ana', null, 'c1'), p('Tiago', null, null)];
  const m = montarMatriz({ setores: SETORES, cargos: CARGOS, pessoas });
  expect(m.pessoasEm(null, 1).map((x) => x.nome)).toEqual(['Ana']);
  expect(m.pessoasEm(null, null).map((x) => x.nome)).toEqual(['Tiago']);
});

test('desligado permanece na celula -- sumir mentiria sobre o historico', () => {
  const m = montarMatriz({ setores: SETORES, cargos: CARGOS, pessoas: [p('Iara', 's1', 'c4', false)] });
  const celula = m.pessoasEm('s1' as UUID, 7);
  expect(celula).toHaveLength(1);
  expect(celula[0]!.ativo).toBe(false);
});

test('a contagem da coluna inclui desligados', () => {
  const pessoas = [p('Diego', 's1', 'c4'), p('Iara', 's1', 'c4', false)];
  const m = montarMatriz({ setores: SETORES, cargos: CARGOS, pessoas });
  expect(m.colunas.find((col) => col.nome === 'Comercial')!.quantidade).toBe(2);
});

test('cargo sem ninguem aparece na faixa, com contagem zero', () => {
  const m = montarMatriz({ setores: SETORES, cargos: CARGOS, pessoas: [] });
  const grau1 = m.faixas.find((f) => f.nivel === 1)!;
  expect(grau1.cargos).toHaveLength(1);
  expect(grau1.quantidadePorCargo.get('c1' as UUID) ?? 0).toBe(0);
});

test('a faixa "sem cargo" so existe quando alguem esta nela', () => {
  const semNinguem = montarMatriz({
    setores: SETORES, cargos: CARGOS, pessoas: [p('Ana', 's1', 'c1')],
  });
  expect(semNinguem.faixas.map((f) => f.nivel)).not.toContain(null);
  const comAlguem = montarMatriz({
    setores: SETORES, cargos: CARGOS, pessoas: [p('Tiago', null, null)],
  });
  expect(comAlguem.faixas.map((f) => f.nivel)).toContain(null);
});

test('cargo apontando para id inexistente nao some com a pessoa', () => {
  const m = montarMatriz({
    setores: SETORES, cargos: CARGOS, pessoas: [p('Fantasma', 's1', 'c-que-nao-existe')],
  });
  expect(m.pessoasEm('s1' as UUID, null).map((x) => x.nome)).toEqual(['Fantasma']);
});
```

- [ ] **Step 2: Rodar para ver falhar**

```bash
cd app && npx playwright test --project=unit tests/montar-matriz.spec.ts
```

Esperado: FALHA — o módulo não existe.

- [ ] **Step 3: Implementar**

Criar `app/src/features/empresa/hierarquia/montarMatriz.ts`:

```ts
/**
 * A estrutura da grade da Hierarquia, calculada fora do React.
 *
 * A tela se chama Hierarquia e nunca desenhava uma. Os dados têm exatamente
 * dois eixos — **setor** (que parte da empresa) e **grau** (`cargos.nivel`,
 * menor = mais forte) — e a matriz é o desenho honesto disso. Nada aqui
 * inventa relação de chefia: ela não existe no banco, e desenhá-la seria
 * inventar dado.
 *
 * Função pura de propósito: é o que permite testar as regras difíceis (empate
 * de grau, pessoa sem setor, pessoa sem cargo, cargo apagado, desligado que
 * permanece) em Node, sem navegador.
 */
import type { Cargo, Setor } from '../../../lib/services/hierarquia';
import type { UUID } from '../../../types';

export interface PessoaNaMatriz {
  usuarioId: UUID;
  nome: string;
  avatarUrl: string | null;
  cargoId: UUID | null;
  /** Resolvido a partir de `cargoId`; `null` sem cargo ou se o cargo sumiu. */
  cargoNome: string | null;
  setorId: UUID | null;
  ativo: boolean;
}

export interface ColunaDeSetor {
  /** `null` é a coluna "Sem setor" — `espaco_membros.setor_id` é nullable. */
  setorId: UUID | null;
  nome: string;
  cor: string | null;
  icone: string | null;
  quantidade: number;
}

export interface FaixaDeGrau {
  /** `null` é a faixa "Sem cargo definido" — `cargo_id` é nullable. */
  nivel: number | null;
  /**
   * Rank DENSO entre os graus usados, 1-based. Graus não têm teto e podem ter
   * buracos (1, 4, 50): a escala visual usa a posição, não o número cru, e por
   * isso fica sempre bem distribuída.
   */
  posicao: number;
  /** Quantos graus numerados existem — o denominador da escala. */
  totalDeFaixas: number;
  /** Vários cargos podem dividir o mesmo grau (empates permitidos, 0044). */
  cargos: Cargo[];
  quantidadePorCargo: Map<UUID, number>;
}

export interface EntradaDaMatriz {
  setores: readonly Setor[];
  cargos: readonly Cargo[];
  pessoas: readonly Omit<PessoaNaMatriz, 'cargoNome'>[];
}

export interface MatrizDaHierarquia {
  colunas: ColunaDeSetor[];
  faixas: FaixaDeGrau[];
  pessoasEm: (setorId: UUID | null, nivel: number | null) => PessoaNaMatriz[];
}

/** Chave de célula. `null` vira string própria — `undefined` colidiria com id. */
function chave(setorId: UUID | null, nivel: number | null): string {
  return `${setorId ?? '@sem-setor'}::${nivel ?? '@sem-cargo'}`;
}

export function montarMatriz({ setores, cargos, pessoas }: EntradaDaMatriz): MatrizDaHierarquia {
  const cargoPorId = new Map(cargos.map((c) => [c.id, c]));

  // Resolve o cargo de cada pessoa UMA vez. Cargo apagado (FK `set null`) ou
  // fora da lista visível cai como "sem cargo" — a pessoa nunca desaparece.
  const resolvidas: PessoaNaMatriz[] = pessoas.map((p) => {
    const cargo = p.cargoId !== null ? cargoPorId.get(p.cargoId) : undefined;
    return { ...p, cargoNome: cargo?.nome ?? null, cargoId: cargo ? p.cargoId : null };
  });

  const celulas = new Map<string, PessoaNaMatriz[]>();
  const porSetor = new Map<string, number>();
  const porCargo = new Map<UUID, number>();

  for (const pessoa of resolvidas) {
    const nivel = pessoa.cargoId !== null ? (cargoPorId.get(pessoa.cargoId)?.nivel ?? null) : null;
    const k = chave(pessoa.setorId, nivel);
    const lista = celulas.get(k);
    if (lista) lista.push(pessoa);
    else celulas.set(k, [pessoa]);

    const ks = pessoa.setorId ?? '@sem-setor';
    porSetor.set(ks, (porSetor.get(ks) ?? 0) + 1);
    if (pessoa.cargoId !== null) {
      porCargo.set(pessoa.cargoId, (porCargo.get(pessoa.cargoId) ?? 0) + 1);
    }
  }

  const colunas: ColunaDeSetor[] = setores.map((s) => ({
    setorId: s.id,
    nome: s.nome,
    cor: s.cor,
    icone: s.icone,
    quantidade: porSetor.get(s.id) ?? 0,
  }));
  colunas.push({
    setorId: null,
    nome: 'Sem setor',
    cor: null,
    icone: null,
    quantidade: porSetor.get('@sem-setor') ?? 0,
  });

  // Um grau vira faixa se ALGUM cargo o usa — inclusive cargo sem ninguém, que
  // precisa aparecer para ser editado e para receber gente.
  const niveisUsados = [...new Set(cargos.map((c) => c.nivel))].sort((a, b) => a - b);
  const totalDeFaixas = niveisUsados.length;

  const faixas: FaixaDeGrau[] = niveisUsados.map((nivel, i) => {
    const doNivel = cargos.filter((c) => c.nivel === nivel);
    return {
      nivel,
      posicao: i + 1,
      totalDeFaixas,
      cargos: doNivel,
      quantidadePorCargo: new Map(doNivel.map((c) => [c.id, porCargo.get(c.id) ?? 0])),
    };
  });

  // A faixa "sem cargo" só existe quando alguém está nela — é o canto dos não
  // posicionados, não uma linha permanente vazia.
  if (resolvidas.some((p) => p.cargoId === null)) {
    faixas.push({
      nivel: null,
      posicao: totalDeFaixas + 1,
      totalDeFaixas,
      cargos: [],
      quantidadePorCargo: new Map(),
    });
  }

  return {
    colunas,
    faixas,
    pessoasEm: (setorId, nivel) => celulas.get(chave(setorId, nivel)) ?? [],
  };
}
```

- [ ] **Step 4: Rodar até verde**

```bash
cd app && npx playwright test --project=unit tests/montar-matriz.spec.ts
cd app && npm run lint && npm run build
```

Esperado: 12 testes verdes, lint e build limpos.

- [ ] **Step 5: Commit**

```bash
git add app/src/features/empresa/hierarquia/montarMatriz.ts app/tests/montar-matriz.spec.ts
git commit -m "$(cat <<'EOF'
feat(empresa): montarMatriz -- a estrutura da grade como funcao pura

Setores nas colunas, graus nas faixas, pessoas nas celulas. Trata os casos
que a tabela de hoje esconde: empate de grau, pessoa sem setor, pessoa sem
cargo, cargo apagado, e desligado que permanece. Rank denso na posicao para
a escala visual nunca depender do numero cru do grau. 12 testes em Node.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Tarefa 4: `corDoSetor` — uma função decide a cor, para sempre

**Files:**
- Create: `app/src/features/empresa/hierarquia/corDoSetor.ts`
- Test: `app/tests/cor-do-setor.spec.ts` (novo)

**Interfaces:**
- Consumes: `CATEGORICAL_PALETTE` (`app/src/components/charts/palette.ts`).
- Produces: `corDoSetor(setor: { id: UUID | null; cor: string | null }): string` e `COR_SEM_SETOR: string`.

- [ ] **Step 1: Confirmar o formato da paleta**

```bash
cd app && grep -n "CATEGORICAL_PALETTE" -A 14 src/components/charts/palette.ts
```

O código abaixo assume um array de strings hex com `#`. Se o formato for outro, adapte a implementação **e** o teste antes de seguir.

- [ ] **Step 2: Escrever o teste que falha**

Criar `app/tests/cor-do-setor.spec.ts`:

```ts
import { test, expect } from 'playwright/test';
import { corDoSetor, COR_SEM_SETOR } from '../src/features/empresa/hierarquia/corDoSetor';
import { CATEGORICAL_PALETTE } from '../src/components/charts/palette';
import type { UUID } from '../src/types';

test('cor escolhida vence sempre', () => {
  expect(corDoSetor({ id: 'a' as UUID, cor: '#123456' })).toBe('#123456');
});

test('sem cor escolhida, deriva da id -- e o MESMO valor toda vez', () => {
  const um = corDoSetor({ id: 'setor-comercial' as UUID, cor: null });
  const dois = corDoSetor({ id: 'setor-comercial' as UUID, cor: null });
  expect(um).toBe(dois);
  expect(CATEGORICAL_PALETTE).toContain(um);
});

test('ids diferentes tendem a cores diferentes', () => {
  const cores = ['a', 'b', 'c', 'd'].map((id) => corDoSetor({ id: id as UUID, cor: null }));
  expect(new Set(cores).size).toBeGreaterThan(1);
});

test('string vazia conta como sem cor, nao como cor', () => {
  const derivada = corDoSetor({ id: 'x' as UUID, cor: '' });
  expect(CATEGORICAL_PALETTE).toContain(derivada);
});

test('"sem setor" tem cor neutra, fora da paleta', () => {
  expect(corDoSetor({ id: null, cor: null })).toBe(COR_SEM_SETOR);
  expect(CATEGORICAL_PALETTE).not.toContain(COR_SEM_SETOR);
});
```

- [ ] **Step 3: Rodar para ver falhar**

```bash
cd app && npx playwright test --project=unit tests/cor-do-setor.spec.ts
```

Esperado: FALHA — o módulo não existe.

- [ ] **Step 4: Implementar**

Criar `app/src/features/empresa/hierarquia/corDoSetor.ts`:

```ts
/**
 * A cor com que um setor aparece — na Hierarquia, no gráfico, na DRE, no
 * filtro. Uma função só, para que o mesmo setor nunca saia de duas cores em
 * duas telas.
 *
 * Esse é o defeito de hoje: a cor da barra do "gasto por setor" é a posição
 * que a linha calhou de ocupar na paleta, então trocar o período pode trocar a
 * cor do mesmo setor.
 *
 * Setor sem cor escolhida não fica sem cor: deriva uma da própria id, de forma
 * determinística. Estável entre sessões e dispositivos, sem gravar nada.
 */
import { CATEGORICAL_PALETTE } from '../../../components/charts/palette';
import type { UUID } from '../../../types';

/**
 * Cinza da coluna "Sem setor". Fora da paleta de propósito: ausência não é uma
 * categoria a mais e não pode competir visualmente com setor de verdade.
 */
export const COR_SEM_SETOR = '#9d99b4';

/** Soma posicional estável — espalha ids em N baldes sem depender de hash nativo. */
function indiceEstavel(texto: string, baldes: number): number {
  let soma = 0;
  for (let i = 0; i < texto.length; i += 1) soma = (soma * 31 + texto.charCodeAt(i)) % 100000;
  return soma % baldes;
}

export function corDoSetor(setor: { id: UUID | null; cor: string | null }): string {
  if (setor.cor !== null && setor.cor !== '') return setor.cor;
  if (setor.id === null) return COR_SEM_SETOR;
  return CATEGORICAL_PALETTE[indiceEstavel(setor.id, CATEGORICAL_PALETTE.length)]!;
}
```

- [ ] **Step 5: Rodar até verde e commitar**

```bash
cd app && npx playwright test --project=unit tests/cor-do-setor.spec.ts
cd app && npm run lint && npm run build
git add app/src/features/empresa/hierarquia/corDoSetor.ts app/tests/cor-do-setor.spec.ts
git commit -m "$(cat <<'EOF'
feat(empresa): corDoSetor -- uma funcao so decide a cor de um setor

Setor sem cor escolhida deriva uma da propria id, deterministica e estavel.
Existe para o mesmo setor nunca sair de duas cores em duas telas -- o
defeito de hoje, onde a cor da barra do "gasto por setor" e a posicao que a
linha calhou de ocupar na paleta.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Tarefa 5: Extrair `CriacaoInline` para arquivo próprio

Pré-requisito de qualquer desmonte de `HierarquiaPage.tsx`: `CategoriasDoSetor.tsx` importa esse componente de dentro do **arquivo de rota**.

**Files:**
- Create: `app/src/features/empresa/components/CriacaoInline.tsx`
- Modify: `app/src/features/empresa/pages/HierarquiaPage.tsx:331-496` (remover; passar a importar)
- Modify: `app/src/features/empresa/components/CategoriasDoSetor.tsx` (trocar o import)

**Interfaces:**
- Produces: `CriacaoInline` com a **mesma assinatura de hoje** (`rotulo`, `artigo`, `aoCriar`, `className`, `renderGatilho`, `camposExtras`).

- [ ] **Step 1: Mover o código sem alterá-lo**

Recortar o bloco de `HierarquiaPage.tsx` (linhas 331-496, do docblock ao fim do componente) para `app/src/features/empresa/components/CriacaoInline.tsx`, acrescentando os imports que ele usa (`useEffect`, `useRef`, `useState`, `type ReactNode` de `react`; `Button`, `Input`, `cn` de `../../../components/ui`; `mensagemDoBanco` de `../../../lib/onboarding`).

⚠️ **Zero mudança de comportamento nesta tarefa.** Nenhum rótulo, nenhuma classe, nenhum `aria-*`, nenhuma reordenação. `criar-funcionario-cargo.spec.ts` depende de `getByLabel('Nome do setor')`, `'Salvar setor'`, `getByLabel('Nome do cargo')` e `'Salvar cargo'` — todos nascem aqui.

- [ ] **Step 2: Trocar os imports nos dois consumidores**

Em `HierarquiaPage.tsx`, apagar o bloco movido e acrescentar:

```tsx
import { CriacaoInline } from '../components/CriacaoInline';
```

Em `CategoriasDoSetor.tsx`, trocar o import que aponta para `../pages/HierarquiaPage` por `./CriacaoInline`.

```bash
cd app && grep -rn "CriacaoInline" src/
```

Esperado: nenhuma referência a `CriacaoInline` vinda de `pages/HierarquiaPage`.

- [ ] **Step 3: Provar que nada mudou**

```bash
cd app && npm run lint && npm run build
cd app && npx playwright test --project=visual --grep "hierarquia|criar-funcionario"
cd app && npx playwright test --project=visual-empresa --grep "categoria|Categoria"
```

Esperado: **tudo verde sem ajustar nenhum teste.** Se algum teste precisar mudar, o movimento não foi puro — desfaça e refaça.

- [ ] **Step 4: Commit**

```bash
git add app/src/features/empresa/components/CriacaoInline.tsx app/src/features/empresa/pages/HierarquiaPage.tsx app/src/features/empresa/components/CategoriasDoSetor.tsx
git commit -m "$(cat <<'EOF'
refactor(empresa): extrai CriacaoInline para arquivo proprio

Movimento puro, zero mudanca de comportamento. CategoriasDoSetor importava
o popover de dentro do arquivo de ROTA da Hierarquia, o que impedia
desmontar a pagina. Pre-requisito da reestruturacao.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Tarefa 6: A grade aparece na tela, ao lado das abas

**Depende das Tarefas 2, 3, 4.**

A grade entra como uma **visão alternativa**, com as abas continuando a ser o padrão. Assim ela fica visível e testável de verdade, e **nenhum teste existente muda** — a tela só ganha um alternador. Trocar o padrão e remover as abas é o plano A2, quando os painéis de edição existirem.

**Files:**
- Create: `app/src/features/empresa/hierarquia/CartaoDePessoa.tsx`
- Create: `app/src/features/empresa/hierarquia/GradeHierarquia.tsx`
- Modify: `app/src/features/empresa/pages/HierarquiaPage.tsx` (alternador + montagem)
- Test: `app/tests/visual-empresa/grade-hierarquia.spec.ts` (novo)

**Interfaces:**
- Consumes: `montarMatriz`, `corDoSetor`, e os hooks que a página já usa (`useSetores`, `useCargos`, `useMembros`, `useVinculos`).
- Produces:
  ```tsx
  function CartaoDePessoa(props: { pessoa: PessoaNaMatriz; nomeDoSetor: string;
    corDoAnel: string; aoAbrir: (usuarioId: UUID) => void }): ReactNode
  function GradeHierarquia(props: { matriz: MatrizDaHierarquia;
    aoAbrirSetor: (setorId: UUID) => void; aoAbrirCargo: (cargoId: UUID) => void;
    aoAbrirPessoa: (usuarioId: UUID) => void }): ReactNode
  ```

### O piso de 44px manda no desenho

`hierarquia.spec.ts:134-152` reprova **qualquer** elemento focável dentro de `[data-hierarquia]` abaixo de 44px de altura tocável. O cartão de pessoa e a placa de cargo são `<button>`: os **botões** levam `min-h-11`; o visual menor (a placa, o avatar, o anel) vive dentro deles. **Não reduza o piso e não exclua o teste.**

- [ ] **Step 1: Ler como a página monta os dados hoje**

```bash
cd app && sed -n '150,240p' src/features/empresa/pages/HierarquiaPage.tsx
```

Anote: como `useMembros` e `useVinculos` são cruzados, o nome exato das variáveis de `souDono`/`meuVinculo`, e onde fica o `data-hierarquia`. A grade consome os **mesmos** dados já carregados — não acrescente consulta nenhuma.

- [ ] **Step 2: Escrever o teste que falha**

Criar `app/tests/visual-empresa/grade-hierarquia.spec.ts`. Copie o `beforeEach` de `app/tests/visual-empresa/hierarquia-autoridade.spec.ts` e ajuste os mocks para: 2 setores (`Comercial`, `Operações`), 3 cargos (`Gerente` grau 3, `Gerente de Ops` grau 3, `Analista` grau 7), e 4 pessoas — `Bruno` (Comercial/Gerente), `Diego` e `Marcos` (Comercial/Analista), `Tiago` (sem setor, sem cargo).

```ts
async function abrirGrade(page) {
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade' }).click();
}

test('as abas continuam sendo o padrao -- a grade e opcional', async ({ page }) => {
  await page.goto('/empresa/pessoas');
  await expect(page.getByRole('tab', { name: 'Pessoas', selected: true })).toBeVisible();
  await expect(page.getByRole('table', { name: /por setor e por grau/i })).toHaveCount(0);
});

test('a grade tem uma coluna por setor mais "Sem setor"', async ({ page }) => {
  await abrirGrade(page);
  await expect(page.getByRole('button', { name: /Setor Comercial/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Setor Operações/ })).toBeVisible();
  await expect(page.getByText('Sem setor')).toBeVisible();
});

test('uma faixa por grau, com os cargos daquele grau', async ({ page }) => {
  await abrirGrade(page);
  await expect(page.getByRole('button', { name: /Cargo Gerente,/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Cargo Gerente de Ops,/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Cargo Analista,/ })).toBeVisible();
});

test('duas pessoas do mesmo setor e grau empilham', async ({ page }) => {
  await abrirGrade(page);
  await expect(page.getByRole('button', { name: /Diego/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Marcos/ })).toBeVisible();
});

test('quem nao tem cargo aparece, nao some', async ({ page }) => {
  await abrirGrade(page);
  await expect(page.getByRole('button', { name: /Tiago/ })).toBeVisible();
  await expect(page.getByText('Sem cargo definido')).toBeVisible();
});

test('o cartao de pessoa leva setor e cargo no nome acessivel, nao so na cor', async ({ page }) => {
  await abrirGrade(page);
  const rotulo = await page.getByRole('button', { name: /Bruno/ }).getAttribute('aria-label');
  expect(rotulo).toMatch(/Gerente/);
  expect(rotulo).toMatch(/Comercial/);
});

test('todo alvo focavel da grade respeita o piso de 44px', async ({ page }) => {
  await abrirGrade(page);
  const focaveis = page.locator('[data-hierarquia] button, [data-hierarquia] a');
  const total = await focaveis.count();
  expect(total).toBeGreaterThan(0);
  for (let i = 0; i < total; i += 1) {
    const caixa = await focaveis.nth(i).boundingBox();
    if (!caixa) continue;
    const texto = (await focaveis.nth(i).textContent())?.trim() ?? '(sem texto)';
    expect(caixa.height, `alvo "${texto}" abaixo de 44px`).toBeGreaterThanOrEqual(44);
  }
});

test('a grade nao estoura a largura em 1024px', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  await abrirGrade(page);
  const estoura = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(estoura, 'a pagina nao rola na horizontal').toBe(false);
});
```

- [ ] **Step 3: Rodar para ver falhar**

```bash
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/grade-hierarquia.spec.ts
```

Esperado: o primeiro passa (as abas são o padrão hoje) e os demais falham — não existe botão "Grade".

- [ ] **Step 4: `CartaoDePessoa`**

Criar `app/src/features/empresa/hierarquia/CartaoDePessoa.tsx`:

```tsx
/**
 * Uma pessoa dentro de uma célula da grade.
 *
 * O anel colorido carrega o setor (spec A1) e é **decorativo**: a mesma
 * informação vai no `aria-label` em texto, porque cor sozinha nunca é
 * informação acessível. O `<button>` carrega o piso de 44px que
 * `hierarquia.spec.ts` exige de todo focável dentro de `[data-hierarquia]`; o
 * avatar e o anel, menores, vivem dentro dele.
 */
import { cn } from '../../../components/ui/utils';
import type { PessoaNaMatriz } from './montarMatriz';
import type { UUID } from '../../../types';

function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/);
  const primeira = partes[0]?.[0] ?? '?';
  const ultima = partes.length > 1 ? (partes.at(-1)?.[0] ?? '') : '';
  return (primeira + ultima).toUpperCase();
}

export function CartaoDePessoa({
  pessoa,
  nomeDoSetor,
  corDoAnel,
  aoAbrir,
}: {
  pessoa: PessoaNaMatriz;
  nomeDoSetor: string;
  corDoAnel: string;
  aoAbrir: (usuarioId: UUID) => void;
}) {
  const descricao = [pessoa.cargoNome ?? 'sem cargo', nomeDoSetor, pessoa.ativo ? null : 'desligada']
    .filter(Boolean)
    .join(', ');

  return (
    <button
      type="button"
      onClick={() => aoAbrir(pessoa.usuarioId)}
      aria-label={`${pessoa.nome} — ${descricao}`}
      className={cn(
        'flex min-h-11 w-full items-center gap-2 rounded-glass-sm border border-border-glass',
        'bg-surface px-2.5 py-1.5 text-left shadow-glass-sm transition-colors',
        'duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover',
        'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
        pessoa.ativo ? undefined : 'opacity-55',
      )}
    >
      <span
        aria-hidden
        className="grid size-7 shrink-0 place-items-center rounded-pill bg-text-muted text-[10px] font-bold text-white"
        style={{ boxShadow: `0 0 0 1.5px var(--color-surface), 0 0 0 3.5px ${corDoAnel}` }}
      >
        {iniciais(pessoa.nome)}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-xs font-semibold text-text-primary">{pessoa.nome}</span>
        <span
          className={cn(
            'block truncate text-[10px]',
            pessoa.ativo ? 'text-text-muted' : 'font-medium text-negative',
          )}
        >
          {pessoa.ativo ? (pessoa.cargoNome ?? 'Sem cargo') : 'Desligada'}
        </span>
      </span>
    </button>
  );
}
```

- [ ] **Step 5: `GradeHierarquia`**

Criar `app/src/features/empresa/hierarquia/GradeHierarquia.tsx`:

```tsx
/**
 * A grade: setores nas colunas, graus nas faixas, pessoas nas células.
 *
 * `<table>` de propósito — é uma matriz de verdade, e a semântica de tabela dá
 * de graça a navegação por leitor de tela (cabeçalho de linha e de coluna
 * anunciados junto da célula) que uma malha de `<div>` só simularia.
 *
 * A escala de autoridade (spec A2) vive aqui: grau mais forte tem numeral
 * maior e barra mais espessa. **Cor não participa** — ela é do setor (A1). A
 * placa de cargo é a opção C aprovada pelo dono: fundo `accent-soft`, texto
 * `accent-strong`, tamanho variando com o grau. O `<button>` que a contém leva
 * o piso de 44px; a placa, menor, vive dentro dele.
 */
import { cn } from '../../../components/ui/utils';
import { CartaoDePessoa } from './CartaoDePessoa';
import { corDoSetor } from './corDoSetor';
import type { FaixaDeGrau, MatrizDaHierarquia } from './montarMatriz';
import type { UUID } from '../../../types';

/** Escala por rank denso — nunca pelo número cru do grau. */
function escalaDaFaixa(faixa: FaixaDeGrau): { numeral: string; placa: string; barra: string } {
  if (faixa.nivel === null) {
    return {
      numeral: 'text-sm text-text-muted',
      placa: 'text-[11px] font-medium',
      barra: 'w-[3px] opacity-15',
    };
  }
  const fracao = faixa.totalDeFaixas <= 1 ? 0 : (faixa.posicao - 1) / (faixa.totalDeFaixas - 1);
  if (fracao < 0.25) {
    return { numeral: 'text-2xl', placa: 'text-[13.5px] font-bold', barra: 'w-[5px] opacity-100' };
  }
  if (fracao < 0.5) {
    return { numeral: 'text-xl', placa: 'text-[13px] font-semibold', barra: 'w-1 opacity-75' };
  }
  if (fracao < 0.75) {
    return { numeral: 'text-lg', placa: 'text-xs font-semibold', barra: 'w-1 opacity-50' };
  }
  return { numeral: 'text-base', placa: 'text-[11.5px] font-medium', barra: 'w-[3px] opacity-30' };
}

export function GradeHierarquia({
  matriz,
  aoAbrirSetor,
  aoAbrirCargo,
  aoAbrirPessoa,
}: {
  matriz: MatrizDaHierarquia;
  aoAbrirSetor: (setorId: UUID) => void;
  aoAbrirCargo: (cargoId: UUID) => void;
  aoAbrirPessoa: (usuarioId: UUID) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[860px] border-separate border-spacing-0">
        <caption className="sr-only">
          Pessoas da empresa por setor e por grau. Cada coluna é um setor, cada linha é um grau.
        </caption>
        <thead>
          <tr>
            <th scope="col" className="w-52 pr-3 pb-3 text-left align-bottom">
              <span className="text-[10px] font-bold tracking-[0.11em] text-text-muted uppercase">
                Grau · Setor
              </span>
            </th>
            {matriz.colunas.map((coluna) => (
              <th key={coluna.setorId ?? 'sem-setor'} scope="col" className="px-1 pb-3 align-bottom">
                {coluna.setorId === null ? (
                  <div className="rounded-glass-sm border border-dashed border-border-glass-strong px-3 py-2 text-left">
                    <span className="block text-[13px] font-semibold text-text-secondary">
                      {coluna.nome}
                    </span>
                    <span className="text-[10.5px] text-text-muted">
                      {coluna.quantidade === 1 ? '1 pessoa' : `${coluna.quantidade} pessoas`}
                    </span>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => aoAbrirSetor(coluna.setorId as UUID)}
                    aria-label={`Setor ${coluna.nome}, ${coluna.quantidade} pessoas`}
                    className={cn(
                      'relative flex min-h-11 w-full flex-col justify-center overflow-hidden',
                      'rounded-glass-sm border border-border-glass bg-surface py-2 pr-3 pl-4',
                      'text-left shadow-glass-sm transition-colors',
                      'duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover',
                      'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
                    )}
                  >
                    <span
                      aria-hidden
                      className="absolute inset-y-0 left-0 w-1"
                      style={{ backgroundColor: corDoSetor({ id: coluna.setorId, cor: coluna.cor }) }}
                    />
                    <span className="block truncate text-[13px] font-semibold text-text-primary">
                      {coluna.nome}
                    </span>
                    <span className="text-[10.5px] text-text-muted">
                      {coluna.quantidade === 1 ? '1 pessoa' : `${coluna.quantidade} pessoas`}
                    </span>
                  </button>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {matriz.faixas.map((faixa) => {
            const escala = escalaDaFaixa(faixa);
            const rotuloFaixa = faixa.nivel === null ? 'Sem cargo definido' : `Grau ${faixa.nivel}`;
            return (
              <tr key={faixa.nivel ?? 'sem-cargo'}>
                <th scope="row" className="py-1.5 pr-3 text-left align-top">
                  <div className="flex items-start gap-2.5 pt-1">
                    <span
                      aria-hidden
                      className={cn('shrink-0 self-stretch rounded-sm bg-accent', escala.barra)}
                    />
                    <span
                      className={cn(
                        'w-7 shrink-0 text-right font-numero leading-none font-bold text-text-primary',
                        escala.numeral,
                      )}
                    >
                      {faixa.nivel ?? '—'}
                    </span>
                    <span className="min-w-0">
                      <span className="sr-only">{rotuloFaixa}</span>
                      {faixa.cargos.map((cargo) => (
                        <button
                          key={cargo.id}
                          type="button"
                          onClick={() => aoAbrirCargo(cargo.id)}
                          aria-label={`Cargo ${cargo.nome}, ${rotuloFaixa}, ${faixa.quantidadePorCargo.get(cargo.id) ?? 0} pessoas`}
                          className={cn(
                            'mr-1.5 mb-0.5 inline-flex min-h-11 items-center rounded-glass-sm',
                            'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
                          )}
                        >
                          <span
                            className={cn(
                              'inline-flex items-center gap-1.5 rounded-glass-sm bg-accent-soft',
                              'px-2.5 py-1 font-display text-accent-strong',
                              escala.placa,
                            )}
                          >
                            {cargo.nome}
                            <span className="font-numero text-[10px] font-semibold opacity-60">
                              {faixa.quantidadePorCargo.get(cargo.id) ?? 0}
                            </span>
                          </span>
                        </button>
                      ))}
                    </span>
                  </div>
                </th>

                {matriz.colunas.map((coluna) => (
                  <td key={coluna.setorId ?? 'sem-setor'} className="px-1 py-1 align-top">
                    <div className="flex min-h-[52px] flex-col gap-1 rounded-glass-sm bg-accent-soft/25 p-1">
                      {matriz.pessoasEm(coluna.setorId, faixa.nivel).map((pessoa) => (
                        <CartaoDePessoa
                          key={pessoa.usuarioId}
                          pessoa={pessoa}
                          nomeDoSetor={coluna.nome}
                          corDoAnel={corDoSetor({ id: coluna.setorId, cor: coluna.cor })}
                          aoAbrir={aoAbrirPessoa}
                        />
                      ))}
                    </div>
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
```

- [ ] **Step 6: Ligar na página, com as abas como padrão**

Em `HierarquiaPage.tsx`, acrescentar os imports:

```tsx
import { useMemo, useState } from 'react'; // (se `useMemo`/`useState` já vierem, só complete)
import { GradeHierarquia } from '../hierarquia/GradeHierarquia';
import { montarMatriz } from '../hierarquia/montarMatriz';
```

Dentro do componente de rota, depois de os dados de setores/cargos/membros/vínculos já estarem resolvidos:

```tsx
  // Alternador temporário: a grade entra ao lado das abas, e as ABAS SEGUEM
  // SENDO O PADRÃO. Trocar o padrão e remover as abas é o plano A2, quando os
  // painéis de edição existirem — antes disso, a grade não sabe editar nada, e
  // torná-la padrão tiraria capacidade do produto no meio da campanha.
  const [visao, setVisao] = useState<'abas' | 'grade'>('abas');

  const matriz = useMemo(
    () =>
      montarMatriz({
        setores: setores ?? [],
        cargos: cargos ?? [],
        // MESMOS dados que as abas já carregaram — nenhuma consulta nova.
        pessoas: (membros ?? []).map((m) => {
          const vinculo = vinculos?.find((v) => v.usuario_id === m.usuario_id);
          return {
            usuarioId: m.usuario_id,
            nome: m.nome,
            avatarUrl: m.avatar_url ?? null,
            cargoId: vinculo?.cargo_id ?? null,
            setorId: vinculo?.setor_id ?? null,
            ativo: vinculo?.ativo ?? true,
          };
        }),
      }),
    [setores, cargos, membros, vinculos],
  );
```

⚠️ Os nomes `setores`, `cargos`, `membros`, `vinculos` acima são placeholders da leitura do Step 1 — **use os nomes reais** que você anotou lá, e o mesmo critério de cruzamento que `PessoasPage` já usa (`PessoasPage.tsx:456-475`).

Logo acima da `BarraDeAbas`, o alternador:

```tsx
      <div className="flex items-center gap-1 self-start rounded-glass-sm border border-border-glass p-0.5">
        {(['abas', 'grade'] as const).map((v) => (
          <button
            key={v}
            type="button"
            onClick={() => setVisao(v)}
            aria-pressed={visao === v}
            className={cn(
              'min-h-11 rounded-glass-sm px-3.5 text-sm font-semibold transition-colors',
              'duration-[var(--duration-fast)] ease-glass',
              'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
              visao === v
                ? 'bg-accent-soft text-accent-strong'
                : 'text-text-secondary hover:bg-surface-hover',
            )}
          >
            {v === 'abas' ? 'Abas' : 'Grade'}
          </button>
        ))}
      </div>
```

E o corpo passa a escolher entre os dois — as abas ficam **exatamente como estão**:

```tsx
      {visao === 'grade' ? (
        <GradeHierarquia
          matriz={matriz}
          // Os três painéis são do plano A2. Até lá, clicar não faz nada além
          // de não quebrar — nunca deixe um handler vazio silencioso virar
          // permanente sem estar escrito por quê.
          aoAbrirSetor={() => {}}
          aoAbrirCargo={() => {}}
          aoAbrirPessoa={() => {}}
        />
      ) : (
        <>{/* a BarraDeAbas e os três painéis de aba, sem nenhuma alteração */}</>
      )}
```

- [ ] **Step 7: Rodar até verde**

```bash
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/grade-hierarquia.spec.ts
```

Se o teste de 44px reprovar algum alvo, **suba o alvo** (`min-h-11` no `<button>`), nunca abaixe o teste. Se o de largura em 1024px reprovar, reduza `min-w-[860px]` ou o `w-52` do cabeçalho de linha — e registre o valor final no relatório.

- [ ] **Step 8: Provar que a tela velha não mudou**

```bash
cd app && npx playwright test --project=visual --grep "hierarquia|criar-funcionario"
cd app && npx playwright test --project=visual-empresa
cd app && npm run lint && npm run build
```

Esperado: **toda a suíte existente verde, sem um único ajuste.** Este é o critério que torna a Tarefa 6 segura — se algum teste da tela velha precisar mudar, a grade vazou para onde não devia.

- [ ] **Step 9: Commit**

```bash
git add app/src/features/empresa/hierarquia app/src/features/empresa/pages/HierarquiaPage.tsx app/tests/visual-empresa/grade-hierarquia.spec.ts
git commit -m "$(cat <<'EOF'
feat(empresa): a matriz setor x grau aparece ao lado das abas

Entra como visao alternativa, com as ABAS seguindo como padrao: assim a
grade fica visivel e testavel sem tirar nada do produto e sem mexer em
nenhum dos testes que fixam a tela velha. Trocar o padrao e remover as abas
e o plano A2, quando os paineis de edicao existirem.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Autorrevisão do plano

**Cobertura do spec (Partes A e B):** A1 (cor = setor) → Tarefas 1, 2, 4. A2 (autoridade por tamanho) → Tarefa 6, `escalaDaFaixa`. A6 (piso de qualidade) → constraint global e o teste de 44px da Tarefa 6. B2 (a matriz, célula empilhada, canto dos não posicionados) → Tarefa 3. B3 (placa de cargo escalada) → Tarefa 6.

**Deliberadamente fora deste plano, e cobertos pelo A2:** B3 "+ cargo", B4 (os três painéis), B5 (lista), B6 (arrastar), B7 (estados), e a remoção das abas. A Tarefa 6 passa `() => {}` nos três `aoAbrir*` **por isso**, com o comentário dizendo que é temporário.

**Consistência de tipos conferida, e um defeito corrigido.** `Setor` ganha `cor`/`icone` na Tarefa 2 e é consumido por `ColunaDeSetor` na 3 e por `corDoSetor` na 4; `PessoaNaMatriz` sai da 3 e entra em `CartaoDePessoa` na 6; `MatrizDaHierarquia` sai da 3 e entra em `GradeHierarquia` na 6.

O defeito: `corDoSetor` recebe `{ id, cor }`, mas `ColunaDeSetor` chama o campo de `setorId`, não `id` — `corDoSetor(coluna)` não compilaria. Corrigido nas duas chamadas da Tarefa 6 para `corDoSetor({ id: coluna.setorId, cor: coluna.cor })`, em vez de alargar `corDoSetor` para aceitar `{ setorId }`: ela é usada **fora** da grade (gráfico, DRE, filtros) e não deve conhecer o vocabulário da matriz.

---

## Depois deste plano

**A2 — os painéis e o corte:** `PainelLateral` com as três portas, `PainelDeSetor` (nome, cor, ícone, gasto do período, categorias, apagar-se-vazio), `PainelDeCargo` (hospeda o `EditorDeCargo`, que já trata os quatro eixos de autoridade corretamente e **não precisa ser reescrito**), `PainelDePessoa`, a criação nas bordas, e então a troca do padrão e a remoção das abas com a reescrita da suíte.

**A3 — completar:** visão em lista, arrastar com `dnd-kit`, estados (empresa nova, empresa grande, erro, sem permissão) e celular.
