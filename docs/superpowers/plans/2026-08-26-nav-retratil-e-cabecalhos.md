# Navegação retrátil do Volt Empresa + limpeza dos cabeçalhos — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dar ao Volt Empresa uma navegação lateral retrátil em três modos (Aberta 256px / Trilha 48px / Gaveta 288px), tirar o subtítulo decorativo de 8 telas e ressincronizar a paleta `Ctrl+K` com a barra — sem uma dependência nova.

**Architecture:** Três frentes independentes, executadas na ordem **B → C → A** que o spec §10 recomenda. **B** (subtítulos) só apaga `<p>` em 8 arquivos e ganha um tripwire de texto em Node puro. **C** (paleta) extrai `itensParaNav` de `AppShellEmpresa.tsx` para `features/empresa/itensDeNavegacao.ts` e faz a paleta derivar dali — uma fonte da verdade só. **A** (navegação) é escrita do zero sobre os tokens deste projeto, roubando só o *contrato de interação* da Sidebar do shadcn/ui: nenhuma string de classe vem de template pronto (a armadilha do `cn()` sem `tailwind-merge`, registrada no `CLAUDE.md`). O estado da barra sai para um módulo puro (`navEmpresaEstado.ts`) para ser testável em Node, antes de qualquer pixel; o desenho visual passa obrigatoriamente pela skill `frontend-design` (Tarefa 3) antes das Tarefas 5 e 6.

**Tech Stack:** React 19 + react-router-dom + Tailwind v4 (tokens em `app/src/index.css`) + `lucide-react` (já é dependência) + runner do `playwright` (import de `playwright/test`, **não** `@playwright/test`). Zero backend: nenhuma migration, nenhuma policy, nenhum arquivo em `supabase/`.

**Spec:** `docs/superpowers/specs/2026-08-26-nav-retratil-e-cabecalhos-design.md` (desenho aprovado pelo dono em conversa, 26/08/2026; commit `0c52473`).

## Global Constraints

- **Comandos de qualidade rodam de dentro de `app/`:** `npm run lint` (oxlint, **zero avisos `jsx-a11y`**), `npm run build` (`check:csp && tsc -b && vite build`, TypeScript strict), `npm test` (projetos `unit`, `visual` e `visual-empresa`).
- **Import de teste é `from 'playwright/test'`.** `@playwright/test` não está instalado.
- **Zero dependência nova em `app/package.json`.** Critério 16 do spec. Nada de `radix-ui`, `class-variance-authority`, `clsx`, `tailwind-merge`, nem biblioteca de tooltip.
- **Nenhuma string de classe copiada de template pronto.** `cn()` deste projeto é `join(' ')` puro (`app/src/components/ui/utils.ts`) — classe da base vence a que você passa, em silêncio. Escreva as classes olhando os tokens de `app/src/index.css`.
- **`routes/AppShell.tsx` NÃO deve ser aberto.** É a casca do lado Pessoal, fora do escopo (spec §2, §5.1, §5.2). Nenhum arquivo fora de `app/src/features/empresa/`, `app/src/index.css` e `app/tests/` é tocado, com a única exceção nomeada na tabela de arquivos.
- **Não ler, não escrever e não reutilizar `--mare-faixa-lateral`.** A largura da barra do Empresa é variável nova e própria, `--nav-empresa-largura`, declarada dentro de `.tema-empresa`.
- **A marca do item ativo não muda:** `aria-current="page"` + `box-shadow: inset 3px 0 0 var(--color-accent)`. `empresa-shell-item-ativo.spec.ts:54` mede o `box-shadow` e espera `inset`, `3px` e `91, 79, 232`.
- **O contrato de DOM que 6 arquivos de teste dependem:** o `<nav>` mantém `data-nav-empresa`; os itens continuam sendo `<a>` **filhos** dele; a contagem continua **9** (8 sem `gerir_pessoas`).
- **44px de altura mínima por item nos três modos.** `empresa-shell.spec.ts` mede `boundingBox().height` item a item — não basta o `min-h-11` estar na classe.
- **Nenhum teste cria usuário real** no Supabase de produção. Sessão falsa em `localStorage` + `page.route` interceptando `auth/v1` e `rest/v1`, como os testes de `tests/visual-empresa/` já fazem.
- **Commits vão direto no branch de trabalho** (`worktree-empresa-fase5`), um por tarefa, no formato `tipo(escopo): descricao` em português **sem acento na primeira linha**, terminando com `Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>`. Nada de push nem merge em `master` sem palavra do dono — `master` é auto-deploy pela Vercel.

---

## Estrutura de arquivos

| Arquivo | Responsabilidade | Tarefa |
|---|---|---|
| `app/src/features/empresa/pages/PainelPage.tsx` (modificar) | Apaga o `<p>` de subtítulo (linha 177-179). | 1 |
| `app/src/features/empresa/pages/LancamentosPage.tsx` (modificar) | Apaga o `<p>` de subtítulo (linha 297-300). | 1 |
| `app/src/features/empresa/pages/PendenciasPage.tsx` (modificar) | Apaga o `<p>` de subtítulo (linha 188-190). | 1 |
| `app/src/features/empresa/pages/DrePage.tsx` (modificar) | Apaga o `<p>` de subtítulo (linha 119). | 1 |
| `app/src/features/empresa/pages/OrcamentoPage.tsx` (modificar) | Apaga o `<p>` de subtítulo (linha 31). | 1 |
| `app/src/features/empresa/pages/ContasPage.tsx` (modificar) | Apaga o `<p>` de subtítulo (linha 151-153). | 1 |
| `app/src/features/empresa/pages/AnalisesEmpresaPage.tsx` (modificar) | Apaga o `<p>` de subtítulo (linha 125-127). | 1 |
| `app/src/features/empresa/pages/HierarquiaPage.tsx` (modificar) | Apaga o `<p>` de subtítulo (linha 159-161). **Não** mexe no `<h1>`. | 1 |
| `app/tests/cabecalhos-empresa.spec.ts` (novo) | Tripwire de texto em Node puro: as 8 frases não voltam; a de Pessoas continua. | 1 |
| `app/src/features/empresa/itensDeNavegacao.ts` (novo) | **Fonte única** dos itens de navegação: `ItemDeNavegacao`, `itensParaNav()`, os três grupos. | 2 |
| `app/src/features/empresa/components/PaletaComandos.tsx` (modificar) | Deriva as ações de navegação de `itensParaNav(podeGerirPessoas)`; ganha a prop `podeGerirPessoas`. | 2 |
| `app/tests/visual-empresa/paleta.spec.ts` (modificar) | Conserta a contagem de `ArrowDown` (a lista cresceu) e prova 8 vs 9 destinos. | 2 |
| `docs/superpowers/plans/2026-08-26-nav-retratil-direcao-visual.md` (novo) | Saída da skill `frontend-design`: a direção estética fechada, com valores exatos. | 3 |
| `app/src/features/empresa/navEmpresaEstado.ts` (novo) | Módulo **puro**: chave e leitura/escrita do `localStorage`, guarda do atalho, decisão do modo. | 4 |
| `app/tests/nav-empresa-estado.spec.ts` (novo) | Testes em Node puro do módulo acima (inclui `localStorage` que lança). | 4 |
| `app/src/index.css` (modificar) | Declara `--nav-empresa-largura` dentro de `.tema-empresa`, com o comentário-guarda sobre `--mare-faixa-lateral`. | 5 |
| `app/src/features/empresa/AppShellEmpresa.tsx` (modificar) | Remove `itensParaNav` daqui (T2); reescreve o `<nav>` em cabeçalho/grupos/rodapé, fia o estado e o `Ctrl+B` (T5); fia a Gaveta e o véu (T6). | 2, 5, 6 |
| `app/src/features/empresa/components/NavEmpresa.tsx` (novo) | O `<nav>` inteiro: cabeçalho (wordmark + botão), grupos com filete, itens com tooltip, rodapé (tema). | 5 |
| `app/tests/visual-empresa/nav-retratil.spec.ts` (novo) | Aberta ↔ Trilha: botão, `Ctrl+B`, guarda no campo de texto, persistência, tooltip, 44px. | 5 |
| `app/src/features/empresa/components/TopbarEmpresa.tsx` (modificar) | Ganha o botão `Menu` (<1024px) que abre a Gaveta. | 6 |
| `app/tests/visual/empresa-shell.spec.ts` (modificar) | Reescreve o teste da faixa horizontal (§5.4) e abre a Gaveta antes de medir a 800px (§5.3). | 6 |
| `app/tests/visual-empresa/nav-gaveta.spec.ts` (novo) | Gaveta: abre pelo `Menu`, sobrepõe sem encolher o `<main>`, `Esc` fecha e devolve o foco. | 6 |
| `RETOMAR-AQUI.md` (modificar) | Ponteiro de retomada atualizado para esta rodada. | 7 |
| `docs/ROADMAP-EMPRESA.md` (modificar) | Registro da rodada e das duas dívidas que ela abre. | 7 |

### Por que `NavEmpresa.tsx` sai de `AppShellEmpresa.tsx`

`AppShellEmpresa.tsx` já tem 556 linhas e cinco responsabilidades (resolver espaço, quatro estados de erro, cerimônia de primeira pessoa, paleta, casca). A barra retrátil acrescenta estado, atalho de teclado, foco preso e três modos — enfiar isso ali dentro faz o arquivo passar de 700 linhas e mistura "quem decide o que renderizar" com "como a barra se comporta". `NavEmpresa.tsx` recebe props e não sabe nada de espaço, sessão ou permissão: quem decide `podeGerirPessoas` continua sendo a casca.

### Desvios deliberados do spec, registrados

1. **A ordem dentro do grupo *Análise* não muda.** O spec §4.9 lista *"DRE · Orçamento · Análises"*; a ordem que existe hoje em `itensParaNav` é **DRE · Análises · Orçamento**. O spec estava descrevendo o *recorte dos grupos*, não pedindo reordenação — e trocar a posição de dois itens é mudança de comportamento que ninguém pediu. **Este plano preserva a ordem de hoje.** Se o dono quiser a ordem do spec, é uma linha para trocar depois.
2. **A duração da transição fica sob a Tarefa 3.** O spec §4.8 pede 200ms; os tokens do projeto são `--duration-fast: 120ms`, `--duration-base: 180ms`, `--duration-slow: 240ms` (`index.css:438-440`). Escrever `200ms` cru fura o sistema de tokens; escrever `--duration-slow` fura o spec por 40ms. **A Tarefa 3 decide e escreve o valor exato**; o padrão, se ela não tiver motivo para mudar, é o do spec (`duration-200`).
3. **A largura Aberta nasce em 256px.** O spec §4.3 já define o recuo (224px) caso a vistoria de design ache folgado. A Tarefa 3 pode exercer esse recuo — e só ele; qualquer outro valor precisaria de palavra nova do dono.

---

## Tarefa 1: Remover o subtítulo descritivo de 8 telas do Volt Empresa

Parte B do spec (§6). Primeira porque é a mais barata, não depende de nada e deixa a árvore limpa para o resto.

**Files:**
- Modify: `app/src/features/empresa/pages/PainelPage.tsx:177-179`
- Modify: `app/src/features/empresa/pages/LancamentosPage.tsx:297-300`
- Modify: `app/src/features/empresa/pages/PendenciasPage.tsx:188-190`
- Modify: `app/src/features/empresa/pages/DrePage.tsx:119`
- Modify: `app/src/features/empresa/pages/OrcamentoPage.tsx:31`
- Modify: `app/src/features/empresa/pages/ContasPage.tsx:151-153`
- Modify: `app/src/features/empresa/pages/AnalisesEmpresaPage.tsx:125-127`
- Modify: `app/src/features/empresa/pages/HierarquiaPage.tsx:159-161`
- Test: `app/tests/cabecalhos-empresa.spec.ts` (novo)

**Interfaces:**
- Consumes: nada.
- Produces: nada de código. Produz o **contrato de texto** que a Tarefa 7 confere de novo: as 8 frases não existem mais em `app/src/features/empresa/pages/`, e a frase de recorte por setor de `PessoasPage` continua.

**Guardas que valem para os 8 arquivos (spec §6.8):**
- Apagar **só** o `<p>` de subtítulo. Não substituir por outro elemento, não encurtar o texto, não tocar no `<h1>`.
- **Não** apagar a terceira linha (`ver tudo` / `registrar` / `apurar` / `planejar`) — é o "subtítulo de papel", decisão escrita, fora do escopo (spec §2, §6.3).
- **Não** apagar o `<Eyebrow>` de `AnalisesEmpresaPage` nem o de `HierarquiaPage`.
- Em `HierarquiaPage`, **não** fundir os dois cabeçalhos nem promover/rebaixar `<h1>` (spec §6.7). Apague o `<p>` e siga.
- Onde o `<header>`/`<div>` ficar com um filho só, a marcação que existia apenas para empilhar dois elementos pode ser simplificada — mas **só** onde o `<div>` não carrega classes de layout usadas por um irmão (`ContasPage`, `AnalisesEmpresaPage` e `LancamentosPage` têm `justify-between` no pai: o `<div>` interno **fica**).

