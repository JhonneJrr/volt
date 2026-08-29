# Hierarquia A3b — arrastar pessoas — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mover uma pessoa de setor e de cargo arrastando o cartão dela na Hierarquia, com equivalente por teclado e recusa visível quando a RLS não permitiria — fechando a Fase A da campanha.

**Architecture:** A regra ("quem pode ser pego, que célula aceita, e o que soltar significa") mora num módulo puro novo, `destinosDoArrasto.ts`, gêmeo de `autoridadeDeCriacao.ts`: Grade e Lista só desenham o resultado. O gesto usa `@dnd-kit/core` — `useDraggable` na alça do cartão, `useDroppable` na célula, `DragOverlay` para o cartão em voo (a Grade é uma `<table>`, e o overlay do dnd-kit renderiza em portal, que é o que impede o clipping por `<tr>`). A escrita reaproveita o caminho que já existe: `useDefinirCargoDoMembro` → `definir_cargo_do_membro`, sem RPC nova e sem migration.

**Tech Stack:** React 19.2.7, TypeScript strict, Tailwind, `@dnd-kit/core@6.3.1` (peer `react >=16.8.0`, satisfeito), TanStack Query, Playwright (`playwright/test`, nunca `@playwright/test`).

**Spec:** `docs/superpowers/specs/2026-08-27-reestruturacao-ui-ux-empresa-design.md`, seção **B6. Arrastar** (mais B2 para a anatomia da célula e B9 para os riscos de suíte).

**Canvas aprovado (o contrato visual):** https://claude.ai/code/artifact/1f9b54eb-751c-44c2-9cb6-9aff02380b73
Página **"Arrastar (A3b)"**: `Main` é a grade com o arrasto funcionando de verdade — arraste nela para ver o estado que a tarefa tem de reproduzir. `NaLista` fixa o gesto na Lista, `Teclado` fixa o equivalente sem mouse. Página **"Publicado e adiado"**: o redesign como está no ar, mais os dois quadros que são dívida.
⚠️ **Todo brief que desenha UI carrega este link no ARQUIVO do brief.** O `task-brief` extrai só a seção da tarefa; a complementação é a mão, depois do script. Foi exatamente isto que faltou no A3a e custou sete divergências medidas.

---

## Global Constraints

- **Alvo tocável mínimo 44px** em tudo que se clica (spec, "Piso de qualidade").
- **Foco visível** em todo elemento alcançável por `Tab`: `focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2`.
- **`prefers-reduced-motion` respeitado, inclusive na animação de arrastar** (spec, verbatim).
- **Contraste AA conferido por medição, nunca por estimativa.**
- **Zero aviso `jsx-a11y`** no `oxlint`.
- **`cn()` deste projeto é `join(' ')` puro** — não há tailwind-merge. Classe da base do componente VENCE a que você passa. Nunca copie string de classe de template pronto; de biblioteca se rouba o *contrato de interação*, nunca as classes.
- **`lib/` é a única porta para o backend.** Nenhum componente importa `@supabase/supabase-js`.
- **A UI não pode oferecer o que o servidor vai negar** (Critical da Fase 6, Task 7). O espelho de exibição é `podeOutorgar` (`lib/permissoes.ts`); a defesa continua sendo `pode_outorgar_cargo` dentro da RPC.
- **`definir_cargo_do_membro` NÃO é update parcial:** `cargoId`/`setorId` nulos **apagam** a atribuição. Toda chamada manda os DOIS campos — o que mudou e o valor ATUAL do que não mudou. Precedente literal: `PainelDePessoa.trocar()` (`PainelDePessoa.tsx:265`).
- **Todo `expect` negativo precisa de âncora positiva na mesma prova.** Cinco verdes falsos numa noite saíram exatamente disto; o pior guardava vazamento de senha provisória e nunca poderia falhar.
- **`test.use({ reducedMotion })` NÃO existe como opção de topo** no Playwright 1.61.1 — é aceita e ignorada em silêncio. Use `test.use({ contextOptions: { reducedMotion: 'reduce' } })`. O tripwire `tests/sem-reducedmotion-fora-de-contextoptions.spec.ts` pega quem esquecer.
- **Nenhum teste cria usuário real** no Supabase de produção. Rede interceptada com `page.route`, como em `tests/visual-empresa/`.
- **Nenhuma migration nesta fase.** A escrita já existe.
- **O A3b é desktop e tablet.** Mover no celular é dívida (decisão do dono, 29/08), junto com a Lista no celular.

---

## File Structure

| Arquivo | Responsabilidade |
|---|---|
| `app/src/features/empresa/hierarquia/destinosDoArrasto.ts` **(criar)** | A regra inteira do arrasto, pura: quem pode ser pego, que célula aceita, e o que a soltura significa. Espelho de exibição de `pode_outorgar_cargo` — nunca a defesa. |
| `app/tests/destinos-do-arrasto.spec.ts` **(criar)** | Unit puro (Node) do módulo acima. |
| `app/src/features/empresa/hierarquia/montarMatriz.ts` **(modificar)** | Ganha `papel` em `PessoaNaMatriz` — sem ele não há como saber que a pessoa é dona, e cada visão calcularia isso por conta, que é a divergência que `autoridadeDeCriacao` existe para impedir. |
| `app/src/features/empresa/hierarquia/useMatrizDaHierarquia.ts` **(modificar)** | Passa `papel: m.papel` ao montar. |
| `app/src/features/empresa/hierarquia/CartaoDePessoa.tsx` **(modificar)** | Ganha a alça (`.grip` do canvas): seis pontos à esquerda do avatar, `useDraggable`. O resto do cartão continua abrindo o painel. |
| `app/src/features/empresa/hierarquia/CelulaDaGrade.tsx` **(criar)** | O `<td>` que recebe: `useDroppable`, os três estados visuais (acesa / apagada / recusada sob o cursor) e o cadeado. Sai de dentro da `GradeHierarquia` porque um hook por célula não pode viver num `.map()` inline. |
| `app/src/features/empresa/hierarquia/ArrastarNaHierarquia.tsx` **(criar)** | O `DndContext`: sensores, `DragOverlay`, a região `aria-live`, e o estado do gesto (o que está pego, onde está, o que perguntar, o que desfazer). Grade e Lista são filhas dele. |
| `app/src/features/empresa/hierarquia/DialogoCargoDoDestino.tsx` **(criar)** | "Qual cargo do grau N?" — quando o grau de destino tem mais de um cargo. |
| `app/src/features/empresa/hierarquia/GradeHierarquia.tsx` **(modificar)** | Usa `CelulaDaGrade` no lugar do `<td>` inline. |
| `app/src/features/empresa/hierarquia/ListaHierarquia.tsx` **(modificar)** | Cartão de setor vira droppable; a pastilha de pessoa ganha a alça. Lá o gesto troca **só o setor**. |
| `app/src/features/empresa/pages/HierarquiaPage.tsx` **(modificar)** | Envolve as duas visões no `ArrastarNaHierarquia` e liga a mutação. |
| `app/tests/visual-empresa/arrastar-hierarquia.spec.ts` **(criar)** | O gesto na Grade: mover, recusar, teclado, desfazer. |
| `app/tests/visual-empresa/arrastar-na-lista.spec.ts` **(criar)** | O gesto na Lista e a ausência dele abaixo de 640px. |

---

### Task 1: A regra do arrasto, pura

**Files:**
- Create: `app/src/features/empresa/hierarquia/destinosDoArrasto.ts`
- Create: `app/tests/destinos-do-arrasto.spec.ts`
- Modify: `app/src/features/empresa/hierarquia/montarMatriz.ts:17-26` (interface `PessoaNaMatriz`)
- Modify: `app/src/features/empresa/hierarquia/useMatrizDaHierarquia.ts:101-111` (o `.map` que monta as pessoas)
- Modify: `app/tests/montar-matriz.spec.ts:10-13` (o helper `p()`)

**Interfaces:**
- Consumes: `podeOutorgar`, `cargoNaoMaiorQue` (`lib/permissoes.ts`); `Cargo`, `Setor` (`lib/services/hierarquia.ts`); `PessoaNaMatriz`, `FaixaDeGrau` (`montarMatriz.ts`); `PapelEspaco` (`types/espaco.ts`).
- Produces: `QuemOlha`, `MotivoDeRecusa`, `ROTULO_RECUSA`, `Veredito`, `idDaCelula()`, `podeArrastar()`, `celulaAceita()`, `cargosOutorgaveis()`, `resolverSoltura()`, `Soltura`. As Tasks 2-6 leem TODAS as decisões daqui e não recalculam nenhuma.
  `Veredito` é `{ pode: boolean; motivo: MotivoDeRecusa | null }` — `podeArrastar` e `celulaAceita` devolvem o MESMO formato, de propósito: quem desenha trata as duas recusas com um código só.

- [ ] **Step 1: Escreva o teste que falha**

Crie `app/tests/destinos-do-arrasto.spec.ts`:

