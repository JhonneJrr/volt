# Recolher e expandir blocos — Volt Empresa, fase 1 (a tela de Contas)

**Worktree:** `contas`, branch `worktree-contas`, de `e954eb3` (tudo publicado)
· **Migrations:** **nenhuma.** Este trabalho **não toca o backend**: nem tabela,
nem função, nem policy, nem verbo. `lib/` continua sendo a única porta, e nada
aqui a atravessa.

Fase 1 cobre **o componente, o hook e a tela de Contas**. A fase 2 — as demais
telas da Empresa — está nomeada em §12 e **não** tem plano escrito ainda.

---

## 1. O problema, na frase do dono

> *"quase nada no app possui a possibilidade de expandir e retrair, e isso acaba
> tomando muito espaço da tela, vamos aplicar isso"*

A tela de Contas é o caso extremo e por isso é a primeira: ela empilha **sete
seções de dados** (posição de caixa, cadastro de contas, cartão de crédito, a
pagar e a receber, conciliação bancária, extrato por conta e fluxo de caixa) num
scroll só. Em 1280×800 o terceiro bloco já começa abaixo da dobra — foi por isso
que a T23 da fase Contas precisou inventar rolagem por âncora para o deep link
aterrissar na lista certa (`ContasPage.tsx`, `useRolarAteAncora`). Quem usa a
tela para uma coisa rola por cima de seis que não quer.

**O objetivo:** cada bloco recolhe e expande, a tela lembra o que a pessoa
deixou, e **bloco recolhido continua dizendo o número que importa**.

## 2. Alcance

**Dentro:**

- Um componente compartilhado `Recolhivel` em `app/src/components/ui/`, com o
  estado guardado por tela e por bloco.
- A tela `/empresa/contas` inteira: as sete seções, cada uma com resumo próprio.
- O controle "Recolher tudo / Expandir tudo" da tela de Contas.
- A rolagem por âncora abrindo o bloco de destino antes de rolar.

**Fora:**

- 🔴 **O app Pessoal**, por decisão anterior do dono, mantida. Nenhum arquivo de
  `features/gastos`, `features/carteira`, `features/consultor` ou
  `features/ajustes` é tocado. ⚠️ `AddContaDialog` e `ExcluirDialog`, que a
  `ContasPage` usa, **são compartilhados com o Pessoal** e ficam **intocados**.
- **As demais telas da Empresa** — são a fase 2 (§12).
- Qualquer mudança de backend, de consulta ou de agregação.
- Qualquer mudança nos números, nos textos de erro/vazio ou na ordem dos blocos.

## 3. O desenho aprovado (decidido pelo dono — **não reabrir**)

| # | Decisão | Onde ela vira contrato |
|---|---|---|
| 1 | Componente compartilhado `Recolhivel` em `components/ui/`, mais um hook de estado por tela e bloco. **Nada de `<details>` nativo**; nada de repetir código por tela | §5, §6 |
| 2 | Bloco recolhido mostra **título + resumo de uma linha**, vindo dos **mesmos dados do bloco** — nunca de uma soma nova no navegador. Carregando e erro **dizem isso** e nunca mostram R$ 0 | §7, §8 |
| 3 | Botão de seta no cabeçalho: Enter e Espaço, `aria-expanded`, `aria-controls`, região rotulada, foco visível, `prefers-reduced-motion` respeitado | §6.2, §6.3 |
| 4 | Memória no `localStorage`, **chave por tela e por bloco**, com try/catch, no mesmo padrão de `features/empresa/navEmpresaEstado.ts` | §5 |
| 5 | Link com âncora para um bloco recolhido **abre o bloco antes de rolar**, e o foco vai ao cabeçalho | §9 |
| 6 | O conteúdo recolhido continua **MONTADO**, só escondido | §6.4 |
| 7 | `ContasPage` ganha um controle "Recolher tudo / Expandir tudo" | §10 |
| 8 | Fase 1 = componente + hook + tela de Contas; fase 2 = as demais telas | §2, §12 |

**Estado inicial, decidido pelo dono:** lembrar o que a pessoa deixou, **por
tela e por bloco, neste navegador**; na primeira visita **tudo abre**.

## 4. 🔴 O achado que o código impõe ao desenho: são SETE, não seis

O desenho fala em **seis blocos** (posição, contas e cartão, títulos,
conciliação, extrato, fluxo) — e esses seis são as **âncoras de rolagem**, o
array `BLOCOS` de `ContasPage.tsx` e os seis `href="#bloco-*"` do índice.

**Mas a âncora `#bloco-contas` empilha DUAS seções, cada uma com cabeçalho
próprio** (medido):

| Âncora | `data-bloco` | `id` do `<h2>` | `titulo` literal |
|---|---|---|---|
| `bloco-posicao` | `posicao` | `t-posicao` | Posição de caixa |
| `bloco-contas` | `contas` | `t-contas` | **Contas e cartão** |
| `bloco-contas` | `cartao` | `t-cartao` | **Cartão de crédito** |
| `bloco-titulos` | `titulos` | `t-titulos` | A pagar e a receber |
| `bloco-conciliacao` | `conciliacao` | `t-conciliacao` | Conciliação bancária |
| `bloco-extrato` | `extrato` | `t-extrato` | Extrato por conta |
| `bloco-fluxo` | `fluxo` | `t-fluxo` | Fluxo de caixa |

