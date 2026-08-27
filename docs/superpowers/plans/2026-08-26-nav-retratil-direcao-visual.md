# Direção visual da navegação retrátil do Volt Empresa

- **Data:** 2026-08-26
- **Origem:** skill `frontend-design`, invocada como o **portão obrigatório** que
  o spec §4.10 exige antes de tocar na barra
  (`docs/superpowers/specs/2026-08-26-nav-retratil-e-cabecalhos-design.md`)
- **Status:** fechado. As Tarefas 5 e 6 do plano
  (`2026-08-26-nav-retratil-e-cabecalhos.md`) **copiam daqui e não re-decidem**.
- **Tokens consultados:** `app/src/index.css` — `.tema-empresa` (`:201-290`),
  `.dark .tema-empresa` (`:292-360`), `--ease-glass` (`:402`), `--duration-*`
  (`:438-440`), `--radius-pill` (`:389`), bloco `prefers-reduced-motion` (`:706`)

---

## §0 · O que este documento é

O spec fechou o **quê** (três modos, larguras, três grupos, tooltip, véu). Este
documento fecha o **como**, em valores que se copiam: px, ms, nome de token,
classe exata. Onde ele diz um número, esse número é o número — não um ponto de
partida para a implementação re-abrir.

Todo valor aqui saiu de um token que já existe no projeto ou de aritmética sobre
uma medida que o spec fixou. Nada foi inventado, e nenhuma string de classe veio
de template pronto (spec §4.1 — o `cn()` deste projeto é `join(' ')` puro, e a
classe da base vence a que se passa).

---

## §1 · A direção, em uma frase

**A barra é a régua de margem de um livro-caixa, não um painel.**

Quem usa o Volt Empresa passa o dia em tabela de dinheiro — escrituração, DRE,
conciliação. O vocabulário desse mundo é a coluna, o filete que separa blocos, a
régua na margem que marca a linha em que se está. A casca já fala essa língua sem
ter sido nomeada assim: a marca do item ativo é
`box-shadow: inset 3px 0 0 var(--color-accent)` — uma régua de margem, e o único
traço de cor de marca da casca inteira. **Ela não muda**, e a direção inteira foi
construída em volta dela em vez de contra ela.

Consequência prática, e é ela que dá disciplina ao resto: a barra não ganha
enfeite nenhum. Ganha **precisão** — respiro medido, um filete com dois pesos, e
um único movimento memorável.

**Cor.** Não há paleta nova. A direção usa seis valores, todos existentes:

| Papel | Token | Claro | Escuro |
|---|---|---|---|
| Chão da barra | `bg-surface-strong` | `#ffffff` | `#232032` |
| Filete de grupo | `border-border-glass` | `rgb(20 18 31 / 0.07)` | `rgb(255 255 255 / 0.08)` |
| Filete estrutural (cabeçalho/rodapé) | `border-border-glass-strong` | `rgb(20 18 31 / 0.10)` | `rgb(255 255 255 / 0.14)` |
| Item em repouso | `text-text-secondary` | `#5b5770` | `#b7b4cb` |
| Item ativo (texto) | `text-text-primary` | `#14121f` | `#f5f4fa` |
| Régua do ativo | `--color-accent` | `#5b4fe8` | `#8b7fff` |

**Tipografia.** Também não muda: rótulos em `--font-sans` (Inter) a **13px**, o
wordmark em `text-[15px] font-extrabold tracking-[0.13em]`. A escolha de *não*
levar o wordmark para `--font-display` (Space Grotesk, que existe no projeto) é
deliberada — ver §5.3.

---

## §2 · O elemento memorável: a Trilha, e a dobra

A ousadia inteira mora em **um** lugar, e é este: na Trilha, o tooltip **não é um
balão flutuante — é a metade que faltava da linha.**

```
ABERTA (256px)                    TRILHA (48px)          TRILHA + foco/hover
┌────────────────────────┐        ┌────┐                 ┌────┬──────────────┐
│▍[▣] Painel             │        │[▣] │                 │[▣] │              │
│  [▣] Lançamentos       │        │[▣] │                 │[▣] │              │
│  [▣] Pendências        │        │[▣] │                 │▍[▣]│ Lançamentos  │  ← 44px, mesma altura
│  [▣] Contas            │        │[▣] │                 │[▣] │              │     da linha; canto
├────────────────────────┤        ├────┤                 ├────┼──────────────┘     arredondado só à
│  [▣] DRE               │        │[▣] │                 │[▣] │                    direita; sem borda
└────────────────────────┘        └────┘                 └────┴─ x=48px             à esquerda
```

Três coisas fazem a dobra funcionar, e as três são medidas, não adjetivos:

1. **A borda esquerda do painel cai exatamente em x = 48px**, a aresta externa do
   trilho. Sem folga, sem seta, sem `gap`.
2. **O painel tem a mesma altura da linha (44px) e o mesmo chão
   (`bg-surface-strong`)**, e a borda esquerda dele é removida (`border-l-0`).
   Trilho e painel são a mesma cor no ponto em que se encontram: não há costura.
