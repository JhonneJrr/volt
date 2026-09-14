# Suporte fase 1 — chamado, SLA em horas úteis, apontamento único e pacote de horas

> **Setor 8 do `docs/MAPA-DE-PROCESSOS.md`** — *Suporte (tickets e SLA) → ticket
> resolvido e SLA*.
> **Escopo desta fase: `8.1` abertura · `8.2` classificação e SLA · `8.3` triagem e
> atribuição · `8.4` atendimento N1–N3 · `8.5` solução e homologação · `8.6` consumo
> do pacote de horas.**
> **Fase 2 (spec própria, depois desta):** portal do cliente e `8.7` encerramento e
> CSAT. **E-mail de entrada: NÃO COBERTO**, pelo mesmo motivo do `10.6` (§1.3).
>
> **Base:** branch `worktree-suporte`, nascida de `worktree-empresa-polimento` @
> `81aaae4`. **A Fiscal (`0061`/`0062`) foi aplicada em produção e publicada em
> 14/09.** As migrations desta fase são o par **`0063`** (verbos) + **`0064`**
> (schema).
> **Data:** 14/09/2026. **Revisão 2:** 22 achados da auditoria externa dupla
> (Codex + Gemini, 14/09), todos conferidos contra o arquivo e o código antes de
> entrar — lista no fim (§17).

---

## Sumário

| § | Assunto |
|---|---|
| 1 | Escopo — as decisões do dono, e o que ficou fora |
| 2 | 🔴 A pesquisa de mercado, com fonte — é ela que decide o desenho |
| 3 | Arquitetura — as quatro perguntas que ela responde |
| 4 | Schema — o par `0063` + `0064`, tabela a tabela |
| 5 | `8.1`–`8.5` O ciclo do chamado |
| 6 | `8.2` O relógio do SLA |
| 7 | `8.6` Apontamento, pacote de horas e faturamento |
| 8 | Permissões, RLS e grants |
| 9 | UI |
| 10 | Verificação |
| 11 | Aplicação em produção |
| 12 | Riscos, em ordem de dano |
| 13 | Dívidas que a fase abre |
| 14 | Assumido, revisar |
| 15 | O que o dono não decidiu |
| 16 | Roteiro manual do dono, com condições de parada |
| 17 | Registro da auditoria de 14/09 |

---

## 1. Escopo

### 1.0 As decisões, na ordem em que foram tomadas (14/09)

**S1 — O Suporte vem agora, e cria a entidade ÚNICA de apontamento de horas.**
Pergunta ao dono: *Suporte ou Controladoria primeiro?* Resposta: *"busca na net a
melhor opção para o mercado"*. A pesquisa (§2.1) mostrou que os PSAs têm **uma**
entrada de tempo que aponta para chamado **ou** tarefa de projeto, e que a ordem
recomendada de implantação é *service desk + registro de tempo juntos, primeiro*.
**Consequência para a campanha Controladoria:** a fase A (`14.3` custo-hora) não
colide em domínio; a fase B (`7.4`) **encolhe** — o dado já existe, ela acrescenta o
lado de projeto e a tela de timesheet. ⚠️ Colide em **numeração de migration**
(dívida 242).

**S2 — Canais.** Pergunta: *por onde o chamado entra?* Resposta: *"pesquisa decide
(mercado)"*. O mínimo de mercado são três portas (§2.2): registro pelo atendente
com **origem**, portal do cliente, e e-mail. **Decisão do dono na sequência:**
e-mail **fora, declarado**; a fase se divide em duas (esta, e a do portal + CSAT).

**S3 — Abordagem A: Suporte ligado ao contrato** (escolhida pelo dono entre A, B e
C). Contatos do cliente, calendário de expediente, SLA por prioridade, fila,
apontamento abatendo a franquia, excedente virando evento de faturamento.

**S4 — Detalhes do modelo:** o dono respondeu *"ver o que tá de acordo com o mercado
atual"*. **Todo detalhe da §4 em diante foi fechado por pesquisa**, com a fonte ao
lado. O que a pesquisa não fecha está em §14 (assumido, revisar).

### 1.1 A régua

`CLAUDE.md`, ordem do dono de 06/09: **tudo segue o modelo de mercado atual**; se o
caminho de mercado for mais caro, ele é o escolhido, e o tamanho é declarado. **Nenhuma
justificativa desta spec fala de esforço de implementação.** Onde uma escolha ficou
menor que o mercado, o motivo é **ausência de recurso do dono** (conta, domínio,
estado de presença), e está escrito.

### 1.2 O tamanho, declarado

- **Duas migrations: `0063`** (os dois verbos, sozinhos) **e `0064`** (o schema).
- **Onze tabelas novas:** `cliente_contatos`, `suporte_configuracoes`,
  `calendarios_expediente`, `feriados`, `politicas_sla`, `politica_sla_metas`,
  `chamados`, `chamado_interacoes`, `apontamentos`, `contrato_fechamentos_horas`,
  `contrato_saldo_consumos`, e **uma de trilha**, `contrato_fechamento_eventos`.
- **Colunas novas:** cinco em `contratos`, uma em `cargos`.
- **Cerca de vinte funções**, e **quatro republicações** de funções vivas:
  `emitir_fatura`, `previa_de_fatura` e `cancelar_fatura` (a terceira vez de cada
  uma) e a RPC de aditivo da `0058` (§4.6).
- **Um gatilho** em `espacos` (seed de calendário e política para espaço novo).
- **Telas:** aba Suporte (fila), ficha do chamado, contatos na ficha do cliente,
  configuração de expediente e SLA, bloco de horas e fechamentos na ficha do
  contrato, horas a faturar na emissão.
- **É a maior fase do Volt Empresa em telas; em SQL, comparável à Fiscal.**

### 1.3 O que fica FORA, com motivo

| Fora | Motivo | Quando entra |
|---|---|---|
| **Portal do cliente** (login do contato) | Fase 2 — decisão do dono ao dividir | Spec da fase 2 |
| **`8.7` encerramento e CSAT** | O CSAT de mercado é respondido **pelo cliente**; sem portal nem e-mail, não há quem responda | Fase 2 |
| **E-mail que vira chamado** e **e-mail de notificação ao cliente** | Exige conta num provedor (ex.: Resend Inbound) e **domínio verificado do dono** — mesmo motivo do `10.6`. A técnica é simples (webhook → Edge Function); o recurso não existe | Quando o dono contratar domínio + provedor; destrava o `10.6` junto |
| **WhatsApp integrado** | Exige conta de API do WhatsApp Business do dono | Idem |
| **Atribuição automática (round-robin, por habilidade)** | Mercado tem, mas **exige presença online do atendente** (Freshdesk Omniroute só distribui para agente "Available") — o Volt não tem estado de presença. Fica a atribuição manual + "pegar o próximo da fila", que o mercado também oferece | Dívida 240 |
| **Base de conhecimento** | Nível 0 (autoatendimento) pressupõe o portal | Fase 2 ou depois |
| **Tela de timesheet e apontamento em projeto** | É a fase B da Controladoria (`7.4`); o **dado** nasce aqui | Controladoria fase B |

---

## 2. 🔴 A pesquisa de mercado

### 2.1 Apontamento: uma entidade, dois alvos

