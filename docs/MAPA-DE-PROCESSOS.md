# Mapa de processos — a fonte de domínio do Volt Empresa

> **Origem:** `C:\Users\felip\Desktop\processos` — 4 diagramas (SVG + PNG) da
> **Torres Consultoria**, decomposição de Nível 2: **17 setores, ~110
> microprocessos**. Apontados pelo dono em 22/08 com a instrução de usá-los
> **no desenvolvimento das abas e em todo o resto do projeto**.
>
> A numeração `setor.microprocesso` é definida pelo próprio diagrama como
> *"chave de rastreabilidade entre processo, requisito, módulo do ERP e caso de
> teste"*. **Use essa numeração** ao justificar uma tela, um campo ou um teste —
> é o que liga o que construímos ao processo real que ele atende.

---

## Por que isto importa para as abas

As 9 abas do `AppShellEmpresa` não foram inventadas: cada uma atende
microprocessos nomeados neste mapa. Ao construir uma aba, **leia os
microprocessos dela primeiro** — eles dão o vocabulário que o cliente já usa, os
estados que ele espera e a "saída principal" que a tela precisa entregar.

| Aba / entrega | Task do plano | Microprocessos que ela atende | Saída principal esperada |
|---|---|---|---|
| **A pagar** | 3 | `12.3` contas a pagar · `15.6` geração do título a pagar | Título a pagar e custo |
| **A receber** | 3 | `12.1` contas a receber · `12.2` régua de cobrança · `12.6` inadimplência · `10.4` emissão da fatura | Fatura e título a receber |
| **Conciliação** | 4 | `12.4` conciliação bancária · `13.2` conciliação contábil | Baixa e caixa conciliado |
| **DRE** | 5 | `2.3` apuração da DRE gerencial · `13.4` balancete e balanço | DRE gerencial |
| **Painel** | 6 | `12.5` fluxo de caixa · `2.5` forecast e previsibilidade | Caixa e previsibilidade |
| **Lançamentos** | 7 | `13.1` lançamentos contábeis | Escrituração |
| **Orçamento por centro de custo** | 8–9 | **`2.1` orçamento por centro** · `2.2` rateio de custos fixos · `15.2` aprovação orçamentária | Orçado por centro |
| **Metas** | 10–11 | `1.2` definição de metas e budget | Metas e budget |
| **Contas** ✅ | fase 5, Task 8 · **fase Contas (setor 12), 16–20/09** | `12.1` contas a receber · `12.3` contas a pagar · `12.4` conciliação bancária · `12.5` fluxo de caixa | Onde o dinheiro está — tela única de seis blocos que absorveu "Pendências"; o LED `emDesenvolvimento` da nav foi apagado em 20/09 (medido) |
| **Análises** ✅ | fase 5, Tasks 15–16 | `2.5` forecast e previsibilidade · `2.6` análise orçado x realizado · `2.4` rentabilidade por contrato (só o rótulo, calculado por setor — medido 15/09) | Tendência na janela de 3/6/12 meses |
| **Hierarquia** ✅ | fase 2B, publicada · **fase Hierarquia (verbos `ver_<modulo>`), 22-23/09** | `14.2` cadastro e cargo · `3.1` **matriz de alçadas** (⚠️ por MÓDULO desde 22/09 — ver nota) · `3.5` controle de acessos (idem) · `14.6` avaliação e desligamento | Alçadas e conformidade |
| **Consultor** | — (Edge Function no ar) | `1.5` análise de resultado mensal · `2.5` forecast | Leitura do resultado |

⚠️ **`2.1` chama-se "Orçamento por centro" no mapa e "Orçamento por centro de
custo" no plano — é o mesmo processo.** E `3.1` "matriz de alçadas" é
exatamente o motor de permissões que a fase 2B entregou: cargo com `permissoes`
e `escopo`. A fase que acabou não foi um desvio; entregou `3.1` e `3.5` do setor
3 — o setor segue parcial (`3.2`, `3.4` e `3.6` sem nada, `3.3` só trilha de
autoria; ver retrato medido em 15/09 abaixo).

