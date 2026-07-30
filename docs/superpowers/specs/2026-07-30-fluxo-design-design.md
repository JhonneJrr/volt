---
tipo: spec
fase: FLUXO
status: aprovado
data: 2026-07-30
projeto: meus-gastos
tags: [meus-gastos, spec]
---

> Relacionado: [[2026-07-30-fluxo-redesign]] (o plano derivado deste spec)

> ⚠️ Atualizações pós-aprovação (2026-07-30): limiar de alerta unificado em
> **85%** (não 80% — ver `LIMIAR_QUASE_ORCAMENTO`); ação padrão de Metas é
> sempre **Nova meta** (decisão do dono na auditoria, não a condicional do
> §2.3).

# FLUXO — redesenho da interface do Meus Gastos

**Data:** 2026-07-30
**Status:** spec aprovado no brainstorm; aguarda plano de implementação.

## Resumo

O app ganha uma identidade visual própria — **FLUXO** — construída sobre uma
metáfora única: **dinheiro é água**. O header de cada aba vira o *reservatório*
do período, os orçamentos viram *eclusas* com nível d'água, a lista de
lançamentos é costurada por um *fio* de correnteza, e adicionar um lançamento é
uma *gota* que cai no reservatório e faz o nível subir.

Junto vem uma mudança de interação: o botão flutuante deixa de ser um atalho
mudo e passa a ser um **leque magnético** — toque dispara a ação da aba atual,
deslizar abre um arco com as ações de todas as abas de lançamento, e segurar
parado revela um segundo anel com as ações secundárias.

Nada de informação existente é removido. Todos os gráficos, filtros, diálogos e
fluxos atuais permanecem; o que muda é a pele, a tipografia dos números, o
comportamento do header ao rolar e o modo de acionar as ações de criação.

## Motivação

O dono descreveu o header atual como "amador, faltando um molho". A tela
funciona, mas não tem assinatura: é a composição neutra que qualquer app de
finanças teria. Ao mesmo tempo, as três páginas de lançamento (Gastos, Carteira,
Metas) duplicam o mesmo par "botão no cabeçalho + FAB fixo", e criar algo de uma
aba enquanto se está em outra exige navegar até lá.

## Princípios que governam este redesenho

1. **Nada de retrocesso.** Todo dado, gráfico e ação existente continua
   acessível. Componentes de gráfico são re-vestidos, nunca removidos.
2. **Acessibilidade é requisito, não enfeite.** Rótulos escritos vencem ícones
   mudos; todo gesto tem um equivalente por toque; `prefers-reduced-motion`
   desliga as animações ambientes; nomes acessíveis são estáveis entre estados.
3. **Ousadia concentrada.** A metáfora da água é o elemento memorável. Tudo ao
   redor fica quieto e disciplinado.
4. **Movimento com propósito.** Cada animação comunica algo real (nível do
   orçamento, chegada de um lançamento, transição de estado). Nada de efeito
   decorativo que não carregue informação.

---

## Parte 1 — A identidade FLUXO

### 1.1 Reservatório (header de cada aba)

O cabeçalho vira um cartão de vidro contendo água animada. O **nível da água é
dado real**: a fração do orçamento total do mês já consumida (Gastos), ou o
equivalente semântico de cada aba (ver §1.6). Duas ondas em velocidades
diferentes criam o movimento; a superior é a cor de destaque, a inferior é a
positiva, ambas translúcidas.

O conteúdo textual do reservatório, de cima para baixo:

- **Overline:** nome da aba + período, com as setas de navegação de mês.
- **Número principal:** o valor do período, em tipografia display.
- **Delta:** variação percentual contra o período anterior.
- **Rótulo do nível:** "58% do orçamento do mês", ancorado na base, sobre a água.

### 1.2 Respiro (o header ao rolar)

Conforme a página rola, o reservatório **se transforma continuamente** — não por
etapas, mas interpolado pixel a pixel pela posição do scroll (0 a 110px de
rolagem mapeiam a transição inteira):

- Altura: 148px → 48px.
- Margens laterais do container: 10px → 0. **O próprio cartão se estica até as
  bordas da tela** e vira a barra do topo. Não existe camada de vidro fosco
  extra por trás: é o cartão que cobre a faixa inteira.
- Cantos superiores: 20px → 0 (retos, encostando na borda); cantos inferiores
  permanecem arredondados.
- O texto expandido esvanece; um texto compacto (nome curto + valor) aparece
  sobre a água.
- Os chips de período se recolhem (altura e opacidade a zero) e voltam ao subir.
- A água permanece visível dentro da barra compacta — o nível continua legível.

