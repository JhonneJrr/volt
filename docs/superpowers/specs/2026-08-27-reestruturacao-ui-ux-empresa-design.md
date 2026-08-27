# Reestruturação de UI/UX do Volt Empresa — Design

**Data:** 2026-08-27
**Estado:** aprovado em brainstorming visual com o dono (mockups em
`.superpowers/brainstorm/`). Pronto para virar plano de implementação.
**Origem:** o dono revisou a aba Hierarquia em produção e deu nota **3/10** —
*"espaços mal utilizados, em todas as abas da hierarquia, coisas tortas",
"botões estão feios"*. Pediu explicitamente para buscar bibliotecas e templates
de referência, e para julgar as opções vendo, não lendo.

Este documento tem duas partes. A **Parte A** vale para **todas** as telas da
campanha de reestruturação — a Hierarquia é a primeira, o DRE é a próxima. A
**Parte B** especifica a Hierarquia.

---

# PARTE A — Decisões transversais

Valem para qualquer tela do Volt Empresa daqui em diante. Uma tela nova que as
contrarie precisa dizer por quê.

## A1. Cor significa **setor**. Em todo o app.

`setor` é a única das três entidades da Hierarquia que vive fora dela: carimba
toda transação (`transacoes.setor_id`), define o recorte do RLS
(`meus_setores()`), e é o eixo do gráfico "gasto por setor", da DRE e das
Análises. **É a espinha analítica do produto** — cargo e grau só existem dentro
da Hierarquia.

Hoje a cor de cada barra do "gasto por setor" é acidente: é a posição que a
linha calhou de ocupar em `CATEGORICAL_PALETTE`. Trocar o período pode trocar a
cor do mesmo setor. Com cor persistida, **gráfico, DRE, filtros, Lançamentos e
Hierarquia passam a falar a mesma língua**.

- Cor **categórica** (hues distintos), não escala — setor é dado nominal, sem
  ordem. Valores saem de `CATEGORICAL_PALETTE`
  (`app/src/components/charts/palette.ts`), a mesma paleta que os gráficos já
  usam, para não criar um segundo vocabulário de cor.
- Persistida em coluna nova `setores.cor`. Ver A5.
- Onde aparece: barra lateral do cabeçalho de coluna na Hierarquia; **anel do
  avatar** de cada pessoa (que viaja com ela por Lançamentos, Pendências, DRE);
  barra do gráfico; ponto do filtro.
- **Recusado:** cor por cargo. A pesquisa (`.superpowers/hierarquia-redesign/
  pesquisa-badge-cargo.md`) mostrou que nenhum produto sério de gestão de equipe
  — Linear, Notion, Slack, Vercel, Stripe, Figma, GitHub — usa pílula colorida
  cheia para nome de papel; cor cheia é reservada a etiqueta livre ou a status
  convencionado. O Discord é a exceção porque lá cargo é **enfeite social**
  (pinta o nome no chat); aqui é **autoridade administrativa**. Não é a mesma
  peça.
- **Recusado:** cor por grau. Ideia do dono, boa e descartada por um motivo
  melhor: grau é ordinal (pediria escala, não paleta) e só existe dentro da
  Hierarquia — não faria nada pelo gráfico nem pela DRE.

## A2. Autoridade se mostra com **tamanho e número**, nunca com cor

Grau (`cargos.nivel`, menor = mais forte) é encodado por: posição na grade,
numeral em `--font-numero` (Sora) com tamanho decrescente, e espessura/opacidade
de uma barra lateral. Zero cor envolvida — a cor está reservada ao setor (A1).

**Cor diz onde, tamanho diz quanto poder.** Dois eixos, duas línguas, sem
disputa.

## A3. Criar é **onde você clica**

Onde a estrutura da tela já representa o dado, criar acontece naquele lugar, e o
contexto já vem preenchido. Nada de um botão genérico no topo que abre um
formulário perguntando o que a posição do clique já respondia.

