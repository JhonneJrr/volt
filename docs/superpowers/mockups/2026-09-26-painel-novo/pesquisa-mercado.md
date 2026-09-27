# Pesquisa de mercado — Painel inicial (redesenho Volt Empresa)

Nota metodológica: para cada afirmação, indico se foi **LIDO** (WebFetch abriu a página e eu vi o texto) ou **SNIPPET** (só o resultado de busca sintetizado — a página não abriu, geralmente por erro 403 de bloqueio a robôs). Trate tudo que está marcado SNIPPET como hipótese a confirmar manualmente antes de decidir algo em cima disso. Nenhuma afirmação abaixo foi inventada sem URL.

---

## Omie

- **Resumo Financeiro** vive na home do módulo de Finanças, não no painel geral do sistema. Mostra três blocos: (1) soma dos saldos de todas as contas correntes ativas do dia; (2) cards de contas a pagar/receber do dia com destaque para valores em atraso, com atalhos "Maiores atrasos" e "Maiores devedores"; (3) um gráfico com três linhas (saldo previsto, previsto a receber, previsto a pagar) para os próximos 10 dias. LIDO.
  Fonte: https://ajuda.omie.com.br/pt-BR/articles/9260936-visualizando-e-entendendo-o-resumo-financeiro
- Período é navegável por setas ao lado da data ("você pode ver o saldo e o gráfico de dias anteriores ou posteriores"), afetando o resumo inteiro — não achei indicação de período por card individual dentro desse resumo. LIDO, mesma fonte acima.
- O link para o relatório completo não é um botão "ver mais": é o próprio número que funciona como link — clicar em "Saldo previsto" abre o Extrato da Conta Corrente já filtrado para as contas consideradas e a data selecionada. LIDO, mesma fonte acima.
- Existe também um **Resumo Executivo**, mas esse é um e-mail diário (não um widget de tela), com abas separadas para Finanças (pagamentos/recebimentos do dia) e CRM (progresso de negociações); dá para configurar destinatários e horário de envio por módulo, mas a documentação não menciona escolher quais indicadores aparecem dentro dele. LIDO.
  Fonte: https://ajuda.omie.com.br/pt-BR/articles/6660601-configurando-o-resumo-executivo
- Sinal (não confirmado em profundidade) de dashboard por papel: "na tela inicial, os módulos disponíveis serão exibidos para o seu usuário, conforme configurado pelo administrador" — indica visibilidade por permissão de módulo, não necessariamente um dashboard reformatado por cargo. SNIPPET.
  Fonte: https://ajuda.omie.com.br/pt-BR/

## Bling

Aviso: as três páginas abaixo retornaram HTTP 403 ao tentar abrir (bloqueio a robô) — todo o conteúdo vem do snippet sintetizado pela busca, não de leitura direta da página. Confirmar manualmente antes de citar como fonte firme.

- Tela Inicial estruturada em: Resumo Diário no centro (pedidos de venda: total, novos, em andamento, cancelados) + gráficos de indicadores adicionáveis + atalhos personalizáveis para funcionalidades mais usadas + aba "Eventos" ao lado de "Visão geral" para notificações de mudança tributária/fiscal. SNIPPET.
  Fonte: https://ajuda.bling.com.br/hc/pt-br/articles/15504277007383-Conhe%C3%A7a-a-Tela-Inicial-do-Bling
- Atalhos da home são customizáveis pelo usuário ("customize os atalhos favoritos na sua home"). SNIPPET.
  Fonte: https://ajuda.bling.com.br/hc/pt-br/articles/22967506306967--Atualiza%C3%A7%C3%B5es-da-vers%C3%A3o-Customize-os-atalhos-favoritos-na-home
- Existe artigo dedicado a alertas de estoque e contas em atraso, sugerindo que esses alertas são tratados como categoria própria (separada dos gráficos de indicador) — não consegui ler o conteúdo (403) para confirmar se aparecem numa faixa única de pendências ou espalhados. Tratar como pista, não fato.
  Fonte: https://ajuda.bling.com.br/hc/pt-br/articles/360036409494-Como-receber-alertas-de-estoque-contas-em-atraso-e-outros
- Existe artigo "Gráficos com indicadores básicos na home" descrevendo que o usuário clica num ícone para adicionar/remover gráficos — indício de personalização por escolha do usuário, não li o texto (403). Pista, não fato.
  Fonte: https://ajuda.bling.com.br/hc/pt-br/articles/25484547019415-Gr%C3%A1ficos-com-indicadores-b%C3%A1sicos-na-home