⚠️ **`3.1` e `3.5` passaram a valer POR MÓDULO desde 22-23/09 (fase
Hierarquia).** O placar **não muda** — as duas já estavam ✅ desde a fase 2B, e
esta fase aprofunda o que já estava marcado, não cobre processo novo: a matriz
de alçadas e o controle de acessos, que antes recortavam só `transacoes` (por
escopo), passam a recortar TODOS os módulos operacionais (Vendas, Contratos,
Faturamento, Suporte, Contas, Orçamento, DRE/Análises, Comercial), cada um
atrás do próprio verbo `ver_<modulo>` (`app/src/lib/permissoes.ts`). Ver
`docs/ROADMAP-EMPRESA.md`, seção "Da fase Hierarquia".

---

## Os 17 setores, por grupo

> Estado de cada microprocesso medido em 15/09/2026 (HEAD `7879418`): ✅ coberto ·
> 🟡 parcial · 🟦 pronto sem publicar · ❌ não coberto · 🚫 fora por motivo.

### Grupo A — gestão (1–3)

- **1. Direção e estratégia** *(Diretoria)* → metas, política e decisões
  `1.1` planejamento estratégico ❌ (nada no código) · `1.2` metas e budget ✅ · `1.3` política comercial e preço 🟡 (falta tabela de preço por item) · `1.4` aprovação de exceções 🟡 (só exceção comercial: desconto e contrato) · `1.5` análise de resultado mensal ✅ · `1.6` decisão de investimento 🟡 (valores digitados, sem vínculo com lançamentos)
- **2. Controladoria** *(gestão de resultado)* → DRE gerencial e forecast
  `2.1` orçamento por centro ✅ · `2.2` rateio de custos fixos ❌ (nenhuma regra de rateio no código) · `2.3` apuração da DRE gerencial ✅ · `2.4` rentabilidade por contrato ❌ (só o rótulo; o cálculo é por setor, não por contrato) · `2.5` forecast e previsibilidade 🟡 (só o mês corrente) · `2.6` análise orçado x realizado ✅
- **3. Governança e riscos** *(compliance)* → alçadas e conformidade
  `3.1` matriz de alçadas ✅ · `3.2` compliance e LGPD ❌ (nada no código) · `3.3` auditoria interna 🟡 (só trilha de autoria) · `3.4` gestão de riscos ❌ (nada no código) · `3.5` controle de acessos ✅ · `3.6` políticas e normas internas ❌ (nada no código)

### Grupo B — cadeia de valor (4–9)

- **4. Comercial** *(CRM e prospecção)* → proposta aprovada
  `4.1` captação de leads ✅ · `4.2` qualificação ✅ · `4.3` diagnóstico do cliente 🟡 (texto livre) · `4.4` montagem da solução 🟡 (texto livre) · `4.5` proposta e precificação 🟡 (só o valor estimado) · `4.6` negociação 🟡 (texto livre) · `4.7` registro de ganho ou perda ✅
- **5. Vendas** *(pedido e comissão)* → pedido de venda
  `5.1` emissão do pedido ✅ · `5.2` conferência da política ✅ · `5.3` aprovação de desconto ✅ · `5.4` condição comercial e prazo ✅ · `5.5` cadastro definitivo do cliente ✅ · `5.6` apuração de comissão ✅ · `5.7` handoff para operações ✅
- **6. Contratos** *(vigência e SLA)* → contrato e régua de cobrança
  `6.1` geração ✅ · `6.2` análise e aprovação ✅ · `6.3` assinatura eletrônica 🟡 (registro de assinatura sem provedor) · `6.4` vigência e SLA ✅ · `6.5` reajuste e aditivos ✅ · `6.6` plano de cobrança ✅ · `6.7` encerramento e rescisão ✅