### 1.3 Botão de criação no reservatório

Uma pílula com **rótulo escrito** ancorada no canto inferior direito do
reservatório:

- Estado expandido: pílula "＋ Adicionar" (108×38px), fundo `--accent-strong`,
  texto `--accent-contrast`.
- Estado compacto: encolhe para um círculo de 30px; o texto esvanece, o "＋"
  permanece.
- `aria-label="Adicionar"` **idêntico nos dois estados** — leitores de tela nunca
  perdem o controle.
- O rótulo é genérico ("Adicionar", não "Gasto") porque a aba Gastos contém tanto
  lançamentos quanto orçamentos; o rótulo específico apareceria como promessa
  falsa.
- Aciona exatamente a mesma ação padrão do FAB (§2.2).

### 1.4 Eclusas (orçamentos)

As barras de progresso de orçamento viram canaletas horizontais de vidro
preenchidas por água até a fração usada. Mesmos dados de hoje (limite, gasto,
restante, percentual), mesma ordem, mesmos números — pele nova.

- A água enche com animação quando a eclusa entra na viewport (uma vez só).
- Acima de 80% de uso, a eclusa muda para a cor de alerta e o texto passa a
  "Quase no limite".
- Ultrapassando 100%, cor negativa e "Estourou".
- Os números permanecem escritos: valor restante em destaque, percentual como
  legenda. A cor nunca é o único portador da informação.

### 1.5 Fio (lista de lançamentos)

Uma linha vertical fina em gradiente (destaque → positivo) percorre a lateral
esquerda da lista. Cada lançamento tem um nó circular na cor da sua categoria,
transformando o extrato numa linha do tempo. É decoração estrutural: não
substitui nenhuma informação, apenas dá continuidade visual.

### 1.6 A metáfora por aba

| Aba | Reservatório mostra | Nível da água |
|---|---|---|
| Gastos | total gasto no período | % do orçamento total do mês usado |
| Carteira | saldo geral | proporção entre entradas e saídas do mês |
| Metas | total guardado | % do total dos alvos já guardado |
| Análises | (mantém o header atual) | — |
| Consultor | (mantém o header atual) | — |
| Ajustes | (mantém o header atual) | — |

Abas sem ação de criação e sem número-síntese não recebem reservatório: forçar a
metáfora onde ela não tem dado real a esvaziaria.

### 1.7 Tipografia

Os **números** (valor do período, valores de lançamento, valores de orçamento)
passam a usar uma face display geométrica com numerais tabulares. O restante da
interface continua na face atual. Isso dá personalidade sem custo de leitura e
sem inflar o bundle além de um peso adicional.

Toda a numeração monetária usa `font-variant-numeric: tabular-nums` para não
"dançar" durante animações de contagem.

---

## Parte 2 — O Leque Magnético

### 2.1 O problema que resolve

Hoje o botão flutuante duplica o botão do cabeçalho e só cria a entidade da aba
atual. Criar um aporte estando na aba Gastos exige navegar até Metas.

### 2.2 Comportamento

Um único controle, três gestos, **sem nenhum temporizador no caminho comum**:

- **Toque seco** → dispara imediatamente a ação padrão da aba atual. Zero espera:
  as bolhas do leque nascem no instante em que o dedo encosta e desaparecem ao
  soltar sem ter deslizado.
- **Deslizar (sem soltar)** → o leque já está aberto; as ações se dispõem num arco
  de 90° ao redor do polegar, todas à mesma distância. A seleção é por **ângulo**,
  não por alcance: um movimento curto na direção da bolha já a magnetiza (fatias
  de ±22°). A bolha selecionada cresce, ganha rótulo ampliado e um feixe
  direcional sai do botão apontando para ela. Soltar dispara; soltar fora de
  qualquer fatia cancela.
- **Segurar parado (~350ms sem deslizar)** → um segundo anel se expande por fora
  do primeiro com as **ações secundárias** (nova conta, nova categoria). Esse
  atraso é aceitável porque só afeta quem está explicitamente procurando mais
  opções; o toque seco e o deslize já terminaram antes dele.

**Decisão registrada:** o toque duplo foi considerado e descartado. Detectar um
segundo toque obriga a atrasar o primeiro em ~250ms, penalizando o caminho de
90% do uso para habilitar um caminho raro.

### 2.3 Ações no leque

Anel principal (ordem no arco, da mais próxima do polegar para a mais distante):

1. A ação padrão da aba atual (destacada com a cor de destaque).
2. As demais ações de lançamento: nova transação, nova movimentação, nova meta,
   aportar em meta.

