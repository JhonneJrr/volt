---
tipo: spec
fase: MARÉ
status: aprovado
data: 2026-07-31
projeto: meus-gastos
tags: [meus-gastos, spec, design]
---

> Relacionado: [[2026-07-30-fluxo-design-design]] (o spec que esta direção
> **veste** — nada dele é revogado) e [[2026-07-30-fluxo-redesign]] (o plano que
> o entregou).
>
> Mockup aprovado, fonte da verdade visual:
> `.superpowers/brainstorm/fluxo-identidade/direcao-3-mare.html`

# MARÉ — a direção visual do FLUXO

**Data:** 2026-07-31
**Status:** direção escolhida pelo dono olhando o mockup. Aguarda plano.

**Alteração explícita do dono sobre o mockup:** *"gostei da maré, mas acho que o
fundo pode ser completo mesmo"* — a imersão vai até o fundo da viewport de
verdade, não só atrás dos cartões. Este spec parte disso.

---

## 1. Tese e princípios

### 1.1 Tese

O FLUXO já dizia "dinheiro é água" e desenhou um **copo**: o Reservatório, um
cartão com água dentro, boiando num fundo neutro que não sabia de nada. A MARÉ
tira o copo do meio: **a viewport inteira é o reservatório**. A linha d'água
atravessa a tela na altura que o mês merece, os cartões passam a ser boias que
flutuam nessa água e projetam refração por baixo, e rolar a página deixa de ser
"avançar" para virar **afundar** — a luz de superfície some por crossfade e o
azul escurece. O Reservatório não desaparece: ele continua sendo o instrumento
de precisão, a janela recortada na superfície onde o número e o percentual estão
escritos. O que muda é que ele deixa de ser a única coisa que sabe do mês.

### 1.2 Princípios (é com eles que se resolve dúvida futura)

1. **O mar é atmosfera; o Reservatório é o instrumento.** Quando faltar espaço,
   contraste ou orçamento de performance, quem cede é o mar. Nenhum número, nenhum
   rótulo, nenhum estado sai da tela para o mar caber.
2. **Nível é dado ou não existe.** Não há "nível decorativo". Sem denominador
   real (`temBase: false` de `lib/fluxo.ts`) o mar entra em **calmaria**: fica sem
   linha d'água nenhuma. A ausência da linha é a informação de que não há medidor.
3. **Legibilidade vence imersão, sempre, e com número na mão.** Toda camada nova
   sobre o canvas tem orçamento de luminância declarado (§6.3). Se o mockup e o
   contraste discordarem, o mockup perde alfa.
4. **Ambiente não custa quadro.** O que anima o tempo todo só pode animar
   `transform`/`opacity` em camada composta. Nada de `backdrop-filter` novo, nada
   de animação por item de lista sem teto.
5. **Altura no fluxo é sagrada** (§5.1). É a única regra deste spec que não tem
   contrapartida estética: ela existe porque já custou um bug de ciclo-limite.
6. **Ousadia concentrada.** O elemento memorável agora são **dois**: o mar (a
   tela inteira) e o **Leme** (o leque). Todo o resto é disciplina.

---

## 2. Sistema visual — tokens

Todos entram em `app/src/index.css`, **na seção 1 (tokens brutos)**: os claros
logo abaixo do bloco `/* FLUXO — água do Reservatório/Eclusa */` no `:root`, os
escuros no bloco espelho de `.dark`. Não vão para o `@theme` (são consumidos por
`var()` em `style={}` e em `bg-[var(--…)]`, exatamente como os `--agua-*` de
hoje), com **uma exceção**, declarada em §2.4.

### 2.1 Tokens novos — tema claro (`:root`)

```css
/* MARÉ — a água ambiente é TINTA BEM DILUÍDA no claro: a leitura vem primeiro */
--mare-ceu: linear-gradient(180deg, #f2f4fa 0%, #edf0f8 100%);
--mare-agua: linear-gradient(180deg,
  rgb(109 94 252 / 0.07) 0%, rgb(16 185 129 / 0.06) 34%, rgb(109 94 252 / 0.10) 100%);
--mare-agua-alerta: linear-gradient(180deg,
  rgb(180 83 9 / 0.06) 0%, rgb(180 83 9 / 0.09) 100%);
--mare-agua-excedida: linear-gradient(180deg,
  rgb(190 18 60 / 0.06) 0%, rgb(190 18 60 / 0.09) 100%);
/* ALTERADO frente ao mockup (que usa 0.14/0.16) — ver §6.3 */
--mare-agua-funda: linear-gradient(180deg,
  rgb(87 74 214 / 0.07) 0%, rgb(23 26 45 / 0.08) 100%);
--mare-onda-a: rgb(109 94 252 / 0.12);
--mare-onda-b: rgb(16 185 129 / 0.09);
--mare-bolha: rgb(109 94 252 / 0.20);
--boia-reflexo: 0 18px 26px -18px rgb(109 94 252 / 0.38);
--num-brilho: none;

/* Corredores proibidos das bolhas (§4.1). Sem variante escura. */
--mare-faixa-topo: 210px;
--mare-faixa-base: 76px;
--mare-faixa-lateral: 0px; /* vira 256px em ≥1024px, ver §4.1 */
```

### 2.2 Tokens novos — tema escuro (`.dark`)

```css
/* MARÉ — no escuro a água ambiente vira LUZ SUBMERSA */
--mare-ceu: linear-gradient(180deg, #0d1120 0%, #0b0e17 100%);
--mare-agua: linear-gradient(180deg,
  rgb(167 156 255 / 0.10) 0%, rgb(52 211 153 / 0.07) 34%, rgb(167 156 255 / 0.05) 100%);
--mare-agua-alerta: linear-gradient(180deg,
  rgb(251 191 36 / 0.10) 0%, rgb(251 191 36 / 0.06) 100%);
--mare-agua-excedida: linear-gradient(180deg,
  rgb(251 113 133 / 0.10) 0%, rgb(251 113 133 / 0.06) 100%);
--mare-agua-funda: linear-gradient(180deg, rgb(13 16 32 / 0.4) 0%, #070912 100%);
--mare-onda-a: rgb(167 156 255 / 0.16);
--mare-onda-b: rgb(52 211 153 / 0.12);
--mare-bolha: rgb(167 156 255 / 0.35);
--boia-reflexo: 0 18px 30px -16px rgb(167 156 255 / 0.28);
--num-brilho: 0 0 18px rgb(167 156 255 / 0.30);
```