**A resolução:** a unidade que recolhe é a **seção com cabeçalho próprio** — são
**sete**, dentro das seis âncoras. As três alternativas foram descartadas com
motivo:

- *pôr uma seta só na âncora `#bloco-contas`* exigiria **inventar um oitavo
  cabeçalho** ("Contas e cartão") acima de dois que já existem, e enterraria
  `t-contas`/`t-cartao` um nível abaixo;
- *esconder o `<h2>` do cartão junto com o corpo do cadastro* daria um bloco
  recolhido cujo resumo mistura cadastro e fatura;
- *mover os cabeçalhos para dentro da `ContasPage`* quebraria
  `[data-bloco="posicao"] h2` (`contas-tela-unica.spec.ts`) e o
  `aria-labelledby` de cada `<section>`.

⚠️ **Isto não reabre o desenho** — o dono aprovou "um recolhível por bloco com
título e resumo", e cada uma das sete seções tem título próprio. Fica
**registrado como dívida** (a próxima livre do `docs/ROADMAP-EMPRESA.md` é a
**258**) para ele confirmar ou mandar fundir as duas seções de `#bloco-contas`
numa só.

## 5. A memória: a API do estado

Arquivo novo: **`app/src/components/ui/recolhivelEstado.ts`** — puro, sem React
e sem DOM além do `localStorage`, exatamente como `navEmpresaEstado.ts`, para
ser provável em Node.

```ts
/** O prefixo do padrão da casa: `volt.espacoAtivo`, `volt.onboarding`,
 *  `volt.nav.empresa.recolhida`. */
export const PREFIXO_BLOCO_RECOLHIDO = 'volt.blocos';

/** `volt.blocos.<tela>.<bloco>` — a chave POR TELA E POR BLOCO (desenho §3.4). */
export function chaveDeBloco(tela: string, bloco: string): string;

/** Sem valor guardado — ou com valor ilegível — o bloco nasce ABERTO. */
export function lerBlocoRecolhido(tela: string, bloco: string): boolean;

export function gravarBlocoRecolhido(tela: string, bloco: string, recolhido: boolean): void;

/** O resumo de uma linha, nos três estados que ele pode ter. */
export type ResumoDeBloco =
  | { estado: 'carregando' }
  | { estado: 'erro' }
  | { estado: 'pronto'; texto: string };
```

**Por que try/catch em tudo:** é a mesma razão medida em `navEmpresaEstado.ts` —
em Safari com navegação privada o **acessor** `localStorage` lança
`SecurityError` antes de qualquer `getItem`, e um throw durante o render da
`ContasPage` derruba a tela inteira por causa de uma preferência cosmética.
Falhar em silêncio para **aberto** é a degradação certa.

**Por que `'1'`/`'0'` e não JSON:** é o formato de `lerNavRecolhida`, e valor
ilegível cair em "aberto" é a regra do dono ("na primeira visita tudo abre")
aplicada também ao lixo.

**Por que uma chave por bloco e não uma lista por tela:** o dono escreveu
"chave por tela e bloco". Uma chave por bloco também faz um bloco que deixou de
existir simplesmente sumir da memória, sem migração de formato.

### 5.1 O hook

Arquivo novo: **`app/src/components/ui/useBlocosRecolhidos.ts`**.

```ts
/** Assina o estado de UM bloco. Re-renderiza quando ele muda — inclusive
 *  quando quem mudou foi o "Recolher tudo". */
export function useBlocoRecolhido(tela: string, bloco: string): {
  recolhido: boolean;
  alternar: () => void;
};

/** Abre um bloco de fora do React (a rolagem por âncora, §9). Idempotente:
 *  bloco já aberto não avisa ninguém e não grava nada. */
export function expandirBloco(tela: string, bloco: string): void;

/** Grava N blocos de uma vez e avisa os ouvintes UMA vez só (§10). */
export function recolherTodos(tela: string, blocos: readonly string[], recolhido: boolean): void;

/** O controle "Recolher tudo / Expandir tudo" (§10). */
export function useControleDeBlocos(tela: string, blocos: readonly string[]): {
  todosRecolhidos: boolean;
  alternarTudo: () => void;
};
```

🔴 **Por que não `useState` por bloco:** "Recolher tudo" e a âncora mudam o
estado de **fora** do componente que o desenha. Sem uma fonte única, o botão
gravaria no `localStorage` e a seta continuaria apontando para o lado errado
até um reload. O hook usa `useSyncExternalStore` sobre um conjunto de ouvintes
no módulo; o `getSnapshot` devolve um **booleano** (primitivo), então não há o
laço infinito clássico de snapshot que devolve objeto novo a cada chamada.

## 6. A API do componente

Arquivo novo: **`app/src/components/ui/Recolhivel.tsx`**, exportado por
`app/src/components/ui/index.ts` junto com `ResumoDeBloco`.

