# Proposta B — notas de direção

## A direção

**Mesa de operação com dois eixos de movimento: na horizontal corre o tempo, na vertical corre a prioridade.**

- **Tempo, na horizontal.** A régua de meses do cabeçalho é o eixo da página: o cursor marca o mês, uma barra acima dela mostra a janela de 6 meses que o rio desenha e um traço marca "hoje" dentro de setembro. Ao trocar de mês, uma **frente do tempo** varre a tela pelo lado de onde o mês vem (anterior pela esquerda, próximo pela direita). Cada número rola, cada barra cresce e cada lista desliza no instante em que a frente passa por ele. O rio flui em vez de redesenhar, e os contratos andam na régua de 90 dias.
- **Prioridade, na vertical.** A chegada é uma cascata de cima para baixo. O "Hoje" é uma fila de triagem em três trilhas: Atrasado, Em risco e Na fila. Quem sai da fila desliza para fora e o resto sobe. Quem entra cai na sua posição de urgência.
- **Números.** Todos os números são odômetros: dígitos em fita vertical, animados só com transform. Na chegada eles contam girando; na troca de mês rolam do valor antigo para o novo, com um flash verde se subiu e vermelho se desceu.
- **Blocos.** Cada bloco tem um número-líder com a faixa de acento e o resto numa razão pontilhada em mono, como um extrato de terminal. A faixa fica reservada ao número que importa, como na referência aprovada.
- **O que a distingue.** O movimento conta *de onde a mudança vem*, e não só *que* ela aconteceu. O mesmo gesto horizontal liga a régua, o rio, a frente e os contratos.

## Crítica da passada 2 (sobre a passada 1)

Li o protótipo como quem nunca o viu, na captura de 1440 px e na de 390 px.

- **Hierarquia chapada, com cara de template de KPI.** Os blocos do meio (Resultado, Comercial, Vendas, Contratos, Faturamento, Suporte) eram iguais: grades de 2 ou 3 KPIs em Sora 20 px, todos com faixa vertical. Com dezenas de faixas, a faixa virou papel de parede. Na referência ela marca só a fileira de KPIs de topo. Faltava densidade de terminal, porque cada número ocupava uma célula grande.
- **A troca de mês não "deslizava no sentido do tempo".** Só os textos deslizavam. Os números rolavam na vertical, todos juntos, e a direção do tempo quase não se lia. O pedido era direção, e o que aparecia era só mudança.
- **O "Hoje" tinha três colunas de mesmo peso.** Só o selo diferenciava Atrasado de Na fila. A fila é o que se abre de manhã e precisava dizer a gravidade antes da leitura.

Escolhi três mudanças:
1. **Número-líder + razão.** Um número grande por bloco, com a faixa de acento. Os demais viraram linhas de razão pontilhadas em mono (`(b) RECEITA ······ ▲ 3,1% R$ 212.380,00`). Lado a lado quando o bloco é largo (container query), empilhados quando é estreito. No herói, isso também resolveu Entradas e Saídas estourando a coluna.
2. **Frente do tempo.** Um traço roxo com rastro varre a tela pelo lado do mês que chega, e cada atualização espera a frente cruzar a sua posição horizontal. Não é enfeite: é a causa visível da mudança, e sincroniza números, barras, listas, rio e régua de 90 dias.
3. **Severidade nas trilhas do Hoje.** Régua de 2 px na cor da trilha sob o cabeçalho, contagem na cor da trilha e, em Atrasado, a quantidade e o valor em vermelho.

Defeitos consertados nesta passada, que não contam como mudança de direção:
- índice "(A)" saía em maiúscula;
- os rótulos das pontas do rio eram cortados;
- um seletor largo demais quebrava os odômetros da legenda do Suporte;
- o "1 2" aparecia com vão no odômetro (dígito agora centrado na célula);
- o arrasto selecionava texto;
- o painel de demonstração tampava o herói (virou uma barra fina no rodapé, que some no modo Personalizar);
- no toque, o arrasto agora só começa pela alça;
- o texto do Hoje vazio dizia "0 pendências em 0 áreas";
- o rio agora tem geometria própria para celular;
- o rótulo do funil estourava o cartão no celular.