- **7. Operações** *(projetos e OS)* → termo de aceite e horas
  `7.1` abertura da OS ✅ · `7.2` planejamento e escopo 🟡 (só data de início/fim) · `7.3` alocação da equipe ❌ (projeto sem membros) · `7.4` execução e apontamento 🟡 (apontamento em projeto só na 0064, não aplicada) · `7.5` controle de escopo (CR) ❌ (nada no código) · `7.6` entrega e homologação ❌ (nada no código) · `7.7` encerramento e margem 🟡 (saldo previsto digitado, sem custo real de horas)
- **8. Suporte** *(tickets e SLA)* → ticket resolvido e SLA
  `8.1` abertura do chamado 🟦 · `8.2` classificação e SLA 🟦 · `8.3` triagem e atribuição 🟦 · `8.4` atendimento nível 1 a 3 🟦 · `8.5` solução e homologação 🟦 · `8.6` consumo do pacote de horas 🟦 · `8.7` encerramento e CSAT ❌ (fase 2: CSAT exige portal ou e-mail para o cliente responder)
  - `8.1`–`8.6` — **prontas, sem publicar e sem aplicar** (migrations 0063/0064).
  - E-mail que vira chamado e notificação ao cliente — **NÃO COBERTO**: exige domínio verificado e provedor do dono (mesmo motivo do `10.6`).
- **9. Renovação e CS** *(retenção e expansão)* → aditivo ou registro de churn
  `9.1` monitoramento de uso ❌ · `9.2` health score ❌ · `9.3` alerta D-90 do vencimento 🟡 (`aviso_dias` acende "a vencer" na lista de contratos; falta fila com responsável e ação) · `9.4` diagnóstico de renovação ❌ · `9.5` proposta de renovação ❌ · `9.6` upsell e cross-sell ❌ · `9.7` aditivo ou churn ❌ (só indiretamente via aditivo `6.5` e encerramento com motivo `6.7`)

### Grupo C — financeiro e fiscal (10–13)

- **10. Faturamento** *(cobrança e recorrência)* → fatura e título a receber
  `10.1` identificação do evento ✅ · `10.2` apuração do período ✅ · `10.3` reajuste e pro rata ✅ · `10.4` emissão da fatura ✅ · `10.5` créditos e estornos ✅ · `10.6` envio ao cliente 🚫 (decisão do dono, fase Faturamento 07/09: enviar de verdade exige provedor de e-mail, domínio verificado — SPF/DKIM/DMARC —, fila de reenvio e um agendador que este sistema não tem; a fatura existe e ninguém a envia — quem manda é a pessoa, pelo canal que já usa)
- **11. Fiscal** *(tributos e NFS-e)* → NFS-e e tributos apurados
  `11.1` parametrização fiscal ✅ · `11.2` cálculo de tributos ✅ · `11.3` retenções na fonte ✅ · `11.4` emissão da NFS-e 🚫 (exige certificado digital e credencial de cada município) · `11.5` escrituração e apuração ❌ (apuração é por período e depende de `13.3`, fechamento mensal, que não existe) · `11.6` obrigações acessórias 🚫 (entrega a órgão público com layout, prazo e certificado próprios)
- **12. Financeiro** *(CR, CP e caixa)* → baixa e caixa conciliado
  `12.1` contas a receber ✅ (saldo real pelo livro `titulo_baixas`, baixa parcial e estorno — fase Contas, `0067`, em produção desde 17/09) · `12.2` régua de cobrança ❌ (fatura vencida não dispara lembrete, juros nem multa; exige agendador) · `12.3` contas a pagar ✅ (título a pagar com fornecedor e origem — `fornecedores` e `transacoes.fornecedor_id`, `0068`) · `12.4` conciliação bancária ✅ (extrato OFX 1.x/2.x e CSV lidos no navegador, dedup de `FITID` por índice único no banco, abrir/fechar conciliação sob o verbo `conciliar_banco` — `0068`) · `12.5` fluxo de caixa ✅ (posição de caixa, aging e projeção de 13 semanas apuradas no banco, mais cartão de crédito com fatura por ciclo fechado) · `12.6` tratativa de inadimplência 🟡 (só faixas de aging, sem renegociação/bloqueio/juros)
