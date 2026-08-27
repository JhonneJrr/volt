# Polimento de front: navegação retrátil do Volt Empresa + limpeza dos cabeçalhos

- **Data:** 2026-08-26
- **Status:** desenho aprovado pelo dono em conversa; pronto para virar plano
- **Origem:** pedido do dono — *"agora eu quero dar uma polida no front end, eu
  sinto que temos alguns problemas de design"*
- **Fase anterior:** Empresa 6 (hierarquia de cargos por nível), fechada e
  publicada em `398a1f8`

---

## §1 · O que esta rodada é, e o que ela não é

Rodada **exclusivamente de polimento visual/UX**. Palavra do dono: *"por
enquanto o foco agora é entregar o front bem feito."*

As três dívidas registradas ao fim da Fase Empresa 6 (arrastar cargos para
reordenar, abrir outras ações hoje só-dono, matriz recurso×ação) **continuam
dívidas** e não entram aqui. Ele as citou para deixar claro que sabe delas —
não para trazê-las de volta.

Nenhuma migration. Nenhuma mudança de permissão, RLS ou dado. O único arquivo
de backend tocado nesta rodada seria nenhum.

---

## §2 · Escopo

### Entra

| # | Item | Onde |
|---|---|---|
| A | Navegação lateral do Volt Empresa vira **retrátil** (3 modos) e ganha hierarquia visual | `AppShellEmpresa.tsx`, `TopbarEmpresa.tsx` |
| B | **Remoção do subtítulo descritivo** de 8 telas do Volt Empresa | 8 arquivos em `features/empresa/pages/` |
| C | **Ressincronizar a paleta Ctrl+K** com a navegação (achado desta investigação) | `PaletaComandos.tsx` |

### Não entra

- **A navegação do lado Pessoal** (`routes/AppShell.tsx`). Decisão explícita do
  dono: *"só a do Volt Empresa. Não mexer na navegação do lado Pessoal nesta
  rodada."* O arquivo `routes/AppShell.tsx` **não deve ser aberto** — ver §5.1.
- **A terceira linha do cabeçalho** (o "subtítulo de papel": Painel = *ver
  tudo*, DRE = *apurar*, Orçamento = *planejar*). Ela tem decisão escrita
  (§8 do spec `2026-08-24-volt-empresa-produto-fase4-design.md`) e o dono
  decidiu **deixar como está**. Ver §6.3.
- **Os subtítulos do lado Pessoal** (Ajustes e Análises). Ver §6.4 — precisam de
  uma palavra nova do dono, por motivo documentado.
- Qualquer dependência nova. Ver §4.1.

---

## §3 · Decisões do dono nesta conversa

| Pergunta | Resposta |
|---|---|
| Qual navegação? | **Só o Volt Empresa.** Pessoal fica intocado. |
| Que tipo de retrátil? | **Os dois** — automático em tela pequena *e* controle manual. |
| De onde vem o padrão? | **Roubar o padrão do shadcn/ui, escrever com nossos tokens.** Sem instalar nada. (Opção A de três apresentadas; recusadas: instalar shadcn de verdade, +4 dependências; comprar Tailwind Plus, US$ 299, contra a regra "só ferramentas grátis" do projeto.) |
| Subtítulos: todos? | **Não.** Sai a prosa decorativa; fica o que carrega informação. |
| E o "ver tudo"? | **Não mexer.** Era ele lendo a tela, não um pedido. |

### Nota sobre o fragmento "ver tudo"

A mensagem original do dono continha o trecho solto *"ver tudo, porem o
contexto ja estao alto"*. A investigação achou a origem: `PainelPage.tsx:180`
renderiza literalmente `ver tudo` como terceira linha do cabeçalho. O dono
estava **transcrevendo a tela**, não pedindo uma função nova. Confirmado com
ele. Registrado aqui porque é exatamente o tipo de ambiguidade que teria virado
uma feature inventada.

---

