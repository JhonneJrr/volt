# Direção visual do polimento do Volt Empresa (pós nav-retrátil)

- **Data:** 2026-08-27
- **Origem:** skill `frontend-design`, invocada como o **portão obrigatório**
  (Tarefa 1 de `docs/superpowers/plans/2026-08-27-polimento-visual-empresa.md`)
- **Status:** fechado. As Tarefas 2, 3, 6, 7, 8 e 9 **copiam daqui e não
  re-decidem**.
- **Molde:** `docs/superpowers/plans/2026-08-26-nav-retratil-direcao-visual.md`
  (a direção da rodada anterior, mesma estrutura §0–§8).
- **Arquivos lidos para fechar cada número:** `app/src/index.css` (`:25-111`
  `:root`; `:113-190` `.dark`; `:201-311` `.tema-empresa`; `:313-378`
  `.dark .tema-empresa`; `:384-451` `@theme`; `:458-462` durações; `:660-671`
  `.led-novra` + `pulso-led`; `:725-758` `prefers-reduced-motion`),
  `TopbarEmpresa.tsx`, `PaletaComandos.tsx:119-138`,
  `DrawerDetalhes.tsx:128-148`, `ContasPage.tsx`, `HierarquiaPage.tsx`,
  `AddContaDialog.tsx:183-235`, `GlassCard.tsx`, `charts/palette.ts:19-30`,
  `ui/Icone.tsx:162-169`.

---

## §0 · O que este documento é

O plano fechou o **quê**. Este documento fecha o **como**, em valores que se
copiam: hex, px, ms, nome de classe exata. Onde ele diz um número, esse número é
o número — não um ponto de partida para a implementação re-abrir.

Todo valor aqui ou já existe em `app/src/index.css`, ou é aritmética sobre uma
medida que o plano fixou, ou é uma cor cujo contraste foi **calculado**, não
estimado (as razões de contraste em §3.1 e §5 saíram de WCAG 2.1 relative
luminance, compostas sobre o `--bg-base` de cada tema quando a superfície é
translúcida). Nenhuma string de classe veio de template pronto — o `cn()` deste
projeto é `join(' ')` puro e a classe da base vence a que se passa.

---

## §1 · A direção, em uma frase

**Esta rodada não acrescenta nada — ela tira duplicata e assume o que falta.**

O Volt Empresa hoje diz a mesma coisa duas vezes em quase toda tela: a Topbar dá
bom-dia e a página logo abaixo se apresenta de novo; o nome do setor aparece
como texto e outra vez dentro do `<select>` ao lado; a caixa de criação empurra a
coluna para baixo para dizer o que um popover diria por cima. O trabalho é
**subtração**: some a saudação, somem oito `<h1>`, some a caixa que empurra.

E há exatamente **uma adição** em toda a rodada — o LED âmbar de "em
desenvolvimento". Ela é o contrapeso honesto da subtração: um produto que apara
redundância precisa, no mesmo gesto, admitir onde ainda está incompleto. Por isso
a ousadia inteira desta direção mora ali (§2), e todo o resto é o vocabulário que
já existe, medido melhor.

**Cor.** Uma cor nova no projeto inteiro: o âmbar de aviso (§3.1). Nada mais.

**Tipografia.** Nenhuma face nova, nenhuma escala nova. A única mudança é de
**peso**, e para menos: o `<h1>` da Topbar cai de 800 para 700 (§3.2).

---

## §2 · O elemento memorável: o LED que herda a batida da assinatura

A ousadia mora em **um** lugar: `.led-wip` **não ganha animação própria — ele
reusa `pulso-led`, a keyframe da assinatura do estúdio** (`index.css:664-671`).

```
       .led-novra  ·  rodapé              .led-wip  ·  nav + paleta + <h1>
       "desenvolvido por NOVRA"           "esta tela ainda não está pronta"
              ●  bg-accent                       ●  bg-warning
              └── pulso-led 2.8s ──────────────────┘
                        (a MESMA batida)
```

O app se chama Volt e a marca dele já pulsa: a única animação de identidade do
projeto é um LED de standby de 5px. Reaproveitar essa batida para dizer "esta
tela ainda não está pronta" faz as duas frases saírem da mesma boca. Não é
economia de código — é o que dá **sentido** à admissão: quem assina é quem avisa.

Três coisas fazem isso funcionar, e as três são regra, não gosto:

1. **A keyframe não é duplicada.** `.led-wip` declara só
   `animation: pulso-led 2.8s ease-in-out infinite;`. Uma segunda keyframe com os
   mesmos quadros seria a mesma batida escrita duas vezes, livre para divergir.
2. **A cor é a única diferença.** `bg-accent` → `bg-warning`. Mesmo tamanho de
   base (5px), mesmo `rounded-full`, mesmo `aria-hidden`, mesmo `shrink-0`.
3. **O texto nunca pisca.** O precedente do `.led-novra` (`index.css:660-663`) já
   fixou isso e vale igual aqui: oscilar a opacidade da frase quebraria o
   contraste AA no meio do ciclo. Só `opacity` e `transform`, num elemento
   decorativo, fora da árvore de acessibilidade.