Corolário medido na revisão do dono: **um "+" sem rótulo não é descoberto**. Ele
não achou o botão de criar setor e perguntou onde ficava. Todo ponto de criação
carrega rótulo em texto e ocupa área proporcional ao que cria.

## A4. Cada borda abre **seu painel**, no mesmo lugar

Uma gramática só de navegação: clicar num elemento estrutural abre o painel
daquele elemento, sempre na mesma região da tela. Não se troca de tela para
editar; não existem três telas de edição com layouts diferentes.

## A5. Migrations desta campanha

Uma só, e não destrutiva:

```sql
alter table public.setores add column cor text;
alter table public.setores add column icone text;
```

- `cor` é o que A1 exige.
- `icone` entra junto porque custa quase nada a mais e resolve o setor em espaço
  apertado (a visão em lista, o celular, o filtro) — é o mesmo par que
  `categorias` já tem hoje. **Decisão minha, não do dono; ele deve confirmar ao
  revisar este documento.**
- Sem backfill obrigatório: `null` cai num neutro determinístico, derivado do
  nome, até alguém escolher.
- Nada de RLS novo: as policies de `setores` já existem e não olham colunas.

## A6. Piso de qualidade (não se negocia)

Herdado das Fases 21/22 e da skill `frontend-design`:

- Alvo tocável mínimo **44px** em tudo que se clica.
- Foco visível em todo elemento alcançável por `Tab`
  (`focus-visible:outline-2 outline-accent outline-offset-2`).
- `prefers-reduced-motion` respeitado — inclusive na animação de arrastar.
- Contraste **AA** conferido por medição, nunca por estimativa.
- **Zero aviso `jsx-a11y`** no `oxlint`.
- `cn()` deste projeto é `join(' ')` puro: **nenhuma string de classe copiada de
  template pronto**. De biblioteca ou template se rouba o *contrato de
  interação*, nunca as classes.

---

# PARTE B — A Hierarquia

## B1. O diagnóstico

A tela se chama Hierarquia e **nunca desenha uma**. Hoje são três listas de CRUD
lado a lado (Pessoas, Cargo, Setores). Os dados têm exatamente dois eixos de
estrutura — **setor** (que parte da empresa) e **grau** (quanta autoridade) — e
nenhum dos dois aparece como estrutura em lugar nenhum.

Isso explica por que polir espaçamento não tiraria a tela do 3: os defeitos de
acabamento medidos no levantamento
(`.superpowers/hierarquia-redesign/levantamento-ui-atual.md`) são reais — três
estratégias de largura diferentes entre as abas, botões com alturas
inconsistentes, um `<select>` estilizado à mão fora do design system, o campo
"Grau" desalinhado por `items-end` — mas são sintomas. A causa é estrutural.

## B2. A forma: uma matriz

**Setores nas colunas, graus nas linhas, pessoas nas células.**

Sai direto do modelo de dados, sem inventar relação nenhuma. Em particular:
**não é um organograma**. Um organograma exigiria uma relação de chefia
("responde a"), que **não existe no banco** — desenhá-la seria inventar dado.

### Eixo horizontal — setor
- Uma coluna por setor, mais uma coluna **"Sem setor"** (`setor_id` é nullable).
- Cabeçalho de coluna = cartão do setor: nome, contagem de pessoas, **gasto do
  período**, e a barra na cor do setor. O gasto vem de `gastoPorSetor`
  (`lib/agregacao.ts`), que já existe — é a informação mais útil sobre um centro
  de custo, e a Hierarquia é hoje o único lugar que fala de setor sem falar de
  dinheiro.
- **Coluna fantasma** ao final: um espaço tracejado, do tamanho de uma coluna
  real e da altura toda da grade, escrito "Novo setor". Substitui o "+" que o
  dono não achou.

### Eixo vertical — grau
- Uma faixa por grau **efetivamente usado** pela empresa, em ordem crescente de
  número (1 no topo), mais uma faixa final **"Sem cargo definido"**
  (`cargo_id` é nullable).
- Cabeçalho de faixa: numeral em Sora com tamanho decrescente por grau, barra
  lateral com espessura/opacidade decrescentes, e **os cargos daquele grau**.
