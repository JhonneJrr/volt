# Tela de cargo — a folha que sobe e a matriz B — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trocar a gaveta lateral do cargo por uma folha que sobe de baixo (até 1120px) e reescrever a matriz de permissões no desenho da proposta B, com o resumo vivo da proposta A, a caixa-mãe "Ver todos os módulos" e "Copiar permissões de outro cargo".

**Architecture:** Três funções puras novas em `lib/` (resumo, caixa-mãe, cópia) carregam toda a regra e são testadas em Node. `PainelHierarquia` ganha uma forma por tipo (`cargo → folha`), sem segunda cópia do foco preso. `CamposDeCargo` troca a `<table>` por `MatrizDoCargo` — uma linha por módulo que revela as ações ao ligar o "Ver" —, consumida pelos TRÊS lugares que desenham a matriz hoje (folha, visão Abas, diálogo "Criar cargo").

**Tech Stack:** React 19 + TypeScript strict, Tailwind 4.3 (container queries nativas), Playwright (`playwright/test`) nos projetos `unit`, `visual` e `visual-empresa`.

**Spec:** `docs/superpowers/specs/2026-09-24-tela-de-cargo-folha-design.md` — leia inteiro antes da primeira tarefa. Referência visual: `docs/superpowers/mockups/2026-09-24-tela-de-cargo/proposta-B-aprovada.html` (a de 1120px).

## Global Constraints

- Trabalho no worktree `C:\Users\felip\Documents\app financ\.claude\worktrees\hierarquia`, branch `worktree-hierarquia`. Commit por tarefa; **push e deploy são do orquestrador, no fecho**.
- Comandos de dentro de `app/`. Teste por ARQUIVO: `npx playwright test --project=unit tests/<arquivo>.spec.ts` · `npx playwright test --project=visual-empresa tests/visual-empresa/<arquivo>.spec.ts` · `npx playwright test --project=visual tests/visual/<arquivo>.spec.ts`. **Nunca** a suíte inteira (estoura a janela de 600s; é do orquestrador). **Nunca** dois Playwright ao mesmo tempo, nem Playwright junto de `npm run build`.
- `| tail` mascara o exit code do Playwright: leia a linha `N passed` / `N failed`, nunca o status.
- Import de teste é `from 'playwright/test'` — `@playwright/test` NÃO está instalado.
- Antes de cada commit: `npm run lint` (zero erro, **zero aviso `jsx-a11y`**) e `npm run build` (TypeScript strict).
- `cn()` NÃO usa tailwind-merge: nunca passe duas classes que disputam a mesma propriedade; condicione com ternário (uma OU outra).
- A cor do texto de uma linha de escolha mora no `<label>`, nunca no `<span>` de dentro — os medidores de contraste dependem disso (`CamposDeCargo.tsx:88-94`).
- Nos testes, marque clicando no TEXTO do rótulo (`painel.getByText(rotulo, { exact: true }).click()`), nunca `.check()` no `<input class="sr-only">`; escope toda consulta ao diálogo (`page.getByRole('dialog', { name: 'Cargo' })`).
- Rótulo de verbo sai SEMPRE de `ROTULO_PERMISSAO`, de escopo de `ROTULO_ESCOPO`; nunca `Ver ${modulo.rotulo}`. Os dois avisos saem das constantes `AVISO_ANEXAR_NOTA` e `AVISO_FATURAR_CONTRATOS`, texto literal.
- **Nenhuma mudança de banco** (migration, policy, RPC). Nenhum teste toca a rede real: tudo por `page.route`.
- Folha: só para `selecao.tipo === 'cargo'`; largura máxima **1120px**; altura **`calc(100svh - 48px)`**; subida **400ms** (`--duration-folha`, curva `--ease-glass`); descida **200ms** (`--duration-folha-saida`, curva `--ease-saida: cubic-bezier(0.3, 0, 0.8, 0.15)`); sem alça de arrastar.
- A caixa-mãe alcança SÓ os 8 módulos de verbo `ver_*` (divergência D-P2); liga só o "Ver", nunca ação.
- O resumo do cargo **não** é `aria-live`.
- Ações de módulo com "Ver" desligado **não são renderizadas**; única exceção: `gerir_categorias` (`ACOES_SEM_VER`).
- Referência visual traduzida para os tokens do Volt — **nunca** copiar CSS do mockup (`docs/HARNESS.md` §11.3). `impeccable` é a única skill de interface; `frontend-design` e `taste-skill` estão banidas.
- **Vermelho pré-implementação colado no relatório:** todo teste novo roda ANTES do código e a saída vermelha vai literal no relatório da tarefa (`docs/HARNESS.md` §5, regra 1).
- Conserte o que leva menos de 5 minutos e está na sua área; o resto vira linha no relatório, não segunda frente (`docs/HARNESS.md` §5, regra 6).
- Mensagem de commit em ASCII, no formato `tipo(escopo): descricao`, como o histórico do repo.

## Divergências do spec registradas por este plano

Descobertas ao ler o código; cada uma está repetida dentro da tarefa que a implementa.

| # | O que muda em relação ao spec | Por quê (medido) | Tarefa |
|---|---|---|---|
| D-P1 | "Copiar de outro cargo" abre uma **lista na própria barra**, não um diálogo | `features/gastos/components/Dialog.tsx:76-80` fecha no `Esc` sem ceder a diálogo mais interno; aninhado em `DialogoCriarCargo`, um `Esc` fecharia os dois | 6 |
| D-P2 | A caixa-mãe alcança só os **8** módulos `ver_*` (o contador é "de 8", não "de 11") | Em Fiscal, Consultor e Equipe o verbo de entrada já é ação (`parametrizar_fiscal`, `usar_consultor`, `gerir_pessoas`); "Ver todos" concederia gerir pessoas — o contrário do menor privilégio que a spec §5.3 promete | 2, 5 |
| D-P3 | Para um delegado, o aviso "ficaram de fora" não aparece com os dados de hoje | A lista de origem é `cargosVisiveis`, que usa `cargoNaoMaiorQue` — a MESMA régua do alcance. A interseção fica como defesa em profundidade, provada em unit | 2, 6 |
| D-P4 | Cada módulo é `role="group"` + `aria-labelledby`, não `<fieldset>`/`<legend>` | `<legend>` tem renderização especial que briga com grid; o nome acessível é o mesmo | 4 |
| D-P5 | A descida anima só quando a folha fecha pelos PRÓPRIOS controles (Fechar, `Esc`, véu) | Fechar por fora (apagar o cargo chama `aoFechar` do pai) continua instantâneo — é o pai que desmonta | 3 |

## Review Focus

1. **`Esc`/"Fechar" repetido durante a descida** — quem aperta duas vezes espera que a folha feche uma vez e que, ao reabrir o mesmo cargo, ela suba e feche normalmente (sem ficar presa em "saindo"). Teste na Tarefa 3.
2. **"Apagar cargo" abre um diálogo de confirmação DENTRO da folha** — `Esc` tem de fechar só a confirmação, com a folha intacta e sem começar a descer. Teste na Tarefa 3.
3. **Tela baixa (1280×600) e celular (390×844)** — o "Salvar alterações" tem de estar à vista sem rolar a página, e quem rola é o miolo da folha, nunca a `window`. Testes nas Tarefas 3 e 7.
4. **Delegado usando a caixa-mãe** — ela nunca liga um "Ver" fora do alcance dele, e "todos" é relativo ao alcance (senão a caixa nunca sai de "parcial"). Testes nas Tarefas 2 e 5.
5. **Resumo mais longo possível no diálogo de 512px** (cargo copiado com todos os verbos) — sem estouro horizontal. Teste na Tarefa 7.

## Mapa de arquivos

| Arquivo | Responsabilidade | Tarefas |
|---|---|---|
| `app/src/lib/permissoes.ts` | + `ehVerboDeLeitura`, `ModuloComVer`, caixa-mãe, `copiarPermissoesDe` | 1, 2 |
| `app/src/lib/resumoDoCargo.ts` (novo) | a frase e os contadores do resumo | 1 |
| `app/src/index.css` | tokens da folha, curva de saída, animação da ação revelada | 3, 4 |
| `app/src/features/empresa/hierarquia/PainelHierarquia.tsx` | a forma por tipo, a folha, a descida | 3 |
| `app/src/features/empresa/components/CamposDeCargo.tsx` | `MatrizDoCargo` (linhas, caixa-mãe, gatilho da cópia); `StepperDeGrau` intacto | 4, 5, 6 |
| `app/src/features/empresa/components/FaixaDeResumo.tsx` (novo) | o bloco "Resumo do cargo" | 5 |
| `app/src/features/empresa/components/CopiarPermissoes.tsx` (novo) | a lista de cargos para copiar | 6 |
| `app/src/features/empresa/components/EditorDeCargo.tsx` | nova ordem; repassa a lista de cópia | 4, 6 |
| `app/src/features/empresa/hierarquia/DialogoCriarCargo.tsx` | a matriz nova a 512px | 4, 6 |
| `app/src/features/empresa/hierarquia/PainelDeCargo.tsx` | resumo na só-leitura; repassa a lista | 5, 6 |
| `app/src/features/empresa/pages/HierarquiaPage.tsx` | calcula e repassa `cargosParaCopiar` | 6 |

---

### Task 1: `ehVerboDeLeitura` e o resumo do cargo (funções puras)

**Files:**
- Modify: `app/src/lib/permissoes.ts` (acrescentar no fim do arquivo)
- Create: `app/src/lib/resumoDoCargo.ts`
- Test: `app/tests/resumo-do-cargo.spec.ts`

**Interfaces:**
- Consumes: `MODULOS`, `ROTULO_PERMISSAO`, `ROTULO_ESCOPO`, `PERMISSOES`, tipos `Escopo`, `Permissao` de `lib/permissoes.ts`.
- Produces:
  - `ehVerboDeLeitura(verbo: Permissao): boolean` (em `lib/permissoes.ts`)
  - `type ResumoDoCargo = { ve: string[]; pode: string[]; escopo: string; modulosComAcesso: number; acoes: number }`
  - `resumoDoCargo(escopo: Escopo, permissoes: Iterable<Permissao>): ResumoDoCargo`
  - `fraseDoResumo(r: ResumoDoCargo): string`
  - `juntarComE(itens: readonly string[]): string`

- [ ] **Step 1: Escrever o teste que falha**

Crie `app/tests/resumo-do-cargo.spec.ts`:

```ts
/**
 * O resumo do cargo em linguagem de gente (spec
 * 2026-09-24-tela-de-cargo-folha, §5.2) -- a frase que o dono le em vez de
 * reler a grade. Funcao pura: nenhum rotulo escrito a mao.
 */
import { expect, test } from 'playwright/test';
import { MODULOS, PERMISSOES, ROTULO_ESCOPO, ehVerboDeLeitura } from '../src/lib/permissoes';
import { fraseDoResumo, juntarComE, resumoDoCargo } from '../src/lib/resumoDoCargo';

test('juntarComE: vazio, um, dois e tres itens', () => {
  expect(juntarComE([])).toBe('');
  expect(juntarComE(['a'])).toBe('a');
  expect(juntarComE(['a', 'b'])).toBe('a e b');
  expect(juntarComE(['a', 'b', 'c'])).toBe('a, b e c');
});

test('ehVerboDeLeitura: so os `ver_*` -- os tres verbos de entrada que ja sao acao ficam de fora', () => {
  const deEntrada = MODULOS.flatMap((m) => (m.ver === null ? [] : [m.ver]));
  expect(deEntrada.filter(ehVerboDeLeitura)).toHaveLength(8);
  expect(deEntrada.filter((v) => !ehVerboDeLeitura(v)).sort()).toEqual([
    'gerir_pessoas',
    'parametrizar_fiscal',
    'usar_consultor',
  ]);
});

test('cargo sem verbo nenhum: ve so Lancamentos e diz que nao tem acao', () => {
  const r = resumoDoCargo('proprios', []);
  expect(r.ve).toEqual(['Lançamentos']);
  expect(r.pode).toEqual([]);
  expect(r.modulosComAcesso).toBe(1);
  expect(r.acoes).toBe(0);
  expect(fraseDoResumo(r)).toBe(
    'Este cargo vê Lançamentos. Não tem nenhuma ação marcada. Vê só os lançamentos que ela mesma fez.',
  );
});

test('o exemplo da spec: "ve" e "pode" na ordem de MODULOS, escopo literal', () => {
  const r = resumoDoCargo('setor', ['ver_faturamento', 'faturar', 'ver_contas', 'baixar_titulo', 'ver_contratos']);
  expect(r.ve).toEqual(['Lançamentos', 'Contas', 'Contratos', 'Faturamento']);
  expect(r.pode).toEqual(['dar baixa em título a pagar ou a receber', 'emitir faturas']);
  expect(r.modulosComAcesso).toBe(4);
  expect(r.acoes).toBe(2);
  expect(fraseDoResumo(r)).toBe(
    'Este cargo vê Lançamentos, Contas, Contratos e Faturamento. ' +
      'Pode dar baixa em título a pagar ou a receber e emitir faturas. ' +
      'Vê só os lançamentos do setor dela.',
  );
});

test('Fiscal, Consultor e Equipe entram em "pode", nunca em "ve" -- neles ver ja e agir', () => {
  const r = resumoDoCargo('tudo', ['parametrizar_fiscal', 'usar_consultor', 'gerir_pessoas']);
  expect(r.ve).toEqual(['Lançamentos']);
  expect(r.pode).toEqual([
    'definir os parâmetros fiscais da empresa',
    'falar com o Consultor',
    'gerir pessoas e cargos',
  ]);
  // Os tres modulos CONTAM como acesso (a aba aparece), mas nao como acao.
  expect(r.modulosComAcesso).toBe(4);
  expect(r.acoes).toBe(0);
});

test('`gerir_categorias` sem `gerir_pessoas`: e acao, e o modulo Equipe NAO conta como acesso', () => {
  const r = resumoDoCargo('proprios', ['lancar', 'gerir_categorias']);
  expect(r.ve).toEqual(['Lançamentos']);
  expect(r.pode).toEqual(['lançar despesa e receita', 'criar e apagar categorias do setor']);
  expect(r.modulosComAcesso).toBe(1);
  expect(r.acoes).toBe(2);
});

test('os tres escopos saem literais de ROTULO_ESCOPO', () => {
  for (const escopo of ['tudo', 'setor', 'proprios'] as const) {
    expect(resumoDoCargo(escopo, []).escopo).toBe(ROTULO_ESCOPO[escopo]);
  }
});

test('cargo com TODOS os verbos: cada verbo aparece uma vez so, e os contadores fecham', () => {
  const r = resumoDoCargo('tudo', PERMISSOES);
  const leitura = PERMISSOES.filter(ehVerboDeLeitura);
  expect(r.ve).toHaveLength(1 + leitura.length); // Lancamentos + os 8 `ver_*`
  expect(r.pode).toHaveLength(PERMISSOES.length - leitura.length);
  expect(new Set(r.pode).size).toBe(r.pode.length);
  expect(r.modulosComAcesso).toBe(MODULOS.length);
  expect(r.acoes).toBe(MODULOS.reduce((soma, m) => soma + m.acoes.length, 0));
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx playwright test --project=unit tests/resumo-do-cargo.spec.ts`
Expected: FAIL — `ehVerboDeLeitura` não é exportado e `../src/lib/resumoDoCargo` não existe. Cole a saída no relatório.

- [ ] **Step 3: Implementar**

No FIM de `app/src/lib/permissoes.ts`, acrescente:

```ts
/**
 * O verbo de entrada de um modulo e LEITURA PURA? So os `ver_*` (a 0070).
 * Os outros tres verbos de entrada -- `parametrizar_fiscal`, `usar_consultor`,
 * `gerir_pessoas` -- ja sao ACAO: ligar o modulo e ganhar um poder, nao so
 * olhar. O resumo do cargo ("ve" x "pode") e a caixa-mae da tela de cargo
 * leem esta funcao, nunca uma lista escrita a mao (spec
 * 2026-09-24-tela-de-cargo-folha, §5.2 e §5.3).
 */
export function ehVerboDeLeitura(verbo: Permissao): boolean {
  return verbo.startsWith('ver_');
}
```

Crie `app/src/lib/resumoDoCargo.ts`:

```ts
/**
 * O RESUMO DO CARGO em linguagem de gente -- a frase que responde ao pedido do
 * dono de "nao precisar reler a grade" (spec 2026-09-24-tela-de-cargo-folha,
 * §5.2). Funcao PURA: nenhum rotulo escrito a mao -- tudo sai de `MODULOS`,
 * `ROTULO_PERMISSAO` e `ROTULO_ESCOPO`.
 *
 * A regra de "ve" x "pode" e mecanica, sem excecao escrita aqui:
 *  - "ve" = Lancamentos (sempre) + todo modulo cujo verbo de entrada e de
 *    leitura pura (`ehVerboDeLeitura`) e esta marcado;
 *  - "pode" = toda acao marcada + todo verbo de entrada que ja e acao, na
 *    ordem de `MODULOS`, com a inicial em minuscula.
 */
import { MODULOS, ROTULO_ESCOPO, ROTULO_PERMISSAO, ehVerboDeLeitura } from './permissoes';
import type { Escopo, Permissao } from './permissoes';

export type ResumoDoCargo = {
  /** Rotulos de modulo que o cargo VE, na ordem de `MODULOS`; sempre comeca com "Lançamentos". */
  ve: string[];
  /** Rotulos de verbo que o cargo PODE, com a inicial em minuscula, na ordem de `MODULOS`. */
  pode: string[];
  /** `ROTULO_ESCOPO[escopo]`, literal. */
  escopo: string;
  /** Lancamentos + modulos com o verbo de entrada marcado (de 1 a 12). */
  modulosComAcesso: number;
  /** Verbos marcados que sao ACAO de modulo (`modulo.acoes`) -- nunca verbo de entrada. */
  acoes: number;
};

function minusculaInicial(texto: string): string {
  return texto.charAt(0).toLocaleLowerCase('pt-BR') + texto.slice(1);
}

/** "a", "a e b", "a, b e c" -- a enumeracao do portugues. */
export function juntarComE(itens: readonly string[]): string {
  if (itens.length <= 1) return itens.join('');
  return `${itens.slice(0, -1).join(', ')} e ${itens[itens.length - 1]}`;
}

export function resumoDoCargo(escopo: Escopo, permissoes: Iterable<Permissao>): ResumoDoCargo {
  const marcadas = new Set(permissoes);
  const ve: string[] = [];
  const pode: string[] = [];
  let modulosComAcesso = 0;
  let acoes = 0;
  for (const modulo of MODULOS) {
    if (modulo.ver === null) {
      ve.push(modulo.rotulo);
      modulosComAcesso += 1;
    } else if (marcadas.has(modulo.ver)) {
      modulosComAcesso += 1;
      if (ehVerboDeLeitura(modulo.ver)) ve.push(modulo.rotulo);
      else pode.push(minusculaInicial(ROTULO_PERMISSAO[modulo.ver]));
    }
    for (const acao of modulo.acoes) {
      if (!marcadas.has(acao)) continue;
      acoes += 1;
      pode.push(minusculaInicial(ROTULO_PERMISSAO[acao]));
    }
  }
  return { ve, pode, escopo: ROTULO_ESCOPO[escopo], modulosComAcesso, acoes };
}

/** A frase inteira, como a tela a desenha (a `FaixaDeResumo` reproduz este texto letra a letra). */
export function fraseDoResumo(r: ResumoDoCargo): string {
  const pode = r.pode.length > 0 ? `Pode ${juntarComE(r.pode)}.` : 'Não tem nenhuma ação marcada.';
  return `Este cargo vê ${juntarComE(r.ve)}. ${pode} ${r.escopo}.`;
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `npx playwright test --project=unit tests/resumo-do-cargo.spec.ts`
Expected: `8 passed`.

- [ ] **Step 5: Prova de falso verde**

Troque temporariamente o corpo de `ehVerboDeLeitura` por `return true;`, rode o mesmo comando e confirme que pelo menos os testes "ehVerboDeLeitura" e "Fiscal, Consultor e Equipe" ficam vermelhos. Cole a saída no relatório e restaure.

- [ ] **Step 6: Lint, build e commit**

```bash
npm run lint && npm run build
git add app/src/lib/permissoes.ts app/src/lib/resumoDoCargo.ts app/tests/resumo-do-cargo.spec.ts
git commit -m "feat(cargo): resumo do cargo em linguagem de gente, funcao pura"
```

---

### Task 2: A caixa-mãe e a cópia (funções puras)

**Files:**
- Modify: `app/src/lib/permissoes.ts` (acrescentar no fim, depois de `ehVerboDeLeitura`)
- Test: `app/tests/permissoes-massa-e-copia.spec.ts`

**Interfaces:**
- Consumes: `MODULOS`, `PERMISSOES`, `desmarcarModulo`, `ehVerboDeLeitura` (Task 1), tipos `Modulo`, `Escopo`, `Permissao`.
- Produces:
  - `type ModuloComVer = Modulo & { ver: Permissao }`
  - `modulosDaCaixaMae(alcance: readonly Permissao[] | null): ModuloComVer[]`
  - `type EstadoDaCaixaMae = { estado: 'nenhum' | 'parcial' | 'todos'; ligados: number; total: number }`
  - `estadoDaCaixaMae(permissoes: ReadonlySet<Permissao>, alcance: readonly Permissao[] | null): EstadoDaCaixaMae`
  - `ligarTodosOsVer(permissoes: Iterable<Permissao>, alcance: readonly Permissao[] | null): Set<Permissao>`
  - `desligarTodosOsVer(permissoes: Iterable<Permissao>, alcance: readonly Permissao[] | null): Set<Permissao>`
  - `type ResultadoDaCopia = { escopo: Escopo; permissoes: Set<Permissao>; deFora: Permissao[]; escopoMantido: boolean }`
  - `copiarPermissoesDe(origem: { escopo: Escopo; permissoes: readonly Permissao[] }, alcance: { permissoes: readonly Permissao[] | null; escopos: readonly Escopo[] | null }, escopoAtual: Escopo): ResultadoDaCopia`

**Divergências desta tarefa:** D-P2 (a caixa-mãe alcança só os 8 `ver_*`) e D-P3 (a interseção é defesa em profundidade). Ver a tabela no topo do plano.

- [ ] **Step 1: Escrever o teste que falha**

Crie `app/tests/permissoes-massa-e-copia.spec.ts`:

```ts
/**
 * A caixa-mae "Ver todos os modulos" e "Copiar permissoes de outro cargo"
 * (spec 2026-09-24-tela-de-cargo-folha, §5.3 e §6.2) -- a regra inteira mora
 * em funcoes puras; a tela so desenha.
 */