## Nibo

- Evidência fraca. O único artigo que abri fala do "Painel de Acompanhamento" quase só em termos do demonstrativo de fluxo de caixa (resultado operacional, atividades de financiamento, atividades de investimento) como um dos relatórios do produto — não descreve layout de tela, faixa de pendências, personalização, recolher/expandir, período ou estados vazios. LIDO (mas o artigo mesmo é pouco detalhado nesses pontos).
  Fonte: https://ajuda.nibo.com.br/pt-BR/articles/6993802-painel-de-acompanhamento

## Conta Azul

- O "Dashboard da Conta Azul Mais" é uma ferramenta de BI separada, voltada a **contadores/parceiros** que acompanham a carteira de clientes (não é o painel operacional do usuário final da empresa). Consolida dados financeiros dos clientes Conta Azul Pro, permite ver "de forma individual ou agrupada", atualiza os dados diariamente em D-1, e mostra a data/hora da última atualização no canto superior direito. LIDO.
  Fonte: https://ajuda.contaazul.com/hc/pt-br/articles/36044068293005-Dashboard-da-Conta-Azul-Mais-o-que-%C3%A9-e-como-funciona
- O artigo não detalha ordem de seções, KPIs por nome, personalização de widgets, recolher/expandir, seletor de período por widget nem estados vazios — não há evidência sobre isso nessa fonte.
- **Alerta de qualidade da minha própria pesquisa**: uma busca anterior trouxe um resultado de um repositório de GitHub de terceiro (`reistylekaoz/finance-buddy-hub-58`) descrevendo um botão "Personalizar" com checkboxes para mostrar/ocultar painéis. Esse projeto **não é o produto real Conta Azul** — é um repositório de desenvolvimento não afiliado. Descarto essa citação; não a uso como evidência de nada sobre o produto real.

## Granatum

- Evidência fraca, só de páginas de marketing. "O painel de visão geral permite acompanhar a progressão e receber e-mails com avisos de contas que estão para vencer" — não há detalhe de estrutura de tela, KPIs nomeados, personalização, recolher/expandir, período ou estados vazios. SNIPPET (não achei artigo de central de ajuda específico sobre o painel; a central de ajuda dedicada (GranMoney) não foi aberta).
  Fonte: https://www.granatum.com.br/

## Odoo

- Não encontrei evidência direta sobre a estrutura da tela inicial/dashboard do Odoo (nem do app de Contabilidade, nem de um "home" geral). A documentação oficial que abri fala de conciliação bancária, faturas vencidas (filtro "Overdue" na lista, não um widget) e follow-ups de cobrança automatizados — mas nada sobre layout de dashboard, KPIs agrupados, personalização de widgets, recolher/expandir ou período. Tratar como lacuna, não como "Odoo não tem isso" — é possível que exista e minha busca não tenha achado a página certa.
  Fonte: https://www.odoo.com/documentation/19.0/applications/finance/accounting/bank/reconciliation.html ; https://www.odoo.com/documentation/19.0/applications/finance/accounting/payments/follow_up.html

## NetSuite (Oracle)

Evidência mais forte e mais completa da pesquisa, LIDA na documentação oficial da Oracle (a página é do Procurement Dashboard, mas o mecanismo de portlets/Personalize é o mecanismo padrão de qualquer dashboard NetSuite, incluindo o financeiro).

- Layout em **colunas** (a página de Procurement usa 3 colunas), com portlets de tipos: Standard Content, Report Snapshots, Trend Graphs, Custom (Shortcuts e Reports). LIDO.
- Personalização: botão "Personalize" abre um painel para adicionar portlets de abas (Currently Used / Standard Content / Report Snapshots / Trend Graphs); arrastar um portlet de uma coluna para outra reordena/realoca; há limite de portlets simultâneos. LIDO.
- **KPI portlet**: até 75 KPIs pré-definidos (ex.: custo de mercadoria vendida, saldo bancário, despesas, receita, contas a pagar) ou até 10 KPIs customizados por saved search; cada KPI tem período e período de comparação configuráveis **individualmente**. LIDO (via documentação Oracle + guia de terceiro).
  Fontes: https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/section_4373525526.html ; https://www.anchorgroup.tech/customizing-netsuite-dashboards
