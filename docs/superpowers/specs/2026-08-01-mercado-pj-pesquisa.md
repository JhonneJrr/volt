# Pesquisa de mercado — financeiro PJ no Brasil (2026-08-01)

Levantamento feito para decidir se e como o **Volt** pode servir a uma empresa.
**Não é um spec** — é o insumo que antecede o spec do "modo empresa". A decisão
comercial (quem é dono do quê) e a call com a empresa ainda não aconteceram.

Contexto: um amigo do dono apresentou o Volt numa entrevista, a empresa
demonstrou interesse em usar. Nada foi acordado. Tudo abaixo é preparação.

---

## 1. Quem já está no campo

Levantado em 2026-08-01. Preços mudam — reconfira antes de citar em reunião.

| Produto | Preço/mês | O que é | Para quem |
|---|---|---|---|
| **Conta Azul** | R$ 119,90 (Essencial) → R$ 269,90 (Avançado) → R$ 539,90 (Performance), no anual. Plano Contabilidade R$ 49,90 | ERP simples com foco em facilidade de uso | Micro e PME que quer ERP sem complicação |
| **Omie** | ~R$ 80–150 na entrada, sobe muito conforme se somam módulos | ERP completo: financeiro, estoque, CRM, PDV | PME que precisa de várias áreas integradas |
| **Nibo** | R$ 120 (Light) → R$ 391 (Premium) | Financeiro + integração contábil forte | **Empresas de serviço** e escritórios contábeis |
| **Granatum** | **R$ 396, plano único, usuários ilimitados** | **Puro financeiro** — sem estoque, sem ERP | Quem só quer controlar dinheiro |
| **Bling** | Grátis (contador) → R$ 650 | ERP com foco em e-commerce e estoque | Loja virtual, marketplace |

**O concorrente que importa é o Granatum.** É o único com o mesmo escopo do Volt
(financeiro puro, sem ERP): fluxo de caixa, DRE, conciliação bancária,
planejamento orçamentário, NFS-e, boleto e Pix. Ele custa **R$ 396/mês** — esse é
o número de referência para qualquer conversa de valor.

---

## 2. Onde eles são fortes (não competir de frente)

1. **Emissão de nota fiscal (NF-e / NFS-e).** Integra com SEFAZ e prefeitura,
   tem responsabilidade legal e é um produto inteiro sozinho. O Volt deve
   **ler** nota, nunca **emitir**.
2. **Integração com o contador.** É o modelo de negócio inteiro do Nibo e boa
   parte do da Conta Azul. Reconstruir isso é abrir uma empresa, não uma feature.
3. **Conciliação bancária automática por API bancária / Open Finance.** Eles
   pagam agregador. O Volt já descartou esse caminho em 2026-07-12 por preço
   (Pluggy ~R$ 2.500/mês, Belvo ~R$ 6.000/mês). **Importar OFX** entrega a maior
   parte do valor por R$ 0.
4. **Estoque, PDV, e-commerce.** Território do Bling e do Omie. Irrelevante aqui.

---

## 3. Onde eles são fracos (as lacunas exploráveis)

### 3.1 Suporte e implantação — a queixa nº 1, nos dois maiores

É o tema dominante nas reclamações públicas de **ambos** os líderes:

- **Omie:** 87,5% de reclamações resolvidas, mas **tempo médio de resposta de
  13 dias e 8 horas** (jan–jun/2026). Relatos recorrentes: *"depois da hora da
  implantação todos sumiram"*, suporte só por IA, implantação paga atrasando
  ~2 meses, sem suporte por telefone.
- **Conta Azul:** nota 6,11 no Reclame Aqui, 467 reclamações, 85,1% resolvidas,
  tempo médio de resposta de ~7 dias. Queixas de instabilidade, dificuldade de
  contato pelo chat e **cobrança seguindo após o cancelamento**.

**Leitura:** essa é uma fraqueza *estrutural de escala* — nenhuma delas resolve
sem virar outra empresa. E é exatamente onde uma ferramenta interna vence: o
desenvolvedor é um colega, senta do lado, responde em minutos.

### 3.2 O app de celular é cidadão de segunda classe

