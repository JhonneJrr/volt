# Brief — direção visual do Painel novo do Volt Empresa (protótipo navegável com motion)

Você é o diretor de arte e o prototipador desta tela. O resultado é UM arquivo HTML
autocontido que o dono vai abrir no navegador e SENTIR — ele decide design tocando,
não lendo. Outra proposta está sendo feita em paralelo, pelo mesmo brief, por outra
pessoa; o dono escolhe uma. Faça a sua melhor leitura, sem tentar adivinhar a outra.

## 0. Antes de desenhar

1. Invoque a skill `impeccable:impeccable` (ferramenta Skill) e siga a doutrina dela.
   🔴 É a ÚNICA skill de interface deste projeto — `frontend-design` e qualquer
   `taste-skill` estão BANIDAS por ordem do dono. Não use.
2. Olhe a referência visual que o dono aprovou para o Volt Empresa (imagem):
   `C:\Users\felip\Downloads\vai tomar no cu.png` (o nome é dele). É um dashboard de
   terminal financeiro escuro. O dono escolheu essa LINGUAGEM no TEMA CLARO, com o roxo
   do Volt: marcadores `+` nos cantos dos cartões, rótulos em mono maiúsculo com
   espaçamento largo e indexados `(a) (b) (c)`, títulos de bloco em maiúsculas com
   subtítulo cinza, faixa de acento vertical nos KPIs, grade visível nos gráficos, selos
   retangulares, densidade alta, barra de status técnica no topo. Cantos internos quase
   retos (2px em barras e selos, 6-8px em botões); cartão externo mais arredondado. O
   verde-limão da referência NÃO entra (competiria com o verde de "entrou dinheiro").
3. Leia os tokens reais do produto: `C:\Users\felip\Documents\app financ\.claude\worktrees\contas\app\src\index.css`
   (cores `--accent`, `--positive`, `--negative`, `--bg-base`, `--text-*`, `--surface*`;
   fontes `--font-sans` Inter, `--font-display` Space Grotesk, `--font-numero` Sora,
   `--font-dado` JetBrains Mono; durações `--duration-fast/base/slow/folha` e curvas
   `--ease-glass`, `--ease-saida`). Use ESSES valores — o protótipo vai ser traduzido
   para o sistema existente, então não invente paleta paralela. Existe tema escuro nos
   tokens; o protótipo é no CLARO (um alternador para o escuro é bem-vindo, não obrigatório).