- **13. Contabilidade** *(escrituração)* → resultado contábil
  `13.1` lançamentos contábeis 🟡 (lançamentos gerenciais de caixa por categoria/setor, sem partidas dobradas) · `13.2` conciliação contábil ❌ (nada no código) · `13.3` fechamento mensal ❌ (nada no código) · `13.4` balancete e balanço ❌ (nada no código) · `13.5` provisões e depreciação ❌ (nada no código) · `13.6` obrigações societárias ❌ (nada no código)

### Grupo D — apoio (14–17)

- **14. Pessoas e RH** *(custo e capacidade)* → custo-hora e capacidade
  `14.1` recrutamento e admissão 🟡 (só a criação do login do funcionário) · `14.2` cadastro e cargo ✅ · `14.3` custo-hora e encargos ❌ (nada no código) · `14.4` alocação e capacidade ❌ (nada no código) · `14.5` folha e benefícios ❌ (nada no código) · `14.6` avaliação e desligamento 🟡 (só desligar/religar/remover, sem avaliação de desempenho)
- **15. Compras** *(suprimentos)* → título a pagar e custo
  `15.1` requisição de compra ❌ · `15.2` aprovação orçamentária ❌ · `15.3` cotação e seleção ❌ · `15.4` pedido ao fornecedor ❌ · `15.5` recebimento e conferência ❌ · `15.6` geração do título a pagar ❌ (nada no código, os seis)
- **16. TI e infraestrutura** *(ambiente e ativos)* → ambiente estável e seguro
  `16.1` gestão de ambientes 🚫 · `16.2` provisionamento SaaS 🚫 · `16.3` licenças de terceiros 🚫 · `16.4` backup e continuidade 🚫 · `16.5` segurança da informação 🚫 · `16.6` gestão de ativos 🚫 (fora de escopo por decisão do dono, os seis)
- **17. Jurídico** *(contratos e risco)* → contrato seguro e conforme
  `17.1` minutas e cláusulas padrão 🚫 · `17.2` análise de contratos 🚫 · `17.3` aditivos e rescisões 🚫 · `17.4` cobrança judicial 🚫 · `17.5` contencioso 🚫 · `17.6` adequação à LGPD 🚫 (fora de escopo por decisão do dono, os seis)

---

## O que o mapa mostra que o Volt NÃO cobre — e por que registrar isso ajuda

⚠️ **Este parágrafo estava DESATUALIZADO até 04/09** — escrito em 22/08 e
envelhecido por três fases. Ele afirmava que *"os setores 4 a 9 não têm nada"*,
o que faria quem lesse hoje concluir que Comercial e Vendas não existem. **Toda
frase de cobertura neste arquivo tem data e é conferida contra o código antes de
ser repetida numa demonstração** — é a mesma lição do aviso sobre o setor 12,
logo abaixo, que já tinha acontecido uma vez neste mesmo arquivo.

**Retrato em 15/09/2026**, medido no código (dado + operação + tela), HEAD `7879418`:

| Setor | Cobertura | O que existe |
|---|---|---|
| **1** Direção e estratégia | 🟡 2 de 6 cobertos, 3 parciais, 1 não coberto | metas e budget, análise de resultado mensal; parcial em política de preço, exceções e investimento |
| **2** Controladoria | 🟡 3 de 6 cobertos, 1 parcial, 2 não cobertos | orçamento por centro, DRE gerencial, orçado × realizado; sem rateio (`2.2`) e sem rentabilidade por contrato de verdade (`2.4`, só rótulo) |
| **3** Governança | 🟡 2 de 6 cobertos, 1 parcial, 3 não cobertos | matriz de alçadas e controle de acessos; sem LGPD, riscos e políticas internas |
| **4** Comercial | 🟡 3 de 7 cobertos, 4 parciais | clientes e funil de oportunidades (lead → qualificado → ganho/perdido, `0052`); diagnóstico, solução, proposta e negociação ainda em texto livre |
| **5** Vendas | ✅ 7 de 7 cobertos | os sete microprocessos, fases 1 e 2 (`0053`–`0055`) |
| **6** Contratos | 🟡 6 de 7 cobertos, 1 parcial | geração, análise/aprovação, vigência/SLA, aditivos, plano de cobrança e encerramento (`0056`–`0058`); assinatura (`6.3`) é registro sem provedor |
| **7** Operações | 🟡 1 de 7 coberto, 3 parciais, 3 não cobertos | abertura de projeto pelo handoff de vendas (`0051`); planejamento, apontamento e encerramento parciais; sem equipe, CR nem termo de aceite |
| **8** Suporte | 🟡 6 de 7 cobertos, 1 não coberto | chamado, SLA, triagem, atendimento, solução/homologação e pacote de horas (`0063`/`0064`) — **em produção desde 15/09** (re-medido em 21/09 no banco: 15 chamados e 71 interações); `8.7` CSAT fica para a fase 2 |
| **9** Renovação e CS | 🟡 1 de 7 parcial, 6 não cobertos | só o aviso de vencimento a 90 dias (`9.3`); sem monitoramento, health score, diagnóstico, proposta, upsell ou registro de churn |
| **10** Faturamento | ✅ 5 de 5 cobertos (`10.6` fora) | fatura, título a receber, pro rata, void e nota de crédito (`0059`/`0060`) — **em produção desde 07/09**; `10.6` (envio) fora por decisão do dono |
| **11** Fiscal | 🟡 3 de 4 cobertos (`11.4`/`11.6` fora), 1 não coberto | parametrização, cálculo de tributos e retenções na fonte (`0061`/`0062`) — **em produção desde 14/09**; `11.5` depende do fechamento mensal, que não existe |
| **12** Financeiro | 🟡 **4 de 6 cobertos, 1 parcial, 1 não coberto** (re-medido em 20/09) | contas a receber e a pagar pelo saldo real, conciliação contra extrato OFX/CSV e fluxo de caixa com projeção de 13 semanas (`0066`/`0067`/`0068`, **em produção desde 17–18/09**); inadimplência só com faixas de aging; sem régua de cobrança |
| **13** Contabilidade | ❌ 1 de 6 parcial, 5 não cobertos | só lançamentos gerenciais de caixa, sem partidas dobradas; sem conciliação, fechamento, balancete, provisões ou obrigações societárias |
| **14** Pessoas e RH | 🟡 1 de 6 coberto, 2 parciais, 3 não cobertos | cadastro e cargo; recrutamento e desligamento parciais; sem custo-hora, capacidade nem folha |
| **15** Compras | ❌ 0 de 6 cobertos | nada — sem requisição, cotação, pedido ao fornecedor ou título a pagar |
| **16** TI e infraestrutura | 🚫 fora de escopo | fora de escopo por decisão do dono |
| **17** Jurídico | 🚫 fora de escopo | fora de escopo por decisão do dono |

**Placar (15/09/2026, com os setores 12 e 8 re-medidos em 20 e 21/09):** dos 108
microprocessos — **43 cobertos, 18 parciais**, 32 não cobertos, 15 fora por
motivo. Cobertura sobre os 93 microprocessos que valem (108 − 15 fora): **43 de
93 = 46%**. Por setor, pelo critério medido (completo = todos os microprocessos
que valem estão cobertos): **2 completos** (5 Vendas, 10 Faturamento),
**12 parciais** (1, 2, 3, 4, 6, 7, 8, 9, 11, 12, 13, 14), **1 zerado** (15
Compras), **2 fora de escopo** (16 TI, 17 Jurídico) — soma 17 setores.

⚠️ **As linhas re-medidas depois de 15/09 são a do setor 12 (20/09) e a do setor 8 (21/09, o Suporte estava marcado como "sem publicar" e já estava em produção desde 15/09)** (fecho da fase
Contas: `12.3` e `12.4` saíram de 🟡 para ✅, daí +2 cobertos e −2 parciais).
As demais linhas continuam com a medição de 15/09, HEAD `7879418` — **o setor
12 continua parcial**, porque `12.2` e o miolo do `12.6` seguem sem produtor.