```ts
import { test, expect } from 'playwright/test';
import {
  podeArrastar,
  celulaAceita,
  resolverSoltura,
  idDaCelula,
  ROTULO_RECUSA,
  type QuemOlha,
} from '../src/features/empresa/hierarquia/destinosDoArrasto';
import type { PessoaNaMatriz, FaixaDeGrau } from '../src/features/empresa/hierarquia/montarMatriz';
import type { Cargo } from '../src/lib/services/hierarquia';
import type { UUID } from '../src/types';

const cargo = (id: string, nome: string, nivel: number, escopo: Cargo['escopo'], permissoes: Cargo['permissoes']): Cargo =>
  ({ id: id as UUID, nome, nivel, escopo, permissoes });

const DIRETORA = cargo('c-dir', 'Diretora', 1, 'tudo', ['lancar', 'gerir_pessoas', 'gerir_cargos']);
const GERENTE = cargo('c-ger', 'Gerente Comercial', 2, 'setor', ['lancar', 'gerir_pessoas']);
const COORD = cargo('c-coord', 'Coordenadora', 3, 'setor', ['lancar']);
const ANALISTA = cargo('c-ana', 'Analista', 5, 'proprios', ['lancar']);
const ANALISTA_FIN = cargo('c-anafin', 'Analista Financeiro', 5, 'proprios', ['lancar']);

const faixa = (nivel: number | null, cargos: Cargo[]): FaixaDeGrau => ({
  nivel,
  posicao: 1,
  totalDeFaixas: 4,
  cargos,
  quantidadePorCargo: new Map(),
});

const pessoa = (over: Partial<PessoaNaMatriz> = {}): PessoaNaMatriz => ({
  usuarioId: 'u-carla' as UUID,
  nome: 'Carla Mendes',
  avatarUrl: null,
  cargoId: COORD.id,
  cargoNome: COORD.nome,
  setorId: 's-com' as UUID,
  ativo: true,
  papel: 'membro',
  ...over,
});

const DONO: QuemOlha = {
  souDono: true,
  meuUsuarioId: 'u-otavio' as UUID,
  meuCargo: null,
  meuSetorId: null,
};
const GERENTE_OLHANDO: QuemOlha = {
  souDono: false,
  meuUsuarioId: 'u-bruno' as UUID,
  meuCargo: GERENTE,
  meuSetorId: 's-com' as UUID,
};

test('o dono arrasta uma colega comum', () => {
  const r = podeArrastar(pessoa(), DONO);
  expect(r.pode).toBe(true);
  expect(r.motivo).toBeNull();
});

test('ninguem arrasta a pessoa DONA do espaco -- nem o proprio dono', () => {
  const r = podeArrastar(pessoa({ usuarioId: 'u-otavio' as UUID, papel: 'dono' }), DONO);
  expect(r.pode).toBe(false);
  expect(r.motivo).toBe('dono');
  // âncora positiva: a MESMA regra deixa passar quem não é dono
  expect(podeArrastar(pessoa(), DONO).pode).toBe(true);
});

test('ninguem administra a propria linha', () => {
  const r = podeArrastar(pessoa({ usuarioId: 'u-bruno' as UUID }), GERENTE_OLHANDO);
  expect(r.pode).toBe(false);
  expect(r.motivo).toBe('voce-mesmo');
  expect(podeArrastar(pessoa(), GERENTE_OLHANDO).pode).toBe(true);
});

test('o gerente nao arrasta gente de outro setor', () => {
  const r = podeArrastar(pessoa({ setorId: 's-ope' as UUID }), GERENTE_OLHANDO);
  expect(r.pode).toBe(false);
  expect(r.motivo).toBe('fora-do-setor');
  expect(podeArrastar(pessoa({ setorId: 's-com' as UUID }), GERENTE_OLHANDO).pode).toBe(true);
});

test('a celula do PROPRIO setor aceita; a de outro setor nao', () => {
  const dentro = celulaAceita('s-com' as UUID, faixa(5, [ANALISTA]), GERENTE_OLHANDO);
  const fora = celulaAceita('s-ope' as UUID, faixa(5, [ANALISTA]), GERENTE_OLHANDO);
  expect(dentro.pode).toBe(true);
  expect(fora.pode).toBe(false);
  expect(fora.motivo).toBe('fora-do-setor');
});

test('a celula cujo cargo o gerente nao outorga e recusada', () => {
  // ⚠️ A régua NÃO é o grau. `podeOutorgar` compara ESCOPO e PERMISSÕES:
  // Diretora tem `gerir_cargos` (que o Gerente não tem) e escopo `tudo` (mais
  // largo que `setor`) — é isso que a barra, não o `nivel` 1 dela.
  const acima = celulaAceita('s-com' as UUID, faixa(1, [DIRETORA]), GERENTE_OLHANDO);
  expect(acima.pode).toBe(false);
  expect(acima.motivo).toBe('cargo-acima');
  expect(celulaAceita('s-com' as UUID, faixa(5, [ANALISTA]), GERENTE_OLHANDO).pode).toBe(true);
});

test('um cargo de grau MAIS FORTE, mas dentro do meu alcance, e aceito', () => {
  // A prova de que grau e outorga são eixos separados: Coordenadora é grau 3
  // (mais forte que o Analista de grau 5) e passa, porque escopo `setor` e
  // permissões `['lancar']` cabem no que o Gerente tem.
  expect(celulaAceita('s-com' as UUID, faixa(3, [COORD]), GERENTE_OLHANDO).pode).toBe(true);
});

test('para o dono, toda celula com cargo aceita', () => {
  expect(celulaAceita('s-com' as UUID, faixa(1, [DIRETORA]), DONO).pode).toBe(true);
  expect(celulaAceita(null, faixa(5, [ANALISTA]), DONO).pode).toBe(true);
});

test('a faixa "sem cargo definido" aceita e LIMPA o cargo', () => {
  const r = resolverSoltura(pessoa(), 's-com' as UUID, faixa(null, []), DONO);
  expect(r.tipo).toBe('mover');
  if (r.tipo !== 'mover') return;
  expect(r.cargoId).toBeNull();
  expect(r.setorId).toBe('s-com');
});

test('grau com UM cargo move direto, sem perguntar', () => {
  const r = resolverSoltura(pessoa(), 's-fin' as UUID, faixa(3, [COORD]), DONO);
  expect(r.tipo).toBe('mover');
  if (r.tipo !== 'mover') return;
  expect(r.cargoId).toBe(COORD.id);
  expect(r.setorId).toBe('s-fin');
});

test('grau com DOIS cargos pergunta, e so oferece o que da para outorgar', () => {
  const paraDono = resolverSoltura(pessoa(), 's-fin' as UUID, faixa(5, [ANALISTA, ANALISTA_FIN]), DONO);
  expect(paraDono.tipo).toBe('perguntar');
  if (paraDono.tipo !== 'perguntar') return;
  expect(paraDono.cargos.map((c) => c.nome)).toEqual(['Analista', 'Analista Financeiro']);
  // âncora positiva do outro lado: com UM cargo, a mesma chamada NÃO pergunta
  expect(resolverSoltura(pessoa(), 's-fin' as UUID, faixa(3, [COORD]), DONO).tipo).toBe('mover');
});

test('trocar so de COLUNA mantem o cargo atual -- nao apaga e nao pergunta', () => {
  // A armadilha da RPC: `cargoId` nulo APAGA o cargo. Mesmo grau, outro setor,
  // grau ambíguo: não há o que perguntar, o cargo dela continua valendo.
  const r = resolverSoltura(pessoa({ cargoId: ANALISTA.id, cargoNome: ANALISTA.nome }), 's-fin' as UUID, faixa(5, [ANALISTA, ANALISTA_FIN]), DONO);
  expect(r.tipo).toBe('mover');
  if (r.tipo !== 'mover') return;
  expect(r.cargoId).toBe(ANALISTA.id);
  expect(r.setorId).toBe('s-fin');
});

test('soltar exatamente onde ja estava nao e movimento', () => {
  const r = resolverSoltura(pessoa(), 's-com' as UUID, faixa(3, [COORD]), DONO);
  expect(r.tipo).toBe('sem-efeito');
});

test('o id da celula distingue "sem setor" e "sem cargo" de um id de verdade', () => {
  expect(idDaCelula('s-com' as UUID, 3)).toBe('s-com::3');
  expect(idDaCelula(null, 5)).toBe('@sem-setor::5');
  expect(idDaCelula('s-com' as UUID, null)).toBe('s-com::@sem-cargo');
  expect(idDaCelula(null, null)).toBe('@sem-setor::@sem-cargo');
});

test('soltura recusada devolve o motivo, e ele tem rotulo em portugues', () => {
  const r = resolverSoltura(pessoa(), 's-ope' as UUID, faixa(5, [ANALISTA]), GERENTE_OLHANDO);
  expect(r.tipo).toBe('recusado');
  if (r.tipo !== 'recusado') return;
  expect(ROTULO_RECUSA[r.motivo]).toBe('Você só move gente dentro do seu setor.');
  expect(ROTULO_RECUSA['cargo-acima']).toBe('Esse cargo está acima do que você pode outorgar.');
});
```

- [ ] **Step 2: Rode e veja falhar**

```bash
cd app && npx playwright test --project=unit tests/destinos-do-arrasto.spec.ts
```

Esperado: FALHA na resolução do módulo — `Cannot find module '../src/features/empresa/hierarquia/destinosDoArrasto'`.
**Leia a linha `N failed` da saída.** Nunca use `| tail`: ele mascara o exit code do Playwright e um teste vermelho sai com 0.

- [ ] **Step 3: Dê `papel` à pessoa da matriz**

Em `montarMatriz.ts`, na interface `PessoaNaMatriz` (linha 17), acrescente o campo e o import:

```ts
import type { PapelEspaco } from '../../../types/espaco';

export interface PessoaNaMatriz {
  usuarioId: UUID;
  nome: string;
  avatarUrl: string | null;
  cargoId: UUID | null;
  /** Resolvido a partir de `cargoId`; `null` sem cargo ou se o cargo sumiu. */
  cargoNome: string | null;
  setorId: UUID | null;
  ativo: boolean;
  /**
   * O papel no espaço, carregado até aqui SÓ para o arrasto (A3b): a pessoa
   * dona não muda de cargo por esta tela, e sem o papel na matriz cada visão
   * calcularia isso por conta própria — a divergência que
   * `autoridadeDeCriacao.ts` existe para impedir.
   */
  papel: PapelEspaco;
}
```

