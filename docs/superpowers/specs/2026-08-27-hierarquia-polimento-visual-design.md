# Polimento visual/UX da Hierarquia (Pessoas + Cargo + Setores) — Design

**Status:** aprovado em conversa (27/08/2026), pronto para virar plano de implementação.

## Contexto

Depois de fechar a navegação retrátil e a limpeza de cabeçalhos (rodada anterior,
mesclada em `master` no commit `0f008c6`), o dono revisou a tela de Hierarquia do
Volt Empresa (`/empresa/pessoas`, abas Pessoas/Cargo/Setores) e apontou vários
problemas de acabamento visual e de fluxo. Esta é a frente mais larga de um
brainstorm de 5 itens de polimento — os outros 4 (aba Contas, cabeçalhos das
telas, gráfico do DRE, gráfico "por setor" do Painel Hub) são mudanças *bounded*
e não geram spec próprio; ficam registrados só no plano de implementação.

Este documento cobre só a Hierarquia porque é a frente que toca mais telas, mais
componentes compartilhados, e tem uma decisão de arquitetura de interação (o
`CriacaoInline` vira popover) que vale documentar antes de implementar.

## Estratégia geral (vale para as 5 frentes do brainstorm, registrada aqui por ser
onde ela mais se aplica)

Abusar de libs e templates já existentes: quando um padrão pronto (de uma lib já
instalada, ou de um template/exemplo público bem estabelecido) resolve o
problema, copiar a lógica/comportamento direto. Onde colidir com as convenções
do projeto — principalmente `cn()` deste projeto ser `join(' ')` puro (sem
`tailwind-merge`), o que faz string de classe de template colidir em silêncio
com a classe da base — rouba-se só o **contrato de interação** (como fizemos com
a Sidebar do shadcn/ui na navegação retrátil), nunca a string de classes.

Para o popover de criação (`CriacaoInline`), o contrato roubado é o do
**Radix Popover / shadcn "Popover with Form"**: painel ancorado no elemento
gatilho, foco move para dentro do painel ao abrir e volta ao gatilho ao fechar,
fecha com `Esc` ou clique fora, evita sair da viewport. A implementação é
feita na mão (sem instalar Radix — zero dependência nova), reaproveitando o
MESMO padrão que a Gaveta da navegação (`AppShellEmpresa.tsx`) e a
`PaletaComandos.tsx` já usam neste projeto para foco preso + `Esc` + clique
fora — não é a primeira vez que esse mecanismo é escrito aqui.

## 1. Pessoas (`PessoasPage.tsx`)

### 1.1 Setor/cargo duplicado

**Problema:** cada linha da tabela mostra o nome do setor/cargo como texto
solto (`<span>{nomeDoSetor(...)}</span>`), e logo abaixo — só para quem pode
administrar — um `<select>` que já mostra o MESMO valor como opção
selecionada. Repetição sem propósito.

**Decisão:** o `<span>` de texto solto sai para quem pode administrar. O
`<select>` passa a ser a única fonte visual do valor atual — sua opção
selecionada já mostra o nome. Para quem **não pode** administrar (sem
`podeAdministrar`), o texto solto continua sendo a única exibição (não há
select para eles hoje, e não vai passar a haver).

Ajuste concreto em `PessoasPage.tsx` (célula de setor, ~linha 238-260, e a
mesma estrutura na célula de cargo ~linha 261-283): o `<span title={...}>`
só renderiza no ramo `!podeAdministrar`; o `<select>` já existente passa a
ser o único elemento no ramo `podeAdministrar`.

### 1.2 Badge "Desligada"

**Problema:** usa a variante `neutral` do `Badge` (cinza), quando existe uma
variante `negative` (vermelho) mais expressiva para o estado.

**Decisão:** trocar para `variant="negative"` quando `!ativo`. `variant="positive"`
continua para `ativo`. Sem componente novo — `Badge.tsx` já declara a variante
(`negative: 'bg-negative-soft text-negative'`, conferir a classe exata no
arquivo antes de aplicar).

### 1.3 Botões Desligar / Remover

