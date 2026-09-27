# Proposta B2: notas

Base: `proposta-B.html`, que não foi tocada. A identidade é a da B, sem troca de direção: mesa de operação com dois eixos, régua de meses, frente do tempo, contadores mecânicos, número-líder com faixa de acento e Consultor como linha de console. Por cima disso entrou o motion que só a A tinha, e o resto do pedido do dono.

## O que veio da A (traduzido para a B)

- **O número-chave viaja entre o corpo e o resumo** quando o bloco recolhe ou expande. A A fazia isso com um fantasma só; na B2 são **dois fantasmas que viajam juntos e trocam de pele no caminho**: o número grande em Sora vira o número mono do resumo, com posição e escala na mola firme. O destino só aparece quando o fantasma pousa. Todo bloco tem a sua chave: saldo, total em contas, resultado, em aberto, pedidos, recorrente, faturado, % no SLA, "2 de 4" do orçamento, o 1º número do Consultor e o último lançamento.
- **Esqueleto que é CLONE do próprio corpo.** Mesma grade, mesmos fios pontilhados, larguras do texto em zero. A grade do rio e a da projeção continuam aparecendo por baixo do bloco cinza, então o dado cai no lugar exato. Substituiu os retângulos soltos da B.
- **Linha de variação dos KPIs** (`▲ +3,1% vs ago`), com a cor pelo que é bom ou ruim: saída que cai é verde. Na troca de mês ela desliza no sentido do tempo e se refaz. O triângulo gira na mola quando a direção vira, a variação rola no odômetro e a cor troca quando a frente passa. O "vs ago" aparece só no número-líder; nas linhas de razão fica só triângulo e percentual, para não repetir o aviso 14 vezes, lição da própria A.
- **Rótulos do rio andando com os pontos no morph, escala fixa entre meses.** A B já tinha isso. Da A vieram o rótulo do mês ativo em destaque e o `≈` na projeção.
- **Faixa Hoje com itens atravessando de lugar.** Na A isso vinha das duas colunas; na B as trilhas são gravidade, então a travessia ganhou sentido de domínio: **um chamado em risco que estoura o SLA sai de "Em risco" e atravessa para "Atrasado"**. Ou um selo "+1" voa em arco até a linha de SLA estourado, ou, se ela não existe, a própria linha nasce na posição de onde veio e cruza a coluna. Quando uma linha sai, as de baixo sobem em onda escalonada, e no celular atravessam para a trilha de cima.
- **Não dupliquei** a mola da A: a B já tinha o mesmo FLIP com `linear()` gerado por massa-mola (230/25) e a altura só por transform. Também **não trouxe** o carimbo MÊS/HOJE, a tabela de duas colunas nem o odômetro da A (o da B é melhor).

## Gráficos

Vale para o rio, a projeção de 13 semanas, o funil, o gasto por setor, orçado × realizado, as duas pilhas (SLA e faturamento) e a régua de 90 dias.

- **Primeira aparição, em cascata interna.** Cada gráfico se desenha quando entra na tela, inclusive abaixo da dobra.
  - **Rio:** a varredura revela a curva, cada ponto nasce quando ela passa e o rótulo do ponto conta até o saldo do mês.
  - **13 semanas:** a grade traça, as barras crescem uma a uma e a 1ª semana negativa pulsa uma vez.
  - **Funil, setores e orçamento:** barras em cascata de linha a linha.
  - **Pilhas:** segmento após segmento.
  - **Régua de 90 dias:** os contratos caem do mais próximo ao mais distante.
  - **Vendas e fita:** os quadros de pedido estouram e a fita "imprime".
