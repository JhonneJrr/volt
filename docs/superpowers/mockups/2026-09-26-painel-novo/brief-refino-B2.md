# Brief — refino da proposta B do Painel (rodada 2): a B com o motion da A, e mais

O dono comparou as duas propostas e ESCOLHEU A B. Palavras dele: *"gostei mais da B, mas a A
tem mais motion correto? podemos aderir isso para a B? deixar os graficos bem fluidos com
bastante motion, numeros que são exibidos na tela com motion quando aparecem, deixar a tela da
pendencia mais legal (ela ja está bacana, mas uma polida fica daora)"*.

## Ponto de partida

- A base é a B: `C:\Users\felip\AppData\Local\Temp\claude\C--Users-felip\2e9799b1-8c51-494a-8743-e9514fdaf5c5\scratchpad\painel\proposta-B.html`
  (notas: `proposta-B-notas.md` ao lado). NÃO edite esse arquivo — ele é o registro da escolha.
  Copie para `proposta-B2.html` e trabalhe na cópia.
- A fonte do motion a importar é a A: `proposta-A.html` e `proposta-A-notas.md`, na mesma pasta.
- O brief original, que continua valendo em tudo que este não muda:
  `brief-direcao-visual.md`, na mesma pasta. Leia-o primeiro. Invoque a skill
  `impeccable:impeccable` (a ÚNICA skill de interface; `frontend-design` e `taste-skill` estão
  banidas).

## O que muda nesta rodada

1. **Mantenha a identidade da B.** A mesa de operação com dois eixos (tempo na horizontal com a
   frente que varre na troca de mês; prioridade na vertical), a régua de meses no cabeçalho, os
   contadores mecânicos, o número-líder com a faixa de acento, o Consultor como linha de console.
   O dono gostou disso. Não troque a direção pela da A.

2. **Traga o motion que só a A tem**, traduzido para a linguagem da B:
   - o número-chave de cada bloco VIAJA entre o corpo e a linha de resumo ao recolher/expandir
     (elemento compartilhado — prova visual de que o resumo diz o mesmo que o corpo);
   - recolher/expandir com mola física de verdade (FLIP + `linear()` gerado por simulação
     massa-mola, como a A fez);
   - esqueleto de carregamento que é um CLONE do próprio corpo, para o dado cair no lugar exato;
   - no rio, os rótulos de valor em cada ponto andando junto com os pontos no morph, com escala
     fixa entre meses para o morph ser honesto;
   - na faixa Hoje, quando um item sai ou entra, os outros atravessando de lugar de forma visível
     (entre trilhas/colunas), não só fechando o buraco;
   - a linha de variação dos KPIs ("▲ +x% vs ago", cor pelo bom/ruim) deslizando e se refazendo
     com a troca de mês.
   Leia as duas implementações e traga o que a B não tem; não duplique o que a B já faz melhor.

3. **Gráficos bem fluidos, com bastante motion.** Todo gráfico (rio de 6 meses, projeção de 13
   semanas, funil, gasto por setor, orçado × realizado, SLA, régua de contratos de 90 dias):
   - desenha/cresce na primeira aparição, em cascata interna (não tudo de uma vez);
   - toda mudança de dado é interpolada (morph), nunca redesenho seco;
   - interação com motion: ao passar o ponteiro ou focar, uma mira/linha-guia segue o ponteiro
     com suavização, o ponto/barra em foco cresce, e uma etiqueta com o valor acompanha, entrando
     e saindo com movimento; os vizinhos recuam levemente;
   - 🔴 **as partículas do rio VOLTAM** (existem no Painel atual e o dono gosta daquele gráfico):
     dinheiro correndo pelo fluxo — entradas num sentido, saídas no outro, densidade proporcional
     ao volume do mês. Discretas, contínuas, e DESLIGAM no "menos movimento". A regra antiga
     "só o SLA pulsa sempre" passa a ser: movimento contínuo só onde SIGNIFICA algo (o fluxo de
     dinheiro no rio e o SLA em risco).

