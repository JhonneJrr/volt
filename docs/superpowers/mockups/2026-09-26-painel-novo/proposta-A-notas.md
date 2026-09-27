# Proposta A — notas

## A direção

**"Mês desliza, hoje fica."** Todo bloco declara o relógio que segue, num carimbo no canto do cabeçalho: `SET 26` para o que é do mês e `HOJE 26/09` para o que é de hoje. O movimento obedece a esse relógio. Na troca de mês, o que é do mês desliza no sentido do tempo e os números rolam dígito a dígito. O que é de hoje (a faixa Hoje, Caixa e Consultor) **não se mexe**. A animação serve para explicar o que o mês muda e o que ele não muda.

O Painel se lê em **duas velocidades**. Aberto, cada área é um instrumento. Recolhido, vira uma linha de status em mono. Com "recolher tudo", a tela inteira vira uma leitura de terminal de 11 linhas. O **número-chave de cada bloco viaja** entre o corpo e a linha de resumo (elemento compartilhado), e isso mostra que o resumo diz a mesma coisa que o corpo.

A faixa Hoje segue a gramática da tabela de ocorrências da referência: duas colunas com cabeçalho, contagem na cor da urgência e selo de situação. A ordem de urgência desce a 1ª coluna e continua na 2ª. O único elemento que pulsa sempre é o quadradinho do SLA "em risco".

O rio foi mantido e polido. A geometria é a do `RioFluxo`, com eixo em mono, grade visível, o saldo escrito em cada ponto e legenda. A escala ficou **fixa entre os meses**, então o morph é honesto: cada ponto é identificado pelo seu mês, os meses que continuam na janela deslizam, o que sai vai embora pela borda do tempo e o que chega entra pela outra. A projeção sai do ponto de setembro.

Técnica: só `transform` e `opacity` animam. A altura do recolher é feita por FLIP com mola (`linear()` gerado por uma simulação massa-mola). O esqueleto de carregamento é um **clone do próprio corpo**, então o dado cai exatamente no lugar dele, sem a tela pular. Não usa biblioteca: é Web Animations API pura.

## Passada 2 — crítica (como quem nunca viu)

- **Hierarquia:** são 11 cartões brancos de mesmo peso, empilhados. A vista recolhida é a mais original; aberta, a página vira um "dashboard de template": grade de KPIs com faixa à esquerda e barras à direita, repetida em Resultado, Vendas e Contratos.
- **Faixa Hoje genérica:** 12 ladrilhos com trilho, número, título, valor, área, selo e **"ABRIR FILA →" repetido 12 vezes**. Os ladrilhos têm cara de card de SaaS, não da tabela de ocorrências da referência. A urgência aparece codificada três vezes (trilho, cor do número, selo).
- **A tese não aparece:** o conceito MÊS/HOJE estava só num seloinho "MÊS"/"HOJE". Na troca de mês, nada na tela dizia *por que* Caixa e Consultor ficaram parados.
- **KPIs mudos:** o valor não vinha acompanhado da linha de variação, que faz parte da anatomia do KPI aprovado na referência ("▲ +18,4% vs…"). O pulso verde ou vermelho diz *que* mudou, mas não *quanto*.
- **Movimento:** está coerente, e cada animação responde a de onde a coisa veio ou para onde foi. A linha de varredura do rio é o que mais beira o enfeite, mas explica o desenho. Ficou.

**Mudanças (3):**
1. A faixa Hoje virou uma **tabela de terminal**, em duas colunas com cabeçalho (`QTD · PENDÊNCIA · ÁREA · VALOR · SITUAÇÃO`), linhas separadas por fio, e a seta "abrir fila" só aparece no hover ou no foco. A ordem desce em coluna, e quando um item sai ou entra dá para ver os outros atravessarem de uma coluna para a outra.
2. O selo do relógio virou um **carimbo de data**. `SET 26` desliza junto com o mês; `HOJE 26/09` nunca muda. Com isso a tese fica visível na própria tela.
3. Os KPIs ganharam a **linha de variação contra o mês anterior**, com triângulo desenhado em SVG e cor pelo que é bom ou ruim (saída que cai fica verde). A linha é refeita e desliza junto na troca de mês.

## Passada 3 — crítica