3. **O raio só existe à direita** (`rounded-l-none rounded-r-lg`, 8px). Um retângulo
   com dois cantos arredondados de um lado só lê como *continuação*; com quatro,
   leria como *objeto separado*.

O resultado: recolher a barra não parece esconder os nomes, parece **dobrá-los**.
Passar o foco por um ícone desdobra aquela linha de volta. O modo recolhido deixa
de ser uma versão pior da barra e passa a ser um estado com gesto próprio.

**O que sustenta a ilusão, e por isso é regra:** o trilho **não recebe borda
direita** (§5.10) e **não recebe `overflow-hidden`** (§5.9). Qualquer uma das
duas corta a dobra ao meio.

**O ícone é o ponto fixo.** Em Aberta a linha é `px-3` e o ícone (16px) começa a
12px da aresta esquerda da linha. Na Trilha a linha é `w-10` (40px) com o mesmo
`px-3`: 40 − 12 − 12 = 16px, a largura exata do ícone. **O ícone fica a 12px da
aresta da linha nos dois modos, pela aritmética** — sem `justify-center`, sem
padding condicional, sem redimensionar ícone. Recolher a barra move o ícone
apenas os 12px em que o trilho encolhe o próprio padding, e ele viaja na mesma
curva do trilho.

---

## §3 · As oito decisões

### 3.1 · Largura Aberta — **256px**

`--nav-empresa-largura: 16rem`. Utilitário: `lg:w-[var(--nav-empresa-largura)]`.

A variável é nova e própria da casca de Empresa, declarada **dentro de
`.tema-empresa`**, como o spec §5.1 exige:

```css
.tema-empresa {
  /* Largura do trilho de navegação do Volt Empresa (≥1024px). NÃO é, e nunca
     deve virar, `--mare-faixa-lateral` (`:110` e `:701`) — aquela é a largura
     da sidebar do lado PESSOAL, lida por `Mar.tsx` para recortar o corredor
     das bolhas. Se um dia a barra do Pessoal virar retrátil, aquela variável
     tem de mudar no MESMO commit, senão as bolhas passam a subir por baixo da
     sidebar recolhida. */
  --nav-empresa-largura: 16rem; /* 256px — Aberta */
}

[data-nav-empresa][data-modo='trilha'] {
  --nav-empresa-largura: 3rem; /* 48px — Trilha */
}
```

A variável governa **só o trilho de ≥1024px**. A Gaveta não a usa (§3.3).

**Por que 256 e não o recuo pré-autorizado de 224:** a Trilha *é* a resposta ao
"folgado". Escolher 224px por precaução encolheria o prêmio de recolher (176px em
vez de 208px) e hedgearia justamente a feature que está sendo construída. Além
disso, a régua `inset 3px` precisa de uma faixa larga para ler como régua de
margem; numa faixa estreita ela vira um tique. 224px fica registrado como recuo
disponível se a vistoria do dono pedir — sem mudar mais nada (§5.1).

### 3.2 · Largura da Trilha — **48px de trilho, linha de 40×44px, respiro lateral de 4px confirmado**

| Medida | Valor | Como se escreve |
|---|---|---|
| Trilho | 48px | `--nav-empresa-largura: 3rem` |
| Padding horizontal do trilho | 4px cada lado | `px-1` no `<nav>` (contra `px-4` em Aberta/Gaveta) |
| Linha | 40 × 44px | `w-10 min-h-11` |
| Padding da linha | 12px cada lado | `px-3` — **o mesmo dos três modos** |
| Ícone | 16px | `size={16}` — **o mesmo dos três modos** |

**O respiro de 4px está confirmado**, não ajustado: 4 + 40 + 4 = 48, e ele é o que
faz o contorno de foco caber. `focus-visible:outline-2 focus-visible:outline-offset-2`
desenha 2px de deslocamento + 2px de traço a partir da caixa de 40px, que vive
entre x=4 e x=44 — o contorno ocupa exatamente **x=0 até x=48**, encostando nas
duas arestas do trilho sem vazar. É apertado de propósito: é o que prova que o
foco continua visível no modo mais estreito. **É também a segunda razão pela qual
o trilho não pode ser `overflow-hidden`.**

O ícone **não cresce** na Trilha (§5.6).

### 3.3 · Largura da Gaveta — **288px**

`w-72` (18rem = 288px). Não usa `--nav-empresa-largura`: a Gaveta é sobreposta,
não participa do fluxo, e a largura dela é constante.

**Quem é o painel:** o próprio `<nav data-nav-empresa>`. Não há elemento
intermediário entre ele e os `<a>` — o spec §5.5 exige os itens como **filhos
diretos** do `<nav>`. O véu é **irmão** do `<nav>`, ambos filhos diretos do
mesmo `<div>` de `AppShellEmpresa.tsx`. O `<nav>` em si é `fixed inset-y-0
left-0`, não `absolute`, e carrega `z-50` próprio — **correção de rota da
Tarefa 6** (Fix round 1, Critical 1): um `<nav>` `absolute` sem ancestral
posicionado usa o initial containing block como referência, que rola junto
com o documento; numa página já rolada o painel nascia fora da viewport
visível, atrás do véu (que é `fixed`). `fixed` resolve sem precisar de um
invólucro dedicado — ver `NavEmpresa.tsx` e o relatório da Tarefa 6, seção
"Fix round 1", para o raciocínio completo. **A string exata está em §4** —
esta seção fixa a largura e o gesto, a ficha fixa as classes.