```tsx
export interface RecolhivelProps {
  /** A tela — a primeira metade da chave de memória. Ex.: 'contas'. */
  tela: string;
  /** O bloco — a segunda metade. Ex.: 'posicao'. É também o sufixo do `id`
   *  da região (`regiao-contas-posicao`), então tem de ser único na tela. */
  bloco: string;
  /** O `id` do <h2> que JÁ nomeia a seção (`t-posicao`, `t-titulos`, …).
   *  O botão o usa em `aria-labelledby` para se anunciar com o nome do bloco. */
  idDoCabecalho: string;
  /** O cabeçalho pronto — normalmente um <CabecalhoDeBloco>. Fica SEMPRE
   *  visível, recolhido ou não. */
  cabecalho: ReactNode;
  /** O resumo de uma linha, mostrado SÓ quando recolhido. */
  resumo: ResumoDeBloco;
  /** O corpo do bloco. Continua montado quando recolhido (§6.4). */
  children: ReactNode;
}

export function Recolhivel(props: RecolhivelProps): ReactElement;
```

### 6.1 A forma no DOM

`Recolhivel` devolve um **fragmento**, não um wrapper: a `<section
data-bloco="…" className="flex flex-col gap-3">` de cada bloco continua sendo o
pai direto, com o mesmo `gap`, e nenhum teste de largura ou de posição vê uma
caixa nova.

```
<section data-bloco="posicao" aria-labelledby="t-posicao" class="flex flex-col gap-3">
  <div class="flex items-start gap-2">           ← a linha do cabeçalho
    <button type="button" aria-expanded aria-controls="regiao-contas-posicao"
            aria-labelledby="t-posicao" data-recolher="posicao"> ⌄ </button>
    <div class="min-w-0 flex-1">
      <CabecalhoDeBloco id="t-posicao" … />      ← o <h2> continua aqui dentro
      <p data-resumo="posicao">…</p>             ← só quando recolhido
    </div>
  </div>
  <div id="regiao-contas-posicao" hidden={recolhido}      ← o painel
       class="flex flex-col gap-3 [&[hidden]]:hidden">   ← a trava de §6.4
    {children}
  </div>
</section>
```

⚠️ `[data-bloco="posicao"] h2` continua casando, `#t-posicao` continua dentro da
seção, `data-legenda` e `RotuloDeMicroprocesso` não se mexem.

### 6.2 Acessibilidade — o padrão é Disclosure, não Region

O botão leva `aria-expanded` e `aria-controls`; o painel é um `<div>` com `id`.
🔴 **O painel NÃO ganha `role="region"` nem `aria-labelledby`**: a
`<section data-bloco="…" aria-labelledby="t-…">` que já existe **é** a região
rotulada, e duplicar o rótulo faria o leitor de tela anunciar o mesmo nome duas
vezes, aninhado. O requisito "região rotulada" do desenho já está satisfeito
pelo que a fase Contas construiu.

- **Botão nativo `<button type="button">`** — Enter e Espaço vêm de graça, e é
  a razão de o desenho proibir `<div role="button">`.
- 🔴 **`<details>`/`<summary>` estão proibidos pelo desenho**, e há motivo
  técnico: `<summary>` não aceita botão dentro, e três dos sete cabeçalhos
  carregam `acoes` (`Transferir entre contas`, `Nova conta`).
- **Foco visível:** `focus-visible:outline-2 focus-visible:outline-offset-2
  focus-visible:outline-accent`, o mesmo do `IndiceDeBlocos` e do `Button`.
- **Nome acessível:** `aria-labelledby={idDoCabecalho}` — o botão se anuncia
  "Posição de caixa, botão, expandido". Sem isso ele seria sete botões chamados
  "expandir".
- **jsx-a11y com zero avisos** é o padrão do projeto desde a Fase 22.

### 6.3 Movimento reduzido

Como o painel some por `display: none`, **não existe animação de altura** — não
há o que reduzir ali. O único movimento é a **rotação da seta**, e ela leva
`motion-reduce:transition-none`, o mesmo idioma que `IndiceDeBlocos` já usa.

A rolagem por âncora (§9) **mantém** o que a T23 mediu:
`prefers-reduced-motion: reduce` → `behavior: 'auto'` (salto seco); sem ele,
`'smooth'`. `contas-tela-unica.spec.ts` prova os dois sentidos e **não pode
afrouxar**.

### 6.4 🔴 Montado e escondido — e a armadilha do `hidden`

O corpo **não desmonta**: as consultas do React Query seguem vivas (é de onde o
resumo tira o número), o filtro que a pessoa digitou no extrato continua lá, e
a sub-aba `?aba=` do bloco de títulos não se perde.

⚠️ **O que se supunha, e o que se MEDIU.** O atributo `hidden` do HTML vale,
em teoria, por uma regra de agente de usuário (`[hidden] { display: none }`) com
especificidade **de elemento**, e qualquer classe de `display` no mesmo
elemento (`flex`, `block`, `grid`) a venceria — com `cn()` sem tailwind-merge,
é a mesma família do `hidden sm:inline-flex` da Fase 22. **Isso NÃO vale nesta
pilha:** o preflight do Tailwind 4.3.2 que o app carrega
(`node_modules/tailwindcss/preflight.css:391-393`) reescreve a regra como
`[hidden]:where(:not([hidden='until-found'])) { display: none !important }`, e
por isso o atributo `hidden` **ganha** de `.flex` mesmo sem nenhuma variante
(medido na T2: a sonda que remove `[&[hidden]]:hidden` segue **verde**). O caso
do `<Button>` da Fase 22 é outro — ali `hidden` é a **classe** utilitária, não o
atributo.