- A linha de variação trazia "vs ago · mês parcial" em **cada** KPI, 14 vezes o mesmo aviso. É ruído que ensina a não ler.
- **Personalizar:** a faixa Hoje, esmaecida, continuava ocupando cerca de 430px, e a lista que se arrasta começava abaixo da dobra. O dono ia rolar a tela antes de conseguir sentir o arrasto.
- **O rio lia pouco:** o saldo (a linha pontilhada) fica colado no zero, porque entradas e saídas têm a mesma ordem de grandeza. A referência escreve o valor em cada ponto da série, e aqui não havia nenhum número no gráfico.

**Mudanças (3):**
1. "Mês parcial" agora aparece **uma vez só**, no rótulo do mês (`CORRENTE · PARCIAL ATÉ 26/09`). Nos KPIs ficou só "vs ago".
2. No Personalizar, a faixa Hoje **encolhe para uma linha** ("fica fixa no topo e não entra na personalização"), e a lista inteira sobe, com FLIP, para o primeiro viewport. Ao concluir, a faixa volta.
3. O rio passou a mostrar **o saldo escrito em cada ponto** (`+46 mil`), com o mês corrente em destaque e a projeção como `≈ +59 mil`. Os rótulos fazem parte do morph e andam com os pontos.

Correções de defeito feitas junto com a verificação (não são mudanças de direção): o rótulo da projeção era cortado na borda; no celular, o cabeçalho da faixa Hoje ficava espremido e o rótulo do mês era cortado.

## Verificação feita

- Chromium headless (Playwright do próprio app, sem tocar no repositório), em 1440×900 e 390×844. Sem rolagem horizontal no celular e **zero erro de console** no ciclo completo: 4 trocas de mês, 5 "atendido", 5 "nova", faixa vazia e volta, recolher e expandir tudo, Personalizar com arrasto real por ponteiro, esconder, trazer de volta, restaurar, concluir, menos movimento e tema escuro.
- Detector do impeccable: 2 avisos, ambos descartados.
  - **Inter**: é token do produto, fixado pelo brief.
  - **"marquee"**: é o brilho do esqueleto, que some quando o dado chega.
  - O detector rodou em modo degradado (só regex).

## O que ficou de fora, e decisões para o dono confirmar

- **As partículas que correm pelo rio**, que existem hoje no app, saíram. Elas são movimento perpétuo e brigariam com a regra de que "o SLA em risco é o único que pulsa sempre".
- **A fita de lançamentos** não rola sozinha como hoje. Ela se arrasta. É o mesmo motivo.
- **O pulso de cor dos números segue a direção, como tique de terminal**: verde quando sobe e vermelho quando desce, ao pé da letra do brief, inclusive em despesa. Já a *linha de variação* usa a cor pelo que é bom ou ruim. Vale confirmar se essa diferença incomoda.
- **O mês corrente é comparado com o mês anterior inteiro.** O padrão de mercado é comparar com o mesmo período (1 a 26 de agosto), mas o protótipo não tem esse dado. Fica anotado para a implementação.
- **"Próximo" fica desabilitado no mês corrente**, porque setembro é o mais recente. Não criei um "mês futuro só com projeção".
- **As faixas de urgência da Hoje foram decididas por mim** (crítico: vencido/estourado; atenção: vence em até 7 dias, em risco, prazo de aviso, data vencida; rotina: faturar, aprovar, conciliar). Precisam da régua do dono.
- **O Personalizar grava a ordem, os escondidos e os recolhidos no navegador** (`localStorage`, chave `volt-painel-proposta-a`). "Restaurar padrão" limpa.
- **Fora do escopo, não feito:**
  - rolagem automática da janela durante o arrasto para listas muito longas (feita de forma simples);
  - atalhos de teclado para trocar o mês;
  - regra de "blocos por cargo" demonstrável (só a visão do dono);
  - estado de erro por bloco.
- **Processo:** o impeccable pediria entrevista, sorteio de direção, revisor final e DESIGN.md. O brief proíbe subagentes e escrever fora destes dois arquivos, e a estrutura e a linguagem já estavam decididas. Então o caminho foi code-led, direto sobre o brief, e **o revisor de acabamento não rodou**. Os dados são fictícios; nome da empresa e clientes são inventados.