- **Autotask:** *"A time entry allows an Autotask resource to enter time against a
  Ticket or Task and to enter General or Regular time"* — campos `ticketID`,
  `taskID`, `resourceID`, `hoursWorked`.
  [TimeEntries](https://www.autotask.net/help/developerhelp/Content/APIs/REST/Entities/TimeEntriesEntity.htm)
- **Fator de consumo por papel:** contrato de horas a R$ 60 e engenheiro a R$ 120
  → fator 2, cada hora trabalhada abate duas do bloco.
  [ContractBlockHourFactors](https://www.autotask.net/help/Developerhelp/Content/APIs/REST/Entities/ContractBlockHourFactorsEntity.htm)
- **Trava:** *"A TimeEntry cannot be updated if it has been approved and posted"*;
  destravar é ato de administrador.
  [Why can't I edit time entries](https://psa.datto.com/help/Content/KB_Autotask/Other/KB360039194552.html)
- **Movidesk (referência brasileira):** apontamento no ticket alimenta o "contrato de
  horas"; barra de consumo com horas do pacote, acumuladas e excedentes.
  [Contrato de horas](https://atendimento.movidesk.com/kb/pt-br/article/24290/contrato-de-horas)
- **Ordem de implantação de PSA:** *"beginning with the service desk and time
  tracking, then building out billing automation and reporting"*.
  [Splashtop — PSA](https://www.splashtop.com/blog/professional-services-automation)

### 2.2 Canais

- **Movidesk:** portal do cliente, e-mail, WhatsApp/chat, formulário; ticket
  interno para comunicação entre agentes.
  [Canais de abertura](https://atendimento.movidesk.com/kb/pt-br/article/165010/canais-de-abertura)
- **Freshdesk:** e-mail, telefone, chat, portal; *"An agent can raise a ticket on
  behalf of the customer"*, com o campo **Source**.
  [Criar ticket pelo agente](https://support.freshdesk.com/en/support/solutions/articles/215419-creating-a-new-ticket-from-agent-portal-) ·
  [Canais](https://support.freshdesk.com/support/solutions/articles/229635-multi-channel-support)
- **Zendesk:** e-mail, Help Center, chat, telefone, API — todos viram ticket.
  [About channels](https://support.zendesk.com/hc/en-us/articles/4408824097050-About-Zendesk-channels)
- **Inbound e-mail no Supabase:** Resend Inbound → Edge Function é padrão em produção.
  [Discussão Supabase](https://github.com/orgs/supabase/discussions/40494)

### 2.3 SLA

- **Política = condições + metas por prioridade + métricas.** 🔴 **O modo (horas
  úteis ou corridas) é escolhido POR PRIORIDADE dentro da política** — *"You can also
  set hours of operation, whether in Business or Calendar hours, for each priority
  and policy"*; numa mesma meta nunca os dois. Em horas úteis o relógio pausa fora
  do expediente. (Correção da auditoria: a revisão 1 punha o modo na política
  inteira.)
  [Defining SLA policies](https://support.zendesk.com/hc/en-us/articles/4408829459866-Defining-SLA-policies) ·
  [How SLA policies work](https://support.zendesk.com/hc/en-us/articles/5600997516058-About-SLA-policies-and-how-they-work)
- **Primeira resposta:** *"only a public reply stops the clock"* — nota interna não.
- **Prioridades padrão:** baixa, normal, alta, urgente.

### 2.4 Ciclo de vida

- **Resolvido × encerrado:** resolvido reabre se o cliente responde; *"a ticket is
  closed automatically four days after it has been solved"* (ajustável de 1 h a 28
  dias); encerrado é somente leitura, e resposta nova abre **chamado de
  continuação**.
  [Ticket lifecycle](https://support.zendesk.com/hc/en-us/articles/8263915942938-About-the-ticket-lifecycle-and-ticket-statuses) ·
  [Solved × closed](https://support.zendesk.com/hc/en-us/articles/4408887712154-What-is-the-difference-between-a-solved-ticket-and-a-closed-ticket)
- **Níveis N1/N2/N3:** escalonamento com resumo do problema, passos já tomados e
  motivo.
  [L1, L2, L3](https://www.atlassystems.com/blog/l1-l2-l3-support)
- **Atribuição:** grupos com roteamento manual ou automático; o automático só para
  agentes disponíveis.
  [Freshdesk — grupos](https://support.freshdesk.com/support/solutions/articles/37604) ·
  [Round-robin](https://support.freshdesk.com/support/solutions/articles/221904-setting-up-round-robin-ticket-assignment)
- **Solicitante criado pelo agente:** o agente registra o chamado em nome do cliente
  e informa o solicitante na hora (Freshdesk, link acima).

### 2.5 Pacote de horas

- **Movidesk — definições:** horas contratuais; **excedentes** = consumidas −
  contratadas (> 0); **acumuladas** = contratadas − consumidas (> 0); o valor base é
  **fotografado no fechamento**; acumuladas só são consumidas **depois** do pacote do
  período.
  [Contrato de horas — definições](https://atendimento.movidesk.com/kb/pt-br/article/28771/contrato-de-horas)
- **Rollover — o mercado está DIVIDIDO, e a spec registra isso em vez de inventar
  consenso:** guias de MSP recomendam **não acumular** (*"rolling hours forward creates
  a liability that compounds every month"*) e **blocos pré-pagos com validade**
  (tipicamente 12 meses); guias de retainer aceitam **rollover com teto e prazo
  curtos**. O PSA RangerMSP trata rollover como **ajuste manual** na renovação.
  **Consequência de desenho:** a coluna aceita os três jeitos, e o **padrão é não
  acumular**.
  ⚠️ **Correção da auditoria de 14/09:** a revisão 1 atribuía "25% e 30–60 dias" à
  OneDesk; **a página não diz isso**. O número saiu desta spec.
  [OneDesk — block hours](https://onedesk.com/resource-center/msp-block-hours-billing/) ·
  [Guttmann — never include rollover](https://www.benguttmann.com/blog/please-never-include-rollover-hours-in-your-retainer-contract) ·
  [RangerMSP — rolling-over](https://www.rangermsp.com/wiki/Rolling-over_Hours)
- **Tempo sem contrato:** PSAs faturam o tempo de chamado sem contrato como **tempo e
  material** (horas × taxa).
  [Autotask — Contracts](https://www.autotask.net/help/Content/6_EO/TimeToMoney/TimeMoneyContracts.htm)

---

## 3. Arquitetura

**P1 — De quem é o chamado?** Do **cliente**, com um **contato** solicitante. O
contrato é **opcional**: chamado sem contrato vigente existe (cliente avulso), e o
apontamento faturável dele é **tempo e material** (§2.5) — horas × a
`valor_hora_avulsa` do espaço, faturado direto na emissão (§7.7), sem fechamento
de período.

**P2 — O que decide o prazo?** A **política de SLA** do contrato; sem ela, a padrão
do espaço. 🔴 **As metas das quatro prioridades, o modo de cada uma, o calendário e
os dias para encerrar são COPIADOS para o chamado na abertura** (`sla_snapshot`
jsonb). Editar a política depois **não** mexe em chamado aberto — o prazo é o que
foi prometido naquele dia. Os vencimentos são recalculados só em três eventos, e
**sempre a partir do snapshot**: mudança de prioridade, saída da pausa, reabertura.
⚠️ O **calendário** em si (feriados, janelas) é lido vivo: feriado cadastrado depois
vale para chamado aberto, que é o comportamento de "business hours" do mercado.

**P3 — Como sabe que estourou, sem agendador?** Na **leitura**. O prazo é uma
coluna; "estourado" é `now() > vence_em and cumprido_em is null`. Não há rotina que
marque nada. O **encerramento por decurso** também é de leitura: `status =
'resolvido' and resolvido_em + make_interval(days =>
(sla_snapshot->>'dias_para_encerrar')::int) < now()` é **encerrado de fato** (dias
corridos, como o Zendesk) para toda leitura e toda escrita (§5.4). 🔴 **A fila, os
filtros e a ficha leem `status_efetivo` da view `chamados_com_sla`, nunca a coluna
`status` crua** — senão o encerrado por decurso aparece em "resolvido".

**P4 — Como a hora vira dinheiro?** Dois caminhos, e o chamado decide qual:
- **Com contrato de pacote:** apontamento → **fechamento do período** (foto; só se
  refaz por reabertura com trilha) → o excedente aparece como **item faturável
  pendente** na emissão, e `emitir_fatura` o consome **na mesma transação** (§7.6).
- **Sem contrato:** apontamento faturável → **item de tempo e material** na emissão,
  consumido na mesma transação (§7.7).
- **Com contrato sem pacote** (`horas_franquia_periodo` nula): o apontamento **não
  é cobrado por hora** — o contrato cobra pelo plano de cobrança (`6.6`); a hora
  serve à Controladoria. É a leitura de mercado de contrato de valor fixo.

```
cliente ─< cliente_contatos
   │
   └─< chamados >── contratos ── politicas_sla ── calendarios_expediente ─< feriados
          │              │              └─< politica_sla_metas
          ├─< chamado_interacoes
          └─< apontamentos ──(abatem)──> contrato_fechamentos_horas ──> fatura_itens
                    │                           ├─< contrato_saldo_consumos
                    └──(tempo e material)────────┴─< contrato_fechamento_eventos ──> fatura_itens
```

---

## 4. Schema — o par `0063` + `0064`

### 4.0 Por que duas migrations

A lição de `0061` (`55P04`): valor novo de enum **não pode ser usado na mesma
transação** em que foi criado. Por isso:

- **`0063_verbos_suporte.sql`** — só dois `alter type public.permissao_cargo add
  value if not exists`: **`atender_chamados`** e **`gerir_suporte`**. Nada mais no
  arquivo (nem `comment on`), molde `0056`/`0059`/`0061`.
- **`0064_suporte.sql`** — todo o resto, numa transação.

### 4.1 Pré-voo (bloco 0 da `0064`)

Aborta com mensagem que ensina, se: os dois verbos não existem em `pg_enum`
(conferido por `pg_enum`, **nunca por cast**); a `0062` não está aplicada (marcador
`-- 0062 ` ausente em `emitir_fatura`); alguma tabela desta fase já existe.

### 4.2 Enums

| Enum | Valores |
|---|---|
| `origem_chamado` | `telefone`, `whatsapp`, `email`, `presencial`, `reuniao`, `interno` |
| `prioridade_chamado` | `baixa`, `normal`, `alta`, `urgente` |
| `nivel_atendimento` | `n1`, `n2`, `n3` |
| `status_chamado` | `novo`, `em_atendimento`, `aguardando_cliente`, `resolvido`, `encerrado`, `cancelado` |
| `tipo_interacao` | `resposta_publica`, `nota_interna`, `mudanca_status`, `escalonamento`, `atribuicao`, `mudanca_prioridade`, `reabertura`, `homologacao` |
| `modo_contagem_sla` | `horas_uteis`, `horas_corridas` |
| `evento_fechamento` | `fechado`, `reaberto` |

⚠️ **`homologado` não é status.** A homologação (`8.5`) é o **ato** de o cliente
confirmar a solução: nesta fase, o atendente registra a confirmação recebida por
fora (`homologado_em`, `homologado_por_contato_id`, `homologacao_via`); na fase 2 o
próprio contato confirma pelo portal. Status `encerrado` com `homologado_em` nulo é
**encerramento por decurso** — é o que o Zendesk faz, e é dado, não defeito.

### 4.3 `cliente_contatos`

| Coluna | Tipo | Regra |
|---|---|---|
| `id` | uuid pk | |
| `espaco_id` | uuid not null | |
| `cliente_id` | uuid not null | FK `(espaco_id, cliente_id)` → `clientes`, `on delete restrict` (índice único de apoio **antes** da FK — lição do `42830`) |
| `nome` | text not null | `check (length(trim(nome)) between 1 and 200)` |
| `email` | text | `check` de formato leve |
| `telefone` | text | |
| `cargo` | text | |
| `principal` | boolean not null default false | índice único parcial `(cliente_id) where principal and ativo` |
| `ativo` | boolean not null default true | inativar, **nunca apagar** quem já abriu chamado |
| `criado_em`, `criado_por` | | |

⚠️ **Não é tabela de usuário.** Na fase 2 ganha `usuario_id` nulável para o login
do portal. **Nenhum dado pessoal sensível** (CPF, nascimento) — por isso a RLS de
leitura acompanha a de `clientes`, sem tabela irmã.

**Duas portas de escrita (§8.3):** RLS direta com `gerir_clientes` (a ficha do
cliente) **e** a criação inline pela `abrir_chamado` com `atender_chamados` (§5.1) —
o agente cria o solicitante na hora, como no mercado (§2.4).

### 4.4 `suporte_configuracoes`

Uma linha por espaço: `espaco_id` pk, `valor_hora_avulsa numeric(12,2) check >= 0`
(nulo = tempo sem contrato **não é faturável** até o dono informar — a emissão
recusa com `22023` ensinando onde configurar), `atualizado_em`, `atualizado_por`.

### 4.5 `calendarios_expediente` e `feriados`

`calendarios_expediente`: `id`, `espaco_id`, `nome`, `fuso` (text, default
`'America/Sao_Paulo'`, validado contra `pg_timezone_names` na RPC — `check` não pode
consultar catálogo), `padrao` (boolean; único parcial por espaço), e **`janelas`
jsonb** — sete chaves (`dom`…`sab`), cada uma uma lista de pares
`["08:00","12:00"]`. `check` por função imutável
`janelas_de_expediente_validas(jsonb)`: horários `HH:MM`, início < fim, sem
sobreposição no mesmo dia, **ao menos uma janela na semana**.

`feriados`: `id`, `calendario_id` FK `on delete cascade`, `data` date, `descricao`,
**único `(calendario_id, data)`**. Feriado **suspende o dia inteiro**. Meio
expediente se representa com janela menor naquele dia da semana — não com feriado.

### 4.6 `politicas_sla` e `politica_sla_metas`

`politicas_sla`: `id`, `espaco_id`, `nome` not null, `calendario_id` FK,
`dias_para_encerrar` int `check between 1 and 28` default 4 (§2.4), `padrao` (único
parcial por espaço), `ativa`.

`politica_sla_metas`: pk `(politica_id, prioridade)`, **`modo`
(`modo_contagem_sla`) not null** (§2.3, por prioridade),
`primeira_resposta_min` int `check > 0`, `resolucao_min` int `check > 0`,
`check (resolucao_min >= primeira_resposta_min)`. **Toda política tem as quatro
prioridades** — garantido pela RPC de gravação, que recebe as quatro juntas.

### 4.7 Seed e espaço novo

**Na `0064`, para cada espaço existente,** e **pelo gatilho `after insert on
public.espacos`** para todo espaço criado depois: um calendário padrão seg–sex
08:00–12:00 e 13:00–18:00, `America/Sao_Paulo`, sem feriados; uma política padrão
com as metas de §14.1; a linha de `suporte_configuracoes` com `valor_hora_avulsa`
nulo. ⚠️ O gatilho é `security definer` com `search_path = ''` e roda **na mesma
transação** da criação do espaço — se falhar, o espaço não nasce, e isso é
intencional (espaço sem calendário quebraria a abertura do primeiro chamado).
⚠️ Feriados **não** são semeados: nacionais variam de ano e os municipais são do dono.

### 4.8 A migração de `contratos.sla_horas`

🔴 **`contratos.sla_horas` não se apaga nem se reescreve.** Para cada contrato com
`sla_horas` não nulo, a `0064` cria uma política:
- `nome = 'Contrato ' || coalesce(numero::text, 'sem número — ' || left(titulo, 60))`
  (`numero` é nulo em rascunho, `0057:110-116`);
- as quatro metas copiadas da padrão do espaço;
- **na prioridade `normal`:** `modo = 'horas_corridas'` (é o que o número significava
  quando foi registrado — a `0057` não conhecia calendário), `resolucao_min =
  sla_horas * 60` e `primeira_resposta_min = least(meta_padrao, sla_horas * 60)`,
  para nunca violar o `check (resolucao_min >= primeira_resposta_min)`.

`contratos.politica_sla_id` passa a apontar para ela. **Registrado em §14.4.**

### 4.9 Colunas novas em `contratos`, e os grants de coluna

| Coluna | Tipo | Regra |
|---|---|---|
| `politica_sla_id` | uuid | FK `(espaco_id, politica_sla_id)`; nulo = padrão do espaço |
| `horas_franquia_periodo` | numeric(8,2) | `check > 0`; **nulo = contrato sem pacote de horas** |
| `saldo_teto_percentual` | numeric(5,2) | `check between 0 and 100`; **0 = não acumula (padrão)** |
| `saldo_validade_periodos` | int | `check between 1 and 12`; obrigatório quando teto > 0 |
| `valor_hora_excedente` | numeric(12,2) | `check >= 0`; obrigatório quando há franquia |

`check` de coerência: franquia nula ⇒ teto, validade e valor nulos; franquia não
nula ⇒ teto e valor não nulos. O **período** é a `periodicidade` que o contrato já
tem; `unica` com franquia é **recusado** — pacote de horas é recorrente.

🔴 **A escrita de `contratos` é por lista de colunas** (`0057:1272-1291`: *"o erro é
SILENCIOSO NOS DOIS SENTIDOS"*). A `0064` **reconcede as duas listas inteiras**
(insert com as quinze de antes + as cinco novas = vinte; update com as quatorze +
cinco = dezenove), no molde `revoke` amplo → `grant` da lista, **depois** de qualquer
outro grant do arquivo. Asserção própria (§10.1).

🔴 **Aditivo de escopo (`6.5`) muda o pacote.** Contrato em vigor não se edita
direto; muda por aditivo (`0058`). A RPC de registrar aditivo da `0058` é
**republicada** com cinco parâmetros novos opcionais (as colunas acima), aplicados
só quando o tipo é `escopo`, **com vigência a partir do período seguinte ao último
fechado** — nunca reescrevendo fechamento. A constraint de `contrato_aditivos` ganha
cinco colunas de snapshot do pacote novo (trilha do que o aditivo mudou). **A `0058`
é imutável**; tudo é `alter table` e `create or replace` na `0064`, com as regras de
republicação de §7.8. ⚠️ **O plano confirma o nome e a assinatura exatos dessa RPC
contra `0058` antes de escrever** — a auditoria localizou a função e o `update` que
só mexe em `valor_periodo`/`data_fim`.

### 4.10 Coluna nova em `cargos`

`fator_consumo_horas numeric(4,2) not null default 1 check (fator_consumo_horas
between 0.1 and 10)`. Entra na lista de colunas graváveis de `cargos` com o verbo
`gerir_cargos` (mesmo molde de §4.9 se a escrita de `cargos` for por coluna — o plano
confere). Fonte: fator por papel do Autotask (§2.1).

### 4.11 `chamados`

| Coluna | Regra |
|---|---|
| `id`, `espaco_id` | |
| `numero` | int not null; **único `(espaco_id, numero)`**; a RPC calcula `max+1` e, em `23505`, **tenta de novo até 5 vezes** dentro de um bloco `exception` — o molde da `0057:114` ("colisão devolve `23505` e retenta — não conserte a corrida com lock"), trazido para dentro da RPC porque o chamado nasce por ela |
| `cliente_id` | not null, FK composta |
| `contato_id` | FK composta; **obrigatório** exceto `origem = 'interno'` |
| `contrato_id` | FK composta, nulável; contrato do mesmo cliente **em vigor na data de abertura** (§5.1, guarda de vigência) |
| `setor_id` | not null — a fila. Default: setor do contrato; sem contrato, informado |
| `titulo`, `descricao` | not null |
| `origem` | `origem_chamado` not null |
| `categoria` | text, livre (dívida 238) |
| `prioridade` | not null default `normal` |
| `nivel` | not null default `n1` |
| `status` | not null default `novo` |
| `responsavel_id` | uuid nulável (membro do espaço) |
| `politica_sla_id` | **referência** à política usada (trilha) — o prazo **não** a lê |
| `sla_snapshot` | jsonb not null: `{calendario_id, dias_para_encerrar, metas: {baixa: {modo, primeira_resposta_min, resolucao_min}, …}}` — §3 P2 |
| `primeira_resposta_vence_em`, `resolucao_vence_em` | timestamptz, gravados |
| `primeira_resposta_em` | preenchido pela primeira `resposta_publica` |
| `pausado_desde` | não nulo só em `aguardando_cliente` |
| `pausa_acumulada_min` | int not null default 0 |
| `resolvido_em`, `solucao` | a solução é texto obrigatório para resolver |
| `homologado_em`, `homologado_por_contato_id`, `homologacao_via` | §4.2 |
| `encerrado_em` | só em cancelamento ou homologação |
| `continuacao_de_id` | chamado de continuação (§5.4) |
| `faturavel` | boolean not null default true |
| `criado_em`, `criado_por` | |

🔴 **Tabela SELADA:** `revoke insert, update, delete` de `authenticated`. **Toda**
escrita é RPC `security definer`. Motivo de domínio: o SLA é compromisso com o
cliente, e um `update` direto em `primeira_resposta_em` ou `status` apagaria a prova
do cumprimento. Consequência para testes (`CLAUDE.md`): tentativa direta dá
**`42501`**, não `affectedRows = 0`.

### 4.12 `chamado_interacoes`

`id`, `chamado_id`, `espaco_id`, `tipo` (`tipo_interacao`), `texto`, `de_valor`,
`para_valor` (text — o status/nível/prioridade/responsável anterior e o novo),
`autor_id`, `criado_em`. **Append-only e selada.** `check`: `escalonamento`,
`resposta_publica`, `nota_interna` e `reabertura` exigem `texto`.

⚠️ **Nesta fase `resposta_publica` é o registro de que o atendente respondeu o
cliente por fora** (telefone, WhatsApp). O Volt não envia nada. O rótulo na tela diz
isso literalmente (§9.3).

### 4.13 `apontamentos`

| Coluna | Regra |
|---|---|
| `id`, `espaco_id` | |
| `usuario_id` | not null — quem trabalhou |
| `data_trabalho` | date not null — **a data do fato**, que a Controladoria usa para ler `pessoa_custos` pela vigência |
| `minutos` | int `check between 1 and 1440` |
| `descricao` | text not null |
| `chamado_id` | nulável |
| `projeto_id` | nulável |
| `faturavel` | boolean not null |
| `fator_consumo` | numeric(4,2) not null — snapshot de `cargos.fator_consumo_horas` (§7.1) |
| `fechamento_id` | nulável — período de contrato fechado; **trava** a linha |
| `fatura_item_id` | nulável — tempo e material já faturado (§7.7); **trava** a linha |
| `criado_em`, `criado_por`, `alterado_em` | |

`check (num_nonnulls(chamado_id, projeto_id) = 1)`; `check (num_nonnulls(fechamento_id,
fatura_item_id) <= 1)`. 🔴 **O lado `projeto_id` nasce com FK e sem tela** (§1.3).

**Escrita:** RPCs `apontar`, `corrigir_apontamento`, `excluir_apontamento`. Quem
apontou corrige e exclui **enquanto `fechamento_id` e `fatura_item_id` forem nulos**;
depois, só a reabertura (§7.5) ou o cancelamento da fatura (§7.7) destrava — molde
do *un-post* do Autotask, ato de administrador. **Selada.**

⚠️ **Sem coluna de custo.** Custo é leitura derivada na Controladoria.

### 4.14 `contrato_fechamentos_horas`

| Coluna | Regra |
|---|---|
| `id`, `espaco_id`, `contrato_id` | |
| `periodo_inicio`, `periodo_fim` | date; **único `(contrato_id, periodo_inicio)` — uma linha por período, para sempre** |
| `situacao` | `evento_fechamento` not null — `fechado` ou `reaberto` |
| `franquia_horas` | snapshot |
| `consumido_horas` | Σ `minutos × fator_consumo / 60` dos apontamentos faturáveis do período |
| `saldo_anterior_usado_horas` | Σ das linhas de `contrato_saldo_consumos` deste fechamento |
| `saldo_gerado_horas` | o que sobra para frente, **já limitado pelo teto** |
| `saldo_expira_apos` | date — `periodo_fim + (saldo_validade_periodos × intervalo da periodicidade)`, com o intervalo derivado por `case periodicidade when 'mensal' then interval '1 month' …` (**nunca** somar o inteiro à data) |
| `excedente_horas` | o que passou de franquia + saldo |
| `valor_hora_excedente` | snapshot |
| `valor_excedente` | `round(excedente_horas × valor_hora, 2)` |
| `fatura_item_id` | nulável; preenchido por `emitir_fatura` (§7.6) |
| `fechado_em`, `fechado_por` | o **último** fechamento |

**Selada.** 🔴 **Refechar é `update` da mesma linha**, nunca `insert` (resolve a
unicidade): `fechar_periodo_de_horas` aceita linha inexistente **ou** linha em
`situacao = 'reaberto'`, e recusa `fechado`. **A trilha não se perde:** cada fechar e
cada reabrir grava uma linha em `contrato_fechamento_eventos`.

### 4.15 `contrato_saldo_consumos` e `contrato_fechamento_eventos`

`contrato_saldo_consumos` — **o lote FIFO, rastreável**: `fechamento_consumidor_id`,
`fechamento_origem_id`, `horas numeric(8,2) check > 0`, pk nos dois ids. Saldo
restante de um lote = `saldo_gerado_horas − Σ horas consumidas dele`. Selada;
escrita só por `fechar_periodo_de_horas` e apagada por `reabrir_fechamento` (as
linhas **deste** consumidor).

`contrato_fechamento_eventos` — **append-only e selada**: `id`, `fechamento_id`,
`evento` (`evento_fechamento`), `foto jsonb` (todas as colunas numéricas do
fechamento naquele instante, e os consumos de saldo), `motivo` (obrigatório em
`reaberto`), `autor_id`, `criado_em`.

### 4.16 Índices

`chamados (espaco_id, setor_id, status)` para a fila; `chamados (resolucao_vence_em)
where status in ('novo','em_atendimento')` para "vence primeiro";
`apontamentos (chamado_id)`, `apontamentos (espaco_id, usuario_id, data_trabalho)`,
`apontamentos (chamado_id) where faturavel and fechamento_id is null and
fatura_item_id is null` para "a faturar"; `chamado_interacoes (chamado_id,
criado_em)`; os únicos das FKs compostas **antes** das FKs (lição do `42830`).

---

## 5. O ciclo do chamado

### 5.1 RPCs

| RPC | Faz | Verbo |
|---|---|---|
| `abrir_chamado(...)` | valida cliente, contato (ou **cria o contato** a partir de `p_novo_contato jsonb`), contrato em vigor, setor; copia o `sla_snapshot`; calcula vencimentos; número (§4.11); interação inicial | `atender_chamados` no setor |
| `responder_chamado(id, texto, publica)` | registra resposta/nota; a primeira pública grava `primeira_resposta_em`; resposta pública em `novo` passa a `em_atendimento` | idem |
| `mudar_status_chamado(id, status, texto)` | máquina de estados §5.2; pausa e retoma o relógio | idem |
| `escalonar_chamado(id, nivel, motivo, responsavel)` | muda nível, exige motivo | idem |
| `atribuir_chamado(id, responsavel)` | responsável precisa ser membro ativo com o verbo no setor | idem |
| `pegar_proximo_chamado(setor)` | atribui a si o não atribuído que **vence primeiro** | idem |
| `mudar_prioridade_chamado(id, prioridade, texto)` | recalcula os dois vencimentos pelo snapshot (§6.5) | idem |
| `resolver_chamado(id, solucao)` | exige solução e ao menos uma resposta pública | idem |
| `homologar_chamado(id, contato, via)` | registra confirmação do cliente; encerra | idem |
| `reabrir_chamado(id, motivo)` | só dentro de `dias_para_encerrar`; volta a `em_atendimento` | idem |
| `cancelar_chamado(id, motivo)` | de `novo`/`em_atendimento`/`aguardando_cliente`; recusado se houver apontamento travado | `gerir_suporte` |
| `salvar_calendario`, `salvar_feriado`, `remover_feriado` | §4.5; valida fuso contra `pg_timezone_names` | `gerir_suporte` |
| `salvar_politica_sla(politica, metas jsonb)` | cria/edita com as quatro prioridades juntas | `gerir_suporte` |
| `definir_configuracao_suporte(valor_hora_avulsa)` | §4.4 | `gerir_suporte` |

**Guarda de vigência do contrato** (a mesma que a `0057:196` exige de todo
consumidor — *"um `where status = 'vigente'` cru fatura contrato que ainda não
começou"*): `status = 'vigente' and vigente_desde <= data_de_abertura and (data_fim
is null or data_fim >= data_de_abertura)`. **O plano confere o nome exato das
colunas na `0057` e reusa a função de vigência se ela já existir.**

Toda checagem de permissão: **`coalesce(posso_no_setor(...), false)`** dentro de
`if not` (doutrina do nulo, `CLAUDE.md`; `posso_no_setor` existe em `0060:594`).

### 5.2 Máquina de estados

```
novo ──resposta pública──> em_atendimento ──> aguardando_cliente ──> em_atendimento
  │    (atribuição NÃO muda status)  │                                    │
  └──────────────> cancelado <───────┴─────────────── resolvido <─────────┘
                                                        │   │
                                           (reabrir ≤ N dias)  (homologar | decurso N dias)
                                                        │   │
                                              em_atendimento  encerrado
```

🔴 **`aguardando_cliente` exige `primeira_resposta_em` não nulo** — só se aguarda o
cliente depois de ter falado com ele (§6.3). Correção da auditoria: a revisão 1
deixava `novo → em_atendimento` por atribuição e dali para a pausa sem resposta.
Transição fora do desenho: `22023` com a transição pedida na mensagem.

### 5.3 Escalonamento N1→N3

Nível **só sobe ou desce com motivo** (interação `escalonamento`). Descer existe
(devolução ao N1 com instrução). Mudar nível **não** muda o SLA — o prazo é do
cliente, não da equipe.

### 5.4 Resolvido, encerrado e continuação

- Encerrado por decurso é **derivado** (§3 P3). A função
  `status_efetivo_do_chamado(chamados)` devolve `encerrado` quando o prazo passou;
  **toda RPC de escrita a usa**, e a view `chamados_com_sla` a expõe para leitura.
  Responder um chamado "resolvido há 10 dias" é recusado com `55000` e a sugestão de
  abrir continuação.
- `abrir_chamado(..., p_continuacao_de)` copia cliente, contato, contrato e setor,
  e aponta `continuacao_de_id`. O novo tem SLA próprio.

---

## 6. O relógio do SLA

### 6.1 Funções de calendário

`somar_minutos(inicio timestamptz, minutos int, modo, calendario_id) returns
timestamptz` — `stable`. Em `horas_corridas`, é `inicio + make_interval(mins =>
minutos)`. Em `horas_uteis`, anda janela a janela no fuso do calendário, pulando
feriados; **limite de 400 dias** de busca. `minutos_entre(a, b, modo, calendario_id)`
é a inversa, usada na pausa.

Espelho em TypeScript em `lib/suporte.ts` (`somarMinutos`) **só para a contagem
regressiva na tela**; a verdade é a do banco. Unit com a **mesma tabela de casos**
dos dois lados (§10).

### 6.2 Fuso

O cálculo é feito em hora **local do calendário** e convertido para `timestamptz`.
O Brasil não tem horário de verão desde 2019, mas o fuso é parâmetro; o teste inclui
um calendário em `America/New_York` atravessando a mudança de horário.

### 6.3 Pausa

Entrar em `aguardando_cliente` grava `pausado_desde`. Sair soma à
`pausa_acumulada_min` os minutos no **modo da meta de resolução da prioridade atual**
e recalcula `resolucao_vence_em` (§6.5). **A primeira resposta não pausa** — ela já
foi dada (§5.2 garante).

### 6.4 Leitura do estado

`slaDoChamado` (pura em TS) e colunas da view `chamados_com_sla`:
`no_prazo` · `em_risco` (≤ 20% do prazo restante) · `estourado` · `cumprido` ·
`cumprido_com_atraso` · `pausado`. Para as duas metas.

### 6.5 A fórmula única de vencimento

Toda gravação de vencimento usa a mesma conta, a partir do snapshot da prioridade
**atual**:

```
primeira_resposta_vence_em = somar_minutos(criado_em, meta.primeira_resposta_min, meta.modo, cal)
resolucao_vence_em         = somar_minutos(criado_em, meta.resolucao_min + pausa_acumulada_min, meta.modo, cal)
```

⚠️ **A pausa entra somada à meta, e a conta parte sempre da abertura.** Assim a
mudança de prioridade não descarta a pausa (correção da auditoria), e reabertura e
saída de pausa usam a mesma linha. Se a nova prioridade produz vencimento **no
passado**, o chamado aparece **estourado** — é o comportamento do mercado (a meta é
contada da criação), e a tela avisa **antes** de confirmar a mudança. A
`primeira_resposta_vence_em` não é recalculada depois de cumprida.

---

## 7. Apontamento, pacote de horas e faturamento

### 7.1 Apontar

`apontar(p_chamado, p_data, p_minutos, p_descricao, p_faturavel)`. Guardas: chamado
não cancelado e `status_efetivo` diferente de `encerrado` há mais de
`dias_para_encerrar` (apontar em chamado recém-resolvido é legítimo); `p_data` não
futura; se o chamado tem contrato de pacote, `p_data` **posterior ao último período
fechado**; o fator vem de `cargos.fator_consumo_horas` do cargo **atual** de quem
aponta, fotografado. Chamado `faturavel = false` força `p_faturavel = false`.

### 7.2 Consumo corrente (leitura)

`consumo_de_horas(contrato_id, referencia date)` devolve o período corrente:
franquia, consumido, saldo disponível (lotes não expirados, §4.15), excedente
projetado. É a barra de consumo do Movidesk (§2.5), na ficha do contrato e na do
chamado.

### 7.3 A ordem de consumo

1. franquia do período;
2. saldo acumulado, **do lote mais antigo para o mais novo** (FIFO — o que expira
   primeiro sai primeiro), contando só lotes com `saldo_expira_apos >= periodo_fim`;
3. o resto é excedente.

Saldo gerado = `min(franquia − consumido_da_franquia, franquia × teto% / 100)`; com
teto 0, sempre 0.

### 7.4 Fechar o período

`fechar_periodo_de_horas(contrato, periodo_inicio)` — verbo **`gerir_contratos`** no
setor do contrato. Guardas: período já terminou; linha inexistente ou em
`reaberto`; o período anterior do contrato está `fechado` (não se pula período).
Calcula consumo, grava os lotes em `contrato_saldo_consumos`, grava a foto na linha
(insert ou update), marca `fechamento_id` nos apontamentos do período, grava o evento
`fechado`. **Sem agendador, é ato humano** — a tela lista "períodos a fechar".

### 7.5 Reabrir

`reabrir_fechamento(id, motivo)` — verbos `gerir_suporte` **e** `gerir_contratos`.
Recusa: `fatura_item_id` não nulo (`55000`: *"cancele a fatura antes"*); existe
período **posterior** `fechado` (reabre-se do mais recente para trás, porque o saldo
corre para frente). Faz: `situacao = 'reaberto'`, apaga os consumos de saldo **deste**
fechamento, limpa `fechamento_id` dos apontamentos, grava o evento `reaberto` com a
foto de antes e o motivo.

### 7.6 Excedente → fatura

Na emissão, o novo parâmetro `p_fechamentos uuid[]` (default `'{}'`): cada
fechamento do cliente com `situacao = 'fechado'`, `valor_excedente > 0` e
`fatura_item_id` nulo vira um item com `descricao = 'Horas excedentes — <contrato> —
<período>'`, `contrato_id` e `setor_id` do contrato, e **na mesma transação** grava
`fatura_item_id`. O tributo é o da Fiscal: o item entra na base como serviço.

### 7.7 Tempo e material (sem contrato)

Novo parâmetro `p_apontamentos uuid[]` (default `'{}'`): apontamentos faturáveis de
chamados **sem contrato**, do cliente da fatura, com `fechamento_id` e
`fatura_item_id` nulos. Viram **um item por chamado**: `descricao = 'Atendimento
#<numero> — <h:mm> × R$ <valor_hora_avulsa>'`, `contrato_id` nulo (avulso, `10.1`),
`setor_id` do chamado; grava `fatura_item_id` em cada apontamento. Recusa com
`22023` se `valor_hora_avulsa` for nulo. A prévia mostra os mesmos itens.

### 7.8 As republicações

**`emitir_fatura`, `previa_de_fatura` e `cancelar_fatura`** (a `0062` já as
republicou; `0062:2692` é o corpo atual de `cancelar_fatura`, que hoje não conhece
fechamento nem apontamento) e **a RPC de aditivo da `0058`** (§4.9). O
`cancelar_fatura` passa a **limpar `fatura_item_id`** dos fechamentos e dos
apontamentos dos itens cancelados — o excedente e o tempo voltam a "a faturar".
`emitir_credito_de_fatura` **não** muda: crédito sobre item de horas é crédito
comum, e o fechamento continua faturado (declarado; §14.7).

**Regras herdadas da Fiscal:** marcador `-- 0064 ` no corpo das quatro;
`revoke`/`grant` com assinatura completa; como `emitir_fatura` e `previa_de_fatura`
ganham parâmetros, **`drop function` da assinatura antiga na mesma transação** — sem
sobrecarga viva (foi o `PARE` do Passo 3 da T14 da Fiscal); asserção de **uma**
assinatura para cada.

---

## 8. Permissões, RLS e grants

### 8.1 Verbos

| Verbo | Dá |
|---|---|
| `atender_chamados` (novo) | abrir, responder, escalonar, resolver, apontar, **criar contato na abertura** — no setor do chamado |
| `gerir_suporte` (novo) | calendários, feriados, políticas, configuração, cancelar chamado, reabrir fechamento (junto de `gerir_contratos`) |
| `gerir_contratos` (existe, `0056`) | pacote de horas do contrato, fechar período |
| `gerir_clientes` (existe, `0061`) | editar e inativar contatos na ficha do cliente |
| `faturar` (existe, `0059`) | emitir fatura com excedente e tempo e material |
| `gerir_cargos` (existe, `0042`) | `fator_consumo_horas` |

**Concessão retroativa** na `0064`: os dois verbos novos para `nivel = 1 and
protegido` (recorte da `0062:3821`). **Segregação:** quem fecha o período não
precisa poder faturar, e vice-versa.

### 8.2 Leitura

| Tabela | Quem lê |
|---|---|
| `chamados`, `chamado_interacoes`, `apontamentos` de chamado | escopo do cargo sobre o **setor do chamado**: `tudo`; `setor` = o setor do membro; `proprios` = responsável **ou** autor do chamado |
| `apontamentos` | além disso, **o próprio autor sempre** |
| `cliente_contatos` | quem lê o cliente |
| `calendarios_expediente`, `feriados`, `politicas_sla`, `politica_sla_metas`, `suporte_configuracoes` | todo membro do espaço (o prazo aparece na tela de quem atende) |
| `contrato_fechamentos_horas`, `contrato_saldo_consumos`, `contrato_fechamento_eventos` | quem lê o contrato |

⚠️ **`nota_interna` e `resposta_publica` têm a mesma leitura nesta fase** — não há
leitor externo. **Na fase 2, a policy do contato do portal exclui `nota_interna`**,
e a asserção disso nasce lá (R3).

### 8.3 Escrita

**Seladas, escrita só por RPC:** `chamados`, `chamado_interacoes`, `apontamentos`,
`contrato_fechamentos_horas`, `contrato_saldo_consumos`,
`contrato_fechamento_eventos`, **e também** `calendarios_expediente`, `feriados`,
`politicas_sla`, `politica_sla_metas` e `suporte_configuracoes` — as cinco de
configuração **têm RPC própria** (§5.1), porque a política precisa das quatro
prioridades juntas e o fuso precisa de validação contra catálogo, que nenhuma
constraint faz. (Correção da auditoria: a revisão 1 selava as de configuração sem
nenhuma porta de escrita.)

**`cliente_contatos`** — RLS com `gerir_clientes`, `with check` explícito e grant por
coluna; mais a porta da `abrir_chamado` (§4.3).

---

## 9. UI

🔴 **A direção visual é desenhada com a skill `impeccable`** (única skill de
interface, `CLAUDE.md`) antes do plano de telas; esta seção é o **conteúdo**, não o
layout.

### 9.1 Aba Suporte (`/empresa/suporte`)

- **Fila**: filtros por setor, **status efetivo**, prioridade, responsável ("meus",
  "sem responsável"), estado de SLA. Ordenação padrão: **vence primeiro**.
- Cada linha: número, título, cliente, prioridade, nível, responsável, e **os dois
  relógios** (resposta, resolução) com o estado §6.4 em texto e cor — **nunca só
  cor**.
- Botões: **Abrir chamado**, **Pegar o próximo**.

### 9.2 Abrir chamado

Cliente → contato (com **"novo contato"** inline, que grava junto com o chamado) →
contrato em vigor (pré-seleciona se só houver um) → setor → origem → prioridade →
título/descrição. Mostra **antes de gravar** os dois prazos que vão nascer.

### 9.3 Ficha do chamado

Cabeçalho com status efetivo, relógios, nível e responsável; linha do tempo das
interações (nota interna com fundo distinto e rótulo **"Nota interna — só a equipe
vê"**); caixa de registro com duas abas **"Registrar resposta ao cliente"**
(subtítulo: *"O Volt não envia mensagens. Registre aqui o que você respondeu por
telefone, WhatsApp ou e-mail."*) e **"Nota interna"**; bloco **Horas** com a lista de
apontamentos e o consumo do contrato (§7.2); ações de estado conforme §5.2, com o
aviso de §6.5 na mudança de prioridade.

### 9.4 Cliente, contrato e fatura

- Ficha do cliente: seção **Contatos**.
- Ficha do contrato: bloco **Pacote de horas** (as colunas de §4.9, a política de
  SLA, a barra de consumo do período) e **Fechamentos** (lista com situação, fechar,
  reabrir com motivo, trilha de eventos).
- Emissão da fatura: seções **Horas excedentes a faturar** e **Atendimentos sem
  contrato a faturar**, marcadas por padrão.

### 9.5 Configuração

`/empresa/perfil/suporte` (molde de `perfil/fiscal`): calendários (janelas por dia,
feriados), políticas (metas e modo por prioridade, dias para encerrar), valor da hora
avulsa, com a **prévia**: *"um chamado urgente aberto agora vence em …"*.

---

## 10. Verificação

### 10.1 Asserções da migration (Bloco M)

Pelo menos: as tabelas novas com RLS ligada; as seladas sem `insert/update/delete`
para `authenticated`; `anon` sem nada; toda função `security definer` com
`search_path = ''`; nenhuma checagem de permissão sem `coalesce` (grep no corpo);
`emitir_fatura`, `previa_de_fatura` e `cancelar_fatura` com **uma** assinatura cada e
marcador `-- 0064 `; **as listas de grant de coluna de `contratos` contendo as cinco
colunas novas e ainda as antigas**; `contratos.sla_horas` intacto; os dois verbos
concedidos ao nível 1 protegido; o gatilho de `espacos` presente.

Cada asserção negativa com **âncora positiva** (`feedback-teste-verde-falso`).

### 10.2 PGlite

- **Calendário:** janela partida, feriado, fim de semana, virada de ano, fuso com
  mudança de horário, horas corridas × úteis na mesma política.
- **SLA:** primeira resposta por nota interna **não** cumpre; pausa proibida sem
  resposta; pausa empurrando só a resolução; **mudança de prioridade preservando a
  pausa**; **editar a política não muda chamado aberto**.
- **Ciclo:** transições proibidas; decurso bloqueando resposta; continuação; número
  concorrente (duas aberturas simultâneas → números distintos).
- **Permissão:** `escopo = setor` (lê o seu, **não** lê o do outro, com releitura);
  **`escopo = proprios`** (lê o que é responsável e o que criou, não o do colega);
  tabela selada → `42501`; atendente sem `gerir_clientes` cria contato **pela
  abertura** e **não** pela tabela.
- **Horas:** apontamento travado após fechamento e após fatura; FIFO com dois lotes e
  expiração; teto 0 não gera saldo; período pulado recusado; **reabrir e refechar o
  mesmo período** (linha única, dois eventos); reabrir com fatura recusado; reabrir
  com posterior fechado recusado.
- **Faturamento:** excedente virando item; tempo e material virando item por
  chamado; `valor_hora_avulsa` nulo recusado; `cancelar_fatura` liberando os dois.
- **Migração:** `sla_horas` em horas corridas; `sla_horas = 2` com meta padrão de 480
  **não** viola o check; contrato em rascunho (`numero` nulo) gera nome.
- **Espaço novo** nasce com calendário, política e configuração.
- **Aditivo de escopo** muda o pacote a partir do período seguinte.

### 10.3 Unit

`somarMinutos` com a **mesma tabela de casos** do PGlite; `slaDoChamado`;
`consumoDeHoras`; `transicoesPermitidas`.

### 10.4 Fumaça

**Um** teste de browser (`feedback-testes-de-fumaca-volt`): abrir chamado → registrar
resposta → apontar → ver a barra de consumo.

---

## 11. Aplicação em produção

Pré-condições: fora do expediente (ou autorização explícita do dono na hora, como na
T14 da Fiscal); pré-voo só leitura dias antes (contratos com `sla_horas`, contratos
em rascunho, a assinatura atual das quatro funções republicadas). Sequência: `0063`
sozinha → conferir os dois valores no enum → `0064` instrução por instrução com ensaio
a seco → foto de depois (assinaturas, marcadores, grants de coluna de `contratos`,
políticas criadas = contratos com `sla_horas`, gatilho) → deploy.

---

## 12. Riscos, em ordem de dano

| # | Risco | Rede |
|---|---|---|
| R1 | 🔴 Hora faturada duas vezes (fechamento reaberto depois de faturado; tempo e material em duas faturas; item emitido sem gravar a volta) | mesma transação; travas por `fatura_item_id`; reabrir recusado com fatura; casos PGlite |
| R2 | 🔴 SLA errado por calendário (fuso, feriado, janela, modo) — número que o cliente cobra | função no banco + espelho TS com a mesma tabela de casos |
| R3 | 🔴 Nota interna vazando para o cliente na fase 2 | declarado aqui; a asserção nasce na spec da fase 2 |
| R4 | 🔴 Grant de coluna de `contratos` perdendo coluna antiga ao reconceder a lista | asserção das listas completas |
| R5 | Apontamento editado depois de fechado, mudando margem e fatura | selada + duas travas + caso |
| R6 | Republicação deixando sobrecarga viva | `drop` na mesma transação + asserção de uma assinatura |
| R7 | Prazo de chamado aberto reescrito por edição da política | `sla_snapshot` + caso |
| R8 | `sla_horas` antigo reinterpretado como horas úteis | migração em horas corridas, declarada |
| R9 | Chamado encerrado por decurso aceitando escrita, ou aparecendo como resolvido na fila | `status_efetivo` em RPC e view + casos |
| R10 | Gatilho de `espacos` falhando e impedindo criar empresa | caso PGlite de espaço novo; foto de depois |

---

## 13. Dívidas que a fase abre

| # | Dívida |
|---|---|
| 233 | Portal do cliente e CSAT (`8.7`) — fase 2 |
| 234 | E-mail de entrada e de notificação — depende de domínio + provedor do dono; destrava `10.6` |
| 235 | Feriados nacionais não semeados; cadastro manual |
| 236 | Fechamento de período é manual (sem agendador) |
| 237 | Tela de timesheet e apontamento em projeto — Controladoria fase B |
| 238 | `categoria` é texto livre; sem cadastro de categorias |
| 239 | Sem SLA de "próxima resposta" e "atualização periódica" (Zendesk tem seis métricas; a fase cobre duas) |
| 240 | Atribuição automática (round-robin) — exige estado de presença |
| 241 | Relatórios de Suporte (tempo médio, % no prazo por setor) |
| 242 | 🔴 Numeração: `0063`/`0064` colidem com qualquer migration que a campanha Controladoria crie a partir de `origin/master` — **combinar a ordem antes de implementar a fase A** |
| 243 | Tempo e material usa **uma** taxa por espaço; mercado tem taxa por papel/cargo |
| 244 | Crédito sobre item de horas não reabre fechamento (§7.8) |

---

## 14. Assumido, revisar

1. ⚠️ **Metas do seed:** urgente 60/240 · alta 240/960 · normal 480/2400 · baixa
   960/4800 minutos, todas em horas úteis (1 h/4 h, 4 h/2 d, 1 d/5 d, 2 d/10 d em dia
   útil de 8 h). Valores comuns em contrato de TI, **não** fato da Torres.
2. ⚠️ **`dias_para_encerrar` = 4** — o default do Zendesk.
3. ⚠️ **Saldo: padrão não acumula** (teto 0), pela divisão do mercado em §2.5; o
   contrato pode ligar teto e validade.
4. ⚠️ **`sla_horas` migrado como horas corridas na prioridade normal** (§4.8).
5. ⚠️ **Fator de consumo por cargo**, default 1 (§4.10).
6. **Lista de origens** (§4.2) — inclui `reuniao` separada de `presencial` porque
   consultoria registra reunião.
7. ⚠️ **Crédito de fatura não reabre fechamento** (§7.8).
8. ⚠️ **Tempo e material agrupa um item por chamado** na fatura (legível para o
   cliente; o detalhe fica na ficha).

## 15. O que o dono não decidiu

1. Os **feriados municipais** e o expediente real da empresa dele.
2. O **valor da hora avulsa** (tempo sem contrato fica não faturável até lá).
3. Se o **excedente** é cobrado sempre ou só acima de uma tolerância (hoje: sempre).
4. Se quer contratar **domínio + provedor de e-mail** (destrava a dívida 234 e o
   `10.6`).
5. Qual **setor** é o de Suporte na empresa dele (a fila precisa de um).

## 16. Roteiro manual do dono (depois do deploy)

1. Em `perfil/suporte`, conferir o calendário padrão, cadastrar feriados e o valor da
   hora avulsa. **PARE** se a prévia mostrar prazo que pula o fim de semana errado.
2. Numa ficha de contrato, registrar aditivo de escopo com o pacote de horas.
3. Abrir um chamado para um cliente com esse contrato, **criando um contato novo na
   hora**. **PARE** se os dois prazos mostrados não baterem com a política.
4. Tentar pôr em "aguardando cliente" antes de responder: **tem de recusar**.
5. Registrar uma **nota interna** e conferir que o relógio de resposta **não**
   parou; depois uma resposta ao cliente e conferir que parou.
6. Pôr em "aguardando cliente", esperar alguns minutos, retomar. O prazo de
   resolução deve ter andado para frente. Mudar a prioridade: o prazo novo deve
   **manter** a pausa.
7. Editar a política de SLA e voltar ao chamado: **o prazo não pode mudar**.
8. Apontar horas acima da franquia. A barra deve mostrar excedente.
9. Com um usuário de escopo `setor` de **outro** setor: **PARE A FASE se ele vir o
   chamado.**
10. Depois do fim do período: fechar; tentar corrigir um apontamento (**PARE** se
    deixar); reabrir e fechar de novo (**PARE** se não deixar); emitir a fatura com o
    excedente; tentar reabrir o fechamento (**PARE** se deixar).
11. Num chamado de cliente **sem contrato**, apontar e emitir a fatura: o item de
    atendimento tem de aparecer. Cancelar a fatura e conferir que o excedente e o
    atendimento voltaram a "a faturar".
12. Criar uma empresa nova de teste: ela tem de nascer com calendário e política.

---

## 17. Registro da auditoria de 14/09

Dois assentos independentes (Codex `gpt-5.6-sol`, Gemini 3.8 Flash High), 14 + 15
achados, **22 distintos**, 5 em comum. Todos conferidos no arquivo pelo auditor
Claude e, os que citavam código, **de novo pelo orquestrador** (`0057:110-116`,
`0057:1272-1291`, página da RangerMSP). Nenhuma citação falsa. Onde cada um entrou:

| # | Achado | Onde |
|---|---|---|
| 1 | Fechamento reaberto sem caminho de refechar | §4.14, §7.4 |
| 2 | Chamado sem contrato nunca faturado | §3 P4, §4.4, §7.7 |
| 3 | Tabelas de configuração seladas sem porta | §5.1, §8.3 |
| 4 | `cancelar_fatura` prometida sem republicar | §7.8 |
| 5 | Aditivo sem porta para o pacote | §4.9 |
| 6 | "Snapshot" que era referência mutável | §3 P2, §4.11 |
| 7 | Colunas novas fora do grant de coluna | §4.9, §10.1, R4 |
| 8 | Número de rollover sem fonte | §2.5, §14.3 |
| 9 | Modo de SLA na granularidade errada | §2.3, §4.6 |
| 10 | Vigência do contrato por `status` cru | §5.1 |
| 11 | Pausa possível sem resposta | §5.2 |
| 12 | Espaço novo sem seed | §4.7 |
| 13 | Teste de `proprios` ausente | §10.2 |
| 14 | Mudança de prioridade descartando pausa | §6.5 |
| 15 | `timestamptz + integer` e períodos somados como dias | §3 P3, §4.14 |
| 16 | Migração de `sla_horas` violando o próprio check e com nome nulo | §4.8 |
| 17 | Número por advisory lock contra o molde | §4.11 |
| 18 | Atendente sem `gerir_clientes` sem contato inline | §4.3, §5.1, §8.1 |
| 19 | Referência cruzada de `categoria` quebrada | §4.11 → dívida 238 |
| 20 | `fator_consumo_horas` sem definição | §4.10 |
| 21 | FIFO sem rastreio entre fechamentos | §4.15 |
| 22 | Fila lendo `status` cru | §3 P3, §9.1 |