## Crítica da passada 3 (sobre a passada 2)

- **A régua do tempo, que é a tese, estava miúda.** Eram 12 células de 28 px com rótulos de 8,5 px sob o nome do mês. O controle que carrega a direção parecia um detalhe, e o cabeçalho ("Painel" + "Bom dia" + dois botões) continuava sendo a zona mais genérica da tela.
- **O Consultor era um banner.** Uma frase solta num cartão largo: a única área sem a linguagem de terminal, e ainda por cima com os números enterrados no texto.
- **"Grade visível nos gráficos" só valia para o rio.** Funil, gasto por setor e orçamento eram barras em trilho liso, e a referência tem grade em todo gráfico.

Escolhi três mudanças:
1. **Régua como protagonista.** Células de 40 px com marcas de mês e de semana. Os meses futuros ficam hachurados. Uma barra acima mostra a janela de 6 meses do rio e desliza junto com o cursor. Um traço "HOJE" cai em 26/09, dentro da célula de setembro, e o rótulo "rio: abr–set + proj." diz o que a janela cobre.
2. **Consultor como linha de console.** Um carimbo `[26/09 08:14] ›` antes da frase, e os números da frase realçados em mono dentro de um selo (−R$ 8,4 mil, 30/11, R$ 71,5 mil).
3. **Grade nas trilhas.** Quartos nas barras de setor, oitavos no funil e marcas a cada 25% do orçado no orçamento, onde a marca preta de 100% cai sobre uma linha da grade.

## Decisões que o dono deve saber

- **A única exceção a "só transform e opacity".** O rio se transforma interpolando a geometria do SVG quadro a quadro, e o desenho da chegada revela a curva por um recorte que cresce. É o que o brief pede ("a curva se transforma, não redesenha") e fica confinado ao SVG, sem mexer no layout da página. A altura dos cartões ao recolher e expandir anima só com transform: a pele do cartão é cortada em três fatias e a do meio escala.
- **Fiz a regra do flash ao pé da letra.** Verde quando o número sobe e vermelho quando desce, inclusive em Saídas e Despesa. Nas razões, o ▲ e o ▼ de despesa já usam a cor invertida (subir é ruim). Se o dono quiser, o flash de custo pode seguir essa mesma lógica.
- **Tirei dois movimentos contínuos que o Painel atual tem.** As partículas correndo no rio e a fita de lançamentos andando sozinha. Os dois disputariam com o pulso do SLA em risco, que o brief quer como o único elemento que pulsa sempre. A fita continua arrastável e "imprime" os itens da direita na chegada.
- **O "Hoje" não muda com o mês.** É o dia de hoje e está escrito assim na tela. Ao zerar um chamado, a Faixa Hoje e o bloco Suporte de setembro atualizam juntos.
- **Os dados fictícios são coerentes entre os blocos.** Norte Sul Consultoria: o resultado bate com receita − despesa. O gasto por setor soma a despesa. O orçamento usa os mesmos centros. O saldo das contas é o de dezembro mais o acumulado do ano. A projeção do rio bate com a das contas. A primeira semana negativa (S10, −R$ 8.420,15) é a mesma que o Consultor cita.
- **Detector do impeccable.** Deu dois avisos, ambos justificados: Inter é a fonte do produto, fixada pelo brief; o "marquee" é o brilho do esqueleto, pedido e com menos de 1 s de vida.
- **Revisão final e DESIGN.md do impeccable não rodaram.** O brief proíbe subagentes e escrita fora destes dois arquivos.

## O que ficou de fora

- Modo Personalizar em "planta": entrar no modo recolheria tudo em linhas de resumo para caber numa tela só e facilitar o arrasto. Deixei só esta ideia registrada.
- Atalho de teclado para o mês (`[` e `]`) e navegação por setas na régua.
- Largura de bloco escolhida pelo dono (hoje cada bloco tem base e crescimento fixos, e a linha se completa sozinha).
- Visão por cargo: o protótipo mostra só o dono, como o brief pede.