**O que sustenta a ideia, e por isso é restrição:** o LED aparece nas **três**
superfícies que nomeiam a página (barra, `Ctrl+K`, `<h1>` da Topbar) a partir de
**um** booleano em `itensDeNavegacao.ts`. Se alguma das três superfícies não o
mostrar, o aviso vira um detalhe de uma tela em vez de uma propriedade da página,
e a ideia morre.

---

## §3 · As quatro decisões

### 3.1 · `--warning` / `--warning-soft` — **`#a4500a` no claro, `#f0b254` no escuro**

#### Os valores, um por bloco de tema

| Bloco | Linha do `--negative` vizinho | `--warning` | `--warning-soft` |
|---|---|---|---|
| Pessoal claro (`:root`) | `index.css:69` | `#a4500a` | `rgb(240 167 59 / 0.12)` |
| Pessoal escuro (`.dark`) | `index.css:157` | `#f0b254` | `rgb(240 167 59 / 0.16)` |
| Empresa claro (`.tema-empresa`) | `index.css:227` | `#a4500a` | `rgb(240 167 59 / 0.13)` |
| Empresa escuro (`.dark .tema-empresa`) | `index.css:339` | `#f0b254` | `rgb(240 167 59 / 0.13)` |

**O alfa de cada `-soft` é o alfa do `--negative-soft` do MESMO bloco**, copiado
linha a linha (0.12 / 0.16 / 0.13 / 0.13). Isso corrige o `0.13` uniforme que o
plano usou como placeholder de formato: o par âmbar passa a ter exatamente o
mesmo peso visual que o par vermelho tem naquele tema, em vez de um peso próprio.

O RGB `240 167 59` **não é inventado**: é o mesmo de `--alerta-soft`
(`index.css:74` e `:162`) e do terceiro `radial-gradient` do `--bg-canvas` do
Empresa (`:206`, `:318`). O âmbar claro `#a4500a` parte do `--agua-alerta` que
já está no arquivo (`:80`, `:91`) — `rgb(180 83 9)`, ou seja `#b45309` —
**escurecido um passo** para cruzar AA também contra o canvas (ver a tabela
abaixo). Escurecer um token existente por medição, com o motivo escrito ao
lado, é o que este arquivo já fez duas vezes com `--text-muted`
(`index.css:53-57`).

#### Contraste conferido — calculado, não estimado

Superfícies efetivas usadas na conta (as do Pessoal são translúcidas e foram
compostas sobre o `--bg-base` do próprio tema):

| Tema | `--surface` efetivo | `--surface-strong` efetivo | canvas |
|---|---|---|---|
| Pessoal claro | `#f7f9fb` | `#fbfbfd` | `#eef1f7` |
| Pessoal escuro | `#1a1c25` | `#23262e` | `#0b0e17` |
| Empresa claro | `#ffffff` | `#ffffff` | `#f1eefb` |
| Empresa escuro | `#1e1c29` | `#232032` | `#0b0a12` |

| Tema | `--warning` | vs `--surface` | vs `--surface-strong` | vs canvas |
|---|---|---|---|---|
| Pessoal claro | `#a4500a` | **5.33:1** | **5.45:1** | **4.98:1** |
| Pessoal escuro | `#f0b254` | **9.06:1** | **8.07:1** | **10.28:1** |
| Empresa claro | `#a4500a` | **5.63:1** | **5.63:1** | **4.92:1** |
| Empresa escuro | `#f0b254` | **8.94:1** | **8.46:1** | **10.50:1** |

**Os doze valores cruzam AA (4.5:1) para texto normal.** O canvas entrou na
conta de propósito e é o que decidiu o hex: o LED do `<h1>` da Topbar (Tarefa 3,
Step 5) **não vive dentro de card nenhum** — a Topbar é um `<div>` sem fundo,
direto sobre `bg-canvas`. Com o `#b45309` cru do arquivo a razão contra o canvas
seria 4.44:1 (Pessoal) e 4.39:1 (Empresa): passaria em 1.4.11 (3:1, objeto
gráfico não-textual, que é o mínimo que um ponto de 6px de fato precisa) mas
reprovaria se alguém escrevesse `text-warning` ali depois. Um token que só é
seguro em metade dos lugares onde vai cair é uma armadilha. `#a4500a` é seguro em
todos.

Para calibrar: no Empresa claro `--negative` (`#c22a45`) dá 5.66:1 sobre a
superfície. O âmbar novo entra com **5.63:1** — a mesma família de peso, não uma
exceção mais fraca.

#### Por que um token NOVO, e não reusar `--alerta`

`--alerta` já existe e já é âmbar (`index.css:72-74`, `:160-162`). Ele **não
serve**, por dois motivos medidos:

1. **`--alerta` claro (`#e79a1f`) dá 2.32:1 sobre branco.** Reprova AA por larga
   margem. Ele foi afinado para **preenchimento** (a família `--agua-*`/`--mare-*`
   é irmã dele), não para tinta sobre superfície clara.
2. **`--alerta` não está declarado em nenhum dos dois blocos de `.tema-empresa`.**
   O Empresa herda hoje o âmbar do Pessoal por acidente de cascata.