No escuro o mergulho **escurece** o fundo, o que só aumenta o contraste do texto
claro. Por isso ele mantém o valor forte do mockup (chega a `#070912` opaco no
pé): estar fundo é ficar sem luz, e isso é literal aqui.

### 2.3 Tokens alterados

| Token | Hoje | Passa a ser | Porquê |
|---|---|---|---|
| `--text-muted` (claro) | `#666a82` | `#5f637b` | Hoje esse cinza dá **4,70:1** sobre o canvas — margem zero. Qualquer véu do mar quebraria o AA. Escurecer compra a folga sem mexer na hierarquia (continua nitidamente mais claro que `--text-secondary`). Contas em §6.3. |
| `body { background }` | `var(--bg-canvas)` | `var(--bg-base)` | O céu do mar passa a ser desenhado pela camada `<Mar>`. Os blobs radiais do `--bg-canvas` **não somem do projeto**: `LoginPage`, `DesafioMfa` e `CompartilharPage` aplicam `bg-canvas` no próprio `<main>` e continuam idênticos (vivem fora do `AppShell`, logo fora da Maré). |

### 2.4 Ponte para o Tailwind (`@theme`) — única adição

```css
/* dentro do @theme já existente */
--shadow-boia: var(--glass-shadow-sm), var(--boia-reflexo);
```

Gera `shadow-boia`, usado pelo `GlassCard` e pelos tiles. É a única entrada nova
no `@theme` porque é a única que precisa virar utilitário reutilizado em muitos
componentes.

### 2.5 Keyframes novos

Vão para o fim de `index.css`, ao lado de `ondular` e `gotejar` que já existem
(o `ondular` é reaproveitado pela superfície do mar sem alteração):

```css
@keyframes subir-bolha {
  0%   { transform: translateY(0);       opacity: 0; }
  8%   { opacity: 1; }
  85%  { opacity: 0.35; }
  100% { transform: translateY(-60svh);  opacity: 0; }
}
@keyframes flutuar   { from { transform: translateY(0); } to { transform: translateY(-2px); } }
@keyframes micro-bolha {
  0%   { transform: translateY(0);   opacity: 0; }
  15%  { opacity: 0.9; }
  70%  { opacity: 0.5; }
  100% { transform: translateY(-18px); opacity: 0; }
}
```

Note o `-60svh` (o mockup usa `-108svh`): as bolhas nunca sobem a tela inteira,
pelo motivo de performance de §4.1.

---

## 3. Tipografia — o que muda

Nada de fonte nova. `Space Grotesk` (`--font-display`) já está carregada. O que
a MARÉ acrescenta é o **brilho submerso nos números**: onde o número está sobre
água (Reservatório), sobre o mar (donut, tiles) ou é o protagonista do bloco, ele
ganha `text-shadow: var(--num-brilho)` — `none` no claro, halo violeta no escuro.

Aplicar em, e **só em**: o valor principal do `Reservatorio`, o valor do
`StatTile`, o centro do donut e o valor do item de lançamento. Uma classe utilitária
`.num` em `index.css` carrega os três atributos juntos:

```css
.num { font-family: var(--font-display); font-variant-numeric: tabular-nums; text-shadow: var(--num-brilho); }
```

O letreiro do Leme (§4.4) também é `--font-display`, por ser o único texto grande
da direção.

---

## 4. Componentes

### 4.1 O Mar — o fundo completo da viewport

**O que é.** A camada de ambiente que ocupa a viewport inteira: céu acima da
linha d'água, corpo d'água abaixo, superfície ondulando na fronteira, bolhas
subindo e o véu do mergulho por cima de tudo.

**Onde vive.**
`app/src/components/fluxo/Mar.tsx` + `app/src/components/fluxo/marContexto.ts`,
renderizado **uma vez pelo `AppShell`** (`app/src/routes/AppShell.tsx`), como
primeiro filho da `<div className="min-h-svh lg:flex">`.

**Por que no `AppShell` e não em cada página.** Três razões, nesta ordem:

1. **Continuidade.** Se cada página montasse o seu Mar, trocar de aba
   desmontaria e remontaria a camada: piscada, bolhas reiniciando do zero,
   mergulho voltando a 0 e re-entrando. O mar é o *lugar* onde o app acontece,
   não um elemento de uma tela.
2. **Um único assinante de scroll.** O mergulho ouve `window.scrollY` (quem rola
   é a `window` — o `AppShell` é `min-h-svh`, não há container com overflow
   próprio). Um assinante por documento, não um por rota.
3. **`position: fixed` resolve a invariante de altura de graça** (§5.1): a
   camada não participa do fluxo em estado nenhum, então a derivada
   `∂documento/∂scroll` que causou o tremor continua exatamente zero.

O nível vem por **contexto**, não por prop drilling: `MarProvider` (no
`AppShell`) expõe `definirNivel(nivel: NivelAgua | null)`; cada página chama um
hook `useMar(nivel)` que publica no efeito de montagem/atualização e publica
`null` no cleanup. O `NivelAgua` é exatamente o que a página já calcula hoje com
`lib/fluxo.ts` — **nenhum dado novo, nenhuma consulta nova, `lib/` continua a
única porta ao backend.**

**Props do `<Mar>`:** nenhuma. Ele lê o contexto. (Manter sem props é o que
garante que ninguém tente parametrizá-lo por página e reabra a rota de remonte.)

**Estrutura e o que cada camada custa:**

```
<div class="mar" aria-hidden fixed inset-0 z-0 overflow-hidden pointer-events-none>
  ├─ céu        absolute inset-0   background: var(--mare-ceu)          ESTÁTICO
  ├─ água       absolute inset-0   transform: translateY((1-f)·100%)    só transform
  │    ├─ superfície  absolute top:-14px h:30px   2 faixas SVG @ ondular (translateX)
  │    └─ corpo       absolute inset-0            background: var(--mare-agua|alerta|excedida)
  ├─ bolhas     absolute inset-0   clip-path: inset(...)                5 spans @ subir-bolha
  └─ fundo      absolute inset-0   opacity via ref  will-change:opacity  MERGULHO
</div>
```