## §4 · Parte A — Navegação retrátil do Volt Empresa

### §4.1 · Estratégia: o padrão sem o pacote

O contrato de interação vem da Sidebar do shadcn/ui — o padrão de fato de
dashboards React. **Só o contrato.** O código não entra, porque arrastaria
`radix-ui`, `class-variance-authority`, `clsx` e `tailwind-merge` (4
dependências novas num app que tem 7 no total), mais 6 componentes irmãos que
duplicariam o `Button` e o `Input` que já existem, mais ~700 linhas de terceiro
que teriam que passar no `oxlint` com zero aviso `jsx-a11y` e no `tsc` strict.

**Armadilha específica desta escolha, e o motivo de ela ser escolha:** o `cn()`
do shadcn é `clsx` + `tailwind-merge`; o `cn()` deste projeto é um `join(' ')`
puro (`components/ui/utils.ts`). Classe copiada de lá **colide em silêncio** —
a classe da base vence a que você passa. É a armadilha já registrada no
`CLAUDE.md`, descoberta na revisão da Fase 22. **Nenhuma string de classe deve
ser copiada de um template pronto.** Escreva as classes olhando os tokens deste
projeto.

### §4.2 · Estado de hoje (o que se está mudando)

`AppShellEmpresa.tsx:503-540`. Um único `<nav data-nav-empresa>` que troca de
eixo por breakpoint:

- **≥1024px (`lg:`)**: coluna vertical, `lg:w-[196px]`, `bg-surface-strong`.
- **<1024px**: faixa **horizontal com rolagem** (`overflow-x-auto`) no topo.
- Item ativo: `bg-accent-soft` + `shadow-[inset_3px_0_0_var(--color-accent)]`.
- 9 itens: Painel, Lançamentos, Pendências, Contas, DRE, Análises, Orçamento,
  Consultor, e **Hierarquia** (só para quem tem `gerir_pessoas`).
- Rodapé: `ToggleTemaEmpresa`. Topo: um `<div>` com a palavra `VOLT`.
- **Não recolhe.** Não há nenhum precedente de colapso no app inteiro — nem
  accordion, nem card recolhível.

### §4.3 · Os três modos

Espelham `offcanvas` / `icon` / `none` do shadcn, com nomes em pt-BR:

| Modo | Quando | Largura | Comportamento |
|---|---|---|---|
| **Aberta** | ≥1024px, padrão | **256px** | Ícone + rótulo. Como hoje, porém mais larga. |
| **Trilha** | ≥1024px, recolhida pelo usuário | **48px** | Só ícones, centralizados. Rótulo vira `sr-only` + tooltip. |
| **Gaveta** | <1024px, sempre | **288px** sobreposta | Fora da tela por padrão; entra deslizando sobre o conteúdo, com véu. |

**Sobre a largura aberta (256px, contra os 196px de hoje):** é o valor do
contrato aprovado pelo dono. Custa 60px de área de conteúdo e paga de volta na
Trilha, que devolve 208px. Se a vistoria de design achar folgado demais — os 9
rótulos são curtos —, o recuo é **224px**, sem mudar mais nada.

**Mudança de comportamento a registrar:** abaixo de 1024px a faixa horizontal
com rolagem **deixa de existir**. Vira Gaveta. É o "automático em tela pequena"
que o dono pediu, e é o que quebra dois testes — ver §4.9.

### §4.4 · O controle manual

Duas portas para a mesma ação, ambas obrigatórias:

1. **Botão** no topo da barra, ao lado do wordmark `VOLT`. Ícone
   `PanelLeftClose` / `PanelLeftOpen` do `lucide-react` (já é dependência).
   Em <1024px, o botão que **abre** a Gaveta vive na `TopbarEmpresa`
   (ícone `Menu`), porque a barra em si está fora da tela.
2. **Ctrl+B** (e `⌘B` no Mac), com `preventDefault()`.