O arquivo já separa "tinta" de "água" em toda parte (`--negative` × `--agua-excedida`,
`--accent` × `--mare-onda-a`). `--warning` entra como a **tinta** de aviso, ao
lado do `--alerta` de preenchimento — não é um segundo âmbar redundante, é a
metade que faltava do par. **No escuro os dois convergem** (`#f0b254` é
literalmente o `--alerta` escuro): sobre fundo escuro um âmbar claro tem folga de
sobra e não há por que existirem dois. A divisão só é necessária no claro, onde a
luminância do âmbar briga com o branco. Isso está registrado aqui para que
ninguém "conserte" a coincidência depois.

#### A ponte — a parte que o plano esqueceu, e que é obrigatória

O plano (Tarefa 2, Step 3) manda declarar `--color-warning: var(--warning)` só no
`@theme`. **Não basta.** `index.css:243-257` documenta o porquê em detalhe: o
`var()` da ponte é resolvido **uma vez**, no elemento onde a ponte foi declarada
(`:root`), e o valor já resolvido é o que herda; reescopar só o token bruto num
`.tema-empresa` mais fundo no DOM não refaz a substituição. Foi assim que o lado
Empresa ficou com `--accent` certo e `--color-accent` errado, confirmado por
instrumentação.

Portanto a ponte vai em **três** lugares, não um:

```css
/* 1. @theme -> :root, ao lado de --color-negative (index.css:446-447) */
  --color-warning: var(--warning);
  --color-warning-soft: var(--warning-soft);

/* 2. dentro de .tema-empresa, ao lado de --color-negative (index.css:274-275) */
/* 3. dentro de .dark .tema-empresa, idem (index.css:369-370)               */
```

**Hoje a omissão seria silenciosa** — o `--warning` do Empresa é igual ao do
Pessoal, então a ponte congelada entregaria o valor certo por coincidência. É
exatamente por isso que ela precisa ser escrita agora: no dia em que alguém
afinar o âmbar do Empresa, `bg-warning` continuaria mostrando o do Pessoal, sem
erro nenhum no console.

#### Movimento reduzido

`.led-wip` entra no bloco `@media (prefers-reduced-motion: reduce)` que já trata
`.led-novra` (`index.css:745-750`), com o mesmo par `animation: none; opacity:
0.8;`. Aqui é o bloco **certo** (ao contrário de §5.14 da direção anterior, que
recusou mexer nele): o comentário de `:725` diz que ele cobre o que está *sem
camada*, e `.led-wip` é uma classe CSS crua com `animation`, exatamente como o
irmão dele duas linhas acima. Aceso e estável não perde informação nenhuma — o
LED nunca foi o portador do aviso sozinho, o `title="Em desenvolvimento"` é.

---

### 3.2 · Cabeçalho consolidado — **herda a geometria, muda um peso e um tamanho de ícone**

O bloco inteiro, fechado:

```jsx
<div className="mr-auto flex items-center gap-3.5">
  {TituloIcone && (
    <span
      aria-hidden
      className="flex size-11 shrink-0 items-center justify-center rounded-glass-sm bg-accent-soft text-accent-strong"
    >
      <TituloIcone size={20} />
    </span>
  )}
  <div>
    <h1 className="m-0 flex items-center gap-2 text-lg font-bold tracking-tight text-text-primary sm:text-xl">
      {tituloDaPagina}
      {itemAtual?.emDesenvolvimento && (
        <span aria-hidden className="led-wip size-[6px] shrink-0 rounded-full bg-warning" title="Em desenvolvimento" />
      )}
    </h1>
    <p className="m-0 mt-0.5 text-[13px] text-text-secondary">{nomeEmpresa}</p>
  </div>
</div>
```

**Três mudanças frente ao bloco "de partida" do plano, e só três.**

| # | O quê | De | Para | Por quê |
|---|---|---|---|---|
| 1 | Peso do `<h1>` | `font-extrabold` (800) | **`font-bold` (700)** | Os oito `<h1>` que estão sendo removidos das páginas eram todos `text-xl font-bold` (`ContasPage.tsx:150`, `HierarquiaPage.tsx:157`, e os demais do Step 4 da Tarefa 3). Este `<h1>` **é** aqueles títulos mudando de lugar, então carrega o peso deles. O 800 era certo para "Bom dia" — duas palavras de cortesia que precisavam de calor. É alto demais para um rótulo de casca que aparece em toda tela e nunca muda de tamanho. |
| 2 | Tamanho do ícone | `size={21}` | **`size={20}`** | 21 é o único ícone ímpar do app; veio do protótipo v4 junto com a saudação. O botão `Menu` que fica 16px à esquerda, **na mesma linha**, é `size={20}` (`TopbarEmpresa.tsx:68`). Dois ícones vizinhos com 1px de diferença é ruído sem intenção. |
| 3 | Plate sem ícone | sempre renderiza | **`{TituloIcone && …}`** | `itensParaNav().find(...)` pode não casar (rota fora da lista). O bloco do plano renderizaria um quadrado tingido de 44px vazio. Sem ícone, não há plate. |

**O que NÃO muda, e é decisão, não omissão:**

- **`size-11` (44px) e `rounded-glass-sm` (16px)** ficam. A caixa é o alvo de
  toque de referência da casca e o raio é o do design system para chip/plate.