- [ ] **Step 1: Escrever o tripwire que falha**

Criar `app/tests/cabecalhos-empresa.spec.ts`. É um teste de **texto em Node puro**, no molde de `app/tests/sem-medidor-inventado.spec.ts` — as telas de `/empresa/*` são rota protegida e a regra dura do projeto proíbe criar usuário real, então varrer o fonte é o alcance honesto aqui.

```ts
/**
 * Tripwire dos cabeçalhos do Volt Empresa (rodada de polimento, 2026-08-26).
 *
 * Oito telas perderam o parágrafo descritivo sob o `<h1>` (spec §6.2). Sem
 * este arquivo, a decisão vive só no diff: alguém reintroduz a prosa na
 * próxima tela nova e nada fica vermelho.
 *
 * A exceção é `PessoasPage`: o subtítulo dela é GERADO e é a única pista na
 * tela de que a lista está recortada por setor (spec §6.3). Ele não é prosa —
 * é informação de escopo de permissão, e este teste também guarda a
 * PERMANÊNCIA dele.
 *
 * LIMITE HONESTO: é tripwire de texto, não prova de renderização. Alguém que
 * escreva a mesma frase com outras palavras passa por ele. Pega o caso
 * realista — a frase antiga voltando por copiar-colar de uma tela irmã.
 */
import { test, expect } from 'playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Sobe a partir do cwd até achar `app/src` (npm test roda de `app/`). */
function raizDoSrc(): string {
  let dir = process.cwd();
  for (let i = 0; i < 5; i += 1) {
    if (existsSync(join(dir, 'src', 'features'))) return join(dir, 'src', 'features');
    if (existsSync(join(dir, 'app', 'src', 'features'))) return join(dir, 'app', 'src', 'features');
    dir = join(dir, '..');
  }
  throw new Error('nao achei app/src subindo a partir de ' + process.cwd());
}

const PAGINAS = join(raizDoSrc(), 'empresa', 'pages');

/** Fragmento exato do subtítulo que SAIU, por arquivo (spec §6.2). */
const SUBTITULOS_REMOVIDOS: ReadonlyArray<readonly [string, string]> = [
  ['PainelPage.tsx', 'o que fechou, o que está por vir'],
  ['LancamentosPage.tsx', 'registre e edite as saídas e entradas da empresa'],
  ['PendenciasPage.tsx', 'O que ainda não foi liquidado'],
  ['DrePage.tsx', 'Resultado gerencial de'],
  ['OrcamentoPage.tsx', 'Orçado × realizado por centro de custo'],
  ['ContasPage.tsx', 'Onde o dinheiro está'],
  ['AnalisesEmpresaPage.tsx', 'Tendência dos últimos'],
  ['HierarquiaPage.tsx', 'o cadastro que define o que cada pessoa vê'],
];

for (const [arquivo, frase] of SUBTITULOS_REMOVIDOS) {
  test(`${arquivo} não tem mais o parágrafo descritivo sob o título`, () => {
    const codigo = readFileSync(join(PAGINAS, arquivo), 'utf8');
    expect(codigo).not.toContain(frase);
  });
}

test('PessoasPage MANTÉM a frase de recorte por setor — ela é informação, não prosa', () => {
  const codigo = readFileSync(join(PAGINAS, 'PessoasPage.tsx'), 'utf8');
  expect(codigo).toContain('acesso no seu setor.');
  expect(codigo).toContain('acesso, sem setor definido.');
});
```

- [ ] **Step 2: Rodar e ver os 8 falharem**

```bash
cd app && npx playwright test --project=unit tests/cabecalhos-empresa.spec.ts
```

Esperado: **8 failed, 1 passed** — os oito `not.toContain` falham porque as frases ainda estão lá; o de `PessoasPage` já passa.

- [ ] **Step 3: Apagar os 8 parágrafos**

`PainelPage.tsx` — o `<header>` fica com `<h1>` e a terceira linha:

```tsx
      <header>
        <h1 className="text-xl font-bold text-text-primary">Painel</h1>
        <p className="font-dado text-[10px] font-semibold tracking-[0.14em] text-text-muted uppercase">ver tudo</p>
      </header>
```

`LancamentosPage.tsx` — o `<div>` interno **fica** (o `<header>` é `justify-between`):

```tsx
      <header data-lancamentos-acoes className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-text-primary">Lançamentos</h1>
          <p className="font-dado text-[10px] font-semibold tracking-[0.14em] text-text-muted uppercase">registrar</p>
        </div>
      </header>
```

`PendenciasPage.tsx` — aqui o `<div>` existia **só** para empilhar os dois; simplifica:

```tsx
        <h1 className="text-xl font-bold text-text-primary">Pendências</h1>
```

`DrePage.tsx`:

```tsx
      <header>
        <h1 className="text-xl font-bold text-text-primary">DRE</h1>
        <p className="font-dado text-[10px] font-semibold tracking-[0.14em] text-text-muted uppercase">apurar</p>
      </header>
```

`OrcamentoPage.tsx`:

```tsx
      <header>
        <h1 className="text-xl font-bold text-text-primary">Orçamento</h1>
        <p className="font-dado text-[10px] font-semibold tracking-[0.14em] text-text-muted uppercase">planejar</p>
      </header>
```

`ContasPage.tsx` — o `<div>` **fica** (`justify-between` com o botão):

```tsx
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-text-primary">Contas</h1>
        </div>
        <Button onClick={abrirNovaConta} className="shrink-0">
          Nova conta
        </Button>
      </header>
```

`AnalisesEmpresaPage.tsx` — o `<div>` **fica** (`justify-between` com o `SeletorJanela`), e o `<Eyebrow>` **fica**:

```tsx
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-text-primary">Análises</h1>
          <Eyebrow codigo="2.5–2.6" texto="tendência" />
        </div>
        <SeletorJanela janela={janela} aoMudar={setJanela} />
      </header>
```

`HierarquiaPage.tsx` — o `<div>` existia só para empilhar; simplifica. **O `<h1>` continua `<h1>`** (spec §6.7):

```tsx
        <h1 className="text-xl font-bold text-text-primary">Hierarquia</h1>
```

Se `rotulo`/`rotuloJanela`/`periodo` ficarem sem uso em algum arquivo depois da remoção, o `tsc -b` acusa — **apague a variável morta**, não a silencie com `_`.

- [ ] **Step 4: Rodar o tripwire e ver verde**

```bash
cd app && npx playwright test --project=unit tests/cabecalhos-empresa.spec.ts
```

Esperado: **9 passed**.

- [ ] **Step 5: Rodar os portões e os testes que tocam estas telas**

```bash
cd app && npm run lint && npm run build
cd app && npx playwright test --project=visual-empresa
```

Esperado: `lint` sem nenhum aviso `jsx-a11y` novo; `build` limpo; `visual-empresa` verde. Se algum teste travar uma das 8 frases, **pare e reporte** — o spec §6.8 afirma (por busca nos textos exatos) que nenhum trava, e um vermelho aqui contradiz o spec.

- [ ] **Step 6: Commit**

```bash
git add app/src/features/empresa/pages app/tests/cabecalhos-empresa.spec.ts
git commit -m "$(cat <<'EOF'
refactor(empresa): remove o subtitulo descritivo de 8 telas do Volt Empresa

Parte B do spec 2026-08-26-nav-retratil-e-cabecalhos-design (§6). Sai a prosa
decorativa; fica o que carrega informacao. `PessoasPage` mantem a frase de
recorte por setor, que e a unica pista de escopo de permissao na tela.
Tripwire de texto em Node puro guarda as duas decisoes.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Tarefa 2: Uma fonte da verdade para os itens de navegação, e a paleta Ctrl+K ressincronizada

Parte C do spec (§7). Independente da Tarefa 1 e **pré-requisito da Tarefa 5**: a barra nova vai importar o mesmo módulo.

**Files:**
- Create: `app/src/features/empresa/itensDeNavegacao.ts`
- Modify: `app/src/features/empresa/AppShellEmpresa.tsx:3-6,57-71,475,511` (tira a função daqui, importa dali, passa a prop)
- Modify: `app/src/features/empresa/components/PaletaComandos.tsx:3-5,34-37,51,129,141,164-216`
- Modify: `app/tests/visual-empresa/paleta.spec.ts:110-121`
- Test: `app/tests/visual-empresa/paleta.spec.ts` (dois testes novos)

**Interfaces:**
- Consumes: `paths` de `app/src/routes/paths.ts`; ícones de `lucide-react`.
- Produces — o módulo que as Tarefas 5 e 6 importam:
  ```ts
  export type GrupoDeNav = 'operacao' | 'analise' | 'apoio';
  export interface ItemDeNavegacao {
    para: string;
    rotulo: string;
    Icone: typeof PieChart;   // LucideIcon
    grupo: GrupoDeNav;
  }
  export const ORDEM_DOS_GRUPOS: readonly GrupoDeNav[];   // ['operacao','analise','apoio']
  export function itensParaNav(podeGerirPessoas: boolean): ItemDeNavegacao[];
  ```
- Produces — a nova prop pública da paleta:
  ```ts
  export interface PaletaComandosProps {
    aberta: boolean;
    aoFechar: () => void;
    podeGerirPessoas: boolean;   // NOVA, obrigatória
  }
  ```

### O defeito que esta tarefa fecha

`PaletaComandos.tsx:166-192` lista os destinos à mão e **divergiu**: não conhece **Contas** nem **Análises** (entraram na nav nas Tasks 8 e 16), e oferece **"Ir para Hierarquia" sem checar permissão** — na barra o item só existe para quem tem `gerir_pessoas`. Não é furo de segurança (a rota redireciona), é a promessa falsa que este projeto já nomeou como defeito reincidente. A correção não é acrescentar dois itens à mão: é **matar a segunda lista**.

- [ ] **Step 1: Escrever os dois testes que falham**

Em `app/tests/visual-empresa/paleta.spec.ts`, acrescentar ao fim do arquivo. O `beforeEach` que já existe (`mockarSessaoDeEmpresa`) responde `[]` a todo `**/rest/v1/**`, inclusive à RPC `espacos_onde_posso` — ou seja, **sem `gerir_pessoas`**. O segundo teste sobrescreve essa rota, no molde de `nav-por-permissao.spec.ts:45-53`.

```ts
test('sem gerir_pessoas: a paleta lista os 8 destinos da barra, na mesma ordem, e NÃO oferece Hierarquia', async ({
  page,
}) => {
  await page.goto('/empresa/lancamentos');
  await expect(page.getByRole('heading', { name: 'Lançamentos' })).toBeVisible();

  // A barra lateral é a referência: 8 links (Hierarquia recolhida).
  await expect(page.locator('[data-nav-empresa] a')).toHaveCount(8);

  await page.getByRole('button', { name: /Buscar ou comandar/ }).click();
  const paleta = page.getByRole('dialog', { name: 'Paleta de comandos' });
  await expect(paleta).toBeVisible();

  const destinos = paleta.getByRole('option', { name: /^Ir para / });
  await expect(destinos).toHaveCount(8);
  await expect(destinos).toHaveText([
    'Ir para Painel',
    'Ir para Lançamentos',
    'Ir para Pendências',
    'Ir para Contas',
    'Ir para DRE',
    'Ir para Análises',
    'Ir para Orçamento',
    'Ir para Consultor',
  ]);
  await expect(paleta.getByRole('option', { name: 'Ir para Hierarquia' })).toHaveCount(0);
});

test('com gerir_pessoas: a paleta ganha o 9º destino, Hierarquia, no fim da lista', async ({ page }) => {
  // Sobrescreve a RPC que o `beforeEach` deixou em `[]` — o veredito do BANCO
  // sobre "posso gerir pessoas aqui" (migration 0032), lido por
  // `useEspacosOndeGerencio`. Mesmo molde de `nav-por-permissao.spec.ts`.
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(['empresa-paleta']) }),
  );

  await page.goto('/empresa/lancamentos');
  await expect(page.getByRole('heading', { name: 'Lançamentos' })).toBeVisible();
  await expect(page.locator('[data-nav-empresa] a')).toHaveCount(9);

  await page.getByRole('button', { name: /Buscar ou comandar/ }).click();
  const paleta = page.getByRole('dialog', { name: 'Paleta de comandos' });
  const destinos = paleta.getByRole('option', { name: /^Ir para / });
  await expect(destinos).toHaveCount(9);
  await expect(destinos.nth(8)).toHaveText('Ir para Hierarquia');
});
```

- [ ] **Step 2: Rodar e ver falhar**

```bash
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/paleta.spec.ts
```

Esperado: os dois testes novos **falham**. O primeiro por `toHaveCount(8)` na paleta (hoje ela tem 7 destinos, incluindo Hierarquia indevidamente); o segundo por `toHaveCount(9)`.

- [ ] **Step 3: Criar o módulo `itensDeNavegacao.ts`**

Criar `app/src/features/empresa/itensDeNavegacao.ts` — o conteúdo migra de `AppShellEmpresa.tsx:46-71`, **com os docblocks junto** (eles carregam a decisão do spec §3g e o porquê de a regra vir do banco).

```ts
import {
  BarChart3, Hourglass, Landmark, LineChart, MessageSquare, PieChart, Receipt, Scale, Users,
} from 'lucide-react';
import { paths } from '../../routes/paths';

/**
 * A FONTE ÚNICA dos destinos de navegação do Volt Empresa.
 *
 * Morava dentro de `AppShellEmpresa.tsx` até 26/08/2026, e por isso a paleta
 * `Ctrl+K` mantinha uma SEGUNDA lista, escrita à mão — que divergiu: ficou sem
 * Contas e sem Análises (entraram na nav nas Tasks 8 e 16) e oferecia
 * "Ir para Hierarquia" a quem não pode gerir pessoas. Duas listas do mesmo
 * fato divergem; uma só, não.
 *
 * ── "Hierarquia" é o 9º item SE ELA governar alguma coisa (Task 10) ─────────
 * Achado A3 da auditoria: um funcionário comum (sem `gerir_pessoas`) via o
 * link, chegava à tela e não tinha nada útil para fazer lá. Decisão do dono
 * (spec §3g): esconder a aba inteira. `podeGerirPessoas` é o veredito da RPC
 * `espacos_onde_posso` (migration 0032), lido por `useEspacosOndeGerencio()`
 * — NUNCA uma reimplementação da regra aqui; este módulo só decide se o ÍTEM
 * aparece, não quem pode o quê.
 */