- **Toda mudança de dado é interpolada.** Os que só existiam na B (funil, setores, pilhas, contratos) continuam com morph. O rio desenha com o dado mais novo mesmo se o mês mudou antes de ele aparecer.
- **Mira em todos.** Uma linha-guia segue o ponteiro com suavização: vertical nos gráficos de tempo, faixa horizontal que desliza entre as linhas nas listas de barras. O item em foco cresce, os vizinhos recuam e uma etiqueta acompanha, entrando e saindo com movimento. No rio, um anel corre em cima da linha do saldo e os valores da etiqueta rolam de um mês para o outro. Pelo teclado, Tab entra no gráfico e as setas percorrem os itens.
- **As partículas do rio VOLTARAM.** Entradas correm para a direita acima da base; saídas para a esquerda abaixo. A correnteza desacelera onde o volume do mês é maior (vazão constante), então a densidade acompanha o volume. Na projeção ficam mais fracas. É canvas atrás do SVG: para fora da tela, com a aba oculta, com o bloco recolhido e no "menos movimento".
- **Movimento contínuo** só onde significa algo: a correnteza e o SLA em risco. O pulso do SLA ficou no Hoje e também na linha "Em risco" do bloco Suporte, só quando há risco no mês corrente, e os dois pulsos estão em fase.

## Números

- **Todo número conta na primeira vez que aparece na tela**, não só os principais. Vale para os de dentro de frases, tabelas, fita, Consultor, resumos e rótulos do rio. Quem decide é um IntersectionObserver, que também respeita o esqueleto, o bloco recolhido e o escondido. A cascata é curta e segue a ordem de leitura.
- **Nunca anima duas vezes a mesma aparição.** Volta a animar só quando o valor muda. Se mudou fora da tela, rola quando você rolar até ele.
- **Dinheiro conta com os centavos correndo**, em `R$ 12.345,67`. A largura é estável: dígitos em fita, `tabular-nums` e a largura final reservada desde o zero.
- **Datas, horas, códigos (12.5, S10) e anos não contam.**
- **Flash pelo bom/ruim.** Despesa ou saída que sobe pisca vermelho; que desce, verde. Pendências também: a fila que cai pisca verde. Números neutros piscam no roxo.

## Faixa Hoje

- **Hierarquia antes da leitura.**
  - **Atrasado:** selo cheio, contador de 24 px e régua de 3 px.
  - **Em risco:** selo contornado, 19 px, régua de 2 px.
  - **Na fila:** selo suave, 16 px, régua de 1 px e texto mais quieto.
  - Cada trilha mostra também quanto dinheiro está **em jogo**, que rola quando muda.
- **Placar "zerar a faixa".** Uma célula por fila, na cor da trilha, com "x de y filas resolvidas". É o motivo para zerar.
- **Caminho para a fila.** No foco ou no hover, a linha de área vira `ABRIR FILA › Contas › A receber · vencidos` e uma régua na cor da trilha cresce à esquerda.
- **Nova pendência.** Cai no lugar dela, uma varredura de luz atravessa a linha uma vez e o selo "nova" some sozinho. Chama o olho sem gritar.
- **Resolvida.** Confirma no lugar: fundo verde, um traço risca a frase, selo "✓ resolvido", e o contador rola até 0 com flash verde. Depois a linha sai e as de baixo sobem em onda.
- **"Dia sem pendências".** As linhas são carimbadas em cascata e o placar fica todo verde.

## Crítica da passada 2 (sobre a passada 1)

- **Contagem de caça-níquel.** Inteiros pequenos davam duas voltas inteiras antes de parar: o "4" de Atrasado passava por 24 dígitos. Lia-se sorteio, não contagem. Na chegada, com dezenas de números juntos, a tela ficava nervosa.
- **A correnteza parecia poeira.** Espalhadas no meio das áreas, as partículas pareciam sujeira. O Painel atual põe o dinheiro correndo NA linha, e é disso que o dono gosta.
- **O resumo competia com o número que viaja.** Ao recolher, principalmente em "recolher tudo", a chave voava e os outros números do resumo contavam do zero ao mesmo tempo. O olho não sabia para onde ir, e a prova visual perdia força.

Três mudanças:
1. **Contagem honesta.** Cada dígito sobe do 0 ao seu valor, sem volta extra. Em dinheiro, só os centavos dão uma volta. Como efeito colateral, o fps na troca de mês subiu de 34 para 49 no teste.
2. **Correnteza na superfície.** 62% das partículas correm na linha, maiores e com rastro. As outras derivam por dentro, pequenas e fracas.
3. **No resumo, só a chave se move.** Os outros números chegam prontos. Na troca de mês com o bloco recolhido eles ainda rolam, porque aí o valor mudou.

Defeito consertado junto, sem contar como mudança: a reticência cortava o contador no meio ("ganhos 3 · … 84 ("). Linhas com contador agora esmaecem na borda.