**Ctrl+B não conflita com o Ctrl+K** da `PaletaComandos`, que já existe nesta
casca. Registre o atalho numa constante nomeada, ao lado do Ctrl+K, para que os
dois sejam achados juntos por quem vier depois.

O atalho **não** dispara quando o foco está num campo de texto ou num
`contenteditable`. Essa guarda precisa ser escrita — não presuma que ela já
existe no listener do Ctrl+K.

### §4.5 · Tooltip na Trilha

Ícone sem rótulo é adivinhação. Na Trilha, cada item mostra o nome ao
**passar o mouse ou receber foco de teclado**.

Sem biblioteca de tooltip: o rótulo **nunca sai do DOM** — em Trilha ele vira
`sr-only`, o que preserva o nome acessível do link, e um `<span aria-hidden>`
posicionado à direita aparece por `group-hover:` / `group-focus-visible:`.
Cerca de 10 linhas. **Não usar o atributo `title`**: ele não aparece por
teclado e não existe no toque.

### §4.6 · Persistência

`localStorage`, chave **`volt.nav.empresa.recolhida`**, valor `'1'` / `'0'`.

- É o padrão da casa (`volt.*`), não o cookie de 7 dias do shadcn.
- **Leitura e escrita dentro de `try/catch`** — em Safari privado o acessor
  lança, e um throw aqui derruba a casca inteira.
- Sem valor guardado, o padrão é **Aberta**. Isso mantém verdes os 7 arquivos
  de teste que contam `[data-nav-empresa] a` (todos rodam a 1280px).
- O estado da **Gaveta não persiste**: ela nasce fechada a cada carga.

### §4.7 · Acessibilidade (piso, não enfeite)

- O `<nav>` mantém `aria-label="Navegação principal"`.
- O botão de recolher tem nome acessível textual, `aria-expanded` e
  `aria-controls` apontando para o `id` do `<nav>`.
- Os links mantêm **`aria-current="page"`** no item ativo — dois testes
  dependem disso (`empresa-shell-item-ativo.spec.ts`).
- Gaveta aberta: foco preso dentro dela, `Esc` fecha, foco volta ao botão que
  abriu. O véu é `aria-hidden` e clicável.
- Cada item preserva **44px de altura mínima** nos três modos. Ver §5.3.
- `focus-visible` visível em todos os modos — a classe de contorno de hoje
  (`focus-visible:outline-2 ... outline-accent`) se mantém.
- `npm run lint` com **zero aviso `jsx-a11y`** continua sendo o portão.

### §4.8 · Movimento

- Largura: transição de `width` em **200ms** com `var(--ease-glass)`, o easing
  único do projeto.
- Gaveta: `transform: translateX()` — nunca `left`/`inset`.
- **`prefers-reduced-motion: reduce` desliga as duas.** O estado final é
  idêntico; só o caminho some.

### §4.9 · O que faz a barra ficar "mais atrativa"

O dono pediu "design mais atrativo" sem dar referência. Três mudanças concretas,
todas ancoradas em decisão já existente do projeto — nada inventado:

1. **Hierarquia por agrupamento.** Os 9 itens hoje são uma lista plana. Passam a
   três grupos separados por um filete (`border-border-glass`), **sem títulos de
   grupo** — assim a Trilha degrada limpo, virando só três filetes entre ícones:
   - *Operação*: Painel · Lançamentos · Pendências · Contas
   - *Análise*: DRE · Orçamento · Análises
   - *Apoio e cadastro*: Consultor · Hierarquia

   Os nomes dos grupos existem **só neste documento**, para justificar o corte.
   Na tela não há título de grupo — só o filete.
2. **Topo e rodapé de verdade.** Hoje o `VOLT` é um `<div>` solto e o toggle de
   tema flutua no fim. Viram cabeçalho (wordmark + botão de recolher) e rodapé
   (tema) com filete, dando começo e fim à barra.