- Um grau pode ter **vários cargos** (empates são permitidos, migration 0044) —
  por isso o cargo aparece também em cada pessoa.
- **Cargo não pertence a setor**: `cargos` tem `espaco_id`, não `setor_id`. A
  faixa atravessa todas as colunas de propósito.

### Célula — pessoas
- **Pilha**, nunca uma pessoa só. Duas pessoas com o mesmo cargo no mesmo setor
  é caso normal e a primeira versão do desenho escondia isso.
- Cartão de pessoa: alça de arrastar, avatar neutro com **anel na cor do setor**,
  nome, cargo em linha secundária.
- Pessoa **desligada** permanece na célula, esmaecida, com o rótulo "Desligada".
  Sumir seria mentir: os lançamentos dela seguem no sistema com a autoria dela.
- Célula vazia oferece **"+ pessoa"**, e quem for criado ali **já nasce com
  aquele setor e aquele cargo** (A3).

### O canto dos não posicionados
A interseção "Sem setor" × "Sem cargo definido" recebe quem foi admitido e ainda
não foi colocado. Hoje essa pessoa se perde no meio da tabela; ali ela fica
visível e resolver é arrastá-la para o lugar.

## B3. O nome do cargo

**Placa escalada** (opção C do mockup `tela-completa-v2.html`, escolhida pelo
dono): chip com fundo `--accent-soft`, texto `--accent-strong`, em
`--font-display`, com o tamanho variando conforme o grau da faixa. Ao lado, a
contagem de pessoas que usam aquele cargo, em Sora.

Duas alternativas foram desenhadas e recusadas por ele: texto indigo sublinhado
(mais leve, menos visível) e contorno uniforme (mais botão, menos hierarquia).

Ponto de atenção para a implementação: a versão anterior usava só texto preto
escalado e o dono reprovou — *"fica estranho só tudo preto, não parece
clicável"*. **A affordance de clique é requisito, não enfeite.**

Criar cargo: **"+ cargo"** tracejado dentro da faixa, na mesma família visual dos
chips ao lado — cria já no grau daquela faixa.

## B4. Os três painéis

Uma região só, à direita, com três conteúdos (A4):

| Clique em | Abre | Conteúdo |
|---|---|---|
| Cabeçalho de coluna | **Setor** | nome, cor, ícone, gasto do período, **lista de categorias do setor** (com criar), apagar |
| Placa de cargo | **Cargo** | nome, grau, escopo de visibilidade, matriz de permissões, duplicar, apagar |
| Cartão de pessoa | **Pessoa** | nome, e-mail, setor, cargo, situação, desligar/religar, remover |

⚠️ **As categorias do setor são requisito, não extra.** A primeira versão do
desenho trocou as abas pela matriz e **perdeu silenciosamente** a lista de
categorias que hoje vive dentro de cada setor (`CategoriasDoSetor.tsx`). O painel
de setor é onde elas voltam a morar. Nada que as três abas fazem hoje pode
desaparecer.

## B5. A visão em lista

**Obrigatória nesta fase** (decisão do dono). A grade não cabe em 390px nem
aguenta 9 setores sem rolagem lateral.

- Alternância grade/lista no topo, com a escolha lembrada.
- **Lista é o padrão no celular**; grade a partir do tablet.
- A lista mostra as mesmas pessoas com as mesmas ações, ordenada por grau e
  agrupada por setor, e abre os mesmos três painéis.

## B6. Arrastar

**Com `dnd-kit`** (decisão do dono, contra a minha recomendação de começar sem
biblioteca — registrada aqui para revisão futura).

- Dependência nova, ~25 KB, headless, sem CSS próprio — não colide com o `cn()`
  deste projeto.
- Arrastar **na horizontal** troca o `setor_id`; **na vertical**, o `cargo_id`
  para um cargo do grau de destino. São exatamente os dois campos editáveis de
  `espaco_membros` — nenhum gesto sem significado.
- Soltar numa faixa com **mais de um cargo** precisa perguntar qual; soltar numa
  com um só resolve direto.