**A trava, mantida como cinto e suspensório:** o painel leva
`className="flex flex-col gap-3 [&[hidden]]:hidden"`, que sustenta o
comportamento se o preflight mudar ou se o componente for usado fora dele. E a
asserção de browser mede o **`display` computado**, não a presença do atributo
— é o que fica vermelho quando o painel deixa de esconder (sonda: `hidden={false}`
dá `Expected: "none"` / `Received: "flex"`).

**O efeito colateral que se ganha de graça:** `display: none` tira o conteúdo
da ordem do Tab e da árvore de acessibilidade. Nenhum campo do bloco recolhido
é alcançável por teclado — que é o comportamento certo, e o motivo de **não**
usar altura zero com `overflow: hidden`, onde o foco entra num conteúdo que
ninguém vê e a página rola sozinha para um lugar invisível.

## 7. O resumo de uma linha

Arquivo novo:
**`app/src/features/empresa/components/financeiro/resumosDeBloco.ts`** — sete
funções **puras**, sem React, que recebem valores simples e devolvem
`ResumoDeBloco`. Puras de propósito: o resumo é a única regra nova com
aritmética, e ela se prova em Node, sem browser.

🔴 **A regra dura: o resumo sai dos MESMOS dados que o bloco já tem em mãos.**
Nunca uma consulta nova, nunca uma soma nova sobre linhas cruas.

| Bloco | Resumo pronto | De onde sai, literalmente |
|---|---|---|
| `posicao` | `Consolidado R$ X · a realizar R$ Y` | `efetivadoCent` e `aRealizarCent`, que `PosicaoDeCaixa` **já calcula e já mostra** |
| `contas` | `N contas ativas · M arquivadas` | a prop `contas: Conta[]`, filtrada por `arquivada` — contagem, sem dinheiro (o saldo mora no bloco 1, ruling R1). ⚠️ Lista **vazia** sem erro é tratada como **falha** (`não consegui apurar agora`), porque o corpo aberto diz "Não consegui carregar suas contas": toda empresa nasce com o "Caixa" |
| `cartao` | `N cartões · M com fatura em aberto` | `cartoes` (os ativos que o corpo desenha) e **os cartões com fatura em aberto pela MESMA função que escolhe a fatura de cada cartão** (`faturaAPagar`, em `faturasDoCartao.ts`): `M` conta **cartões**, não faturas — duas em aberto no mesmo cartão valem 1, e a de cartão arquivado não entra |
| `titulos` | `N títulos · a pagar R$ X · a receber R$ Y` | `totalAPagar` e `totalAReceber` (`somaDosBaldes`), e **`quantidade` das faixas do banco** |
| `conciliacao` | `Conta X · conciliação aberta em DD/MM` (ou `nenhuma conciliação aberta`) | `nomeDaConta` e `aberta.data_referencia` |
| `extrato` | `Conta X · N movimentos · saldo final R$ Y` | `movimentos.length` — os movimentos do **PERÍODO**, os mesmos do "Movimentos: 3 de **12**" do corpo aberto — e `saldoFinal.data`. ⚠️ **Não** `visiveisMovimentos.length`: esse é filtrado pela busca digitada e pela situação, e o resumo diria "nenhum movimento no período" com o extrato cheio (o saldo final ao lado é o do período inteiro). Se alguma das duas fontes (baixas, lançamentos diretos) bateu o teto de 1.000 linhas do PostgREST, o resumo **não afirma número**: `Conta X · movimentos incompletos (parou no limite de 1.000 linhas) · saldo final R$ Y` |
| `fluxo` | `13 semanas · negativo a partir de DD/MM` (ou `positivo nas 13 semanas`) | `semanas.length` e `leitura.primeiraNegativa` |

🔴 **A armadilha do bloco de títulos, e ela já custou caro nesta base.** A
contagem **tem de sair de `faixa.quantidade`**, que o banco apurou
(`titulos_por_faixa`), e **nunca** de `titulosAPagar.data.length`: a view
`titulos_em_aberto` passa pelo PostgREST com `max_rows: 1000`, e
🔴 **`.limit(N)` não vence o `db-max-rows`** — o servidor aplica o menor dos
dois. Uma empresa com 1.200 títulos veria "1.000 títulos" no resumo, calado. É
a mesma armadilha que a fase Contas registrou em `data-faixa-parcial`.

⚠️ **O bloco do cartão não leva dinheiro no resumo, e isso é decisão medida:**
`CartaoDeCredito` **não tem** total consolidado de faturas — só a fatura mais
antiga em aberto de cada cartão. Somar `fatura_de_cartao` no navegador para
inventar esse total seria exatamente a soma nova que o desenho proíbe, e cairia
no mesmo teto de 1.000 linhas. Um total consolidado real exige agregação no
banco, e isso é fase 2 ou Escala 1 — **dívida 259**.

## 8. Os estados do resumo