3. **A Trilha é o elemento memorável.** A ousadia se concentra nela — 48px, só
   ícones, tooltip — em vez de se espalhar em enfeite. É a regra de "ousadia
   concentrada" que o projeto já segue desde o FLUXO.

**Considerado e recusado: a pílula deslizante.** O protótipo v4 da identidade
Empresa (Fase 3), que o dono aprovou com nota 10, previa "pílula deslizante" na
lateral; o que foi implementado é a régua `inset 3px`. Trocar agora quebraria
`empresa-shell-item-ativo.spec.ts:54`, que mede o `box-shadow` do item ativo, e
a régua está descrita no código como *"o único traço de cor de marca nesta
casca"*. **A marca do item ativo fica exatamente como está.** Fica registrado
como possível rodada futura, não como dívida.

### §4.10 · A `frontend-design` é obrigatória na implementação

Este spec fecha o **quê**. O **como visual** — proporções finais, peso do
filete, respiro — passa pela skill `frontend-design` na fase de implementação,
como manda o `CLAUDE.md`. Ela não foi invocada aqui, e não deve ser: o caminho
terminal do brainstorming é o plano.

---

## §5 · As armadilhas técnicas, e o que fazer com cada uma

Três foram levantadas na investigação. **Duas se dissolveram quando medidas** —
e ficam documentadas justamente para que ninguém as "resolva" de novo por
suposição.

### §5.1 · `--mare-faixa-lateral: 256px` duplicado no CSS — **NÃO se aplica**

`index.css:110` e `:701` declaram `--mare-faixa-lateral`, que `Mar.tsx:48` usa
para recortar o corredor onde as bolhas não sobem. O valor **256px é a largura
da sidebar do lado Pessoal**, escrita numa segunda fonte da verdade.

**Medido:** `<Mar>` é importado e montado **só** em `routes/AppShell.tsx`
(linhas 5, 121 e 129). `AppShellEmpresa.tsx` **nunca** o importa. O Volt
Empresa não tem Mar — e, além disso, o Mar está em calmaria no app inteiro
desde 2026-07-31, por decisão do dono no aparelho real.

**Portanto:** a armadilha é real, mas mora do outro lado da fronteira do escopo.

**Guardas, mesmo assim:**
- **Não reutilizar, não ler e não escrever `--mare-faixa-lateral`.** A largura
  da barra do Empresa é variável nova e própria, declarada **dentro de
  `.tema-empresa`**: `--nav-empresa-largura`.
- Se um dia a barra do **Pessoal** virar retrátil, `--mare-faixa-lateral` tem
  de mudar **no mesmo commit** — senão as bolhas passam a subir por baixo da
  sidebar recolhida. Deixe isto escrito no comentário da variável.

### §5.2 · Nenhum ancestral do `<Mar>` pode receber `transform` — **NÃO se aplica**

Regra da MARÉ: `transform`, `filter` ou `will-change: transform` num ancestral
tira o `position: fixed` do Mar da viewport e quebra o efeito. Isso proibiria
animar o container raiz para recolher.

**Não se aplica pelo mesmo motivo do §5.1**: não há `<Mar>` na casca do
Empresa. A Gaveta pode usar `translateX` à vontade.

**Guarda:** a regra volta a valer no instante em que alguém abrir
`routes/AppShell.tsx`. Este escopo **não abre esse arquivo**.

### §5.3 · 44px mínimos por item — **APLICA-SE, e é medido**

`app/tests/visual/empresa-shell.spec.ts:47` mede o `boundingBox().height` de
**cada** item, em **1280px e 800px**, e exige `>= 44`. O comentário do teste
explica por que ele é assim: um cheque de overflow cego já deixou passar um
alvo tocável de 32px na Fase 7b. **Não basta o `min-h-11` estar na classe.**

**Solução:** `min-h-11` (44px) preservado nos três modos. Na Trilha, o item é
uma caixa de 40px de largura por **44px de altura**, dentro do trilho de 48px
(40 + 4 + 4 de respiro). O ícone centraliza; o rótulo vira `sr-only`, que não
ocupa caixa e portanto não encolhe a altura.