- **Reminders portlet = a faixa de pendências**: baseado em saved searches marcadas "Available for Reminders"; aparece um reminder toda vez que a busca salva tem um resultado novo. Exemplos documentados: contratos vencendo em 30 dias, contratos perto do valor máximo (80% do limite), atraso de entrega de fornecedor (14 dias após o previsto), janela de desconto por pagamento pontual (10 dias). Isso é literalmente a "faixa do que pede ação hoje" do briefing do Volt, implementada com saved searches. LIDO.
- **Recolher/expandir portlet, documentado explicitamente e com duas mecânicas distintas**: "minimizar" (clicar na title bar; adia o carregamento de dados de portlets lentos) e "collapse/expand" (ícones próprios; só a barra de título fica visível, conteúdo escondido) — são duas features diferentes, ambas oficiais. LIDO.
  Fonte: síntese de busca sobre https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/subsect_95114256860.html e páginas Oracle irmãs (SNIPPET para o texto exato, mas o conceito "minimize vs collapse" é consistente entre as páginas encontradas).
- Aviso da própria documentação: depois de customizar o dashboard **não há como reverter automaticamente ao layout original**. LIDO.

## QuickBooks Online (Intuit)

- Confirmado por fórum oficial da Intuit (community, não artigo de central de ajuda formal): dá para alternar entre "Business view" (linguagem simplificada de vendas/cobranças) e "Accountant view" (linguagem contábil padrão); existe "Bookmarks" para páginas mais usadas na sidebar e "Create actions" para atalhos de lançamento; existe um "Business Feed" acessível da Home ou do ícone Feed. LIDO.
  Fonte: https://quickbooks.intuit.com/community/other-questions-9/how-do-i-customize-or-change-the-dashboard-view-in-quickbooks-online-96461
- A Home é dividida em (pelo menos) duas seções nomeadas **"Get things done"** e **"Business overview"** — isso é a divisão ação/números que o dono decidiu para o Volt, só que documentada num produto real. SNIPPET (nome das seções apareceu nos resultados de busca sobre o toggle de privacidade, não confirmei a árvore completa lendo o artigo de central de ajuda formal da Intuit).
- Personalização: "Customize" no topo direito → "Add or remove widgets" → marcar/desmarcar; arrastar widgets para reordenar; arrastar bordas para redimensionar os que permitem. SNIPPET.
  Fonte: https://quickbooks.intuit.com/community/reports-and-accounting-5/how-do-i-customize-the-dashboard-and-its-widgets-in-quickbooks-online-34251
- Toggle de privacidade: admins podem ligar "Privacy" para esconder os números das seções "Get things done" e "Business Overview" na tela (não afeta a visibilidade para outros usuários). SNIPPET.

## Xero

- Aviso: a página oficial da central de ajuda (Xero Central) não abriu (retorno vazio/bloqueado); tudo aqui vem de páginas de marketing do próprio site Xero e de um blog de terceiro (Float) — SNIPPET em todos os itens desta seção.
- Dois módulos de analytics distintos e complementares: **Business Snapshot** (retrospectivo: lucro/prejuízo, faturamento, despesas, dias de recebimento de clientes, dias de pagamento a fornecedores, posição de balanço, comparação entre períodos) e **Short-term Cash Flow** (prospectivo: projeta o saldo bancário 30 dias adiante considerando contas e faturas existentes, com opção de olhar 7/30/60/90 dias).
  Fontes: https://www.xero.com/us/accounting-software/analytics/cash-flow/ ; https://floatapp.com/blog/xeros-cash-flow-pilot/

## Zoho Books

Evidência forte, LIDA diretamente na central de ajuda oficial.

- Existe um dashboard "System" padrão e dashboards customizados criados pelo usuário (Dashboard tab → "+ New Dashboard"). LIDO.
- Dois tipos de painel: **Predefined Panels** (métricas padrão) e **Report Panels**, que são conversões de relatórios prontos: Business Overview, Sales (por cliente/item/vendedor), Receivables, Payments Received, Payables, Purchases and Expenses, Custom Reports. Isso responde diretamente à pergunta "KPIs por área": Zoho agrupa por área de negócio nomeada (vendas, a receber, a pagar, compras/despesas). LIDO.
- Personalização: arrastar painel para reordenar; redimensionar arrastando o canto (só nos report panels); remover pelo menu de configurações; editar tipo de gráfico (pizza/barra/linha) e eixos dos report panels. LIDO.
- Período: cada painel tem seu próprio seletor (Today, This Week, This Month, This Quarter, This Year etc.) — **período é por widget, não global**, nessa parte do produto. LIDO.
- Restrição de plano: dashboards customizados só nos planos Elite e Ultimate, com controle de acesso por papel de usuário. LIDO.
  Fonte: https://www.zoho.com/us/books/help/home/custom-dashboards.html