- **Requisitos que o arrastar não pode dispensar:** equivalente por teclado,
  equivalente por toque, respeito a `prefers-reduced-motion`, e recusa visível
  quando a RLS não permitiria a mudança (`pode_outorgar_cargo` /
  `rank_escopo`) — a UI não pode oferecer o que o servidor vai negar. Esse foi
  exatamente o Critical da Fase 6, Task 7; não repetir.

## B7. Estados que a tela precisa ter

Levantados no mockup e ainda não desenhados — o plano de implementação deve
cobrir cada um:

1. **Empresa recém-criada** (1 setor, 2 pessoas): a grade fica quase vazia e
   parece quebrada. Precisa de um primeiro-uso próprio, que convide a criar
   setor e cargo em vez de mostrar uma grade oca.
2. **Empresa grande** (9+ setores): rolagem horizontal com o cabeçalho de faixa
   fixo à esquerda.
3. **Erro de carregamento** e **carregando**, coerentes com o resto do Empresa.
4. **Sem permissão**: quem não pode administrar vê a grade em leitura, sem
   alças, sem "+", sem painéis de edição.

## B8. O que fica fora

- **Organograma com relação de chefia** — exigiria dado que não existe.
- **Pessoa em mais de um setor** — dívida 12 do ROADMAP, decisão de produto
  ainda aberta.
- **Cor por cargo** — recusada em A1.
- **Reordenar cargos arrastando** (renumeração em cascata) — continua dívida da
  Fase 6; aqui se arrasta *pessoa*, não cargo.

## B9. Riscos conhecidos

1. **A suíte de testes atual fixa o contrato da tela velha.** `hierarquia.spec.ts`
   tem 1024 linhas, mais 5 arquivos em `visual-empresa/` e
   `criar-funcionario-cargo.spec.ts`. Eles dependem de nomes de aba, rótulos de
   campo, texto de botão, `data-hierarquia` e estrutura de `<table>`. Uma
   reestruturação **invalida boa parte deles por desenho, não por regressão** —
   distinguir os dois casos é trabalho real e precisa estar no plano, com a
   regra de sempre: **nunca ajustar o produto para o teste velho passar**.
2. **`HierarquiaPage.tsx` tem 894 linhas e 9 componentes internos.** A
   reestruturação é a hora de quebrá-lo; deixar como está multiplica o problema.
3. **A cor do setor sai da Hierarquia** (A1) e toca gráficos, DRE e filtros.
   Cada lugar é uma mudança pequena, mas são vários — o plano deve listá-los.

---

# PARTE C — O DRE

Segunda tela da campanha. Levantamento em
`.superpowers/dre-redesign/levantamento-dre-atual.md`; mockups em
`.superpowers/brainstorm/` (`dre-direcoes.html`).

Herda de saída **A1** (cor do setor), **A3**, **A4** e **A6**.

## C1. O diagnóstico

Irmão do da Hierarquia: **a tela se chama DRE e não é uma.** Hoje mostra três
cartões (Receita, Despesa, Saldo), uma cascata de três degraus e uma lista plana
de categorias — três pedaços contando a mesma coisa três vezes. Além disso:

- **Ignora setor por completo.** `setor_id` existe em `Transacao` e em
  `Categoria`, e `OrcadoXRealizado`/`GastoPorSetor` já usam — só a DRE não
  (`DrePage.tsx:96`, `useTransacoes` sem filtro de setor). Não dá para perguntar
  "como foi o Comercial?".
- **Não compara com nada.** Um número sozinho não diz se foi bom.
- **Não tem controle próprio nenhum.** O único filtro (mês) mora na Topbar.
- **Promete o microprocesso `13.4`** (balancete e balanço) em docblock e
  `Eyebrow`, e entrega só o `2.3` (apuração da DRE gerencial). A promessa sai do
  texto nesta fase.
- **Desloca o conteúdo ao carregar** (`DrePage.tsx:128`): a seção da cascata
  some durante loading/erro sem reservar espaço.