- **`bg-accent-soft text-accent-strong` fica.** Considerou-se dar destaque
  próprio ao ícone da página (§5.5). Recusado: o ícone é **redundante no
  desktop** — a barra já mostra o mesmo ícone com a régua de ativo 256px à
  esquerda — e **load-bearing no mobile**, onde a barra é uma gaveta fechada e
  este é o único ícone da página na tela. Um elemento que é redundante em metade
  dos casos não é onde se gasta orçamento de design. Gastá-lo aqui também
  brigaria com §2, onde a ousadia já foi alocada.
- **`text-[13px] text-text-secondary` na linha da empresa fica.** Considerou-se
  demover para `text-text-muted` (§5.6). **Recusado por medição:** `--text-muted`
  no Empresa claro é `#918dab`, que dá **3.18:1** sobre `--surface` e **2.78:1**
  sobre o canvas — reprova AA. `--text-secondary` (`#5b5770`) dá **6.04:1** sobre
  o canvas, que é onde a Topbar de fato vive.
- **`gap-3.5` (14px) entre plate e texto, `mt-0.5` (2px) entre `<h1>` e linha da
  empresa** ficam. São as proporções que a saudação já tinha; o bloco não mudou
  de tamanho, só de conteúdo.

**O `gap-2` novo no `<h1>`** existe só para o LED: 8px entre a última letra do
nome da página e o ponto de 6px. É o mesmo passo de 8px que separa o LED do
`<h1>` no header que a Tarefa 2 escreve.

---

### 3.3 · Popover de criação — **288px, `bg-surface-strong` + `shadow-glass-lg`, 8px do gatilho**

#### Elevação — a fonte exata é `DrawerDetalhes.tsx:146`

```
absolute left-0 top-full z-40 mt-2 flex w-[min(288px,92vw)] flex-col gap-3
rounded-glass-sm border border-border-glass bg-surface-strong p-4 shadow-glass-lg
```

| Peça | Valor | Fonte exata copiada |
|---|---|---|
| Fundo | `bg-surface-strong` | `DrawerDetalhes.tsx:146` |
| Sombra | `shadow-glass-lg` | `DrawerDetalhes.tsx:146` **e** `PaletaComandos.tsx:133` (os dois concordam) |
| Borda | `border border-border-glass` | `PaletaComandos.tsx:133` |
| Largura | `w-[min(288px,92vw)]` | construção `w-[min(Npx,92vw)]` de `PaletaComandos.tsx:133` |
| Raio | `rounded-glass-sm` (16px) | `@theme` `index.css:407` — o balde "badges, chips, cards pequenos" |
| Padding | `p-4` | `GlassCard.tsx` `paddingMap.sm` |
| Desfoque | **nenhum** | ver abaixo |

**`bg-surface-strong` e não o `bg-surface` da paleta** — e a diferença só existe
no escuro, que é justamente onde ela decide. No Empresa claro `--glass-bg` e
`--glass-bg-strong` são os dois `#ffffff` (`index.css:209-210`): tanto faz. No
escuro são `#1e1c29` e `#232032`: um popover em `bg-surface` flutuando sobre um
`GlassCard` que também é `bg-surface` (o `AbaSetores` está cheio deles) teria
**exatamente o mesmo chão do que está por baixo**, e a única separação seria a
sombra — que no escuro é `rgb(0 0 0 / 0.7)`, invisível contra `#1e1c29`.
`surface-strong` é mais claro que `surface` no escuro: mais perto da luz, que é o
sinal correto de elevação. A paleta pode usar `bg-surface` porque ela tem um véu
escurecendo tudo por baixo; este popover não tem véu.

**Sem `backdrop-blur`,** ao contrário de `DrawerDetalhes.tsx:146`. Mesmo motivo já
registrado em §5.16 da direção anterior: `--glass-bg-strong` é opaco nos dois
temas do Empresa (`#ffffff` / `#232032`), então o desfoque promoveria uma camada
composta do tamanho do painel para não produzir efeito nenhum.

**`z-40`.** A escada de sobreposição do app, de baixo para cima: `<main>`
(`z-auto`) → trilho da nav (`lg:z-30`) → **popover (`z-40`)** → paleta `Ctrl+K`,
`DrawerDetalhes`, `Dialog`, Gaveta (`z-50`). O popover precisa cobrir o `<main>` e
o trilho (ele abre na coluna colada à barra), e precisa ficar **abaixo** da
paleta: abrir `Ctrl+K` com um popover aberto tem de cobrir o popover, não o
contrário. Divide `z-40` com `InstallPrompt`, que nunca coexiste nesta região.

#### Distância do gatilho — **`mt-2`, 8px**

Confirmado, não herdado por inércia. 4px (a distância do tooltip da Trilha) está
errado aqui: lá os 4px existiam para o painel **encostar** no trilho e ler como
continuação da linha. Aqui o efeito desejado é o oposto — o popover tem sombra e
borda próprias e precisa ler como objeto **separado**, flutuando. Com 4px ele
quase toca a coluna e passa a parecer um acordeão expandindo a lista, que é
exatamente a leitura de que a Tarefa 7 está fugindo. 8px é o menor passo da
escala que produz "por cima" em vez de "dentro".

#### Largura — **a mesma nas duas formas**