```ts
{ estado: 'carregando' }  →  "apurando…"
{ estado: 'erro' }        →  "não consegui apurar agora"
{ estado: 'pronto', texto }
```

🔴 **A razão de o tipo ser uma união e não `string`:** enquanto a consulta
carrega, `efetivadoCent` é `0`, `totalAPagar` é `null` e `semanas` é
`undefined`. Um resumo montado por concatenação mostraria **"Consolidado R$
0,00"** para uma empresa com oito mil reais em caixa — e a pessoa veria isso
justamente no momento em que o bloco está recolhido e ela **não tem como
conferir**. O compilador é quem impede: em `carregando` e `erro` não existe
campo `texto` para preencher.

**Vazio** é um caso **pronto**, com a frase do próprio bloco resumida (`nenhuma
conta na apuração`, `nenhum movimento no período`) — vazio é informação, não
ausência de informação.

**As duas frases fixas** (`apurando…`, `não consegui apurar agora`) moram no
`Recolhivel`, não nas sete funções: são a mesma promessa em sete lugares, e o
vocabulário minúsculo em `font-dado` é o da `legenda` do `CabecalhoDeBloco`.

**O resumo é `<p data-resumo="<bloco>">`** — asserção por `data-*`, nunca por
classe, que é a regra do projeto porque `cn()` não mescla.

🔴 **O papel ARIA acompanha o estado** (rodada de conserto): recolhido, o corpo
fica em `display: none` e o `role="alert"` dele sai da árvore de
acessibilidade — sem papel na linha de resumo, o erro ficaria **mudo** para o
leitor de tela justamente com o bloco fechado. `erro` → `role="alert"`;
`carregando` → `role="status"` (educado, sem interromper); `pronto` → sem papel,
é dado. Testes por `role`, com a seta como âncora positiva.

🔴 **`erro` e `carregando` de cada resumo são o OU de TODAS as consultas de que
ele sai**, não de uma só. Com só uma olhada, o cartão diria "0 com fatura em
aberto" com as faturas ainda carregando, e a conciliação "nenhuma conciliação
aberta" com as conciliações ainda carregando. Há um teste de tela por consulta,
em "pendente" e em "falhando", nas sete seções.

## 9. A âncora que abre o bloco

Hoje `useRolarAteAncora` (`ContasPage.tsx`) faz, quando a geometria assenta:
acha `document.getElementById(hash)`, confere `data-ancora-de-bloco`, rola com
`behavior` conforme `prefers-reduced-motion`, e leva o foco ao
`h2[tabindex="-1"]` do bloco. Os quatro deep links antigos e a Agenda do Painel
chegam por aí (`destinoDeTitulo`, `#bloco-titulos`).

**O que muda:** antes de rolar, a página **abre todos os recolhíveis daquela
âncora**.

🔴 O mapa mora em `blocosDeContas.ts`, arquivo novo. **O array `BLOCOS` NÃO se
muda de lugar:** `rede-da-absorcao.spec.ts` lê `ContasPage.tsx` como texto e
exige a linha `{ id: ANCORA_DOS_TITULOS, rotulo:` lá dentro. Por isso a chave do
mapa é `string`, e não o `IdDoBloco` local da página — quem prende os dois é um
teste em Node que lê a fonte da `ContasPage` e compara as seis âncoras.

```ts
/** `blocosDeContas.ts` — a mesma moradia que `contas-tela-unica.spec.ts` prova. */
export const RECOLHIVEIS_POR_ANCORA: Record<string, readonly BlocoDeContas[]> = {
  'bloco-posicao':     ['posicao'],
  'bloco-contas':      ['contas', 'cartao'],
  'bloco-titulos':     ['titulos'],
  'bloco-conciliacao': ['conciliacao'],
  'bloco-extrato':     ['extrato'],
  'bloco-fluxo':       ['fluxo'],
};
```

A ordem passa a ser: **marcar a chegada como tratada → expandir → esperar o
quadro seguinte (`requestAnimationFrame` duplo; a expansão só muda a altura
depois do commit e do paint) → `scrollIntoView` → focar o `<h2>`**.

🔴 **Por que esperar um quadro:** rolar antes de o painel voltar a ocupar espaço
deixaria a pessoa no lugar onde o bloco *estava* enquanto todos acima estavam
recolhidos. É a mesma razão pela qual a T23 já espera `geometriaPronta` antes de
rolar — só que agora a geometria também depende do estado recolhido.

🔴 **Marcar `chegadaTratada` ANTES do quadro assíncrono**, e não depois: o
`useEffect` roda de novo quando o `useSyncExternalStore` avisa a expansão, e sem
a marca antecipada haveria um segundo `scrollIntoView`.
`contas-tela-unica.spec.ts` espiona `Element.prototype.scrollIntoView` e exige
**exatamente uma** chamada para `#bloco-titulos` — esse teste é o que pega isso,
e **não pode afrouxar**.

**O foco continua indo ao `<h2 tabindex="-1">`**, não ao botão de seta: é o que
`esperarNaLista` afere (`await expect(cabecalho).toBeFocused()`), e é o
comportamento certo — o leitor de tela anuncia onde a pessoa caiu, não uma ação
disponível.