4. Veja o Painel atual para saber de onde se parte:
   `...\contas\app\src\features\empresa\pages\PainelPage.tsx` e os blocos em
   `...\features\empresa\components\painel\` e `...\components\paineis\`. O dono GOSTA do
   gráfico atual (o card de cima com saldo do mês e o "rio" de 6 meses) — ele fica,
   POLIDO, não substituído.

## 1. O que a tela é (decidido com o dono — não reabrir)

O Painel é a tela que se abre de manhã. Faz DUAS coisas: em cima, o que pede AÇÃO hoje
em todas as áreas; embaixo, os NÚMEROS de cada área. Produto brasileiro, pt-BR, dinheiro
em R$ (formato `R$ 12.345,67`). Cada cargo só vê os blocos das áreas que pode ver — no
protótipo, mostre a visão do DONO (tudo visível).

De cima para baixo:

1. **Cabeçalho**: nome da tela, o mês ativo com setas anterior/próximo (período global),
   e o botão **Personalizar**.
2. **Faixa "Hoje"**: só itens com pendência > 0, do mais urgente ao menos urgente. Cada
   item: área, o que é, contagem, valor quando houver, e leva à fila filtrada no módulo.
   Itens possíveis: Contas (títulos a pagar vencidos; a pagar vencendo em 7 dias; a
   receber vencidos; fatura de cartão a pagar; conciliação aberta) · Suporte (SLA
   estourado; em risco; sem responsável) · Contratos (dentro do prazo de aviso de
   vencimento; em análise) · Vendas (pedidos esperando aprovação de desconto) ·
   Faturamento (cobranças a faturar; horas a faturar) · Comercial (oportunidades com a
   data prevista de fechamento vencida). Sem nada: "nada pedindo ação hoje".
3. **Blocos por área**, nesta ordem padrão, cada um com título + código do microprocesso
   (ex.: `2.3`), seta de recolher, e o bloco inteiro abre o módulo:
   - **Resultado e caixa do mês** (o gráfico atual, polido): saldo do mês, entradas,
     saídas, projeção de fim de mês, rio de 6 meses com o 7º ponto projetado, acumulado
     do ano.
   - **Caixa** (12.x): saldo por conta hoje (efetivado e projetado), projeção de 13
     semanas em miniatura com a 1ª semana negativa destacada, próximos vencimentos.
   - **Resultado** (2.3/2.4): receita, despesa, resultado e margem do mês; gasto por setor.
   - **Comercial** (4.x): funil por estágio (quantidade e valor estimado), valor em aberto,
     ganhos no mês, taxa de ganho.
   - **Vendas** (5.x): pedidos aprovados no mês (quantidade e valor), ticket médio,
     comissões do mês.
   - **Contratos** (6.x/9.3): contratos vigentes, receita recorrente mensal, a vencer em 90 dias.
   - **Faturamento** (10.x): faturado no mês, a faturar no período, horas a faturar.
   - **Suporte** (8.x): chamados abertos por situação de SLA (no prazo / em risco /
     estourado), % dentro do SLA no mês.
   - **Orçamento** (2.6): orçado × realizado dos 4 maiores centros.
   - **Consultor**: um insight do dia, em uma frase.
   - **Últimos lançamentos** (13.1): uma fita dos últimos lançamentos.
   Recolhido, cada bloco vira UMA linha de resumo que diz o mesmo que o corpo aberto.
4. **Modo Personalizar**: arrastar para reordenar (com alternativa por teclado: subir /
   descer), esconder pelo olho, uma gaveta "blocos escondidos" para trazer de volta,
   "restaurar padrão", e sair salva.

Use dados FICTÍCIOS e plausíveis de uma empresa de serviços B2B brasileira (clientes com
nomes de empresa, valores coerentes entre si: o resultado bate com receita − despesa, o
funil soma, etc.).

## 2. Motion — o requisito central do dono ("quero um painel com bastante motion")

Regra: cada animação responde de onde a coisa veio, o que mudou ou para onde foi.
O protótipo TEM de demonstrar, funcionando:

1. **Chegada**: cascata — cabeçalho, faixa Hoje com os itens entrando um a um, blocos de
   cima para baixo. < 1,2 s no total.
2. **Números vivos**: os números principais contam até o valor; ao mudar (troca de mês),
   rolam do antigo para o novo, com um pulso de cor rápido (verde subiu / vermelho desceu).
3. **Gráficos que se desenham**: o rio de 6 meses traça da esquerda para a direita; ao
   trocar o mês, a curva SE TRANSFORMA (morph), não redesenha do zero; barras do funil e do
   gasto por setor crescem; a projeção de 13 semanas desenha e a 1ª semana negativa pulsa
   uma vez.
4. **Troca de mês**: o conteúdo desliza no sentido do tempo (anterior pela esquerda,
   próximo pela direita). Os dados mudam de verdade entre os meses.
5. **Faixa Hoje viva**: um botão de demonstração ("simular: chamado atendido") faz um item
   sair deslizando e os outros se reacomodarem; outro ("simular: nova pendência") faz um
   item entrar com destaque. O SLA "em risco" tem um pulso discreto contínuo — o ÚNICO
   elemento que pulsa sempre.
6. **Recolher/expandir**: altura com mola, resumo e corpo em crossfade, seta gira. Mais o
   "recolher tudo / expandir tudo".
7. **Personalizar**: ao entrar, os blocos "soltam" (erguem com sombra); arrastar com o
   bloco seguindo o ponteiro e os outros abrindo espaço (FLIP); esconder encolhe o bloco
   para dentro da gaveta; trazer de volta faz o caminho inverso.
8. **Carregando**: um esqueleto com brilho no formato de cada bloco, que vira o dado sem a
   tela pular (mostre na chegada).

Regras duras:
- `prefers-reduced-motion: reduce` → fades curtos, números prontos, gráficos sem desenho,
  nada voa. Inclua um alternador visível "menos movimento" no protótipo para o dono ver
  as duas versões sem mexer no sistema.
- Só `transform` e `opacity` animam; 60 fps; nenhuma animação impede clicar.
- Pode usar a biblioteca `motion` por CDN (`https://cdn.jsdelivr.net/npm/motion@latest/dist/motion.js`,
  API vanilla `animate`, `stagger`, `spring`) ou CSS/JS puro. Sem outros frameworks.
  Nada de React. Tudo num arquivo só; fontes por Google Fonts.

## 3. Como trabalhar — TRÊS PASSADAS, não uma

A qualidade vem de iterar (medido neste projeto). Faça assim:

1. **Passada 1**: construa o protótipo inteiro e salve.
2. **Passada 2**: releia o SEU arquivo como um diretor de arte que nunca o viu. Critique
   por escrito (hierarquia, densidade, o que parece genérico/"dashboard de template", o
   motion que é enfeite em vez de explicação, o que briga com a referência). Escolha NO
   MÁXIMO três mudanças que mais aumentem a distância para uma página genérica e a
   fidelidade à linguagem aprovada. Reescreva e salve.
3. **Passada 3**: repita a crítica e as até três mudanças. Salve a versão final.

Guarde as críticas das passadas 2 e 3 num arquivo ao lado (ver Entrega).

## 4. Entrega

- Protótipo final: `C:\Users\felip\AppData\Local\Temp\claude\C--Users-felip\2e9799b1-8c51-494a-8743-e9514fdaf5c5\scratchpad\painel\{ARQUIVO}.html`
- Notas: `...\scratchpad\painel\{ARQUIVO}-notas.md` — a direção em 5-8 linhas (a ideia
  central, o que a distingue), as críticas das passadas 2 e 3, e o que ficou de fora.

Não escreva em nenhum outro lugar. Não mexa no repositório.

Resposta final: o caminho do HTML e 3 linhas descrevendo a direção.

REGRAS DE ENCERRAMENTO, valem acima de qualquer impulso de melhorar:
1. ENTREGUE E PARE. Depois da passada 3 salva e das notas escritas, seu trabalho acabou.
   Não faça uma quarta passada.
2. NÃO CRIE SUBAGENTES.
3. NÃO AMPLIE O ESCOPO. Ideia fora do brief vira uma linha nas notas, sem fazer.
4. NÃO ENCERRE ANUNCIANDO ESPERA. Se deixou algo em background, leia o resultado agora,
   em foreground, e só então encerre.
O relatório final é a última coisa que você produz. Depois dele, silêncio.