288px com campo de nome só (Cargo, Categoria) **e** com nome + ícone + cor
(Setor). É o mesmo controle, no mesmo lugar, aberto pelo mesmo gesto: dois
larguras diferentes fariam parecer dois componentes. O que muda entre as formas é
**altura**, e só.

Conferência de que não vaza do `<main>` (o brief proíbe mecanismo de flip):

| Viewport | Padding do painel de aba | Espaço útil | Popover | Sobra |
|---|---|---|---|---|
| 1280px | `lg:px-8` (32px) | — | 288px, ancorado em `left-0` da coluna de 224px | invade 64px do painel vizinho, que é o objetivo |
| 640px | `px-6` (24px) | 592px | 288px | 304px |
| 360px | `px-6` (24px) | 312px | 288px | 24px |
| 320px | `px-6` (24px) | 272px | `min(288, 92vw)` = 288px | ocupa x=24..312 de 320 — **cabe, sem rolagem horizontal** |

`absolute left-0 top-full` e nada mais. Sem flip, sem detecção de colisão, sem
medir a viewport em JS.

#### Layout dos campos — **empilhado sempre, na ordem nome → ícone → cor → ações**

Não há variante lado-a-lado. Com `p-4`, restam **256px** de conteúdo; qualquer
par de colunas com alvo de toque decente não cabe. Empilhar também mantém a forma
"só nome" como um prefixo literal da forma "nome + ícone + cor" — a mesma
sequência, truncada, em vez de dois arranjos diferentes.

**Ícone e cor copiam `AddContaDialog.tsx:183-235` quase verbatim** — o seletor de
ícone+cor deste projeto já existe e é este. As duas únicas adaptações, ambas por
aritmética de largura:

| Peça | `AddContaDialog` | Popover (288px) | Conta |
|---|---|---|---|
| Grade de ícones | `grid grid-cols-6 gap-2 sm:grid-cols-8` | **`grid grid-cols-5 gap-2`** | 256px, 5 colunas, 4 vãos de 8px → célula de **44,8px**. Com 6 colunas a célula cairia para 36px, abaixo do mínimo de 44px que a casca usa. Mesma regra ("mais colunas que ainda mantenham a célula em 44px"), container mais estreito, número diferente. |
| Altura da grade | sem limite (12 ícones) | **`max-h-[148px] overflow-y-auto`** | `ICONES_CATEGORIA` tem **47** ícones (`Icone.tsx:162-169`) = 10 linhas. 148px = 3 linhas (3×44 + 2×8), que é o que mantém o popover abaixo de ~450px de altura. |
| Grade de cores | `flex flex-wrap gap-2.5` + `size-8 rounded-pill` | **idêntico** | `CATEGORICAL_PALETTE` tem 10 cores (`charts/palette.ts:19-30`); em 256px quebram em 6+4, duas linhas, 74px. Cabe sem limite nem rolagem. |

O resto vai verbatim: `<fieldset>` + `<legend className="mb-1 text-sm font-medium
text-text-secondary">`, botões com `role="radio" aria-checked`, ativo em
`border-accent bg-accent-soft text-accent-strong`, cor ativa em `ring-2
ring-text-primary ring-offset-2 ring-offset-surface-strong`, e
`focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2`
em cada célula.

> **Correção obrigatória para a Tarefa 8.** O teste escrito no plano procura
> `getByRole('group', { name: /Ícone/ })`. O padrão estabelecido é
> **`role="radiogroup"`** (`AddContaDialog.tsx:185` e `:214`), que é um papel
> ARIA **distinto** de `group` e **não casa** com `getByRole('group')`. O teste
> deve procurar `getByRole('radiogroup', { name: /Ícone/ })`. Não troque o
> componente para `role="group"` para o teste passar — `radiogroup` é o papel
> correto para uma escolha única entre opções mutuamente exclusivas.

Valores padrão pré-selecionados ao abrir: `ICONES_CATEGORIA[0]` e
`CATEGORICAL_PALETTE[0]` — os mesmos que `CategoriasDoSetor.tsx:159-160` já usa
ao criar. Salvar sem tocar em nada é um caminho válido e já testado.

---

### 3.4 · Aba Cargo — **replica `ContasPage`, e o que a replica revela**

**Sim: replica o padrão de `ContasPage`.** A skill não recomendou outra coisa, e
o motivo é que a reclamação ("mal estilizada", sem defeito nomeado) tem uma causa
concreta que a comparação com `ContasPage` expõe de imediato.

**O defeito é assimetria de material.** Em `AbaCargos` (`HierarquiaPage.tsx:488-596`)
a coluna da direita é um `GlassCard padding="lg"` e a coluna da esquerda
(`ListaCargos`, `:614`) é uma `<div>` nua — botões soltos sobre o canvas, ao lado
de um cartão. As outras duas abas não fazem isso: `AbaSetores` põe **tudo** em
`GlassCard padding="sm"` (`:746`), e `ContasPage` põe **tudo** num único
`GlassCard` (`ContasPage.tsx:157`). A aba Cargo é a única tela do Empresa em que
metade do conteúdo flutua e a outra metade não.

As cinco mudanças, todas com valor fechado:

1. **`ListaCargos` ganha `GlassCard padding="sm"`** (`p-4`) como raiz, no lugar da
   `<div>` nua. `padding="sm"` e não `"lg"`: é a coluna estreita, e é o mesmo
   padding que `AbaSetores` já usa para os cards dela. As duas colunas passam a
   ser o mesmo material.