## 10. Recolher tudo / Expandir tudo

Um controle único na `ContasPage`, ao lado do `IndiceDeBlocos`, cujo rótulo
vira conforme o estado:

- pelo menos um aberto → **"Recolher tudo"**, e o clique recolhe os sete;
- todos recolhidos → **"Expandir tudo"**, e o clique abre os sete.

Um só botão, e não dois: com dois, um deles está sempre sem efeito, e o desenho
do dono fala em *um* controle. O rótulo é o estado.

**A decisão visual** — onde o controle fica em relação ao índice, qual variante
de `Button`, se leva ícone — **será tomada com `impeccable`** (§11).

## 11. 🔴 As decisões visuais vão para `impeccable`

`impeccable` é a **única** skill de interface deste projeto — ordem do dono de
04/09, registrada em `docs/HARNESS.md` §11. `frontend-design` e `taste-skill`
estão **banidas**, inclusive como segunda opinião.

**O que fica em aberto para ela decidir, e as restrições que já não se negociam:**

| Decisão | Restrição que a limita |
|---|---|
| Tamanho, peso e direção da seta (⌄ apontando para baixo aberto? para a direita recolhido?) | Ícone do `lucide-react` importado direto, como `AppShellEmpresa` e `CategoriasDoSetor` fazem — **`Icone`/`MAPA_ICONES` é o registro de ícone de DADO do usuário**, não de cromo de interface |
| Alvo do botão e espaçamento até o `<h2>` | ⚠️ **44px de altura mínima**, medido por `boundingBox`. `contas-tela-unica.spec.ts` já exige isso dos links do índice e dos botões do cadastro |
| Densidade da linha recolhida (o cabeçalho continua com `RotuloDeMicroprocesso` embaixo?) | O `RotuloDeMicroprocesso` e a `data-legenda` **não saem** — `cabecalhos-empresa.spec.ts` e `contraste-tokens.spec.ts` os vigiam |
| Tipografia e cor do resumo | Só tokens existentes (`text-text-secondary`, `text-text-muted`, `font-dado`, `num`). **Nenhuma paleta nova**, nenhum valor hex solto — `paleta.spec.ts` e `contraste-tokens.spec.ts` medem contraste AA |
| Posição e variante do controle "Recolher tudo" | Tem de caber em **360px** sem empurrar a página para o lado: `contas-tela-unica.spec.ts` mede `getBoundingClientRect().right <= 361` e `scrollWidth - clientWidth <= 1` em quatro blocos |
| Transição da seta | `motion-reduce:transition-none`, `duration-[var(--duration-fast)]`, `ease-glass` — o vocabulário do `IndiceDeBlocos` |

**Nenhum valor solto entra nesta spec.** O que está escrito acima é restrição
medida; o resto é da `impeccable`.

## 12. A fase 2 (fora deste plano)

Aplicar `Recolhivel` às demais telas da Empresa, **uma por vez**: Painel, DRE,
Lançamentos, Faturamento, Fiscal, Hierarquia e as outras. O plano da fase 2 será
escrito depois, quando a fase 1 estiver fechada.

Duas coisas que a fase 1 já deixa prontas para ela: o componente é genérico
(recebe `cabecalho` como nó, então não depende do `CabecalhoDeBloco` do
Financeiro), e a chave `volt.blocos.<tela>.<bloco>` já tem a tela no nome.

## 13. 🔴 O que NÃO pode quebrar

Isto é o contrato com a fase Contas, fechada e publicada em 17/09. Cada linha
abaixo tem um teste vivo atrás dela.

| Invariante | Quem prova |
|---|---|
| A **ordem** das seis âncoras: `posicao, contas, titulos, conciliacao, extrato, fluxo` | `contas-tela-unica.spec.ts`, `contas-fumaca.spec.ts` |
| `data-ancora-de-bloco` nos seis `<div id="bloco-*">`, e os `href` do índice na mesma ordem | `contas-tela-unica.spec.ts` |
| Os sete `data-bloco` (`posicao, contas, cartao, titulos, conciliacao, extrato, fluxo`), **uma vez cada**, na âncora certa | `contas-tela-unica.spec.ts`, `contas-fumaca.spec.ts` |
| Os `data-testid` do bloco de títulos: `pendencias-total-a-pagar`, `pendencias-total-a-receber`, `pendencias-total-liquido`, `total-a-pagar`, `total-a-receber`, `total-a-conferir` | `aging-pendencias.spec.ts`, `eixo-saida-entrada.spec.ts` |
| Todo o vocabulário `data-*` dos blocos: `data-valor`, `data-carimbo`, `data-saldo-livro`, `data-amarracao`, `data-placar`, `data-sugestao`, `data-semana`, `data-virada`, `data-linha-extrato`, `data-saldo-anterior`/`-final`, `data-faixa-parcial`, `data-conta`, `data-cartao` | os cinco `contas-*.spec.ts` |
| O tripwire **`rede-da-absorcao.spec.ts`**: `PendenciasPage.tsx` continua fora, `ContasPage` continua na pasta e no router, a âncora de `destinoDeTitulo` continua sendo um `id` que a `ContasPage` de fato desenha | `rede-da-absorcao.spec.ts` |
| O tripwire **`guarda-de-periodo-fechado.spec.ts`**: nenhum arquivo de `features/empresa` importa hook de mutação de dinheiro nem o CRUD genérico de transação | `guarda-de-periodo-fechado.spec.ts` |
| O tripwire **`cabecalhos-empresa.spec.ts`**: a varredura da pasta `pages/` continua achando ≥ 8 arquivos, e nenhum subtítulo removido volta | `cabecalhos-empresa.spec.ts` |
| A rolagem por âncora: **uma** `scrollIntoView` por chegada, `auto` com reduced-motion e `smooth` sem ele, foco no `<h2>`, e **sem hash a página abre no topo** | `contas-tela-unica.spec.ts` |
| Os quatro deep links antigos, `?aba=`, `?baixa=`, `?transferencia=`, `?pagarFatura=` | `contas-tela-unica.spec.ts`, `contas-dialogos.spec.ts` |
| Nenhum número muda, nenhuma frase de erro ou vazio muda, `.led-wip` continua com contagem 0 | `contas-fumaca.spec.ts`, `contas-blocos-*.spec.ts` |
| 360px: nada transborda, alvos de 44px | `contas-tela-unica.spec.ts`, `contas-blocos-4-5-6.spec.ts` |