Em `useMatrizDaHierarquia.ts`, no `.map` das pessoas (linha 101), acrescente `papel: m.papel,` ao objeto retornado.

Em `tests/montar-matriz.spec.ts`, o helper `p()` (linha 10) ganha o campo:

```ts
const p = (nome: string, setorId: string | null, cargoId: string | null, ativo = true) => ({
  usuarioId: `u-${nome}` as UUID, nome, avatarUrl: null,
  setorId: setorId as UUID | null, cargoId: cargoId as UUID | null, ativo,
  papel: 'membro' as const,
});
```

- [ ] **Step 4: Escreva o módulo**

Crie `app/src/features/empresa/hierarquia/destinosDoArrasto.ts`:

```ts
/**
 * A regra do ARRASTO na Hierarquia, num lugar só — gêmeo de
 * `autoridadeDeCriacao.ts` e pelo mesmo motivo: a Grade e a Lista são duas
 * gramáticas visuais para o mesmo predicado, e duas cópias de uma regra de
 * autoridade divergem em silêncio. Aqui se decide; lá se desenha.
 *
 * ── Isto NUNCA é a defesa ──────────────────────────────────────────────────
 * É espelho de EXIBIÇÃO de `public.pode_outorgar_cargo`
 * (`0039_autoridade_de_pessoas.sql`, Bloco A), que roda dentro da RPC
 * `definir_cargo_do_membro`. Existe para não OFERECER o que o servidor
 * recusaria — o Critical da Fase 6, Task 7. Quem decide continua sendo o
 * banco.
 *
 * ── A armadilha que mora aqui ──────────────────────────────────────────────
 * `definir_cargo_do_membro` NÃO é update parcial: cargo nulo APAGA o cargo.
 * Por isso `resolverSoltura` devolve SEMPRE os dois campos já resolvidos —
 * quem chama não escolhe o que mandar, e não há caminho em que um `undefined`
 * vire `null` sem alguém ter decidido isso.
 */
import { podeOutorgar } from '../../../lib/permissoes';
import type { Cargo } from '../../../lib/services/hierarquia';
import type { FaixaDeGrau, PessoaNaMatriz } from './montarMatriz';
import type { UUID } from '../../../types';

/** Quem está olhando a tela — os mesmos quatro valores que `HierarquiaPage`
 *  já calcula para os painéis (`souDono`, `meuCargo`, `meuVinculo`). */
export interface QuemOlha {
  souDono: boolean;
  meuUsuarioId: UUID | null;
  meuCargo: Cargo | null;
  meuSetorId: UUID | null;
}

/**
 * ⚠️ `cargo-acima` é sobre o CARGO, nunca sobre o grau. `podeOutorgar` compara
 * escopo (`proprios < setor < tudo`) e permissões (as do alvo ⊆ as minhas); o
 * `nivel` NÃO entra nessa conta. Um cargo de grau 3 pode estar ao alcance de
 * quem é grau 2 e um de grau 5 pode não estar — quem decide é o que o cargo
 * PODE, não onde ele fica na régua.
 */
export type MotivoDeRecusa = 'dono' | 'voce-mesmo' | 'fora-do-setor' | 'cargo-acima';

/** O texto que a pessoa lê, e que o leitor de tela anuncia. Um lugar só: a
 *  faixa de recusa, o `aria-label` da alça morta e o `aria-live` dizem a
 *  MESMA frase. */
export const ROTULO_RECUSA: Record<MotivoDeRecusa, string> = {
  dono: 'A pessoa dona do espaço não muda de cargo por aqui.',
  'voce-mesmo': 'Ninguém administra a própria linha.',
  'fora-do-setor': 'Você só move gente dentro do seu setor.',
  'cargo-acima': 'Esse cargo está acima do que você pode outorgar.',
};

export interface Veredito {
  pode: boolean;
  motivo: MotivoDeRecusa | null;
}

/**
 * A chave de uma célula (setor × grau), usada como `id` do droppable E pelo
 * `coordinateGetter` do teclado para achar de volta o que aquele id é. Mora
 * aqui, e não na `CelulaDaGrade`, porque duas montagens do mesmo id divergem
 * em silêncio: o mouse continuaria funcionando e só o teclado pararia de
 * andar — sem teste de mouse nenhum ficar vermelho.
 *
 * Mesmo formato de `montarMatriz.chave()`, e pelo mesmo motivo: `null` vira
 * uma string própria, porque `undefined` colidiria com id de verdade.
 */
export function idDaCelula(setorId: UUID | null, nivel: number | null): string {
  return `${setorId ?? '@sem-setor'}::${nivel ?? '@sem-cargo'}`;
}

const SIM: Veredito = { pode: true, motivo: null };
const nao = (motivo: MotivoDeRecusa): Veredito => ({ pode: false, motivo });

/**
 * Quem pode ser PEGO. Espelha `podeAdministrar` de `PainelDePessoa.tsx:255` —
 * a mesma pessoa que o painel deixa editar é a que a alça deixa arrastar.
 */
export function podeArrastar(pessoa: PessoaNaMatriz, quem: QuemOlha): Veredito {
  if (pessoa.papel === 'dono') return nao('dono');
  if (pessoa.usuarioId === quem.meuUsuarioId) return nao('voce-mesmo');
  if (quem.souDono) return SIM;
  if (pessoa.setorId !== quem.meuSetorId) return nao('fora-do-setor');
  return SIM;
}

/**
 * Que célula ACEITA. Uma célula é (setor × faixa de grau); ela aceita se
 * ALGUM cargo da faixa for outorgável por quem olha naquele setor — porque
 * basta um para a soltura ter destino.
 *
 * A faixa "sem cargo definido" (`nivel === null`) não tem cargo nenhum: ali o
 * eixo em jogo é só o setor, e é isso que `podeOutorgar(_, null, ...)` já
 * responde.
 */
export function celulaAceita(setorId: UUID | null, faixa: FaixaDeGrau, quem: QuemOlha): Veredito {
  if (quem.souDono) return SIM;
  if (setorId !== quem.meuSetorId) return nao('fora-do-setor');
  if (faixa.nivel === null) {
    return podeOutorgar(quem.meuCargo, null, quem.meuSetorId, setorId, false) ? SIM : nao('fora-do-setor');
  }
  const algum = faixa.cargos.some((c) => podeOutorgar(quem.meuCargo, c, quem.meuSetorId, setorId, false));
  return algum ? SIM : nao('cargo-acima');
}

/** Os cargos da faixa que quem olha consegue de fato outorgar naquele setor. */
export function cargosOutorgaveis(setorId: UUID | null, faixa: FaixaDeGrau, quem: QuemOlha): Cargo[] {
  return faixa.cargos.filter((c) => podeOutorgar(quem.meuCargo, c, quem.meuSetorId, setorId, quem.souDono));
}

export type Soltura =
  | { tipo: 'recusado'; motivo: MotivoDeRecusa }
  | { tipo: 'sem-efeito' }
  | { tipo: 'mover'; setorId: UUID | null; cargoId: UUID | null }
  | { tipo: 'perguntar'; setorId: UUID | null; cargos: Cargo[] };

/**
 * O que soltar SIGNIFICA. Quatro respostas, e nenhuma delas é "talvez":
 *
 * - **recusado** — a RLS negaria. Nada é chamado.
 * - **sem-efeito** — soltou onde já estava. Nada é chamado (uma chamada aqui
 *   gastaria uma escrita e um invalidate para reafirmar o que já vale).
 * - **mover** — os dois campos já resolvidos, prontos para
 *   `definir_cargo_do_membro`. Note que `cargoId` sai preenchido mesmo quando
 *   só o setor mudou: o contrato da RPC não aceita omissão.
 * - **perguntar** — o grau de destino tem mais de um cargo outorgável E o
 *   grau realmente mudou. Quem escolhe é a pessoa, nunca o primeiro da lista.
 */
export function resolverSoltura(
  pessoa: PessoaNaMatriz,
  setorId: UUID | null,
  faixa: FaixaDeGrau,
  quem: QuemOlha,
): Soltura {
  const pega = podeArrastar(pessoa, quem);
  if (!pega.pode) return { tipo: 'recusado', motivo: pega.motivo! };

  const aceita = celulaAceita(setorId, faixa, quem);
  if (!aceita.pode) return { tipo: 'recusado', motivo: aceita.motivo! };

  const grauAtual = pessoa.cargoId === null ? null : nivelDoCargoDaPessoa(pessoa, faixa);
  const mesmoGrau = grauAtual !== null && grauAtual === faixa.nivel;

  if (setorId === pessoa.setorId && mesmoGrau) return { tipo: 'sem-efeito' };

  // Grau não mudou: o cargo dela continua valendo, e reenviá-lo é obrigatório
  // (nulo apagaria). Não há o que perguntar mesmo numa faixa ambígua.
  if (mesmoGrau) return { tipo: 'mover', setorId, cargoId: pessoa.cargoId };

  if (faixa.nivel === null) return { tipo: 'mover', setorId, cargoId: null };

  const opcoes = cargosOutorgaveis(setorId, faixa, quem);
  if (opcoes.length === 0) return { tipo: 'recusado', motivo: 'cargo-acima' };
  if (opcoes.length === 1) return { tipo: 'mover', setorId, cargoId: opcoes[0].id };
  return { tipo: 'perguntar', setorId, cargos: opcoes };
}

/**
 * O grau da pessoa. A faixa recebida é a de DESTINO, então ela só serve para
 * comparar quando o cargo dela está nela; fora disso o grau vem do próprio
 * cargo. `PessoaNaMatriz` não carrega o nível, e carregar seria uma quinta
 * cópia do dado — a célula em que a pessoa está desenhada já É o grau dela.
 */
function nivelDoCargoDaPessoa(pessoa: PessoaNaMatriz, faixaDeDestino: FaixaDeGrau): number | null {
  const naFaixa = faixaDeDestino.cargos.find((c) => c.id === pessoa.cargoId);
  return naFaixa ? naFaixa.nivel : null;
}
```