### §5.4 · O teste da faixa horizontal — **contradiz o desenho novo**

`empresa-shell.spec.ts:34` afirma: *"abaixo de 900px a lateral vira topo e não
come a área de conteúdo"*, e exige `boundingBox().width > 700` a 800px.

Com a Gaveta, a 800px a barra está **fora da tela**. O teste **falha por
desenho**, não por defeito. Ele codifica o comportamento que está sendo
substituído.

**Solução:** reescrever, não deletar. O que ele protege — *a navegação não come
a área de conteúdo no celular* — continua valendo, e fica mais forte:
- a 800px, `[data-nav-empresa]` não é visível antes de o botão `Menu` da
  topbar ser clicado;
- depois do clique, ela aparece com ~288px de largura, **sobreposta**;
- o `<main>` **não** encolheu (mede-se a largura dele antes e depois);
- `Esc` fecha e devolve o foco ao botão.

E o teste de §5.3 precisa **abrir a Gaveta** antes de medir os itens no ramo de
800px — senão os 9 links não estão na tela e ele falha na contagem.

### §5.5 · Testes que continuam verdes (verificado)

Seis arquivos contam `[data-nav-empresa] a`: `empresa-shell`,
`cadastro-pendente`, `espaco-ativo-admin`, `nav-por-permissao`,
`primeira-pessoa` e `empresa-shell-item-ativo`. Todos rodam sob
`devices['Desktop Chrome']` (**1280×720**); nessa largura o padrão é **Aberta**
e os 9 links estão no DOM e visíveis. **Nenhum deles muda** — com uma ressalva
que quem implementar tem de conferir arquivo a arquivo: **qualquer teste que
chame `setViewportSize` com largura <1024px precisa abrir a Gaveta antes de
contar ou medir links.** Hoje só `empresa-shell.spec.ts` faz isso (§5.3, §5.4),
mas a conferência é obrigatória, não presumida.

O contrato a preservar, e que mantém isso verdadeiro:
- o `<nav>` continua com o atributo `data-nav-empresa`;
- os itens continuam sendo `<a>` **filhos** dele;
- a contagem continua sendo 9 (8 sem `gerir_pessoas`);
- `aria-current="page"` e o `box-shadow` `inset 3px` do ativo não mudam.

---

## §6 · Parte B — Remoção do subtítulo

### §6.1 · O diagnóstico

**Não existe componente compartilhado de cabeçalho.** Cada página escreve o
`<header>` na mão. Por isso o padrão envelheceu desigual: o lado Empresa usa
`text-xl` no `<h1>`, o Pessoal usa `text-2xl sm:text-3xl`.

Onze telas têm `<h1>` + parágrafo descritivo. Nove no Volt Empresa, duas no
Pessoal. As telas principais do Pessoal (Gastos, Carteira, Investir) **não têm**
esse padrão — elas usam o `Reservatorio` do FLUXO como cabeçalho.

### §6.2 · Inventário completo e destino de cada um