## Stripe Dashboard

Evidência forte, LIDA no Stripe Support oficial.

- A Home mostra "various charts that provide a quick look at your account information" e também **notificações de pendência dentro da mesma tela** — disputas não resolvidas e verificações de identidade pendentes aparecem ali. Isso é evidência real (ainda que só de um produto) do padrão "topo = o que pede ação, corpo = números" que o Volt quer. LIDO.
- Personalização: botão "Add" ou "Edit" em "Your overview" → marcar/desmarcar widgets → "Apply"/"Done" para salvar. LIDO.
- **Período é global, não por widget**: um dropdown escolhe range de datas (preset ou custom), um segundo escolhe a granularidade (hora/dia/semana/mês, com arredondamento automático para a unidade mais próxima dos dados), um terceiro escolhe um range de comparação — os três afetam todos os gráficos da Home. LIDO.
- Aviso da própria documentação: os números da Home são "estimated information"; para dados definitivos, usar os Financial Reports — ou seja, o produto distingue explicitamente dashboard (estimativa rápida) de relatório completo (fonte da verdade). LIDO.
  Fonte: https://support.stripe.com/questions/dashboard-home-page-charts-for-business-insights

## HubSpot

- Dashboards "organize your reports into one view and analyze data specific to a certain purpose or user" — linguagem que aponta para dashboard por papel/objetivo, embora o mecanismo real seja permissão de acesso, não um layout que muda automaticamente por cargo. LIDO.
- Controle de acesso granular por dashboard: Private (só o dono + admins), Everyone (view/edit ou view only), e no Enterprise dá para atribuir times e usuários específicos. Isso é personalização por audiência/papel, mas via permissão, não via "o cargo X sempre vê o layout Y" automático. LIDO.
- Personalização de conteúdo: "Add report" → escolher de relatórios salvos ou criar um novo; arrastar para reordenar; redimensionar arrastando a seta pontilhada no canto inferior direito de cada relatório. LIDO.
- Limite de relatórios por dashboard depende do plano de assinatura. LIDO.
- Não encontrei documentação sobre seletor de período global vs. por relatório, nem sobre estados vazios, nessa página.
  Fonte: https://knowledge.hubspot.com/dashboards/manage-your-dashboards

---

## Padrões convergentes (3+ produtos fazem igual, com fonte)

1. **Personalização de widgets é o padrão da categoria, não a excepção**: adicionar/remover e reordenar (arrastar) aparece documentado, com evidência lida diretamente, em NetSuite, Zoho Books, HubSpot e Stripe; redimensionar aparece em Zoho Books, HubSpot e (por snippet) QuickBooks Online. Nenhum desses é "todo mundo vê o mesmo dashboard fixo".
2. **KPI/relatório agrupado por área de negócio nomeada** (não por "tema visual"): Zoho Books nomeia os painéis por área (Sales, Receivables, Payables, Purchases and Expenses); NetSuite oferece KPIs por área operacional (COGS, bank balance, expenses, income, payables); Omie separa saldo de caixa de contas a pagar/receber. Convergência: agrupar por área do negócio, não por tipo de gráfico.
3. **Existe, em pelo menos 3 produtos, uma camada de "isto pede sua atenção agora" distinta dos números**: NetSuite (Reminders portlet, baseado em saved search, com exemplos de vencimento/atraso), Stripe (disputas não resolvidas e verificações pendentes na própria Home), QuickBooks Online (seção nomeada "Get things done", separada de "Business overview" — snippet). Isso valida diretamente a decisão do dono de separar ação de números no topo/base do Painel — o padrão de mercado já faz essa separação, com nomes e mecanismos distintos por produto.
4. **O widget é o atalho para o relatório completo, não um botão separado**: em Omie, clicar no próprio número ("Saldo previsto") navega para o extrato completo já filtrado (lido); em NetSuite, os Report Snapshot portlets são descritos como versões condensadas de relatórios (a mecânica de clique para abrir o completo é o padrão do produto, ainda que eu não tenha lido o texto exato de "clique para expandir"). Não achei nenhum produto, nesta pesquisa, em que o "ver relatório completo" fosse um link isolado no rodapé do card — nos casos que consegui confirmar, é o card/valor inteiro que é clicável.
5. **Período pode ser global OU por widget — e os dois modelos coexistem na categoria, sem um vencedor único**: Stripe usa período global (afeta todos os gráficos da Home); Zoho Books e NetSuite usam período por painel/portlet (cada um com seu próprio seletor). Ver "Divergências" abaixo.