2. **Largura da coluna: `lg:w-56` (224px) fica.** Não é o problema, e mexer nela
   mexeria no popover de §3.3, que já está ancorado nela.
3. **Gap entre as colunas: `gap-4` (16px) fica.** É o mesmo `gap-4` de
   `AbaSetores.:720`. `ContasPage` usa `gap-6`, mas ali é entre blocos empilhados
   de página inteira, não entre duas colunas de um mesmo painel.
4. **O rótulo "Cargos" (`:616`) fica exatamente como está:** `text-xs
   font-semibold tracking-wide text-text-muted uppercase`. É o mesmo vocabulário
   de rótulo-de-seção que `DetalheCargoSomenteLeitura` já usa duas vezes
   (`:671`, `:676`) — a coluna e o painel passam a ser rotulados pela mesma voz.
   **Não vira um `Eyebrow`:** `Eyebrow` carrega código de microprocesso e a
   página já tem um (`3.1 · matriz de alçadas`, `:159`); um segundo e um terceiro
   diluiriam o primeiro.
5. **O gatilho "Novo cargo" ganha anel de foco.** `HierarquiaPage.tsx:648` hoje é

   ```
   mt-1 flex min-h-11 items-center gap-1.5 rounded-glass-sm px-3.5 text-left text-sm
   font-semibold text-accent-strong hover:bg-surface-hover
   ```

   — **sem nenhuma classe `focus-visible:`**. É um botão real, alcançável por
   `Tab`, hoje invisível ao teclado. Acrescentar, sem tocar no resto:

   ```
   focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2
   ```

   (a mesma string que os `<button>` de cargo logo acima já usam, `:625`).

**A régua do cargo selecionado não muda um caractere** (`:627`):
`bg-accent-soft font-semibold text-accent-strong shadow-[inset_3px_0_0_var(--color-accent-strong)]`.
É a mesma régua de margem da barra de navegação — o único traço de marca da casca
— e ela é a razão pela qual a lista já lê corretamente como "coluna com um item
ativo". Trocá-la por pílula, cartão selecionado ou borda cheia está recusado em
§5.9.

**Nada em `EditorDeCargo.tsx` muda.** Ele já vive dentro do `GlassCard` da direita
e a reclamação não o alcança.

---

## §4 · Ficha para as tarefas que consomem

Nenhuma string abaixo veio de template pronto.

**`index.css` — 4 blocos de tema (Tarefa 2):**
```css
  --warning: #a4500a;                      /* :root e .tema-empresa  */
  --warning-soft: rgb(240 167 59 / 0.12);  /* :root (alfa do --negative-soft vizinho) */
  --warning-soft: rgb(240 167 59 / 0.13);  /* .tema-empresa                           */
  --warning: #f0b254;                      /* .dark e .dark .tema-empresa             */
  --warning-soft: rgb(240 167 59 / 0.16);  /* .dark                                   */
  --warning-soft: rgb(240 167 59 / 0.13);  /* .dark .tema-empresa                     */
```

**`index.css` — ponte, nos TRÊS lugares (§3.1):**
```css
  --color-warning: var(--warning);
  --color-warning-soft: var(--warning-soft);
```

**`index.css` — classe e movimento reduzido:**
```css
.led-wip { animation: pulso-led 2.8s ease-in-out infinite; }
/* dentro do @media (prefers-reduced-motion: reduce) existente, ao lado de .led-novra: */
  .led-wip { animation: none; opacity: 0.8; }
```

**LED, nas três superfícies:**
```
nav e paleta:   led-wip size-[5px] shrink-0 rounded-full bg-warning   (aria-hidden, title="Em desenvolvimento")
<h1> da Topbar: led-wip size-[6px] shrink-0 rounded-full bg-warning   (idem)
```
6px no `<h1>` e 5px nas listas: o ponto acompanha o texto ao lado (20px vs 13px),
e 5px é o tamanho exato do `.led-novra` (`AppShell.tsx:84`).

**Topbar — bloco completo:** §3.2.

**Popover — raiz:**
```
absolute left-0 top-full z-40 mt-2 flex w-[min(288px,92vw)] flex-col gap-3
rounded-glass-sm border border-border-glass bg-surface-strong p-4 shadow-glass-lg
```

**Popover — campos extras (Setor):**
```
<fieldset className="flex flex-col gap-2">
  <legend className="mb-1 text-sm font-medium text-text-secondary">Ícone</legend>
  <div role="radiogroup" aria-label="Ícone do setor"
       className="grid max-h-[148px] grid-cols-5 gap-2 overflow-y-auto">
```
Célula de ícone, swatch de cor e estados ativo/foco: verbatim de
`AddContaDialog.tsx:189-233`.

**Aba Cargo:** `ListaCargos` raiz vira
`<GlassCard padding="sm" className="flex shrink-0 flex-col gap-1 lg:w-56">`;
gatilho "Novo cargo" recebe
`focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2`.

---

## §5 · Considerado e recusado