Documentado no próprio material de ajuda da Conta Azul: **não é possível excluir
lançamento pelo app — só no computador.** Perfis inteiros (Pro BPO) veem apenas
parte dos menus no celular. Usuários relatam lentidão e travamento ao abrir.

**Isso inverte a hipótese inicial do dono.** Ele achava que a fraqueza do Volt
era o desktop. A fraqueza *do mercado* é o celular — e o Volt nasceu mobile-first,
com PWA instalável, offline, share target e OCR funcionando do bolso. O desktop
continua sendo trabalho necessário, mas o celular deixou de ser dívida e virou
ativo.

### 3.3 Preço x tamanho da empresa

Para um time pequeno que quer só *lançar, ver o caixa e saber a quem deve*,
R$ 120–400/mês é caro — ainda mais quando o preço escala por módulo e por
usuário. O Granatum ao menos não cobra por usuário.

### 3.4 Complexidade desnecessária

Omie "exige mais tempo de adaptação". São ERPs: estoque, CRM, PDV, fiscal. Uma
empresa de serviço paga por — e navega dentro de — muita coisa que não usa.

---

## 4. Calibragem honesta sobre IA

A Conta Azul **já lançou IA generativa**: o *Conta AI Captura* lê documentos e
lança contas a pagar/receber sozinho, inclusive por **foto de recibo enviada no
WhatsApp**.

Ou seja: **o OCR de nota do Volt não é um diferencial — é paridade.** Em 2026 já
é o que o líder de mercado entrega. Isso não é má notícia (valida a direção e
mostra que o Volt não está atrasado), mas não sustenta uma proposta sozinho.

**CORREÇÃO (01/08/2026, noite).** A primeira versão desta seção afirmava que
nenhum concorrente tinha consultor conversacional. **Isso era falso.** A pesquisa
a fundo da área encontrou dois:

- **Omie** — anunciou em 05/06/2025 operar o ERP pelo WhatsApp, respondendo
  perguntas como *"qual o fluxo de caixa de hoje?"*.
- **Bling** — lançou em julho/2026 um assistente que a própria central de ajuda
  chama de *"chat conversacional poderoso que utiliza uma LLM"*.

Fora do Brasil, chat sobre os próprios dados virou padrão em 2025–2026 (Xero,
Sage, Digits, Mercury, Brex, Intuit). **Conta Azul, Nibo e Granatum seguem só na
captura** — essa parte se confirma.

O que resta genuinamente em aberto é mais estreito e mais defensável:

1. **O portão de confirmação.** A documentação do assistente do Bling descreve
   até emissão de NF-e e **não menciona etapa de aprovação**. O padrão observado:
   o portão está correlacionado com o *público* (quem vende para contador
   documenta; quem vende para o dono sozinho, não), não com o risco.
2. **A metade de trás do portão.** "Propõe → confirma" já é marca registrada do
   Xero (*Accountable Intelligence™*). Ninguém **persiste a proposta recusada**
   com a ferramenta que a gerou e o dado que ela leu.
3. **O isolamento estrutural.** A Sage tirou o Copilot do ar em jan/2025 por
   vazar faturas entre clientes, e o incidente do Supabase MCP (jul/2025) vazou
   dados apesar do RLS porque o agente rodava com `service_role`. O Volt chama
   com o **JWT do usuário**, nunca `service_role` — a defesa é estrutural, não
   política de prompt. Falta cortar a terceira perna: o balão de chat não pode
   renderizar imagem remota nem link arbitrário.

Detalhes em [[11-ia-financeira-para-empresa]] no vault.

---

## 4.5. Mapa de telas dos concorrentes

Lido das centrais de ajuda e páginas de produto. Comparativo visual publicado como
artifact em <https://claude.ai/code/artifact/c12d7d7a-a0d6-49a9-a23f-5adc5d56fd9d>.

**Granatum** (financeiro puro — o gêmeo do Volt)
Gestão: fluxo de caixa · contas a pagar · contas a receber · conciliação bancária ·
cobranças automatizadas · clientes e fornecedores · importação de dados · notas
fiscais · API. Relatórios: fluxo de caixa · categorias · centros de custo ·
despesas × receitas · DRE. Planejamento: orçamentário · metas por categoria · metas
por centro de custo. Config: minha empresa · categorias · centro de custos · formas
de pagamento · tags · documentos fiscais · **perfis de acesso**.