**O nível é `transform`, nunca `height`.** O bloco de água tem `height: 100%` e é
deslocado por `translateY(calc((1 - f) * 100%))`; a parte que sobra pela base sai
pelo `overflow-hidden`. Assim a faixa visível de água é exatamente a fração `f`
do fundo da tela, e mudar de mês (ou receber um gasto novo) anima **só uma
matriz de transformação** — sem layout, sem paint. A superfície é filha desse
mesmo bloco, então sobe e desce junto, num único elemento composto. Transição:
`transform 900ms var(--ease-glass)` (mesma duração do `OndasAgua`),
`motion-reduce:transition-none`.

**Cor do corpo d'água por estado:** `normal`/`neutro` → `--mare-agua`;
`alerta` → `--mare-agua-alerta`; `excedido` → `--mare-agua-excedida`. Cor **não
é o único portador**: quem informa o estado é o rótulo escrito do Reservatório
("Orçamento do mês estourado") e o próprio nível.

**Calmaria.** Quando o contexto tem `null` ou `nivel.temBase === false`, o Mar
renderiza **só o céu e o mergulho**: sem bloco de água, sem superfície, sem
bolhas. Não é um mar em 0% — é um mar sem linha, e isso é a mensagem.

**O mergulho (rolar = afundar).** `opacity = min(1, window.scrollY / 700)`
escrita **direto no DOM por `ref`, dentro de um `requestAnimationFrame`
coalescido** — como já faz o mockup:

```ts
// NUNCA setState aqui.
fundo.current.style.opacity = String(Math.min(1, window.scrollY / CURSO_MERGULHO));
```

Isso é regra dura, não estilo: `useRespiro` já re-renderiza o `Reservatorio` a
cada quadro de rolagem; um segundo `setState` por quadro, num componente montado
no `AppShell`, re-renderizaria a árvore inteira do app a 60 Hz. E escrever numa
custom property do `documentElement` também está proibido — invalida o estilo do
documento todo. É `style.opacity` num elemento com `will-change: opacity`, e
ponto.

**Corredores proibidos das bolhas.** As bolhas são o único elemento do mar que
atravessa a tela verticalmente, e cruzar por baixo de uma superfície com
`backdrop-filter` obriga o compositor a refiltrar aquela superfície a cada
quadro. Por isso a camada de bolhas é recortada:

```css
clip-path: inset(var(--mare-faixa-topo) 0 calc(var(--mare-faixa-base) + env(safe-area-inset-bottom)) var(--mare-faixa-lateral));
```

— top 210px (top bar de 57px + Reservatório expandido de 148px), base 76px +
safe area (bottom nav), e 256px à esquerda a partir de 1024px (a sidebar). As
bolhas são pura decoração sem papel informativo, então recortá-las é grátis. **A
faixa de superfície NÃO é recortada** — ela carrega o nível.

**Empilhamento.** O `<Mar>` é `fixed z-0`; o `<main>` do `AppShell` passa a ter
`relative z-10`. A `<aside>` (sticky) e as barras (`z-30`) já vêm depois no DOM.
**Invariante:** nenhum ancestral do `<Mar>` pode ganhar `transform`, `filter` ou
`will-change: transform` — isso transformaria o ancestral em bloco de contenção
e o `fixed` deixaria de ser relativo à viewport.

**Comportamento ao rolar × invariante de altura.** Contribuição do Mar para o
fluxo do documento: **0px, em todos os estados, em todas as rotas.** Não é
`sticky`, não é `absolute` num container rolável, não tem irmão que dependa da
altura dele. `document.documentElement.scrollHeight` é o mesmo com o mergulho em
0 e em 1.

**Movimento reduzido:** as faixas de superfície param (`animation: none`), as
bolhas somem (`display: none`), e o **listener de scroll do mergulho nem é
registrado** — o véu fica em `opacity: 0` para sempre. O nível continua correto e
estático. Nada funcional se perde.

---

### 4.2 O cartão-boia

**O que é.** A superfície de conteúdo passa a flutuar: mantém o vidro
translúcido e a borda luminosa, **perde o `backdrop-blur`** e ganha o reflexo de
refração por baixo (`--boia-reflexo`).

**Onde vive.** `app/src/components/ui/GlassCard.tsx` (a mudança de base) e
`app/src/components/charts/StatTile.tsx` (o balanço).

**Mudanças exatas no `GlassCard`:**

- `backdrop-blur-xl` → **removido**;
- `shadow-glass` → `shadow-boia` (= `--glass-shadow-sm, --boia-reflexo`);
- resto idêntico (raio, borda, `bg-surface`/`bg-surface-strong`, `interactive`).

**Por que remover o blur é a decisão mais importante desta seção.** Uma tela de
Gastos tem 5–8 `GlassCard`. `backdrop-filter` obriga o compositor a refiltrar a
região de cada um sempre que o *backdrop* muda — e com a Maré o backdrop passa a
mudar **sempre** (superfície ondulando, bolhas subindo, mergulho interpolando).
Manter o blur transformaria a direção num custo permanente multiplicado pelo
número de cartões. O mockup já tinha tomado essa decisão sozinho: `.boia` no
mockup **não tem `backdrop-filter` nenhum** — só `.reservatorio`, `.letreiro` e
o botão de tema têm. Visualmente não faz falta porque o mar por trás é difuso e
de baixíssimo contraste por construção.

Consequência fora da Maré: `LoginPage`, `DesafioMfa` e `CompartilharPage` usam
`GlassCard` sobre `bg-canvas` estático e ficam sem blur. É uma mudança sutil e
aceita; o fundo delas é um gradiente suave, não uma foto.

**Balanço (`flutuar`).** Só nos **`StatTile`** — no máximo 3 por tela, como no
mockup: `animation: flutuar 6s var(--ease-glass) infinite alternate`, com
`animation-duration` 7.5s/8.5s e `animation-delay` -2s/-4s nos seguintes, para
não pulsarem em uníssono. Um `transform: translateY(-2px)` composto, sem impacto
de layout. Nenhum outro cartão balança: com 8 cartões oscilando a tela vira
gelatina e a leitura sofre.

**Ao rolar × invariante de altura.** A boia não reage a scroll. O `translateY` do
balanço é transform puro: não muda altura no fluxo.

**Movimento reduzido:** `animation: none` no balanço; sombra e reflexo ficam.

---

### 4.3 O Fio e os nós (§1.5 do spec original — nunca implementado)

**O que é.** A prumada de correnteza que costura a lista de lançamentos, com um
nó por dia e um nó por categoria, transformando o extrato numa linha do tempo.
É **decoração estrutural**: não substitui, não resume e não esconde nada.