⚠️ **Nota para quem implementa:** `nivelDoCargoDaPessoa` acima devolve `null` quando o cargo da pessoa não está na faixa de destino — o que é exatamente "o grau mudou". Se o teste `trocar so de COLUNA mantem o cargo atual` falhar, a causa é essa função, e o conserto é passar o nível da pessoa junto (não é chutar um cargo).

- [ ] **Step 5: Rode e veja passar**

```bash
cd app && npx playwright test --project=unit tests/destinos-do-arrasto.spec.ts tests/montar-matriz.spec.ts
```

Esperado: todos verdes, incluindo `montar-matriz` (que você tocou). Leia a contagem `N passed`.

- [ ] **Step 6: Portão e commit**

```bash
cd app && npm run lint && npm run build
git add app/src/features/empresa/hierarquia/destinosDoArrasto.ts app/tests/destinos-do-arrasto.spec.ts app/src/features/empresa/hierarquia/montarMatriz.ts app/src/features/empresa/hierarquia/useMatrizDaHierarquia.ts app/tests/montar-matriz.spec.ts
git commit -m "feat(empresa): a regra do arrasto da Hierarquia num lugar so"
```

---

### Task 2: A alça, a célula que recebe, e o movimento na Grade

**Canvas:** https://claude.ai/code/artifact/1f9b54eb-751c-44c2-9cb6-9aff02380b73 — artboard **`Main`** (arraste nele). Reproduza: alça de seis pontos à esquerda do avatar; célula permitida **acende** (`outline` tracejado roxo); célula sob o cursor **acende sólido** com halo; célula fora do alcance apenas **apaga** (`opacity .45`), sem hachura; hachura laranja + cadeado **só** na célula sob o cursor quando ela é recusada.

**Files:**
- Modify: `app/package.json` (dependência nova)
- Modify: `app/src/features/empresa/hierarquia/CartaoDePessoa.tsx`
- Create: `app/src/features/empresa/hierarquia/CelulaDaGrade.tsx`
- Create: `app/src/features/empresa/hierarquia/ArrastarNaHierarquia.tsx`
- Modify: `app/src/features/empresa/hierarquia/GradeHierarquia.tsx:536-560`
- Modify: `app/src/features/empresa/pages/HierarquiaPage.tsx:430-442`
- Test: `app/tests/visual-empresa/arrastar-hierarquia.spec.ts`

**Interfaces:**
- Consumes: tudo da Task 1; `useDefinirCargoDoMembro` (`lib/hooks`, aceita `{espacoId, usuarioId, cargoId, setorId}`); `corDoSetor` (`./corDoSetor`).
- Produces: `<ArrastarNaHierarquia>` com props `{quem: QuemOlha, espacoId: UUID, children}` (a Task 5 acrescenta `matriz`); `<CelulaDaGrade>` com props `{setorId, faixa, quem, arrastando, children}`; `CartaoDePessoa` ganha `podeMover: boolean` e `motivoDeNaoMover: string | null`.

- [ ] **Step 1: Instale o dnd-kit**

```bash
cd app && npm install @dnd-kit/core@6.3.1
```

Confira que `package.json` ficou com `"@dnd-kit/core": "^6.3.1"` em `dependencies` (não em `devDependencies` — vai para o bundle).

- [ ] **Step 2: Escreva o teste que falha**

Crie `app/tests/visual-empresa/arrastar-hierarquia.spec.ts`. Copie o cabeçalho de fixture de `tests/visual-empresa/criacao-na-grade.spec.ts:35-60` (mesmos helpers `interceptarRest`, `interceptarPerfilAcesso`, `injetarSessaoFake`) e monte: 2 setores (Comercial, Financeiro), 3 cargos — Coordenadora (grau 3, sozinha na faixa) e Analista + Analista Financeiro (AMBOS grau 5) —, Carla em Comercial × grau 3.

```ts
/** Arrastar pessoas na Hierarquia -- Task 2 do plano A3b, spec B6.
 *  Canvas: https://claude.ai/code/artifact/1f9b54eb-751c-44c2-9cb6-9aff02380b73 (artboard Main) */
test('arrastar Carla para o Financeiro no MESMO grau move sem perguntar', async ({ page }) => {
  await abrirHierarquia(page);

  const origem = page.locator('[data-celula="celula-comercial-3"]');
  const destino = page.locator('[data-celula="celula-financeiro-3"]');
  // âncora positiva: ela ESTÁ na origem antes de qualquer coisa
  await expect(origem.getByText('Carla Mendes')).toBeVisible();
  await expect(destino.getByText('Carla Mendes')).toHaveCount(0);

  const chamadas: string[] = [];
  await page.route('**/rest/v1/rpc/definir_cargo_do_membro', async (rota) => {
    chamadas.push(rota.request().postData() ?? '');
    await rota.fulfill({ status: 204, body: '' });
  });

  await arrastar(page, page.locator('[data-alca="u-carla"]'), destino);

  expect(chamadas).toHaveLength(1);
  const corpo = JSON.parse(chamadas[0]);
  expect(corpo.p_setor).toBe('setor-financeiro-ar');
  // o cargo VAI JUNTO -- nulo aqui apagaria o cargo dela
  expect(corpo.p_cargo).toBe('cargo-coordenadora-ar');
});

test('durante o arrasto a celula permitida ACENDE e a de fora do alcance apenas APAGA', async ({ page }) => {
  await abrirHierarquiaComoGerente(page);
  const permitida = page.locator('[data-celula="celula-comercial-5"]');
  const fora = page.locator('[data-celula="celula-financeiro-5"]');

  await pegar(page, page.locator('[data-alca="u-diego"]'));

  await expect(permitida).toHaveAttribute('data-estado-arrasto', 'aceso');
  await expect(fora).toHaveAttribute('data-estado-arrasto', 'apagado');
  // âncora positiva do contrário: NENHUMA célula fica hachurada só por existir
  await expect(page.locator('[data-estado-arrasto="recusado"]')).toHaveCount(0);
});

test('a celula recusada SOB O CURSOR mostra a hachura e o cadeado -- e so ela', async ({ page }) => {
  await abrirHierarquiaComoGerente(page);
  const fora = page.locator('[data-celula="celula-financeiro-5"]');
  await pegar(page, page.locator('[data-alca="u-diego"]'));
  await pairarSobre(page, fora);

  await expect(fora).toHaveAttribute('data-estado-arrasto', 'recusado');
  await expect(page.locator('[data-estado-arrasto="recusado"]')).toHaveCount(1);
  await expect(fora.getByText('outro setor')).toBeVisible();
});

test('soltar numa celula recusada NAO chama a RPC', async ({ page }) => {
  await abrirHierarquiaComoGerente(page);
  const chamadas: string[] = [];
  await page.route('**/rest/v1/rpc/definir_cargo_do_membro', async (rota) => {
    chamadas.push(rota.request().postData() ?? '');
    await rota.fulfill({ status: 204, body: '' });
  });

  await arrastar(page, page.locator('[data-alca="u-diego"]'), page.locator('[data-celula="celula-financeiro-5"]'));
  expect(chamadas).toHaveLength(0);
  // âncora positiva: a MESMA rota é chamada quando o destino é permitido
  await arrastar(page, page.locator('[data-alca="u-diego"]'), page.locator('[data-celula="celula-comercial-3"]'));
  expect(chamadas).toHaveLength(1);
});

test('a alca de quem nao pode ser movido nao e arrastavel, e diz por que', async ({ page }) => {
  await abrirHierarquia(page);
  const alcaDoDono = page.locator('[data-alca="u-otavio"]');
  await expect(alcaDoDono).toHaveAttribute('aria-disabled', 'true');
  await expect(alcaDoDono).toHaveAccessibleName(/dona do espaço/i);
  // âncora positiva: a alça de uma colega comum É arrastável
  await expect(page.locator('[data-alca="u-carla"]')).toHaveAttribute('aria-disabled', 'false');
});

test('a alca tem 44px de alvo tocavel', async ({ page }) => {
  await abrirHierarquia(page);
  const caixa = await page.locator('[data-alca="u-carla"]').boundingBox();
  expect(caixa!.height).toBeGreaterThanOrEqual(44);
  expect(caixa!.width).toBeGreaterThanOrEqual(24);
});
```

Escreva os helpers `pegar`, `pairarSobre` e `arrastar` no próprio arquivo, com `page.mouse` (o dnd-kit responde a pointer events, que o Chromium emite junto com os de mouse):