Entra por `transform` (`-translate-x-full` → `translate-x-0`), nunca por
`left`/`inset` (spec §4.8). **Sem `backdrop-blur` no painel:** `bg-surface-strong`
é opaco nos dois temas (`#ffffff` / `#232032`), então o desfoque custaria uma
camada composta para não aparecer. O desfoque fica no véu, onde ele é visível
(§3.8).

O painel usa `px-4` — o mesmo de Aberta —, então a Gaveta é a barra Aberta 32px
mais larga, e não um terceiro desenho.

### 3.4 · Transição de largura — **180ms, `--duration-base`, `ease-glass`**

```
transition-[width,padding] duration-[var(--duration-base)] ease-glass motion-reduce:transition-none
```

- **180ms** = `var(--duration-base)`
- **easing** = `var(--ease-glass)` = `cubic-bezier(0.16, 1, 0.3, 1)`

**Desvio consciente do spec §4.8, que pediu 200ms.** O motivo:

1. **200ms não existe na escala deste projeto.** Os tokens são 120 / 180 / 240
   (`index.css:438-440`), e mais de quinze componentes de `features/empresa/`
   escrevem duração como `duration-[var(--duration-*)]`. Um `duration-200`
   literal seria o único número mágico de movimento da casca — a escala existe
   exatamente para isso não acontecer.
2. **Entre os dois vizinhos da escala, 180ms é o mais perto de 200ms** (−20ms,
   contra +40ms de `--duration-slow`) e o mais adequado: `--duration-slow` está
   documentado no próprio CSS como o balde de "modais, transições de tela",
   coisas que **entram por cima** da página. O trilho não entra por cima de nada;
   ele reflui no lugar. E ele é acionável por teclado em sequência (`Ctrl+B`),
   onde responsividade importa mais que cerimônia.
3. A curva `cubic-bezier(0.16, 1, 0.3, 1)` é fortemente front-loaded — percorre a
   maior parte da distância no primeiro quarto do tempo. Aos 180ms o assentamento
   percebido fica em torno de 90ms. Não há risco de parecer lento.

**`transition-[width,padding]`, não `transition-all`.** O padding do `<nav>` muda
junto (16px → 4px) e precisa viajar na mesma curva, senão os ícones saltam para a
esquerda em t=0 e o trilho os alcança depois. `transition-all` está recusado em
§5.8.

**As outras durações da barra**, todas na escala:

| O quê | Propriedade | Token | ms |
|---|---|---|---|
| Trilho Aberta ↔ Trilha | `width`, `padding` | `--duration-base` | 180 |
| Gaveta entrando/saindo | `transform` | `--duration-slow` | 240 |
| Véu da Gaveta | `opacity` | `--duration-slow` | 240 |
| Tooltip da Trilha | `opacity` | `--duration-fast` | 120 |
| Fundo no hover da linha | `background-color` | `--duration-fast` | 120 |

A Gaveta usa 240ms **de propósito, e isso não contradiz os 180ms do trilho**: ela
é da outra família de movimento — sobreposição com véu, exatamente o balde
documentado de `--duration-slow`, e o mesmo valor que a gaveta irmã desta feature
já usa (`drawer-detalhes-entrar`, `index.css:636`). Refluir no lugar e entrar por
cima são gestos diferentes e a escala do projeto já os separa.

**Movimento reduzido:** `motion-reduce:transition-none` **no próprio elemento**
(trilho, painel da Gaveta, véu, tooltip). O bloco
`@media (prefers-reduced-motion: reduce)` de `index.css:706` **não é tocado** — o
comentário dele em `:704` diz literalmente que ele cobre só o que está *sem
camada*, e que "o resto usa `motion-reduce:` no próprio elemento". Além disso
aquele bloco zera `animation`, e aqui tudo é `transition`. Estado final idêntico
nos três modos; só o caminho some.

### 3.5 · Filete de grupo — **`border-t border-border-glass`, `my-2`, 25px de respiro efetivo**

Elemento (irmão direto dos `<a>` dentro do `<nav>`, para preservar o contrato do
spec §5.5 de que os itens são **filhos** do `<nav>`):

```jsx
<div aria-hidden className="my-2 border-t border-border-glass" />
```

Sem `role="separator"`: não há título de grupo para ele separar semanticamente
(spec §4.9), então ele é decoração de leitura e sai da árvore de acessibilidade.

**Aritmética do respiro**, com o `<nav>` em `flex flex-col gap-1`:

| Distância | Cálculo | Total |
|---|---|---|
| Item → item (mesmo grupo) | `gap-1` | **4px** |
| Último de um grupo → primeiro do próximo | 4 (gap) + 8 (`mt-2`) + 1 (filete) + 8 (`mb-2`) + 4 (gap) | **25px** |

Seis para um. O corte é inequívoco sem abrir buraco na coluna.