4. **Números com motion quando APARECEM na tela.** Todo número (não só os principais) conta até o
   valor na primeira vez que entra no viewport (IntersectionObserver), inclusive os que estão
   abaixo da dobra e só aparecem ao rolar, os que aparecem ao expandir um bloco recolhido e os da
   faixa Hoje. Cascata curta entre números vizinhos. Um número nunca anima duas vezes a mesma
   aparição; volta a animar quando o VALOR muda (troca de mês, simulação). Dinheiro conta em
   centavos com formatação `R$ 12.345,67` estável (sem o texto "pular" de largura — use
   `font-variant-numeric: tabular-nums` e largura reservada).

5. **Polir a faixa de pendências ("Hoje").** Ela já está boa; eleve. Deixe a triagem em três
   trilhas mais legível e mais viva: hierarquia clara entre Atrasado / Em risco / Na fila,
   contadores por trilha que rolam quando mudam, o item em foco com o caminho para a fila
   ("abrir fila") evidente, a entrada de pendência nova com um destaque que chama o olho sem
   gritar, a saída de pendência resolvida com uma confirmação breve ("resolvido") antes de sair.
   Você decide a forma; o critério é: dá vontade de zerar a faixa.

6. **Cor do flash dos números: pelo BOM/RUIM, não pela direção.** Despesa/saída que sobe pisca
   vermelho; que desce, verde. Receita/saldo que sobe, verde. Mesma regra da linha de variação.

## Regras que continuam

- `prefers-reduced-motion` + o alternador "menos movimento" do protótipo: com ele ligado, nada
  conta, nada desenha, partículas param, nada voa — fades curtos e valores prontos.
- Só `transform` e `opacity` no layout; a exceção já aceita é a interpolação da curva dentro do
  SVG do gráfico. 60 fps; nenhuma animação impede clicar.
- Tokens reais do produto (`...\contas\app\src\index.css`), tema claro, roxo do Volt, a
  linguagem de terminal aprovada. Arquivo único; `motion` por CDN permitido; nada de React.
- A barra de controles de protótipo (simular, menos movimento, tema) fica fora do desenho.

## Como trabalhar — três passadas

1. Passada 1: traga tudo acima e salve `proposta-B2.html`.
2. Passada 2: releia como um diretor de arte que nunca viu. Critique (o motion está explicando
   ou enfeitando? está fluido ou nervoso? algo ficou lento, pesado, repetitivo? a faixa Hoje
   ficou melhor que a da B?). No máximo três mudanças. Reescreva e salve.
3. Passada 3: repita. Salve a final.
Teste num navegador real (Chromium headless serve) em 1440×900 e 390×844, com e sem menos
movimento, sem erro de console, sem rolagem horizontal no celular, e confira que o fps não
despenca com as partículas + contadores ao mesmo tempo.

## Entrega

- `C:\Users\felip\AppData\Local\Temp\claude\C--Users-felip\2e9799b1-8c51-494a-8743-e9514fdaf5c5\scratchpad\painel\proposta-B2.html`
- `...\scratchpad\painel\proposta-B2-notas.md`: o que veio da A, o que mudou nos gráficos, nos
  números e na faixa Hoje, as críticas das passadas 2 e 3, e decisões para o dono confirmar.
Não escreva em nenhum outro lugar; apague pastas temporárias de captura que criar.

Resposta final: o caminho do HTML e até 6 linhas sobre o que mudou.

REGRAS DE ENCERRAMENTO, valem acima de qualquer impulso de melhorar:
1. ENTREGUE E PARE. Depois da passada 3 salva e das notas escritas, acabou. Sem quarta passada.
2. NÃO CRIE SUBAGENTES.
3. NÃO AMPLIE O ESCOPO. Ideia fora do brief vira uma linha nas notas, sem fazer.
4. NÃO ENCERRE ANUNCIANDO ESPERA. Se deixou algo em background, leia agora, em foreground.
O relatório final é a última coisa que você produz. Depois dele, silêncio.