/**
 * Os três grupos da barra (spec §4.9). Os NOMES existem só no código e no
 * spec, para justificar o corte: na tela não há título de grupo, só um filete
 * entre eles — assim a Trilha (48px, só ícones) degrada limpo, virando dois
 * filetes entre ícones.
 */
export type GrupoDeNav = 'operacao' | 'analise' | 'apoio';

export const ORDEM_DOS_GRUPOS: readonly GrupoDeNav[] = ['operacao', 'analise', 'apoio'];

export interface ItemDeNavegacao {
  para: string;
  rotulo: string;
  Icone: typeof PieChart;
  grupo: GrupoDeNav;
}

/**
 * ⚠️ A ORDEM desta lista é contrato. A barra lateral e a paleta `Ctrl+K`
 * renderizam as duas a partir daqui, e `paleta.spec.ts` prova que as duas
 * casam. Mexer na ordem é mudar a interface de duas superfícies de uma vez.
 *
 * A ordem preservada é a de 26/08/2026 (DRE · Análises · Orçamento dentro do
 * grupo Análise). O spec §4.9 lista "DRE · Orçamento · Análises" ao descrever
 * o RECORTE dos grupos — descrição, não pedido de reordenação.
 */
export function itensParaNav(podeGerirPessoas: boolean): ItemDeNavegacao[] {
  const itens: ItemDeNavegacao[] = [
    { para: paths.empresaPainel,      rotulo: 'Painel',      Icone: PieChart,      grupo: 'operacao' },
    { para: paths.empresaLancamentos, rotulo: 'Lançamentos', Icone: Receipt,       grupo: 'operacao' },
    { para: paths.empresaPendencias,  rotulo: 'Pendências',  Icone: Hourglass,     grupo: 'operacao' },
    { para: paths.empresaContas,      rotulo: 'Contas',      Icone: Landmark,      grupo: 'operacao' },
    { para: paths.empresaDre,         rotulo: 'DRE',         Icone: BarChart3,     grupo: 'analise'  },
    { para: paths.empresaAnalises,    rotulo: 'Análises',    Icone: LineChart,     grupo: 'analise'  },
    { para: paths.empresaOrcamento,   rotulo: 'Orçamento',   Icone: Scale,         grupo: 'analise'  },
    { para: paths.empresaConsultor,   rotulo: 'Consultor',   Icone: MessageSquare, grupo: 'apoio'    },
  ];
  return podeGerirPessoas
    ? [...itens, { para: paths.empresaPessoas, rotulo: 'Hierarquia', Icone: Users, grupo: 'apoio' }]
    : itens;
}
```

- [ ] **Step 4: `AppShellEmpresa.tsx` passa a importar, e a paleta recebe a prop**

Em `AppShellEmpresa.tsx`:

1. Apagar o bloco `function itensParaNav(...)` (linhas 46-71) e a lista de ícones do `import` de `lucide-react` que só ela usava — **mantendo** `Building2` e `CloudOff`, que os estados de seção ainda consomem:

```tsx
import { Building2, CloudOff } from 'lucide-react';
import { itensParaNav } from './itensDeNavegacao';
```

2. Passar a permissão para a paleta (linha 475):

```tsx
      <PaletaComandos
        aberta={paletaAberta}
        aoFechar={() => setPaletaAberta(false)}
        podeGerirPessoas={podeGerirPessoas}
      />
```

O `<nav>` continua exatamente como está nesta tarefa — a Tarefa 5 é quem o reescreve. Aqui só a origem da lista muda.

- [ ] **Step 5: A paleta deriva os destinos da mesma função**

Em `PaletaComandos.tsx`:

1. O `import` de `lucide-react` perde os ícones de navegação e fica só com os das duas ações próprias:

```tsx
import { MoonStar, Plus, Receipt } from 'lucide-react';
import { itensParaNav } from '../itensDeNavegacao';
```

2. A prop nova, propagada até o corpo:

```tsx
export interface PaletaComandosProps {
  aberta: boolean;
  aoFechar: () => void;
  /**
   * O MESMO booleano que a barra lateral usa para decidir se "Hierarquia"
   * existe (`useEspacosOndeGerencio`, migration 0032). A paleta não consulta
   * nada por conta própria: ela recebe o veredito já lido pela casca, para
   * que as duas superfícies nunca possam discordar sobre a mesma pessoa.
   */
  podeGerirPessoas: boolean;
}