**São dois filetes, não três** — nove itens em três grupos (`ORDEM_DOS_GRUPOS` em
`features/empresa/itensDeNavegacao.ts`, entregue pela Tarefa 2). Sem
`gerir_pessoas` continuam dois: o grupo *apoio* perde Hierarquia mas mantém
Consultor.

**Comportamento na Trilha:** nenhum código condicional. O filete é irmão dos itens
e herda o padding horizontal do `<nav>`, então ele mede a largura do conteúdo em
cada modo, sozinho:

| Modo | Padding do `<nav>` | Largura do filete |
|---|---|---|
| Aberta (256px) | `px-4` | **224px** |
| Trilha (48px) | `px-1` | **40px** |
| Gaveta (288px) | `px-4` | **256px** |

Na Trilha ele é, junto com os ícones, tudo o que existe: 40px de linha entre dois
ícones, alinhada exatamente com a caixa deles. É o degradê limpo que o spec §4.9
previu.

### 3.6 · Cabeçalho e rodapé

**Os dois ganham filete próprio, e ele é mais pesado que o de grupo.**

```jsx
<header className="flex min-h-11 items-center justify-between border-b border-border-glass-strong pb-2">
<footer className="mt-auto border-t border-border-glass-strong pt-2">
```

Os filetes estruturais (`border-border-glass-strong`, 0.10 / 0.14) e os de grupo
(`border-border-glass`, 0.07 / 0.08) têm **a mesma largura** e **pesos
diferentes**. O que separa "onde a barra começa e termina" de "onde um grupo
termina" é o peso, não a extensão. Filete de sangria total via margem negativa
está recusado em §5.15.

**Ritmo vertical do `<nav>`:** `py-4` (16px em cima e embaixo), `gap-1` entre
filhos diretos. Do cabeçalho ao primeiro item: 8 (`pb-2`) + 1 (filete) + 4 (gap) =
**13px**. Do filete do rodapé ao toggle: 8 (`pt-2`). O `mt-auto` do rodapé empurra
tudo para o fim da coluna.

**Altura total em Aberta**, para conferir que nada rola a 1280×720 (a viewport de
`devices['Desktop Chrome']`, onde os seis specs de nav rodam):

| Faixa | Cálculo | px |
|---|---|---|
| `py-4` do `<nav>` | 16 × 2 | 32 |
| Cabeçalho | 44 + 8 (`pb-2`) + 1 (filete) | 53 |
| Gap cabeçalho → 1º item | `gap-1` | 4 |
| 9 itens | 9 × 44 | 396 |
| 10 gaps entre os 11 filhos da lista | 10 × 4 | 40 |
| 2 filetes de grupo | 2 × (8 + 1 + 8) | 34 |
| Gap último item → rodapé | `gap-1` | 4 |
| Rodapé | 1 (filete) + 8 (`pt-2`) + 36 (pílula) | 45 |
| **Total** | | **608** |

Cabe em 720px com 112px de folga, e por isso **a lista não precisa de container
com rolagem** — o que também é indispensável (§5.9). Na Trilha o total cai para
**616px** (a pílula de 36px vira um botão de 44px), ainda dentro de 720.

**O wordmark `VOLT` na Trilha: vira `sr-only`. Não vira "V", não some do DOM.**

```jsx
<span className={modo === 'trilha'
  ? 'sr-only'
  : 'text-[15px] font-extrabold tracking-[0.13em] text-text-primary'}>VOLT</span>
```

Três razões, nesta ordem:

1. **A letra sozinha é o clichê exato deste padrão** — toda sidebar recolhível da
   internet mostra a inicial. Pior: `V` não é uma marca deste projeto. Não existe
   símbolo do Volt; inventar um numa tarefa de polimento seria inventar marca.
2. **`sr-only` preserva o nome no DOM**, então o `<nav>` continua anunciando o
   produto para leitor de tela nos três modos. Não é um desvio — é a versão
   acessível de "sumir".
3. **O `<span>` fica montado**: trocar de classe não remonta nada. Desmontar um nó
   no meio de uma transição de `width` provoca reflow no pior momento possível.

Na Trilha o cabeçalho fica só com o botão de recolher, **na mesma geometria de uma
linha da lista** (`w-10 min-h-11 px-3 rounded-lg`): o cabeçalho vira a primeira
vértebra da coluna em vez de um bloco à parte. Ícones `PanelLeftClose` /
`PanelLeftOpen` (`lucide-react`, já é dependência), `size={16}`, o mesmo dos itens.

**O rodapé, e o problema que ele esconde.** `ToggleTemaEmpresa` hoje é uma pílula
de **60 × 36px** (`h-9 w-[60px]`, `ToggleTemaEmpresa.tsx:57`). **Ela não cabe nos
40px úteis da Trilha**, e não adianta passar `w-10` por `className`: o `cn()`
deste projeto é `join(' ')` puro e a largura da base vence (armadilha do
`CLAUDE.md`).

Decisão: `ToggleTemaEmpresa` ganha uma prop `modo?: 'pilula' | 'trilha'` (padrão
`'pilula'`). Em `'trilha'` ele renderiza um botão de **40 × 44px** com a geometria
exata de uma linha da lista:

```
group relative flex w-10 min-h-11 items-center justify-center rounded-lg px-3
text-text-secondary hover:bg-surface-hover
focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent
```

`Sun`/`Moon` a `size={16}`, e **o mesmo `role="switch"`, o mesmo `aria-checked`, o
mesmo `aria-label` e o mesmo handler `alternarTemaCircular`**. Muda a forma; não
muda nem a semântica, nem o comportamento, nem o arquivo que decide a troca.

Duas classes dessa string são obrigatórias e fáceis de perder, porque a variante
**substitui** a string da pílula em vez de acrescentar a ela:

- **`focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent`**
  — a pílula tem anel de foco hoje (`ToggleTemaEmpresa.tsx:60`). Trocar a string
  inteira sem repetir isto apagaria o foco visível do rodapé justamente no modo
  mais estreito, contra a restrição dura de `focus-visible` nos três modos (§6).
- **`group`** — o tooltip de §3.7 aparece por `group-hover:` / `group-focus-visible:`
  e precisa do `group` **no ancestral**. A base da pílula tem `relative`, não tem
  `group`; sem acrescentá-lo, o tooltip do toggle nunca apareceria.

Ele ganha o mesmo tooltip dos itens (§3.7), com o próprio `aria-label` como texto.

Aberta e Gaveta mantêm a pílula de 60 × 36px, exatamente como hoje.

> Esta é a única decisão deste documento que o spec não antecipou. Ela não é
> opcional: sem ela a Trilha ou perde o controle de tema, ou estoura os 48px.

### 3.7 · Tooltip da Trilha

Renderizado **só no modo Trilha** (`{modo === 'trilha' && …}`) — em Aberta e
Gaveta o nó nem existe. O `<a>` recebe `group` e o rótulo vira `sr-only`, que é
quem mantém o nome acessível do link (spec §4.5). O painel é `aria-hidden`: ele
repete um nome que a árvore de acessibilidade já tem. **Sem atributo `title`** e
sem biblioteca.

```jsx
<span
  aria-hidden
  className="pointer-events-none invisible absolute top-1/2 left-[calc(100%+4px)]
             flex h-11 -translate-y-1/2 items-center whitespace-nowrap
             rounded-l-none rounded-r-lg border border-l-0 border-border-glass-strong
             bg-surface-strong px-3 text-[13px] text-text-primary shadow-glass-sm
             opacity-0 transition-opacity duration-[var(--duration-fast)] ease-glass
             group-hover:visible group-hover:opacity-100
             group-focus-visible:visible group-focus-visible:opacity-100
             motion-reduce:transition-none"
>{rotulo}</span>
```

| Pergunta | Valor | Por quê |
|---|---|---|
| **Lado** | Direita | É para onde o conteúdo foi. À esquerda ele sairia da viewport. |
| **Distância** | `left-[calc(100%+4px)]` → aresta esquerda em **x = 48px, colada** | A linha mede 40px e o trilho tem 4px de padding: 40 + 4 = 48, a aresta externa. Zero folga é o que faz a dobra (§2). |
| **Altura** | `h-11` = **44px**, `top-1/2 -translate-y-1/2` | A mesma da linha. Um balão de outra altura viraria objeto separado. |
| **Fundo** | `bg-surface-strong` | O mesmo chão do trilho: no encontro não há costura. |
| **Borda** | `border border-l-0 border-border-glass-strong` | Sem borda esquerda (a aresta é o trilho). O peso 0.10/0.14 e não 0.07/0.08 porque este painel flutua sobre `bg-canvas`, não contra outra superfície. |
| **Sombra** | `shadow-glass-sm` = `0 4px 14px -6px rgb(20 18 31 / 0.13)` | A menor da escala. É um chip de 44px, não um modal — `shadow-glass` o faria pesar mais que a barra inteira. |
| **Raio** | `rounded-l-none rounded-r-lg` = **0px à esquerda, 8px à direita** | Dois cantos de um lado só leem como continuação; quatro leem como objeto. É o mesmo 8px de `rounded-lg` das linhas. |
| **`z-index`** | **`lg:z-30` no `<nav>`**; o tooltip é só `absolute`, sem `z` próprio | Um contexto de empilhamento só, no `<nav>`, põe a barra inteira acima do `<main>` (que é `z-auto`). Fica abaixo da família de sobreposição já usada no app — `z-40` (`InstallPrompt`) e `z-50` (`PaletaComandos`, `DrawerDetalhes`, `PrimeiraPessoa`, `Dialog`). O modo Gaveta é a exceção e vai a `z-50`, porque ali a barra **é** uma sobreposição. |
| **Aparição** | `invisible opacity-0` → `group-hover:` / `group-focus-visible:` | `invisible` (e não `hidden`) para que a opacidade tenha o que animar. `pointer-events-none` para o painel não roubar cliques do `<main>`. |
| **Seta** | **Não existe** | Recusada em §5.4. A aresta compartilhada já diz de onde ele vem. |

### 3.8 · Véu da Gaveta — **`bg-[rgb(8_10_20/0.45)] backdrop-blur-sm`**