**Onde vive.** `app/src/features/gastos/components/ListaGastos.tsx` e
`app/src/features/carteira/components/ListaMovimentacoes.tsx` — os dois têm a
mesma estrutura (`<section>` por dia → `<h3>` da data + total → `<ul divide-y>`
de itens), então recebem o mesmo tratamento.

**Geometria (do mockup):**

- O `<section>` de cada dia ganha `relative pl-[22px]`.
- **O fio:** `<span aria-hidden>` `absolute left-[7px] top-[26px] bottom-[4px]
  w-0.5 rounded-full opacity-50`, `background: linear-gradient(180deg,
  var(--accent), var(--positive))`.
- **O nó do dia:** `size-4 rounded-full` com
  `radial-gradient(circle at 35% 30%, var(--accent), var(--positive))` e
  `box-shadow: 0 0 0 3px var(--accent-soft)`. O cabeçalho do dia recebe
  `-ml-[22px]` para o nó nascer em cima do fio.
- **O nó da categoria:** `absolute left-[-19px] top-1/2 -mt-[5px] size-2.5
  rounded-full`, na cor da categoria (`categoria.cor`, o mesmo hex que já
  colore o ícone do item). O `<li>` ganha `relative`.
- **Micro-bolhas:** `::after` do nó, animando `micro-bolha 3.2s ease-in
  infinite`, com delays de 1.1s e 2.2s no 2º e 3º itens.

**Teto de custo:** as micro-bolhas existem **apenas no primeiro grupo de dia e
apenas nos 3 primeiros itens dele**. É o que o mockup de fato mostra (só define
delay para `nth-child(2)` e `(3)`), e é o que impede uma lista de 60 lançamentos
de virar 60 animações infinitas. Passar isso como prop (`primeiroGrupo`,
`indice`) ao `ItemGasto`/`ItemMovimentacao`, não por seletor global.

**A pílula do total do dia — desvio consciente do mockup.** O mockup pinta o
total do dia com `linear-gradient(90deg, var(--agua-1), var(--agua-2))` e texto
branco. Medido: branco sobre essa água no tema claro dá **≈2,5:1**. Reprova AA
por larga margem e `text-shadow` não conserta. **Na implementação a pílula usa
`background: linear-gradient(90deg, var(--accent-soft), var(--positive-soft))` e
`color: var(--text-primary)`**, mantendo `.num`. Fica a mesma ideia — o total do
dia vira um selo de água — com contraste de sobra.

**Ao rolar × invariante de altura.** Fio e nós são `absolute`: zero altura no
fluxo. A única mudança de fluxo é um `padding-left: 22px` **constante** na
seção, e o nó de 16px no cabeçalho do dia, que cabe na caixa de linha do `<h3>`.
Nenhuma dessas medidas é função de scroll.

**Acessibilidade:** tudo `aria-hidden`. Nenhum `role`, nenhum texto, nenhuma
ordem de foco novos. A árvore de acessibilidade da lista tem de sair **idêntica**
à de hoje (critério §7.7).

---

### 4.4 O Leme (o redesenho do Leque Magnético)

**O que é.** As bolhas soltas em arco dão lugar a um **quarto-de-disco sólido**
ancorado no polegar: fatias grandes só de ícone no anel principal, uma faixa
externa fina com as ações secundárias, e um **letreiro único** que nomeia a fatia
mirada, em `--font-display`.

**Onde vive.** `app/src/components/fluxo/LequeMagnetico.tsx` (apresentação e
gesto) e `app/src/lib/leque.ts` (geometria pura).

#### 4.4.1 O que NÃO muda — e é obrigatório que não mude

- **O escudo de clique.** `escudoAtivo`/`timerEscudo` no escopo do **módulo**,
  `armarEscudo()` na primeira linha de `aoSoltar()`, ouvinte de `click` em
  **captura no `document`** com `once: true` e o timeout de `MS_ESCUDO_CLIQUE`
  como única limpeza. Não mover para `useRef`, não limpar no unmount, não
  condicionar ao gesto ter selecionado algo. O bug que isso resolve (clique
  fantasma abrindo o `<input type=date>` do diálogo recém-montado) é de layout,
  não de estilo — o redesenho não o toca.
- **`touch-none` no FAB.** Sem ele, `pointercancel` mata o arrasto em toque real.
- **`setPointerCapture` no `pointerdown`**, seleção por **ângulo** a partir do
  centro do FAB, `LIMIAR_ARRASTO`, `MS_ANEL_SECUNDARIO = 350`, e o `aoClicar`
  com a guarda `e.detail !== 0` (o caminho de teclado/leitor de tela).
- **`sm:hidden`**: o Leme é mobile.

#### 4.4.2 As fatias não são clicáveis — decisão contra o mockup

No mockup cada `<path>` tem `tabindex="0"`, `role="button"` e responde a
`pointerenter`. **No app, não.** O contêiner do Leme e todas as fatias ficam com
`pointer-events: none`, exatamente como as bolhas de hoje (`aria-hidden`).
Motivos:

1. O gesto usa `setPointerCapture` no FAB — enquanto o dedo está apertado,
   **todo** evento de ponteiro vai para o botão. `pointerenter` numa fatia nunca
   dispararia. A seleção continua sendo por ângulo, e só.
2. Tornar as fatias clicáveis abriria um **segundo caminho de `click`** que o
   escudo (armado em `pointerup` do FAB) não cobre — reabrindo exatamente a
   classe de bug recém-corrigida.
3. A história de acessibilidade não muda: o Leme já é decorativo, e todo destino
   dele é alcançável sem gesto (botão do Reservatório, teclado no FAB para a ação
   padrão, e a tela de origem de cada ação).

#### 4.4.3 Geometria exata

Convenção mantida de `lib/leque.ts`: **graus, 0 = para cima, crescendo no
sentido anti-horário (90 = para a esquerda)**. A conversão para o sistema do SVG
é `θ = 270 − A`.

- **Ancoragem.** O centro do disco é o **centro real do FAB**: 44px da direita,
  `6rem + env(safe-area-inset-bottom) + 28px` da base. O SVG é `260×260` com
  `cx = cy = 216` (o mesmo do mockup), posicionado com
  `right: 0; bottom: calc(5rem + env(safe-area-inset-bottom))`. Se a conta da
  âncora divergir da conta da detecção, o usuário mira numa fatia e seleciona
  outra — o mesmo cuidado já documentado em `BolhaLeque`.