## C2. Escopo: DRE **gerencial** (decisão do dono)

**Dentro** — as duas capacidades que o banco já permite sem migration nenhuma:
recorte por setor e comparação entre períodos.

**Fora** — a cascata contábil de verdade (receita bruta, deduções, receita
líquida, custos, lucro bruto, despesas operacionais, EBITDA). Vira **dívida 42**
do ROADMAP. O custo dela não é a migration: é o **trabalho humano contínuo** de
classificar cada categoria numa posição contábil, hoje e para sempre.

## C3. A forma: duas visões, um alternador

Aprovadas as duas juntas. Alternador no topo, no mesmo molde do "Grade / Lista"
da Hierarquia, com a escolha lembrada.

**Demonstrativo (padrão).** As linhas contábeis são o eixo. Uma tabela só:
`linha | período | % da receita | período anterior | variação`. Clicar numa linha
expande as categorias dela. Setor é um filtro no topo. É a forma que **aguenta a
dívida 42 quando ela for paga** — os níveis novos entram como linhas, sem
redesenho.

**Matriz por setor.** O setor é o eixo, nas colunas (mais uma coluna Total), com
a cor de A1 — mesma gramática visual da Hierarquia. Linhas: Receita, Despesas,
Resultado (com margem), e uma linha de variação contra o período anterior.
Responde de relance o que hoje é invisível: **qual setor sustenta a empresa e
qual dá prejuízo.**

## C4. O topo, comum às duas

Substitui os três cartões atuais por uma faixa só: resultado do período em
número grande, variação contra o período anterior, margem (atual e anterior), e
os seis meses anteriores em barras. A série vem de `serieMensal`
(`lib/agregacao.ts`), que já existe — custo zero.

## C5. A cascata muda de trabalho

`CascataDre.tsx` (reconstruída com `recharts` em 27/08) **deixa de mostrar o
total** — a tabela já faz isso em números, melhor. Passa a mostrar **o setor em
foco**, com receita, despesas e resultado só dele. Deixa de repetir e passa a
mostrar algo que nenhuma outra peça mostra.

"Setor em foco" tem um significado em cada visão, e os dois valem: na **Matriz**,
é a coluna que se clicou; no **Demonstrativo**, é o setor escolhido no filtro.
**Sem setor em foco a cascata não aparece** — o total já está no herói e na
tabela, e desenhá-lo de novo era exatamente o problema de hoje.

Consequência: o `aria-label` "Cascata da DRE" e o contrato de
`cascata-dre.spec.ts` mudam — o gráfico passa a nomear o setor.

## C6. Exportar

**CSV nesta fase**, do que está na tela, respeitando filtro de setor e período.
São os mesmos dados já agregados virando texto. **PDF formatado** para entregar
ao cliente vira **dívida 43**.

## C7. Controles

O seletor de período **continua na Topbar** — ele é global (vale para
Lançamentos, Pendências e DRE) e movê-lo quebraria as outras telas. A DRE ganha
controles próprios só do que é dela: filtro de setor, seletor de comparação,
alternador de visão e exportar.

## C8. Estados

1. **Carregando**: espaço reservado, sem deslocamento vertical — conserta
   `DrePage.tsx:128`.
2. **Período sem transação**: estado vazio que diga o que fazer, não uma tabela
   de zeros.
3. **Erro de consulta**, coerente com o resto do Empresa.
4. **Celular**: o Demonstrativo esconde a coluna do período anterior e mantém
   valor + variação; a Matriz cai para o Demonstrativo, com o setor como filtro.

## C9. Riscos

- `cascata-dre.spec.ts` trava o `aria-label` "Cascata da DRE" e os textos
  "Receita"/"Despesas"/"Resultado" dentro do `<svg>`; C5 muda esse contrato de
  propósito.
- `topbar-titulo.spec.ts` trava o `<h1>` "DRE" — não muda.
- A tabela por categoria e os três cartões **não têm teste dedicado** hoje: o
  plano precisa criar cobertura antes de reescrevê-los, senão a reformulação
  acontece sem rede.

---