**Conta Azul** — Financeiro: visão de competência · contas a pagar · contas a
receber · extrato · fluxo de caixa diário e mensal · posição de contas ·
conciliação bancária · **histórico de alterações**. Comercial/fiscal: vendas ·
orçamentos e pedidos · compras · frente de caixa · estoque · notas fiscais. IA:
*Conta AI Captura*.

**Nibo** — fluxo de caixa projetado · contas a pagar/receber · rateio por múltiplos
centros de custo · relatórios gerenciais · painel de acompanhamento. Cobrança:
boleto · notificação por e-mail e WhatsApp · lembretes · desconto por antecipação ·
juros e multa. IA: importa extrato em PDF · sugere categoria · preenche agendamento
· conciliação inteligente.

**Omie** — 32 áreas na central de ajuda, das quais **apenas 3 são financeiras**
(Finanças, Serviços Financeiros, Omie.CASH). As outras 29: 8 fiscais, 7
comerciais/operação (CRM, estoque, produção, 3 PDVs) e 14 de plataforma. É a
origem material da queixa de complexidade e implantação longa.

## 4.6. Anatomia do lançamento financeiro (o formulário que decide tudo)

Campos do formulário da Conta Azul — o padrão que os quatro seguem:

| Campo | Papel | Volt hoje |
|---|---|---|
| Descrição, Categoria, Valor | obrigatórios | ✅ tem |
| **Data de competência** | quando o fato gerador aconteceu | ❌ falta |
| **Data de vencimento** | quando precisa ser pago/recebido | ❌ falta (tem uma data só, que significa "aconteceu") |
| Cliente ou fornecedor | opcional | ❌ falta |
| Centro de custo e rateio | opcional, divisível | ❌ falta |
| Forma de pagamento e conta | opcional | ⚠️ tem conta, não tem forma |
| Observações | opcional | ✅ tem |
| Até 3 anexos | opcional | ❌ falta (é onde a foto da nota deveria ficar) |
| Parcelamento | frequência (dia/semana/mês/ano) + ocorrências | ❌ falta |
| Recorrência | gera lançamentos futuros | ❌ falta |
| Sugestão por histórico | ao escolher o fornecedor, preenche categoria e centro de custo do último lançamento daquele contato | ❌ falta |
| Baixa (previsto → realizado) | separa "vou pagar" de "paguei" | ❌ falta |

**A leitura:** não são doze features soltas. São **duas decisões de modelo de dados**
— duas datas em vez de uma, e um status previsto/realizado — das quais quase todo o
resto decorre. O relatório "Fluxo de caixa mensal" da Conta Azul é literalmente a
mesma tabela lida duas vezes: uma pela data de previsão, outra pela de efetivação.
Suas colunas: saldo do mês anterior (previsto e realizado) · recebimentos por
categoria · pagamentos (fornecedores, pessoal, encargos, tributos, materiais) ·
transferências · saldo final. Indicadores: geração de caixa do período e saldo final
de caixa. Filtros: categoria, período, previsão e centro de custo.

## 5. O que o Volt aproveita, readapta e precisa construir

### Aproveita como está
Auth + RLS deny-by-default + FK composta (fundação de segurança melhor que a de
muita ferramenta interna), design system MARÉ, PWA, realtime, CI, suíte de testes,
disciplina de migration.

### Readapta
| Hoje | Vira |
|---|---|
| OCR de nota fiscal | Conta a pagar do fornecedor (ler CNPJ + chave de 44 dígitos do DANFE) |
| Consultor IA | O diferencial competitivo — manter e aprofundar |
| Orçamentos por categoria | Orçamento por centro de custo / projeto |
| `transacoes` + `contas` + `categorias` | ~80% de um contas-a-pagar; falta data e status, não é reescrita |
| Metas | Provavelmente fraco em PJ — reserva de caixa, no máximo |
| Investimentos (Fase 7b) | Provavelmente irrelevante: empresa deixa caixa em CDB, não compra FII |