- **Anel principal:** `r1 = 64`, `r2 = 170`. Ícone no meio da fatia, em `r = 118`,
  `22×22`.
- **Anel secundário:** `r1 = 176`, `r2 = 204`. Ícone em `r = 190`, `16×16`.
- **Ladrilhamento.** Com `N` fatias, passo `P = 90 / N`; a fatia `i` ocupa
  `[i·P + g/2, (i+1)·P − g/2]` com `g = 0.8°` de folga visual; o centro é
  `(i + 0.5)·P`. Para `N = 5`: fatias de 17,2° de passo e 16,4° de largura,
  centros em 9°, 27°, 45°, 63° e 81° — os números do mockup.
- **Ordem.** Índice 0 (a **ação padrão**) fica na fatia **de cima** e a ordem
  desce até a horizontal. Isto **inverte a ordem do mockup**, de propósito:
  (a) preserva a direção de gesto que o app já ensinou (para cima = ação
  padrão); (b) subir o polegar reto é o menor deslocamento a partir do FAB, e a
  ação mais usada deve ser a mais barata; (c) as fatias são só ícones, então o
  mockup não comunica ordem semântica nenhuma — não há o que perder.
- **Estado.** Fatia inativa: `fill: var(--glass-bg-strong)`, `stroke:
  var(--glass-border-strong)`, ícone em `--text-primary`. Fatia ativa: `fill:
  var(--accent-strong)`, ícone em `--accent-contrast`. Transição só de `fill`.
- **Entrada/saída.** `transform: scale(0.4) → scale(1)` com
  `transform-origin: calc(100% - 44px) calc(100% - 44px)` (o centro do FAB) +
  `opacity`. Nada de `height`/`width` animados.

#### 4.4.4 O letreiro

`position: fixed; right: 16px; bottom: calc(21.5rem + env(safe-area-inset-bottom))`,
`--glass-bg-strong` com `backdrop-filter: blur(16px)` (é **um** elemento, e só
existe enquanto o leque está aberto), borda forte, `text-align: right`. Duas
linhas: **nome** em `--font-display` `1.25rem` `700`, e **dica** em
`0.72rem` `--text-secondary`.

- Nasce já preenchido com a ação padrão no instante em que o leque abre — nunca
  vazio.
- É `aria-hidden`, **sem `aria-live`** (o mockup usa `aria-live="polite"`). O
  leque inteiro é uma camada de ponteiro que leitor de tela não alcança; uma
  região viva ali só produziria tempestade de anúncios durante o arrasto.