# PARTE D — A Análises

Levantamento em `.superpowers/dre-redesign/sobreposicao-painel-dre-analises.md`
e `.superpowers/dre-redesign/reaproveitamento-consultor-ia.md`; mockup em
`.superpowers/brainstorm/analises.html`.

## D1. O diagnóstico: ela não é dona de nada

Medido linha a linha: **toda pergunta que a Análises responde, outra tela já
responde** — e com janela de tempo diferente, num caso com conta diferente. O
único item exclusivo dela é o seletor de 3/6/12 meses, que é um controle, não
uma resposta.

Pior: a sobreposição já produz **divergência em produção hoje**.

1. **A Análises ignora o mês ativo.** Ancora tudo em `hoje`, o relógio real.
   Navegar para julho em Lançamentos e abrir a Análises devolve agosto, sem
   aviso.
2. **Existem duas funções `serieMensal`** — `lib/agregacao.ts:159` e
   `lib/analisesEmpresa.ts:89` — mesmo nome, regras diferentes.
3. **Orçado × realizado tem duas contas.** A Análises soma bruto, sem casar
   setor e categoria; a aba Orçamento usa `agregarOrcadoPorCentro()`. O número
   da Análises é o menos correto.
4. **Rótulos de microprocesso errados.** `GastoPorSetor` declara `1.2`, que no
   Mapa é "metas e budget"; a Análises declara `2.5` ("forecast") sem projetar
   nada — quem projeta é o Painel, que não cita `2.5`.

## D2. A identidade: a única tela que interpreta

A Análises deixa de mostrar números e passa a **explicá-los**. É a única tela do
produto que faz isso — e é exatamente o serviço que a Torres vende.

**A regra que sustenta tudo: o app calcula, a IA narra.** Todo número que
aparece foi somado pelo código; a IA recebe os totais prontos e escreve o que
significam. **Ela nunca soma nada.** Num app de dinheiro, IA que calcula é
risco; IA que interpreta número auditado, não.

## D3. A forma

- **Fatos à esquerda**, determinísticos, sempre visíveis, custo zero. A tela
  serve mesmo com a IA fora do ar.
- **Leitura à direita**, gerada sob demanda.
- Toda afirmação da IA fica ao lado do número que a gerou — **auditável em
  paralelo**.
- Quatro estados, nenhum dos quais existe hoje no app: **antes de gerar**
  (nada foi gasto), **gerando**, **gerada** (com hora), e
  **desatualizada/indisponível** — a tela sabe quando entraram lançamentos
  depois da última leitura e diz isso.

## D4. Geração sob demanda — decisão do dono

Nenhuma chamada de IA acontece ao abrir a aba. Só o botão "Analisar este
período" gasta. Motivo concreto: **o app não tem controle de quota nenhum**; a
única defesa contra custo hoje é o rate limit do Gemini. Sob demanda tira esta
tela desse ponto cego — quem não clica, não gasta. A falta de quota em si
continua sendo dívida (ROADMAP 44).

## D5. O que alimenta a leitura

Tudo já calculado no app. **Nenhuma consulta nova, nenhuma tool nova** — só
mais número no mesmo prompt:

| Fonte | Já existe em | O que a leitura ganha |
|---|---|---|
| `resultado`, margem, variação | `agregacao.ts` | o veredito do período |
| resultado por setor | `gastoPorSetor` + receita por setor | quem sustenta e quem pesa |
| `projecaoFimDoMes` | `agregacao.ts`, hoje só o Painel usa | "no ritmo atual, fecha em X" — o **único forecast real do produto**, hoje sem ninguém para interpretá-lo |
| `agregarOrcadoPorCentro()` | aba Orçamento | "Marketing está 8% acima do orçado" |
| `agruparPorFaixa` (aging) | agenda de vencimentos | risco de caixa que o resultado do mês não mostra |
| `serieMensal` (unificada) | `agregacao.ts` | memória: "quarto mês seguido" |
| `detectarInsights` | `useInsightProativo` | **as regras acham, a IA explica** |