## 14. Riscos — os que aparecem lendo o código

| # | Risco | Por que ele morde | O que a fase faz |
|---|---|---|---|
| R1 | ⚠️ **`hidden` perdendo para a classe de `display`** — **medido FALSO nesta pilha** | Em teoria `[hidden]{display:none}` é regra de elemento e `.flex` ganharia; mas o preflight do Tailwind 4.3.2 (`preflight.css:391-393`) a reescreve com `!important`, e o atributo ganha | §6.4: a variante `[&[hidden]]:hidden` fica como cinto e suspensório, **e** a asserção mede o `display` computado, não a presença do atributo |
| R2 | 🔴 **Resumo contando linha truncada** | `titulos_em_aberto` passa pelo PostgREST com `max_rows: 1000`, e `.limit()` não vence isso. `titulosAPagar.data.length` mentiria calado | §7: a contagem sai de `faixa.quantidade`, apurada no banco |
| R3 | 🔴 **Resumo mostrando R$ 0 enquanto carrega** | `efetivadoCent` nasce `0`; `totalAPagar` nasce `null`; concatenação mostraria "R$ 0,00" com o bloco recolhido | §8: união discriminada — em `carregando`/`erro` **não existe** campo de texto para preencher |
| R4 | 🔴 **Âncora para bloco recolhido** | Sem abrir antes, `scrollIntoView` leva a pessoa a um cabeçalho e um vazio; `destinoDeTitulo`, a Agenda do Painel e os quatro redirects antigos passam por aí | §9: expandir → um quadro → rolar → focar |
| R5 | 🔴 **Segunda rolagem** | O `useEffect` roda de novo quando o store avisa a expansão; `contas-tela-unica.spec.ts` exige **uma** chamada | §9: marcar `chegadaTratada` **antes** do quadro assíncrono |
| R6 | 🔴 **Foco preso num bloco recolhido** | Se o painel escondesse por altura zero, `Tab` entraria em campos invisíveis e a página rolaria sozinha. Pior: a pessoa recolhe o bloco **com o foco lá dentro** | `display: none` tira da ordem do Tab; e a asserção prova que um campo do bloco recolhido **não** é alcançável — com âncora positiva provando que ele É alcançável aberto |
| R7 | ⚠️ **O índice de blocos e o mapa de recolhíveis divergirem** | `BLOCOS` tem 6 entradas e os recolhíveis são 7, e eles moram em arquivos diferentes (o `BLOCOS` **não pode** sair da `ContasPage`, §9). Um bloco novo entrando só num dos dois deixa a âncora sem abrir nada, **calado** | Um teste em Node lê a fonte da `ContasPage`, extrai as seis âncoras e afere que são exatamente as chaves de `RECOLHIVEIS_POR_ANCORA`; e que os sete valores achatados são os sete `data-bloco` que os componentes desenham |
| R8 | ⚠️ **Teste que mede posição virando refém do `localStorage`** | `contas-tela-unica.spec.ts` afere `[data-bloco="posicao"] h2` **fora** da viewport depois do deep link. Com blocos recolhidos a página encolhe e ele voltaria para dentro | Contexto de browser do Playwright nasce com storage limpo → tudo aberto. **Nenhum teste de posição pode gravar estado recolhido antes de medir**, e o teste novo de memória usa `page.addInitScript` em contexto próprio |
| R9 | ⚠️ **As quatro seções com `return` antecipado** | `PosicaoDeCaixa`, `CadastroDeContas`, `TitulosPorFaixa` e `ExtratoDaConta` devolvem `<section>` diferente em erro/carregando/vazio. Envolver só o ramo feliz faria a seta **sumir** justo quando o resumo diz "apurando…" | Elas passam à forma de **um `return` só com a variável `corpo`**, que `CartaoDeCredito`, `PainelDeConciliacao` e `FluxoDeCaixa` **já usam**. Nenhuma frase muda |
| R10 | ⚠️ **Rótulo duplicado no leitor de tela** | `<section aria-labelledby="t-posicao">` mais um painel `role="region" aria-labelledby="t-posicao"` anuncia o mesmo nome aninhado | §6.2: o painel é Disclosure puro, sem `role` e sem rótulo próprio |
| R11 | ⚠️ **`aria-expanded` e a seta discordando** | Se cada bloco guardasse `useState` próprio, "Recolher tudo" gravaria no `localStorage` e a seta ficaria ao contrário até o reload | §5.1: `useSyncExternalStore` sobre um store de módulo, fonte única |
| R12 | ⚠️ **`localStorage` lançando** | Safari em navegação privada faz o **acessor** lançar, antes de `getItem`. Um throw no render derruba a `ContasPage` | §5: try/catch em tudo, e o teste em Node com um `Storage` que lança em todos os métodos |
| R13 | ⚠️ **360px estourando** | A seta acrescenta largura à linha do cabeçalho, e `contas-tela-unica.spec.ts` mede quatro blocos contra 361px | A linha do cabeçalho é `flex` com `min-w-0 flex-1` no miolo, e o teste de 360px roda no portão de cada tarefa de tela |
| R14 | ⚠️ **Consulta pausando ao recolher** | Se o corpo desmontasse, o React Query descartaria a query e o resumo perderia o número — o desenho proíbe justamente isso | §6.4: montado e escondido. ⚠️ **Estrutural, sem teste próprio:** as consultas de que os resumos saem vivem nos componentes-**pai** de cada seção, acima do `Recolhivel`, então desmontar o corpo não as encosta e um teste "a consulta segue rodando" passaria com ou sem o corpo montado (verde falso, medido: a sonda `recolhido ? null : children` o deixou verde). O que se prova é o **marcador de corpo de cada uma das sete seções** (no DOM e invisível recolhido) e os resumos "apurando…"/"não consegui apurar agora" por consulta |