```ts
async function pegar(page: Page, alca: Locator) {
  const c = (await alca.boundingBox())!;
  await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2);
  await page.mouse.down();
  // o PointerSensor só ativa depois da distância mínima
  await page.mouse.move(c.x + c.width / 2 + 12, c.y + c.height / 2 + 8, { steps: 4 });
  await expect(page.locator('[data-arrastando="sim"]')).toBeVisible();
}

async function pairarSobre(page: Page, alvo: Locator) {
  const d = (await alvo.boundingBox())!;
  await page.mouse.move(d.x + d.width / 2, d.y + d.height / 2, { steps: 10 });
}

async function arrastar(page: Page, alca: Locator, alvo: Locator) {
  await pegar(page, alca);
  await pairarSobre(page, alvo);
  await page.mouse.up();
}
```

- [ ] **Step 3: Rode e veja falhar**

```bash
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/arrastar-hierarquia.spec.ts
```

Esperado: FALHA — não existe `[data-alca]` na página.
⚠️ **Rode este projeto SOZINHO.** Rodar os três juntos (ou concorrente com `npm run build`) dá falso positivo por contenção do dev server — aconteceu duas vezes em 27/08 e uma em 28/08.

- [ ] **Step 4: A alça no cartão**

Em `CartaoDePessoa.tsx`: o `<button>` de hoje continua sendo o cartão (ele abre o painel). A alça é um **elemento irmão dentro dele não pode existir** — um `<button>` dentro de `<button>` é HTML inválido e o `jsx-a11y` reclama. Reestruture: a raiz vira um `<div>` com `display:flex`, a alça é o primeiro filho e o resto do conteúdo vai num `<button>` que ocupa o espaço restante.

```tsx
import { useDraggable } from '@dnd-kit/core';

export function CartaoDePessoa({
  pessoa, nomeDoSetor, corDoAnel, aoAbrir, podeMover, motivoDeNaoMover,
}: {
  pessoa: PessoaNaMatriz;
  nomeDoSetor: string;
  corDoAnel: string;
  aoAbrir: (usuarioId: UUID) => void;
  /** Vem de `podeArrastar` (`destinosDoArrasto.ts`) — este componente NÃO
   *  recalcula autoridade, só desenha o que já foi decidido. */
  podeMover: boolean;
  /** `ROTULO_RECUSA[motivo]` quando `podeMover` é falso; `null` quando pode. */
  motivoDeNaoMover: string | null;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: pessoa.usuarioId,
    disabled: !podeMover,
    data: { pessoa },
  });

  const descricao = [pessoa.cargoNome ?? 'sem cargo', nomeDoSetor, pessoa.ativo ? null : 'desligada']
    .filter(Boolean)
    .join(', ');

  return (
    <div
      data-cartao={pessoa.usuarioId}
      data-arrastando={isDragging ? 'sim' : 'nao'}
      className={cn(
        'flex min-h-11 w-full items-center gap-1 rounded-glass-sm border',
        'bg-surface pr-2.5 shadow-glass-sm transition-colors',
        'duration-[var(--duration-fast)] ease-glass',
        isDragging ? 'opacity-35 saturate-50' : undefined,
        pessoa.ativo ? 'border-border-glass' : 'border-dashed border-border-glass-strong',
      )}
    >
      {/* A ALÇA. 44px de alvo tocável (piso do spec) com 7×13px de tinta
          dentro: o canvas desenha seis pontos discretos, e engordar o desenho
          para caber o alvo faria o cartão inteiro virar textura. */}
      <span
        ref={setNodeRef}
        {...(podeMover ? listeners : {})}
        {...attributes}
        data-alca={pessoa.usuarioId}
        role="button"
        aria-disabled={!podeMover}
        aria-label={podeMover ? `Mover ${pessoa.nome}` : `${pessoa.nome}: ${motivoDeNaoMover}`}
        className={cn(
          'grid h-11 w-6 shrink-0 place-items-center touch-none',
          'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
          podeMover ? 'cursor-grab' : 'cursor-default',
        )}
      >
        <span aria-hidden className={cn('grid grid-cols-2 gap-[2px]', podeMover ? 'opacity-40' : 'opacity-15')}>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <span key={i} className="size-[2px] rounded-full bg-text-primary" />
          ))}
        </span>
      </span>

      <button
        type="button"
        onClick={() => aoAbrir(pessoa.usuarioId)}
        aria-label={`${pessoa.nome} — ${descricao}`}
        className={cn(
          'flex min-h-11 min-w-0 flex-1 items-center gap-2 py-1.5 text-left',
          'hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
        )}
      >
        {/* avatar e textos: MANTENHA verbatim o que já existe hoje nas linhas
            59-95 do arquivo, incluindo o comentário de contraste medido. */}
      </button>
    </div>
  );
}
```

⚠️ **Não mexa nas cores nem nos tamanhos de texto do cartão.** O comentário de contraste em `CartaoDePessoa.tsx:76-86` registra medições (6,36:1 claro / 5,59:1 escuro) que a Tarefa 3 do A3a comprou caro.

- [ ] **Step 5: A célula que recebe**

Crie `app/src/features/empresa/hierarquia/CelulaDaGrade.tsx`:

```tsx
/**
 * O `<td>` que recebe uma pessoa arrastada. Vive fora da `GradeHierarquia`
 * porque `useDroppable` é um hook e precisa de UM componente por célula — um
 * hook dentro do `.map()` da grade seria chamada condicional de hook.
 *
 * Os três estados durante o arrasto vêm do canvas (artboard `Main`) e há uma
 * decisão de desenho dentro deles, medida no protótipo em 29/08: o que ACENDE
 * é o que se pode fazer; o que não se pode apenas APAGA. Pintar toda célula
 * recusada de laranja transformava a tela num muro — um gerente delegado vê 18
 * das 20 células fora do próprio alcance — e afogava o alvo real. A recusa fica
 * para a célula sob o cursor, onde ela responde a uma intenção.
 */
import { useDroppable } from '@dnd-kit/core';
import { cn } from '../../../components/ui/utils';
import { celulaAceita, idDaCelula, type QuemOlha } from './destinosDoArrasto';
import type { FaixaDeGrau } from './montarMatriz';
import type { UUID } from '../../../types';

export type EstadoDeArrasto = 'parado' | 'aceso' | 'sobre' | 'apagado' | 'recusado';

export function CelulaDaGrade({
  setorId, faixa, quem, arrastando, children,
}: {
  setorId: UUID | null;
  faixa: FaixaDeGrau;
  quem: QuemOlha;
  /** Há alguém pego agora? Só então os estados de arrasto existem. */
  arrastando: boolean;
  children: React.ReactNode;
}) {
  const id = idDaCelula(setorId, faixa.nivel);
  const { setNodeRef, isOver } = useDroppable({ id, data: { setorId, faixa } });
  const aceita = celulaAceita(setorId, faixa, quem);

  const estado: EstadoDeArrasto = !arrastando
    ? 'parado'
    : !aceita.pode
      ? (isOver ? 'recusado' : 'apagado')
      : (isOver ? 'sobre' : 'aceso');

  return (
    <td ref={setNodeRef} data-celula={id} data-estado-arrasto={estado} className="px-1 py-1.5 align-top">
      <div
        className={cn(
          'relative flex h-full min-h-14 flex-col gap-1 rounded-glass p-1.5',
          estado === 'aceso' && 'outline outline-[1.5px] outline-dashed outline-accent/45 -outline-offset-1',
          estado === 'sobre' && 'outline outline-2 outline-accent -outline-offset-1 ring-[6px] ring-accent/10',
          estado === 'apagado' && 'opacity-45',
          estado === 'recusado' && 'outline outline-2 outline-negative/55 -outline-offset-1',
        )}
      >
        {estado === 'recusado' ? (
          <span className="absolute right-1.5 top-1.5 inline-flex items-center gap-1 rounded-md bg-surface/90 px-1.5 py-0.5 text-[9.5px] font-semibold text-negative">
            {/* cadeado: SVG inline, 12px, mesmo traço 1,7 do resto da tela */}
            <svg width="9" height="9" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden>
              <rect x="2.6" y="5.4" width="6.8" height="5" rx="1.2" />
              <path d="M4.2 5.4V3.9a1.8 1.8 0 0 1 3.6 0v1.5" />
            </svg>
            {aceita.motivo === 'fora-do-setor' ? 'outro setor' : 'sem alcance'}
          </span>
        ) : null}
        {children}
      </div>
    </td>
  );
}
```

Em `GradeHierarquia.tsx:536-560`, troque o `<td>` inline por `<CelulaDaGrade>`, mantendo o conteúdo (os `CartaoDePessoa` e o gatilho "+ Pessoa") como `children`. **O gatilho "+ Pessoa" some enquanto há alguém pego** — um alvo de clique dentro de um alvo de soltura confunde os dois gestos (está no canvas).

- [ ] **Step 6: O contexto do gesto**

Crie `app/src/features/empresa/hierarquia/ArrastarNaHierarquia.tsx`:

```tsx
/**
 * O `DndContext` que envolve as DUAS visões da Hierarquia. Uma só instância,
 * acima do alternador grade/lista: dois contextos irmãos teriam dois estados
 * de "quem está pego" e o cartão em voo sumiria ao trocar de visão no meio do
 * gesto.
 *
 * Ele não decide NADA sobre autoridade — pergunta a `destinosDoArrasto.ts` e
 * desenha a resposta.
 */
import { useState } from 'react';
import {
  DndContext, DragOverlay, KeyboardSensor, PointerSensor, useSensor, useSensors,
  type DragEndEvent, type DragStartEvent,
} from '@dnd-kit/core';
import { useDefinirCargoDoMembro } from '../../../lib/hooks';
import { celulaAceita, podeArrastar, resolverSoltura, ROTULO_RECUSA, type QuemOlha } from './destinosDoArrasto';
import type { FaixaDeGrau, PessoaNaMatriz } from './montarMatriz';
import type { Cargo } from '../../../lib/services/hierarquia';
import type { UUID } from '../../../types';

export function ArrastarNaHierarquia({
  quem, espacoId, children,
}: {
  quem: QuemOlha;
  espacoId: UUID;
  children: React.ReactNode;
}) {
  const definirCargo = useDefinirCargoDoMembro();
  const [pega, setPega] = useState<PessoaNaMatriz | null>(null);
  const [recusa, setRecusa] = useState<string | null>(null);
  const [anuncio, setAnuncio] = useState('');
  // Preenchido no caso 'perguntar'; a Task 3 monta o diálogo sobre ele.
  const [pergunta, setPergunta] = useState<{ pessoa: PessoaNaMatriz; setorId: UUID | null; cargos: Cargo[] } | null>(null);

  const sensores = useSensors(
    // Sem a distância mínima, um clique na alça vira um arrasto de 0px e a
    // pessoa "se move" para onde já estava.
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor), // o coordinateGetter próprio entra na Task 5
  );

  function aoPegar(evento: DragStartEvent) {
    const pessoa = evento.active.data.current?.pessoa as PessoaNaMatriz | undefined;
    if (!pessoa) return;
    setPega(pessoa);
    setRecusa(null);
    setAnuncio(`Pegou ${pessoa.nome}. Solte numa célula para trocar setor ou cargo.`);
  }

  async function aoSoltar(evento: DragEndEvent) {
    const pessoa = pega;
    setPega(null);
    const alvo = evento.over?.data.current as { setorId: UUID | null; faixa: FaixaDeGrau } | undefined;
    if (!pessoa || !alvo) {
      setAnuncio('Movimento cancelado.');
      return;
    }

    const soltura = resolverSoltura(pessoa, alvo.setorId, alvo.faixa, quem);
    switch (soltura.tipo) {
      case 'recusado':
        setRecusa(ROTULO_RECUSA[soltura.motivo]);
        setAnuncio(`Recusado. ${ROTULO_RECUSA[soltura.motivo]}`);
        return;
      case 'sem-efeito':
        setAnuncio(`${pessoa.nome} continua onde estava.`);
        return;
      case 'perguntar':
        // Nesta tarefa o diálogo ainda não existe: o estado é guardado e NADA
        // é chamado. A Task 3 monta a caixa em cima deste mesmo estado.
        setPergunta({ pessoa, setorId: soltura.setorId, cargos: soltura.cargos });
        setAnuncio(`O grau de destino tem ${soltura.cargos.length} cargos. Escolha um.`);
        return;
      case 'mover':
        await definirCargo.mutateAsync({
          espacoId,
          usuarioId: pessoa.usuarioId,
          // Os DOIS campos, sempre: a RPC não aceita omissão e nulo apaga.
          cargoId: soltura.cargoId,
          setorId: soltura.setorId,
        });
        setAnuncio(`${pessoa.nome} movida.`);
        return;
    }
  }

  return (
    <DndContext sensors={sensores} onDragStart={aoPegar} onDragEnd={aoSoltar}>
      {children}
      <div data-anuncio-arrasto aria-live="polite" className="sr-only">{anuncio}</div>
      {recusa ? (
        <p role="status" className="fixed bottom-16 left-1/2 -translate-x-1/2 rounded-glass border border-negative/40 bg-negative-soft px-4 py-2.5 text-sm text-negative">
          {recusa}
        </p>
      ) : null}
      <DragOverlay>
        {pega ? (
          <div data-arrastando="sim" className="flex min-h-11 items-center gap-2 rounded-glass-sm border border-accent/55 bg-surface px-2.5 py-1.5 shadow-glass-lg">
            <span className="truncate text-xs font-semibold text-text-primary">{pega.nome}</span>
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
```

Em `HierarquiaPage.tsx`, envolva o bloco das duas visões (linhas 416-480) com:

```tsx
<ArrastarNaHierarquia
  espacoId={espacoId}
  quem={{
    souDono,
    meuUsuarioId: meuVinculo?.usuario_id ?? null,
    meuCargo,
    meuSetorId: meuVinculo?.setor_id ?? null,
  }}
>
  {/* o `visao === 'grade' ? ... : ...` que já está lá, sem alteração */}
</ArrastarNaHierarquia>
```

- [ ] **Step 7: Rode e veja passar**

```bash
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/arrastar-hierarquia.spec.ts
```

Todos verdes. Leia a linha `N passed`.

- [ ] **Step 8: Portão e commit**

```bash
cd app && npm run lint && npm run build
git add -A app/src app/tests app/package.json app/package-lock.json
git commit -m "feat(empresa): arrastar pessoa entre celulas da grade da Hierarquia"
```

---

### Task 3: A pergunta de cargo quando o grau tem mais de um

**Canvas:** artboard **`Main`** — arraste alguém para o grau 5 e o diálogo abre. Reproduza: título "Qual cargo do grau N?", uma frase dizendo para onde a pessoa vai, um botão por cargo com a contagem de pessoas à direita, e Cancelar.

**Files:**
- Create: `app/src/features/empresa/hierarquia/DialogoCargoDoDestino.tsx`
- Modify: `app/src/features/empresa/hierarquia/ArrastarNaHierarquia.tsx`
- Test: `app/tests/visual-empresa/arrastar-hierarquia.spec.ts` (acrescenta)

**Interfaces:**
- Consumes: `Soltura` do tipo `'perguntar'` (Task 1); `useDefinirCargoDoMembro`.
- Produces: nada para tarefas seguintes além do diálogo montado.

- [ ] **Step 1: Escreva o teste que falha**

```ts
test('soltar num grau com DOIS cargos pergunta qual, e so move depois da escolha', async ({ page }) => {
  await abrirHierarquia(page);
  const chamadas: string[] = [];
  await page.route('**/rest/v1/rpc/definir_cargo_do_membro', async (rota) => {
    chamadas.push(rota.request().postData() ?? '');
    await rota.fulfill({ status: 204, body: '' });
  });

  await arrastar(page, page.locator('[data-alca="u-carla"]'), page.locator('[data-celula="celula-financeiro-5"]'));

  // nada foi chamado ainda -- a escolha é da pessoa
  expect(chamadas).toHaveLength(0);
  const dialogo = page.getByRole('dialog', { name: /Qual cargo do grau 5/i });
  await expect(dialogo).toBeVisible();
  await expect(dialogo.getByRole('button', { name: /^Analista/ })).toHaveCount(2);

  await dialogo.getByRole('button', { name: /Analista Financeiro/ }).click();

  expect(chamadas).toHaveLength(1);
  expect(JSON.parse(chamadas[0]).p_cargo).toBe('cargo-analista-fin-ar');
});

test('cancelar a pergunta nao move ninguem', async ({ page }) => {
  await abrirHierarquia(page);
  const chamadas: string[] = [];
  await page.route('**/rest/v1/rpc/definir_cargo_do_membro', async (rota) => {
    chamadas.push(rota.request().postData() ?? '');
    await rota.fulfill({ status: 204, body: '' });
  });
  await arrastar(page, page.locator('[data-alca="u-carla"]'), page.locator('[data-celula="celula-financeiro-5"]'));
  await page.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click();

  expect(chamadas).toHaveLength(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // âncora positiva: ela continua onde estava
  await expect(page.locator('[data-celula="celula-comercial-3"]').getByText('Carla Mendes')).toBeVisible();
});

test('o grau com UM cargo nao pergunta nada', async ({ page }) => {
  await abrirHierarquia(page);
  await arrastar(page, page.locator('[data-alca="u-carla"]'), page.locator('[data-celula="celula-financeiro-3"]'));
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
```

- [ ] **Step 2: Rode e veja falhar** — `npx playwright test --project=visual-empresa tests/visual-empresa/arrastar-hierarquia.spec.ts -g "pergunta"`. Esperado: nenhum `dialog` na página.

- [ ] **Step 3: Monte o diálogo**

`DialogoCargoDoDestino.tsx`: siga o molde de `DialogoCriarCargo.tsx` (mesmo componente de modal, mesmo `role="dialog"` com `aria-label`, mesmo foco inicial e `Esc` fechando). Cada opção é um `<button>` de `min-h-11` com o nome do cargo à esquerda e a contagem (`faixa.quantidadePorCargo.get(cargo.id) ?? 0`) à direita.

- [ ] **Step 4: Ligue no `ArrastarNaHierarquia`** — o caso `'perguntar'` guarda `{ usuarioId, setorId, cargos }` em estado; escolher chama a mutação com o `cargoId` escolhido; cancelar limpa o estado.

- [ ] **Step 5: Rode e veja passar** — o arquivo inteiro, projeto sozinho.

- [ ] **Step 6: Commit**

```bash
git add -A app/src app/tests
git commit -m "feat(empresa): perguntar o cargo quando o grau de destino tem mais de um"
```

---

### Task 4: Desfazer

**Canvas:** artboard **`Main`** — depois de mover, a faixa branca no rodapé com "Nome → Setor · Cargo" e o botão Desfazer.

**Files:**
- Modify: `app/src/features/empresa/hierarquia/ArrastarNaHierarquia.tsx`
- Test: `app/tests/visual-empresa/arrastar-hierarquia.spec.ts` (acrescenta)

**Interfaces:**
- Consumes: `useDefinirCargoDoMembro` (a volta é outra chamada, com os valores antigos).
- Produces: nada.

- [ ] **Step 1: Escreva o teste que falha**

