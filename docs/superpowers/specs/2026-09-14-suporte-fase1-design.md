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
> `81aaae4` — **inclui a fase Fiscal (`0061`/`0062`), implementada e ainda NÃO
> aplicada em produção.** As migrations desta fase são o par **`0063`** (verbos) +
> **`0064`** (schema), e só podem ser aplicadas **depois** da `0062`.
> **Data:** 14/09/2026.

---

## Sumário

| § | Assunto |
|---|---|
| 1 | Escopo — as decisões do dono, e o que ficou fora |
| 2 | 🔴 A pesquisa de mercado, com fonte — é ela que decide o desenho |
| 3 | Arquitetura — as quatro perguntas que ela responde |
| 4 | Schema — a `0063`, tabela a tabela |
| 5 | `8.1`–`8.5` O ciclo do chamado |
| 6 | `8.2` O relógio do SLA |
| 7 | `8.6` Apontamento e pacote de horas |
| 8 | Permissões, RLS e grants |
| 9 | UI |
| 10 | Verificação |
| 11 | Aplicação em produção |
| 12 | Riscos, em ordem de dano |
| 13 | Dívidas que a fase abre |
| 14 | Assumido, revisar |
| 15 | O que o dono não decidiu |
| 16 | Roteiro manual do dono, com condições de parada |

---

## 1. Escopo

### 1.0 As decisões, na ordem em que foram tomadas (14/09)

**S1 — O Suporte vem agora, e cria a entidade ÚNICA de apontamento de horas.**
Pergunta ao dono: *Suporte ou Controladoria primeiro?* Resposta: *"busca na net a
melhor opção para o mercado"*. A pesquisa (§2.1) mostrou que os PSAs têm **uma**
entrada de tempo que aponta para chamado **ou** tarefa de projeto, e que a ordem
recomendada de implantação é *service desk + registro de tempo juntos, primeiro*.
**Consequência para a campanha Controladoria:** a fase A (`14.3` custo-hora) não
colide; a fase B (`7.4`) **encolhe** — o dado já existe, ela acrescenta o lado de
projeto e a tela de timesheet.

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
menor que o mercado, o motivo é **ausência de recurso do dono** (conta, domínio),
e está escrito.

### 1.2 O tamanho, declarado

- **Duas migrations: `0063`** (os dois verbos, sozinhos) **e `0064`** (o schema),
  com **nove tabelas novas**, **cinco colunas novas em `contratos`** e uma em
  `cargos`, cerca de **doze funções** e a republicação de **`emitir_fatura`** e
  **`previa_de_fatura`** (terceira vez; §7.6).
- **Telas:** aba Suporte (fila), ficha do chamado, cadastro de contatos na ficha do
  cliente, configuração de expediente e SLA, bloco de horas na ficha do contrato,
  fechamento de horas.
- **É maior que Fiscal em telas e menor em SQL.**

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

- **Política = condições + metas por prioridade + métricas**; calendário **ou**
  horas úteis, **nunca os dois**; em horas úteis o relógio pausa fora do expediente.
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

### 2.5 Pacote de horas