| Tela | Arquivo | Subtítulo hoje | Destino |
|---|---|---|---|
| Painel | `empresa/pages/PainelPage.tsx:177` | "Fluxo de caixa de {mês}: o que fechou, o que está por vir." | **remover** |
| Lançamentos | `empresa/pages/LancamentosPage.tsx:297` | "Escrituração de {mês}: registre e edite as saídas e entradas…" | **remover** |
| Pendências | `empresa/pages/PendenciasPage.tsx:189` | "O que ainda não foi liquidado — contas a pagar, a receber…" | **remover** |
| DRE | `empresa/pages/DrePage.tsx:119` | "Resultado gerencial de {mês}, por categoria." | **remover** |
| Orçamento | `empresa/pages/OrcamentoPage.tsx:31` | "Orçado × realizado por centro de custo em {mês}." | **remover** |
| Contas | `empresa/pages/ContasPage.tsx:151` | "Onde o dinheiro está: o saldo de cada conta, carteira e cartão…" | **remover** |
| Análises | `empresa/pages/AnalisesEmpresaPage.tsx:125` | "Tendência dos últimos {janela}: fluxo, orçado × realizado…" | **remover** |
| Hierarquia | `empresa/pages/HierarquiaPage.tsx:159` | "Setores, cargos e quem tem conta — o cadastro que define…" | **remover** |
| **Pessoas** | `empresa/pages/PessoasPage.tsx` | "N pessoas têm acesso **no seu setor**." | **FICA** |
| Ajustes | `ajustes/pages/AjustesPage.tsx:268` | "Gerencie suas contas, categorias e a segurança da conta." | adiado — §6.4 |
| Análises (Pessoal) | `analises/pages/AnalisesPage.tsx:287` | "Seu panorama financeiro — evolução, categorias e tendências." | adiado — §6.4 |

**São 8 remoções nesta rodada.** O dono aprovou o número "9"; a diferença é de
contagem, não de decisão — ver §6.5.

> ⚠️ **Hierarquia e Pessoas são a MESMA tela — duas linhas na tabela, um só
> destino.** O item de navegação rotulado *Hierarquia* aponta para
> `paths.empresaPessoas` (`/empresa/pessoas`), que monta a `HierarquiaPage` —
> um casco de três abas (**Pessoas** | Cargos | Setores) que **importa e
> renderiza a `PessoasPage` dentro de um `tabpanel`** (`HierarquiaPage.tsx:31`
> e `:179-180`). Não são duas rotas, não são dois itens de menu e não são duas
> entradas na paleta. Ver §6.7.

### §6.3 · O que fica, e por quê