### Precisa construir (as lacunas do Volt, não do mercado)
1. **Multiusuário com papéis** — dono / financeiro / lançador / leitura
2. **Regime de competência** — `data_competencia` + `data_liquidacao` + status
   `previsto`/`realizado`
3. **Contas a pagar e a receber** com vencimento → **fluxo de caixa projetado**
4. **Cliente e fornecedor** — dimensão inexistente no app pessoal
5. **Conciliação por OFX** (já é a Fase 13 do ROADMAP)
6. **DRE e exportação para o contador**
7. **Trilha de auditoria** — quem lançou, alterou, apagou

---

## 6. Leitura estratégica

**Como produto para vender no mercado aberto:** é um mercado brutal. Cinco
players maduros, com emissão fiscal e canal com contadores. Competir por paridade
de features é perder.

**Como ferramenta feita sob medida para uma empresa:** muito viável — porque a
queixa nº 1 de todos os concorrentes é **suporte e encaixe**, e é justamente aí
que um sistema interno ganha sem esforço.

**A posição defensável**, se um dia virar produto: o escopo do Granatum
(financeiro puro, sem ERP), com o celular que eles não têm, e um consultor que
conversa. Não um ERP.

---

## 7. O que ainda não sabemos (pauta da call)

- O que a empresa faz (serviço, comércio ou indústria) — muda o concorrente e o
  escopo por completo
- Quantas pessoas mexem com dinheiro lá
- **O que usam hoje** e o que dói nisso — se for planilha, o Volt ganha fácil;
  se for Omie/Conta Azul, recuar é a resposta certa
- Regime tributário (Simples, Presumido, Real)
- Quem é dono do quê — a decisão comercial, antes de qualquer código
- Onde o dado deles vai morar (hoje o Supabase é conta pessoal do dono, e o
  Access Token vazado no commit `77be5ad` continua vivo)

---

## 8. Fluxo de dados e caminhos possíveis

**Nada decidido** — é o levantamento das trilhas, para escolher qual estudar a
fundo primeiro. Mapa visual:
<https://claude.ai/code/artifact/406991cf-8869-460d-9b59-ed0c3709a16c>

### A assimetria

Todo app financeiro é a mesma máquina: **um fato entra → vira registro → sai como
decisão.** Comparando porta a porta, o Volt **ganha de todos na entrada e perde de
todos na saída** — e as duas pontas estão separadas por três campos no meio.

| Entrada | Quem tem |
|---|---|
| Formulário manual · foto de nota (OCR) | os dois |
| Ditado por voz | **só nós** |
| Recorrência e parcelamento · OFX/CSV/PDF · Open Finance · API de entrada | **só eles** |
| Notificação de PIX no Android | **ninguém** — a única porta que ninguém disputa |

| Saída | Quem tem |
|---|---|
| Saldo, extrato, gráficos | os dois |
| Insight proativo diário | **só nós** |
| Consultor que conversa | ~~só nós~~ — **Omie e Bling também têm** (ver correção na seção 4). O que resta nosso é o **portão de confirmação** e o isolamento por JWT |
| Posição (quem me deve / a quem devo) · fluxo projetado · DRE · margem por centro de custo · export p/ contador | **só eles** |

A saída mais valiosa que as duas datas liberam **não é o DRE** — é o Consultor
deixar de comentar o passado e passar a avisar o futuro. Hoje ele só olha para
trás porque o registro só guarda passado.

### Ataques mapeados (falha deles → nosso ângulo)

- **Contas a pagar/receber** — preso ao desktop (a Conta Azul nem deixa excluir
  lançamento pelo app) → registrar de qualquer lugar e dar baixa num gesto.
  *Estudar:* baixa parcial, juros, multa, desconto, vencido.
- **Fluxo projetado** — é relatório que o dono precisa saber ler → o Consultor
  **conta**: *"dia 14 você fica R$ 3.200 negativo se o cliente X não pagar"*.
  *Estudar:* como projetar (saldo + parcelas em aberto + recorrências + histórico
  de atraso por cliente).
- **Competência** — obriga leigo a entender contabilidade → na maioria dos casos
  as duas datas são iguais: mostrar **uma só** e revelar a segunda no "vou pagar
  depois". *Estudar:* para qual das duas a coluna `data` atual migra.