```ts
test('depois de mover, Desfazer devolve a pessoa ao setor e ao cargo antigos', async ({ page }) => {
  await abrirHierarquia(page);
  const chamadas: Array<{ p_setor: string | null; p_cargo: string | null }> = [];
  await page.route('**/rest/v1/rpc/definir_cargo_do_membro', async (rota) => {
    chamadas.push(JSON.parse(rota.request().postData() ?? '{}'));
    await rota.fulfill({ status: 204, body: '' });
  });

  await arrastar(page, page.locator('[data-alca="u-carla"]'), page.locator('[data-celula="celula-financeiro-3"]'));
  await expect(page.getByText('Carla Mendes → Financeiro · Coordenadora')).toBeVisible();

  await page.getByRole('button', { name: 'Desfazer' }).click();

  expect(chamadas).toHaveLength(2);
  expect(chamadas[1].p_setor).toBe('setor-comercial-ar');
  expect(chamadas[1].p_cargo).toBe('cargo-coordenadora-ar');
  // âncora positiva: a primeira chamada tinha ido para o Financeiro
  expect(chamadas[0].p_setor).toBe('setor-financeiro-ar');
});

test('a faixa de desfazer some quando a pessoa e movida de novo', async ({ page }) => {
  await abrirHierarquia(page);
  await page.route('**/rest/v1/rpc/definir_cargo_do_membro', (r) => r.fulfill({ status: 204, body: '' }));
  await arrastar(page, page.locator('[data-alca="u-carla"]'), page.locator('[data-celula="celula-financeiro-3"]'));
  await expect(page.getByRole('button', { name: 'Desfazer' })).toBeVisible();
  await arrastar(page, page.locator('[data-alca="u-diego"]'), page.locator('[data-celula="celula-financeiro-5"]'));
  await expect(page.getByText('Diego Prado → Financeiro')).toBeVisible();
});
```

- [ ] **Step 2: Rode e veja falhar.**
- [ ] **Step 3: Implemente** — guarde `{ usuarioId, nome, setorAnterior, cargoAnterior, texto }` no `onDragEnd` bem-sucedido; a faixa some ao mover de novo, ao trocar de visão e ao desfazer.
- [ ] **Step 4: Rode e veja passar.**
- [ ] **Step 5: Commit** — `git commit -m "feat(empresa): desfazer o ultimo movimento da Hierarquia"`

---

### Task 5: Mover sem mouse

**Canvas:** artboard **`Teclado`** — os três passos e as quatro frases que o leitor de tela diz.

**Files:**
- Modify: `app/src/features/empresa/hierarquia/ArrastarNaHierarquia.tsx`
- Test: `app/tests/visual-empresa/arrastar-hierarquia.spec.ts` (acrescenta)

**Interfaces:**
- Consumes: `KeyboardSensor` (`@dnd-kit/core`), `ROTULO_RECUSA`.
- Produces: nada.

- [ ] **Step 1: Escreva o teste que falha**

```ts
test('Tab chega na alca, Espaco pega, setas andam e Enter solta', async ({ page }) => {
  await abrirHierarquia(page);
  const chamadas: string[] = [];
  await page.route('**/rest/v1/rpc/definir_cargo_do_membro', async (rota) => {
    chamadas.push(rota.request().postData() ?? '');
    await rota.fulfill({ status: 204, body: '' });
  });

  await page.locator('[data-alca="u-carla"]').focus();
  await page.keyboard.press('Space');
  await expect(page.locator('[data-arrastando="sim"]')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');

  expect(chamadas).toHaveLength(1);
  expect(JSON.parse(chamadas[0]).p_setor).toBe('setor-financeiro-ar');
});

test('Esc cancela e devolve o foco a alca', async ({ page }) => {
  await abrirHierarquia(page);
  const chamadas: string[] = [];
  await page.route('**/rest/v1/rpc/definir_cargo_do_membro', async (rota) => {
    chamadas.push(rota.request().postData() ?? '');
    await rota.fulfill({ status: 204, body: '' });
  });
  await page.locator('[data-alca="u-carla"]').focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Escape');

  expect(chamadas).toHaveLength(0);
  await expect(page.locator('[data-alca="u-carla"]')).toBeFocused();
});

test('a regiao aria-live anuncia pegar, andar, recusar e mover', async ({ page }) => {
  await abrirHierarquiaComoGerente(page);
  const live = page.locator('[data-anuncio-arrasto]');
  await expect(live).toHaveAttribute('aria-live', 'polite');

  await page.locator('[data-alca="u-diego"]').focus();
  await page.keyboard.press('Space');
  await expect(live).toHaveText(/Pegou Diego Prado/);
  await page.keyboard.press('ArrowRight');
  await expect(live).toHaveText(/Recusado.*dentro do seu setor/i);
});
```

- [ ] **Step 2: Rode e veja falhar.**

- [ ] **Step 3: Implemente o andar pelas setas**

O `KeyboardSensor` do dnd-kit navega por coordenadas. O `coordinateGetter` padrão anda 25px por tecla, o que numa grade de células grandes não chega à célula vizinha. Escreva o seu, que anda de CÉLULA em célula e **pula as recusadas** — oferecer e negar depois é o Critical da Fase 6 outra vez.

Crie a função no próprio `ArrastarNaHierarquia.tsx`:

```tsx
import { KeyboardCode, type KeyboardCoordinateGetter } from '@dnd-kit/core';

/**
 * Anda de célula em célula, pulando o que a autoridade recusa.
 *
 * `droppableContainers` traz todos os `useDroppable` registrados, cada um com
 * o `rect` medido. Em vez de somar pixels, achamos a célula VÁLIDA mais
 * próxima na direção pedida — assim uma coluna estreita e uma larga andam
 * igual, e a célula fora do alcance nem entra na fila.
 */
const andarPelasCelulas =
  (podeCair: (id: string) => boolean): KeyboardCoordinateGetter =>
  (evento, { currentCoordinates, context: { droppableContainers } }) => {
    const direcoes: Record<string, [number, number]> = {
      [KeyboardCode.Right]: [1, 0],
      [KeyboardCode.Left]: [-1, 0],
      [KeyboardCode.Down]: [0, 1],
      [KeyboardCode.Up]: [0, -1],
    };
    const passo = direcoes[evento.code];
    if (!passo) return undefined;
    evento.preventDefault();

    const [dx, dy] = passo;
    let melhor: { x: number; y: number; distancia: number } | null = null;

    droppableContainers.forEach((container) => {
      if (!container.rect.current) return;
      if (!podeCair(String(container.id))) return;
      const centro = {
        x: container.rect.current.left + container.rect.current.width / 2,
        y: container.rect.current.top + container.rect.current.height / 2,
      };
      const deltaX = centro.x - currentCoordinates.x;
      const deltaY = centro.y - currentCoordinates.y;
      // só o que está de fato na direção pedida
      if (dx !== 0 && Math.sign(deltaX) !== dx) return;
      if (dy !== 0 && Math.sign(deltaY) !== dy) return;
      // e alinhado no outro eixo, senão "→" saltaria na diagonal
      if (dx !== 0 && Math.abs(deltaY) > container.rect.current.height) return;
      if (dy !== 0 && Math.abs(deltaX) > container.rect.current.width) return;

      const distancia = Math.hypot(deltaX, deltaY);
      if (!melhor || distancia < melhor.distancia) melhor = { x: centro.x, y: centro.y, distancia };
    });

    return melhor ? { x: melhor.x, y: melhor.y } : undefined;
  };
```

Ligue-o no sensor. O predicado precisa achar setor e faixa a partir do id do droppable — e o id **já é** a chave `setor::grau` que a `CelulaDaGrade` monta (Task 2, Step 5), então basta um índice montado da matriz, sem estado novo:

```tsx
// `matriz` entra como prop nova de `ArrastarNaHierarquia` nesta tarefa.
const celulasPorId = useMemo(() => {
  const mapa = new Map<string, { setorId: UUID | null; faixa: FaixaDeGrau }>();
  for (const coluna of matriz.colunas) {
    for (const faixa of matriz.faixas) {
      const id = `${coluna.setorId ?? '@sem-setor'}::${faixa.nivel ?? '@sem-cargo'}`;
      mapa.set(id, { setorId: coluna.setorId, faixa });
    }
  }
  return mapa;
}, [matriz]);

useSensor(KeyboardSensor, {
  coordinateGetter: andarPelasCelulas((id) => {
    const alvo = celulasPorId.get(id);
    return alvo ? celulaAceita(alvo.setorId, alvo.faixa, quem).pode : false;
  }),
}),
```

⚠️ **O id da célula tem de bater exatamente** com o que a `CelulaDaGrade` gera. Se você mudar o formato num lugar, o teclado para de andar em silêncio — nenhum teste de mouse pegaria isso. Extraia a montagem do id para uma função exportada em `destinosDoArrasto.ts` (`export function idDaCelula(setorId, nivel)`) e chame nos dois lugares.

E os anúncios saem do próprio `DndContext`, para as frases nascerem num lugar só:

```tsx
<DndContext
  accessibility={{
    announcements: {
      onDragStart: ({ active }) => `Pegou ${nomeDe(active.id)}. Use as setas para escolher o destino.`,
      onDragOver: ({ over }) => (over ? `Sobre ${descricaoDe(over.id)}. Enter para mover.` : 'Fora da grade.'),
      onDragEnd: ({ over }) => (over ? `${descricaoDe(over.id)}. Movida.` : 'Movimento cancelado.'),
      onDragCancel: () => 'Movimento cancelado.',
    },
  }}
  // ...
>
```

- [ ] **Step 4: Anime respeitando `prefers-reduced-motion`**