**Pessoas.** O subtítulo é gerado e é a **única** pista na tela de que a lista
está recortada por setor. Ele tem três formas conforme o caso ("…a este
espaço.", "…no seu setor.", "…sem setor definido.") e **três testes o travam**
(`hierarquia.spec.ts:182`, `:235`, `:706-707`). Não é prosa: é informação de
escopo de permissão. Apagá-lo faria a pessoa acreditar que está vendo a empresa
inteira. **Fica exatamente como está.**

**Consultor** (lado Pessoal) foi citado na conversa como exceção. Verificado:
ele **não tem subtítulo de prosa nenhum** — o que existe no cabeçalho é o
interruptor de histórico (`role="switch"`, `aria-checked`). Não há nada a
remover. Fica registrado para não virar busca perdida depois.

**A terceira linha ("ver tudo" / "apurar" / "planejar")** não é tocada, por
decisão do dono. Ela tem spec próprio — §8 de
`2026-08-24-volt-empresa-produto-fase4-design.md` — escrito dois dias antes
justamente como remédio contra redundância de cabeçalho. Vale notar a tensão:
com o subtítulo fora, essa linha passa a ser a **única** descrição sob o
título. Se depois de ver no ar o dono achar que ficou órfã, é uma linha para
apagar, não um redesenho.

### §6.4 · Por que Ajustes e Análises do Pessoal ficam para depois

Dois motivos independentes, cada um suficiente:

1. **O lado Pessoal está fora desta rodada** por decisão explícita do dono.
2. **O subtítulo de Ajustes é protegido por decisão escrita.** O spec da MARÉ
   (`2026-07-31-mare-identidade.md`, §6.4) diz, sobre Ajustes: *"Não muda: o
   `<h1>Ajustes</h1>` **e o subtítulo**…"*, sob o princípio §5.2 *"Nada de
   informação existente removida"*. O comentário no próprio código repete:
   *"Mesmo h1, mesmo subtítulo — só a superfície é nova."*

Removê-lo **reverte um spec aprovado** — a mesma situação em que o dono acabou
de decidir *não* mexer no "ver tudo". Coerência manda tratar igual: só sai com
uma palavra nova e explícita dele.

### §6.5 · A correção de contagem, registrada

Durante a conversa o número "11 telas, menos 2 exceções, logo 9" foi apresentado
ao dono, e ele aprovou em cima dele. A conferência final mostrou que **Consultor
não tem subtítulo** — ele foi contado como "exceção a preservar" quando na
verdade não é item da lista. A aritmética honesta é: **11 telas com subtítulo −
Pessoas (fica) − Ajustes e Análises do Pessoal (adiadas, §6.4) = 8 remoções**.

A decisão do dono não muda: sai a prosa decorativa, fica o que informa. Só o
número muda, e fica corrigido aqui.

### §6.6 · O mês não se perde

Cinco dos subtítulos citam o mês ativo (`{periodo.rotulo}`). Verificado: a
`TopbarEmpresa` já exibe **"◀ Agosto de 2026 ▶"** de forma permanente, acima do
conteúdo, com as setas de navegação. O subtítulo é **eco**, não fonte. Nenhuma
informação temporal se perde.

### §6.7 · O cabeçalho aninhado de Hierarquia/Pessoas

Como §6.2 registra, `/empresa/pessoas` é uma tela só. Com a aba **Pessoas**
ativa — que é o padrão —, ela hoje empilha **dois `<h1>`**:

```
<h1>Hierarquia</h1>  + subtítulo  ← HierarquiaPage.tsx:158-159   (SAI)
   [ Pessoas | Cargos | Setores ]
   <h1>Pessoas</h1>  + "N pessoas têm acesso no seu setor."       (FICA)
```

**Depois desta rodada a tela lê melhor, não pior:** o título da seção perde a
prosa decorativa, as abas ganham destaque, e a única frase que sobra sob um
título é a que carrega informação de verdade — o recorte por setor.

**Dois `<h1>` no mesmo documento é defeito de estrutura**, e ele é **anterior a
esta rodada** — não é causado por ela, e o `oxlint`/`jsx-a11y` não o pega
(a regra olha o elemento, não a árvore). O conserto correto é a `PessoasPage`
descer para `<h2>` quando montada dentro do casco.

**Decisão: fica registrado, não entra.** Esta rodada é polimento visual; mexer
na hierarquia de headings é mudança de estrutura semântica, com risco de
arrastar os testes de `hierarquia.spec.ts`, e não foi pedida. **Dívida
registrada aqui.**

**Guarda para quem implementar:** ao apagar o subtítulo de `HierarquiaPage`,
**não** aproveite para fundir os dois cabeçalhos, nem para promover/rebaixar
`<h1>`. Apague o `<p>` e siga.

### §6.8 · Como remover

Apagar o `<p>` e mais nada. **Não** substituir por outro elemento, **não**
encurtar o texto, **não** aproveitar para mexer no `<h1>`. Onde o `<header>`
ficar com um filho só, simplificar a marcação que existia apenas para
empilhar dois elementos.

Nenhum teste trava os 8 textos que saem (verificado por busca nos textos
exatos). Só os de Pessoas travam, e Pessoas fica.

---

## §7 · Parte C — A paleta Ctrl+K dessincronizada

**Entra no escopo.** É barato, é do mesmo assunto (navegação) e é um defeito
real, não um enfeite.

`PaletaComandos.tsx:166-192` lista os destinos de navegação à mão, e essa lista
**divergiu** da navegação:

1. **Faltam Contas e Análises.** Os dois itens entraram na navegação nas Tasks 8
   e 16 e nunca foram acrescentados à paleta. A paleta conhece 7 dos 9 destinos.
2. **"Ir para Hierarquia" é oferecido sem checar permissão.** Na barra lateral o
   item só existe para quem tem `gerir_pessoas` (Task 10, `spec §7 decisão g`);
   na paleta ele aparece para todo mundo. Não é furo de segurança — a rota é
   protegida e redireciona —, mas **é a promessa falsa que este projeto já
   nomeou como defeito reincidente** (`texto-que-promete-o-que-nao-existe`): a
   paleta oferece ir a um lugar que a pessoa não pode ver.

**Correção:** a paleta passa a derivar seus itens de navegação da **mesma
função** `itensParaNav(podeGerirPessoas)` que a barra lateral usa, em vez de
manter uma segunda lista. Uma fonte da verdade, e a divergência deixa de ser
possível.

`itensParaNav` sai de dentro de `AppShellEmpresa.tsx` para um módulo próprio
(`features/empresa/itensDeNavegacao.ts`), importado pelos dois. É o refactor
mínimo que o problema exige — nada além dele.

---

## §8 · Critérios de aceitação

**Navegação**
1. A 1280px, sem nada no `localStorage`: barra **Aberta**, 256px, 9 itens
   visíveis com rótulo.
2. Clicar no botão de recolher leva à **Trilha** de 48px; os 9 links continuam
   no DOM, com nome acessível, e cada um mede ≥44px de altura.
3. Foco de teclado num item da Trilha revela o tooltip com o nome.
4. `Ctrl+B` alterna Aberta ↔ Trilha. Dentro de um campo de texto, `Ctrl+B` não
   alterna nada.
5. Recarregar a página preserva o modo escolhido. Com `localStorage`
   indisponível, a página carrega Aberta e **não quebra**.
6. A 800px: barra fora da tela; botão `Menu` na topbar a traz como **Gaveta**
   sobreposta de ~288px; a largura do `<main>` **não** muda; `Esc` fecha e o
   foco volta ao botão.
7. Com `prefers-reduced-motion: reduce`, os estados finais são os mesmos e não
   há transição.
8. O item ativo continua com `aria-current="page"` e `box-shadow` `inset 3px`
   na cor de `--color-accent`.

**Cabeçalhos**
9. As 8 telas listadas em §6.2 não têm mais parágrafo descritivo sob o título.
10. Pessoas continua exibindo a frase de recorte por setor, nas três formas.
11. Nenhuma tela do lado Pessoal mudou um pixel.

**Paleta**
12. `Ctrl+K` lista **9** destinos para quem tem `gerir_pessoas` e **8** para
    quem não tem — os mesmos itens, na mesma ordem da barra lateral.

**Portões do projeto**
13. `npm run lint` sem nenhum aviso `jsx-a11y`.
14. `npm run build` verde (`check:csp` + `tsc -b` strict + `vite build`).
15. `npm test` verde nos três projetos, com `empresa-shell.spec.ts` reescrito
    conforme §5.4 e §5.3.
16. Zero dependência nova em `package.json`.

---

## §9 · Riscos

| Risco | Tamanho | Mitigação |
|---|---|---|
| Reescrever teste que "estava verde" mascarar uma regressão de verdade | médio | §5.4 define o que o teste novo tem de provar **antes** de ele ser escrito. O que ele protegia continua protegido, por medida melhor. |
| Copiar classe de template pronto e cair na armadilha do `cn()` | alto se acontecer | §4.1: nenhuma string de classe vem de fora. Revisão deve olhar isso explicitamente. |
| 256px ficar folgado com rótulos curtos | baixo | Recuo definido: 224px, sem outra mudança. |
| A terceira linha do cabeçalho ficar órfã sem o subtítulo | baixo | §6.3: é uma linha para apagar depois de ver no ar, não um redesenho. |
| A Gaveta prender o foco errado e travar o teclado | médio | Critério 6 prova o ciclo completo: abre, `Esc`, foco de volta. |

---

## §10 · Próximo passo

`superpowers:writing-plans` → plano em `docs/superpowers/plans/`.

Na implementação, `frontend-design` é **obrigatória** antes de tocar na barra
(§4.10), e a ordem sugerida é **B → C → A**: as remoções de subtítulo e a
paleta são pequenas, independentes e deixam a árvore limpa para a parte que
mexe na casca.