- **Cliente/fornecedor** — cadastro burocrático antes de lançar → o fornecedor
  **nasce da nota fotografada** (lê CNPJ → consulta base pública → preenche).
  *Estudar:* consulta de CNPJ grátis e sem chave; PF e fornecedor sem nota.
- **Centro de custo** — mais um campo que na prática fica vazio → a IA sugere pelo
  fornecedor e pela descrição. O Nibo já sugere categoria; sugerir **as duas
  juntas** passa por cima. *Estudar:* se a v1 tem rateio ou um centro só.
- **Conciliação** — cara (agregador) ou conferência linha a linha → OFX custa R$ 0.
  O índice de idempotência da ingestão automática **já existe** desde a 0004.
  *Estudar:* casamento por valor+data em janela, divergência, e não duplicar o que
  veio por foto.
- **DRE** — demonstrativo contábil entregue a quem não é contador → DRE explicada
  em português pelo Consultor. *Estudar:* estrutura mínima aceitável; se exige
  plano de contas hierárquico.
- **Usuários e papéis** — matriz que ninguém configura (todos viram admin) →
  poucos papéis; o colaborador lança e **não vê o caixa**. *Estudar:* **o maior
  risco técnico do projeto** — re-chavear 13 tabelas de dono-pessoa para espaço
  sem quebrar a FK composta da Fase 19 nem o desempenho do RLS.

### As quatro trilhas

O critério que as separa: **continua valendo se o negócio com a empresa não sair?**

| # | Trilha | Vale sem a empresa? | Desbloqueia |
|---|---|---|---|
| 1 | **As duas datas** (competência, vencimento, status) | ✅ **sim** — PF também quer saber o que vence, parcelar e cadastrar aluguel uma vez | contas a pagar/receber, fluxo projetado, parcelamento, recorrência, DRE, Consultor preditivo |
| 2 | **As dimensões** (contato, centro de custo) | ⚠️ mais fraco em PF (*onde comprei*) | quem me deve, faturamento por cliente, margem por projeto, cadastro por CNPJ |
| 3 | **A ponte com o banco** (OFX + conciliação) | ✅ **sim** — já é a Fase 13 | conciliação, importação em lote, saldo que bate |
| 4 | **O espaço compartilhado** (multiusuário, papéis, auditoria) | ❌ **não** — e é a mais invasiva | convite e papéis, conta de família (Fase 16), auditoria |

**Ordem que se sustenta sozinha: 1 → 2 → 3, com a 4 esperando a call.** As três
primeiras melhoram o Volt mesmo que a conversa não dê em nada, e chegam prontas se
der. A quarta é aposta pura em informação que ainda não temos.

## Fontes

- Reclame Aqui — [Conta Azul](https://www.reclameaqui.com.br/empresa/contaazul/) ·
  [Omie](https://www.reclameaqui.com.br/empresa/omiexperience/)
- [Planos e Preços Conta Azul](https://contaazul.com/planos/) ·
  [Conta Azul preços e planos 2026](https://www.compararsoftware.com.br/contabilidade/articulos/conta-azul-precos-planos)
- [Planos e preços Nibo](https://www.nibo.com.br/empresa/planos-e-precos)
- [Preços e planos Granatum](https://www.granatum.com.br/financeiro/precos-planos)
- [Planos e Preços Bling](https://www.bling.com.br/planos-e-precos)
- [Omie vs Conta Azul 2026 — Jestor](https://blog.jestor.com/omie-vs-conta-azul-melhor-erp-pequenas-empresas/) ·
  [Portal Software](https://portalsoftware.com.br/blog/omie-vs-conta-azul-qual-erp-escolher-2026)
- [Conta Azul embarca IA generativa — Convergência Digital](https://convergenciadigital.com.br/mercado/conta-azul-embarca-ia-generativa-para-liberar-o-contador-do-futuro/) ·
  [Conta AI Captura](https://contaazul.com/funcionalidades/conta-ai/)
- [O que é possível fazer no app Conta Azul de Bolso](https://ajuda.contaazul.com/hc/pt-br/articles/8097128854413-O-que-%C3%A9-poss%C3%ADvel-fazer-no-aplicativo-Conta-Azul-de-Bolso)