export function PaletaComandos({ aberta, aoFechar, podeGerirPessoas }: PaletaComandosProps) {
```

…e, no fim do componente:

```tsx
        <CorpoDaPaleta aoFechar={aoFechar} podeGerirPessoas={podeGerirPessoas} />
```

3. `CorpoDaPaleta` monta as ações a partir da lista compartilhada. Substitui o `useMemo` de `acoes` (linhas 164-216):

```tsx
function CorpoDaPaleta({ aoFechar, podeGerirPessoas }: { aoFechar: () => void; podeGerirPessoas: boolean }) {
```

```tsx
  const acoes: ItemPaleta[] = useMemo(
    () => [
      // Os destinos vêm da MESMA função que a barra lateral usa
      // (`features/empresa/itensDeNavegacao.ts`). Antes de 26/08/2026 esta
      // lista era escrita à mão aqui, e divergiu: ficou sem Contas e sem
      // Análises, e oferecia Hierarquia a quem não pode gerir pessoas.
      ...itensParaNav(podeGerirPessoas).map((item) => ({
        chave: `nav-${item.para}`,
        rotulo: `Ir para ${item.rotulo}`,
        Icone: item.Icone,
        executar: () => ir(item.para),
      })),
      {
        chave: 'novo-lancamento',
        rotulo: 'Novo lançamento',
        Icone: Plus,
        // `?novo=1` — contrato de interface com `LancamentosPage`, que foca o
        // primeiro campo da linha rápida ao ler o parâmetro.
        executar: () => ir(`${paths.empresaLancamentos}?novo=1`),
      },
      {
        chave: 'alternar-tema',
        rotulo: 'Alternar tema',
        Icone: MoonStar,
        // Sem coordenada de clique aqui (a ação vem do teclado/da paleta, não
        // de um ponto na tela) — a origem da transição circular é o CENTRO
        // da tela, como o brief pede.
        executar: () => {
          aoFechar();
          alternarTemaCircular(window.innerWidth / 2, window.innerHeight / 2);
        },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `ir`/`aoFechar` fecham sobre `navigate`/`aoFechar` estáveis; `podeGerirPessoas` é a única entrada que muda a lista.
    [podeGerirPessoas],
  );
```

`Receipt` continua importado: é o ícone dos resultados de busca (linha 227). `paths` continua importado: `?novo=1` usa.

- [ ] **Step 6: Consertar a contagem de `ArrowDown` do teste que já existia**

`paleta.spec.ts:117-121` navega 3× `ArrowDown` esperando cair em "Ir para DRE". A lista **cresceu**: com Contas entre Pendências e DRE, DRE passou do índice 3 para o **4**. O teste falha por desenho, não por defeito — é a mesma família do §5.4 do spec.

```ts
  // Painel(0) → Lançamentos(1) → Pendências(2) → Contas(3) → DRE(4).
  // Contas entrou na paleta em 26/08/2026, quando ela passou a derivar os
  // destinos da mesma lista da barra lateral — antes disso ela pulava de
  // Pendências direto para DRE.
  for (let i = 0; i < 4; i += 1) await page.keyboard.press('ArrowDown');
  await expect(paleta.getByRole('option', { name: 'Ir para DRE' })).toHaveAttribute('aria-selected', 'true');
```

- [ ] **Step 7: Rodar os testes da paleta e ver verde**

```bash
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/paleta.spec.ts
```

Esperado: **6 passed** (os 4 que já existiam + os 2 novos).

- [ ] **Step 8: Rodar os portões**

```bash
cd app && npm run lint && npm run build && npx playwright test --project=visual-empresa
```

Esperado: `lint` sem aviso `jsx-a11y`; `build` limpo; `visual-empresa` verde.

- [ ] **Step 9: Commit**

```bash
git add app/src/features/empresa/itensDeNavegacao.ts app/src/features/empresa/AppShellEmpresa.tsx app/src/features/empresa/components/PaletaComandos.tsx app/tests/visual-empresa/paleta.spec.ts
git commit -m "$(cat <<'EOF'
fix(empresa): paleta Ctrl+K deriva os destinos da mesma lista da barra lateral

Parte C do spec 2026-08-26-nav-retratil-e-cabecalhos-design (§7). A paleta
mantinha uma segunda lista escrita a mao, que divergiu: sem Contas, sem
Analises, e oferecendo Hierarquia a quem nao tem gerir_pessoas. `itensParaNav`
sai de AppShellEmpresa para um modulo proprio e vira fonte unica.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Tarefa 3: `frontend-design` — fechar a direção visual da barra retrátil

**PORTÃO OBRIGATÓRIO.** O spec §4.10 é explícito: *"o **como visual** — proporções finais, peso do filete, respiro — passa pela skill `frontend-design` na fase de implementação, como manda o `CLAUDE.md`"*. As Tarefas 5 e 6 **não podem começar** antes desta fechar. O spec fecha o *quê*; esta tarefa fecha o *como*.

**Files:**
- Create: `docs/superpowers/plans/2026-08-26-nav-retratil-direcao-visual.md`

**Interfaces:**
- Consumes: os tokens de `.tema-empresa` em `app/src/index.css:201-330` e o bloco `@media (prefers-reduced-motion: reduce)` em `:706`.
- Produces: valores exatos que as Tarefas 5 e 6 copiam sem re-decidir — largura Aberta, largura da Trilha, largura da Gaveta, duração e easing da transição, peso e cor do filete de grupo, respiro vertical entre grupos, tratamento do wordmark, posição e forma do tooltip, e o token de fundo do véu.

- [ ] **Step 1: Invocar a skill**

Invocar `frontend-design` (a skill, não uma leitura casual dela) com este briefing:

> Barra de navegação lateral do Volt Empresa, três modos: **Aberta** (≥1024px, padrão, 256px, ícone + rótulo), **Trilha** (≥1024px recolhida, 48px, só ícones + tooltip) e **Gaveta** (<1024px, 288px, sobreposta com véu). Nove itens curtos, em três grupos separados por filete **sem título de grupo**. Cabeçalho com o wordmark `VOLT` + botão de recolher; rodapé com o toggle de tema. Paleta e tokens existentes: `.tema-empresa` em `app/src/index.css` (`--color-accent` #5b4fe8, `bg-surface-strong`, `border-border-glass`, `--ease-glass`, `--duration-fast|base|slow`). **Restrições duras:** zero dependência nova; nenhuma string de classe copiada de template pronto (o `cn()` deste projeto é `join(' ')` puro e a classe da base vence a que você passa); a marca do item ativo — `box-shadow: inset 3px 0 0 var(--color-accent)` + `aria-current="page"` — **não muda**, é o único traço de cor de marca nesta casca; 44px de altura mínima por item nos três modos; `focus-visible` visível nos três modos. **A ousadia se concentra na Trilha** — é ela o elemento memorável, não enfeite espalhado.

- [ ] **Step 2: Escrever a direção fechada**

Criar `docs/superpowers/plans/2026-08-26-nav-retratil-direcao-visual.md` com, no mínimo, estas oito linhas resolvidas em **valores concretos** (não adjetivos):

1. **Largura Aberta:** 256px, ou o recuo de 224px que o spec §4.3 pré-autoriza. Nenhum outro valor.
2. **Largura da Trilha:** 48px de trilho, item de 40×44px dentro dele (spec §5.3). Confirmar ou ajustar o respiro lateral de 4px.
3. **Largura da Gaveta:** 288px.
4. **Transição de largura:** duração exata e easing. O spec §4.8 pede 200ms + `var(--ease-glass)`; os tokens do projeto são 120/180/240ms. **Decidir e justificar** — ver "Desvios deliberados" acima.
5. **Filete de grupo:** classe exata (`border-t border-border-glass`?), margem acima e abaixo, e como ele se comporta na Trilha (onde só ele sobra entre ícones).
6. **Cabeçalho e rodapé:** como o wordmark `VOLT` (hoje `text-[15px] font-extrabold tracking-[0.13em]`) se comporta na Trilha — encolhe para uma letra, vira `sr-only`, ou some. E se cabeçalho/rodapé ganham filete próprio.
7. **Tooltip da Trilha:** lado, distância, fundo, sombra, raio, e o `z-index` que garante que ele saia por cima do `<main>`. Sem biblioteca; sem atributo `title`.
8. **Véu da Gaveta:** token de fundo e desfoque. `PaletaComandos.tsx:120` já usa `bg-[rgb(10_8_20/0.4)] backdrop-blur-sm` — reusar ou divergir, com motivo.

O documento também registra **o que foi considerado e recusado**, no molde do spec §4.9 (a pílula deslizante já está recusada lá — não reabrir).

- [ ] **Step 3: Commit**

```bash
git add docs/superpowers/plans/2026-08-26-nav-retratil-direcao-visual.md
git commit -m "$(cat <<'EOF'
docs(design): direcao visual da navegacao retratil do Volt Empresa

Saida da skill frontend-design, portao obrigatorio do spec §4.10 antes de
tocar na barra. Fecha em valores concretos as oito decisoes que o spec deixou
para a implementacao: larguras, transicao, filete, cabecalho/rodape, tooltip
e veu.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Tarefa 4: O estado da barra — módulo puro, testado em Node

A lógica antes do pixel. Persistência, guarda do atalho e decisão de modo saem para um módulo sem React e sem DOM, para serem provados no projeto `unit` — onde o teste roda em milissegundos e cobre o caso que nenhum browser de teste reproduz bem: **`localStorage` que lança**.

**Files:**
- Create: `app/src/features/empresa/navEmpresaEstado.ts`
- Test: `app/tests/nav-empresa-estado.spec.ts`

**Interfaces:**
- Consumes: nada.
- Produces — o que a Tarefa 5 importa:
  ```ts
  export const CHAVE_NAV_RECOLHIDA = 'volt.nav.empresa.recolhida';
  export const ATALHO_RECOLHER = 'b';                    // Ctrl+B / ⌘B
  export function lerNavRecolhida(): boolean;            // sem valor guardado → false (Aberta)
  export function gravarNavRecolhida(recolhida: boolean): void;
  export function ehCampoDeTexto(alvo: EventTarget | null): boolean;
  export function ehAtalhoDeRecolher(evento: Pick<KeyboardEvent, 'ctrlKey' | 'metaKey' | 'key' | 'target'>): boolean;
  ```

- [ ] **Step 1: Escrever os testes que falham**

Criar `app/tests/nav-empresa-estado.spec.ts`. Roda no projeto `unit` (Node puro, sem browser) — o módulo é escrito para não tocar em nada além de `globalThis.localStorage`, que o teste substitui.

```ts
/**
 * O estado da navegação retrátil do Volt Empresa, em Node puro.
 *
 * Por que aqui e não num teste de browser: o caso que mais importa é
 * `localStorage` LANÇANDO — Safari em navegação privada faz o acessor
 * lançar, e um throw não tratado aqui derruba a casca inteira (spec §4.6).
 * Reproduzir isso num Chromium de teste é possível, mas frágil; substituir o
 * acessor em Node é exato.
 */
import { test, expect } from 'playwright/test';
import {
  CHAVE_NAV_RECOLHIDA,
  ehAtalhoDeRecolher,
  ehCampoDeTexto,
  gravarNavRecolhida,
  lerNavRecolhida,
} from '../src/features/empresa/navEmpresaEstado';

/** Substitui `globalThis.localStorage` e devolve como restaurar. */
function comArmazenamento(falso: Storage | undefined): () => void {
  const antes = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { value: falso, configurable: true, writable: true });
  return () => {
    if (antes) Object.defineProperty(globalThis, 'localStorage', antes);
    else delete (globalThis as { localStorage?: unknown }).localStorage;
  };
}

function armazenamentoDeMemoria(inicial: Record<string, string> = {}): Storage {
  const mapa = new Map(Object.entries(inicial));
  return {
    get length() { return mapa.size; },
    clear: () => mapa.clear(),
    getItem: (chave: string) => mapa.get(chave) ?? null,
    key: (i: number) => Array.from(mapa.keys())[i] ?? null,
    removeItem: (chave: string) => void mapa.delete(chave),
    setItem: (chave: string, valor: string) => void mapa.set(chave, valor),
  } as Storage;
}

const QUE_LANCA: Storage = {
  get length(): number { throw new Error('SecurityError'); },
  clear() { throw new Error('SecurityError'); },
  getItem() { throw new Error('SecurityError'); },
  key() { throw new Error('SecurityError'); },
  removeItem() { throw new Error('SecurityError'); },
  setItem() { throw new Error('SecurityError'); },
} as Storage;

test('sem nada guardado, a barra nasce ABERTA', () => {
  const restaurar = comArmazenamento(armazenamentoDeMemoria());
  try {
    expect(lerNavRecolhida()).toBe(false);
  } finally {
    restaurar();
  }
});

test('lê o valor guardado: "1" é recolhida, "0" é aberta, lixo é aberta', () => {
  for (const [guardado, esperado] of [['1', true], ['0', false], ['sim', false], ['', false]] as const) {
    const restaurar = comArmazenamento(armazenamentoDeMemoria({ [CHAVE_NAV_RECOLHIDA]: guardado }));
    try {
      expect(lerNavRecolhida(), `guardado=${JSON.stringify(guardado)}`).toBe(esperado);
    } finally {
      restaurar();
    }
  }
});

test('grava "1" / "0" na chave do padrão da casa', () => {
  const memoria = armazenamentoDeMemoria();
  const restaurar = comArmazenamento(memoria);
  try {
    gravarNavRecolhida(true);
    expect(memoria.getItem(CHAVE_NAV_RECOLHIDA)).toBe('1');
    gravarNavRecolhida(false);
    expect(memoria.getItem(CHAVE_NAV_RECOLHIDA)).toBe('0');
  } finally {
    restaurar();
  }
});

test('localStorage que LANÇA não derruba nada: lê Aberta e a escrita é silenciosa', () => {
  const restaurar = comArmazenamento(QUE_LANCA);
  try {
    expect(lerNavRecolhida()).toBe(false);
    expect(() => gravarNavRecolhida(true)).not.toThrow();
  } finally {
    restaurar();
  }
});

test('localStorage AUSENTE (SSR, ambiente sem DOM) também não derruba', () => {
  const restaurar = comArmazenamento(undefined);
  try {
    expect(lerNavRecolhida()).toBe(false);
    expect(() => gravarNavRecolhida(true)).not.toThrow();
  } finally {
    restaurar();
  }
});

test('ehCampoDeTexto reconhece input, textarea e contenteditable — e só eles', () => {
  const falso = (tag: string, editavel: string | null) => ({
    tagName: tag,
    isContentEditable: editavel === 'true',
    getAttribute: (nome: string) => (nome === 'contenteditable' ? editavel : null),
  });
  expect(ehCampoDeTexto(falso('INPUT', null) as unknown as EventTarget)).toBe(true);
  expect(ehCampoDeTexto(falso('TEXTAREA', null) as unknown as EventTarget)).toBe(true);
  expect(ehCampoDeTexto(falso('DIV', 'true') as unknown as EventTarget)).toBe(true);
  expect(ehCampoDeTexto(falso('DIV', null) as unknown as EventTarget)).toBe(false);
  expect(ehCampoDeTexto(falso('A', null) as unknown as EventTarget)).toBe(false);
  expect(ehCampoDeTexto(null)).toBe(false);
});

test('ehAtalhoDeRecolher: Ctrl+B e ⌘B sim; B sozinho não; dentro de campo de texto NÃO', () => {
  const foraDeCampo = { tagName: 'BODY', isContentEditable: false, getAttribute: () => null };
  const dentroDeCampo = { tagName: 'INPUT', isContentEditable: false, getAttribute: () => null };

  expect(ehAtalhoDeRecolher({ ctrlKey: true, metaKey: false, key: 'b', target: foraDeCampo as unknown as EventTarget })).toBe(true);
  expect(ehAtalhoDeRecolher({ ctrlKey: false, metaKey: true, key: 'B', target: foraDeCampo as unknown as EventTarget })).toBe(true);
  expect(ehAtalhoDeRecolher({ ctrlKey: false, metaKey: false, key: 'b', target: foraDeCampo as unknown as EventTarget })).toBe(false);
  expect(ehAtalhoDeRecolher({ ctrlKey: true, metaKey: false, key: 'k', target: foraDeCampo as unknown as EventTarget })).toBe(false);
  // A guarda que o spec §4.4 manda ESCREVER — o listener do Ctrl+K não a tem
  // para o próprio atalho dele, e presumir que existe seria o erro.
  expect(ehAtalhoDeRecolher({ ctrlKey: true, metaKey: false, key: 'b', target: dentroDeCampo as unknown as EventTarget })).toBe(false);
});
```

- [ ] **Step 2: Rodar e ver falhar**

```bash
cd app && npx playwright test --project=unit tests/nav-empresa-estado.spec.ts
```

Esperado: falha no import — `Cannot find module '../src/features/empresa/navEmpresaEstado'`.

- [ ] **Step 3: Escrever o módulo**

Criar `app/src/features/empresa/navEmpresaEstado.ts`:

```ts
/**
 * O estado da navegação retrátil do Volt Empresa — sem React, sem DOM além do
 * `localStorage`, para ser provável em Node puro.
 *
 * ── Por que try/catch em TUDO ───────────────────────────────────────────────
 * Em Safari com navegação privada o próprio ACESSOR `localStorage` lança
 * (`SecurityError`), antes mesmo de chamar `getItem`. Um throw aqui subiria
 * durante o render de `AppShellEmpresa` e derrubaria a casca inteira — a
 * pessoa perderia o app por causa de uma preferência cosmética. Falhar em
 * silêncio para "Aberta" é a degradação certa (spec §4.6).
 *
 * ── Por que a chave é `volt.nav.empresa.recolhida` ──────────────────────────
 * É o padrão da casa: `volt.espacoAtivo`, `volt.onboarding`,
 * `volt.primeira-pessoa`. NÃO é o cookie de 7 dias do shadcn — só o contrato
 * de interação foi emprestado de lá, nunca o mecanismo.
 */

export const CHAVE_NAV_RECOLHIDA = 'volt.nav.empresa.recolhida';

/**
 * A tecla do atalho de recolher, nomeada ao lado do `Ctrl+K` da paleta para
 * que quem vier depois ache os dois juntos (spec §4.4). `b` não conflita com
 * `k`; a checagem é `toLowerCase()`, então `Shift` não atrapalha.
 */
export const ATALHO_RECOLHER = 'b';

function armazenamento(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** Sem valor guardado — ou com valor ilegível — a barra nasce **Aberta**. */
export function lerNavRecolhida(): boolean {
  try {
    return armazenamento()?.getItem(CHAVE_NAV_RECOLHIDA) === '1';
  } catch {
    return false;
  }
}

export function gravarNavRecolhida(recolhida: boolean): void {
  try {
    armazenamento()?.setItem(CHAVE_NAV_RECOLHIDA, recolhida ? '1' : '0');
  } catch {
    // Preferência cosmética não vale uma exceção que sobe até o render.
  }
}

interface AlvoDeEvento {
  tagName?: string;
  isContentEditable?: boolean;
  getAttribute?: (nome: string) => string | null;
}

/**
 * O atalho NÃO dispara dentro de um campo de texto nem de um
 * `contenteditable`. Esta guarda precisa existir aqui: o listener do `Ctrl+K`
 * em `AppShellEmpresa` tem uma parecida, mas ela cobre só o atalho `/` — o
 * `Ctrl+K` dele dispara mesmo dentro de input, e presumir que a guarda "já
 * existe" era exatamente o erro que o spec §4.4 antecipou.
 */
export function ehCampoDeTexto(alvo: EventTarget | null): boolean {
  if (alvo === null) return false;
  const elemento = alvo as AlvoDeEvento;
  const tag = elemento.tagName ?? '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (elemento.isContentEditable === true) return true;
  return elemento.getAttribute?.('contenteditable') === 'true';
}

export function ehAtalhoDeRecolher(
  evento: Pick<KeyboardEvent, 'ctrlKey' | 'metaKey' | 'key' | 'target'>,
): boolean {
  if (!(evento.ctrlKey || evento.metaKey)) return false;
  if (evento.key.toLowerCase() !== ATALHO_RECOLHER) return false;
  return !ehCampoDeTexto(evento.target);
}
```

- [ ] **Step 4: Rodar os testes e ver verde**

```bash
cd app && npx playwright test --project=unit tests/nav-empresa-estado.spec.ts
```

Esperado: **7 passed**.

- [ ] **Step 5: Portões**

```bash
cd app && npm run lint && npm run build
```

Esperado: sem aviso `jsx-a11y`; `build` limpo.

- [ ] **Step 6: Commit**

```bash
git add app/src/features/empresa/navEmpresaEstado.ts app/tests/nav-empresa-estado.spec.ts
git commit -m "$(cat <<'EOF'
feat(empresa): estado da navegacao retratil em modulo puro, testado em Node

Persistencia em localStorage (chave volt.nav.empresa.recolhida, leitura e
escrita em try/catch), a tecla do atalho nomeada ao lado do Ctrl+K, e a guarda
de campo de texto que o spec §4.4 manda ESCREVER em vez de presumir. Sete
testes, incluindo localStorage que lanca e localStorage ausente.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Tarefa 5: Aberta ↔ Trilha — a barra retrátil no desktop

**Depende da Tarefa 3 (portão de design) e da Tarefa 4 (estado).** Se a Tarefa 3 não estiver commitada, **pare** e execute-a antes.

**Files:**
- Create: `app/src/features/empresa/components/NavEmpresa.tsx`
- Modify: `app/src/index.css` (dentro do bloco `.tema-empresa`, a partir de `:201`)
- Modify: `app/src/features/empresa/AppShellEmpresa.tsx:502-541` (o `<nav>` vira `<NavEmpresa …/>`) e o `useEffect` do teclado (`:409-426`)
- Test: `app/tests/visual-empresa/nav-retratil.spec.ts` (novo)

**Interfaces:**
- Consumes: `itensParaNav`, `ItemDeNavegacao`, `ORDEM_DOS_GRUPOS` (Tarefa 2); `lerNavRecolhida`, `gravarNavRecolhida`, `ehAtalhoDeRecolher` (Tarefa 4); os valores fechados na Tarefa 3.
- Produces:
  ```ts
  export interface NavEmpresaProps {
    podeGerirPessoas: boolean;
    /** Aberta (false) ou Trilha (true). Só vale a partir de `lg:`. */
    recolhida: boolean;
    aoAlternarRecolhida: () => void;
    /** Gaveta aberta (<1024px). A Tarefa 6 é quem passa `true` alguma vez. */
    gavetaAberta: boolean;
    aoFecharGaveta: () => void;
  }
  export function NavEmpresa(props: NavEmpresaProps): JSX.Element;
  export const ID_NAV_EMPRESA = 'nav-empresa';   // alvo do aria-controls
  ```
  **Nesta tarefa `gavetaAberta` já existe na interface e é sempre `false`** — a Tarefa 6 fia o `true`. Declarar as duas props agora evita mudar a assinatura no meio do caminho.

**Contrato de DOM que NÃO pode quebrar** (spec §5.5, seis arquivos de teste dependem):
- `<nav data-nav-empresa aria-label="Navegação principal" id={ID_NAV_EMPRESA}>`;
- os itens são `<a>` **filhos diretos ou descendentes** do `<nav>` — `[data-nav-empresa] a` tem de casar 9 (8 sem `gerir_pessoas`) e **nada mais**: o botão de recolher é `<button>`, o toggle de tema é `<button>`, o wordmark é `<span>`. **Nenhum `<a>` novo dentro do `<nav>`**;
- `aria-current="page"` no item ativo, e o `box-shadow` `inset 3px 0 0 var(--color-accent)`;
- o rótulo **nunca sai do DOM**: na Trilha ele vira `sr-only` (spec §4.5), para `toHaveText('Pendências')` de `empresa-shell-item-ativo.spec.ts:52` continuar casando.

- [ ] **Step 1: Escrever os testes que falham**

Criar `app/tests/visual-empresa/nav-retratil.spec.ts`. Usa o mesmo molde de mocks de `empresa-shell-item-ativo.spec.ts` (sessão falsa + `espacos` com uma empresa), e sobrescreve `espacos_onde_posso` para ter os 9 itens.

```ts
/**
 * A navegação retrátil do Volt Empresa — Aberta ↔ Trilha, a ≥1024px.
 *
 * Rota REAL (não `__preview`): a Gaveta e o botão de recolher vivem na casca
 * do ramo "app funcionando", que exige sessão + `perfis` + um espaço de
 * empresa de verdade.
 *
 * REGRA DURA DO PROJETO: sessão FALSA em `localStorage`, nenhuma rede real.
 */
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const EMPRESA_ID = 'empresa-nav-retratil';
const CHAVE = 'volt.nav.empresa.recolhida';

test.beforeEach(async ({ page }) => {
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Nav Retrátil', pessoal: false }]);
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EMPRESA_ID]) }),
  );
  await injetarSessaoFake(page, 'usuario-nav-retratil');
  await page.setViewportSize({ width: 1280, height: 800 });
});

test('sem nada no localStorage: barra ABERTA, 256px, 9 itens com rótulo visível', async ({ page }) => {
  await page.goto('/empresa/pendencias');

  const nav = page.locator('[data-nav-empresa]');
  await expect(nav).toBeVisible();
  const caixa = await nav.boundingBox();
  expect(caixa!.width).toBeGreaterThanOrEqual(250);
  expect(caixa!.width).toBeLessThanOrEqual(262);

  const itens = nav.locator('a');
  await expect(itens).toHaveCount(9);
  // Rótulo visível de verdade (não só no DOM) — é o que separa Aberta de Trilha.
  await expect(nav.getByRole('link', { name: 'Pendências' })).toBeVisible();
  await expect(nav.getByText('Pendências', { exact: true })).toBeVisible();
});

test('o botão recolhe para a TRILHA de 48px, com os 9 links ainda no DOM e nomeados', async ({ page }) => {
  await page.goto('/empresa/pendencias');

  const nav = page.locator('[data-nav-empresa]');
  const botao = page.getByRole('button', { name: 'Recolher navegação' });
  await expect(botao).toHaveAttribute('aria-expanded', 'true');
  await expect(botao).toHaveAttribute('aria-controls', 'nav-empresa');

  await botao.click();

  await expect(page.getByRole('button', { name: 'Expandir navegação' })).toHaveAttribute('aria-expanded', 'false');
  await expect.poll(async () => (await nav.boundingBox())!.width).toBeLessThanOrEqual(52);

  // O nome acessível SOBREVIVE — `sr-only`, não removido do DOM.
  const itens = nav.locator('a');
  await expect(itens).toHaveCount(9);
  await expect(nav.getByRole('link', { name: 'Pendências' })).toBeVisible();
  // …mas o rótulo já não ocupa caixa visível.
  await expect(nav.getByText('Pendências', { exact: true })).not.toBeInViewport();
});

test('na TRILHA cada item continua com pelo menos 44px de altura', async ({ page }) => {
  await page.goto('/empresa/pendencias');
  await page.getByRole('button', { name: 'Recolher navegação' }).click();
  await expect(page.getByRole('button', { name: 'Expandir navegação' })).toBeVisible();

  const itens = page.locator('[data-nav-empresa] a');
  const total = await itens.count();
  expect(total).toBe(9);
  for (let i = 0; i < total; i += 1) {
    const caixa = await itens.nth(i).boundingBox();
    expect(caixa).not.toBeNull();
    expect(caixa!.height, `item ${i}`).toBeGreaterThanOrEqual(44);
  }
});

test('foco de teclado num item da Trilha revela o tooltip com o nome', async ({ page }) => {
  await page.goto('/empresa/pendencias');
  await page.getByRole('button', { name: 'Recolher navegação' }).click();
  await expect(page.getByRole('button', { name: 'Expandir navegação' })).toBeVisible();

  const dica = page.locator('[data-nav-empresa] [data-dica]', { hasText: 'Pendências' });
  await expect(dica).toHaveCount(1);
  await expect(dica).not.toBeInViewport(); // escondida antes do foco

  await page.getByRole('link', { name: 'Pendências' }).focus();
  await expect(dica).toBeInViewport();
});

test('Ctrl+B alterna Aberta ↔ Trilha; dentro de um campo de texto NÃO alterna', async ({ page }) => {
  await page.goto('/empresa/lancamentos');
  const nav = page.locator('[data-nav-empresa]');
  await expect(page.getByRole('button', { name: 'Recolher navegação' })).toBeVisible();

  await page.keyboard.press('Control+b');
  await expect(page.getByRole('button', { name: 'Expandir navegação' })).toBeVisible();
  await expect.poll(async () => (await nav.boundingBox())!.width).toBeLessThanOrEqual(52);

  await page.keyboard.press('Control+b');
  await expect(page.getByRole('button', { name: 'Recolher navegação' })).toBeVisible();

  // Dentro de um campo de texto o atalho é inerte (spec §4.4).
  const campo = page.locator('[data-linha-rapida-lancamento]').getByLabel('Descrição');
  await campo.focus();
  await page.keyboard.press('Control+b');
  await expect(page.getByRole('button', { name: 'Recolher navegação' })).toBeVisible();
});

test('o modo escolhido sobrevive ao reload', async ({ page }) => {
  await page.goto('/empresa/pendencias');
  await page.getByRole('button', { name: 'Recolher navegação' }).click();
  await expect(page.getByRole('button', { name: 'Expandir navegação' })).toBeVisible();
  expect(await page.evaluate((c) => localStorage.getItem(c), CHAVE)).toBe('1');

  await page.reload();
  await expect(page.getByRole('button', { name: 'Expandir navegação' })).toBeVisible();
});

test('com localStorage indisponível a página carrega ABERTA e não quebra', async ({ page }) => {
  // O acessor lança, como no Safari privado — o caso do spec §4.6.
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() { throw new Error('SecurityError'); },
    });
  });
  await page.goto('/empresa/pendencias');

  await expect(page.locator('[data-nav-empresa] a')).toHaveCount(9);
  await expect(page.getByRole('button', { name: 'Recolher navegação' })).toBeVisible();
});

test('o item ativo mantém aria-current e a régua de acento nos DOIS modos', async ({ page }) => {
  await page.goto('/empresa/pendencias');

  for (const recolher of [false, true] as const) {
    if (recolher) {
      await page.getByRole('button', { name: 'Recolher navegação' }).click();
      await expect(page.getByRole('button', { name: 'Expandir navegação' })).toBeVisible();
    }
    const ativos = page.locator('[data-nav-empresa] a[aria-current="page"]');
    await expect(ativos).toHaveCount(1);
    const boxShadow = await ativos.evaluate((el) => getComputedStyle(el).boxShadow);
    expect(boxShadow).toContain('inset');
    expect(boxShadow).toContain('3px');
    expect(boxShadow).toContain('91, 79, 232');
  }
});
```

> **Nota sobre `injetarSessaoFake` e o `localStorage` que lança:** o último teste substitui o acessor **depois** que a sessão falsa já foi gravada (`addInitScript` roda a cada navegação, `injetarSessaoFake` roda uma vez no `beforeEach`). Se na execução ficar claro que a sessão deixa de ser lida e a casca cai no ramo "sem empresa", troque a substituição por uma que **só a chave `volt.nav.empresa.recolhida`** faça lançar, mantendo o resto funcional — o que o teste prova é que a barra degrada, não que o app inteiro sobrevive sem armazenamento.

- [ ] **Step 2: Rodar e ver falhar**

```bash
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/nav-retratil.spec.ts
```

Esperado: todos falham — não existe botão "Recolher navegação" e a barra tem 196px.

- [ ] **Step 3: Declarar a variável de largura no CSS**

Em `app/src/index.css`, dentro do bloco `.tema-empresa` (que começa em `:201`), acrescentar ao fim das declarações:

```css
  /* ── Largura da navegação lateral do Volt Empresa (26/08/2026) ────────────
     Variável PRÓPRIA, de propósito. NÃO reutilizar `--mare-faixa-lateral`
     (`:110` e `:701`): aquela é a largura da sidebar do lado PESSOAL, e serve
     para `Mar.tsx:48` recortar o corredor onde as bolhas não sobem. A casca de
     Empresa nunca monta o `<Mar>`.

     ⚠️ Se um dia a barra do PESSOAL virar retrátil, `--mare-faixa-lateral` tem
     de mudar NO MESMO COMMIT — senão as bolhas passam a subir por baixo da
     sidebar recolhida.

     O valor real é escrito pelo componente (`NavEmpresa.tsx`) em `style`,
     porque ele depende do modo; o que fica aqui é o padrão da Aberta, para a
     barra ter largura correta no primeiro pixel, antes de qualquer JS. */
  --nav-empresa-largura: 256px;
```

- [ ] **Step 4: Escrever `NavEmpresa.tsx`**

Criar `app/src/features/empresa/components/NavEmpresa.tsx`. **Todas as classes abaixo são de partida: os valores exatos vêm do documento da Tarefa 3.** Nenhuma delas foi copiada de template — são os tokens deste projeto.

```tsx
import { NavLink } from 'react-router-dom';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { cn } from '../../../components/ui';
import { ToggleTemaEmpresa } from './ToggleTemaEmpresa';
import { itensParaNav, ORDEM_DOS_GRUPOS, type ItemDeNavegacao } from '../itensDeNavegacao';
import { paths } from '../../../routes/paths';

/**
 * A navegação lateral do Volt Empresa em três modos (spec §4.3):
 *
 * | Modo    | Quando                        | Largura | Comportamento              |
 * |---------|-------------------------------|---------|----------------------------|
 * | Aberta  | ≥1024px, padrão               | 256px   | ícone + rótulo             |
 * | Trilha  | ≥1024px, recolhida pelo user  | 48px    | só ícone, rótulo `sr-only` |
 * | Gaveta  | <1024px, sempre               | 288px   | sobreposta, com véu        |
 *
 * O contrato de interação vem da Sidebar do shadcn/ui — SÓ o contrato. Nenhuma
 * string de classe veio de lá: o `cn()` deste projeto é `join(' ')` puro
 * (`components/ui/utils.ts`), então classe de template COLIDE EM SILÊNCIO com
 * a da base. Ver `CLAUDE.md`, armadilha descoberta na revisão da Fase 22.
 *
 * ── O que NÃO pode mudar aqui (seis arquivos de teste dependem) ─────────────
 * `data-nav-empresa` no `<nav>`; os itens são os ÚNICOS `<a>` dentro dele; a
 * contagem é 9 (8 sem `gerir_pessoas`); `aria-current="page"` e o
 * `box-shadow: inset 3px 0 0 var(--color-accent)` do item ativo — o único
 * traço de cor de marca nesta casca. O rótulo NUNCA sai do DOM: na Trilha ele
 * vira `sr-only`, o que preserva o nome acessível do link.
 */

export const ID_NAV_EMPRESA = 'nav-empresa';

export interface NavEmpresaProps {
  podeGerirPessoas: boolean;
  /** Aberta (`false`) ou Trilha (`true`). Só tem efeito a partir de `lg:`. */
  recolhida: boolean;
  aoAlternarRecolhida: () => void;
  /** Gaveta aberta (<1024px). Sempre `false` até a Tarefa 6 fiar o `true`. */
  gavetaAberta: boolean;
  aoFecharGaveta: () => void;
}

export function NavEmpresa({
  podeGerirPessoas,
  recolhida,
  aoAlternarRecolhida,
  gavetaAberta,
  aoFecharGaveta,
}: NavEmpresaProps) {
  const itens = itensParaNav(podeGerirPessoas);
  const IconeDoBotao = recolhida ? PanelLeftOpen : PanelLeftClose;

  return (
    <nav
      id={ID_NAV_EMPRESA}
      data-nav-empresa
      data-modo={recolhida ? 'trilha' : 'aberta'}
      aria-label="Navegação principal"
      style={{ '--nav-empresa-largura': recolhida ? '48px' : '256px' } as React.CSSProperties}
      className={cn(
        // Base (<1024px): a Gaveta. `fixed` + `translateX` — nunca `left`.
        'fixed inset-y-0 left-0 z-40 flex w-[288px] flex-col bg-surface-strong p-2',
        'text-text-secondary transition-transform duration-200 ease-glass motion-reduce:transition-none',
        gavetaAberta ? 'translate-x-0' : '-translate-x-full',
        // ≥1024px: coluna no fluxo, largura pela variável, transição de width.
        'lg:static lg:w-[var(--nav-empresa-largura)] lg:translate-x-0 lg:shrink-0 lg:p-2',
        'lg:transition-[width] lg:duration-200 lg:ease-glass lg:motion-reduce:transition-none',
      )}
    >
      {/* ── Cabeçalho: wordmark + botão de recolher ─────────────────────── */}
      <div className={cn('flex min-h-11 items-center gap-2 border-b border-border-glass pb-2', recolhida && 'lg:justify-center')}>
        <span
          aria-hidden
          className={cn(
            'px-2 text-[15px] font-extrabold tracking-[0.13em] text-text-primary',
            recolhida && 'lg:hidden',
          )}
        >
          VOLT
        </span>
        <button
          type="button"
          onClick={aoAlternarRecolhida}
          aria-expanded={!recolhida}
          aria-controls={ID_NAV_EMPRESA}
          className={cn(
            'ml-auto hidden size-9 items-center justify-center rounded-lg text-text-secondary lg:flex',
            recolhida && 'lg:ml-0',
            'hover:bg-surface-hover',
            'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
          )}
        >
          {/* Nome acessível TEXTUAL, não `aria-label` num ícone mudo. */}
          <IconeDoBotao size={16} aria-hidden />
          <span className="sr-only">{recolhida ? 'Expandir navegação' : 'Recolher navegação'}</span>
        </button>
        {/* Só na Gaveta: fechar sem depender do véu nem do Esc. */}
        <button
          type="button"
          onClick={aoFecharGaveta}
          className={cn(
            'ml-auto flex size-9 items-center justify-center rounded-lg text-text-secondary lg:hidden',
            'hover:bg-surface-hover',
            'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
          )}
        >
          <PanelLeftClose size={16} aria-hidden />
          <span className="sr-only">Fechar navegação</span>
        </button>
      </div>

      {/* ── Os três grupos, separados por filete, SEM título de grupo ───── */}
      {ORDEM_DOS_GRUPOS.map((grupo, indice) => {
        const doGrupo = itens.filter((item) => item.grupo === grupo);
        if (doGrupo.length === 0) return null;
        return (
          <div
            key={grupo}
            className={cn(
              'flex flex-col gap-1 py-2',
              indice > 0 && 'border-t border-border-glass',
            )}
          >
            {doGrupo.map((item) => (
              <ItemDaNav key={item.para} item={item} recolhida={recolhida} />
            ))}
          </div>
        );
      })}

      {/* ── Rodapé: tema ────────────────────────────────────────────────── */}
      <div className={cn('mt-auto border-t border-border-glass pt-2', recolhida && 'lg:flex lg:justify-center')}>
        <ToggleTemaEmpresa className="ml-1 lg:ml-0" />
      </div>
    </nav>
  );
}

/**
 * Um item. O tooltip da Trilha é um `<span aria-hidden>` posicionado à
 * direita, revelado por `group-hover:` / `group-focus-visible:` — cerca de 10
 * linhas, sem biblioteca. **Nunca o atributo `title`**: ele não aparece por
 * teclado e não existe no toque (spec §4.5).
 */
function ItemDaNav({ item, recolhida }: { item: ItemDeNavegacao; recolhida: boolean }) {
  const { para, rotulo, Icone } = item;
  return (
    <NavLink
      to={para}
      // Só o Painel precisa de `end`: `/empresa` é PREFIXO de toda outra rota
      // da seção, então sem isto ele ficaria "ativo" em qualquer aba — dois
      // `aria-current` ao mesmo tempo.
      end={para === paths.empresaPainel}
      className={({ isActive }) =>
        cn(
          'group relative flex min-h-11 items-center gap-2 whitespace-nowrap rounded-lg px-3 text-[13px]',
          recolhida && 'lg:w-10 lg:justify-center lg:px-0',
          'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
          // A régua vertical de destaque. Não é decoração opcional — é o único
          // traço de cor de marca nesta casca, e `empresa-shell-item-ativo`
          // mede o valor computado dela.
          isActive
            ? 'bg-accent-soft font-semibold text-text-primary shadow-[inset_3px_0_0_var(--color-accent)]'
            : 'hover:bg-surface-hover',
        )
      }
    >
      <Icone size={16} aria-hidden className="shrink-0" />
      {/* O rótulo NUNCA sai do DOM — na Trilha vira `sr-only`, o que preserva
          o nome acessível do link (e mantém `toHaveText` dos testes casando). */}
      <span className={recolhida ? 'lg:sr-only' : undefined}>{rotulo}</span>
      {recolhida && (
        <span
          data-dica
          aria-hidden
          className={cn(
            'pointer-events-none absolute left-full top-1/2 z-50 ml-2 hidden -translate-y-1/2 whitespace-nowrap',
            'rounded-glass-sm border border-border-glass bg-surface px-2 py-1 text-[12px] text-text-primary shadow-glass-lg',
            'lg:block lg:opacity-0 lg:transition-opacity lg:duration-[var(--duration-fast)] lg:ease-glass',
            'lg:group-hover:opacity-100 lg:group-focus-visible:opacity-100 lg:motion-reduce:transition-none',
          )}
        >
          {rotulo}
        </span>
      )}
    </NavLink>
  );
}
```

> **Se o teste do tooltip usar `not.toBeInViewport()`**, `opacity-0` sozinho não basta — um elemento transparente continua "in viewport". Ou o teste passa a medir `getComputedStyle(el).opacity`, ou o tooltip usa `invisible`/`visible` junto com a opacidade. **Escolha uma e use a mesma nos dois lugares**; a opacidade computada é a medida mais honesta do que a pessoa vê.

- [ ] **Step 5: Fiar em `AppShellEmpresa.tsx`**

1. Importar:

```tsx
import { NavEmpresa } from './components/NavEmpresa';
import { ehAtalhoDeRecolher, gravarNavRecolhida, lerNavRecolhida } from './navEmpresaEstado';
```

2. Estado, junto dos outros `useState` da casca (perto de `:407`):

```tsx
  // ── A barra retrátil (spec §4) ────────────────────────────────────────────
  // Lida do `localStorage` UMA vez, no inicializador — não num `useEffect`,
  // que faria a barra nascer Aberta e "pular" para a Trilha depois do primeiro
  // paint. `lerNavRecolhida` já é à prova de acessor que lança.
  const [navRecolhida, setNavRecolhida] = useState(lerNavRecolhida);
  const [gavetaAberta, setGavetaAberta] = useState(false); // nunca persiste (spec §4.6)

  function alternarNavRecolhida() {
    setNavRecolhida((atual) => {
      const proxima = !atual;
      gravarNavRecolhida(proxima);
      return proxima;
    });
  }
```

3. O `Ctrl+B`, **dentro do mesmo `useEffect` do `Ctrl+K`** (`:409-426`) — o spec §4.4 manda registrar os dois juntos, para quem vier depois achá-los de uma vez:

```tsx
    function aoTeclar(evento: KeyboardEvent) {
      const noCampoDeTexto =
        evento.target instanceof HTMLElement &&
        ['INPUT', 'TEXTAREA'].includes(evento.target.tagName);
      const atalhoCtrlK = (evento.ctrlKey || evento.metaKey) && evento.key.toLowerCase() === 'k';
      const atalhoBarra = evento.key === '/' && !noCampoDeTexto;
      if (atalhoCtrlK || atalhoBarra) {
        evento.preventDefault();
        setPaletaAberta(true);
        return;
      }
      // Ctrl+B / ⌘B — recolher a barra. Vizinho do Ctrl+K de propósito
      // (spec §4.4). A guarda de campo de texto vive em `ehAtalhoDeRecolher`,
      // que também cobre `contenteditable` — o que a guarda do Ctrl+K acima
      // não faz.
      if (ehAtalhoDeRecolher(evento)) {
        evento.preventDefault();
        alternarNavRecolhida();
      }
    }
```

`alternarNavRecolhida` não entra no array de dependências (`[appFuncionando]`): ela só usa a forma funcional de `setNavRecolhida`, então a identidade dela não importa. Se o `oxlint` reclamar, envolva em `useCallback` com `[]` — **não** silencie com `eslint-disable` sem motivo escrito.

4. Trocar o `<nav>` inteiro (`:502-541`) por:

```tsx
      {!semNavegacao && (
        <NavEmpresa
          podeGerirPessoas={podeGerirPessoas}
          recolhida={navRecolhida}
          aoAlternarRecolhida={alternarNavRecolhida}
          gavetaAberta={gavetaAberta}
          aoFecharGaveta={() => setGavetaAberta(false)}
        />
      )}
```

5. O `<div className="tema-empresa flex min-h-svh flex-col lg:flex-row">` perde o `flex-col`: abaixo de `lg:` a barra saiu do fluxo (é `fixed`), então o `<main>` ocupa a linha inteira sozinho.

```tsx
    <div className="tema-empresa flex min-h-svh flex-row">
```

- [ ] **Step 6: Rodar os testes novos até verde**

```bash
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/nav-retratil.spec.ts
```

Esperado: **8 passed**. Se o teste do tooltip falhar por causa de `not.toBeInViewport()`, aplique a decisão da nota do Step 4 — nos dois lugares.

- [ ] **Step 7: Rodar a suíte de empresa inteira**

```bash
cd app && npx playwright test --project=visual-empresa
```

Esperado: verde. Os seis arquivos que contam `[data-nav-empresa] a` rodam a 1280px, onde o padrão é Aberta — **nenhum deles deve mudar**. Se algum ficar vermelho, é o contrato de DOM que quebrou: conserte o componente, **não** o teste.

- [ ] **Step 8: Portões**

```bash
cd app && npm run lint && npm run build
```

Esperado: `lint` sem nenhum aviso `jsx-a11y`; `build` limpo.

- [ ] **Step 9: Commit**

```bash
git add app/src/index.css app/src/features/empresa/components/NavEmpresa.tsx app/src/features/empresa/AppShellEmpresa.tsx app/tests/visual-empresa/nav-retratil.spec.ts
git commit -m "$(cat <<'EOF'
feat(empresa): navegacao lateral retratil -- modos Aberta e Trilha

Parte A do spec 2026-08-26-nav-retratil-e-cabecalhos-design (§4), com a
direcao visual fechada pela skill frontend-design. Barra de 256px que recolhe
para uma trilha de 48px so com icones, pelo botao do cabecalho ou por Ctrl+B
(inerte dentro de campo de texto). Tooltip sem biblioteca, rotulo em sr-only
para o nome acessivel sobreviver, tres grupos separados por filete, e
persistencia em localStorage a prova de acessor que lanca.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Tarefa 6: A Gaveta — a barra abaixo de 1024px

**Depende das Tarefas 3 e 5.** Aqui a faixa horizontal com rolagem deixa de existir, e o teste que a protegia é **reescrito, não deletado** (spec §5.4).

**Files:**
- Modify: `app/src/features/empresa/components/TopbarEmpresa.tsx` (botão `Menu`)
- Modify: `app/src/features/empresa/AppShellEmpresa.tsx` (véu, foco preso, `Esc`, passar `aoAbrirGaveta` à topbar)
- Modify: `app/tests/visual/empresa-shell.spec.ts:34-41,47-61`
- Test: `app/tests/visual-empresa/nav-gaveta.spec.ts` (novo)

**Interfaces:**
- Consumes: `NavEmpresa` com `gavetaAberta`/`aoFecharGaveta` (Tarefa 5); os valores da Tarefa 3.
- Produces:
  ```ts
  export interface TopbarEmpresaProps {
    nomeEmpresa: string;
    aoBuscar?: () => void;
    /** Abre a Gaveta. Só renderiza o botão `Menu` quando vem — <1024px. */
    aoAbrirNavegacao?: () => void;
  }
  ```

- [ ] **Step 1: Reescrever o teste que contradiz o desenho novo**

Em `app/tests/visual/empresa-shell.spec.ts`, **substituir** o teste de `:34-41`. O que ele protegia — *a navegação não come a área de conteúdo no celular* — continua valendo, e fica mais forte: agora se mede o `<main>` antes e depois.

```ts
// Até 26/08/2026 este teste exigia `width > 700` a 800px, porque a lateral
// virava faixa HORIZONTAL no topo. O spec §5.4 substituiu esse comportamento
// pela Gaveta: a 800px a barra está FORA da tela até alguém pedir. O teste
// falhava por DESENHO, não por defeito — então foi reescrito, não deletado. O
// que ele protege continua o mesmo, medido melhor: a navegação não come a
// área de conteúdo no celular.
test('a 800px a navegação vira Gaveta sobreposta e não come a área de conteúdo', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 900 });
  await page.goto('/__preview/empresa');

  const nav = page.locator('[data-nav-empresa]');
  const principal = page.locator('main');

  // 1. Fora da tela antes de qualquer clique.
  await expect(nav).not.toBeInViewport();
  const larguraAntes = (await principal.boundingBox())!.width;

  // 2. O botão `Menu` da topbar a traz.
  await page.getByRole('button', { name: 'Abrir navegação' }).click();
  await expect(nav).toBeInViewport();
  const caixaNav = await nav.boundingBox();
  expect(caixaNav!.width).toBeGreaterThanOrEqual(280);
  expect(caixaNav!.width).toBeLessThanOrEqual(296);

  // 3. Sobreposta: o `<main>` NÃO encolheu.
  const larguraDepois = (await principal.boundingBox())!.width;
  expect(larguraDepois).toBe(larguraAntes);
});
```

E, em `:47-61`, o ramo de 800px passa a **abrir a Gaveta antes de contar e medir** (spec §5.3) — senão os 9 links não estão na tela:

```ts
test('cada item de navegação tem pelo menos 44px de altura, na coluna e na Gaveta', async ({ page }) => {
  for (const largura of [1280, 800] as const) {
    await page.setViewportSize({ width: largura, height: 800 });
    await page.goto('/__preview/empresa');

    // A 800px a barra é Gaveta e nasce fora da tela — sem abrir, os 9 links
    // não têm caixa para medir (spec §5.3, §5.4).
    if (largura === 800) {
      await page.getByRole('button', { name: 'Abrir navegação' }).click();
      await expect(page.locator('[data-nav-empresa]')).toBeInViewport();
    }

    const itens = page.locator('[data-nav-empresa] a');
    const total = await itens.count();
    expect(total).toBe(9);
    for (let i = 0; i < total; i += 1) {
      const caixa = await itens.nth(i).boundingBox();
      expect(caixa).not.toBeNull();
      expect(caixa!.height, `${largura}px, item ${i}`).toBeGreaterThanOrEqual(44);
    }
  }
});
```

> ⚠️ **Cuidado com a rota `/__preview/empresa`:** ela é `semSessao`, e nesse ramo `TopbarEmpresa` **não monta** (só o ramo "app funcionando" a renderiza — `AppShellEmpresa.tsx:466-474`). Se o botão `Menu` viver **só** na topbar, estes dois testes não acham botão nenhum. **Resolva pondo o botão `Menu` num lugar que exista nos dois ramos** — o mais simples é renderizá-lo na própria casca, ao lado do `<main>`, quando `!semNavegacao`, e passar a mesma função à topbar apenas como segunda porta. Se preferir mantê-lo só na topbar, então **estes dois testes têm de migrar para `tests/visual-empresa/`** com sessão falsa, como `nav-gaveta.spec.ts`. **Decida no Step 3 e deixe escrito no docblock do arquivo.**

- [ ] **Step 2: Escrever o teste da Gaveta que falha**

Criar `app/tests/visual-empresa/nav-gaveta.spec.ts`, com o mesmo `beforeEach` de `nav-retratil.spec.ts` (sessão falsa, empresa, `espacos_onde_posso` devolvendo o espaço), mas com `setViewportSize({ width: 800, height: 900 })`.

```ts
test('o véu cobre o conteúdo e o clique nele fecha a Gaveta', async ({ page }) => {
  await page.goto('/empresa/pendencias');
  await page.getByRole('button', { name: 'Abrir navegação' }).click();

  const nav = page.locator('[data-nav-empresa]');
  await expect(nav).toBeInViewport();

  await page.getByRole('button', { name: 'Fechar navegação (véu)' }).click({ position: { x: 5, y: 5 } });
  await expect(nav).not.toBeInViewport();
});

test('Esc fecha a Gaveta e devolve o foco ao botão que a abriu', async ({ page }) => {
  await page.goto('/empresa/pendencias');
  const abrir = page.getByRole('button', { name: 'Abrir navegação' });
  await abrir.click();
  await expect(page.locator('[data-nav-empresa]')).toBeInViewport();

  await page.keyboard.press('Escape');
  await expect(page.locator('[data-nav-empresa]')).not.toBeInViewport();
  await expect(abrir).toBeFocused();
});

test('com a Gaveta aberta o Tab circula DENTRO dela', async ({ page }) => {
  await page.goto('/empresa/pendencias');
  await page.getByRole('button', { name: 'Abrir navegação' }).click();
  const nav = page.locator('[data-nav-empresa]');
  await expect(nav).toBeInViewport();

  // 12 Tabs (9 links + fechar + tema + folga) e o foco continua na barra.
  for (let i = 0; i < 12; i += 1) await page.keyboard.press('Tab');
  const focoNaBarra = await page.evaluate(
    () => document.activeElement?.closest('[data-nav-empresa]') !== null,
  );
  expect(focoNaBarra).toBe(true);
});

test('navegar por um item fecha a Gaveta', async ({ page }) => {
  await page.goto('/empresa/pendencias');
  await page.getByRole('button', { name: 'Abrir navegação' }).click();
  await page.getByRole('link', { name: 'DRE' }).click();

  await expect(page).toHaveURL(/\/empresa\/dre$/);
  await expect(page.locator('[data-nav-empresa]')).not.toBeInViewport();
});
```

- [ ] **Step 3: Rodar os dois arquivos e ver falhar**

```bash
cd app && npx playwright test --project=visual tests/visual/empresa-shell.spec.ts
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/nav-gaveta.spec.ts
```

Esperado: vermelho nos dois — não existe botão "Abrir navegação".

- [ ] **Step 4: O botão `Menu` na topbar**

Em `TopbarEmpresa.tsx`, prop nova e botão à esquerda de tudo, **só abaixo de `lg:`**:

```tsx
import { ChevronLeft, ChevronRight, Menu, MoonStar, Search, Sun, Sunrise } from 'lucide-react';
```

```tsx
export interface TopbarEmpresaProps {
  nomeEmpresa: string;
  aoBuscar?: () => void;
  /**
   * Abre a Gaveta (<1024px). Opcional pelo mesmo motivo de `aoBuscar`: sem a
   * função, o botão não renderiza — "clique aqui" sem efeito é o defeito
   * reincidente que este projeto já registrou.
   */
  aoAbrirNavegacao?: () => void;
}
```

```tsx
export function TopbarEmpresa({ nomeEmpresa, aoBuscar, aoAbrirNavegacao }: TopbarEmpresaProps) {
```

…e, como primeiro filho do `<div className="mb-6 flex items-center gap-4">`:

```tsx
      {aoAbrirNavegacao && (
        <button
          type="button"
          onClick={aoAbrirNavegacao}
          className={cn(
            'flex size-11 shrink-0 items-center justify-center rounded-glass-sm text-text-secondary lg:hidden',
            'hover:bg-surface-hover',
            'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
          )}
        >
          <Menu size={20} aria-hidden />
          <span className="sr-only">Abrir navegação</span>
        </button>
      )}
```

- [ ] **Step 5: Véu, `Esc` e foco preso em `AppShellEmpresa.tsx`**

1. Passar a função à topbar (`:473`):

```tsx
        <TopbarEmpresa
          nomeEmpresa={empresaDoUsuario.nome}
          aoBuscar={() => setPaletaAberta(true)}
          aoAbrirNavegacao={() => setGavetaAberta(true)}
        />
```

2. O véu, irmão da `<NavEmpresa>`, só quando a Gaveta está aberta. Mesmo vocabulário do backdrop da paleta (`PaletaComandos.tsx:114-121`): um `<button>` de verdade, para ser clicável e focável de forma honesta.

```tsx
      {!semNavegacao && gavetaAberta && (
        <button
          type="button"
          aria-label="Fechar navegação (véu)"
          tabIndex={-1}
          onClick={() => setGavetaAberta(false)}
          className="fixed inset-0 z-30 cursor-default bg-[rgb(10_8_20/0.4)] backdrop-blur-sm lg:hidden"
        />
      )}
```

3. `Esc` fecha, foco volta ao botão que abriu, e o `Tab` circula dentro da barra. **O mecanismo já existe neste arquivo-irmão** — `PaletaComandos.tsx:74-108` resolve exatamente isso. Reusar a mesma disciplina:

```tsx
  // Quem tinha o foco antes de a Gaveta abrir — capturado no RENDER, não num
  // efeito, pelo mesmo motivo de `PaletaComandos.tsx:60-72`: efeitos disparam
  // de baixo para cima, e ler `document.activeElement` depois já pegaria um
  // elemento de dentro da própria barra.
  const focoAntesDaGavetaRef = useRef<HTMLElement | null>(null);
  const gavetaEstavaAbertaRef = useRef(false);
  if (gavetaAberta && !gavetaEstavaAbertaRef.current) {
    focoAntesDaGavetaRef.current = document.activeElement as HTMLElement | null;
  }
  gavetaEstavaAbertaRef.current = gavetaAberta;

  useEffect(() => {
    if (!gavetaAberta) return;

    function aoTeclarNaGaveta(evento: KeyboardEvent) {
      if (evento.key === 'Escape') {
        evento.preventDefault();
        setGavetaAberta(false);
        return;
      }
      if (evento.key !== 'Tab') return;
      const barra = document.getElementById(ID_NAV_EMPRESA);
      if (!barra) return;
      const focaveis = Array.from(
        barra.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );
      if (focaveis.length === 0) return;
      const primeiro = focaveis[0];
      const ultimo = focaveis[focaveis.length - 1];
      if (evento.shiftKey && document.activeElement === primeiro) {
        evento.preventDefault();
        ultimo.focus();
      } else if (!evento.shiftKey && document.activeElement === ultimo) {
        evento.preventDefault();
        primeiro.focus();
      }
    }

    document.addEventListener('keydown', aoTeclarNaGaveta);
    return () => {
      document.removeEventListener('keydown', aoTeclarNaGaveta);
      focoAntesDaGavetaRef.current?.focus?.();
    };
  }, [gavetaAberta]);
```

Importar `useRef` e `ID_NAV_EMPRESA`:

```tsx
import { Suspense, useEffect, useRef, useState } from 'react';
import { ID_NAV_EMPRESA, NavEmpresa } from './components/NavEmpresa';
```

4. **Navegar fecha a Gaveta.** Um `useLocation()` seria uma dependência nova de comportamento na casca; mais simples e local: em `NavEmpresa.tsx`, o `onClick` do `NavLink` chama `aoFecharGaveta()`. Como acima de `lg:` a Gaveta nunca está aberta, o `setState` é inócuo lá.

```tsx
    <NavLink
      to={para}
      onClick={aoFecharGaveta}
```

…o que faz `ItemDaNav` receber `aoFecharGaveta` por prop:

```tsx
function ItemDaNav({ item, recolhida, aoFecharGaveta }: { item: ItemDeNavegacao; recolhida: boolean; aoFecharGaveta: () => void }) {
```

- [ ] **Step 6: Rodar os dois arquivos até verde**

```bash
cd app && npx playwright test --project=visual tests/visual/empresa-shell.spec.ts
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/nav-gaveta.spec.ts
```

Esperado: verde nos dois. Se `empresa-shell.spec.ts` não achar o botão `Menu` em `/__preview/empresa`, aplique a decisão do aviso do Step 1 **e escreva no docblock do arquivo qual foi**.

- [ ] **Step 7: A conferência obrigatória do spec §5.5**

Não presumir. Listar **todo** teste que chama `setViewportSize` com largura <1024px e depois conta ou mede `[data-nav-empresa] a`:

```bash
cd app && grep -rn "setViewportSize" tests/visual tests/visual-empresa | grep -vE "width: (10[2-9][0-9]|1[1-9][0-9]{2}|[2-9][0-9]{3})"
```

Para cada arquivo que aparecer e que toque na navegação, abrir e conferir se precisa **abrir a Gaveta antes**. Registrar no relatório da tarefa a lista conferida — inclusive os que não precisaram de mudança, e por quê.

- [ ] **Step 8: Portões**

```bash
cd app && npm run lint && npm run build
cd app && npx playwright test --project=visual-empresa
cd app && npx playwright test --project=visual --workers=1
```

Esperado: `lint` sem aviso `jsx-a11y`; `build` limpo; as duas suítes verdes. `--workers=1` no `visual` é a disciplina medida do projeto (portão da Fase 5).

- [ ] **Step 9: Commit**

```bash
git add app/src/features/empresa app/tests/visual/empresa-shell.spec.ts app/tests/visual-empresa/nav-gaveta.spec.ts
git commit -m "$(cat <<'EOF'
feat(empresa): Gaveta -- a navegacao abaixo de 1024px sai do fluxo

Terceiro modo do spec §4.3. A faixa horizontal rolavel deixa de existir: a
barra nasce fora da tela e entra por translateX sobre o conteudo, com veu,
foco preso, Esc que devolve o foco ao botao Menu da topbar, e o <main> que nao
encolhe. O teste da faixa horizontal foi REESCRITO, nao deletado -- ele
codificava o comportamento substituido, e o que ele protegia agora e medido
melhor (spec §5.4).

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Tarefa 7: Portão completo, e o registro

Nenhuma linha de produto nova. Esta tarefa **mede** e **escreve o que ficou**.

**Files:**
- Modify: `RETOMAR-AQUI.md`
- Modify: `docs/ROADMAP-EMPRESA.md`

**Interfaces:**
- Consumes: tudo.
- Produces: os números reais do portão e as duas dívidas que esta rodada abre.

- [ ] **Step 1: O portão, em série, sem paralelismo**

```bash
cd app && npm run lint && npm run build && npx playwright test --project=unit && npx playwright test --project=visual-empresa && npx playwright test --project=visual --workers=1
```

**Anotar os números reais de cada projeto.** Os pisos, medidos no fecho da Fase 5 e mantidos pela Fase 6, são: `unit` ≥ 655, `visual-empresa` ≥ 155, `visual` 210/2/0. Esta rodada acrescenta ~16 testes (`unit` +7 +9 do tripwire de cabeçalhos, `visual-empresa` +8 +4 +2). **Um número ABAIXO do piso é falha, não ruído** — não seguir adiante.

- [ ] **Step 2: Conferir os 16 critérios de aceitação do spec §8, um a um**

Percorrer a lista do spec e marcar cada critério com **a evidência** (nome do teste que o prova, ou o comando cujo resultado o mostra). Critérios sem teste que os prove — se houver — viram linha explícita no relatório, não silêncio. Atenção especial ao **11** (*nenhuma tela do lado Pessoal mudou um pixel*), que se prova assim:

```bash
git diff --stat 398a1f8..HEAD -- app/src/features app/src/routes | grep -v "features/empresa"
```

Esperado: **saída vazia**. Qualquer arquivo fora de `features/empresa` nesse diff é violação do escopo (`routes/AppShell.tsx` acima de todos) e tem de ser revertido.

- [ ] **Step 3: Conferir que nenhuma dependência entrou**

```bash
git diff 398a1f8..HEAD -- app/package.json app/package-lock.json
```

Esperado: **saída vazia** (critério 16).

- [ ] **Step 4: Registrar as dívidas que esta rodada abre**

Em `docs/ROADMAP-EMPRESA.md`, PARTE 6, acrescentar:

1. **Dois `<h1>` na tela `/empresa/pessoas`.** `HierarquiaPage` monta `PessoasPage` dentro de um `tabpanel`, e as duas trazem `<h1>`. É defeito de estrutura **anterior a esta rodada** (o `oxlint`/`jsx-a11y` não o pega: a regra olha o elemento, não a árvore). O conserto correto é `PessoasPage` descer para `<h2>` quando montada dentro do casco. Não entrou aqui de propósito: mexer em hierarquia de headings é mudança semântica com risco de arrastar `hierarquia.spec.ts` (spec §6.7).
2. **Os subtítulos de Ajustes e Análises do lado Pessoal.** Adiados por dois motivos independentes: o lado Pessoal está fora desta rodada, e o subtítulo de Ajustes é **protegido por decisão escrita** (`2026-07-31-mare-identidade.md` §6.4, sob o princípio §5.2 *"Nada de informação existente removida"*). Removê-los reverte um spec aprovado — só sai com palavra nova e explícita do dono (spec §6.4).

E registrar as duas linhas que ficam **para o dono ver no ar** (spec §6.3, §9): se a terceira linha do cabeçalho (`ver tudo`/`apurar`/`planejar`) ficar órfã agora que é a única descrição sob o título, é **uma linha para apagar**, não um redesenho; e se 256px ficar folgado com rótulos curtos, o recuo pré-autorizado é 224px.

Manter a **Dívida 16** (polimento cosmético da Hierarquia) onde está: esta rodada mexeu no cabeçalho da tela, não no visual da matriz.

- [ ] **Step 5: Reescrever `RETOMAR-AQUI.md`**

O arquivo é **ponteiro, não cópia** (é a última linha dele). Deve dizer, em poucas linhas: que esta rodada está fechada; os números reais do portão do Step 1; que **não houve push nem merge em `master`** e que isso é decisão do dono (`master` é auto-deploy pela Vercel); o caminho do spec e o deste plano; e o que fazer ao retomar. **Não duplicar** o conteúdo do `ROADMAP-EMPRESA.md`.

- [ ] **Step 6: Commit**

```bash
git add RETOMAR-AQUI.md docs/ROADMAP-EMPRESA.md
git commit -m "$(cat <<'EOF'
docs(empresa): fecha a rodada de polimento do front -- portao e dividas

Numeros reais do portao rodado em serie, os 16 criterios do spec §8 conferidos
um a um com evidencia, e as duas dividas que a rodada abre registradas: os dois
<h1> de /empresa/pessoas e os subtitulos adiados do lado Pessoal.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

- [ ] **Step 7: Parar e apresentar ao dono**

**Não mesclar em `master`, não fazer push.** `master` é auto-deploy pela Vercel — todo push publica. Apresentar os números do portão, os 16 critérios e as dívidas, e esperar a palavra. Se ele autorizar, seguir `superpowers:finishing-a-development-branch`.

---

## Auto-revisão contra o spec

**Cobertura, seção a seção:**

| Seção do spec | Onde vive |
|---|---|
| §2 A (nav retrátil) | Tarefas 3, 4, 5, 6 |
| §2 B (8 subtítulos) | Tarefa 1 |
| §2 C (paleta) | Tarefa 2 |
| §2 "Não entra" | Global Constraints (`routes/AppShell.tsx` não é aberto; zero dependência) + Tarefa 7 Step 2 (diff vazio fora de `features/empresa`) |
| §4.1 estratégia sem o pacote | Global Constraints + docblock de `NavEmpresa.tsx` |
| §4.3 os três modos | Tarefas 5 (Aberta, Trilha) e 6 (Gaveta) |
| §4.4 controle manual (botão + Ctrl+B) | Tarefa 4 (guarda) + Tarefa 5 Step 5 (fiação junto do Ctrl+K) |
| §4.5 tooltip | Tarefa 5, `ItemDaNav` + teste de foco |
| §4.6 persistência | Tarefa 4 (módulo + 5 testes) + Tarefa 5 (teste de reload) |
| §4.7 acessibilidade | Tarefa 5 (`aria-expanded`, `aria-controls`, `sr-only`, 44px, `focus-visible`) + Tarefa 6 (foco preso, Esc, véu) |
| §4.8 movimento | Tarefa 3 (valores) + Tarefas 5/6 (`motion-reduce:`, `translateX`) |
| §4.9 hierarquia, topo/rodapé, Trilha memorável | Tarefa 2 (`GrupoDeNav`) + Tarefas 3 e 5 |
| §4.10 `frontend-design` obrigatória | **Tarefa 3, portão explícito das Tarefas 5 e 6** |
| §5.1 / §5.2 (não se aplicam) | Global Constraints + comentário-guarda no `index.css` (Tarefa 5 Step 3) |
| §5.3 44px | Tarefa 5 (teste da Trilha) + Tarefa 6 (ramo de 800px) |
| §5.4 teste da faixa horizontal | Tarefa 6 Step 1 (reescrito, não deletado) |
| §5.5 conferência arquivo a arquivo | Tarefa 6 Step 7 (`grep` + lista no relatório) |
| §6.2–§6.8 | Tarefa 1 |
| §6.7 dívida dos dois `<h1>` | Tarefa 7 Step 4 |
| §7 paleta | Tarefa 2 |
| §8 critérios 1–16 | Tarefa 7 Step 2 |
| §9 riscos | Mitigados nas tarefas: reescrita de teste (T6 S1), armadilha do `cn()` (Constraints), 256px (T3), linha órfã (T7 S4), foco da Gaveta (T6 S2) |

**Consistência de nomes entre tarefas** (conferido): `itensParaNav`, `ItemDeNavegacao`, `GrupoDeNav`, `ORDEM_DOS_GRUPOS` (T2) são consumidos com o mesmo nome em T5; `lerNavRecolhida`, `gravarNavRecolhida`, `ehAtalhoDeRecolher`, `CHAVE_NAV_RECOLHIDA` (T4) idem em T5; `ID_NAV_EMPRESA` e `NavEmpresaProps` (T5) idem em T6; `podeGerirPessoas` é o mesmo booleano em T2, T5 e T6; os nomes acessíveis `Recolher navegação` / `Expandir navegação` / `Abrir navegação` / `Fechar navegação` / `Fechar navegação (véu)` são usados com o mesmo texto nos testes e no componente.

**Dois pontos que o executor tem de decidir e escrever** (não são TBD do plano — são bifurcações que só a execução resolve, cada uma com o critério de decisão dado):
1. **Onde vive o botão `Menu`** — T6 Step 1, aviso: a rota `/__preview/empresa` não monta a `TopbarEmpresa`.
2. **Como o tooltip se esconde** — T5 Step 4, nota: `opacity-0` não satisfaz `not.toBeInViewport()`.