**Diverge de `PaletaComandos.tsx:126`** (`bg-[rgb(10_8_20/0.4)] backdrop-blur-sm`)
e **converge com `DrawerDetalhes.tsx:136`**, que usa exatamente
`bg-[rgb(8_10_20/0.45)] backdrop-blur-sm`.

O motivo é a família de gesto, não o valor em si. A Gaveta é estruturalmente a
mesma coisa que `DrawerDetalhes`: `fixed inset-0`, painel entrando por uma aresta
por `translateX`, véu-`<button>` que fecha ao clique. A paleta `Ctrl+K` é outro
gesto — um cartão que aterrissa no centro, sobre a página inteira. **As duas
gavetas do Volt Empresa devem escurecer a página do mesmo jeito**; parear a Gaveta
com a paleta em vez da gaveta irmã seria escolher o vizinho errado.

A divergência 0.40 / 0.45 que já existe entre paleta e gaveta é anterior a esta
rodada e **fica registrada, não corrigida** — unificar é mexer em dois componentes
fora do escopo desta fase, sem pedido.

O véu, completo: `fixed inset-0 cursor-default bg-[rgb(8_10_20/0.45)] backdrop-blur-sm transition-opacity duration-[var(--duration-slow)] ease-glass motion-reduce:transition-none`,
num `<button type="button" tabIndex={-1} aria-label="Fechar navegação (véu)">` — o
mesmo padrão de `Dialog.tsx` / `PaletaComandos.tsx` / `DrawerDetalhes.tsx`.
`fixed`, não `absolute`: o véu é irmão do `<nav>` dentro de um `<div>` sem
`position: relative` em `AppShellEmpresa.tsx` — `absolute` ali ancoraria no
initial containing block e rolaria com o documento, o mesmo bug de
posicionamento do Critical 1 corrigido em §5.9.

---

## §4 · Ficha de classes para as Tarefas 5 e 6

Nenhuma string abaixo veio de template pronto. Todas usam tokens de
`.tema-empresa`.

**`<nav>`**
```
data-nav-empresa  data-modo={modo}  aria-label="Navegação principal"
flex flex-col gap-1 bg-surface-strong py-4 text-text-secondary
lg:relative lg:z-30 lg:w-[var(--nav-empresa-largura)]
lg:transition-[width,padding] lg:duration-[var(--duration-base)] lg:ease-glass
lg:motion-reduce:transition-none
+ px-4  (Aberta / Gaveta)   |   px-1  (Trilha)
```

**Item (`<NavLink>`)** — a base de hoje, preservada, mais `group` e `w-10` na Trilha:
```
group relative flex min-h-11 items-center gap-2 whitespace-nowrap rounded-lg px-3 text-[13px]
transition-colors duration-[var(--duration-fast)] ease-glass motion-reduce:transition-none
focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent
ativo:   bg-accent-soft font-semibold text-text-primary shadow-[inset_3px_0_0_var(--color-accent)]
repouso: hover:bg-surface-hover
Trilha:  + w-10          Aberta/Gaveta: (largura natural)
```
`relative` é o que ancora o tooltip. `whitespace-nowrap` impede o rótulo de
quebrar em duas linhas enquanto o trilho fecha. **A marca do ativo não muda um
caractere** e `aria-current="page"` continua vindo do `NavLink`.

**Rótulo:** `sr-only` na Trilha; sem classe nos outros dois modos.

**Filete de grupo:** `<div aria-hidden className="my-2 border-t border-border-glass" />`

**Cabeçalho:** `flex min-h-11 items-center justify-between border-b border-border-glass-strong pb-2`

**Rodapé:** `mt-auto border-t border-border-glass-strong pt-2`

**Botão de recolher:** `flex w-10 min-h-11 items-center justify-center rounded-lg px-3 text-text-secondary hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent`
— mais `aria-expanded`, `aria-controls` e nome acessível textual (spec §4.7).

**Gaveta (<1024px):** o próprio `<nav data-nav-empresa>` **é** o painel — não há
elemento intermediário entre ele e os `<a>`, para preservar o contrato do spec
§5.5 (itens são filhos diretos do `<nav>`). O véu é **irmão** do `<nav>`, ambos
filhos diretos do mesmo `<div>` de `AppShellEmpresa.tsx`.

**As classes de Gaveta são a BASE (sem prefixo) e as `lg:` as neutralizam** — a
mesma lógica do resto desta ficha, onde tudo que é trilho vem `lg:`-prefixado.
Abaixo de 1024px o `<nav>` não é trilho, é gaveta; a partir de 1024px cada classe
de gaveta precisa do seu contrapeso, **e os quatro abaixo não são opcionais**:

```
BASE (Gaveta, <1024px)
fixed inset-y-0 left-0 z-50 w-72 border-r border-border-glass shadow-glass-lg
transition-transform duration-[var(--duration-slow)] ease-glass motion-reduce:transition-none
+ -translate-x-full (fechada)  |  translate-x-0 (aberta)

CONTRAPESOS (≥1024px) — obrigatórios
lg:relative lg:z-30 lg:translate-x-0 lg:border-r-0 lg:shadow-none
```

