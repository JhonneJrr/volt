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
| **Contas** ✅ | fase 5, Task 8 | `12.4` conciliação bancária · `12.5` fluxo de caixa | Onde o dinheiro está |
| **Análises** ✅ | fase 5, Tasks 15–16 | `2.5` forecast e previsibilidade · `2.6` análise orçado x realizado · `2.4` rentabilidade por contrato (proxy declarado) | Tendência na janela de 3/6/12 meses |
| **Hierarquia** ✅ | fase 2B, publicada | `14.2` cadastro e cargo · `3.1` **matriz de alçadas** · `3.5` controle de acessos · `14.6` avaliação e desligamento | Alçadas e conformidade |
| **Consultor** | — (Edge Function no ar) | `1.5` análise de resultado mensal · `2.5` forecast | Leitura do resultado |

⚠️ **`2.1` chama-se "Orçamento por centro" no mapa e "Orçamento por centro de
custo" no plano — é o mesmo processo.** E `3.1` "matriz de alçadas" é
exatamente o motor de permissões que a fase 2B entregou: cargo com `permissoes`
e `escopo`. A fase que acabou não foi um desvio; foi o setor 3 inteiro.

---

## Os 17 setores, por grupo

### Grupo A — gestão (1–3)

- **1. Direção e estratégia** *(Diretoria)* → metas, política e decisões
  `1.1` planejamento estratégico · `1.2` metas e budget · `1.3` política comercial e preço · `1.4` aprovação de exceções · `1.5` análise de resultado mensal · `1.6` decisão de investimento
- **2. Controladoria** *(gestão de resultado)* → DRE gerencial e forecast
  `2.1` orçamento por centro · `2.2` rateio de custos fixos · `2.3` apuração da DRE gerencial · `2.4` rentabilidade por contrato · `2.5` forecast e previsibilidade · `2.6` análise orçado x realizado
- **3. Governança e riscos** *(compliance)* → alçadas e conformidade
  `3.1` matriz de alçadas · `3.2` compliance e LGPD · `3.3` auditoria interna · `3.4` gestão de riscos · `3.5` controle de acessos · `3.6` políticas e normas internas

### Grupo B — cadeia de valor (4–9)

- **4. Comercial** *(CRM e prospecção)* → proposta aprovada
  `4.1` captação de leads · `4.2` qualificação · `4.3` diagnóstico do cliente · `4.4` montagem da solução · `4.5` proposta e precificação · `4.6` negociação · `4.7` registro de ganho ou perda
- **5. Vendas** *(pedido e comissão)* → pedido de venda
  `5.1` emissão do pedido · `5.2` conferência da política · `5.3` aprovação de desconto · `5.4` condição comercial e prazo · `5.5` cadastro definitivo do cliente · `5.6` apuração de comissão · `5.7` handoff para operações
- **6. Contratos** *(vigência e SLA)* → contrato e régua de cobrança
  `6.1` geração · `6.2` análise e aprovação · `6.3` assinatura eletrônica · `6.4` vigência e SLA · `6.5` reajuste e aditivos · `6.6` plano de cobrança · `6.7` encerramento e rescisão
- **7. Operações** *(projetos e OS)* → termo de aceite e horas
  `7.1` abertura da OS · `7.2` planejamento e escopo · `7.3` alocação da equipe · `7.4` execução e apontamento · `7.5` controle de escopo (CR) · `7.6` entrega e homologação · `7.7` encerramento e margem
- **8. Suporte** *(tickets e SLA)* → ticket resolvido e SLA
  `8.1` abertura do chamado · `8.2` classificação e SLA · `8.3` triagem e atribuição · `8.4` atendimento nível 1 a 3 · `8.5` solução e homologação · `8.6` consumo do pacote de horas · `8.7` encerramento e CSAT
  - `8.1` abertura, `8.2` classificação e SLA, `8.3` triagem e atribuição, `8.4` atendimento N1–N3, `8.5` solução e homologação, `8.6` consumo do pacote de horas — **cobertos pela fase Suporte 1 (migrations 0063/0064)**.
  - `8.7` encerramento e CSAT — **fase 2** (o CSAT é respondido pelo cliente; sem portal nem e-mail, não há quem responda).
  - E-mail que vira chamado e notificação ao cliente — **NÃO COBERTO**: exige domínio verificado e provedor do dono (mesmo motivo do `10.6`).