⚠️ **Estas quatro últimas fontes (projeção, orçado, aging, insights) são
recomendação minha**, aprovadas em conversa mas não desenhadas no mockup. O dono
deve confirmá-las ao revisar; se vetar, saem sem afetar o resto do desenho.

**Regra dura:** se a IA cita um número, esse número tem de estar visível no
painel de fatos. Não coube lá, não entra no prompt.

## D6. O insight determinístico deixa de competir

`useInsightProativo` é **100% determinístico** — o arquivo diz isso
explicitamente, nunca chama modelo nenhum. Ele e a leitura da IA hoje fariam a
mesma coisa: apontar o que merece atenção. Em vez de escolher um, **encadeia-se
os dois**: as regras acham a anomalia (verificável, grátis), a IA explica por que
importa. O bloco do Painel vira a chamada que leva à leitura completa.

## D7. Reaproveitamento técnico

- **Sem Edge Function nova.** `consultor-ia` já aceita mensagens livres e tem
  contrato estável (`{reply, acoes?, erro?}`).
- **Sem tools novas**, porque a IA não busca dado — recebe pronto (D2). Isso
  também dispensa o laço agêntico de até 5 iterações: **uma chamada, uma
  resposta**.
- Modelo: **Gemini `gemini-3.5-flash-lite`** via endpoint compatível com OpenAI,
  `GEMINI_API_KEY` só na Edge Function. (O `README.md` daquela função está
  desatualizado — fala de GitHub Models. Corrigir junto.)
- Escopo por espaço **garantido no servidor** (`espaco_membros` validado antes de
  qualquer consulta) e `verify_jwt: true`. Não depende do cliente.
- "Perguntar ao Consultor" abre o chat já **com o contexto do período**,
  reaproveitando as 19 tools que já existem.

## D8. O que sai da Análises

| Sai | Vai para |
|---|---|
| Tendência mensal + seletor 3/6/12 | **DRE**, como terceira visão |
| Donut por setor | **DRE**, na Matriz |
| Donut por categoria | **DRE**, no Demonstrativo |
| Orçado × realizado (conta errada) | **morre** — o Orçamento é o dono |

---

# PARTE E — O que muda no Painel e no Orçamento

**Painel — o hub resume e aponta.** Nenhum bloco sai; muda o papel. `MiniDre`,
`GastoPorSetor`, `OrcadoCompacto` e `RioFluxo` deixam de ser segundas
implementações e viram resumos que **levam à tela dona**. O Painel passa a ser
dono claro do que só existe nele: agenda de vencimentos, fita de lançamentos,
insight determinístico e a projeção de fim de mês.

**Orçamento — dono único do orçado × realizado**, com `agregarOrcadoPorCentro()`
como a única conta do produto para isso.

Depois desta campanha, cada pergunta de negócio tem **exatamente um dono**.

---

# PARTE F — Como isto vira código

## F1. Três fases, três planos

- **Fase A — Hierarquia** (Parte B): matriz, lista, `dnd-kit`, migration de
  `setores.cor`/`icone`, três painéis, quebra de `HierarquiaPage.tsx` (894
  linhas) e a reescrita da suíte que fixa o contrato da tela velha. A maior.
- **Fase B — DRE** (Parte C): três visões com alternador (Demonstrativo, Matriz,
  Tendência), herói com comparação, recorte por setor, cascata por setor, CSV.
  **Depende da Fase A**: a cor do setor (A1) nasce lá.
- **Fase C — Análises + limpeza** (Partes D e E): a leitura da IA, os quatro
  defeitos de D1 consertados, e o Painel virando hub de verdade. **Depende da
  Fase B**: a Tendência precisa ter chegado ao DRE antes de sair da Análises,
  senão a função some do produto no intervalo.

A Parte A não vira tarefa: é o critério de revisão das três.

## F2. O método, que se repete nas telas seguintes

Levantamento factual primeiro, mockup no navegador para o dono julgar vendo,
decisões registradas antes de qualquer código, e toda decisão que ele toma
contra a minha recomendação fica anotada como dele.