| Contrapeso | O que ele impede |
|---|---|
| `lg:relative` | Sem ele, o trilho continuaria `fixed` — fora do fluxo — e não reservaria espaço para si mesmo na coluna, sobrepondo o `<main>` em vez de dividir a tela com ele. |
| `lg:z-30` | Neutraliza o `z-50` que a Gaveta precisa para ficar acima do véu; a ≥1024px não há véu, e `z-30` é o valor de trilho/coluna que a ficha do `<nav>` já usa. |
| `lg:translate-x-0` | Sem ele, um desktop cuja Gaveta esteja no estado "fechada" herdaria `-translate-x-full` e **o trilho sairia da tela**. |
| `lg:border-r-0` | Sem ele, o trilho vestiria exatamente a borda que §5.10 proíbe — a aresta que o tooltip precisa atravessar sem costura. **Mataria a assinatura da Trilha** (§2). |
| `lg:shadow-none` | Sem ele, o trilho carregaria a `shadow-glass-lg` de sobreposição, pesando como se estivesse flutuando sobre a página que ele na verdade divide. |

**Correção de rota da Tarefa 6 (Fix round 1, Critical 1):** a base é `fixed`,
não `absolute` — um `<nav>` `absolute` sem ancestral posicionado usa o initial
containing block como referência, que rola junto com o documento; numa página
já rolada o painel nascia fora da viewport visível. `fixed` ancora na viewport
sem precisar de um invólucro dedicado envolvendo nav+véu; `lg:relative` é quem
ancora o tooltip a partir de 1024px. Ver `NavEmpresa.tsx` e o relatório da
Tarefa 6, seção "Fix round 1", para o raciocínio completo.

---

## §5 · Considerado e recusado

Molde do spec §4.9. **A pílula deslizante já está recusada lá e não é reaberta**
(quebraria `empresa-shell-item-ativo.spec.ts:54` e a régua `inset 3px` é o único
traço de marca da casca).

| # | Considerado | Recusado porque |
|---|---|---|
| 5.1 | **Nascer em 224px** (o recuo pré-autorizado do spec §4.3) | A Trilha já é a resposta ao "folgado"; 224px encolheria o prêmio de recolher para 176px e hedgearia a própria feature. Continua disponível se a vistoria do dono pedir — sem mudar mais nada. |
| 5.2 | **Wordmark vira "V" na Trilha** | É o clichê exato deste padrão, e `V` não é marca deste projeto. `sr-only` guarda o nome de verdade (§3.6). |
| 5.3 | **Wordmark em `--font-display` (Space Grotesk)** | Espalharia a ousadia. A face display não é usada nesta casca hoje; trazê-la aqui roubaria atenção da Trilha, que é onde a ousadia foi concentrada de propósito. |
| 5.4 | **Tooltip como balão escuro flutuante com seta** | É o tooltip genérico de qualquer dashboard. A seta e a folga destroem a leitura de "linha desdobrada" (§2), que é a única ideia memorável desta barra. |
| 5.5 | **Título de grupo revelado no hover da barra** | O spec §4.9 fixou "sem títulos de grupo" justamente para a Trilha degradar limpo. Revelar no hover reintroduziria o título pela porta dos fundos e viraria enfeite. |
| 5.6 | **Ícone maior na Trilha (20px ou 22px)** | O ícone redimensionando no meio da transição de largura é o "efeito espalhado" contra o qual a `frontend-design` avisa. Aberta ↔ Trilha tem de ler como **um** movimento. |
| 5.7 | **`justify-center` na linha da Trilha** | Desnecessário: `w-10` com `px-3` e ícone de 16px já centraliza por aritmética (40 − 12 − 12 = 16). Classe que não faz nada é classe que engana quem lê depois. |
| 5.8 | **`transition-all` no `<nav>`** | Animaria também `background-color` e o `box-shadow` do item ativo, arrastando a régua de marca para dentro de uma transição que não é dela. `transition-[width,padding]` é exatamente o que muda. |
| 5.9 | **`overflow-y-auto` na lista de itens, sem distinguir Gaveta de Trilho/Aberta** | Recusado como recusa ÚNICA — **corrigido** pelo Fix round 2 (Critical 1 da revisão final), que separou os dois casos. Para a Trilha/Aberta (`lg:relative`, no fluxo) a recusa original continua de pé: `overflow` recortaria o tooltip (§2) e o contorno de foco (§3.2), que encosta em x=0 e x=48, e é inútil — a barra mede **608px** em Aberta e 616px na Trilha, contra os 720px da viewport de teste: **112px de folga** (tabela em §3.6); se um dia passar, quem rola é a `window` (`CLAUDE.md`). Mas para a Gaveta (`fixed inset-y-0`, FORA do fluxo) o argumento "quem rola é a `window`" é falso: um elemento `fixed` não rola com o documento, então em telefone pequeno (~360×640, abaixo dos 608px) os últimos itens ficavam fora da tela sem gesto que os alcançasse. A classe final: `overflow-y-auto overscroll-contain` na BASE do `<nav>` (Gaveta) e `lg:overflow-visible` no bloco `lg:` (Trilha/Aberta, devolvendo a dobra do tooltip intacta). |
| 5.10 | **Borda direita no trilho (`border-r`)** | É a aresta que o tooltip precisa atravessar sem costura. Uma linha ali corta a dobra ao meio. O contraste do trilho contra `bg-canvas` já vem do próprio chão (`#ffffff` sobre `#f1eefb`; `#232032` sobre `#0b0a12`). |
| 5.11 | **`duration-200` literal, como o spec §4.8 escreveu** | Seria o único valor de movimento da casca fora da escala `--duration-*`. Ver §3.4 para o raciocínio completo do desvio. |
| 5.12 | **`--duration-slow` (240ms) para o trilho** | Aquele balde está documentado no CSS para "modais, transições de tela" — coisas que entram por cima. O trilho reflui no lugar, e é acionável em sequência por `Ctrl+B`. A Gaveta, sim, usa 240ms (§3.4). |
| 5.13 | **Reusar o véu de `PaletaComandos` (`rgb(10 8 20 / 0.4)`)** | Família de gesto errada. A Gaveta é irmã de `DrawerDetalhes`, não da paleta (§3.8). A divergência 0.40/0.45 fica registrada, não corrigida — está fora do escopo. |
| 5.14 | **Regra nova no `@media (prefers-reduced-motion)` do `index.css`** | O comentário de `:704` diz que aquele bloco é para o que está *sem camada*, e que o resto usa `motion-reduce:` no elemento. Além disso ele zera `animation`, e aqui tudo é `transition`. |
| 5.15 | **Filete de cabeçalho/rodapé em sangria total, via `-mx-4` / `-mx-1`** | Margem negativa em dois valores condicionais, para uma distinção que o **peso** do token já faz (`border-border-glass-strong` × `border-border-glass`). E o spec §5.5 exige os `<a>` como filhos diretos do `<nav>`, o que impede o wrapper que tornaria a sangria natural. |
| 5.16 | **`backdrop-blur-2xl` no painel da Gaveta** (como em `DrawerDetalhes`) | `bg-surface-strong` é opaco nos dois temas. O desfoque promoveria uma camada do tamanho do painel para não produzir efeito nenhum. |
| 5.17 | **Squeezar a pílula do tema na Trilha via `className="w-10"`** | Não funcionaria: o `cn()` deste projeto é `join(' ')` e o `w-[60px]` da base vence — a armadilha registrada no `CLAUDE.md`. A prop `modo` (§3.6) resolve na origem. |