**A ordem da fila** (decisão do dono em 03/09): ~~Contratos~~ → ~~Faturamento~~ →
~~Fiscal~~ → Suporte — implementado (fase 1), sem publicar → Renovação e CS.
**Ordem combinada com o dono em 15/09, depois de Renovação e CS:** terminar os
setores zerados → completar os parciais → escalabilidade. **Antes de tudo
isso, três itens de segurança:** plano Pro do Supabase, paginação, publicar o
Suporte.

⚠️ **A regra que gerou este aviso continua valendo:** implementado não é o mesmo
que no ar, e este arquivo é lido em demonstração. Confira antes de repetir.

**Isto não é uma lacuna a corrigir — é o recorte do produto.** Registrar serve
para dois momentos concretos:

1. **Na demonstração**, não prometer o que não existe. O mapa é da consultoria e
   o cliente reconhece a numeração; apontar "cobrimos o 12 inteiro e o 2 em boa
   parte" é mais forte que deixá-lo descobrir sozinho que o 4 não está lá.
2. **Ao priorizar depois da demo**, a pergunta deixa de ser "que tela falta?" e
   passa a ser "que microprocesso o cliente executa hoje na mão?".

⚠️ **A frase "cobrimos o 12 inteiro" ENVELHECEU — escrita antes de medir
(23/08), corrigida em 20/09 (fecho da fase Contas).**

🔴 **O que mudou desde 23/08, e por quê.** O alerta de 23/08 dizia que, do
setor 12, `12.1`/`12.3`/`12.6` não tinham produtor porque *"nada grava
`efetivada: false`"*, que `12.4` era baixa manual sem extrato
(`ConferenciaPage.tsx`) e que **só `12.5` rodava de verdade**. Isso deixou de
ser verdade em **duas** datas:

1. **07/09**, com a fase Faturamento no ar: `10.4` emissão da fatura passou a
   gravar título a receber pendente, e a partir daí `12.1` tem produtor de
   verdade — foi o que a **linha 84** deste mesmo arquivo já registrava (`12.1`
   ✅) enquanto este bloco seguia dizendo o contrário. O bloco ficou **treze
   dias contradizendo a tabela dele mesmo**; fica aqui como registro de que
   retrato datado precisa de data e de revisão, não de apagamento silencioso.
2. **17–18/09**, com a fase **Contas** aplicada em produção (migrations `0066`,
   `0067` e `0068`) e publicada em `origin/master`. A tela `/empresa/contas`
   absorveu a antiga "Pendências" e `ConferenciaPage.tsx` deixou de ser a
   fronteira do `12.4`.

**O retrato de 20/09, com a fase Contas EM PRODUÇÃO** (as três migrations
aplicadas — não é mais promessa, é o que está no ar):

| Microprocesso | Estado | O que existe de verdade |
|---|---|---|
| `12.1` contas a receber | ✅ | título a receber pelo **saldo real** (`valor − Σ principal − Σ desconto`, livro `titulo_baixas`), baixa parcial, estorno de baixa e a view `titulos_em_aberto` |
| `12.2` régua de cobrança | ❌ | fora desta fase — sem agendador, lembrete automático não existe |
| `12.3` contas a pagar | ✅ | título a pagar com **fornecedor** (tabela própria, `0068`) e origem, pelo mesmo livro de baixas |
| `12.4` conciliação bancária | ✅ | importação de extrato **OFX (1.x SGML e 2.x XML) e CSV**, dedup por `FITID` com índice único no banco, conciliação com abrir/fechar sob o verbo `conciliar_banco` |
| `12.5` fluxo de caixa | ✅ | posição de caixa, aging e **projeção de 13 semanas** apuradas no banco (`posicao_de_caixa`, `titulos_por_faixa`, `projecao_de_caixa`), mais cartão de crédito com fatura por ciclo fechado |
| `12.6` tratativa de inadimplência | 🟡 | só faixas de aging — sem renegociação, bloqueio ou juros automáticos; fora desta fase |