Anel secundário (só por permanência): nova conta, nova categoria.

Na aba Metas, a ação padrão é condicional: **se existe exatamente uma meta ativa,
é "aportar" nela** (zero escolha extra); com duas ou mais, a ação padrão é "nova
meta" e "aportar" fica no anel, abrindo o seletor de meta.

### 2.4 Onde o leque aparece

Somente nas abas com ação de criação: Gastos, Carteira, Metas e Ajustes. Em
Análises (só leitura) e Consultor (o campo de mensagem é a ação principal da
tela) não há botão flutuante.

### 2.5 Acessibilidade do leque

- Todo destino do leque é alcançável sem gesto: o botão do cabeçalho cobre a ação
  padrão, e as demais permanecem acessíveis pelas suas telas de origem.
- O botão flutuante é um `<button>` real, focável, com nome acessível.
- Com `prefers-reduced-motion`, o leque aparece sem animação de mola e o feixe
  direcional é omitido; o comportamento permanece idêntico.

---

## Parte 3 — A gota (feedback de criação)

Ao confirmar a criação de um lançamento:

1. O botão pressiona (escala reduzida momentânea).
2. Uma gota parte do botão em direção ao reservatório.
3. Ao atingir a água: marola circular expandindo, o nível sobe para o novo valor,
   e o número principal conta até o novo total.
4. O lançamento novo entra na lista com destaque temporário.

Se a página não estiver no topo, ela rola suavemente para lá antes da gota, para
que o usuário veja o efeito no reservatório.

Com `prefers-reduced-motion`, a gota e a marola são suprimidas: o nível e o
número atualizam diretamente, e o item novo aparece sem deslocamento.

---

## Parte 4 — Temas

Ambos os temas usam os tokens já definidos em `app/src/index.css`. O tema escuro
**não é uma inversão automática** — a metáfora muda de natureza:

| Aspecto | Claro | Escuro |
|---|---|---|
| Água | tinta translúcida sobre vidro branco | luz: bem mais translúcida, com brilho difuso por trás |
| Rótulo sobre a água | branco com sombra | claro com sombra mais densa |
| Cor de alerta da eclusa | âmbar escuro | âmbar claro (o escuro desapareceria no fundo) |
| Botão de criação | texto claro sobre destaque | texto escuro sobre destaque claro |

O donut, o fio e os nós herdam as variáveis de tema e acompanham
automaticamente.

---

## Parte 5 — O que permanece intocado

Explicitamente preservado, sem alteração de comportamento:

- Navegação de mês, filtros de quinzena e **chips de categoria** na aba Gastos.
- Gráfico de rosca por categoria com legenda de valores (ganha animação de
  desenho ao entrar na viewport; dados e biblioteca inalterados).
- Todos os demais gráficos: comparativo de categorias, evolução de patrimônio,
  fluxo mensal, projeção de meta, anel de progresso de meta.
- Valores exatos de orçamento (limite, usado, restante) e o botão de definir.
- Lista de lançamentos com editar, excluir, origem, data e conta.
- Todos os diálogos de criação e edição, estados vazios e esqueletos de
  carregamento.
- Sincronização em tempo real, PWA, service worker.
- As regras duras do projeto: `lib/` como única porta ao backend, CSP, os testes
  existentes verdes.

---

## Parte 6 — Riscos e limites conhecidos

- **Densidade do leque.** Quatro a cinco fatias é o teto ergonômico. Acima disso a
  precisão angular exigida degrada a experiência. Se surgirem novas ações de
  criação, elas vão para o anel secundário, não para o principal.
- **Custo de animação contínua.** As ondas do reservatório animam sempre que
  visíveis. Precisam usar transformação composta (sem repintura de layout) e
  parar quando a aba está oculta, sob pena de consumo de bateria em dispositivos
  modestos.
- **O Respiro depende de scroll no container certo.** A página precisa rolar num
  contêiner conhecido; a implementação deve confirmar onde o scroll acontece hoje
  antes de amarrar o efeito.
- **Descoberta do gesto.** Usuários que nunca deslizarem terão a experiência de um
  botão comum — aceitável por desenho (o gesto é atalho, não requisito), mas vale
  medir se alguém chega a descobri-lo.
- **A metáfora exige orçamento definido.** Sem nenhum orçamento cadastrado, o
  nível de água da aba Gastos não tem base. Nesse caso o reservatório mostra a
  água num nível neutro fixo e o rótulo convida a definir orçamentos — um estado
  vazio que orienta, em vez de um medidor mentiroso.