| # | Considerado | Recusado porque |
|---|---|---|
| 5.1 | **Reusar `--alerta` em vez de criar `--warning`** | `--alerta` claro (`#e79a1f`) dá **2.32:1** sobre branco — reprova AA. Ele é token de **preenchimento** (família `--agua-*`/`--mare-*`), não de tinta. Ver §3.1. |
| 5.2 | **`#b45309` cru, o `rgb(180 83 9)` que já está no arquivo** | Passa contra `surface`/`surface-strong` (4.76–5.02:1) mas dá **4.44:1 / 4.39:1 contra o canvas**, e o LED do `<h1>` da Topbar cai justamente no canvas. Um token seguro em metade dos lugares onde vai cair é uma armadilha para quem escrever `text-warning` depois. |
| 5.3 | **`--warning` diferente entre Pessoal e Empresa** (como `--negative`, que é `#be123c` × `#c22a45`) | Aquela divisão nasceu do protótipo v4 e da relação de cada `--negative` com o canvas do seu tema. O âmbar não tem relação de matiz com nenhum dos dois acentos, e "esta tela não está pronta" é um estado **de produto**, idêntico dos dois lados. Um valor, um significado. |
| 5.4 | **Keyframe própria para `.led-wip`** (ex.: `pulso-wip`) | Duplicaria quadro por quadro a batida do `.led-novra` e a deixaria livre para divergir. A batida compartilhada **é** a ideia (§2). |
| 5.5 | **Destaque próprio para o ícone da página na Topbar** (cor por página, fundo mais forte, plate maior) | O ícone é redundante no desktop (a barra já mostra o mesmo, com a régua de ativo) e só load-bearing no mobile. Investir ali gastaria orçamento de design no elemento menos informativo do cabeçalho e brigaria com §2, onde a ousadia já está alocada. |
| 5.6 | **Linha do nome da empresa em `text-text-muted`** | Medido: `--text-muted` do Empresa claro (`#918dab`) dá **3.18:1** sobre `--surface` e **2.78:1** sobre o canvas. Reprova AA. `--text-secondary` fica, com 6.04:1. |
| 5.7 | **`font-extrabold` no `<h1>` da Topbar**, como a saudação usava | 800 era o peso de uma cortesia de duas palavras. Os oito `<h1>` que este substitui eram `font-bold`; ele é aqueles títulos mudando de lugar. |
| 5.8 | **Popover em `bg-surface` + `rounded-glass-lg`, copiando `PaletaComandos.tsx:133` inteiro** | A paleta tem véu escurecendo a página; este popover não. Sem véu, `bg-surface` no escuro é o mesmo chão do `GlassCard` por baixo, e a sombra escura some contra `#1e1c29`. `rounded-glass-lg` (32px) é o balde documentado de "modais, heros" — num painel de 288px sobraria quase nenhuma aresta reta. |
| 5.9 | **Trocar a régua `inset 3px` do cargo selecionado por pílula/cartão/borda cheia** | É o mesmo traço de marca da barra de navegação, o único da casca. A direção anterior já o protegeu (§1 e §5 de `2026-08-26-nav-retratil-direcao-visual.md`) e ele não reabre numa tarefa de polimento. |
| 5.10 | **`Eyebrow` com código de microprocesso nas duas colunas da aba Cargo** | A página já tem um (`3.1 · matriz de alçadas`). Um segundo e um terceiro diluem o primeiro. O rótulo uppercase que já existe em `DetalheCargoSomenteLeitura` é a voz certa e não precisa de invenção. |
| 5.11 | **Popover mais largo (360px) quando ícone+cor aparecem** | É o mesmo controle, no mesmo lugar, aberto pelo mesmo gesto. Duas larguras leriam como dois componentes. Muda a altura, não a largura. |
| 5.12 | **Ícone e cor lado a lado, em duas colunas** | Com `p-4` sobram 256px. Duas colunas com alvo de toque decente não cabem — e empilhar mantém a forma "só nome" como prefixo literal da forma completa, em vez de dois arranjos diferentes. |
| 5.13 | **`grid-cols-6` na grade de ícones, verbatim do `AddContaDialog`** | Em 256px a célula cairia para 36px, abaixo do mínimo de 44px da casca. `grid-cols-5` dá 44,8px. Mesma regra, container mais estreito, número diferente. |
| 5.14 | **Trocar `role="radiogroup"` por `role="group"` para o teste do plano passar** | `radiogroup` é o papel correto para escolha única entre opções mutuamente exclusivas, e é o que o projeto já usa. Quem se ajusta é o teste. |
| 5.15 | **`backdrop-blur` no popover** (como em `DrawerDetalhes.tsx:146`) | `--glass-bg-strong` é opaco nos dois temas do Empresa. Promoveria uma camada composta do tamanho do painel para não produzir efeito nenhum — mesma recusa de §5.16 da direção anterior. |
| 5.16 | **`z-50` no popover, igualando paleta/gaveta/drawer** | Abrir `Ctrl+K` com um popover aberto tem de cobrir o popover. `z-40` fica acima do trilho (`z-30`) e abaixo da família de sobreposição modal. |
| 5.17 | **Offset de 4px do gatilho**, como o tooltip da Trilha | Lá os 4px faziam o painel encostar e ler como continuação da linha. Aqui o efeito desejado é o oposto: com 4px o popover parece um acordeão expandindo a coluna, que é exatamente a leitura de que a Tarefa 7 está fugindo. |
| 5.18 | **Consertar `--alerta` (declarar nos blocos do Empresa, corrigir o contraste do claro)** | Fora do escopo desta rodada: mexeria em `FaixaDeAging`, `AgendaVencimentos`, `FitaCaixa` e `OrcadoXRealizado`, nenhum deles no plano. Registrado como dívida em §8.1. |
| 5.19 | **Mexer em `--mare-faixa-lateral` / `--nav-empresa-largura`** | Restrição dura do briefing. Nenhuma decisão aqui os toca. |