**Problema:** "Desligar" hoje é um link de texto sublinhado
(`text-xs font-medium text-accent underline-offset-2 hover:underline`), sem
borda nem fundo — não parece um botão clicável. "Remover" é um botão
icon-only (`UserMinus`, sem rótulo visível), com hover mas nenhuma affordance
em repouso.

**Decisão:** os dois viram botões de verdade, com borda/fundo visível em
repouso (não só no hover), e rótulo de texto visível ao lado do ícone nos
dois — não só `aria-label`. Hierarquia visual: "Desligar/Religar" como botão
secundário (borda neutra, sem cor de perigo — é reversível); "Remover" como
botão com tom de perigo (usar os tokens `--negative`/`--negative-soft` que
`ExcluirDialog`/`ContasPage` já usam para ações destrutivas — ver
`ContasPage.tsx` linha ~211-218 para o padrão exato de classes de botão
destrutivo secundário deste projeto, e replicar o mesmo vocabulário aqui em
vez de inventar um novo).

Os dois continuam só visíveis para `podeAdministrar` (comportamento atual,
não muda).

## 2. Cargo (`AbaCargos` em `HierarquiaPage.tsx`, e `EditorDeCargo.tsx`)

**Problema relatado:** "aba toda mal estilizada" — sem detalhe mais
específico levantado na conversa além do que a criação inline resolve
(seção 3).

**Decisão:** a aba Cargo recebe o mesmo tratamento de polimento visual das
outras abas da Hierarquia — cards/listas usando os componentes e tokens já
padronizados no resto do Empresa (`GlassCard`, espaçamento consistente com
`ContasPage`/`DrePage`, etc.), sem introduzir um vocabulário visual novo só
para esta aba. Como não há uma lista fechada de mudanças pontuais aqui (ao
contrário das seções 1 e 3, que têm decisões nomeadas), esta parte do
trabalho passa obrigatoriamente pela skill `frontend-design` na fase de
implementação — ela impõe o piso de qualidade (responsivo, foco visível,
`prefers-reduced-motion`) e a direção estética antes de qualquer classe ser
escrita, do mesmo jeito que a Tarefa 3 do plano de navegação retrátil já fez
para a barra lateral. O plano de implementação deve reservar uma tarefa
própria para essa vistoria, com o resultado documentado (mesmo formato do
`2026-08-26-nav-retratil-direcao-visual.md`).

## 3. `CriacaoInline` — vira popover (usado por Cargo, Setor e Categoria)

**Onde vive hoje:** `HierarquiaPage.tsx`, componente `CriacaoInline`
(~linha 305-383). É a MESMA função usada para "Novo cargo" (dentro de
`ListaCargos`), "Novo setor" (dentro de `AbaSetores`), e criação de
categoria (`CategoriasDoSetor.tsx`, importado de lá). Hoje é uma caixa
inline (`border border-border-glass bg-surface p-3`) que expande no lugar
onde o gatilho estava, com um campo `Input` e o par de botões
`Salvar {rótulo}` / `Cancelar` (`variant="ghost"`).

**Problema relatado:** parece um modal pobre — feio, simples, "Cancelar pra
fora" (sem hierarquia visual clara com o Salvar).