- A **dica** é texto novo por ação. Fonte: um mapa `DICA_DE: Record<IdCriacao,
  string>` em `acoesCriacao.tsx`, ao lado de `ROTULO_DE` e `ICONE_DE`, com os
  textos do mockup ("abre o formulário de gasto", "teto por categoria no mês",
  "entrada ou saída na carteira", "objetivo de poupança", "guardar dinheiro numa
  meta", "banco ou carteira física", "organize seus lançamentos").

**Sobre trocar 5 rótulos simultâneos por 1:** hoje cada bolha carrega sua
etiqueta; no Leme só a fatia mirada é nomeada. Isso não viola "nada de informação
removida" — a informação (o nome de cada ação) continua existindo, alcançável
girando o polegar, e nenhuma delas era exposta a leitor de tela antes nem depois.
O que se ganha é o alvo: fatias de 106px de espessura contra bolhas de 44px.

#### 4.4.5 O que muda em `lib/leque.ts` — a geometria pura MUDA

Não é só apresentação: hoje `anguloDaFatia` distribui `N` **pontos** com os
extremos inclusos (para `N=5`: 0°, 22,5°, 45°, 67,5°, 90°) e `fatiaSelecionada`
escolhe o vizinho mais próximo com tolerância. Desenhar setores centrados nesses
pontos empurraria metade da primeira e da última fatia para **fora da tela** (a
0° e a 90° o disco já toca as bordas da viewport). O Leme exige setores que
**ladrilham** o arco por dentro. E, mais importante: **o setor desenhado tem que
ser o setor selecionado** — se o desenho e a mira usarem partições diferentes, o
usuário toca no que vê e dispara outra coisa.

Mudanças:

| Símbolo | Situação |
|---|---|
| `anguloDoPonteiro` | **intacto** |
| `fatiaSelecionada` | reimplementada: contenção no setor, com `FOLGA_GRAUS = 12` de tolerância **só nas bordas externas** do arco (abaixo de 0° e acima de 90°); fora disso, `null` (é assim que o gesto cancela) |
| `DISTANCIA_MINIMA` | 42 → **64**, para casar com o raio interno do disco: a zona morta passa a ser exatamente o buraco que se enxerga |
| `posicaoNoArco` | substituída por **`centroDaFatia(indice, total, raio)`** — mesma assinatura, ângulo agora é o centro do setor ladrilhado. Usada para posicionar o ícone. |
| **novo** `limitesDaFatia(indice, total)` | `{ inicio, fim }` em graus, folga visual `g` já descontada |
| **novo** `caminhoDoSetor(r1, r2, a1, a2, cx, cy)` | o `d` do `<path>` (dois arcos + dois segmentos), convertendo A → θ internamente |

Tudo continua **sem React e sem DOM**, testável em Node puro.

**Impacto nos 8 testes de `app/tests/leque.spec.ts`:** **6 passam sem uma linha
de edição** — os dois de `anguloDoPonteiro`, o de distância curta, o de tolerância
(12° cai no setor 0), o de fora-do-arco, e os de `fatiaSelecionada` com 4 e com 2
fatias, cujos valores esperados coincidem sob as duas partições. **2 mudam de
valor esperado**: os que afirmam que `posicaoNoArco(0, 4, 100)` nasce exatamente
em cima e `posicaoNoArco(3, 4, 100)` exatamente à esquerda — com ladrilhamento os
centros de `N=4` são 11,25° / 33,75° / 56,25° / 78,75°. Entram testes novos para
`limitesDaFatia` (ladrilha sem sobrepor; soma das larguras = `90 − N·g`) e
`caminhoDoSetor` (gera dois arcos e fecha o caminho).

**Em `LequeMagnetico.tsx`:** `LIMITE_ENTRE_ANEIS` passa de 140 para **173** (o
meio do vão entre `r2 = 170` do principal e `r1 = 176` do secundário).

**Ao rolar × invariante de altura.** O Leme e o letreiro são `fixed`: 0px de
fluxo, sempre.

**Movimento reduzido:** disco e letreiro aparecem sem mola e sem transição; véu
sem fade. Comportamento idêntico.

---

### 4.5 O Reservatório — o que muda (pouco, de propósito)

O `Reservatorio.tsx` **não é reescrito**. Ele continua sendo o instrumento, com a
sua própria água, o seu rótulo escrito e o Respiro exatamente como está.

Mudanças, todas cosméticas:

- `backdrop-blur-xl` (24px) → `backdrop-blur-[20px]` (o valor do mockup). É a
  única superfície do app que mantém `backdrop-filter`, e por isso ganha o
  corredor proibido de bolhas de 210px (§4.1).
- O valor principal ganha a classe `.num` (traz o `--num-brilho`).
- Nada mais. **`ALTURA_RESERVADA`, `ALTURA_CHILDREN`, `MARGEM_CHILDREN` e o
  `height` fixo do wrapper permanecem constantes literais e nenhum valor novo da
  Maré pode entrar nessas contas.**

**Por que o Reservatório mantém água própria** mesmo com o mar atrás: com o nível
alto (ex.: 71%) a linha d'água fica a ~29svh do topo, e o Reservatório vive nos
primeiros ~20svh — ou seja, quase sempre **no céu**. Um header transparente ali
ficaria vazio. O cartão é uma *amostra* do mar, não um recorte geométrico dele; é
o que o mockup faz e é o que dá o momento "o header fura a superfície".

---

## 5. Restrições duras (checklist de implementação)

### 5.1 Invariante de altura (a que já custou um bug)

> **Nenhum elemento pode ter altura NO FLUXO do documento que dependa do
> progresso de scroll.**

O wrapper do `Reservatorio` tem altura constante (`ALTURA_RESERVADA`) e o cartão
compacta **visualmente** por dentro. Se qualquer elemento novo fizer a altura do
documento variar com o scroll, o `overflow-anchor` do Chrome devolve essa
variação como variação de `window.scrollY`, que é a entrada do `useRespiro`: o
laço fecha com ganho > 1 e sinal invertido, e o header oscila para sempre
(medido: `scrollY` 55↔113, cartão 48↔98px).

Como a Maré cumpre: **Mar `fixed`. Leme `fixed`. Letreiro `fixed`. Fio e nós
`absolute`.** As únicas medidas novas no fluxo são constantes (`pl-[22px]` da
seção do dia, o nó de 16px no cabeçalho). Nenhuma delas é função de `p` nem de
`scrollY`.

Corolário: **nenhum ancestral do `<Mar>` pode receber `transform`, `filter` ou
`will-change: transform`** — o `fixed` deixaria de ser relativo à viewport e
voltaria para o fluxo de um bloco de contenção.

### 5.2 Nada de informação existente removida

Todo número, rótulo, badge, estado vazio, filtro, diálogo e gráfico de hoje
continua na tela, com o mesmo texto. As eclusas mantêm gasto, limite, restante,
percentual e `aria-valuetext`. A lista mantém descrição, categoria, conta,
origem e valor. O Reservatório mantém overline, número, delta e rótulo do nível.

### 5.3 Cor nunca é o único portador

Estado do orçamento: escrito ("QUASE NO LIMITE · 90%", "ESTOUROU · 116%").
Estado do mês: escrito no rótulo do nível. Fatia ativa do Leme: nomeada pelo
letreiro. Categoria no nó do fio: o nome já está escrito na legenda do item.

### 5.4 `prefers-reduced-motion` desliga TODA animação ambiente

Desligam: faixas de superfície do mar, bolhas (`display: none`), balanço das
boias, micro-bolhas do fio, ondas do Reservatório, transição do nível do mar,
enchimento das eclusas, mola do Leme e do letreiro, gota. **O listener de scroll
do mergulho nem é registrado.** Permanecem funcionando: Respiro (é gesto do
usuário, não animação), níveis corretos e estáticos, seleção do leque, todos os
diálogos.

### 5.5 Contraste AA nos dois temas

Ver §6.3 para as contas e o orçamento de luminância. Regra operacional derivada:
**no tema claro, nenhum texto em `--text-muted` pode ficar direto sobre o
canvas** — ou está sobre uma boia, ou sobe para `--text-secondary`.

### 5.6 Performance mobile

- Animação ambiente só com `transform`/`opacity`, em elemento composto.
- **Nenhum `backdrop-filter` novo**; o `GlassCard` **perde** o que tinha. Restam
  três no app: Reservatório, letreiro do Leme, e as barras de navegação do
  `AppShell` (que já existiam).
- **Nenhuma animação por item de lista sem teto** — micro-bolhas só nos 3
  primeiros itens do primeiro dia.
- **O mar não custa repaint por quadro:** nível é `transform`, mergulho é
  `opacity` em camada com `will-change`, superfície é `translateX`. Nada de
  `height`, `top`, `filter: blur` animados.
- **O mergulho não passa por estado do React** (§4.1).
- Bolhas: 5, e recortadas para fora das faixas com `backdrop-filter`.

### 5.7 Arquitetura

`lib/` continua a única porta ao backend — a Maré não faz nenhuma consulta. O
`NivelAgua` publicado no contexto do Mar é o mesmo objeto que a página já calcula
com `lib/fluxo.ts`. `lib/leque.ts` continua puro (sem React, sem DOM). CSP
inalterada (nenhum recurso externo novo; todo SVG é inline; a fonte já está em
`index.html`).

---

## 6. Aplicação por tela

### 6.1 Gastos — a tela de referência

**Ganha:** o Mar com nível `nivelDeOrcamento(totalMes, limiteTotal)` — o mesmo
que o Reservatório já usa, publicado no contexto; mergulho ao rolar; boia +
reflexo em todos os `GlassCard`; balanço nos 3 `StatTile`; `.num` no valor do
Reservatório, nos tiles e no centro do donut; **o Fio + nós + micro-bolhas na
lista de lançamentos**; a pílula do total do dia; o Leme no lugar das bolhas.

**Não muda:** navegação de mês, `FiltrosGastos` (chips de período e de
categoria), os 3 `StatTile` e seus números, o donut e sua legenda, as eclusas
(dados, ordem, `role="progressbar"`, `aria-valuetext`, textos de estado), a
lista (descrição, categoria, conta, badge de origem, valor, editar/excluir),
todos os diálogos, o estado vazio, o esqueleto de carregamento, a gota.

### 6.2 Carteira

**Ganha:** o Mar com `nivelDeProporcao(saidasMes, entradasMes, …)` — de novo, o
mesmo nível que o Reservatório já mostra; boia nos cards de conta, no card de
saldo geral, no card de fluxo mensal e no card de movimentações; balanço nos 3
tiles; **Fio + nós em `ListaMovimentacoes`** (mesma geometria de Gastos; o nó da
categoria usa a cor da categoria da movimentação, e entradas usam
`--positive`); Leme.

**Não muda:** saldo geral e a nota de que cartão de crédito não entra, cartões de
conta, os 3 indicadores do mês, o gráfico `FluxoMensal` (6 meses), o filtro
todas/entrada/saída, a contagem, os estados vazios, os diálogos.

**Detalhe do nível:** em Carteira, "cheio" é ruim (gastou tudo que entrou) e o
`nivelDeProporcao` satura em 1 sem estado de `excedido`. O mar segue essa
semântica: corpo d'água sempre `--mare-agua`, sem tinta de alerta. Quem qualifica
é o rótulo escrito, como hoje.

### 6.3 Metas

**Ganha:** o Mar com `nivelDeProporcao(guardado, alvos, …)`; boia + reflexo nos
`CardMeta` e nos 3 tiles; balanço nos tiles; `.num` nos valores; Leme.

**Não muda:** os 3 indicadores (total guardado, soma dos alvos, metas ativas), o
grid de metas com a ordenação ativas-antes-de-concluídas, o anel de progresso e
a projeção dentro do `CardMeta`, o `DetalheMetaDialog` com a lista de aportes, o
estado vazio, a ação padrão do leque (sempre **Nova meta**, decisão do dono), a
gota do aporte.

**Sem Fio:** Metas não tem lista cronológica na página — os aportes vivem dentro
do diálogo de detalhe. Forçar o fio num grid de cards seria decoração sem
estrutura para costurar.

### 6.4 Ajustes — a Maré sem mentir dado

Ajustes **não tem número-síntese** e por isso **não tem Reservatório** — e não
vai ganhar um. O `contasAtivas` que a página já calcula é contagem de mobiliário,
não saúde financeira; promovê-lo a "nível" seria inventar um medidor.

**Como a Maré se manifesta lá: calmaria.** O Mar existe (mesma paleta, mesmo
céu, mesmo mergulho ao rolar), mas **sem linha d'água, sem superfície e sem
bolhas**. Você está no mesmo mundo; simplesmente não há nada para medir nesta
sala. A ausência da linha é a mensagem — e é exatamente a mesma regra que já
governa `temBase: false` em qualquer aba.

**Ganha:** calmaria + mergulho; boia + reflexo no `<header>` de Ajustes (que
passa a ser uma boia, hoje é texto solto), no `tablist` e nos cards das três
abas; o Leme (as 5 ações de hoje, sem anel secundário — inalterado).

**Não muda:** o `<h1>Ajustes</h1>` e o subtítulo, as três abas (Contas,
Categorias, Segurança) com seus `role="tablist"`/`tab`, as listas de contas e de
categorias com editar/arquivar/excluir, o card de 2FA, os diálogos, as 5 ações do
leque (sem "meta", pelo teto ergonômico já registrado no ROADMAP).

### 6.5 Análises e Consultor

Herdam a **calmaria** de graça (o Mar vive no `AppShell`) e a boia nos cards. Não
ganham Reservatório, não ganham Leme, não ganham Fio — exatamente como hoje. Em
Consultor a calmaria é a escolha certa por si: um fundo animado atrás de uma
conversa é ruído.

### 6.6 Fora do `AppShell`

`LoginPage`, `DesafioMfa` e `CompartilharPage` **não recebem a Maré**. Continuam
no `bg-canvas` com os blobs radiais. A única diferença é o `GlassCard` sem blur.

---

## 7. Contraste — o orçamento de luminância

O mergulho é a única camada da Maré que muda o fundo o suficiente para ameaçar o
AA, e no tema **claro** ele o faz na direção errada (escurece um fundo claro).

**Estado de hoje, medido:** `--text-muted` `#666a82` sobre o canvas `#eef1f7` dá
**4,70:1**. Margem sobre o mínimo de 4,5: praticamente zero. Qualquer véu quebra.

**Por isso duas coisas mudam juntas:**

1. `--text-muted` claro escurece para `#5f637b`.
2. O `--mare-agua-funda` claro cai dos valores do mockup (`0.14`/`0.16`) para
   `0.07`/`0.08`.

**Pior caso recalculado** (pé da tela, `--mare-agua` em 0.10 + mergulho em 1.0 →
canvas efetivo ≈ `rgb(209 210 231)`):

| Par | Resultado |
|---|---|
| `--text-secondary` `#565a72` sobre o canvas | **4,55:1** ✓ |
| `--text-muted` `#5f637b` sobre `--glass-bg` (boia) | **4,97:1** ✓ |
| `--text-muted` `#5f637b` sobre o canvas nu | 3,97:1 ✗ → **por isso a regra de §5.5** |
| `--text-primary` sobre qualquer um | folgado ✓ |

No tema escuro o mergulho **aumenta** o contraste (o fundo vai para `#070912`);
`--text-muted` `#7d84a3` sobre ele dá ≈5,3:1 ✓.

**Se a medição real discordar destas contas, a alavanca é o alfa de
`--mare-agua-funda`, nunca clarear os tokens de texto.**

---

## 8. Riscos e o que fica de fora

### 8.1 Riscos

- **`backdrop-filter` do Reservatório sobre um fundo que agora anima.** Mitigado
  (corredor de bolhas de 210px no topo; blur em 20px; é uma única superfície),
  mas a faixa de superfície de 30px ainda pode passar por baixo do header quando
  o nível está alto, forçando refiltro. **Plano B, se o trace reprovar:** congelar
  a animação das faixas enquanto a linha d'água estiver dentro da faixa vertical
  do Reservatório.
- **Cinco animações infinitas permanentes** (2 faixas + 5 bolhas + 3 balanços +
  as 2 ondas do Reservatório). Todas de `transform`, mas em aparelho modesto a
  soma pesa. Se aparecer queixa de bateria: pausar o Mar com
  `IntersectionObserver`/`visibilitychange` — o mesmo risco já registrado no
  ROADMAP para as ondas.
- **Perda do blur no `GlassCard`** atinge três telas fora da Maré (Login, MFA,
  Compartilhar). Avaliado como aceitável; se incomodar, a saída é uma variante
  `boia` no `GlassCard`, não trazer o blur de volta para dentro da Maré.
- **Mergulho e leitura de listas longas.** Numa lista de 80 lançamentos o
  mergulho satura em 700px e o resto da página fica no fundo mais escuro. É por
  desenho, mas é a hipótese menos testada da direção.
- **A geometria do Leme muda a mira.** Zonas ladrilhadas de 18° são mais
  estreitas que a partição atual nas pontas. Quem já usa vai sentir. É o preço de
  o desenhado e o selecionado serem a mesma coisa.
- **Continua sem cobertura de gesto touch real** na suíte (risco herdado): todos
  os testes do leque usam ponteiro mouse.

### 8.2 Explicitamente fora de escopo agora

- **Refração de verdade** (deslocamento óptico do que está atrás da boia). Exige
  `backdrop-filter` com filtro SVG por cartão — caro demais. A refração é
  sugerida só pela sombra colorida `--boia-reflexo`.
- **Cáusticas** (o padrão de luz do fundo de piscina). Custa textura animada em
  tela cheia.
- **Marola e contagem animada do número na gota** (pendência (b) do ROADMAP).
  Continua fora.
- **Destaque temporário do lançamento novo na lista** (pendência (f)). Continua
  fora — mas o Fio abre caminho para ele (o nó do item novo pulsando uma vez) e
  esse é o lugar certo para fazê-lo depois.
- **Chips de período dentro do Respiro** (pendência (d), a prop `children` do
  `Reservatorio` que ninguém usa). Fora: mexer no Respiro é mexer no que causou o
  tremor.
- **Feixe direcional do Leme** (pendência (e)). Com fatias sólidas que se pintam
  inteiras, o feixe perdeu a razão de existir. Considerar **cancelada**, não
  adiada.
- **Fio em Metas.** Sem lista cronológica na página, não há o que costurar.
- **Navegação de mês acessível com o header compacto.** Limitação registrada no
  ROADMAP, mantida — a Maré não a piora nem a resolve.

---

## 9. Critérios de aceitação

Verificáveis por teste automatizado ou por inspeção dirigida. Os testes visuais
seguem o padrão de `app/tests/visual/` (Chromium real + `mock-rest.ts`, relógio
congelado em julho/2026).

1. **Invariante de altura.** Em `/gastos` com ≥20 lançamentos,
   `document.documentElement.scrollHeight` é **idêntico** com `scrollY` em 0, 60,
   120 e 400. E, rolando 0→160px em passos de 8px, `scrollY` nunca regride.
2. **O Mar não passa por React.** Inspeção: o handler de scroll do `Mar.tsx`
   escreve **apenas** `ref.current.style.opacity` dentro de um `rAF` coalescido —
   nenhum `setState`, nenhuma escrita em custom property do `documentElement`.
   Teste: rolar 800px muda `getComputedStyle(marFundo).opacity` de `0` para `1`.
3. **Nível é transform.** Inspeção: o bloco de água usa `transform: translateY`;
   `height`, `top` e `inset` não aparecem em nenhuma transição do `Mar.tsx`.
4. **Contraste AA**, por script Playwright, nos **dois temas**, com `scrollY`
   além do curso do mergulho: (a) `--text-secondary` sobre o canvas ≥ 4,5:1;
   (b) `--text-muted` sobre `--glass-bg` ≥ 4,5:1; (c) o rótulo do nível sobre a
   água do Reservatório ≥ 4,5:1; (d) o texto da pílula do dia ≥ 4,5:1. Repetir
   com o mar nos estados `normal`, `alerta` e `excedido`.
5. **Movimento reduzido.** Com `prefers-reduced-motion: reduce`:
   `animation-name` é `none` nas faixas de superfície, nas ondas do Reservatório
   e nos balanços; as bolhas não estão no DOM renderizado (`display: none`);
   rolar 800px deixa `marFundo.opacity === '0'`; a gota não aparece ao salvar; o
   Respiro **continua** funcionando.
6. **Leme — geometria.** `app/tests/leque.spec.ts`: 6 testes passam **sem
   edição**; 2 são reescritos para os centros ladrilhados; entram testes de
   `limitesDaFatia` (setores não se sobrepõem; soma das larguras = `90 − N·g`) e
   de `caminhoDoSetor` (dois arcos, caminho fechado). Novo: distância 50px (entre
   a antiga `DISTANCIA_MINIMA` e o raio interno de 64) devolve `null`.
7. **Leme — comportamento preservado.** `app/tests/visual/leque-toque.spec.ts`
   continua verde **sem edição**. Asserções novas:
   `getComputedStyle(fab).touchAction === 'none'`;
   `getComputedStyle(leme).pointerEvents === 'none'`; nenhum `<path>` do Leme tem
   `tabindex`; o escudo de clique continua sendo armado no escopo do módulo
   (inspeção).
8. **Fio não muda a árvore de acessibilidade.** Snapshot de acessibilidade da
   seção "Lançamentos" idêntico ao de hoje: mesmos `role`, mesmos nomes
   acessíveis, mesma ordem de foco. Todo elemento do fio é `aria-hidden`.
9. **Teto de animação por lista.** Com 40 lançamentos renderizados, o número de
   elementos com `animation-name: micro-bolha` é **≤ 3**.
10. **Ajustes não mente.** Em `/ajustes`: nenhum `[data-testid="reservatorio"]`,
    nenhum elemento de superfície do mar (`[data-mare-superficie]`), e o Mar em
    calmaria (bloco de água ausente). O `<h1>Ajustes</h1>` e as três abas
    permanecem.
11. **Nada removido.** Diff dos textos visíveis de Gastos, Carteira, Metas e
    Ajustes antes/depois: nenhuma string a menos.
12. **Sem overflow horizontal** em 320, 390 e 1024px — inclusive com o Leme
    **aberto** (o teste atual só cobre fechado).
13. **Portões do projeto:** `npm run lint` com zero avisos `jsx-a11y`,
    `npm run build` verde (CSP + `tsc -b` strict), `npm test` verde.
14. **Performance.** Trace do DevTools de 5s parado em `/gastos` (mobile
    emulado, 4× CPU throttle): sem *Layout* e sem *Paint* recorrentes por quadro
    atribuíveis ao Mar, e ≥55 fps médios. Se reprovar, aplicar o Plano B de §8.1
    — nunca desligar a linha d'água.