---

## §6 · Piso de qualidade — onde cada exigência foi resolvida

| Exigência | Onde |
|---|---|
| Contraste AA conferido, não chutado | §3.1 — 12 razões calculadas sobre `surface`/`surface-strong`/canvas dos 4 temas; §3.2 (`text-secondary` 6.04:1) e §5.6 (`text-muted` reprovado por medição) |
| Responsivo | §3.3 — tabela de 320/360/640/1280px provando que o popover não vaza; §3.2 mantém `sm:text-xl`; §3.4 mantém `lg:flex-row` |
| Foco visível | §3.4 item 5 — o gatilho "Novo cargo" ganha o anel que **não tinha**; §3.3 — cada célula de ícone/cor carrega `focus-visible:outline-2 outline-accent outline-offset-2` |
| Alvo de toque | §3.3 — `grid-cols-5` escolhido por aritmética para a célula ficar em 44,8px; `min-h-11` dos itens de cargo intocado |
| `prefers-reduced-motion` | §3.1 — `.led-wip` entra no bloco existente ao lado de `.led-novra`, aceso e estável; o aviso nunca dependeu do movimento (`title` é quem o carrega) |
| Zero dependência nova | Nada aqui pede biblioteca. LED é uma keyframe existente; popover é `absolute` + estado local; ícones vêm de `lucide-react`, já instalado |
| Nenhuma classe de template pronto | §4 — toda string usa token do projeto; §3.3 e §3.4 apontam o arquivo e a linha de onde cada padrão foi copiado |
| Ousadia concentrada | §2 — uma ideia (a batida compartilhada), num lugar (o LED). Todo o resto é subtração e medição |

---

## §7 · O que este documento **não** decide

Fica com as tarefas, por ser mecânica e não estética:

- Onde mora o estado `aberto` do popover, o listener de `Esc`/clique-fora e a
  devolução do foco ao gatilho (Tarefa 7, Step 2 — já escrito no plano).
- Como `TopbarEmpresa` resolve o item atual a partir de `pathname` (Tarefa 3,
  Step 2) e a prop `podeGerirPessoas` (Step 3).
- A extração/reuso do seletor de ícone+cor como componente (Tarefa 8, Step 1) —
  esta direção fecha **como ele se parece** no popover, não onde o arquivo mora.
- Toda a Tarefa 4 e a Tarefa 5 (gráficos com `recharts`). O briefing desta skill
  não as incluiu e elas não dependem deste documento — as cores dos gráficos já
  vêm de `CATEGORICAL_PALETTE` e dos tokens semânticos.

E fica com o **dono**, na vistoria: se o âmbar `#a4500a` no tema claro lê
suficientemente como "aviso" e não como "marrom". Ele é escuro porque AA sobre
branco exige (§3.1); clareá-lo é possível, mas custa a garantia de AA e é decisão
de produto, não técnica.

---

## §8 · Achados registrados (fora do escopo desta rodada)

1. **`--alerta` não existe nos blocos do Empresa.** Ele é declarado em `:root`
   (`:73`) e `.dark` (`:161`), e a ponte `--color-alerta` só no `@theme`
   (`:449-450`). `.tema-empresa` e `.dark .tema-empresa` não o declaram — o lado
   Empresa mostra hoje o âmbar do Pessoal por cascata, não por decisão.
   Atingidos: `FaixaDeAging.tsx:21`, `AgendaVencimentos.tsx:87`,
   `FitaCaixa.tsx:65`, `OrcadoXRealizado.tsx:170,190`.
2. **`text-alerta` reprova AA no tema claro.** `#e79a1f` sobre `#ffffff` =
   **2.32:1**. Os quatro componentes acima usam `text-alerta` em texto pequeno.
   O `--warning` desta rodada não os conserta — ele é um token novo, e trocá-los
   é mudança de comportamento visual fora do plano.
3. **`--text-muted` reprova AA no Empresa claro.** `#918dab` = **3.18:1** sobre
   `--surface`, **2.78:1** sobre o canvas. É o token do `Eyebrow` (10px
   uppercase) em todas as páginas do Empresa. Registrado; não tocado.
4. **O plano subespecifica a ponte de `--color-warning`** (Tarefa 2, Step 3, que
   manda declarar só no `@theme`). §3.1 corrige: três lugares, não um. Hoje a
   omissão seria silenciosa, e é por isso que precisa ser feita agora.
5. **O teste da Tarefa 8 procura o papel ARIA errado** (`group` em vez de
   `radiogroup`). §3.3 corrige.
6. **O gatilho "Novo cargo" não tem foco visível hoje** (`HierarquiaPage.tsx:648`).
   Corrigido dentro do escopo, em §3.4 item 5.