import { expect, test } from 'playwright/test';
import {
  MODULOS,
  PERMISSOES,
  copiarPermissoesDe,
  desligarTodosOsVer,
  ehVerboDeLeitura,
  estadoDaCaixaMae,
  fecharCoerencia,
  ligarTodosOsVer,
  modulosDaCaixaMae,
} from '../src/lib/permissoes';
import type { Permissao } from '../src/lib/permissoes';

function mesmoConjunto(a: Iterable<Permissao>, b: Iterable<Permissao>) {
  expect([...a].sort()).toEqual([...b].sort());
}

// ── A caixa-mae ──────────────────────────────────────────────────────────

test('sem restricao, a caixa-mae alcanca so os 8 modulos de leitura pura (D-P2)', () => {
  expect(modulosDaCaixaMae(null).map((m) => m.id)).toEqual([
    'contas',
    'orcamento',
    'dre_analises',
    'comercial',
    'vendas',
    'contratos',
    'faturamento',
    'suporte',
  ]);
});

test('a caixa-mae de um delegado alcanca so os `ver_*` que ele tem', () => {
  const alcance: Permissao[] = ['lancar', 'ver_contas', 'ver_faturamento', 'faturar', 'gerir_pessoas'];
  expect(modulosDaCaixaMae(alcance).map((m) => m.id)).toEqual(['contas', 'faturamento']);
});

test('estadoDaCaixaMae: nenhum, parcial e todos -- contados sobre o alcance', () => {
  expect(estadoDaCaixaMae(new Set<Permissao>(['lancar']), null)).toEqual({ estado: 'nenhum', ligados: 0, total: 8 });
  expect(estadoDaCaixaMae(new Set<Permissao>(['ver_contas']), null)).toEqual({ estado: 'parcial', ligados: 1, total: 8 });
  const alcance: Permissao[] = ['ver_contas', 'ver_faturamento'];
  expect(estadoDaCaixaMae(new Set<Permissao>(['ver_contas', 'ver_faturamento']), alcance)).toEqual({
    estado: 'todos',
    ligados: 2,
    total: 2,
  });
});

test('estadoDaCaixaMae sem nenhum modulo ao alcance: total 0 e estado nenhum', () => {
  expect(estadoDaCaixaMae(new Set<Permissao>(['lancar']), ['lancar'])).toEqual({ estado: 'nenhum', ligados: 0, total: 0 });
});

test('ligarTodosOsVer liga SO o ver -- nenhuma acao, e nunca Fiscal, Consultor ou Equipe', () => {
  const saida = ligarTodosOsVer(['lancar'], null);
  mesmoConjunto(saida, ['lancar', ...PERMISSOES.filter(ehVerboDeLeitura)]);
  expect(saida.has('gerir_pessoas')).toBe(false);
  expect(saida.has('parametrizar_fiscal')).toBe(false);
  expect(saida.has('usar_consultor')).toBe(false);
});

test('ligarTodosOsVer de um delegado nunca liga ver fora do alcance', () => {
  mesmoConjunto(ligarTodosOsVer(['lancar'], ['lancar', 'ver_contas']), ['lancar', 'ver_contas']);
});

test('desligarTodosOsVer leva as acoes junto e preserva Lancamentos e os modulos de entrada-acao', () => {
  const antes: Permissao[] = ['lancar', 'ver_faturamento', 'faturar', 'gerir_pessoas', 'gerir_cargos', 'parametrizar_fiscal'];
  mesmoConjunto(desligarTodosOsVer(antes, null), ['lancar', 'gerir_pessoas', 'gerir_cargos', 'parametrizar_fiscal']);
});

test('desligarTodosOsVer de um delegado nao mexe no que esta fora do alcance dele', () => {
  const antes: Permissao[] = ['lancar', 'ver_contas', 'baixar_titulo', 'ver_faturamento', 'faturar'];
  mesmoConjunto(desligarTodosOsVer(antes, ['lancar', 'ver_contas', 'baixar_titulo']), [
    'lancar',
    'ver_faturamento',
    'faturar',
  ]);
});

// ── A copia ──────────────────────────────────────────────────────────────

test('copiar como dono traz tudo da origem, na ordem de PERMISSOES', () => {
  const r = copiarPermissoesDe(
    { escopo: 'tudo', permissoes: ['faturar', 'lancar', 'ver_faturamento'] },
    { permissoes: null, escopos: null },
    'proprios',
  );
  expect([...r.permissoes]).toEqual(['lancar', 'faturar', 'ver_faturamento']);
  expect(r.deFora).toEqual([]);
  expect(r.escopo).toBe('tudo');
  expect(r.escopoMantido).toBe(false);
});

test('copiar como delegado: so o que ele alcanca entra; o resto sai listado, na ordem de PERMISSOES', () => {
  const r = copiarPermissoesDe(
    { escopo: 'setor', permissoes: ['lancar', 'faturar', 'ver_faturamento', 'ver_contratos', 'gerir_contratos'] },
    { permissoes: ['lancar', 'ver_contratos', 'gerir_contratos'], escopos: ['proprios', 'setor'] },
    'proprios',
  );
  expect([...r.permissoes]).toEqual(['lancar', 'gerir_contratos', 'ver_contratos']);
  expect(r.deFora).toEqual(['faturar', 'ver_faturamento']);
  expect(r.escopo).toBe('setor');
  expect(r.escopoMantido).toBe(false);
});

test('escopo da origem fora do alcance: o atual fica, e o resultado diz isso', () => {
  const r = copiarPermissoesDe(
    { escopo: 'tudo', permissoes: ['lancar'] },
    { permissoes: null, escopos: ['proprios', 'setor'] },
    'setor',
  );
  expect(r.escopo).toBe('setor');
  expect(r.escopoMantido).toBe(true);
});

/**
 * O SENSOR da interseção. O alcance `['faturar']` é INCOERENTE de propósito
 * (em produção o gatilho da 0071 não deixa existir): se alguém tirar a
 * interseção, `ver_faturamento` entra; se alguém "consertar" a cópia chamando
 * `fecharCoerencia` depois, `ver_faturamento` também entra. Nos dois casos o
 * resultado sai do alcance, e este teste fica vermelho.
 */
test('a copia nunca devolve verbo fora do alcance -- nem para fechar coerencia', () => {
  const r = copiarPermissoesDe(
    { escopo: 'proprios', permissoes: ['faturar', 'ver_faturamento'] },
    { permissoes: ['faturar'], escopos: null },
    'proprios',
  );
  for (const p of r.permissoes) expect(['faturar']).toContain(p);
  expect(r.deFora).toEqual(['ver_faturamento']);
});

/**
 * A matemática que torna a regra acima segura em produção (spec §6.2): a
 * interseção de dois conjuntos COERENTES é coerente. Este teste NÃO é o
 * sensor (passaria também com `fecharCoerencia` chamado depois) -- ele
 * documenta a garantia, par a par, sobre todo `MODULOS`.
 */