## Divergências

- **Período global vs. por widget**: Stripe é global (um seletor no topo da Home controla todos os gráficos); Zoho Books e NetSuite são por widget (cada painel/portlet escolhe seu próprio período e período de comparação). Não há consenso de mercado aqui — é uma escolha de produto, não um padrão único a seguir.
- **Recolher/expandir tem pelo menos duas semânticas diferentes em quem documenta isso**: NetSuite distingue "minimize" (só afeta quando os dados carregam, otimização de performance) de "collapse/expand" (esconde o conteúdo, mostra só a barra de título) — são dois botões, duas funções. O briefing do Volt pede "seta + resumo de uma linha quando recolhido", que é mais parecido com o "collapse" do NetSuite (esconde conteúdo mas mantém uma linha de identificação) do que com o "minimize" (que é sobre performance de carregamento, não sobre economizar espaço na tela).
- **Dashboard por papel/cargo é implementado de formas bem diferentes**: em HubSpot é controle de acesso (quem pode ver/editar aquele dashboard específico), não personalização automática do mesmo dashboard por cargo; em Omie é visibilidade de módulo configurada pelo administrador (o cargo simplesmente não vê o módulo, então não vê o resumo dele); não achei nenhum produto nesta pesquisa em que um único Painel mude automaticamente de composição de blocos conforme o cargo logado — o mecanismo real observado em todo lugar é "esconder o que a permissão não cobre", que é exatamente o modelo que o Volt já decidiu adotar.

## O que NÃO achei evidência (lacunas honestas)

- **Estados vazios e de erro de widget**: não encontrei, em nenhum dos 11 produtos pesquisados, documentação oficial descrevendo o que um widget mostra quando não há dados ainda ou quando falha ao carregar. A busca sobre esse tema só trouxe discussões genéricas de engenharia de produtos não relacionados (issues de GitHub de outros projetos), que não citei como fonte de produto real. Esta é a lacuna mais completa da pesquisa — nenhuma afirmação deve ser feita sobre esse ponto sem pesquisa adicional dedicada (idealmente testando os produtos ao vivo, já que documentação pública não cobre isso).
- **Odoo**: não achei a página que descreve o dashboard/home real do app de Contabilidade ou do sistema geral — só documentação de processos (conciliação, cobrança). Pode existir e minha busca não ter achado; não decidir com base na ausência aqui.
- **Nibo**: o único artigo de central de ajuda que abri sobre o "Painel de Acompanhamento" é raso — fala do relatório de fluxo de caixa dentro dele, não da tela em si. Não há evidência lida sobre estrutura, personalização, período ou recolher/expandir nesse produto.
- **Granatum**: só achei página de marketing, sem central de ajuda com detalhe de tela. Evidência mais fraca de toda a pesquisa entre os brasileiros.
- **Conta Azul**: o artigo que abri é sobre um produto de BI para parceiros/contadores acompanharem carteira de clientes, não sobre o painel operacional do usuário final da empresa — ou seja, pode nem ser o produto certo para comparar com o Painel do Volt. Não achei o painel operacional real da Conta Azul PRO/Mais nesta rodada.
- **Xero**: a central de ajuda oficial (Xero Central) não abriu; toda a informação vem de marketing e de um blog de terceiro, então trate com mais cautela do que os produtos com fonte oficial lida.
- **Link "ver relatório completo" no rodapé do card**: procurei especificamente por esse padrão (link isolado, separado do card) e não encontrei nenhum produto que o documentasse dessa forma — só encontrei "o card/valor inteiro é clicável" (Omie) ou nada explícito. Pode ser que esse padrão de UI simplesmente não seja comum, ou que a documentação pública não desça a esse nível de detalhe de interação.
- Não testei nenhum produto ao vivo (login real) — tudo vem de documentação pública, páginas de produto e um fórum de comunidade oficial (Intuit). Prints de review com leitura visual não foram usados nesta rodada.