- **Movidesk — definições:** horas contratuais; **excedentes** = consumidas −
  contratadas (> 0); **acumuladas** = contratadas − consumidas (> 0); o valor base é
  **fotografado no fechamento**; acumuladas só são consumidas **depois** do pacote do
  período.
  [Contrato de horas — definições](https://atendimento.movidesk.com/kb/pt-br/article/28771/contrato-de-horas)
- **Rollover:** a prática recomendada é **teto e validade** — *"unused hours roll up
  to 25% of the monthly allocation and expire after 30 to 60 days"*; blocos pré-pagos
  expiram tipicamente em 12 meses.
  [OneDesk — block hours](https://onedesk.com/resource-center/msp-block-hours-billing/) ·
  [RangerMSP — rolling-over](https://www.rangermsp.com/wiki/Rolling-over_Hours)

---

## 3. Arquitetura

**P1 — De quem é o chamado?** Do **cliente**, com um **contato** solicitante. O
contrato é **opcional**: chamado sem contrato vigente existe (cliente avulso) e todo
apontamento dele é **excedente por definição** se o chamado for faturável.

**P2 — O que decide o prazo?** A **política de SLA** do contrato; sem ela, a padrão
do espaço. Os vencimentos são **calculados e gravados na abertura** e recalculados
só em três eventos: mudança de prioridade, saída da pausa, e reabertura.

**P3 — Como sabe que estourou, sem agendador?** Na **leitura**. O prazo é uma
coluna; "estourado" é `now() > vence_em and cumprido_em is null`. Não há rotina que
marque nada. O **fechamento automático** de resolvido → encerrado também é de
leitura: `status = 'resolvido' and resolvido_em + dias_para_encerrar < now()` é
**encerrado de fato** para toda leitura e toda escrita (§5.4).

**P4 — Como a hora vira dinheiro?** Apontamento → consumo do período do contrato →
**fechamento do período** (foto imutável) → o excedente aparece como **item
faturável pendente** na emissão da fatura do cliente, e `emitir_fatura` o consome
**na mesma transação**, marcando o fechamento como faturado (§7.6).

```
cliente ─< cliente_contatos
   │
   └─< chamados >── contratos ── politicas_sla ── calendarios_expediente ─< feriados
          │              │              └─< politica_sla_metas
          ├─< chamado_interacoes
          └─< apontamentos ──(abatem)──> contrato_fechamentos_horas ──> fatura_itens
```

---

## 4. Schema — o par `0063` + `0064`

### 4.0 Por que duas migrations: `0063` e `0064`

A lição de `0061` (`55P04`): valor novo de enum **não pode ser usado na mesma
transação** em que foi criado. Por isso:

- **`0063_verbos_suporte.sql`** — só dois `alter type public.permissao_cargo add
  value if not exists`: **`atender_chamados`** e **`gerir_suporte`**.
- **`0064_suporte.sql`** — todo o resto, numa transação.

### 4.1 Pré-voo (bloco 0 da `0064`)

Aborta com mensagem que ensina, se: os dois verbos não existem em `pg_enum`; a
`0062` não está aplicada (marcador `-- 0062 ` ausente em `emitir_fatura`); alguma
tabela desta fase já existe.

### 4.2 Enums

| Enum | Valores |
|---|---|
| `origem_chamado` | `telefone`, `whatsapp`, `email`, `presencial`, `reuniao`, `interno` |
| `prioridade_chamado` | `baixa`, `normal`, `alta`, `urgente` |
| `nivel_atendimento` | `n1`, `n2`, `n3` |
| `status_chamado` | `novo`, `em_atendimento`, `aguardando_cliente`, `resolvido`, `encerrado`, `cancelado` |
| `tipo_interacao` | `resposta_publica`, `nota_interna`, `mudanca_status`, `escalonamento`, `atribuicao`, `mudanca_prioridade`, `reabertura` |
| `modo_contagem_sla` | `horas_uteis`, `horas_corridas` |

⚠️ **`homologado` não é status.** A homologação (`8.5`) é o **ato** de o cliente
confirmar a solução: nesta fase, o atendente registra a confirmação recebida por
fora (`homologado_em`, `homologado_por_contato_id`, `homologacao_via`); na fase 2 o
próprio contato confirma pelo portal. Status `encerrado` com `homologado_em` nulo é
**encerramento por decurso** — é o que o Zendesk faz, e é dado, não defeito.

### 4.3 `cliente_contatos`

| Coluna | Tipo | Regra |
|---|---|---|
| `id` | uuid pk | |
| `espaco_id` | uuid not null | FK composta com `clientes` |
| `cliente_id` | uuid not null | FK `(espaco_id, cliente_id)` → `clientes`, `on delete restrict` |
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

### 4.4 `calendarios_expediente` e `feriados`

`calendarios_expediente`: `id`, `espaco_id`, `nome`, `fuso` (text, default
`'America/Sao_Paulo'`, `check` contra `pg_timezone_names`), `padrao` (boolean; único
parcial por espaço), e **`janelas` jsonb** — sete chaves (`dom`…`sab`), cada uma uma
lista de pares `["08:00","12:00"]`. `check` por função imutável
`janelas_de_expediente_validas(jsonb)`: horários `HH:MM`, início < fim, sem
sobreposição no mesmo dia.

`feriados`: `id`, `calendario_id` FK `on delete cascade`, `data` date, `descricao`,
**único `(calendario_id, data)`**. Feriado **suspende o dia inteiro**. Meio
expediente se representa com janela menor naquele dia da semana — não com feriado.

**Seed na migration:** para cada espaço existente, um calendário padrão
seg–sex 08:00–12:00 e 13:00–18:00, `America/Sao_Paulo`, sem feriados. ⚠️ Feriados
**não** são semeados: nacionais variam de ano e os municipais do espaço são do dono
(§14).

### 4.5 `politicas_sla` e `politica_sla_metas`

`politicas_sla`: `id`, `espaco_id`, `nome`, `calendario_id` FK, `modo`
(`modo_contagem_sla`), `dias_para_encerrar` int `check between 1 and 28` default 4
(§2.4), `padrao` (único parcial por espaço), `ativa`.

`politica_sla_metas`: pk `(politica_id, prioridade)`,
`primeira_resposta_min` int `check > 0`, `resolucao_min` int `check > 0`,
`check (resolucao_min >= primeira_resposta_min)`.

**Seed:** política padrão por espaço, horas úteis, com metas
urgente 60/240 · alta 240/960 · normal 480/2400 · baixa 960/4800 (minutos:
1 h/4 h, 4 h/2 d, 1 d/5 d, 2 d/10 d em dia útil de 8 h) — ⚠️ **assumido, revisar**
(§14).

🔴 **`contratos.sla_horas` não se apaga nem se reescreve.** Para cada contrato com
`sla_horas` não nulo, a migração cria uma política `Contrato <numero>` copiando as
metas da padrão e **substituindo a `resolucao_min` da prioridade `normal`** por
`sla_horas * 60`, em **horas corridas** — que é o que o número significava quando
foi registrado (a `0057` não conhecia calendário). `contratos.politica_sla_id` passa
a apontar para ela. **Registrado em §14** para o dono converter para horas úteis se
quiser.

### 4.6 Colunas novas em `contratos`

| Coluna | Tipo | Regra |
|---|---|---|
| `politica_sla_id` | uuid | FK `(espaco_id, politica_sla_id)`; nulo = padrão do espaço |
| `horas_franquia_periodo` | numeric(8,2) | `check > 0`; **nulo = contrato sem pacote de horas** |
| `saldo_teto_percentual` | numeric(5,2) | `check between 0 and 100`; **0 = não acumula**; nulo exige franquia nula |
| `saldo_validade_periodos` | int | `check between 1 and 12`; obrigatório quando teto > 0 |
| `valor_hora_excedente` | numeric(12,2) | `check >= 0`; obrigatório quando há franquia |

`check` de coerência: franquia nula ⇒ as outras três nulas; franquia não nula ⇒
teto e valor não nulos. O **período** é a `periodicidade` que o contrato já tem
(`mensal`, `trimestral`…); `unica` com franquia é **recusado** (`check`) — pacote
de horas é recorrente por definição.

⚠️ **O aditivo de escopo (`6.5`) passa a poder mudar as quatro colunas**, com
vigência a partir do período seguinte — a mudança **não** reescreve fechamento já
feito (§7.4). Isso toca `contrato_aditivos` (0058): nova `check` de tipo `escopo`
aceitando os campos. **A 0058 é imutável**; a mudança é por `alter table` na `0064`.

### 4.7 `chamados`

| Coluna | Regra |
|---|---|
| `id`, `espaco_id` | |
| `numero` | int, sequencial **por espaço**, gerado por `advisory lock` + `max+1` na RPC de abertura (molde do `numero` de contratos) |
| `cliente_id` | not null, FK composta |
| `contato_id` | FK composta; **obrigatório** exceto `origem = 'interno'` |
| `contrato_id` | FK composta, nulável; `check` na RPC: contrato do mesmo cliente e `vigente` na abertura |
| `setor_id` | not null — a fila. Default: setor do contrato; sem contrato, informado |
| `titulo`, `descricao` | not null |
| `origem` | `origem_chamado` not null |
| `categoria` | text, lista livre por espaço (§14) |
| `prioridade` | not null default `normal` |
| `nivel` | not null default `n1` |
| `status` | not null default `novo` |
| `responsavel_id` | uuid nulável (membro do espaço) |
| `politica_sla_id` | **snapshot** da política aplicada na abertura |
| `primeira_resposta_vence_em`, `resolucao_vence_em` | timestamptz, gravados |
| `primeira_resposta_em` | preenchido pela primeira `resposta_publica` |
| `pausado_desde` | não nulo só em `aguardando_cliente` |
| `pausa_acumulada_min` | int not null default 0 |
| `resolvido_em`, `solucao` | a solução é texto obrigatório para resolver |
| `homologado_em`, `homologado_por_contato_id`, `homologacao_via` | §4.2 |
| `encerrado_em` | só em cancelamento ou encerramento explícito |
| `continuacao_de_id` | chamado de continuação (§5.4) |
| `faturavel` | boolean not null default true |
| `criado_em`, `criado_por` | |

🔴 **Tabela SELADA:** `revoke insert, update, delete` de `authenticated`. **Toda**
escrita é RPC `security definer`. Motivo de domínio: o SLA é contrato com o cliente,
e um `update` direto em `primeira_resposta_em` ou `status` apagaria a prova do
cumprimento. Consequência para testes (CLAUDE.md): tentativa direta dá **`42501`**,
não `affectedRows = 0`.

### 4.8 `chamado_interacoes`

`id`, `chamado_id`, `espaco_id`, `tipo` (`tipo_interacao`), `texto`, `de_valor`,
`para_valor` (text — o status/nível/prioridade/responsável anterior e o novo),
`autor_id`, `criado_em`. **Append-only e selada.** `check`: `escalonamento` exige
`texto` (o motivo, §2.4); `resposta_publica` e `nota_interna` exigem `texto`.

⚠️ **Nesta fase `resposta_publica` é o registro de que o atendente respondeu o
cliente por fora** (telefone, WhatsApp). O Volt não envia nada. O rótulo na tela diz
isso literalmente (§9.3).

### 4.9 `apontamentos`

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
| `fator_consumo` | numeric(4,2) not null default 1 `check between 0 and 10` — §2.1, snapshot |
| `fechamento_id` | nulável — preenchido quando o período é fechado; **trava** a linha |
| `criado_em`, `criado_por`, `alterado_em` | |

`check (num_nonnulls(chamado_id, projeto_id) = 1)`. 🔴 **O lado `projeto_id` nasce
com FK e sem tela** (§1.3).

**Escrita:** RPCs `apontar`, `corrigir_apontamento`, `excluir_apontamento`. Quem
apontou corrige e exclui **enquanto `fechamento_id` for nulo**; depois, só
`reabrir_fechamento` (§7.5) destrava — molde do *un-post* do Autotask, que é ato de
administrador. **Selada**, pelo mesmo motivo de `chamados`.

⚠️ **Sem coluna de custo.** Custo é leitura derivada na Controladoria.

### 4.10 `contrato_fechamentos_horas`

| Coluna | Regra |
|---|---|
| `id`, `espaco_id`, `contrato_id` | |
| `periodo_inicio`, `periodo_fim` | date; único `(contrato_id, periodo_inicio)` |
| `franquia_horas` | snapshot de `contratos.horas_franquia_periodo` |
| `consumido_horas` | Σ `minutos × fator_consumo / 60` dos apontamentos faturáveis do período |
| `saldo_anterior_usado_horas` | quanto do saldo de períodos anteriores foi consumido |
| `saldo_gerado_horas` | o que sobra para frente, **já limitado pelo teto** |
| `saldo_expira_apos` | date — fim do período + `saldo_validade_periodos` |
| `excedente_horas` | o que passou de franquia + saldo |
| `valor_hora_excedente` | snapshot |
| `valor_excedente` | `round(excedente_horas × valor_hora, 2)` |
| `fatura_item_id` | nulável; preenchido por `emitir_fatura` (§7.6) |
| `fechado_em`, `fechado_por` | |
| `reaberto_em`, `reaberto_por`, `motivo_reabertura` | trilha |

**Selada.** Nasce por `fechar_periodo_de_horas`; reabre por `reabrir_fechamento`,
recusada se `fatura_item_id` não for nulo (`55000`: *"cancele a fatura antes"*).

### 4.11 Índices

`chamados (espaco_id, setor_id, status)` para a fila; `chamados (resolucao_vence_em)
where status in ('novo','em_atendimento')` para "vence primeiro";
`apontamentos (chamado_id)`, `apontamentos (espaco_id, usuario_id, data_trabalho)`;
`chamado_interacoes (chamado_id, criado_em)`; os únicos das FKs compostas **antes**
das FKs (lição do `42830`).

---

## 5. O ciclo do chamado

### 5.1 RPCs

| RPC | Faz | Verbo |
|---|---|---|
| `abrir_chamado(...)` | valida cliente/contato/contrato, escolhe política, calcula vencimentos, número, interação inicial | `atender_chamados` no setor |
| `responder_chamado(id, texto, publica)` | registra resposta/nota; a primeira pública grava `primeira_resposta_em`; resposta pública em `novo` passa a `em_atendimento` | idem |
| `mudar_status_chamado(id, status, texto)` | máquina de estados §5.2; pausa e retoma o relógio | idem |
| `escalonar_chamado(id, nivel, motivo, responsavel)` | muda nível, exige motivo | idem |
| `atribuir_chamado(id, responsavel)` | responsável precisa ser membro ativo com o verbo no setor | idem |
| `pegar_proximo_chamado(setor)` | atribui a si o não atribuído que **vence primeiro** | idem |
| `mudar_prioridade_chamado(id, prioridade, texto)` | recalcula os dois vencimentos a partir da abertura | idem |
| `resolver_chamado(id, solucao)` | exige solução e ao menos uma resposta pública | idem |
| `homologar_chamado(id, contato, via)` | registra confirmação do cliente; encerra | idem |
| `reabrir_chamado(id, motivo)` | só dentro de `dias_para_encerrar`; volta a `em_atendimento` | idem |
| `cancelar_chamado(id, motivo)` | de `novo`/`em_atendimento`/`aguardando_cliente`; recusado com apontamento fechado | `gerir_suporte` |

Toda checagem de permissão: **`coalesce(posso_no_setor(...), false)`** dentro de
`if not` (doutrina do nulo, `CLAUDE.md`).

### 5.2 Máquina de estados

```
novo ──resposta/atribuição──> em_atendimento ──> aguardando_cliente ──> em_atendimento
  │                                │                                        │
  └──────────────> cancelado <─────┴─────────────── resolvido <─────────────┘
                                                      │   │
                                         (reabrir ≤ N dias)  (homologar | decurso N dias)
                                                      │   │
                                            em_atendimento  encerrado
```

Transição fora do desenho: `22023` com a transição pedida na mensagem.

### 5.3 Escalonamento N1→N3

Nível **só sobe ou desce com motivo** (interação `escalonamento`). Descer existe
(devolução ao N1 com instrução). Mudar nível **não** muda o SLA — o prazo é do
cliente, não da equipe.

### 5.4 Resolvido, encerrado e continuação

- Encerrado por decurso é **derivado** (P3). Uma função
  `status_efetivo_do_chamado(chamados)` devolve `encerrado` quando o prazo passou;
  **toda RPC de escrita a usa**, então responder um chamado "resolvido há 10 dias"
  é recusado com `55000` e a sugestão de abrir continuação.
- `abrir_chamado(..., p_continuacao_de)` copia cliente, contato, contrato e setor,
  e aponta `continuacao_de_id`. O novo tem SLA próprio.

---

## 6. O relógio do SLA

### 6.1 Função pura de calendário

`somar_minutos_uteis(inicio timestamptz, minutos int, calendario_id uuid) returns
timestamptz` — `stable`, anda janela a janela no fuso do calendário, pula feriados;
**limite de 400 dias** de busca (calendário sem nenhuma janela: `22023`, ensinando a
configurar). `minutos_uteis_entre(a, b, calendario_id)` é a inversa, usada para a
pausa.

Espelho em TypeScript em `lib/suporte.ts` (`somarMinutosUteis`) **só para a
contagem regressiva na tela**; a verdade é a do banco. Unit com a mesma tabela de
casos dos dois lados (§10).

### 6.2 Horário de verão e fuso

O cálculo é feito em hora **local do calendário** e convertido para `timestamptz`.
O Brasil não tem horário de verão desde 2019, mas o fuso é parâmetro; o teste inclui
um calendário em `America/New_York` atravessando a mudança de horário.

### 6.3 Pausa

Entrar em `aguardando_cliente` grava `pausado_desde`. Sair soma à
`pausa_acumulada_min` os minutos (úteis ou corridos, conforme o modo) e **empurra**
`resolucao_vence_em` por eles. **A primeira resposta não pausa** — ela já foi dada
para haver o que aguardar.

### 6.4 Leitura do estado

`sla_do_chamado` (pura em TS, e view `chamados_com_sla`):
`no_prazo` · `em_risco` (≤ 20% do prazo restante) · `estourado` · `cumprido` ·
`cumprido_com_atraso` · `pausado`. Para as duas metas.

---

## 7. Apontamento e pacote de horas

### 7.1 Apontar

`apontar(p_chamado, p_data, p_minutos, p_descricao, p_faturavel)`. Guardas:
chamado não cancelado; `p_data` não futura e **não anterior ao último período
fechado** do contrato; o fator de consumo vem de `cargos.fator_consumo_horas`
(coluna nova, default 1) do cargo **atual** de quem aponta, fotografado.
Chamado `faturavel = false` força `p_faturavel = false`.

### 7.2 Consumo corrente (leitura)

`consumo_de_horas(contrato_id, referencia date)` devolve o período corrente:
franquia, consumido, saldo disponível (não expirado), excedente projetado. É a
barra de consumo do Movidesk (§2.5), na ficha do contrato e na ficha do chamado.

### 7.3 A ordem de consumo

1. franquia do período;
2. saldo acumulado, **do mais antigo para o mais novo** (FIFO — o que expira primeiro
   sai primeiro);
3. o resto é excedente.

Saldo gerado = `min(franquia − consumido_da_franquia, franquia × teto%)`.

### 7.4 Fechar o período

`fechar_periodo_de_horas(contrato, periodo_inicio)` — verbo **`gerir_contratos`**
no setor do contrato. Guardas: período já terminou; não existe fechamento; período
anterior com apontamento está fechado (não se pula período). Grava a foto (§4.10) e
marca `fechamento_id` nos apontamentos do período. **Sem agendador, o fechamento é
ato humano** — a fila da tela lista "períodos a fechar" (terminados e abertos).

### 7.5 Reabrir

`reabrir_fechamento(id, motivo)` — verbo `gerir_suporte` **e** `gerir_contratos`;
recusado com fatura; limpa `fechamento_id` dos apontamentos; recusado se existir
fechamento **posterior** (reabre-se do mais recente para trás, porque o saldo corre
para frente).

### 7.6 Excedente → fatura

🔴 **Republicação de `emitir_fatura` e `previa_de_fatura` (terceira vez).** Novo
parâmetro `p_fechamentos uuid[]` com default `'{}'`. Cada fechamento com
`valor_excedente > 0` e `fatura_item_id` nulo vira um item com
`descricao = 'Horas excedentes — <contrato> — <período>'`, `contrato_id` e
`setor_id` do contrato, vencimento = `p_vencimento`, e **na mesma transação**
grava `fatura_item_id`. `cancelar_fatura` limpa `fatura_item_id` (o fechamento volta
a ser faturável). **Regras de republicação herdadas da Fiscal (§4.10 daquela spec):**
marcador `-- 0064 ` no corpo, `revoke`/`grant` com assinatura completa, e `drop` da
assinatura antiga **na mesma transação** (sem sobrecarga viva — foi o `PARE` do
Passo 3 da T14).

O **tributo** do item de excedente é o da Fiscal: ele entra na base como qualquer
item de serviço.

---

## 8. Permissões, RLS e grants

### 8.1 Verbos

| Verbo | Dá |
|---|---|
| `atender_chamados` | abrir, responder, escalonar, resolver, apontar — **no setor** do chamado |
| `gerir_suporte` | calendários, políticas de SLA, cancelar chamado, reabrir fechamento |
| `gerir_contratos` (existe) | pacote de horas do contrato, fechar período |
| `faturar` (existe) | emitir a fatura com excedente |

**Concessão retroativa** na `0064`: os dois verbos para `nivel = 1 and protegido`
(recorte da `0062:3821`). **Segregação:** quem fecha o período não precisa poder
faturar, e vice-versa — o Admin tem os dois por ser nível 1.

### 8.2 Leitura

| Tabela | Quem lê |
|---|---|
| `chamados`, `chamado_interacoes`, `apontamentos` de chamado | escopo do cargo sobre o **setor do chamado** (`tudo`/`setor`/`proprios` = responsável ou autor) |
| `apontamentos` | além disso, **o próprio autor sempre** |
| `cliente_contatos` | quem lê o cliente |
| `calendarios_expediente`, `feriados`, `politicas_sla`, `politica_sla_metas` | todo membro do espaço (o prazo aparece na tela de quem atende) |
| `contrato_fechamentos_horas` | quem lê o contrato |

⚠️ **`nota_interna` e `resposta_publica` têm a mesma leitura nesta fase** — não
há leitor externo. **Na fase 2, a policy do contato do portal exclui
`nota_interna`**, e a asserção disso nasce lá. Registrado como risco R3.

### 8.3 Escrita

**Todas as tabelas novas são seladas**, exceto `cliente_contatos`, cuja escrita é
por RLS com verbo `gerir_clientes` (o mesmo que a Fiscal deu para os dados do
cliente) e `with check` explícito.

---

## 9. UI

🔴 **A direção visual é desenhada com a skill `impeccable`** (única skill de
interface, `CLAUDE.md`) antes do plano de telas; esta seção é o **conteúdo**, não o
layout.

### 9.1 Aba Suporte (`/empresa/suporte`)

- **Fila**: filtros por setor, status, prioridade, responsável ("meus", "sem
  responsável"), estado de SLA. Ordenação padrão: **vence primeiro**.
- Cada linha: número, título, cliente, prioridade, nível, responsável, e **os dois
  relógios** (resposta, resolução) com o estado §6.4 em texto e cor — **nunca só
  cor**.
- Botões: **Abrir chamado**, **Pegar o próximo**.

### 9.2 Abrir chamado

Cliente → contato (com "cadastrar contato" inline) → contrato vigente (pré-seleciona
se só houver um) → setor → origem → prioridade → título/descrição. Mostra **antes de
gravar** os dois prazos que vão nascer.

### 9.3 Ficha do chamado

Cabeçalho com status, relógios, nível e responsável; linha do tempo das interações
(nota interna com fundo distinto e rótulo **"Nota interna — só a equipe vê"**);
caixa de registro com duas abas **"Registrar resposta ao cliente"** (subtítulo:
*"O Volt não envia mensagens. Registre aqui o que você respondeu por telefone,
WhatsApp ou e-mail."*) e **"Nota interna"**; bloco **Horas** com a lista de
apontamentos e o consumo do contrato (§7.2); ações de estado conforme §5.2.

### 9.4 Cliente e contrato

- Ficha do cliente: seção **Contatos**.
- Ficha do contrato: bloco **Pacote de horas** (as quatro colunas, a política de SLA,
  a barra de consumo do período) e **Fechamentos** (lista, fechar, reabrir).
- Emissão da fatura: seção **Horas excedentes a faturar** com os fechamentos
  pendentes do cliente, marcados por padrão.

### 9.5 Configuração

`/empresa/perfil/suporte` (molde de `perfil/fiscal`): calendários (janelas por dia,
feriados) e políticas (metas por prioridade, modo, dias para encerrar), com a
**prévia**: *"um chamado urgente aberto agora vence em …"*.

---

## 10. Verificação

### 10.1 Asserções da migration (Bloco M)

Pelo menos: as nove tabelas com RLS ligada; as seladas sem `insert/update/delete`
para `authenticated`; `anon` sem nada; toda função `security definer` com
`search_path = ''`; nenhuma checagem de permissão sem `coalesce` (grep no corpo);
`emitir_fatura` com **uma** assinatura e marcador `-- 0064 `; `contratos.sla_horas`
intacto; os dois verbos concedidos ao nível 1 protegido.

### 10.2 PGlite

Casos, cada um com **âncora positiva** (`feedback-teste-verde-falso`):
calendário (janela partida, feriado, fim de semana, virada de ano, fuso com mudança
de horário, calendário vazio → `22023`); pausa empurrando só a resolução; primeira
resposta por nota interna **não** cumpre; transições proibidas; decurso bloqueando
resposta; continuação; permissão por setor com `escopo = setor` (lê o seu, **não**
lê o do outro com releitura provando); tabela selada → `42501`; apontamento travado
após fechamento; FIFO de saldo com expiração; teto de saldo; período pulado
recusado; reabrir com fatura recusado; excedente virando item e `cancelar_fatura`
liberando; migração de `sla_horas` em horas corridas.

### 10.3 Unit

`somarMinutosUteis` com a **mesma tabela de casos** do PGlite; `slaDoChamado`;
`consumoDeHoras`; `transicoesPermitidas`.

### 10.4 Fumaça

**Um** teste de browser (`feedback-testes-de-fumaca-volt`): abrir chamado → registrar
resposta → apontar → ver a barra de consumo.

---

## 11. Aplicação em produção

Pré-condições: **`0061`/`0062` aplicadas** (T14 da Fiscal); fora do expediente;
autorização do dono na conversa. Sequência: `0063` sozinha → conferir os dois
valores no enum → `0064` instrução por instrução com ensaio a seco → foto de depois
(assinaturas de `emitir_fatura`, marcadores, grants, políticas criadas = contratos
com `sla_horas`) → deploy.

---

## 12. Riscos, em ordem de dano

| # | Risco | Rede |
|---|---|---|
| R1 | 🔴 Excedente faturado duas vezes (fechamento reaberto depois de faturado, ou item emitido sem gravar `fatura_item_id`) | mesma transação; reabrir recusado com fatura; caso PGlite |
| R2 | 🔴 SLA errado por calendário (fuso, feriado, janela) — número que o cliente cobra | função no banco + espelho TS com a mesma tabela de casos |
| R3 | 🔴 Nota interna vazando para o cliente na fase 2 | declarado aqui; a asserção nasce na spec da fase 2 |
| R4 | Apontamento editado depois de fechado, mudando margem e fatura | selada + `fechamento_id` travando + caso |
| R5 | Republicação de `emitir_fatura` deixando sobrecarga viva | `drop` da assinatura antiga na mesma transação + asserção de uma assinatura |
| R6 | `sla_horas` antigo reinterpretado como horas úteis, encurtando prazos já prometidos | migração em horas corridas, declarada |
| R7 | Chamado "encerrado por decurso" aceitando escrita | `status_efetivo_do_chamado` em toda RPC + caso |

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
| 242 | 🔴 Numeração: a `0063`/`0064` colidem com qualquer migration que a campanha Controladoria crie a partir de `origin/master` — **combinar a ordem antes de implementar a fase A** |

---

## 14. Assumido, revisar

1. ⚠️ **Metas do seed** (§4.5): 1 h/4 h, 4 h/2 d, 1 d/5 d, 2 d/10 d. São valores
   comuns em contrato de TI, **não** fato da Torres.
2. ⚠️ **`dias_para_encerrar` = 4** — o default do Zendesk.
3. ⚠️ **Teto de saldo e validade:** a coluna existe; o default na tela é **25% e 2
   períodos** (o meio da faixa de §2.5). Cada contrato decide.
4. ⚠️ **`sla_horas` migrado como horas corridas na prioridade normal** (§4.5).
5. ⚠️ **Fator de consumo por cargo**, default 1 (§7.1).
6. **Lista de origens** (§4.2) — inclui `reuniao`, que o mercado costuma chamar de
   "presencial/visita"; mantidas separadas porque consultoria registra reunião.

## 15. O que o dono não decidiu

1. Os **feriados municipais** e o expediente real da empresa dele.
2. Se o **excedente** é cobrado sempre ou só acima de uma tolerância (hoje: sempre).
3. Se quer contratar **domínio + provedor de e-mail** (destrava a dívida 234 e o
   `10.6`).
4. Qual **setor** é o de Suporte na empresa dele (a fila precisa de um).

## 16. Roteiro manual do dono (depois do deploy)

1. Em `perfil/suporte`, conferir o calendário padrão e cadastrar feriados. **PARE**
   se a prévia mostrar prazo que pula o fim de semana errado.
2. Numa ficha de contrato, preencher o pacote de horas.
3. Abrir um chamado para um cliente com esse contrato. **PARE** se os dois prazos
   mostrados não baterem com a política.
4. Registrar uma **nota interna** e conferir que o relógio de resposta **não**
   parou; depois uma resposta ao cliente e conferir que parou.
5. Pôr em "aguardando cliente", esperar alguns minutos, retomar. O prazo de
   resolução deve ter andado para frente.
6. Apontar horas acima da franquia. A barra deve mostrar excedente.
7. Com um usuário de escopo `setor` de **outro** setor: **PARE A FASE se ele vir o
   chamado.**
8. Depois do fim do período: fechar; tentar corrigir um apontamento (**PARE** se
   deixar); emitir a fatura com o excedente; tentar reabrir o fechamento (**PARE**
   se deixar).
9. Cancelar a fatura e conferir que o excedente voltou a "a faturar".