## Crítica da passada 3 (sobre a passada 2)

- **O placar avançava longe do olho.** A célula ficava verde no canto superior direito enquanto a atenção estava na linha carimbada. O motivo para zerar não se ligava à ação.
- **Trilha zerada continuava gritando.** Atrasado vazio mantinha o selo vermelho cheio e a régua de 3 px sobre "nada nesta faixa". Zerar não dava alívio visível.
- **Rótulo da projeção colado no do mês ativo.** "+R$ 9,0 mil ≈ +R$ 1,5 mil" quase se tocavam, e ficou pior depois que o ativo engrossou.

Três mudanças:
1. **A resolução voa até o placar.** O selo "✓" sai da linha, cruza a faixa em arco e pousa na célula daquela fila. Só então ela fica verde e corre para o fim, e o "x de y" rola.
2. **Trilha que zera se acalma.** A régua de gravidade recolhe, o selo perde o preenchimento, contador e soma ficam cinza e aparece "✓ em dia nesta faixa". Quando chega pendência nova, a régua volta a crescer.
3. **A projeção fala por baixo do ponto,** longe do rótulo do mês ativo.

## Verificação

Rodei tudo em Chromium headless (Playwright do próprio app, sem tocar no repositório), em 1440×900 e 390×844, com e sem "menos movimento", com `prefers-reduced-motion`, e no tema escuro.

- **Console:** zero erro no ciclo completo: chegada; troca de mês; mira no rio e no funil; atendido, nova, SLA estourou e dia zerado; recolher um bloco e recolher/expandir tudo; rolar até o fim; Personalizar; tema; menos movimento; rever a chegada.
- **Celular:** sem rolagem horizontal (`scrollWidth` = 390). Vieram da B dois transbordos que consertei: o cabeçalho do período (5 px) e os marcadores da régua de 90 dias.
- **FPS** (renderização por software, então é a medida pessimista):

| Situação | B2 | B original |
|---|---|---|
| Parado, com partículas | 60 fps (quadro máx. 16,8 ms) | — |
| Troca de mês, janela de 3 s | 48,7 fps, p95 16,8 ms | 49,7 fps |
| Tempo do clique na troca | 150–160 ms | 165 ms |
| Após 3 chegadas e 8 trocas | sem degradação | — |

  As partículas somadas aos contadores não derrubam o fps.
- **Detector do impeccable:** os mesmos dois avisos da B, ambos justificados. Inter é token do produto; o "marquee" é o brilho do esqueleto, que vive menos de 1 s.

## Decisões para o dono confirmar

- **Um número conta uma vez por valor.** Expandir de novo um bloco já visto não reconta; só o número-chave viaja.
- **Flash em todo número que muda,** como era na B, agora pela regra bom/ruim.
- **As polaridades foram decididas por mim.**
  - Subir é ruim: saídas, despesa, gasto por setor, contratos a vencer em 90 dias, chamados em risco e estourados, pendências do Hoje.
  - Neutros, piscam roxo: comissões, a faturar, horas a faturar, % de cada setor, chamados no prazo.
- **Correnteza:** entradas para a direita e saídas para a esquerda, como o brief pede. No app atual as duas correm para a direita. Confirmar qual sentido o dono quer.
- **Hoje:**
  - O contador de cada trilha conta **filas**, não itens.
  - O placar conta filas zeradas hoje.
  - O "em jogo" de Na fila inclui as horas a faturar a R$ 180/h.
- **"Simular: SLA estourou"** é um botão novo na barra do protótipo, fora do desenho.
- **Comparação e dados de dezembro.** Tudo compara com o mês anterior inteiro, não com o mesmo período. Para as linhas de variação de janeiro, os valores de dez/25 do funil, pedidos, ticket, vigentes, a faturar e SLA são fictícios.
- **No toque, a mira não aparece.** Tocar no gráfico abre o módulo, como antes.

## O que ficou de fora (só registrado)

- Mira por arrasto no celular.
- Placar que zera à meia-noite e guarda o histórico da semana ("dias com a faixa zerada").
- Comparação com o mesmo período do mês anterior.
- Revisor final e DESIGN.md do impeccable: o brief proíbe subagentes e escrita fora destes dois arquivos.