- **9. Renovação e CS** *(retenção e expansão)* → aditivo ou registro de churn
  `9.1` monitoramento de uso · `9.2` health score · `9.3` alerta D-90 do vencimento · `9.4` diagnóstico de renovação · `9.5` proposta de renovação · `9.6` upsell e cross-sell · `9.7` aditivo ou churn

### Grupo C — financeiro e fiscal (10–13)

- **10. Faturamento** *(cobrança e recorrência)* → fatura e título a receber
  `10.1` identificação do evento ✅ · `10.2` apuração do período ✅ · `10.3` reajuste e pro rata ✅ · `10.4` emissão da fatura ✅ · `10.5` créditos e estornos ✅ · `10.6` envio ao cliente — **NÃO COBERTO** (decisão do dono, fase Faturamento 07/09): enviar de verdade exige provedor de e-mail, domínio verificado (SPF/DKIM/DMARC), fila de reenvio e um agendador que este sistema não tem; a fatura existe e ninguém a envia — quem manda é a pessoa, pelo canal que já usa
- **11. Fiscal** *(tributos e NFS-e)* → NFS-e e tributos apurados
  `11.1` parametrização fiscal ✅ · `11.2` cálculo de tributos ✅ · `11.3` retenções na fonte ✅ · `11.4` emissão da NFS-e — **NÃO COBERTO** (fase Fiscal, 08/09): exige certificado digital e credencial de cada município · `11.5` escrituração e apuração — **NÃO COBERTO**: apuração é por período e depende de `13.3` (fechamento mensal), que não existe · `11.6` obrigações acessórias — **NÃO COBERTO**: entrega a órgão público com layout, prazo e certificado próprios
- **12. Financeiro** *(CR, CP e caixa)* → baixa e caixa conciliado
  `12.1` contas a receber · `12.2` régua de cobrança · `12.3` contas a pagar · `12.4` conciliação bancária · `12.5` fluxo de caixa · `12.6` tratativa de inadimplência
- **13. Contabilidade** *(escrituração)* → resultado contábil
  `13.1` lançamentos contábeis · `13.2` conciliação contábil · `13.3` fechamento mensal · `13.4` balancete e balanço · `13.5` provisões e depreciação · `13.6` obrigações societárias

### Grupo D — apoio (14–17)

- **14. Pessoas e RH** *(custo e capacidade)* → custo-hora e capacidade
  `14.1` recrutamento e admissão · `14.2` cadastro e cargo · `14.3` custo-hora e encargos · `14.4` alocação e capacidade · `14.5` folha e benefícios · `14.6` avaliação e desligamento
- **15. Compras** *(suprimentos)* → título a pagar e custo
  `15.1` requisição de compra · `15.2` aprovação orçamentária · `15.3` cotação e seleção · `15.4` pedido ao fornecedor · `15.5` recebimento e conferência · `15.6` geração do título a pagar
- **16. TI e infraestrutura** *(ambiente e ativos)* → ambiente estável e seguro
  `16.1` gestão de ambientes · `16.2` provisionamento SaaS · `16.3` licenças de terceiros · `16.4` backup e continuidade · `16.5` segurança da informação · `16.6` gestão de ativos
- **17. Jurídico** *(contratos e risco)* → contrato seguro e conforme
  `17.1` minutas e cláusulas padrão · `17.2` análise de contratos · `17.3` aditivos e rescisões · `17.4` cobrança judicial · `17.5` contencioso · `17.6` adequação à LGPD

---

## O que o mapa mostra que o Volt NÃO cobre — e por que registrar isso ajuda

⚠️ **Este parágrafo estava DESATUALIZADO até 04/09** — escrito em 22/08 e
envelhecido por três fases. Ele afirmava que *"os setores 4 a 9 não têm nada"*,
o que faria quem lesse hoje concluir que Comercial e Vendas não existem. **Toda
frase de cobertura neste arquivo tem data e é conferida contra o código antes de
ser repetida numa demonstração** — é a mesma lição do aviso sobre o setor 12,
logo abaixo, que já tinha acontecido uma vez neste mesmo arquivo.

**Retrato em 07/09/2026**, medido contra as migrations e as abas no ar:

| Setor | Cobertura | O que existe |
|---|---|---|
| **3** Governança | ✅ completo | matriz de alçadas (`3.1`), controle de acessos (`3.5`), cargo (`14.2`) |
| **4** Comercial | ✅ completo | clientes e funil de oportunidades (`0052`) |
| **5** Vendas | ✅ completo | os sete microprocessos, fases 1 e 2 (`0053`–`0055`) |
| **12** Financeiro | 🟡 leia o aviso abaixo | a frase "o 12 inteiro" já envelheceu uma vez — não repita sem conferir |
| **1** e **2** Estratégia e planejamento | 🟡 parcial | metas, orçamento por centro, rateio, DRE, análises |
| **7** Operações | 🟡 parcial | projetos (`0051`) e a abertura da OS pelo handoff de vendas (`5.7` → `7.1`) |
| **13** Contabilidade | 🟡 parcial | lançamentos (`13.1`) |
| **14** Pessoas | 🟡 parcial | só cadastro e cargo (`14.2`) |
| **6** Contratos | ✅ completo | os sete microprocessos, fases 1 e 2 (`0056`–`0058`) — **em produção desde 06/09** |
| **10** Faturamento | ✅ `10.1`–`10.5` | fatura, título a receber, pro rata, void e nota de crédito (`0059`/`0060`) — **em produção desde 07/09**; `10.6` (envio) fora por decisão do dono |
| **11** Fiscal | 🟡 `11.1`–`11.3` | parametrização, cálculo de tributos e retenções na fonte (`0061`/`0062`) — **IMPLEMENTADA, sem publicar e sem aplicar** (08/09); `11.4`–`11.6` fora, motivos na lista de setores acima |
| **8** Suporte | 🟨 parcial (`8.1`–`8.6`; `8.7` na fase 2) | chamado, SLA em horas úteis, apontamento e pacote de horas (`0063`/`0064`) — **IMPLEMENTADA, sem publicar e sem aplicar** (14/09); e-mail de entrada fora, mesmo motivo do `10.6` |
| **9, 15** | ⬜ zerados | Renovação e CS, Compras |
| **16, 17** | ⛔ fora de escopo | TI e Jurídico, por decisão do dono |

**Placar:** 5 completos, 8 parciais, 2 zerados, 2 fora — dos 15 que valem, **13 já têm alguma coisa**. **A ordem da
fila** (decisão do dono em 03/09): ~~Contratos~~ → ~~Faturamento~~ → ~~Fiscal~~ →
~~Suporte~~ → Renovação e CS.

⚠️ **A regra que gerou este aviso continua valendo:** implementado não é o mesmo
que no ar, e este arquivo é lido em demonstração. Confira antes de repetir.

**Isto não é uma lacuna a corrigir — é o recorte do produto.** Registrar serve
para dois momentos concretos:

1. **Na demonstração**, não prometer o que não existe. O mapa é da consultoria e
   o cliente reconhece a numeração; apontar "cobrimos o 12 inteiro e o 2 em boa
   parte" é mais forte que deixá-lo descobrir sozinho que o 4 não está lá.
2. **Ao priorizar depois da demo**, a pergunta deixa de ser "que tela falta?" e
   passa a ser "que microprocesso o cliente executa hoje na mão?".

⚠️ **A frase "cobrimos o 12 inteiro" ENVELHECEU — corrigido na revisão da
Task 12 (23/08), CRÍTICO.** Ela foi escrita antes de medir. A Dívida 19
(`docs/ROADMAP-EMPRESA.md`) prova que, do setor 12, `12.1`/`12.3`/`12.6` não
têm produtor (nada grava `efetivada: false`), `12.2` (régua de cobrança) não
existe, e `12.4` é declaradamente reduzida (`ConferenciaPage.tsx`: baixa
manual, sem comparar contra extrato). **Só `12.5` (fluxo de caixa) roda de
verdade** — e mesmo ele com os cartões "a pagar"/"a receber" zerados no
Painel. A frase certa, e a que `docs/ROTEIRO-DEMO-2508.md` usa: "o 12 na
leitura: caixa e conferência manual, com apuração pela DRE (`2.3`) — o
ciclo de contas a pagar e receber ainda depende de um passo de faturamento
que está no roadmap."

---

## Como usar isto ao construir uma aba

1. Leia os microprocessos da linha da aba na tabela acima.
2. **Use o vocabulário deles nos rótulos da tela.** "Régua de cobrança" e "título
   a pagar" são termos que o cliente já usa; "pendências" e "saídas" não.
3. A coluna **"saída principal"** diz o que a tela precisa entregar. Se ao fim da
   interação o usuário não tem aquilo na mão, a aba não terminou.
4. Cite a numeração (`12.4`) no docblock da tela e no nome do teste — é a
   rastreabilidade que o diagrama existe para dar.