## 15. Estratégia de teste

**A disciplina do projeto, desde 02/09:** unit nas puras + **um** teste de
browser de fumaça por fase, sem simular ponteiro no de fumaça. O fino o dono
valida à mão. **O portão de fecho não se corta.**

**Em `unit` (Node puro, sem browser)** — onde mora a maior parte:

1. `recolhivelEstado.ts`: sem nada guardado nasce aberto; `'1'` recolhe, `'0'` e
   lixo abrem; a chave é `volt.blocos.<tela>.<bloco>`; `Storage` que **lança**
   não derruba nada e a escrita é silenciosa; `localStorage` **ausente** também
   não. É o molde exato de `nav-empresa-estado.spec.ts`.
2. `resumosDeBloco.ts`: as sete funções, nos quatro estados cada
   (carregando, erro, vazio, pronto). 🔴 **A prova que importa:** carregando e
   erro **não** produzem `R$ 0,00` — e com âncora positiva provando que o mesmo
   argumento, pronto, produz o número certo.
3. `blocosDeContas.ts`: as chaves de `RECOLHIVEIS_POR_ANCORA` são exatamente os
   `id` de `BLOCOS`, e os valores achatados são exatamente os sete `data-bloco`.

**Em `visual-empresa` (Chromium, rede mockada)** — só o que exige DOM de
verdade, um spec novo (`recolhivel-contas.spec.ts`), com `montar` de
`tests/helpers/contasMock.ts`, que registra `bloquearRestNaoMockado` **primeiro**
e entrega `numeric` como **string**:

- os sete botões existem, `aria-expanded="true"`, e `aria-controls` aponta para
  um `id` que existe;
- **teclado:** `Enter` e `Space` no botão focado alternam (teclado é permitido —
  a proibição de 02/09 é de simular **ponteiro** no teste de fumaça);
- recolhido: `display` computado do painel é `none`, o `<h2>` continua visível,
  `[data-resumo]` aparece com o número, e um campo do corpo **não** é
  alcançável (com âncora positiva de que é, aberto);
- **memória:** recolher, recarregar, continuar recolhido; e primeira visita com
  storage limpo abre tudo;
- **âncora:** com `#bloco-titulos` e o bloco recolhido gravado por
  `addInitScript`, o bloco abre, fica na viewport e o foco vai ao `#t-titulos`;
- **Recolher tudo / Expandir tudo**, e o rótulo virando;
- `prefers-reduced-motion: reduce` não muda o desfecho.

**Asserção por `role`, texto ou `data-*` — nunca por classe.** `cn()` não
mescla, e uma asserção de classe passaria verde com o componente visualmente
errado.

**Todo `expect` negativo com âncora positiva.** Os negativos desta fase são
"o painel **não** aparece", "o campo **não** é alcançável", "o resumo **não** diz
R$ 0,00" — cada um precisa provar antes que o cenário montou.

**Rodar um spec por vez**, em foreground, com timeout de 600000, portas 5183 e
5184 livres. ⚠️ Dezenas de falhas de uma vez, ou uma falha que dependa de tempo,
é **contenção antes de ser regressão**: re-rode isolada primeiro.

⚠️ **Os testes não são typecheckados pelo `build`** (dívida 255): `tsconfig.app.json`
inclui só `src`. Erro de tipo em spec só aparece quando o spec roda.