---

## §6 · Piso de qualidade — onde cada exigência foi resolvida

| Exigência | Onde |
|---|---|
| Responsivo nos três modos | §3.1 / §3.2 / §3.3 |
| 44px mínimos por item nos três modos | `min-h-11` na base do item, invariante — §4. A Trilha é 40 × **44** (§3.2). |
| `focus-visible` visível nos três modos | §3.2 — na Trilha o contorno ocupa x=0..48 exatos, e é por isso que o trilho não pode recortar |
| `prefers-reduced-motion` | §3.4 — `motion-reduce:transition-none` no trilho, painel, véu e tooltip; estado final idêntico |
| Zero dependência nova | Nada aqui pede biblioteca. Tooltip é um `<span>` com `group-hover:`; ícones vêm de `lucide-react`, já instalado |
| Nenhuma classe de template pronto | §4 — toda string usa tokens de `.tema-empresa`; §5.17 registra a armadilha do `cn()` |
| Marca do item ativo intocada | §4 — `bg-accent-soft` + `shadow-[inset_3px_0_0_var(--color-accent)]` + `aria-current="page"`, caractere por caractere |
| Ousadia concentrada | §2 — uma ideia (a dobra), num lugar (a Trilha). Tudo em volta é o que já existia, medido melhor |

---

## §7 · O que este documento **não** decide

Fica com as Tarefas 5 e 6, por ser mecânica e não estética:

- Onde mora o estado `modo` e como ele lê/escreve `volt.nav.empresa.recolhida`
  (spec §4.6, incluindo o `try/catch` obrigatório).
- O listener de `Ctrl+B` e a guarda de campo de texto / `contenteditable`
  (spec §4.4).
- A armadilha de foco da Gaveta, o `Esc` e a devolução do foco (spec §4.7).
- A reescrita de `empresa-shell.spec.ts` (spec §5.3 e §5.4).

E fica com o **dono**, na vistoria: o recuo de 256px → 224px (§3.1 / §5.1), que é
a única alavanca de largura pré-autorizada e não precisa de mais nenhuma mudança
para ser puxada.

---

## §8 · Desvios herdados do plano, não reabertos aqui

1. A ordem dentro do grupo *Análise* não muda: **DRE · Análises · Orçamento** —
   como já está em `itensDeNavegacao.ts:56-58`. O spec §4.9 lista "DRE ·
   Orçamento · Análises" ao descrever o **recorte** dos grupos; é descrição, não
   pedido de reordenação, e a ordem é contrato de duas superfícies (barra e
   `Ctrl+K`).
2. A duração da transição era desta tarefa decidir — decidida em §3.4.
3. A largura Aberta nasce em 256px; 224px é a única outra opção pré-autorizada —
   §3.1.