```tsx
const menosMovimento = typeof window !== 'undefined'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

<DragOverlay dropAnimation={menosMovimento ? null : undefined}>
```

Acrescente a prova no arquivo de teste:

```ts
test.describe('com movimento reduzido', () => {
  // ⚠️ `test.use({ reducedMotion })` NÃO existe como opção de topo no
  // Playwright 1.61.1 -- é aceita e IGNORADA em silêncio. O tripwire
  // `tests/sem-reducedmotion-fora-de-contextoptions.spec.ts` pega quem errar.
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  test('o cartao ainda move, sem animacao de queda', async ({ page }) => {
    await abrirHierarquia(page);
    const chamadas: string[] = [];
    await page.route('**/rest/v1/rpc/definir_cargo_do_membro', async (rota) => {
      chamadas.push(rota.request().postData() ?? '');
      await rota.fulfill({ status: 204, body: '' });
    });
    await arrastar(page, page.locator('[data-alca="u-carla"]'), page.locator('[data-celula="celula-financeiro-3"]'));
    // âncora positiva: o gesto FUNCIONA -- reduzir movimento não pode desligá-lo
    expect(chamadas).toHaveLength(1);
  });
});
```
- [ ] **Step 5: Rode e veja passar.**
- [ ] **Step 6: Commit** — `git commit -m "feat(empresa): mover pessoa pelo teclado, com anuncio"`

---

### Task 6: O gesto na Lista, e a ausência dele no celular

**Canvas:** artboard **`NaLista`**. ⚠️ Lá o gesto significa OUTRA coisa: troca **só o setor** e mantém o cargo, porque na Lista o grau é uma pastilha ao lado do nome, não um lugar. Sem pergunta de cargo.

**Files:**
- Modify: `app/src/features/empresa/hierarquia/ListaHierarquia.tsx`
- Test: `app/tests/visual-empresa/arrastar-na-lista.spec.ts` **(criar)**

**Interfaces:**
- Consumes: `podeArrastar`, `celulaAceita`, `ROTULO_RECUSA`; o `DndContext` que já envolve as duas visões (Task 2).
- Produces: nada.

- [ ] **Step 1: Escreva o teste que falha**

```ts
test('arrastar entre cartoes de setor troca o setor e MANTEM o cargo', async ({ page }) => {
  await abrirListaDaHierarquia(page);
  const chamadas: string[] = [];
  await page.route('**/rest/v1/rpc/definir_cargo_do_membro', async (rota) => {
    chamadas.push(rota.request().postData() ?? '');
    await rota.fulfill({ status: 204, body: '' });
  });

  await arrastar(page, page.locator('[data-alca="u-carla"]'), page.locator('[data-setor-alvo="setor-financeiro-ar"]'));

  expect(chamadas).toHaveLength(1);
  const corpo = JSON.parse(chamadas[0]);
  expect(corpo.p_setor).toBe('setor-financeiro-ar');
  expect(corpo.p_cargo).toBe('cargo-coordenadora-ar');
  // e NENHUMA pergunta de cargo, mesmo o grau dela sendo ambíguo em outro lugar
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('abaixo de 640px nao existe alca nenhuma', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await abrirListaDaHierarquia(page);
  // âncora positiva: as pessoas ESTÃO na tela -- o zero abaixo é sobre a alça
  await expect(page.getByText('Carla Mendes')).toBeVisible();
  await expect(page.locator('[data-alca]')).toHaveCount(0);
});

test('acima de 640px a alca volta', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await abrirListaDaHierarquia(page);
  await expect(page.locator('[data-alca="u-carla"]')).toBeVisible();
});
```

- [ ] **Step 2: Rode e veja falhar.**

- [ ] **Step 3: O cartão de setor recebe**

Na `ListaHierarquia.tsx`, o cabeçalho+corpo de cada setor vira um droppable de tipo diferente do da grade — é por `data.tipo` que o `onDragEnd` sabe qual regra aplicar:

```tsx
function CartaoDeSetorQueRecebe({ setorId, quem, arrastando, children }: {
  setorId: UUID | null; quem: QuemOlha; arrastando: boolean; children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `setor::${setorId ?? '@sem-setor'}`,
    data: { tipo: 'setor' as const, setorId },
  });
  // Na Lista o eixo é só o setor: a régua é `podeOutorgar` com cargo nulo,
  // exatamente o que `celulaAceita` já faz para a faixa "sem cargo".
  const aceita = quem.souDono || setorId === quem.meuSetorId;
  const estado = !arrastando ? 'parado' : !aceita ? (isOver ? 'recusado' : 'apagado') : (isOver ? 'sobre' : 'aceso');
  return (
    <section ref={setNodeRef} data-setor-alvo={setorId} data-estado-arrasto={estado} className={cn(/* ... */)}>
      {children}
    </section>
  );
}
```

E no `aoSoltar` do `ArrastarNaHierarquia`, antes do caminho da grade:

```tsx
const alvo = evento.over?.data.current as
  | { tipo: 'setor'; setorId: UUID | null }
  | { setorId: UUID | null; faixa: FaixaDeGrau }
  | undefined;

if (alvo && 'tipo' in alvo && alvo.tipo === 'setor') {
  // ⚠️ A Lista troca SÓ o setor: lá o grau é uma pastilha ao lado do nome,
  // não um lugar, então não há segundo eixo para o gesto significar. E o
  // cargo ATUAL vai junto na chamada -- nulo aqui apagaria o cargo dela.
  const pode = podeArrastar(pessoa, quem);
  if (!pode.pode) { setRecusa(ROTULO_RECUSA[pode.motivo!]); return; }
  if (!quem.souDono && alvo.setorId !== quem.meuSetorId) {
    setRecusa(ROTULO_RECUSA['fora-do-setor']);
    return;
  }
  if (alvo.setorId === pessoa.setorId) { setAnuncio(`${pessoa.nome} continua onde estava.`); return; }
  await definirCargo.mutateAsync({
    espacoId, usuarioId: pessoa.usuarioId, setorId: alvo.setorId, cargoId: pessoa.cargoId,
  });
  return;
}
```

- [ ] **Step 4: Esconda a alça abaixo de 640px**

**Não** use classe Tailwind (`hidden sm:inline-flex`): `cn()` deste projeto é `join(' ')` puro, sem tailwind-merge, e o `grid` da base da alça venceria o `hidden` na cascata — a alça continuaria visível e arrastável. Não renderize o elemento:

```tsx
// Mesma régua da T1 do A3a ("abaixo de 640px a visão é sempre lista"), e pelo
// mesmo motivo: largura é limite físico. Mover no toque é dívida (dono,
// 29/08), então aqui a alça não existe -- uma alça que não move anuncia um
// gesto que a tela não cumpre.
const [temEspaco, setTemEspaco] = useState(() =>
  typeof window === 'undefined' ? true : window.matchMedia('(min-width: 640px)').matches,
);
useEffect(() => {
  const consulta = window.matchMedia('(min-width: 640px)');
  const ouvir = (e: MediaQueryListEvent) => setTemEspaco(e.matches);
  consulta.addEventListener('change', ouvir);
  return () => consulta.removeEventListener('change', ouvir);
}, []);
```

Passe `podeMover={podeMover && temEspaco}` ao `CartaoDePessoa` e não renderize o `<span data-alca>` quando `!temEspaco`.
- [ ] **Step 5: Rode e veja passar** — `npx playwright test --project=visual-empresa tests/visual-empresa/arrastar-na-lista.spec.ts`
- [ ] **Step 6: Commit** — `git commit -m "feat(empresa): arrastar pessoa entre setores na Lista"`

---

### Task 7: Portão completo e fecho da fase

**Files:**
- Modify: `docs/ROADMAP-EMPRESA.md`
- Modify: `RETOMAR-AQUI.md`

- [ ] **Step 1: A suíte inteira, PROJETO POR PROJETO**

```bash
cd app && npx playwright test --project=unit
cd app && npx playwright test --project=visual-empresa
cd app && npx playwright test --project=visual
cd app && npm run lint
cd app && npm run build
```

Um por vez, nunca em paralelo, nunca com `| tail`. Anote os números de cada um. A linha de base antes desta fase: `unit` **775**, `visual-empresa` **395**, `visual` **217 + 2 skipped**.

- [ ] **Step 2: Procure teste órfão**

O portão enxuto não enxerga o que ninguém nomeia — três levas de teste órfão apareceram no A3a, cada uma achada só ao rodar mais que a anterior. Rode a suíte completa (acima) e, se algum spec que você não tocou ficar vermelho, ele é o achado: conserte antes de publicar.

- [ ] **Step 3: Registre no roadmap**

Na PARTE 2 do `docs/ROADMAP-EMPRESA.md`, seção nova no topo, com: os números medidos, o link do canvas, a decisão do dono de 29/08 (celular vira dívida), e o que o protótipo mudou no desenho da recusa. Na PARTE 3, mova o A3b para publicado e acrescente às dívidas: **mover no toque** (adiada em 29/08, com o quadro `Toque` do canvas como desenho pronto).

- [ ] **Step 4: Atualize o `RETOMAR-AQUI.md`** — a Fase A fecha; a fila passa a ser Fase B (DRE) e Fase C (Análises).

- [ ] **Step 5: Commit e publicação**

```bash
git add -A
git commit -m "docs: A3b fechado -- arrastar pessoas na Hierarquia"
git push origin HEAD:master
```

Merge e push estão autorizados de forma permanente desde 28/08. A disciplina que fica: publicar só fase fechada e medida, com a suíte rodada projeto por projeto.