**Decisão:** vira um **popover ancorado no gatilho** (o link/botão "+ Novo
cargo"/"+ Novo setor" etc.), não mais uma caixa que empurra o layout ao
redor. Contrato de interação (roubado do Radix Popover, implementado na mão
— ver "Estratégia geral" acima):

- Abre ancorado ao gatilho que o disparou (posição abaixo, alinhado à
  esquerda do gatilho). **Não há precedente de detecção de borda/flip neste
  projeto** (o tooltip da Trilha da navegação, por exemplo, é sempre fixo à
  direita, sem fallback) — esta é a primeira vez que isso é escrito aqui.
  Fica para a implementação decidir o nível de sofisticação: o mínimo
  aceitável é o popover nunca vazar para fora do `<main>` nas larguras que os
  outros overlays do projeto já cobrem (checar contra os breakpoints que
  `nav-gaveta.spec.ts`/`empresa-shell.spec.ts` já testam); um algoritmo de
  flip completo não é exigência deste spec.
- Foco entra automaticamente no primeiro campo (`Input` do nome) ao abrir.
- Fecha com `Esc` (foco volta ao gatilho), clique fora do painel, ou
  `Salvar`/`Cancelar`.
- Painel com sombra e fundo destacado (`bg-surface-strong` + `shadow-glass-lg`
  ou equivalente já usado em outros overlays do projeto — conferir
  `DrawerDetalhes.tsx`/`PaletaComandos.tsx` para o vocabulário exato de
  elevação antes de inventar um novo).
- `Salvar` continua como botão primário (`Button` sem `variant`, como hoje).
  `Cancelar` continua secundário, mas ganha o mesmo tratamento de "parecer
  botão de verdade" da seção 1.3 (nada de texto solto) — mantém `variant="ghost"`
  do design system, mas com o posicionamento e respiro corrigidos dentro do
  novo painel (lado a lado com Salvar, mesma altura, sem "sobrar" fora do
  agrupamento visual).
- Sem transição de entrada elaborada — só o essencial (opacidade/leve escala,
  `--duration-fast`, `motion-reduce:` respeitado), o foco do trabalho é
  fluidez de uso, não coreografia.

Isso é código compartilhado: a mudança em `CriacaoInline` propaga
automaticamente para Cargo, Setor e Categoria (a única coisa que continua
variando entre os três é o `renderGatilho`, como já é hoje).

## 4. Setores — fluxo de criação em um passo só

**Problema relatado:** hoje é criar a categoria (só nome, via
`CriacaoInline`) → aparece na lista → clicar nela → só aí abre o editor de
personalização (ícone + cor, ver `CategoriasDoSetor.tsx`, usa `Icone` +
`ICONES_CATEGORIA`). Dois cliques e uma navegação de lista para terminar uma
única tarefa.

**Decisão:** o MESMO popover da seção 3, quando usado para criar setor,
ganha os campos de personalização (seletor de ícone entre `ICONES_CATEGORIA`
+ seletor de cor) **no mesmo formulário**, junto do nome — não em uma etapa
separada. Um clique em "Salvar setor" cria o registro já com nome, ícone e
cor definidos.

Isso é uma variação do `CriacaoInline` só para o caso de setor (Cargo não
tem ícone/cor hoje — não ganha esses campos). A forma mais simples de
resolver sem duplicar o componente: `CriacaoInline` ganha uma prop opcional
de "campos extras" (render prop, no molde de `renderGatilho`) que o
chamador de Setor passa (o seletor de ícone/cor) e os chamadores de
Cargo/Categoria não passam. **Decisão explícita para não ficar em aberto na
implementação:** a personalização (ícone/cor) tem valores padrão sensatos
pré-selecionados (primeiro ícone de `ICONES_CATEGORIA`, uma cor do conjunto
padrão) — a pessoa pode aceitar o padrão e só digitar o nome, ou trocar
ícone/cor ali mesmo antes de salvar. Isso mantém o fluxo "rápido, focado em
usabilidade" pedido: quem quer só criar rápido não é obrigado a mexer em
ícone/cor.

O editor de personalização que hoje abre ao clicar num setor existente
(`CategoriasDoSetor.tsx`) continua existindo do jeito que está — serve para
EDITAR um setor já criado, não é substituído. A mudança é só na CRIAÇÃO.

## O que fica fora deste spec

- As outras 4 frentes do brainstorm (Contas, cabeçalhos, gráfico DRE,
  gráfico por setor) — bounded, sem spec, vão direto para o plano de
  implementação como tarefas próprias.
- Qualquer mudança em regra de permissão/backend — nada aqui toca RLS,
  migration, ou lógica de quem pode administrar. É só como a mesma
  informação já disponível é mostrada e editada.
- O editor de personalização de setor JÁ EXISTENTE (`CategoriasDoSetor.tsx`,
  fluxo de edição pós-criação) não é redesenhado — só deixa de ser o único
  caminho para dar nome+ícone+cor a um setor novo.