⚠️ **O que a fase Contas NÃO entregou, e por isso o setor 12 continua
parcial:** `12.2` inteiro e o miolo do `12.6`. Os dois dependem de agendador,
que este sistema não tem (mesma família da dívida **236** e do `10.6`).
A frase honesta para demonstração passou a ser: *"o 12 na operação — receber,
pagar, conciliar contra extrato e projetar caixa; a régua de cobrança
automática e a tratativa de inadimplência ainda não."*

### Divergências corrigidas em 15/09

A auditoria de 15/09/2026 (HEAD `7879418`) conferiu cada microprocesso contra
tabela, operação e tela, com arquivo:linha. As nove divergências abaixo estão
**corrigidas neste arquivo** — os setores e o retrato acima já refletem o lado
direito de cada linha:

- **`2.2` rateio** — o mapa dizia que o rateio de custos fixos existia (linha do
  Orçamento e o antigo placar "metas, orçamento por centro, rateio") → o
  código mostra que não há regra de rateio nenhuma; as ocorrências de "rateio"
  no código são de parcelas de pedido, comissão e retenção por setor.
- **Rótulo `2.4`** — o mapa dizia que as Análises atendiam `2.4` rentabilidade
  por contrato, como "proxy declarado" → o código mostra que é só o RÓTULO
  `2.4` sobre resultado/gasto por SETOR; nada é calculado por contrato.
- **Fiscal "sem publicar"** — o mapa dizia que a fase Fiscal estava
  implementada, mas sem publicar e sem aplicar (08/09) → o código mostra que
  `0061`/`0062` já estão aplicadas e publicadas, em produção desde 14/09.
- **Governança "completo"** — o mapa dizia que o setor 3 estava completo → o
  código mostra só `3.1` e `3.5` cobertos; `3.2`, `3.4` e `3.6` sem nada, `3.3`
  só com trilha de autoria.
- **Comercial "completo"** — o mapa dizia que o setor 4 estava completo → a
  própria migration `0052` declara `4.3`/`4.4`/`4.6` só em texto livre e `4.5`
  só com o valor estimado.
- **Contratos "completo" com `6.3` sem provedor** — o mapa dizia que o setor 6
  estava completo → o código mostra que `6.3` é registro de assinatura SEM
  PROVEDOR, não assinatura eletrônica de fato.
- **`9.3` com recorte existente** — o mapa dizia o setor 9 inteiramente zerado
  → o código mostra um recorte em `9.3`: `contratos.aviso_dias` (padrão 90)
  acende o estado "a vencer" na lista de contratos.
- **DRE → `13.4` e Conciliação → `13.2`** — o mapa dizia que a aba DRE atendia
  `13.4` e a aba Conciliação atendia `13.2` (com o setor 13 parcial via
  `13.1`) → o código mostra que não há nada de `13.2` nem `13.4`, e `13.1` são
  lançamentos gerenciais sem partidas dobradas.
- **Aba Contas ✅ × nav em desenvolvimento** — o mapa marcava a aba Contas como
  ✅ (atendendo `12.4`/`12.5`) → o código mostra que a aba Contas está marcada
  `emDesenvolvimento` na navegação (`itensDeNavegacao.ts:89`).
  ⚠️ **Fechada em 20/09:** o LED `emDesenvolvimento` foi apagado no fecho da
  fase Contas (commit `86d81d1`), depois de o defeito que o justificava — a
  linha rápida de Lançamentos sem seletor de conta — ser consertado. A aba
  agora atende `12.1`, `12.3`, `12.4` e `12.5`; a linha da tabela lá em cima
  já reflete isso.

---

## Como usar isto ao construir uma aba

1. Leia os microprocessos da linha da aba na tabela acima.
2. **Use o vocabulário deles nos rótulos da tela.** "Régua de cobrança" e "título
   a pagar" são termos que o cliente já usa; "pendências" e "saídas" não.
3. A coluna **"saída principal"** diz o que a tela precisa entregar. Se ao fim da
   interação o usuário não tem aquilo na mão, a aba não terminou.
4. Cite a numeração (`12.4`) no docblock da tela e no nome do teste — é a
   rastreabilidade que o diagrama existe para dar.