test('a interseção de dois cargos coerentes é coerente -- todo par de módulos', () => {
  const cheio = (m: (typeof MODULOS)[number]) => [...fecharCoerencia([...(m.ver ? [m.ver] : []), ...m.acoes])];
  for (const a of MODULOS) {
    for (const b of MODULOS) {
      const alcance: Permissao[] = ['lancar', ...cheio(b)];
      const r = copiarPermissoesDe(
        { escopo: 'proprios', permissoes: [...cheio(a), ...cheio(b)] },
        { permissoes: alcance, escopos: null },
        'proprios',
      );
      mesmoConjunto(fecharCoerencia(r.permissoes), r.permissoes);
    }
  }
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx playwright test --project=unit tests/permissoes-massa-e-copia.spec.ts`
Expected: FAIL — as funções não são exportadas. Cole a saída no relatório.

- [ ] **Step 3: Implementar**

No FIM de `app/src/lib/permissoes.ts` (depois de `ehVerboDeLeitura`), acrescente:

```ts
/** Um modulo que TEM verbo de entrada -- todos menos Lancamentos. */
export type ModuloComVer = Modulo & { ver: Permissao };

/**
 * Os modulos que a CAIXA-MAE "Ver todos os modulos" alcanca (spec
 * 2026-09-24-tela-de-cargo-folha §5.3 e §6.2; divergencia D-P2 do plano):
 * so os de LEITURA PURA (`ehVerboDeLeitura`) e, para um delegado, so os que
 * estao ao alcance dele (`alcance` = os verbos do cargo dele; `null` = dono).
 *
 * Fiscal, Consultor e Equipe ficam de fora de proposito: neles o verbo de
 * entrada JA e acao. "Ver todos os modulos" que concedesse gerir pessoas seria
 * o contrario do menor privilegio que a caixa promete.
 */
export function modulosDaCaixaMae(alcance: readonly Permissao[] | null): ModuloComVer[] {
  return MODULOS.filter(
    (m): m is ModuloComVer =>
      m.ver !== null && ehVerboDeLeitura(m.ver) && (alcance === null || alcance.includes(m.ver)),
  );
}

export type EstadoDaCaixaMae = {
  estado: 'nenhum' | 'parcial' | 'todos';
  ligados: number;
  total: number;
};

/** "Todos" e RELATIVO AO ALCANCE: sem isso, um delegado sem `ver_fiscal` nunca
 *  tiraria a caixa de "parcial". */
export function estadoDaCaixaMae(
  permissoes: ReadonlySet<Permissao>,
  alcance: readonly Permissao[] | null,
): EstadoDaCaixaMae {
  const modulos = modulosDaCaixaMae(alcance);
  const ligados = modulos.filter((m) => permissoes.has(m.ver)).length;
  const total = modulos.length;
  const estado = ligados === 0 ? 'nenhum' : ligados === total ? 'todos' : 'parcial';
  return { estado, ligados, total };
}

/** Liga SO o "Ver" dos modulos da caixa-mae -- nunca uma acao. */
export function ligarTodosOsVer(
  permissoes: Iterable<Permissao>,
  alcance: readonly Permissao[] | null,
): Set<Permissao> {
  const saida = new Set(permissoes);
  for (const modulo of modulosDaCaixaMae(alcance)) saida.add(modulo.ver);
  return saida;
}

/** Desliga o "Ver" dos modulos da caixa-mae, e as acoes caem pela cascata de
 *  `desmarcarModulo`. Modulo fora do alcance nao e tocado. */
export function desligarTodosOsVer(
  permissoes: Iterable<Permissao>,
  alcance: readonly Permissao[] | null,
): Set<Permissao> {
  let saida = new Set(permissoes);
  for (const modulo of modulosDaCaixaMae(alcance)) saida = desmarcarModulo(saida, modulo.id);
  return saida;
}

export type ResultadoDaCopia = {
  escopo: Escopo;
  permissoes: Set<Permissao>;
  /** Verbos da origem que ficaram de fora por estarem fora do alcance, na ordem de `PERMISSOES`. */
  deFora: Permissao[];
  /** `true` quando o escopo da origem estava fora do alcance e o atual foi mantido. */
  escopoMantido: boolean;
};

/**
 * "Copiar permissoes de outro cargo" (spec folha §5.3 e §6.2): permissoes da
 * origem INTERSECTADAS com o alcance de quem edita; escopo da origem so se
 * couber. Nome e grau nao viajam -- nao estao na entrada.
 *
 * 🔴 NAO chama `fecharCoerencia` depois. A interseção de dois conjuntos
 * coerentes ja e coerente; "fechar" aqui so poderia ACENDER um "Ver" fora do
 * alcance, que a 0045 recusaria no Salvar.
 *
 * Divergencia D-P3 do plano: a lista de origem da tela e `cargosVisiveis`, que
 * para um delegado ja e ⊆ alcance (`cargoNaoMaiorQue`, a mesma regua). Esta
 * interseção e defesa em profundidade para o dia em que esse recorte mudar.
 */
export function copiarPermissoesDe(
  origem: { escopo: Escopo; permissoes: readonly Permissao[] },
  alcance: { permissoes: readonly Permissao[] | null; escopos: readonly Escopo[] | null },
  escopoAtual: Escopo,
): ResultadoDaCopia {
  const daOrigem = new Set(origem.permissoes);
  const permissoes = new Set<Permissao>();
  const deFora: Permissao[] = [];
  for (const p of PERMISSOES) {
    if (!daOrigem.has(p)) continue;
    if (alcance.permissoes === null || alcance.permissoes.includes(p)) permissoes.add(p);
    else deFora.push(p);
  }
  const escopoCabe = alcance.escopos === null || alcance.escopos.includes(origem.escopo);
  return { escopo: escopoCabe ? origem.escopo : escopoAtual, permissoes, deFora, escopoMantido: !escopoCabe };
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `npx playwright test --project=unit tests/permissoes-massa-e-copia.spec.ts`
Expected: `13 passed`.

- [ ] **Step 5: Prova por mutação (obrigatória — toca espelho de permissão)**

Em `copiarPermissoesDe`, troque temporariamente o `if/else` do laço por `permissoes.add(p);` (tira a interseção). Rode o mesmo comando: os testes "copiar como delegado" e "a copia nunca devolve verbo fora do alcance" têm de ficar VERMELHOS. Cole a saída. Restaure. Depois, com a interseção de volta, acrescente temporariamente `return { ..., permissoes: fecharCoerencia(permissoes), ... }` no retorno: "a copia nunca devolve verbo fora do alcance" tem de ficar VERMELHO. Cole a saída. Restaure e rode de novo até `13 passed`.

- [ ] **Step 6: Não-regressão das funções vizinhas**

Run: `npx playwright test --project=unit tests/permissoes.spec.ts tests/permissoes-modulos.spec.ts tests/cargo-novo-nasce-base.spec.ts`
Expected: tudo passando (nenhum teste destes arquivos muda).

- [ ] **Step 7: Lint, build e commit**

```bash
npm run lint && npm run build
git add app/src/lib/permissoes.ts app/tests/permissoes-massa-e-copia.spec.ts
git commit -m "feat(cargo): caixa-mae e copia de permissoes em funcoes puras, provadas por mutacao"
```

---

### Task 3: A folha que sobe — `PainelHierarquia` com forma por tipo

**Files:**
- Modify: `app/src/index.css` (`@theme` perto de `--ease-glass`, linha ~521; `:root` da seção 3, linha ~559)
- Modify: `app/src/features/empresa/hierarquia/PainelHierarquia.tsx` (arquivo inteiro abaixo)
- Test (novo): `app/tests/visual-empresa/folha-do-cargo.spec.ts`
- Test (ajuste de comentário): `app/tests/visual-empresa/painel-cargo.spec.ts:47-54`, `app/tests/visual-empresa/painel-hierarquia.spec.ts:175-183`

**Interfaces:**
- Consumes: nada das tarefas anteriores.
- Produces:
  - `export type FormaDoPainel = 'folha' | 'lateral'` em `PainelHierarquia.tsx`
  - Atributos DOM no diálogo: `data-painel-hierarquia` (já existe), `data-forma="folha" | "lateral"`, `data-saindo="true"` durante a descida; o miolo que rola na folha tem `data-miolo-da-folha`.
  - Tokens CSS: `--duration-folha`, `--duration-folha-saida`, `--ease-saida` (utilitário `ease-saida`).

**Divergência desta tarefa:** D-P5 — a descida anima só quando a folha fecha pelos próprios controles (Fechar, `Esc`, véu). Quando o PAI fecha (ex.: `PainelDeCargo` chama `aoFechar` depois de apagar), a folha some na hora.

- [ ] **Step 1: Escrever o teste que falha**

Crie `app/tests/visual-empresa/folha-do-cargo.spec.ts`:

```ts
/**
 * A FOLHA QUE SOBE (spec 2026-09-24-tela-de-cargo-folha, §4) -- o painel de
 * CARGO deixa de ser gaveta lateral e sobe de baixo; setor e pessoa continuam
 * laterais (decisão D5 do dono: o teste começa só no cargo).
 *
 * Dados: 1 setor (Comercial), 1 cargo (Gerente, grau 3) e 1 pessoa (Bruno) --
 * o mesmo mínimo de `painel-hierarquia.spec.ts`.
 */
import { expect, test } from 'playwright/test';
import type { Locator, Page } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const EMPRESA_ID = 'empresa-folha-cargo';
const DONO_ID = 'dono-folha-cargo';
const BRUNO_ID = 'bruno-fc';
const SETOR_COMERCIAL = { id: 'setor-comercial-fc', nome: 'Comercial', cor: null, icone: null };
const CARGO_GERENTE = {
  id: 'cargo-gerente-fc',
  nome: 'Gerente',
  escopo: 'setor',
  permissoes: ['lancar', 'gerir_pessoas'],
  nivel: 3,
};

test.beforeEach(async ({ page }) => {
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await injetarSessaoFake(page, DONO_ID);
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Folha Cargo', pessoal: false }]);
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EMPRESA_ID]) }),
  );
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL]);
  await interceptarRest(page, 'cargos', [CARGO_GERENTE]);
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: DONO_ID, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
    { usuario_id: BRUNO_ID, papel: 'membro', cargo_id: CARGO_GERENTE.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: DONO_ID, nome: 'Dono Teste', avatar_url: null, papel: 'dono' },
    { usuario_id: BRUNO_ID, nome: 'Bruno', avatar_url: null, papel: 'membro' },
  ]);
});

async function abrirGrade(page: Page) {
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade' }).click();
}

async function abrirCargo(page: Page): Promise<{ folha: Locator; placa: Locator }> {
  await abrirGrade(page);
  const placa = page.getByRole('button', { name: /Cargo Gerente,/ });
  await placa.click();
  const folha = page.getByRole('dialog', { name: 'Cargo' });
  await expect(folha).toBeVisible();
  return { folha, placa };
}

async function caixaDe(alvo: Locator) {
  const caixa = await alvo.boundingBox();
  if (caixa === null) throw new Error('o alvo não tem caixa na tela');
  return caixa;
}

/** Espera a subida terminar: o topo da folha chega aos 48px. */
async function esperarSubida(folha: Locator) {
  await expect.poll(async () => Math.round((await folha.boundingBox())?.y ?? -1)).toBe(48);
}

/** Clica em "Fechar" DENTRO da página e lê o DOM no quadro seguinte -- a janela
 *  da descida é de 200ms, curta demais para uma ida e volta do Playwright. */
async function fecharELerNoQuadroSeguinte(page: Page) {
  return page.evaluate(async () => {
    const painel = document.querySelector<HTMLElement>('[data-painel-hierarquia]');
    const botoes = Array.from(painel?.querySelectorAll('button') ?? []);
    const fechar = botoes.find((b) => b.textContent?.trim() === 'Fechar');
    if (fechar === undefined) throw new Error('botão Fechar não encontrado');
    fechar.click();
    await new Promise((resolver) => requestAnimationFrame(() => resolver(null)));
    const depois = document.querySelector<HTMLElement>('[data-painel-hierarquia]');
    return { montada: depois !== null, saindo: depois?.getAttribute('data-saindo') ?? null };
  });
}

test.describe('geometria -- com movimento reduzido a folha já nasce na posição final', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
  });

  test('o cargo abre na FOLHA: presa embaixo, topo em 48px, centrada e com 1120px no desktop', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    const { folha } = await abrirCargo(page);
    await expect(folha).toHaveAttribute('data-forma', 'folha');
    const c = await caixaDe(folha);
    expect(Math.round(c.y)).toBe(48);
    expect(Math.round(c.y + c.height)).toBe(720);
    expect(Math.round(c.width)).toBe(1120);
    expect(Math.round(c.x)).toBe(80);
  });

  test('no celular (390px) a folha vai de borda a borda', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const { folha } = await abrirCargo(page);
    const c = await caixaDe(folha);
    expect(Math.round(c.x)).toBe(0);
    expect(Math.round(c.width)).toBe(390);
    expect(Math.round(c.y)).toBe(48);
    expect(Math.round(c.y + c.height)).toBe(844);
  });

  test('o SETOR continua na lateral -- a folha é só do cargo', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await abrirGrade(page);
    await page.getByRole('button', { name: /Setor Comercial/ }).click();
    const painel = page.getByRole('dialog', { name: 'Setor' });
    await expect(painel).toHaveAttribute('data-forma', 'lateral');
    const c = await caixaDe(painel);
    expect(Math.round(c.x + c.width)).toBe(1280);
    expect(c.width).toBeLessThanOrEqual(384);
  });

  test('em tela baixa o rodapé fica à vista e quem rola é o miolo, nunca a página', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 600 });
    const { folha } = await abrirCargo(page);
    const salvar = folha.getByRole('button', { name: 'Salvar alterações' });
    await expect(salvar).toBeVisible();
    const c = await caixaDe(salvar);
    expect(c.y + c.height).toBeLessThanOrEqual(600);

    const miolo = page.locator('[data-miolo-da-folha]');
    const rolou = await miolo.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
      return el.scrollTop > 0;
    });
    expect(rolou, 'o miolo da folha não rola -- o conteúdo não passou da altura?').toBe(true);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });

  test('com movimento reduzido não há descida: Fechar tira a folha na hora', async ({ page }) => {
    await abrirCargo(page);
    expect(await fecharELerNoQuadroSeguinte(page)).toEqual({ montada: false, saindo: null });
  });
});

test.describe('a descida -- movimento normal', () => {
  /**
   * O SENSOR dos tokens de movimento (achado 3.2 da auditoria externa de
   * 24/09): sem ele, uma folha que perdesse a transição e aparecesse já na
   * posição final passaria em todos os outros testes. Lê o valor COMPUTADO,
   * que é determinístico — nada de medir posição no meio do caminho.
   */
  test('a subida dura 400ms na curva do sistema, e a descida 200ms na curva de saída', async ({ page }) => {
    const { folha } = await abrirCargo(page);
    await esperarSubida(folha);
    expect(await folha.evaluate((el) => getComputedStyle(el).transitionDuration)).toBe('0.4s');
    expect(await folha.evaluate((el) => getComputedStyle(el).transitionTimingFunction)).toBe(
      'cubic-bezier(0.16, 1, 0.3, 1)',
    );

    const descida = await page.evaluate(async () => {
      const painel = document.querySelector<HTMLElement>('[data-painel-hierarquia]');
      const fechar = Array.from(painel?.querySelectorAll('button') ?? []).find(
        (b) => b.textContent?.trim() === 'Fechar',
      );
      if (fechar === undefined) throw new Error('botão Fechar não encontrado');
      fechar.click();
      await new Promise((resolver) => requestAnimationFrame(() => resolver(null)));
      const depois = document.querySelector<HTMLElement>('[data-painel-hierarquia]');
      if (depois === null) return null;
      const estilo = getComputedStyle(depois);
      return { duracao: estilo.transitionDuration, curva: estilo.transitionTimingFunction };
    });
    expect(descida).toEqual({ duracao: '0.2s', curva: 'cubic-bezier(0.3, 0, 0.8, 0.15)' });
  });

  test('Fechar: a folha DESCE montada e só depois sai; o foco volta à placa', async ({ page }) => {
    const { folha, placa } = await abrirCargo(page);
    await esperarSubida(folha);
    expect(await fecharELerNoQuadroSeguinte(page)).toEqual({ montada: true, saindo: 'true' });
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(placa, 'o foco não voltou para a placa que abriu a folha').toBeFocused();
  });

  test('Esc repetido na descida fecha uma vez só, e a folha reabre e fecha de novo normalmente', async ({ page }) => {
    const { folha, placa } = await abrirCargo(page);
    await esperarSubida(folha);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(placa).toBeFocused();

    // Reabrir o MESMO cargo: sem resto de "saindo" da vez anterior.
    await placa.click();
    await expect(folha).toBeVisible();
    await expect(folha).not.toHaveAttribute('data-saindo', 'true');
    await esperarSubida(folha);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('Apagar cargo: Esc fecha SÓ a confirmação -- a folha continua, sem descer', async ({ page }) => {
    const { folha } = await abrirCargo(page);
    await esperarSubida(folha);
    await folha.getByRole('button', { name: 'Apagar cargo' }).click();
    const confirmar = page.getByRole('dialog', { name: /Apagar/ });
    await expect(confirmar).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(confirmar).toHaveCount(0);
    await expect(folha).toBeVisible();
    await expect(folha).not.toHaveAttribute('data-saindo', 'true');
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx playwright test --project=visual-empresa tests/visual-empresa/folha-do-cargo.spec.ts`
Expected: FAIL — `data-forma` não existe e a caixa é a da gaveta de 384px à direita. Cole a saída.

- [ ] **Step 3: Tokens de movimento**

Em `app/src/index.css`, dentro do `@theme`, logo depois de `--ease-glass: cubic-bezier(0.16, 1, 0.3, 1);`:

```css
  /* A saída da folha do cargo (spec 2026-09-24-tela-de-cargo-folha §4.4):
     aceleração enfática do M3 (md.sys.motion.easing.emphasized.accelerate) —
     a folha sai mais rápido do que entrou. Gera o utilitário `ease-saida`. */
  --ease-saida: cubic-bezier(0.3, 0, 0.8, 0.15);
```

No `:root` da seção 3 (durações), depois de `--duration-slow`:

```css
  --duration-folha: 400ms; /* a folha do cargo sobe — M3: 350–400ms para folha inferior */
  --duration-folha-saida: 200ms; /* e desce — espelhado em DURACAO_SAIDA_MS de PainelHierarquia.tsx */
```

- [ ] **Step 4: `PainelHierarquia` com forma por tipo**

Substitua o conteúdo de `app/src/features/empresa/hierarquia/PainelHierarquia.tsx` por:

```tsx
/**
 * A região única do painel (spec A4 do plano "Hierarquia A2: painéis e abas
 * somem", Tarefa 2) — cada borda da grade (coluna de setor, placa de cargo,
 * cartão de pessoa) abre ESTE mesmo componente, sempre no mesmo lugar. Ele
 * NÃO SABE o que mostra: recebe `children` e desenha só a moldura —
 * cabeçalho com título genérico (derivado só do `tipo` da seleção, nunca do
 * nome da entidade), botão de fechar, foco preso, `Esc` fecha, foco volta a
 * quem abriu.
 *
 * ── DUAS FORMAS, UM COMPONENTE (spec 2026-09-24-tela-de-cargo-folha §4) ────
 * O CARGO abre numa FOLHA que sobe de baixo — até 1120px de largura (a largura
 * para a qual a proposta B foi desenhada), altura `100svh − 48px`, cantos
 * arredondados só em cima. Setor e pessoa continuam na GAVETA LATERAL de
 * sempre (`max-w-sm` à direita). É um TESTE do dono (decisão D5): escalar a
 * folha para setor/pessoa é trocar `FORMA_DO_TIPO`, e mais nada.
 *
 * O que as duas formas COMPARTILHAM, sem segunda cópia: foco preso, cessão de
 * teclado ao diálogo mais interno (achado I1), `Esc`, clique no véu, trava de
 * rolagem do `body` e o retorno do foco a quem abriu.
 *
 * ⚠️ Desvio de mercado ASSUMIDO pelo dono (spec §2.2): Material e Primer
 * limitam a folha inferior a 640px no desktop. O caminho de volta, se o teste
 * reprovar, é o padrão Primer (folha só abaixo de 1024px, diálogo centrado
 * acima) — e mora inteiro aqui.
 *
 * ── A DESCIDA ──────────────────────────────────────────────────────────────
 * A folha sobe em `--duration-folha` (400ms, `--ease-glass`) e DESCE em
 * `--duration-folha-saida` (200ms, `--ease-saida`) antes de sair do DOM. Para
 * isso, fechar pelos controles DESTE componente (Fechar, `Esc`, véu) passa por
 * `fechar()`, que marca `saindo` e só chama `aoFechar` quando a transição
 * termina — `transitionend`, ou um tempo-limite de segurança. Quando é o PAI
 * que fecha (ex.: `PainelDeCargo` depois de apagar), a folha some na hora
 * (divergência D-P5 do plano). Com `prefers-reduced-motion`, não há descida.
 *
 * ── ONDE O PAINEL LATERAL VIVE — sobreposto, não espremendo a grade ────────
 * `fixed` à direita, por cima da grade (mesmo padrão de `DrawerDetalhes.tsx`),
 * NÃO um painel que reduz a largura da grade: `GradeHierarquia.tsx:84-85` já
 * embrulha a tabela num `overflow-x-auto` com `min-w-[860px]`, e espremer a
 * grade para caber ~380px ao lado não evitaria rolagem nenhuma
 * (`grade-hierarquia.spec.ts:172-196`).
 *
 * `prefers-reduced-motion`: a entrada usa `transition-transform` disparada por
 * um `useState` que vira `true` um quadro depois do primeiro paint (uma
 * transition não anima a partir do PRIMEIRO valor renderizado), e
 * `motion-reduce:transition-none` a desliga.
 */
import { useEffect, useRef, useState, type ReactNode, type TransitionEvent } from 'react';
import { X } from 'lucide-react';
import { cn } from '../../../components/ui/utils';
import type { UUID } from '../../../types';

export type SelecaoDoPainel =
  | { tipo: 'setor'; id: UUID }
  | { tipo: 'cargo'; id: UUID }
  | { tipo: 'pessoa'; id: UUID }
  | null;

type TipoDaSelecao = Exclude<SelecaoDoPainel, null>['tipo'];

export type FormaDoPainel = 'folha' | 'lateral';

const ROTULO_DO_TIPO: Record<TipoDaSelecao, string> = {
  setor: 'Setor',
  cargo: 'Cargo',
  pessoa: 'Pessoa',
};

/** Qual forma cada seleção abre — decisão D5 do dono: o teste começa só no cargo. */
const FORMA_DO_TIPO: Record<TipoDaSelecao, FormaDoPainel> = {
  setor: 'lateral',
  cargo: 'folha',
  pessoa: 'lateral',
};

/** Espelho em ms de `--duration-folha-saida` (`index.css`). Se o token mudar,
 *  mude aqui — o tempo-limite da descida depende dele. */
const DURACAO_SAIDA_MS = 200;
/** Folga do tempo-limite sobre a duração: o `transitionend` costuma chegar
 *  antes; este é só o seguro para quando ele não chega. */
const FOLGA_SAIDA_MS = 100;

export interface PainelHierarquiaProps {
  selecao: SelecaoDoPainel;
  aoFechar: () => void;
  children: ReactNode;
}

const FOCAVEIS = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

function prefereMenosMovimento(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Termina a descida UMA vez só — o `transitionend` e o tempo-limite podem
 *  chegar os dois. */
function concluirSaida(saindoRef: { current: boolean }, aoFecharRef: { current: () => void }) {
  if (!saindoRef.current) return;
  saindoRef.current = false;
  aoFecharRef.current();
}

export function PainelHierarquia({ selecao, aoFechar, children }: PainelHierarquiaProps) {
  const painelRef = useRef<HTMLDivElement>(null);
  const aberto = selecao !== null;
  const forma: FormaDoPainel = selecao === null ? 'lateral' : FORMA_DO_TIPO[selecao.tipo];
  const folha = forma === 'folha';

  // `aoFechar` é redefinida a cada render do pai — guardar num ref permite que
  // os efeitos abaixo dependam só de `aberto`.
  const aoFecharRef = useRef(aoFechar);
  aoFecharRef.current = aoFechar;

  const [entrouNaTela, setEntrouNaTela] = useState(false);
  useEffect(() => {
    if (!aberto) {
      setEntrouNaTela(false);
      return;
    }
    const quadro = requestAnimationFrame(() => setEntrouNaTela(true));
    return () => cancelAnimationFrame(quadro);
  }, [aberto]);

  // A descida. `saindoRef` é a trava contra o segundo `Esc`/clique; o estado
  // `saindo` é o que o CSS lê.
  const [saindo, setSaindo] = useState(false);
  const saindoRef = useRef(false);
  useEffect(() => {
    if (aberto) return;
    saindoRef.current = false;
    setSaindo(false);
  }, [aberto]);

  useEffect(() => {
    if (!saindo) return;
    const limite = window.setTimeout(
      () => concluirSaida(saindoRef, aoFecharRef),
      DURACAO_SAIDA_MS + FOLGA_SAIDA_MS,
    );
    return () => window.clearTimeout(limite);
  }, [saindo]);

  function fechar() {
    if (forma !== 'folha' || prefereMenosMovimento()) {
      aoFecharRef.current();
      return;
    }
    if (saindoRef.current) return;
    saindoRef.current = true;
    setSaindo(true);
  }
  const fecharRef = useRef(fechar);
  fecharRef.current = fechar;

  function aoTerminarTransicao(evento: TransitionEvent<HTMLDivElement>) {
    if (evento.target !== evento.currentTarget) return;
    if (evento.propertyName !== 'translate' && evento.propertyName !== 'transform') return;
    concluirSaida(saindoRef, aoFecharRef);
  }

  useEffect(() => {
    if (!aberto) return;

    const anteriormenteFocado = document.activeElement as HTMLElement | null;
    const body = document.body;
    const overflowAnterior = body.style.overflow;
    body.style.overflow = 'hidden';

    const painel = painelRef.current;
    const primeiro = painel?.querySelector<HTMLElement>(FOCAVEIS);
    primeiro?.focus();

    function aoTeclar(evento: KeyboardEvent) {
      // Cede para um diálogo mais interno (achado I1 da revisão da Tarefa 3):
      // `ConfirmDialog` renderiza DENTRO de `painelRef`, com o próprio
      // listener. Se o `role="dialog"` mais profundo do documento não é ESTE
      // painel, só ele decide o que a tecla faz.
      const dialogos = document.querySelectorAll('[role="dialog"]');
      if (dialogos.length > 0 && dialogos[dialogos.length - 1] !== painel) return;

      if (evento.key === 'Escape') {
        evento.preventDefault();
        fecharRef.current();
        return;
      }
      if (evento.key !== 'Tab' || !painel) return;
      const focaveis = Array.from(painel.querySelectorAll<HTMLElement>(FOCAVEIS));
      if (focaveis.length === 0) return;
      const primeiroEl = focaveis[0];
      const ultimoEl = focaveis[focaveis.length - 1];
      const ativo = document.activeElement;
      if (evento.shiftKey && ativo === primeiroEl) {
        evento.preventDefault();
        ultimoEl.focus();
      } else if (!evento.shiftKey && ativo === ultimoEl) {
        evento.preventDefault();
        primeiroEl.focus();
      }
    }

    document.addEventListener('keydown', aoTeclar);
    return () => {
      document.removeEventListener('keydown', aoTeclar);
      body.style.overflow = overflowAnterior;
      // Sem isto, fechar larga o foco solto no `<body>`. `?.focus?.()` porque
      // o elemento pode ter saído do DOM entre abrir e fechar.
      anteriormenteFocado?.focus?.();
    };
  }, [aberto]);

  if (!selecao) return null;

  const titulo = ROTULO_DO_TIPO[selecao.tipo];
  const visivel = entrouNaTela && !saindo;

  return (
    <div
      className={cn('fixed inset-0 z-50 flex', folha ? 'items-end justify-center' : 'justify-end')}
      role="presentation"
    >
      {/* Véu — clique fecha. Na folha, é ele que ocupa a faixa de 48px do topo. */}
      <button
        type="button"
        aria-label={`Fechar painel de ${titulo.toLowerCase()}`}
        tabIndex={-1}
        onClick={fechar}
        className={cn(
          'absolute inset-0 cursor-default bg-[rgb(8_10_20/0.45)] backdrop-blur-sm',
          'transition-opacity ease-glass motion-reduce:transition-none',
          folha && saindo ? 'duration-[var(--duration-folha-saida)]' : 'duration-[var(--duration-slow)]',
          visivel ? 'opacity-100' : 'opacity-0',
        )}
      />
      <div
        ref={painelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="painel-hierarquia-titulo"
        data-painel-hierarquia
        data-forma={forma}
        data-saindo={saindo ? 'true' : undefined}
        onTransitionEnd={aoTerminarTransicao}
        className={cn(
          'relative z-10 flex w-full flex-col',
          'bg-surface-strong shadow-glass-lg backdrop-blur-2xl',
          'transition-transform motion-reduce:transition-none',
          folha
            ? cn(
                'h-[calc(100svh-48px)] max-w-[1120px] overflow-hidden rounded-t-glass border-x border-t border-border-glass',
                saindo ? 'duration-[var(--duration-folha-saida)] ease-saida' : 'duration-[var(--duration-folha)] ease-glass',
                visivel ? 'translate-y-0' : 'translate-y-full',
              )
            : cn(
                'h-full max-w-sm overflow-y-auto border-l border-border-glass',
                'duration-[var(--duration-slow)] ease-glass',
                entrouNaTela ? 'translate-x-0' : 'translate-x-full',
              ),
        )}
      >
        <div
          className={cn(
            'flex items-start justify-between gap-4 border-b border-border-glass p-5',
            folha && 'shrink-0',
          )}
        >
          <h2 id="painel-hierarquia-titulo" className="text-lg font-bold text-text-primary">
            {titulo}
          </h2>
          {/* Rótulo em TEXTO, não só ícone (spec A3). */}
          <button
            type="button"
            onClick={fechar}
            className={cn(
              'flex min-h-11 shrink-0 items-center gap-1.5 rounded-pill px-3 text-sm font-semibold text-text-secondary',
              'transition-colors duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover hover:text-text-primary',
              'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
            )}
          >
            <X size={16} strokeWidth={2} aria-hidden />
            Fechar
          </button>
        </div>

        {folha ? (
          // O miolo que ROLA na folha — sem padding próprio, para o rodapé
          // `sticky bottom-0` do `EditorDeCargo` encostar na borda de baixo
          // (o padding fica no filho, como na forma lateral).
          <div data-miolo-da-folha className="min-h-0 flex-1 overflow-y-auto">
            <div className="flex flex-col gap-4 p-5">{children}</div>
          </div>
        ) : (
          <div className="flex flex-1 flex-col gap-4 p-5">{children}</div>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 5: Rodar e ver passar**

Run: `npx playwright test --project=visual-empresa tests/visual-empresa/folha-do-cargo.spec.ts`
Expected: `9 passed`. Se "em tela baixa ... o miolo rola" falhar por o conteúdo não passar da altura, NÃO afrouxe: confira que o `data-miolo-da-folha` é o elemento com `overflow-y-auto` e que a folha tem `overflow-hidden`.

- [ ] **Step 6: Prova por mutação da descida**

Troque temporariamente o corpo de `fechar()` por `aoFecharRef.current();` (sem descida). Rode o spec: "Fechar: a folha DESCE montada" tem de ficar VERMELHO (`montada: false`). Cole a saída e restaure.

- [ ] **Step 7: Ajustar os dois comentários que citam a gaveta**

Em `app/tests/visual-empresa/painel-cargo.spec.ts`, no comentário do `test.beforeEach` (linhas 47-54), troque o trecho `o painel já nasce na posição final (sem \`translate-x-full\` residual)` por `a folha do cargo já nasce na posição final (sem \`translate-y-full\` residual — spec 2026-09-24-tela-de-cargo-folha §4.4)`. Não mude código.

Em `app/tests/visual-empresa/painel-hierarquia.spec.ts`, logo acima de `await expect(page.getByRole('dialog')).toHaveCount(0);` no teste `'fechar o painel (botao Fechar) tambem devolve o foco para quem abriu'` (linha ~181), acrescente o comentário:

```ts
  // Desde a folha do cargo (24/09), fechar pelo botão DESCE em 200ms antes de
  // sair do DOM -- `toHaveCount(0)` espera por isso (reautotenta), e o foco só
  // volta depois da saída. Ver `folha-do-cargo.spec.ts`.
```

- [ ] **Step 8: Não-regressão do painel**

Run: `npx playwright test --project=visual-empresa tests/visual-empresa/painel-hierarquia.spec.ts tests/visual-empresa/painel-cargo.spec.ts tests/visual-empresa/painel-setor.spec.ts`
Expected: tudo passando.

- [ ] **Step 9: Lint, build e commit**

```bash
npm run lint && npm run build
git add app/src/index.css app/src/features/empresa/hierarquia/PainelHierarquia.tsx app/tests/visual-empresa/folha-do-cargo.spec.ts app/tests/visual-empresa/painel-cargo.spec.ts app/tests/visual-empresa/painel-hierarquia.spec.ts
git commit -m "feat(hierarquia): o cargo abre numa folha que sobe de baixo; setor e pessoa seguem laterais"
```

---

### Task 4: `MatrizDoCargo` — uma linha por módulo, a ação nasce ao ligar o "Ver"

**Files:**
- Modify: `app/src/features/empresa/components/CamposDeCargo.tsx` (remove `CampoDeEscopo` e `CampoDePermissoes`; acrescenta `MatrizDoCargo`; `StepperDeGrau` fica byte a byte)
- Modify: `app/src/features/empresa/components/EditorDeCargo.tsx`
- Modify: `app/src/features/empresa/hierarquia/DialogoCriarCargo.tsx`
- Modify: `app/src/index.css` (animação da ação revelada)
- Test (reescrito): `app/tests/visual-empresa/matriz-de-cargo.spec.ts`
- Test (ajustes): `app/tests/visual-empresa/criar-cargo-uma-etapa.spec.ts:177-189` e `:496-523`, `app/tests/visual/hierarquia.spec.ts:118-219`, `app/tests/visual-empresa/contraste-tokens.spec.ts:864-893`, `app/tests/visual-empresa/painel-cargo.spec.ts:123-125`

**Interfaces:**
- Consumes: `ModuloComVer` (Task 2); `MODULOS`, `ESCOPOS`, `ACOES_SEM_VER`, `ROTULO_PERMISSAO`, `ROTULO_ESCOPO`, `fecharCoerencia`, `desmarcarModulo`.
- Produces:
  - `export interface MatrizDoCargoProps { escopo: Escopo; escoposPermitidos: Escopo[] | null; aoEscolherEscopo: (valor: Escopo) => void; permissoes: ReadonlySet<Permissao>; permissoesPermitidas: Permissao[] | null; aoDefinirPermissoes: (proximo: ReadonlySet<Permissao>) => void }`
  - `export function MatrizDoCargo(props: MatrizDoCargoProps)`
  - DOM: raiz `data-matriz-do-cargo` (é `@container`); grupo `role="group"` nomeado "O que ela pode fazer"; cada módulo `role="group"` com o nome do módulo, `data-modulo="<id>"`, `data-ligado="true|false"`; o nome visível em `span[data-nome-do-modulo]`; ações em `[data-acoes-do-modulo]`; dicas em `p[data-dica-do-modulo]`; escopo em `role="radiogroup"` nomeado "O que ela vê", com o rótulo em `[data-rotulo-escopo]`; ação recém-revelada com `data-acao-revelada`.

**Divergência desta tarefa:** D-P4 — cada módulo é `role="group"` + `aria-labelledby`, não `<fieldset>`/`<legend>`.

**Regra para qualquer outro teste que ficar vermelho nesta tarefa:** se ele clica ou afirma uma ação de módulo com o "Ver" DESLIGADO, ligue o "Ver" do módulo antes (clicando no texto do rótulo). Nunca afirme ação visível com o "Ver" desligado — exceto "Criar e apagar categorias do setor". Registre cada teste ajustado no relatório.

- [ ] **Step 1: Reescrever `matriz-de-cargo.spec.ts` (o teste que falha)**

Substitua o conteúdo de `app/tests/visual-empresa/matriz-de-cargo.spec.ts` por:

```ts
/**
 * A tela de cargo em MATRIZ B (spec 2026-09-24-tela-de-cargo-folha, §5.4):
 * uma linha por módulo de `MODULOS`; cada linha começa só com o "Ver", e as
 * ações NASCEM na própria linha quando ele liga. A regra de coerência continua
 * em `fecharCoerencia`/`desmarcarModulo` (`lib/permissoes.ts`), nunca aqui.
 *
 * O teste antigo "marcar a ação marca o Ver sozinho" SAIU: com o "Ver"
 * desligado a ação não é renderizada, então o caminho de ida da cascata não
 * existe mais pela tela (continua provado em `permissoes-modulos.spec.ts`).
 *
 * Duas regras medidas herdadas da versão anterior deste arquivo:
 * 1. Marque clicando no TEXTO do rótulo -- `.check()` no `<input sr-only>` é
 *    interceptado pelo `<span>` decorativo.
 * 2. Escope toda consulta ao painel (`getByRole('dialog', { name: 'Cargo' })`):
 *    a grade continua montada por baixo.
 */
import { expect, test } from 'playwright/test';
import type { Locator, Page, Route } from 'playwright/test';
import { MODULOS } from '../../src/lib/permissoes';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const UID = 'usuario-matriz-cargo';
const EMPRESA_ID = 'empresa-matriz-cargo';
const CARGO_ID = 'cargo-matriz';
const CARGO = { id: CARGO_ID, espaco_id: EMPRESA_ID, nome: 'Faturista', nivel: 3, escopo: 'setor', protegido: false, permissoes: ['lancar'] };

async function prepararRede(page: Page) {
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Matriz', pessoal: false }]);
  await interceptarRest(page, 'espaco_membros', [
    { espaco_id: EMPRESA_ID, usuario_id: UID, papel: 'dono', cargo_id: null, setor_id: null, ativo: true, criado_em: '2026-01-01T00:00:00Z' },
  ]);
  await interceptarRest(page, 'cargos', [CARGO]);
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EMPRESA_ID]) }),
  );
  await page.route('**/rest/v1/rpc/membros_do_espaco*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await injetarSessaoFake(page, UID);
}

async function abrirPainelDoCargo(page: Page): Promise<Locator> {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await prepararRede(page);
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Faturista' }).click();
  const painel = page.getByRole('dialog', { name: 'Cargo' });
  await expect(painel).toBeVisible();
  return painel;
}

async function alternar(painel: Locator, rotulo: string) {
  await painel.getByText(rotulo, { exact: true }).click();
}

function modulo(painel: Locator, rotulo: string): Locator {
  return painel.getByRole('group', { name: rotulo, exact: true });
}

test('a matriz tem UM grupo por módulo, dentro de "O que ela pode fazer", e nada além deles', async ({ page }) => {
  const painel = await abrirPainelDoCargo(page);
  const matriz = painel.getByRole('group', { name: 'O que ela pode fazer' });
  for (const m of MODULOS) {
    await expect(matriz.getByRole('group', { name: m.rotulo, exact: true }), m.id).toBeVisible();
  }
  await expect(matriz.locator('[data-modulo]')).toHaveCount(MODULOS.length);
  await expect(painel.getByRole('table')).toHaveCount(0);
  await expect(painel.getByText('Gestão e equipe')).toHaveCount(0);
});

test('ligar o "Ver" faz as ações nascerem NA LINHA; desligar recolhe', async ({ page }) => {
  const painel = await abrirPainelDoCargo(page);
  const faturamento = modulo(painel, 'Faturamento');
  await expect(faturamento.getByRole('checkbox', { name: 'Ver faturas' })).not.toBeChecked();
  await expect(faturamento.getByRole('checkbox', { name: 'Emitir faturas' })).toHaveCount(0);
  await expect(faturamento.getByText('2 ações aparecem ao marcar "Ver faturas"')).toBeVisible();

  await alternar(painel, 'Ver faturas');
  await expect(faturamento).toHaveAttribute('data-ligado', 'true');
  await expect(faturamento.getByRole('checkbox', { name: 'Emitir faturas' })).toBeVisible();
  await expect(faturamento.getByRole('checkbox', { name: 'Anular faturas e emitir notas de crédito' })).toBeVisible();
  await expect(faturamento.getByText('2 ações aparecem ao marcar "Ver faturas"')).toHaveCount(0);

  await alternar(painel, 'Ver faturas');
  await expect(faturamento).toHaveAttribute('data-ligado', 'false');
  await expect(faturamento.getByRole('checkbox', { name: 'Emitir faturas' })).toHaveCount(0);
});

test('mão única: tirar ações mantém o "Ver" (módulo só de leitura); tirar o "Ver" leva as ações', async ({ page }) => {
  const painel = await abrirPainelDoCargo(page);
  const faturamento = modulo(painel, 'Faturamento');
  const ver = faturamento.getByRole('checkbox', { name: 'Ver faturas' });
  const emitir = faturamento.getByRole('checkbox', { name: 'Emitir faturas' });
  const anular = faturamento.getByRole('checkbox', { name: 'Anular faturas e emitir notas de crédito' });

  await alternar(painel, 'Ver faturas');
  await alternar(painel, 'Emitir faturas');
  await alternar(painel, 'Anular faturas e emitir notas de crédito');
  await expect(emitir).toBeChecked();
  await expect(anular).toBeChecked();

  await alternar(painel, 'Emitir faturas');
  await alternar(painel, 'Anular faturas e emitir notas de crédito');
  await expect(ver, 'desmarcar a última ação não pode desligar o Ver').toBeChecked();

  await alternar(painel, 'Emitir faturas');
  await alternar(painel, 'Ver faturas');
  await expect(ver).not.toBeChecked();
  await expect(emitir).toHaveCount(0);
  await expect(faturamento.getByText('As ações deste módulo foram desmarcadas junto.')).toBeVisible();
});

test('Lançamentos é o chão: sem caixa "Ver", carrega o escopo e as cinco ações', async ({ page }) => {
  const painel = await abrirPainelDoCargo(page);
  const base = modulo(painel, 'Lançamentos');
  await expect(base.getByText('Todo cargo vê este módulo')).toBeVisible();
  await expect(base.getByRole('checkbox')).toHaveCount(5);
  await expect(base.getByRole('radiogroup', { name: 'O que ela vê' }).getByRole('radio')).toHaveCount(3);
  await expect(base.getByRole('radio', { name: 'Vê só os lançamentos do setor dela', exact: true })).toBeChecked();
  await expect(painel.getByRole('checkbox', { name: 'Ver Lançamentos' })).toHaveCount(0);
});

test('a exceção do Equipe: categorias à vista com o "Ver" desligado; "cargos" só aparece ao ligar', async ({ page }) => {
  const painel = await abrirPainelDoCargo(page);
  const equipe = modulo(painel, 'Equipe');
  const verEquipe = equipe.getByRole('checkbox', { name: 'Gerir pessoas e cargos' });
  const categorias = equipe.getByRole('checkbox', { name: 'Criar e apagar categorias do setor' });
  const cargos = equipe.getByRole('checkbox', { name: 'Criar e apagar cargos abaixo do dela' });

  await expect(verEquipe).not.toBeChecked();
  await expect(categorias).toBeVisible();
  await expect(cargos).toHaveCount(0);
  await expect(equipe.getByText('1 ação aparece ao marcar "Gerir pessoas e cargos"')).toBeVisible();

  // `gerir_categorias` marca SEM arrastar o "Ver" (`ACOES_SEM_VER`).
  await alternar(painel, 'Criar e apagar categorias do setor');
  await expect(categorias).toBeChecked();
  await expect(verEquipe).not.toBeChecked();

  // Ligar o "Ver" revela `gerir_cargos`; desligar leva `gerir_cargos` e MANTÉM categorias.
  await alternar(painel, 'Gerir pessoas e cargos');
  await alternar(painel, 'Criar e apagar cargos abaixo do dela');
  await expect(cargos).toBeChecked();
  await alternar(painel, 'Gerir pessoas e cargos');
  await expect(cargos).toHaveCount(0);
  await expect(categorias).toBeChecked();
});

test('módulo sem ação, ligado, diz que não há mais nada a marcar', async ({ page }) => {
  const painel = await abrirPainelDoCargo(page);
  const orcamento = modulo(painel, 'Orçamento');
  await expect(orcamento.getByText('Nada mais a marcar neste módulo')).toHaveCount(0);
  await alternar(painel, 'Ver orçamento');
  await expect(orcamento.getByText('Nada mais a marcar neste módulo')).toBeVisible();
});

test('os dois avisos ficam colados na ação deles', async ({ page }) => {
  const painel = await abrirPainelDoCargo(page);
  await expect(
    modulo(painel, 'Lançamentos').getByText(/qualquer pessoa logada consegue anexar nota hoje/),
  ).toBeVisible();

  const faturamento = modulo(painel, 'Faturamento');
  const aviso = 'Para faturar cobranças de contrato, o cargo também precisa de Ver contratos.';
  await expect(faturamento.getByText(aviso)).toHaveCount(0);
  await alternar(painel, 'Ver faturas');
  await expect(faturamento.getByText(aviso)).toBeVisible();
});

test('a revelação só anima quando a pessoa liga -- abrir o painel não anima nada', async ({ page }) => {
  const painel = await abrirPainelDoCargo(page);
  await expect(painel.locator('[data-acao-revelada]')).toHaveCount(0);
  await alternar(painel, 'Ver faturas');
  await expect(modulo(painel, 'Faturamento').locator('[data-acao-revelada]')).toHaveCount(2);
});

test('salvar grava o conjunto coerente: o "Ver" e a ação, na ordem do enum', async ({ page }) => {
  const painel = await abrirPainelDoCargo(page);
  let corpo: Record<string, unknown> | null = null;
  await page.route('**/rest/v1/cargos*', async (rota: Route) => {
    if (rota.request().method() !== 'PATCH') return rota.fallback();
    corpo = rota.request().postDataJSON();
    await rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ...CARGO, permissoes: ['lancar', 'faturar', 'ver_faturamento'] }),
    });
  });

  await alternar(painel, 'Ver faturas');
  await alternar(painel, 'Emitir faturas');
  await painel.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect.poll(() => corpo).not.toBeNull();
  expect((corpo as unknown as { permissoes: string[] }).permissoes).toEqual(['lancar', 'faturar', 'ver_faturamento']);
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx playwright test --project=visual-empresa tests/visual-empresa/matriz-de-cargo.spec.ts`
Expected: FAIL — não há grupos por módulo; a tabela ainda existe. Cole a saída.

- [ ] **Step 3: Reescrever a matriz em `CamposDeCargo.tsx`**

Em `app/src/features/empresa/components/CamposDeCargo.tsx`:

1. No docblock do arquivo, troque a frase `As PEÇAS de um formulário de cargo — grau, "o que ela vê" e "o que ela pode fazer" — num lugar só.` por `As PEÇAS de um formulário de cargo — o grau (\`StepperDeGrau\`) e a matriz (\`MatrizDoCargo\`, proposta B de 24/09) — num lugar só.` e acrescente, antes de `── O que NÃO mora aqui`, o bloco:

```
 * ── A MATRIZ B (spec 2026-09-24-tela-de-cargo-folha §5.4) ──────────────────
 * A `<table>` saiu. Cada módulo é UMA linha (`role="group"`, nome = o módulo)
 * que começa só com o "Ver"; ligar o "Ver" faz as ações nascerem na própria
 * linha, desligar recolhe. O escopo ("O que ela vê") mora DENTRO da linha de
 * Lançamentos, que é o chão. As larguras vêm do CONTÊINER (`@container`), não
 * da janela: a mesma matriz vive na folha (1120px), na visão Abas e no
 * diálogo de criar cargo (512px).
```

2. Troque os imports do topo por:

```tsx
import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { Check, Minus, Plus } from 'lucide-react';
import { cn } from '../../../components/ui';
import {
  ACOES_SEM_VER,
  ESCOPOS,
  MODULOS,
  ROTULO_ESCOPO,
  ROTULO_PERMISSAO,
  desmarcarModulo,
  fecharCoerencia,
} from '../../../lib/permissoes';
import type { Escopo, Modulo, ModuloComVer, ModuloId, Permissao } from '../../../lib/permissoes';
```

3. Mantenha INTACTOS: `AVISO_ANEXAR_NOTA` (e o comentário dele), `CLASSE_LINHA`, `CLASSE_EYEBROW`, `LinhaEscopo`, `AVISO_FATURAR_CONTRATOS` (e o comentário da linha de Suporte), `CaixaDeVerbo` e `StepperDeGrau`.

4. APAGUE `CampoDeEscopo` e `CampoDePermissoes` (com os docblocks deles) e, no lugar, cole:

```tsx
/** Os avisos que moram COLADOS na ação deles (spec folha §5.4) — nunca num rodapé. */
const AVISO_DA_ACAO: Partial<Record<Permissao, string>> = {
  anexar_nota: AVISO_ANEXAR_NOTA,
  faturar: AVISO_FATURAR_CONTRATOS,
};

const TITULO_FORA_DO_ALCANCE = 'Fora do seu alcance: você não tem este verbo.';

function foraDoAlcance(verbo: Permissao, permitidas: Permissao[] | null): boolean {
  return permitidas !== null && !permitidas.includes(verbo);
}

/** O número da linha, à esquerda — o ritmo de "terminal" da proposta B. */
function IndiceDaLinha({ indice }: { indice: number }) {
  return (
    <span aria-hidden className="w-7 shrink-0 pt-3 text-right font-numero text-[11px] text-text-secondary">
      {String(indice).padStart(2, '0')}
    </span>
  );
}

/**
 * Uma ação na linha do módulo, com o aviso dela colado embaixo. `animar` só é
 * verdadeiro quando a pessoa ACABOU de ligar o "Ver" — abrir o painel não
 * anima nada (`[data-acao-revelada]` em `index.css`).
 */
function ItemDeAcao({
  acao,
  permissoes,
  permissoesPermitidas,
  animar,
  aoAlternar,
}: {
  acao: Permissao;
  permissoes: ReadonlySet<Permissao>;
  permissoesPermitidas: Permissao[] | null;
  animar: boolean;
  aoAlternar: (marcado: boolean) => void;
}) {
  const aviso = AVISO_DA_ACAO[acao];
  const fora = foraDoAlcance(acao, permissoesPermitidas);
  return (
    <div className="flex flex-col" data-acao-revelada={animar ? '' : undefined}>
      <CaixaDeVerbo
        rotulo={ROTULO_PERMISSAO[acao]}
        marcado={permissoes.has(acao)}
        desabilitado={fora}
        titulo={fora ? TITULO_FORA_DO_ALCANCE : undefined}
        aoAlternar={aoAlternar}
      />
      {aviso !== undefined && (
        <p className="max-w-[26rem] px-3 pb-1 text-[11px] leading-snug text-text-muted">{aviso}</p>
      )}
    </div>
  );
}

/**
 * Lançamentos, o CHÃO (`ver: null`): todo cargo o vê, então não há caixa
 * "Ver" — uma caixa marcada e desabilitada seria um controle que mente. Esta
 * linha carrega o ESCOPO, o controle mais consequente da tela (brief B §5.3).
 * Os rádios e o espelho da 0047 (`escoposPermitidos`) vieram de
 * `CampoDeEscopo`, sem mudança de régua.
 */
function LinhaDeLancamentos({
  modulo,
  indice,
  escopo,
  escoposPermitidos,
  aoEscolherEscopo,
  permissoes,
  permissoesPermitidas,
  aoAlternarAcao,
}: {
  modulo: Modulo;
  indice: number;
  escopo: Escopo;
  escoposPermitidos: Escopo[] | null;
  aoEscolherEscopo: (valor: Escopo) => void;
  permissoes: ReadonlySet<Permissao>;
  permissoesPermitidas: Permissao[] | null;
  aoAlternarAcao: (acao: Permissao, marcado: boolean) => void;
}) {
  const idNome = useId();
  const idEscopo = useId();
  return (
    <div
      role="group"
      aria-labelledby={idNome}
      data-modulo={modulo.id}
      data-ligado="true"
      className="flex flex-col gap-1 rounded-[12px] border border-border-glass-strong bg-surface px-2 py-1.5"
    >
      <div className="flex flex-wrap items-baseline gap-x-2">
        <IndiceDaLinha indice={indice} />
        <span id={idNome} data-nome-do-modulo className="text-[13px] font-semibold text-text-primary">
          {modulo.rotulo}
        </span>
        <span className="text-[11px] text-text-secondary">Todo cargo vê este módulo</span>
      </div>
      <div
        role="radiogroup"
        aria-labelledby={idEscopo}
        className="flex flex-col gap-1 pl-9 @3xl:flex-row @3xl:flex-wrap @3xl:items-center"
      >
        <span id={idEscopo} data-rotulo-escopo className={cn('mb-1 @3xl:mr-1 @3xl:mb-0', CLASSE_EYEBROW)}>
          O que ela vê
        </span>
        {ESCOPOS.map((valor) => (
          <LinhaEscopo
            key={valor}
            valor={valor}
            marcado={escopo === valor}
            // `null` (dono) nunca desabilita nada. Para quem edita por
            // delegação, um escopo mais largo que o dele fica desabilitado —
            // mirror da perna de escopo da 0047.
            desabilitado={escoposPermitidos !== null && !escoposPermitidos.includes(valor)}
            aoEscolher={() => aoEscolherEscopo(valor)}
          />
        ))}
      </div>
      <div data-acoes-do-modulo className="flex flex-wrap gap-x-1 pl-9">
        {modulo.acoes.map((acao) => (
          <ItemDeAcao
            key={acao}
            acao={acao}
            permissoes={permissoes}
            permissoesPermitidas={permissoesPermitidas}
            animar={false}
            aoAlternar={(marcado) => aoAlternarAcao(acao, marcado)}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * Um módulo com "Ver". Desligado, a linha é compacta: o nome, a caixa "Ver" e
 * uma dica de quantas ações nascem ao ligar. Ligado, as ações aparecem À
 * DIREITA na mesma linha (contêiner largo) ou embaixo do "Ver" (estreito).
 *
 * 🔴 Ação de módulo desligado NÃO é renderizada (nem `disabled`, nem escondida
 * por CSS) — o Tab não para em controle invisível. A única exceção é
 * `ACOES_SEM_VER` (`gerir_categorias`, no Equipe): ela nunca dependeu do
 * "Ver", e escondê-la sumiria com um verbo que o cargo pode ter.
 */
function LinhaDoModulo({
  modulo,
  indice,
  permissoes,
  permissoesPermitidas,
  esvaziado,
  aoAlternarVer,
  aoAlternarAcao,
}: {
  modulo: ModuloComVer;
  indice: number;
  permissoes: ReadonlySet<Permissao>;
  permissoesPermitidas: Permissao[] | null;
  esvaziado: boolean;
  aoAlternarVer: (marcado: boolean) => void;
  aoAlternarAcao: (acao: Permissao, marcado: boolean) => void;
}) {
  const idNome = useId();
  const [acabouDeLigar, setAcabouDeLigar] = useState(false);
  const verMarcado = permissoes.has(modulo.ver);
  const visiveis = modulo.acoes.filter((acao) => verMarcado || ACOES_SEM_VER.includes(acao));
  const escondidas = modulo.acoes.length - visiveis.length;
  const verFora = foraDoAlcance(modulo.ver, permissoesPermitidas);

  return (
    <div
      role="group"
      aria-labelledby={idNome}
      data-modulo={modulo.id}
      data-ligado={verMarcado ? 'true' : 'false'}
      className={cn(
        'grid grid-cols-[1.75rem_minmax(0,1fr)] items-start gap-x-2 rounded-[12px] border px-2 py-0.5',
        '@3xl:grid-cols-[1.75rem_minmax(0,9rem)_minmax(0,15rem)_minmax(0,1fr)]',
        verMarcado ? 'border-border-glass-strong bg-surface' : 'border-transparent',
      )}
    >
      <IndiceDaLinha indice={indice} />
      <span id={idNome} data-nome-do-modulo className="pt-3 text-[13px] font-semibold text-text-primary">
        {modulo.rotulo}
      </span>
      <div className="col-start-2 @3xl:col-start-3">
        <CaixaDeVerbo
          // 🔴 O RÓTULO é o de `ROTULO_PERMISSAO` ("Ver faturas", "Gerir
          // pessoas e cargos") — NUNCA `Ver ${modulo.rotulo}`.
          rotulo={ROTULO_PERMISSAO[modulo.ver]}
          marcado={verMarcado}
          desabilitado={verFora}
          titulo={verFora ? TITULO_FORA_DO_ALCANCE : undefined}
          aoAlternar={(marcado) => {
            setAcabouDeLigar(marcado);
            aoAlternarVer(marcado);
          }}
        />
      </div>
      <div data-acoes-do-modulo className="col-start-2 flex flex-wrap items-start gap-x-1 @3xl:col-start-4">
        {visiveis.map((acao) => (
          <ItemDeAcao
            key={acao}
            acao={acao}
            permissoes={permissoes}
            permissoesPermitidas={permissoesPermitidas}
            animar={acabouDeLigar && !ACOES_SEM_VER.includes(acao)}
            aoAlternar={(marcado) => aoAlternarAcao(acao, marcado)}
          />
        ))}
        {verMarcado && modulo.acoes.length === 0 && (
          <p data-dica-do-modulo className="px-3 py-3 text-[11px] text-text-secondary">
            Nada mais a marcar neste módulo
          </p>
        )}
        {escondidas > 0 && (
          // A dica NOMEIA a caixa que revela as ações (achado 2.2 da auditoria
          // externa de 24/09): no Equipe ela se chama "Gerir pessoas e
          // cargos", e "ao ligar o Ver" mandaria procurar uma caixa que não
          // existe naquela linha.
          <p data-dica-do-modulo className="px-3 py-3 text-[11px] text-text-secondary">
            {`${escondidas === 1 ? '1 ação aparece' : `${escondidas} ações aparecem`} ao marcar "${ROTULO_PERMISSAO[modulo.ver]}"`}
          </p>
        )}
        {esvaziado && (
          <p role="status" className="basis-full px-3 pb-1 text-[11px] leading-snug text-text-muted">
            As ações deste módulo foram desmarcadas junto.
          </p>
        )}
      </div>
    </div>
  );
}

export interface MatrizDoCargoProps {
  escopo: Escopo;
  /** `null` = dono, sem restrição. Mirror da 0047 (`escoposAoAlcance`). */
  escoposPermitidos: Escopo[] | null;
  aoEscolherEscopo: (valor: Escopo) => void;
  permissoes: ReadonlySet<Permissao>;
  /** `null` = dono, sem restrição. Para um delegado, os PRÓPRIOS verbos (0045). */
  permissoesPermitidas: Permissao[] | null;
  aoDefinirPermissoes: (proximo: ReadonlySet<Permissao>) => void;
}

/**
 * A matriz inteira do cargo (spec folha §5). A regra de coerência mora AQUI,
 * numa escrita só: marcar uma ação fecha a coerência (`fecharCoerencia`);
 * desligar o "Ver" desmarca as ações (`desmarcarModulo`). Por isso a saída é
 * `aoDefinirPermissoes(proximo)`, e não `aoAlternar(valor, marcado)` — com a
 * antiga, os DOIS chamadores (`EditorDeCargo` e `DialogoCriarCargo`)
 * escreveriam a própria versão da regra, e o banco recusaria com `22023` o
 * lado que ficasse para trás (gatilho da 0071 BLOCO F).
 *
 * ── Por que `alternarAcao` PODE fechar a coerência e a cópia NÃO ───────────
 * Para um delegado, a ação que ele consegue clicar está ao alcance dele (senão
 * ela nasce `disabled`), e o alcance — os verbos do próprio cargo — é
 * coerente (gatilho da 0071 para linha nova; concessão D5 da 0071 para linha
 * antiga). Logo o "Ver" que `fecharCoerencia` acende também está ao alcance.
 * O cargo editado também é ⊆ alcance (`possoMexerEm` exige
 * `cargoNaoMaiorQue`). A CÓPIA é outra conversa: a origem pode trazer verbos
 * fora do alcance, e fechar a coerência DEPOIS da interseção poderia acender
 * um "Ver" que a 0045 recusaria — por isso `copiarPermissoesDe` não fecha
 * (achado 4.1 da auditoria externa de 24/09, rejeitado com este raciocínio).
 */
export function MatrizDoCargo({
  escopo,
  escoposPermitidos,
  aoEscolherEscopo,
  permissoes,
  permissoesPermitidas,
  aoDefinirPermissoes,
}: MatrizDoCargoProps) {
  const idGrupo = useId();
  const [moduloEsvaziado, setModuloEsvaziado] = useState<ModuloId | null>(null);

  function alternarVer(modulo: ModuloComVer, marcado: boolean) {
    if (marcado) {
      const proximo = new Set(permissoes);
      proximo.add(modulo.ver);
      setModuloEsvaziado(null);
      aoDefinirPermissoes(proximo);
      return;
    }
    const tinhaAcao = modulo.acoes.some((a) => permissoes.has(a) && !ACOES_SEM_VER.includes(a));
    setModuloEsvaziado(tinhaAcao ? modulo.id : null);
    aoDefinirPermissoes(desmarcarModulo(permissoes, modulo.id));
  }

  function alternarAcao(valor: Permissao, marcado: boolean) {
    const proximo = new Set(permissoes);
    if (marcado) proximo.add(valor);
    else proximo.delete(valor);
    setModuloEsvaziado(null);
    aoDefinirPermissoes(fecharCoerencia(proximo));
  }

  return (
    <div data-matriz-do-cargo className="@container flex flex-col gap-3">
      <div role="group" aria-labelledby={idGrupo} className="flex flex-col gap-1.5">
        <span id={idGrupo} className={cn('mb-0.5', CLASSE_EYEBROW)}>
          O que ela pode fazer
        </span>
        {MODULOS.map((modulo, i) => {
          if (modulo.ver === null) {
            return (
              <LinhaDeLancamentos
                key={modulo.id}
                modulo={modulo}
                indice={i + 1}
                escopo={escopo}
                escoposPermitidos={escoposPermitidos}
                aoEscolherEscopo={aoEscolherEscopo}
                permissoes={permissoes}
                permissoesPermitidas={permissoesPermitidas}
                aoAlternarAcao={alternarAcao}
              />
            );
          }
          const comVer: ModuloComVer = { ...modulo, ver: modulo.ver };
          return (
            <LinhaDoModulo
              key={modulo.id}
              modulo={comVer}
              indice={i + 1}
              permissoes={permissoes}
              permissoesPermitidas={permissoesPermitidas}
              esvaziado={moduloEsvaziado === modulo.id}
              aoAlternarVer={(marcado) => alternarVer(comVer, marcado)}
              aoAlternarAcao={alternarAcao}
            />
          );
        })}
      </div>
    </div>
  );
}
```

Se `ROTULO_ESCOPO` deixar de ser usado no arquivo depois da troca, tire-o do import (o lint acusa).

- [ ] **Step 4: A animação da ação revelada**

Em `app/src/index.css`, depois do bloco `[data-drawer-detalhes] { … }`:

```css
/* A ação que nasce na linha do módulo ao ligar o "Ver" (tela de cargo, spec
   2026-09-24-tela-de-cargo-folha §5.4). Só anima quando a pessoa ACABOU de
   ligar — abrir o painel não anima nada. Desligada no bloco de movimento
   reduzido do fim desta seção. */
[data-acao-revelada] {
  animation: acao-revelar var(--duration-base) var(--ease-glass) both;
}

@keyframes acao-revelar {
  from {
    opacity: 0;
    transform: translateY(-4px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
```

E no `@media (prefers-reduced-motion: reduce)` que já lista `[data-drawer-detalhes]`, acrescente `[data-acao-revelada]` à mesma lista (`animation: none`).

- [ ] **Step 5: `EditorDeCargo` usa a matriz**

Em `app/src/features/empresa/components/EditorDeCargo.tsx`:

- Import: troque `import { CampoDeEscopo, CampoDePermissoes, StepperDeGrau } from './CamposDeCargo';` por `import { MatrizDoCargo, StepperDeGrau } from './CamposDeCargo';`.
- No docblock, acrescente depois do bloco `── AS PEÇAS 2, 3 e 4 MORAM EM \`CamposDeCargo.tsx\``:

```
 *
 * ── A MATRIZ B (24/09, spec 2026-09-24-tela-de-cargo-folha) ────────────────
 * As peças 3 e 4 viraram UMA: `MatrizDoCargo`, uma linha por módulo, com o
 * escopo dentro da linha de Lançamentos. Nome e grau ficam lado a lado quando
 * o contêiner tem largura (a folha de 1120px) e empilham quando não tem.
```

- No JSX, a raiz `<div className="flex flex-col gap-[18px]">` vira `<div className="@container flex flex-col gap-[18px]">`, e os blocos 1 e 2 (Nome e Grau) ficam dentro de:

```tsx
      <div className="grid grid-cols-1 gap-[18px] @2xl:grid-cols-[minmax(0,1fr)_auto] @2xl:items-end">
        {/* 1. Nome */}
        {/* 2. Grau — os dois blocos atuais, sem mudança */}
      </div>
```

- Os blocos 3 e 4 (`<CampoDeEscopo … />` e `<CampoDePermissoes … />`) viram:

```tsx
      {/* 3. O que ela vê e o que ela pode fazer — a matriz B. */}
      <MatrizDoCargo
        escopo={escopo}
        escoposPermitidos={escoposPermitidos}
        aoEscolherEscopo={(valor) => {
          limparFeedback();
          setEscopo(valor);
        }}
        permissoes={permissoes}
        permissoesPermitidas={permissoesPermitidas}
        aoDefinirPermissoes={definirPermissoes}
      />
```

- [ ] **Step 6: `DialogoCriarCargo` usa a matriz**

Em `app/src/features/empresa/hierarquia/DialogoCriarCargo.tsx`:

- Import: `import { MatrizDoCargo, StepperDeGrau } from '../components/CamposDeCargo';`.
- Substitua `<CampoDeEscopo … />` e o comentário + `<CampoDePermissoes … className="min-w-[min(520px,100%)]" … />` por:

```tsx
      {/* A matriz B (spec 2026-09-24-tela-de-cargo-folha §5.6): a MESMA do
          editor. A 512px o contêiner é estreito, então as ações empilham
          embaixo do "Ver" de cada módulo. */}
      <MatrizDoCargo
        escopo={escopo}
        escoposPermitidos={escoposPermitidos}
        aoEscolherEscopo={(valor) => {
          limparErro();
          setEscopo(valor);
        }}
        permissoes={permissoes}
        permissoesPermitidas={permissoesPermitidas}
        aoDefinirPermissoes={(proximo) => {
          limparErro();
          setPermissoes(proximo);
        }}
      />
```

- No docblock do arquivo, na frase `"O que ela vê" com a opção ativa destacada, "O que ela pode fazer" em DUAS COLUNAS`, acrescente logo depois: `(desde 24/09, a matriz B de \`MatrizDoCargo\`: uma linha por módulo)`.

- [ ] **Step 7: Rodar a matriz e ver passar**

Run: `npx playwright test --project=visual-empresa tests/visual-empresa/matriz-de-cargo.spec.ts`
Expected: `9 passed`.

- [ ] **Step 8: Ajustar `criar-cargo-uma-etapa.spec.ts`**

Linhas 177-189 — troque o bloco que começa em `// "O que ela vê" e "O que ela pode fazer", separados` até `await expect(dialogo.getByRole('checkbox')).toHaveCount(27);` por:

```ts
  // A matriz B (24/09): o escopo mora na linha de Lançamentos, e as ações de
  // um módulo só nascem quando o "Ver" dele liga.
  await expect(dialogo.getByRole('radiogroup', { name: 'O que ela vê' })).toBeVisible();
  const matriz = dialogo.getByRole('group', { name: 'O que ela pode fazer' });
  await expect(matriz).toBeVisible();
  for (const modulo of MODULOS) {
    await expect(matriz.getByRole('group', { name: modulo.rotulo, exact: true })).toBeVisible();
  }
  await expect(dialogo.getByText('Gestão e equipe')).toHaveCount(0);
  // Cargo novo nasce com os verbos de partida (só Lançamentos): as caixas
  // montadas são os "Ver" dos módulos + as ações de Lançamentos + a exceção
  // `ACOES_SEM_VER`. Nenhum número solto: tudo derivado de `MODULOS`.
  const comVer = MODULOS.filter((m) => m.ver !== null).length;
  const acoesDaBase = MODULOS.filter((m) => m.ver === null).reduce((s, m) => s + m.acoes.length, 0);
  await expect(matriz.getByRole('checkbox')).toHaveCount(comVer + acoesDaBase + ACOES_SEM_VER.length);
```

Acrescente `ACOES_SEM_VER` ao import de `../../src/lib/permissoes` desse arquivo.

Linhas 496-523 — no teste `'todo alvo do dialogo respeita o piso de 44px'`, troque o comentário `// Âncora: 2 campos de texto …` (até `Quem acrescentar o 28º verbo mexe nas DUAS linhas deste arquivo.`) e a linha `expect(total, '…').toBe(38);` por:

```ts
  // Âncora: o diálogo desenhou os campos. Desde a matriz B (24/09) as ações
  // de um módulo só montam com o "Ver" ligado, então a contagem deixou de ser
  // o preço de cada verbo novo. O piso: 2 campos de texto + 2 rótulos de campo
  // + 3 linhas de escopo + 17 caixas (11 "Ver" + 5 de Lançamentos + a exceção
  // de categorias) + 2 setas do stepper + "Criar" + "Cancelar" = 28.
  expect(total, 'o diálogo não desenhou os campos -- o teste perdeu o alvo').toBeGreaterThanOrEqual(28);
```

- [ ] **Step 9: Ajustar `tests/visual/hierarquia.spec.ts`**

Acrescente `ROTULO_PERMISSAO` e `MODULOS` ao import de `../../src/lib/permissoes` (confira o que já está importado) e, depois de `abrirCargosEclicarAnalista`, a função:

```ts
/** A matriz B (24/09) só monta as ações de um módulo depois do "Ver" ligado.
 *  Liga os onze, clicando no TEXTO de cada rótulo (o `<input>` é `sr-only`). */
async function ligarTodosOsModulos(page: import('playwright/test').Page) {
  for (const modulo of MODULOS) {
    if (modulo.ver === null) continue;
    await page
      .getByRole('group', { name: modulo.rotulo, exact: true })
      .getByText(ROTULO_PERMISSAO[modulo.ver], { exact: true })
      .click();
  }
}
```

No teste `'o editor lista TODOS os verbos de PERMISSOES…'` (linha 118): logo depois de `await abrirCargosEclicarAnalista(page);`, acrescente `await ligarTodosOsModulos(page);`, e troque `const caixas = page.getByRole('checkbox');` por `const caixas = page.getByRole('group', { name: 'O que ela pode fazer' }).getByRole('checkbox');`. Atualize o comentário acima: a contagem continua `PERMISSOES.length`, agora com todos os módulos ligados e escopada à matriz. A última linha do teste (`'Apagar lançamento'` não marcado) continua valendo.

No teste `'a tela so promete aprovacao e conciliacao onde o verbo e real, nunca DRE'` (linha 151): depois de `await abrirCargosEclicarAnalista(page);`, acrescente `await ligarTodosOsModulos(page);`; declare `const matriz = page.getByRole('group', { name: 'O que ela pode fazer' });` logo depois de `const conteudo = page.getByRole('main');`; e troque as TRÊS contagens `conteudo.getByText(/aprovar/i)`, `conteudo.getByText(/DRE/)` e `conteudo.getByText(/concilia/i)` para `matriz.getByText(...)`, com os mesmos números (2, 2 e 1). Troque também `page.getByRole('rowheader', { name: 'DRE e Análises' })` por `matriz.getByRole('group', { name: 'DRE e Análises', exact: true })`. No fim do teste, acrescente a guarda que mantém a intenção original sobre a página inteira:

```ts
  // A intenção original, na página INTEIRA: nenhuma das promessas falsas do
  // mockup `aba-hierarquia.html` aparece -- nem no resumo, nem fora da matriz.
  await expect(conteudo.getByText(/aprovar pagamento|conciliar banco|ver a DRE/i)).toHaveCount(0);
```

O teste `'"ve" e "pode" sao secoes separadas na tela'` (linha 213) vira:

```ts
test('"ve" e "pode" continuam nomeados na tela', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await abrirCargosEclicarAnalista(page);

  await expect(page.getByRole('radiogroup', { name: 'O que ela vê' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'O que ela pode fazer' })).toBeVisible();
});
```

- [ ] **Step 10: Ajustar `contraste-tokens.spec.ts` e o comentário de `painel-cargo.spec.ts`**

Em `app/tests/visual-empresa/contraste-tokens.spec.ts`, no teste `Painel de Cargo: contraste AA de EditorDeCargo…` (linhas 864-893): a primeira medição passa a ser

```ts
    await medir(
      page,
      tema,
      medidos,
      'rótulo "O que ela vê" (text-muted uppercase sobre a linha de Lançamentos)',
      '[data-rotulo-escopo]',
    );
```

e nas outras duas, troque `sobre bg-surface-strong` por `sobre a linha de Lançamentos (bg-surface)` só no texto descritivo (os seletores `label:has-text(...)` ficam).

Em `app/tests/visual-empresa/painel-cargo.spec.ts:123-125`, troque o comentário por:

```ts
  // Os três radios de escopo (dentro da linha de Lançamentos, grupo "O que
  // ela vê") e pelo menos um checkbox de permissão (matriz "O que ela pode
  // fazer") -- prova de que o editor está inteiro aqui, não recortado.
```

- [ ] **Step 11: Rodar os arquivos tocados**

Run, um por vez:
- `npx playwright test --project=visual-empresa tests/visual-empresa/criar-cargo-uma-etapa.spec.ts`
- `npx playwright test --project=visual tests/visual/hierarquia.spec.ts`
- `npx playwright test --project=visual-empresa tests/visual-empresa/contraste-tokens.spec.ts`
- `npx playwright test --project=visual-empresa tests/visual-empresa/painel-cargo.spec.ts tests/visual-empresa/folha-do-cargo.spec.ts`

Expected: tudo passando. Qualquer outro vermelho segue a regra do topo desta tarefa (ligar o "Ver" antes) e vai listado no relatório.

- [ ] **Step 12: Prova de falso verde da exceção**

Em `LinhaDoModulo`, troque temporariamente `verMarcado || ACOES_SEM_VER.includes(acao)` por `verMarcado`. Rode `matriz-de-cargo.spec.ts`: "a exceção do Equipe" tem de ficar VERMELHO. Cole a saída e restaure.

- [ ] **Step 13: Lint, build e commit**

```bash
npm run lint && npm run build
git add app/src/features/empresa/components/CamposDeCargo.tsx app/src/features/empresa/components/EditorDeCargo.tsx app/src/features/empresa/hierarquia/DialogoCriarCargo.tsx app/src/index.css app/tests/visual-empresa/matriz-de-cargo.spec.ts app/tests/visual-empresa/criar-cargo-uma-etapa.spec.ts app/tests/visual/hierarquia.spec.ts app/tests/visual-empresa/contraste-tokens.spec.ts app/tests/visual-empresa/painel-cargo.spec.ts
git commit -m "feat(cargo): matriz B -- uma linha por modulo, a acao nasce ao ligar o Ver"
```

---

### Task 5: O resumo do cargo na tela e a caixa-mãe

**Files:**
- Create: `app/src/features/empresa/components/FaixaDeResumo.tsx`
- Modify: `app/src/features/empresa/components/CamposDeCargo.tsx` (`MatrizDoCargo`: resumo no topo + barra de massa)
- Modify: `app/src/features/empresa/hierarquia/PainelDeCargo.tsx` (`DetalheCargoSomenteLeitura` ganha o resumo)
- Test (novo): `app/tests/visual-empresa/resumo-e-massa-do-cargo.spec.ts`

**Interfaces:**
- Consumes: `resumoDoCargo`, `juntarComE` (Task 1); `estadoDaCaixaMae`, `ligarTodosOsVer`, `desligarTodosOsVer` (Task 2); `MatrizDoCargo` (Task 4).
- Produces:
  - `export function FaixaDeResumo(props: { escopo: Escopo; permissoes: Iterable<Permissao> })`
  - DOM: `section[data-resumo-do-cargo]`, `p[data-frase-do-resumo]` (texto IGUAL a `fraseDoResumo`), `span[data-etiqueta-modulo]`, `p[data-rotulo-do-resumo]`, `[data-barra-de-massa]`, `[data-contador-da-caixa-mae]`; a caixa-mãe é um checkbox nomeado "Ver todos os módulos", FORA do grupo "O que ela pode fazer".

**Divergência desta tarefa:** D-P2 — a caixa-mãe alcança só os 8 módulos `ver_*`; o contador é "N de 8".

- [ ] **Step 1: Escrever o teste que falha**

Crie `app/tests/visual-empresa/resumo-e-massa-do-cargo.spec.ts`:

```ts
/**
 * O resumo do cargo e a caixa-mãe (spec 2026-09-24-tela-de-cargo-folha §5.2,
 * §5.3 e §6.2). O texto do resumo na tela é comparado com `fraseDoResumo` --
 * a função pura é a fonte, a tela só desenha.
 */
import { expect, test } from 'playwright/test';
import type { Locator, Page } from 'playwright/test';
import { PERMISSOES, ROTULO_PERMISSAO, ehVerboDeLeitura } from '../../src/lib/permissoes';
import type { Escopo, Permissao } from '../../src/lib/permissoes';
import { fraseDoResumo, resumoDoCargo } from '../../src/lib/resumoDoCargo';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const UID = 'usuario-resumo-cargo';
const EMPRESA_ID = 'empresa-resumo-cargo';
const FATURISTA = { id: 'cargo-faturista-rc', nome: 'Faturista', nivel: 3, escopo: 'setor' as Escopo, permissoes: ['lancar'] as Permissao[] };
/** O cargo de um DELEGADO: alcança só Contas e Faturamento entre os `ver_*`. */
const COORDENADORA = {
  id: 'cargo-coordenadora-rc',
  nome: 'Coordenadora',
  nivel: 2,
  escopo: 'setor' as Escopo,
  permissoes: ['lancar', 'gerir_pessoas', 'gerir_cargos', 'ver_contas', 'ver_faturamento', 'faturar'] as Permissao[],
};

async function prepararRede(page: Page, como: 'dono' | 'delegado') {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Resumo', pessoal: false }]);
  await interceptarRest(page, 'espaco_membros', [
    como === 'dono'
      ? { usuario_id: UID, papel: 'dono', cargo_id: null, setor_id: null, ativo: true }
      : { usuario_id: UID, papel: 'membro', cargo_id: COORDENADORA.id, setor_id: null, ativo: true },
  ]);
  await interceptarRest(page, 'cargos', [FATURISTA, COORDENADORA]);
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EMPRESA_ID]) }),
  );
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: UID, nome: 'Pessoa Teste', avatar_url: null, papel: como === 'dono' ? 'dono' : 'membro' },
  ]);
  await injetarSessaoFake(page, UID);
}

async function abrirCargo(page: Page, nome: string): Promise<Locator> {
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade' }).click();
  await page.getByRole('button', { name: new RegExp(`Cargo ${nome},`) }).click();
  const painel = page.getByRole('dialog', { name: 'Cargo' });
  await expect(painel).toBeVisible();
  return painel;
}

async function alternar(painel: Locator, rotulo: string) {
  await painel.getByText(rotulo, { exact: true }).click();
}

test('o resumo abre dizendo o que o cargo já pode, e se reescreve a cada clique', async ({ page }) => {
  await prepararRede(page, 'dono');
  const painel = await abrirCargo(page, 'Faturista');
  const frase = painel.locator('[data-frase-do-resumo]');
  await expect(frase).toHaveText(fraseDoResumo(resumoDoCargo('setor', ['lancar'])));

  await alternar(painel, 'Ver faturas');
  await alternar(painel, 'Emitir faturas');
  await expect(frase).toHaveText(fraseDoResumo(resumoDoCargo('setor', ['lancar', 'ver_faturamento', 'faturar'])));
  await expect(painel.locator('[data-resumo-do-cargo]')).toContainText('2 módulos com acesso · 2 ações');
});

test('o resumo NÃO é aria-live -- um parágrafo a cada clique atrapalharia o leitor de tela', async ({ page }) => {
  await prepararRede(page, 'dono');
  const painel = await abrirCargo(page, 'Faturista');
  const resumo = painel.locator('[data-resumo-do-cargo]');
  await expect(resumo).toBeVisible();
  await expect(resumo).not.toHaveAttribute('aria-live', /.+/);
  await expect(resumo.locator('[aria-live]')).toHaveCount(0);
});

test('caixa-mãe: parcial, todos e nenhum -- liga só o "Ver", nunca ação nem Fiscal/Consultor/Equipe', async ({ page }) => {
  await prepararRede(page, 'dono');
  const painel = await abrirCargo(page, 'Faturista');
  const mae = painel.getByRole('checkbox', { name: 'Ver todos os módulos' });
  await expect(mae).not.toBeChecked();

  await alternar(painel, 'Ver contratos');
  expect(await mae.evaluate((el) => (el as HTMLInputElement).indeterminate)).toBe(true);
  await expect(painel.locator('[data-contador-da-caixa-mae]')).toHaveText('1 de 8 ligados');

  await alternar(painel, 'Ver todos os módulos');
  await expect(mae).toBeChecked();
  for (const verbo of PERMISSOES.filter(ehVerboDeLeitura)) {
    await expect(painel.getByRole('checkbox', { name: ROTULO_PERMISSAO[verbo] }), verbo).toBeChecked();
  }
  await expect(painel.getByRole('checkbox', { name: 'Gerir pessoas e cargos' })).not.toBeChecked();
  await expect(painel.getByRole('checkbox', { name: 'Definir os parâmetros fiscais da empresa' })).not.toBeChecked();
  await expect(painel.getByRole('checkbox', { name: 'Falar com o Consultor' })).not.toBeChecked();
  await expect(painel.getByRole('checkbox', { name: 'Emitir faturas' })).not.toBeChecked();
  await expect(painel.locator('[data-contador-da-caixa-mae]')).toHaveText('8 de 8 ligados');

  // Desligar tudo: a ação marcada cai junto (cascata).
  await alternar(painel, 'Emitir faturas');
  await alternar(painel, 'Ver todos os módulos');
  await expect(mae).not.toBeChecked();
  await expect(painel.getByRole('checkbox', { name: 'Ver faturas' })).not.toBeChecked();
  await expect(painel.getByRole('checkbox', { name: 'Emitir faturas' })).toHaveCount(0);
  // Sumir da tela não prova que foi DESMARCADA (achado I-1 da revisão da
  // Task 4): religar o "Ver" e conferir que a ação volta desmarcada.
  await alternar(painel, 'Ver faturas');
  await expect(painel.getByRole('checkbox', { name: 'Emitir faturas' })).not.toBeChecked();
});

test('delegado: a caixa-mãe só liga o que ele alcança, e "todos" é relativo ao alcance', async ({ page }) => {
  await prepararRede(page, 'delegado');
  const painel = await abrirCargo(page, 'Faturista');
  const mae = painel.getByRole('checkbox', { name: 'Ver todos os módulos' });

  await alternar(painel, 'Ver todos os módulos');
  await expect(mae).toBeChecked();
  await expect(painel.locator('[data-contador-da-caixa-mae]')).toHaveText('2 de 2 ao seu alcance');
  await expect(painel.getByRole('checkbox', { name: 'Ver contas, saldos e títulos' })).toBeChecked();
  await expect(painel.getByRole('checkbox', { name: 'Ver faturas' })).toBeChecked();
  const verContratos = painel.getByRole('checkbox', { name: 'Ver contratos' });
  await expect(verContratos).not.toBeChecked();
  await expect(verContratos).toBeDisabled();
});

test('a visão só-leitura também mostra o resumo', async ({ page }) => {
  await prepararRede(page, 'delegado');
  // O delegado abre o PRÓPRIO cargo: `possoMexerEm` recusa (grau não
  // estritamente abaixo do dele) e o painel mostra a só-leitura.
  const painel = await abrirCargo(page, 'Coordenadora');
  await expect(painel.getByRole('button', { name: 'Salvar alterações' })).toHaveCount(0);
  await expect(painel.locator('[data-frase-do-resumo]')).toHaveText(
    fraseDoResumo(resumoDoCargo(COORDENADORA.escopo, COORDENADORA.permissoes)),
  );
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx playwright test --project=visual-empresa tests/visual-empresa/resumo-e-massa-do-cargo.spec.ts`
Expected: FAIL — não há resumo nem caixa-mãe. Cole a saída. Se o teste do delegado falhar ANTES por não achar a placa "Faturista" na grade do delegado, confira no relatório por quê (o recorte `cargosVisiveis` do delegado inclui Faturista: `['lancar'] ⊆` os verbos da Coordenadora e `setor ≤ setor`) — não mude o fixture sem registrar.

- [ ] **Step 3: `FaixaDeResumo`**

Crie `app/src/features/empresa/components/FaixaDeResumo.tsx`:

```tsx
/**
 * "Resumo do cargo" — o bloco da proposta A que o dono mandou trazer para a B
 * (spec 2026-09-24-tela-de-cargo-folha §5.2, decisão D2): a frase em
 * linguagem de gente que responde "o que este cargo já pode" sem reler a
 * grade.
 *
 * O TEXTO de `[data-frase-do-resumo]` é, letra a letra, o de `fraseDoResumo`
 * (`lib/resumoDoCargo.ts`) — os testes comparam os dois. As etiquetas de
 * módulo são só o desenho por cima do mesmo texto.
 *
 * NÃO é `aria-live`: anunciar um parágrafo a cada clique atrapalharia quem usa
 * leitor de tela. Os anúncios pontuais (cascata, cópia) são `role="status"`
 * na própria matriz.
 */
import { Fragment, useId } from 'react';
import { ListChecks } from 'lucide-react';
import type { Escopo, Permissao } from '../../../lib/permissoes';
import { juntarComE, resumoDoCargo } from '../../../lib/resumoDoCargo';

export function FaixaDeResumo({ escopo, permissoes }: { escopo: Escopo; permissoes: Iterable<Permissao> }) {
  const idRotulo = useId();
  const r = resumoDoCargo(escopo, permissoes);
  const pode = r.pode.length > 0 ? `Pode ${juntarComE(r.pode)}.` : 'Não tem nenhuma ação marcada.';
  return (
    <section
      aria-labelledby={idRotulo}
      data-resumo-do-cargo
      className="flex gap-3 rounded-[12px] border border-l-4 border-border-glass border-l-accent bg-surface px-4 py-3"
    >
      <span
        aria-hidden
        className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-[8px] bg-accent-soft text-accent-strong"
      >
        <ListChecks size={16} strokeWidth={2} />
      </span>
      <div className="flex min-w-0 flex-col gap-1.5">
        <p
          id={idRotulo}
          data-rotulo-do-resumo
          className="text-[10.5px] font-bold tracking-[0.12em] text-accent-strong uppercase"
        >
          Resumo do cargo
        </p>
        <p data-frase-do-resumo className="text-[13.5px] leading-relaxed text-text-primary">
          {'Este cargo vê '}
          {r.ve.map((rotulo, i) => (
            <Fragment key={rotulo}>
              {i === 0 ? '' : i === r.ve.length - 1 ? ' e ' : ', '}
              <span
                data-etiqueta-modulo
                className="inline-flex rounded-pill bg-accent-soft px-2 py-0.5 text-[12px] font-semibold text-accent-strong"
              >
                {rotulo}
              </span>
            </Fragment>
          ))}
          {`. ${pode} ${r.escopo}.`}
        </p>
        <p className="text-[11.5px] text-text-secondary">
          {r.modulosComAcesso} {r.modulosComAcesso === 1 ? 'módulo com acesso' : 'módulos com acesso'} ·{' '}
          {r.acoes} {r.acoes === 1 ? 'ação' : 'ações'}
        </p>
      </div>
    </section>
  );
}
```

Confira que `border-l-accent` gera cor (o token `--color-accent` existe em `@theme`). Se a borda esquerda não aparecer, NÃO invente cor: use `border-l-[var(--color-accent)]` e registre.

- [ ] **Step 4: Caixa-mãe e resumo na `MatrizDoCargo`**

Em `app/src/features/empresa/components/CamposDeCargo.tsx`:

- Imports: acrescente `useEffect, useRef` ao import de `react`; acrescente `desligarTodosOsVer, estadoDaCaixaMae, ligarTodosOsVer` ao import de valores de `lib/permissoes`; e `import { FaixaDeResumo } from './FaixaDeResumo';`.
- Antes de `export interface MatrizDoCargoProps`, cole:

```tsx
/**
 * A caixa-mãe "Ver todos os módulos" (proposta B; spec folha §5.3). Três
 * estados, com o terceiro (parcial) na propriedade NATIVA `indeterminate` do
 * checkbox — o leitor de tela anuncia "misto" sem `aria-checked` escrito à mão
 * (diretriz da NN/g para caixa pai/filho).
 */
function CaixaMae({
  estado,
  desabilitado,
  aoAlternar,
}: {
  estado: 'nenhum' | 'parcial' | 'todos';
  desabilitado: boolean;
  aoAlternar: () => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = estado === 'parcial';
  }, [estado]);
  return (
    <label className={cn(CLASSE_LINHA, 'hover:bg-surface-hover', desabilitado && 'opacity-50', 'text-text-primary')}>
      <input
        ref={ref}
        type="checkbox"
        checked={estado === 'todos'}
        disabled={desabilitado}
        onChange={aoAlternar}
        className="sr-only"
      />
      <span
        aria-hidden
        className={cn(
          'grid size-[18px] shrink-0 place-items-center rounded-[5px]',
          estado === 'nenhum' ? 'border-[1.5px] border-border-glass-strong bg-surface' : 'bg-accent text-white',
        )}
      >
        {estado === 'todos' && <Check size={11} strokeWidth={2.4} />}
        {estado === 'parcial' && <Minus size={11} strokeWidth={2.4} />}
      </span>
      <span className="text-[13px] font-semibold">Ver todos os módulos</span>
    </label>
  );
}
```

- Dentro de `MatrizDoCargo`, antes do `return`, acrescente:

```tsx
  const caixa = estadoDaCaixaMae(permissoes, permissoesPermitidas);

  function alternarTodos() {
    setModuloEsvaziado(null);
    aoDefinirPermissoes(
      caixa.estado === 'todos'
        ? desligarTodosOsVer(permissoes, permissoesPermitidas)
        : ligarTodosOsVer(permissoes, permissoesPermitidas),
    );
  }
```

- No JSX de `MatrizDoCargo`, logo depois de `<div data-matriz-do-cargo …>` e ANTES do grupo "O que ela pode fazer", acrescente:

```tsx
      <FaixaDeResumo escopo={escopo} permissoes={permissoes} />

      {/* A barra de massa (proposta B): FORA do grupo "O que ela pode fazer" —
          ela não é um verbo, e as contagens de caixas da matriz não a veem. */}
      <div
        data-barra-de-massa
        className="flex flex-col gap-1 rounded-[12px] border border-border-glass bg-surface-sunken px-2 py-1 @3xl:flex-row @3xl:flex-wrap @3xl:items-center @3xl:justify-between"
      >
        <div className="flex flex-wrap items-center gap-x-2">
          <CaixaMae estado={caixa.estado} desabilitado={caixa.total === 0} aoAlternar={alternarTodos} />
          <span data-contador-da-caixa-mae className="text-[12px] text-text-secondary">
            {caixa.ligados} de {caixa.total} {permissoesPermitidas === null ? 'ligados' : 'ao seu alcance'}
          </span>
        </div>
        <p className="px-3 pb-1 text-[11px] leading-snug text-text-secondary @3xl:pb-0">
          Fiscal, Consultor e Equipe se marcam um a um: neles, ver já é agir.
        </p>
      </div>
```

- [ ] **Step 5: O resumo na só-leitura**

Em `app/src/features/empresa/hierarquia/PainelDeCargo.tsx`, importe `import { FaixaDeResumo } from '../components/FaixaDeResumo';` e, em `DetalheCargoSomenteLeitura`, como PRIMEIRO filho do `<div className="flex flex-col gap-4">`:

```tsx
      <FaixaDeResumo escopo={cargo.escopo} permissoes={cargo.permissoes} />
```

(O restante da só-leitura — grau, "O que ela vê", a lista — fica.)

- [ ] **Step 6: Rodar e ver passar**

Run: `npx playwright test --project=visual-empresa tests/visual-empresa/resumo-e-massa-do-cargo.spec.ts`
Expected: `5 passed`.

- [ ] **Step 7: Não-regressão**

Run, um por vez:
- `npx playwright test --project=visual-empresa tests/visual-empresa/matriz-de-cargo.spec.ts`
- `npx playwright test --project=visual-empresa tests/visual-empresa/criar-cargo-uma-etapa.spec.ts`
- `npx playwright test --project=visual tests/visual/hierarquia.spec.ts`
- `npx playwright test --project=visual-empresa tests/visual-empresa/contraste-tokens.spec.ts`
- `npx playwright test --project=visual-empresa tests/visual-empresa/painel-cargo.spec.ts`

Expected: tudo passando. ⚠️ `contraste-tokens.spec.ts:939-960` mede `li:has-text(...)` da só-leitura — continua valendo, o resumo entra ACIMA da lista.

- [ ] **Step 8: Lint, build e commit**

```bash
npm run lint && npm run build
git add app/src/features/empresa/components/FaixaDeResumo.tsx app/src/features/empresa/components/CamposDeCargo.tsx app/src/features/empresa/hierarquia/PainelDeCargo.tsx app/tests/visual-empresa/resumo-e-massa-do-cargo.spec.ts
git commit -m "feat(cargo): resumo do cargo e caixa-mae Ver todos os modulos"
```

---

### Task 6: "Copiar permissões de outro cargo"

**Files:**
- Create: `app/src/features/empresa/components/CopiarPermissoes.tsx`
- Modify: `app/src/features/empresa/components/CamposDeCargo.tsx` (`MatrizDoCargo` ganha `cargosParaCopiar`)
- Modify: `app/src/features/empresa/components/EditorDeCargo.tsx`
- Modify: `app/src/features/empresa/hierarquia/PainelDeCargo.tsx`
- Modify: `app/src/features/empresa/hierarquia/DialogoCriarCargo.tsx`
- Modify: `app/src/features/empresa/pages/HierarquiaPage.tsx`
- Test (novo): `app/tests/visual-empresa/copiar-permissoes.spec.ts`

**Interfaces:**
- Consumes: `copiarPermissoesDe` (Task 2); `fraseDoResumo`, `resumoDoCargo`, `juntarComE` (Task 1); `MatrizDoCargo` (Task 4/5); tipo `Cargo` de `lib/services/hierarquia`; `cargosVisiveis` de `hierarquia/recortePorQuemOlha`.
- Produces:
  - `export function CopiarPermissoes(props: { cargos: readonly Cargo[]; aoEscolher: (cargo: Cargo) => void })`
  - `MatrizDoCargoProps.cargosParaCopiar?: readonly Cargo[]`
  - `EditorDeCargoProps.cargosParaCopiar?: readonly Cargo[]`, `PainelDeCargoProps.cargosParaCopiar?: readonly Cargo[]`, prop `cargosParaCopiar?: readonly Cargo[]` em `DialogoCriarCargo`
  - DOM: botão "Copiar permissões de outro cargo" (`aria-expanded`); lista `ul` nomeada "Cargos para copiar"; aviso em `p[role="status"][data-aviso-da-copia]`.

**Divergências desta tarefa:** D-P1 (lista na barra, não diálogo) e D-P3 (para delegado, a lista já vem ⊆ alcance; a interseção é defesa em profundidade).

- [ ] **Step 1: Escrever o teste que falha**

Crie `app/tests/visual-empresa/copiar-permissoes.spec.ts`:

```ts
/**
 * "Copiar permissões de outro cargo" (spec 2026-09-24-tela-de-cargo-folha
 * §5.3 e §6.2; divergências D-P1 e D-P3 do plano): uma lista que abre na
 * própria barra da matriz; escolher um cargo traz escopo e permissões para a
 * tela, SEM salvar e sem mexer em nome e grau.
 */
import { expect, test } from 'playwright/test';
import type { Locator, Page, Route } from 'playwright/test';
import type { Escopo, Permissao } from '../../src/lib/permissoes';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const UID = 'usuario-copiar';
const EMPRESA_ID = 'empresa-copiar';
const FATURISTA = { id: 'cargo-faturista-cp', nome: 'Faturista', nivel: 3, escopo: 'setor' as Escopo, permissoes: ['lancar'] as Permissao[] };
const DIRETORA = {
  id: 'cargo-diretora-cp',
  nome: 'Diretora',
  nivel: 2,
  escopo: 'tudo' as Escopo,
  permissoes: ['lancar', 'gerir_contratos', 'faturar', 'ver_contratos', 'ver_faturamento'] as Permissao[],
};
/** O cargo de um DELEGADO que NÃO alcança a Diretora (ela tem verbos que ele não tem). */
const GERENTE = {
  id: 'cargo-gerente-cp',
  nome: 'Gerente',
  nivel: 2,
  escopo: 'setor' as Escopo,
  permissoes: ['lancar', 'gerir_pessoas', 'gerir_cargos', 'ver_contratos'] as Permissao[],
};

async function prepararRede(page: Page, como: 'dono' | 'delegado') {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Copiar', pessoal: false }]);
  await interceptarRest(page, 'espaco_membros', [
    como === 'dono'
      ? { usuario_id: UID, papel: 'dono', cargo_id: null, setor_id: null, ativo: true }
      : { usuario_id: UID, papel: 'membro', cargo_id: GERENTE.id, setor_id: null, ativo: true },
  ]);
  await interceptarRest(page, 'cargos', [FATURISTA, DIRETORA, GERENTE]);
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EMPRESA_ID]) }),
  );
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: UID, nome: 'Pessoa Teste', avatar_url: null, papel: como === 'dono' ? 'dono' : 'membro' },
  ]);
  await injetarSessaoFake(page, UID);
}

async function abrirGrade(page: Page) {
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade' }).click();
}

async function abrirCargo(page: Page, nome: string): Promise<Locator> {
  await abrirGrade(page);
  await page.getByRole('button', { name: new RegExp(`Cargo ${nome},`) }).click();
  const painel = page.getByRole('dialog', { name: 'Cargo' });
  await expect(painel).toBeVisible();
  return painel;
}

test('copiar traz escopo e permissões da origem para a tela, sem salvar e sem mexer em nome e grau', async ({ page }) => {
  await prepararRede(page, 'dono');
  let escreveu = false;
  await page.route('**/rest/v1/cargos*', (rota: Route) => {
    if (rota.request().method() !== 'GET') escreveu = true;
    return rota.fallback();
  });
  const painel = await abrirCargo(page, 'Faturista');

  await painel.getByRole('button', { name: 'Copiar permissões de outro cargo' }).click();
  const lista = painel.getByRole('list', { name: 'Cargos para copiar' });
  await expect(lista.getByRole('button', { name: /^Diretora/ })).toBeVisible();
  await expect(lista.getByRole('button', { name: /^Faturista/ }), 'a lista não oferece o próprio cargo').toHaveCount(0);

  await lista.getByRole('button', { name: /^Diretora/ }).click();
  await expect(painel.getByRole('checkbox', { name: 'Ver contratos' })).toBeChecked();
  await expect(painel.getByRole('checkbox', { name: 'Criar e aprovar contratos' })).toBeChecked();
  await expect(painel.getByRole('checkbox', { name: 'Ver faturas' })).toBeChecked();
  await expect(painel.getByRole('checkbox', { name: 'Emitir faturas' })).toBeChecked();
  await expect(painel.getByRole('radio', { name: 'Vê os lançamentos de toda a empresa' })).toBeChecked();
  await expect(painel.getByRole('textbox', { name: 'Nome do cargo' })).toHaveValue('Faturista');
  await expect(painel.getByRole('spinbutton', { name: 'Grau' })).toHaveValue('3');
  await expect(painel.locator('[data-aviso-da-copia]')).toContainText('Permissões de "Diretora" copiadas');
  await expect(lista).toHaveCount(0);
  expect(escreveu, 'copiar não pode gravar nada').toBe(false);
});

test('salvar depois de copiar grava o que foi copiado', async ({ page }) => {
  await prepararRede(page, 'dono');
  const painel = await abrirCargo(page, 'Faturista');
  let corpo: Record<string, unknown> | null = null;
  await page.route('**/rest/v1/cargos*', async (rota: Route) => {
    if (rota.request().method() !== 'PATCH') return rota.fallback();
    corpo = rota.request().postDataJSON();
    await rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ...FATURISTA, escopo: DIRETORA.escopo, permissoes: DIRETORA.permissoes }),
    });
  });

  await painel.getByRole('button', { name: 'Copiar permissões de outro cargo' }).click();
  await painel.getByRole('list', { name: 'Cargos para copiar' }).getByRole('button', { name: /^Diretora/ }).click();
  await painel.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect.poll(() => corpo).not.toBeNull();
  const recebido = corpo as unknown as { nome: string; nivel: number; escopo: string; permissoes: string[] };
  expect(recebido.nome).toBe('Faturista');
  expect(recebido.nivel).toBe(3);
  expect(recebido.escopo).toBe('tudo');
  expect(recebido.permissoes).toEqual(['lancar', 'gerir_contratos', 'faturar', 'ver_contratos', 'ver_faturamento']);
});

test('Criar cargo: copiar de um cargo existente preenche a matriz do cargo novo', async ({ page }) => {
  await prepararRede(page, 'dono');
  let corpo: Record<string, unknown> | null = null;
  await page.route('**/rest/v1/cargos*', async (rota: Route) => {
    if (rota.request().method() !== 'POST') return rota.fallback();
    corpo = rota.request().postDataJSON();
    await rota.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({ id: 'cargo-novo-cp', nome: 'Analista', nivel: 3, escopo: 'tudo', permissoes: DIRETORA.permissoes }),
    });
  });
  await abrirGrade(page);
  await page.getByRole('button', { name: 'Cargo novo neste grau, Grau 3' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Criar cargo' });
  await expect(dialogo).toBeVisible();

  await dialogo.getByLabel('Nome do cargo').fill('Analista');
  await dialogo.getByRole('button', { name: 'Copiar permissões de outro cargo' }).click();
  await dialogo.getByRole('list', { name: 'Cargos para copiar' }).getByRole('button', { name: /^Diretora/ }).click();
  await expect(dialogo, 'escolher na lista não pode fechar o diálogo de criação').toBeVisible();
  await dialogo.getByRole('button', { name: 'Criar cargo no grau 3' }).click();

  await expect.poll(() => corpo).not.toBeNull();
  const recebido = corpo as unknown as { escopo: string; permissoes: string[] };
  expect(recebido.escopo).toBe('tudo');
  expect(recebido.permissoes).toEqual(['lancar', 'gerir_contratos', 'faturar', 'ver_contratos', 'ver_faturamento']);
});

test('Esc com a lista aberta fecha SÓ a lista -- na folha e no diálogo Criar cargo', async ({ page }) => {
  await prepararRede(page, 'dono');
  const painel = await abrirCargo(page, 'Faturista');
  const alternador = painel.getByRole('button', { name: 'Copiar permissões de outro cargo' });
  await alternador.click();
  const lista = painel.getByRole('list', { name: 'Cargos para copiar' });
  await lista.getByRole('button', { name: /^Diretora/ }).focus();
  await page.keyboard.press('Escape');
  await expect(lista).toHaveCount(0);
  await expect(painel, 'o Esc da lista fechou a folha inteira').toBeVisible();
  await expect(alternador).toBeFocused();

  // Com a lista FECHADA, o Esc volta a ser da folha.
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // No diálogo de criação: o nome digitado sobrevive ao Esc da lista.
  await page.getByRole('button', { name: 'Cargo novo neste grau, Grau 3' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Criar cargo' });
  await dialogo.getByLabel('Nome do cargo').fill('Analista');
  await dialogo.getByRole('button', { name: 'Copiar permissões de outro cargo' }).click();
  await dialogo.getByRole('list', { name: 'Cargos para copiar' }).getByRole('button', { name: /^Diretora/ }).focus();
  await page.keyboard.press('Escape');
  await expect(dialogo.getByRole('list', { name: 'Cargos para copiar' })).toHaveCount(0);
  await expect(dialogo, 'o Esc da lista fechou o diálogo de criação').toBeVisible();
  await expect(dialogo.getByLabel('Nome do cargo')).toHaveValue('Analista');
});

test('delegado: a lista só traz cargos que ele enxerga -- nunca um maior que o dele', async ({ page }) => {
  await prepararRede(page, 'delegado');
  const painel = await abrirCargo(page, 'Faturista');
  await painel.getByRole('button', { name: 'Copiar permissões de outro cargo' }).click();
  const lista = painel.getByRole('list', { name: 'Cargos para copiar' });
  await expect(lista.getByRole('button', { name: /^Gerente/ })).toBeVisible();
  await expect(lista.getByRole('button', { name: /^Diretora/ })).toHaveCount(0);
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx playwright test --project=visual-empresa tests/visual-empresa/copiar-permissoes.spec.ts`
Expected: FAIL — o botão não existe. Cole a saída. (Se "Criar cargo" falhar antes por a faixa "Grau 3" não oferecer o gatilho com este fixture, registre e ajuste o nome do botão pelo que a grade de fato desenha — confira em `criar-cargo-uma-etapa.spec.ts`, que usa o mesmo gatilho.)

- [ ] **Step 3: `CopiarPermissoes`**

Crie `app/src/features/empresa/components/CopiarPermissoes.tsx`:

```tsx
/**
 * "Copiar permissões de outro cargo…" (proposta B; spec
 * 2026-09-24-tela-de-cargo-folha §5.3). Referências de mercado: o "Copy Role"
 * do Power Platform e o "Duplicate" da Adobe (pesquisa de 24/09).
 *
 * ── Por que uma LISTA na barra, e não um diálogo (divergência D-P1) ────────
 * `features/gastos/components/Dialog.tsx:76-80` fecha no `Esc` sem ceder a um
 * diálogo mais interno. Aninhado em `DialogoCriarCargo`, um `Esc` fecharia o
 * diálogo de cópia E o de criação — e o cargo em digitação iria junto.
 *
 * Cada cargo aparece com o PRÓPRIO resumo (`fraseDoResumo`) — a pessoa escolhe
 * pelo que ele pode, não só pelo nome. Sem cargo nenhum para copiar, o botão
 * não é desenhado: oferecer o que não serve é o mesmo defeito de oferecer o
 * que o servidor recusa.
 */
import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { Copy } from 'lucide-react';
import { cn } from '../../../components/ui';
import type { Cargo } from '../../../lib/services/hierarquia';
import { fraseDoResumo, resumoDoCargo } from '../../../lib/resumoDoCargo';

export function CopiarPermissoes({
  cargos,
  aoEscolher,
}: {
  cargos: readonly Cargo[];
  aoEscolher: (cargo: Cargo) => void;
}) {
  const [aberta, setAberta] = useState(false);
  const idLista = useId();
  const botaoRef = useRef<HTMLButtonElement>(null);
  if (cargos.length === 0) return null;

  /**
   * `Esc` com a lista aberta fecha SÓ a lista (achado 1.1 da auditoria externa
   * de 24/09). `Dialog.tsx` e `PainelHierarquia.tsx` ouvem o `keydown` no
   * `document`; o `stopPropagation` do React (17+) para o evento nativo antes
   * de ele chegar lá — sem isto, o `Esc` fecharia o diálogo "Criar cargo" (ou
   * a folha) inteiro, com o que já foi digitado. Mora nos BOTÕES (o de abrir e
   * os da lista), que são os elementos focáveis — não num contêiner estático.
   */
  function fecharComEsc(evento: KeyboardEvent<HTMLButtonElement>) {
    if (evento.key !== 'Escape' || !aberta) return;
    evento.preventDefault();
    evento.stopPropagation();
    setAberta(false);
    botaoRef.current?.focus();
  }

  return (
    <div className="flex flex-col gap-1 @3xl:basis-full">
      <button
        ref={botaoRef}
        type="button"
        aria-expanded={aberta}
        aria-controls={aberta ? idLista : undefined}
        onClick={() => setAberta((a) => !a)}
        onKeyDown={fecharComEsc}
        className={cn(
          'inline-flex min-h-11 items-center gap-1.5 self-start rounded-pill px-3 text-[12.5px] font-semibold text-accent-strong',
          'transition-colors duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover',
          'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
        )}
      >
        <Copy size={13} aria-hidden />
        Copiar permissões de outro cargo
      </button>
      {aberta && (
        <ul
          id={idLista}
          aria-label="Cargos para copiar"
          className="flex max-h-72 flex-col gap-1 overflow-y-auto rounded-[12px] border border-border-glass bg-surface p-1"
        >
          {cargos.map((cargo) => (
            <li key={cargo.id}>
              <button
                type="button"
                onClick={() => {
                  aoEscolher(cargo);
                  setAberta(false);
                  botaoRef.current?.focus();
                }}
                onKeyDown={fecharComEsc}
                className={cn(
                  'flex min-h-11 w-full flex-col items-start gap-0.5 rounded-[10px] px-3 py-2 text-left',
                  'transition-colors duration-[var(--duration-fast)] ease-glass hover:bg-surface-hover',
                  'focus-visible:outline-2 focus-visible:outline-accent focus-visible:-outline-offset-2',
                )}
              >
                <span className="text-[13px] font-semibold text-text-primary">{cargo.nome}</span>
                <span className="text-[11.5px] leading-snug text-text-secondary">
                  {fraseDoResumo(resumoDoCargo(cargo.escopo, cargo.permissoes))}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
```

- [ ] **Step 4: A cópia na `MatrizDoCargo`**

Em `app/src/features/empresa/components/CamposDeCargo.tsx`:

- Imports: acrescente `copiarPermissoesDe` aos valores de `lib/permissoes`; `import type { Cargo } from '../../../lib/services/hierarquia';`; `import { juntarComE } from '../../../lib/resumoDoCargo';`; `import { CopiarPermissoes } from './CopiarPermissoes';`. `ROTULO_ESCOPO` volta a ser usado (se tiver saído do import na Task 4, recoloque).
- Em `MatrizDoCargoProps`, acrescente:

```tsx
  /** A lista de origem de "Copiar permissões de outro cargo" — o recorte de
   *  LEITURA de quem olha (`cargosVisiveis`), sem o próprio cargo. Vazia ou
   *  ausente, o botão não aparece. */
  cargosParaCopiar?: readonly Cargo[];
```

- Em `MatrizDoCargo`, desestruture `cargosParaCopiar = []` e acrescente, junto dos outros estados:

```tsx
  const [avisoDaCopia, setAvisoDaCopia] = useState('');

  function copiar(origem: Cargo) {
    const r = copiarPermissoesDe(
      origem,
      { permissoes: permissoesPermitidas, escopos: escoposPermitidos },
      escopo,
    );
    setModuloEsvaziado(null);
    aoEscolherEscopo(r.escopo);
    aoDefinirPermissoes(r.permissoes);
    const partes = [`Permissões de "${origem.nome}" copiadas. Salve para aplicar.`];
    if (r.deFora.length > 0) {
      const quantos = r.deFora.length === 1 ? '1 item' : `${r.deFora.length} itens`;
      partes.push(
        `Ficaram de fora ${quantos} fora do seu alcance: ${juntarComE(r.deFora.map((p) => ROTULO_PERMISSAO[p]))}.`,
      );
    }
    if (r.escopoMantido) {
      partes.push(`O escopo "${ROTULO_ESCOPO[origem.escopo]}" está fora do seu alcance; o atual foi mantido.`);
    }
    setAvisoDaCopia(partes.join(' '));
  }
```

- Qualquer OUTRA mudança da pessoa apaga o aviso da cópia: acrescente `setAvisoDaCopia('');` como primeira linha de `alternarVer`, `alternarAcao` e `alternarTodos`, e passe para `LinhaDeLancamentos` `aoEscolherEscopo={(valor) => { setAvisoDaCopia(''); aoEscolherEscopo(valor); }}`.
- Na barra de massa (`[data-barra-de-massa]`), depois do `<p>` "Fiscal, Consultor e Equipe…", acrescente:

```tsx
        <CopiarPermissoes cargos={cargosParaCopiar} aoEscolher={copiar} />
        {/* SEMPRE montado — um `role="status"` que nasce junto com o texto
            nem sempre é anunciado. Vazio, não ocupa altura. */}
        <p role="status" data-aviso-da-copia className="basis-full px-3 text-[12px] leading-snug text-text-secondary">
          {avisoDaCopia}
        </p>
```

- [ ] **Step 5: Repassar a lista pelos três chamadores**

`app/src/features/empresa/components/EditorDeCargo.tsx`: em `EditorDeCargoProps`, acrescente

```tsx
  /** Os cargos que quem olha enxerga (`cargosVisiveis`), para "Copiar
   *  permissões de outro cargo". O próprio cargo sai aqui. */
  cargosParaCopiar?: readonly Cargo[];
```

desestruture `cargosParaCopiar = []` e passe para a matriz `cargosParaCopiar={cargosParaCopiar.filter((c) => c.id !== cargo.id)}`.

`app/src/features/empresa/hierarquia/PainelDeCargo.tsx`: em `PainelDeCargoProps`, acrescente `cargosParaCopiar?: readonly Cargo[];` (com o mesmo comentário), desestruture em `ConteudoDoPainelDeCargo` e passe `cargosParaCopiar={cargosParaCopiar}` ao `EditorDeCargo`.

`app/src/features/empresa/hierarquia/DialogoCriarCargo.tsx`: acrescente a prop `cargosParaCopiar?: readonly Cargo[]` em `DialogoCriarCargo` e em `FormularioDeCargoNovo` (importe `type Cargo` de `../../../lib/services/hierarquia`), repasse de um para o outro e para `<MatrizDoCargo cargosParaCopiar={cargosParaCopiar} … />`.

`app/src/features/empresa/pages/HierarquiaPage.tsx`: logo depois da linha `const permissoesPermitidas = souDono ? null : (meuCargo?.permissoes ?? []);`, acrescente

```tsx
  /**
   * A lista de origem de "Copiar permissões de outro cargo" (spec
   * 2026-09-24-tela-de-cargo-folha §5.3): o MESMO recorte de leitura da lista
   * de cargos — nunca um cargo que quem olha não vê. Para um delegado,
   * `cargoNaoMaiorQue` já põe todo cargo daqui dentro do alcance dele
   * (divergência D-P3 do plano); a interseção de `copiarPermissoesDe` é defesa
   * em profundidade.
   */
  const cargosParaCopiar = cargosVisiveis(cargos.data ?? [], souDono, meuCargo);
```

e passe `cargosParaCopiar={cargosParaCopiar}` para `<PainelDeCargo … />` e para `<DialogoCriarCargo … />`. Em `AbaCargos`, passe `cargosParaCopiar={visiveis}` ao `<EditorDeCargo … />` (a variável `visiveis` já existe ali, linha ~811).

- [ ] **Step 6: Rodar e ver passar**

Run: `npx playwright test --project=visual-empresa tests/visual-empresa/copiar-permissoes.spec.ts`
Expected: `5 passed`.

- [ ] **Step 6b: Prova por mutação do Esc**

Tire temporariamente `evento.stopPropagation();` de `fecharComEsc`. Rode `copiar-permissoes.spec.ts`: "Esc com a lista aberta fecha SÓ a lista" tem de ficar VERMELHO (a folha fecha junto). Cole a saída e restaure.

- [ ] **Step 7: Não-regressão**

Run, um por vez: `matriz-de-cargo.spec.ts`, `resumo-e-massa-do-cargo.spec.ts`, `criar-cargo-uma-etapa.spec.ts`, `painel-cargo.spec.ts` (projeto `visual-empresa`) e `tests/visual/hierarquia.spec.ts` (projeto `visual`).
Expected: tudo passando. ⚠️ `criar-cargo-uma-etapa.spec.ts` mede o piso de 44px com `toBeGreaterThanOrEqual(28)`: o botão de cópia entra na conta e tem `min-h-11`.

- [ ] **Step 8: Lint, build e commit**

```bash
npm run lint && npm run build
git add app/src/features/empresa/components/CopiarPermissoes.tsx app/src/features/empresa/components/CamposDeCargo.tsx app/src/features/empresa/components/EditorDeCargo.tsx app/src/features/empresa/hierarquia/PainelDeCargo.tsx app/src/features/empresa/hierarquia/DialogoCriarCargo.tsx app/src/features/empresa/pages/HierarquiaPage.tsx app/tests/visual-empresa/copiar-permissoes.spec.ts
git commit -m "feat(cargo): copiar permissoes de outro cargo, lista na propria barra"
```

---

### Task 7: Piso de UI — contraste, alvos de 44px e os três lugares

**Files:**
- Modify: `app/tests/visual-empresa/contraste-tokens.spec.ts` (seção "Painel de Cargo")
- Create: `app/tests/visual-empresa/piso-da-tela-de-cargo.spec.ts`
- Modify (só se um teste pegar defeito): os componentes das Tarefas 3-6

**Interfaces:**
- Consumes: os atributos DOM produzidos nas Tarefas 3-6 (`data-frase-do-resumo`, `data-etiqueta-modulo`, `data-rotulo-do-resumo`, `data-contador-da-caixa-mae`, `data-dica-do-modulo`, `data-nome-do-modulo`, `data-miolo-da-folha`, `data-matriz-do-cargo`).
- Produces: nada novo.

- [ ] **Step 1: Estender o contraste do painel de cargo**

Em `app/tests/visual-empresa/contraste-tokens.spec.ts`, no teste `Painel de Cargo: contraste AA de EditorDeCargo…` (o laço `for (const tema of ['claro', 'escuro'])`), depois da última medição existente e antes do `test.info().annotations.push(...)`, acrescente:

```ts
    // As peças da matriz B e do resumo (spec 2026-09-24-tela-de-cargo-folha).
    await medir(page, tema, medidos, 'rótulo "Resumo do cargo" (accent-strong)', '[data-rotulo-do-resumo]');
    await medir(page, tema, medidos, 'etiqueta de módulo no resumo (accent-strong sobre accent-soft)', '[data-etiqueta-modulo]');
    await medir(page, tema, medidos, 'contador da caixa-mãe (text-secondary sobre surface-sunken)', '[data-contador-da-caixa-mae]');
    await medir(page, tema, medidos, 'nome do módulo (text-primary)', '[data-modulo="contas"] [data-nome-do-modulo]');
    await medir(page, tema, medidos, 'dica "ações aparecem ao marcar" (text-secondary)', '[data-modulo="contas"] [data-dica-do-modulo]');
    await medir(page, tema, medidos, 'caixa-mãe "Ver todos os módulos" (text-primary)', 'label:has-text("Ver todos os módulos")');
```

Run: `npx playwright test --project=visual-empresa tests/visual-empresa/contraste-tokens.spec.ts`
Expected: passando nos dois temas. **Se alguma medição reprovar AA, o conserto é trocar o TOKEN da peça** (ex.: `text-text-muted` → `text-text-secondary`) no componente, nunca afrouxar o limiar; registre o par medido no relatório.

- [ ] **Step 2: Escrever o teste do piso**

Crie `app/tests/visual-empresa/piso-da-tela-de-cargo.spec.ts`:

```ts
/**
 * O piso de UI da tela de cargo nova (spec 2026-09-24-tela-de-cargo-folha
 * §6.3): alvo de 44px em tudo que se toca, e nenhum estouro horizontal nos
 * três lugares -- folha no celular e diálogo de 512px com o resumo mais longo.
 */
import { expect, test } from 'playwright/test';
import type { Page } from 'playwright/test';
import { PERMISSOES } from '../../src/lib/permissoes';
import type { Escopo, Permissao } from '../../src/lib/permissoes';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { medirAlvosTocaveis } from '../visual/helpers/piso';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const UID = 'usuario-piso-cargo';
const EMPRESA_ID = 'empresa-piso-cargo';
const FATURISTA = { id: 'cargo-faturista-pc2', nome: 'Faturista', nivel: 3, escopo: 'setor' as Escopo, permissoes: ['lancar'] as Permissao[] };
/** O cargo com TODOS os verbos: copiá-lo produz o resumo mais longo possível. */
const TOTAL = { id: 'cargo-total-pc2', nome: 'Total', nivel: 2, escopo: 'tudo' as Escopo, permissoes: [...PERMISSOES] };

async function prepararRede(page: Page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Piso', pessoal: false }]);
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: UID, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
  ]);
  await interceptarRest(page, 'cargos', [FATURISTA, TOTAL]);
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EMPRESA_ID]) }),
  );
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: UID, nome: 'Dona Teste', avatar_url: null, papel: 'dono' },
  ]);
  await injetarSessaoFake(page, UID);
}

async function abrirGrade(page: Page) {
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade' }).click();
}

test('na folha, com a lista de cópia aberta e todos os módulos ligados, todo alvo tem 44px', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await prepararRede(page);
  await abrirGrade(page);
  await page.getByRole('button', { name: /Cargo Faturista,/ }).click();
  const folha = page.getByRole('dialog', { name: 'Cargo' });
  await folha.getByText('Ver todos os módulos', { exact: true }).click();
  await folha.getByRole('button', { name: 'Copiar permissões de outro cargo' }).click();
  await expect(folha.getByRole('list', { name: 'Cargos para copiar' })).toBeVisible();

  const alvos = (await medirAlvosTocaveis(page, '[role="dialog"][aria-modal="true"]')).filter((a) => a.temCaixa);
  expect(alvos.length, 'nenhum alvo medido').toBeGreaterThan(20);
  for (const a of alvos) {
    expect(a.alturaTocavel, `"${a.nome}": altura`).toBeGreaterThanOrEqual(44);
  }
  for (const a of alvos.filter((x) => x.tag === 'input' && x.nome !== 'Nome do cargo' && x.nome !== 'Grau')) {
    expect(a.larguraTocavel, `"${a.nome}": largura`).toBeGreaterThanOrEqual(44);
  }
});

test('no celular (390px) a folha não estoura na horizontal e o Salvar fica à vista', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await prepararRede(page);
  await abrirGrade(page);
  await page.getByRole('button', { name: /Cargo Faturista,/ }).click();
  const folha = page.getByRole('dialog', { name: 'Cargo' });
  await folha.getByText('Ver todos os módulos', { exact: true }).click();

  const estouro = await page
    .locator('[data-miolo-da-folha]')
    .evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(estouro, 'o miolo da folha rola na horizontal').toBeLessThanOrEqual(1);
  const salvar = await folha.getByRole('button', { name: 'Salvar alterações' }).boundingBox();
  expect(salvar).not.toBeNull();
  expect((salvar?.y ?? 0) + (salvar?.height ?? 0)).toBeLessThanOrEqual(844);
});

test('Criar cargo (512px) com o resumo mais longo possível: nada estoura na horizontal', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await prepararRede(page);
  await abrirGrade(page);
  await page.getByRole('button', { name: 'Cargo novo neste grau, Grau 3' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Criar cargo' });
  await dialogo.getByRole('button', { name: 'Copiar permissões de outro cargo' }).click();
  await dialogo.getByRole('list', { name: 'Cargos para copiar' }).getByRole('button', { name: /^Total/ }).click();

  const matriz = dialogo.locator('[data-matriz-do-cargo]');
  await expect(matriz.locator('[data-frase-do-resumo]')).toContainText('Pode ');
  const estouro = await matriz.evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(estouro, 'a matriz estoura o diálogo de 512px').toBeLessThanOrEqual(1);
});
```

- [ ] **Step 3: Rodar**

Run: `npx playwright test --project=visual-empresa tests/visual-empresa/piso-da-tela-de-cargo.spec.ts`
Expected: `3 passed`. Este teste é de VERIFICAÇÃO do que as Tarefas 3-6 construíram: se passar de primeira, cole a saída verde e faça a prova de falso verde do Step 4. Se reprovar, o conserto vai no componente (menor mudança que faz passar), com o vermelho colado.

- [ ] **Step 4: Prova de falso verde**

Em `CopiarPermissoes.tsx`, troque temporariamente `min-h-11` por `min-h-8` no botão de cada cargo da lista. Rode o Step 3: o primeiro teste tem de ficar VERMELHO nomeando um cargo da lista. Cole e restaure.

- [ ] **Step 5: Lint, build e commit**

```bash
npm run lint && npm run build
git add app/tests/visual-empresa/contraste-tokens.spec.ts app/tests/visual-empresa/piso-da-tela-de-cargo.spec.ts
git commit -m "test(cargo): piso de UI da tela de cargo -- contraste, 44px e os tres lugares"
```

(Se algum componente mudou no Step 1 ou 3, inclua-o no `git add`.)

---

### Task 8: Fecho documental

**Files:**
- Modify: `docs/ROADMAP-EMPRESA.md` (nova seção no fim da PARTE 6)
- Modify: `docs/PENDENTE-DO-DONO.md` (item novo)
- Modify: `RETOMAR-AQUI.md`
- Modify: `docs/superpowers/specs/2026-09-24-tela-de-cargo-folha-design.md` (só se a execução mudou algo)

**Interfaces:** nenhuma de código.

⚠️ O PORTÃO (lint · build · `unit` · `visual-empresa` · `visual --workers=1`, em série e sozinho) é do ORQUESTRADOR, não desta tarefa. Esta tarefa escreve os documentos com os números que o orquestrador lhe entregar no despacho.

- [ ] **Step 1: Sonda de compilação (`docs/HARNESS.md` §4)**

Liste todo `as unknown as` e todo `as X` sobre resultado de consulta nos arquivos de `app/src/` tocados nesta fase (`git diff --name-only <base>..HEAD -- app/src`). Para cada um, remova localmente, rode `npx tsc -b` de dentro de `app/`, cole o que gritou e restaure. Âncora positiva: um erro de tipo deliberado tem de produzir erro. Se não houver cast nenhum, diga isso com o comando que provou.

- [ ] **Step 2: Zero TODO órfão**

`git diff <base>..HEAD -- app/src | grep -nE "TODO|FIXME"` — cada ocorrência tem de casar com uma dívida da PARTE 6. Cole a saída.

- [ ] **Step 3: `ROADMAP-EMPRESA.md`**

No fim da PARTE 6 (antes de `# PARTE 7`), acrescente uma seção `## Da campanha da tela de cargo — a folha que sobe e a matriz B (24/09)` com: o que entrou (as 7 tarefas e o commit de fecho de cada uma), as divergências D-P1 a D-P5 deste plano, o placar do portão entregue pelo orquestrador, e as dívidas novas numeradas a partir de **300** (confira o último número usado na PARTE 6 antes de numerar). Entram como dívida, no mínimo:
- escalar a folha para setor e pessoa (e decidir `DrawerDetalhes`) — só depois da avaliação do dono;
- o desvio de mercado da folha de 1120px no desktop, com o caminho de volta (padrão Primer);
- qualquer item "registre" que as tarefas deixaram no relatório.

- [ ] **Step 4: `PENDENTE-DO-DONO.md`**

Acrescente o item seguinte ao último número usado (hoje o 84) na seção "Configuração que só o dono faz" ou equivalente: **"Avaliar no ar a folha do cargo"** — abrir a Hierarquia, clicar num cargo, sentir a subida e a descida, marcar um cargo pela matriz nova, usar o resumo, a caixa-mãe e a cópia; decidir (a) se a folha fica, (b) se escala para setor e pessoa, (c) se Lançamentos acompanha. Custo de não fazer: a campanha fica em teste indefinidamente.

- [ ] **Step 5: `RETOMAR-AQUI.md`**

Reescreva a seção "O QUE ESTA EM CURSO" para: campanha implementada e publicada (o orquestrador informa o hash), aguardando a avaliação do dono (item novo do PENDENTE). Mantenha o arquivo como ponteiro.

- [ ] **Step 6: Commit**

```bash
git add docs/ROADMAP-EMPRESA.md docs/PENDENTE-DO-DONO.md RETOMAR-AQUI.md docs/superpowers/specs/2026-09-24-tela-de-cargo-folha-design.md
git commit -m "docs(cargo): fecho da campanha da tela de cargo -- dividas, pendente do dono e ponteiro"
```
