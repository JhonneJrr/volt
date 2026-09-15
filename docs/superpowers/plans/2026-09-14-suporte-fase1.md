# Suporte fase 1 — chamado, SLA em horas úteis, apontamento único e pacote de horas — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recomendada) ou superpowers:executing-plans para executar este plano tarefa a tarefa. Os passos usam checkbox (`- [ ]`).

**Goal:** Fechar `8.1` abertura, `8.2` classificação e SLA, `8.3` triagem e atribuição, `8.4` atendimento N1–N3, `8.5` solução e homologação e `8.6` consumo do pacote de horas do setor **8** do mapa (`docs/MAPA-DE-PROCESSOS.md`): o chamado nasce do **cliente** com **contato** e **origem**, carrega um **snapshot** das metas de SLA, conta prazo em **horas úteis ou corridas por prioridade**, aceita **uma** entidade de apontamento (chamado **ou** projeto), e a hora vira dinheiro por **fechamento de período** (pacote) ou por **tempo e material** (sem contrato), consumida **na mesma transação** de `emitir_fatura`. 🔴 **Portal do cliente, `8.7` (CSAT) e e-mail de entrada ficam FORA** (§1.3 da spec).

**Architecture:** 🔴 **UM PAR de migrations** — `0063_verbos_suporte.sql` (só os dois `alter type`: `atender_chamados`, `gerir_suporte`) e `0064_suporte.sql` (o resto, numa transação), porque usar valor novo de enum na transação que o criou é `55P04`. A `0064` cria **sete enums**, **doze tabelas** (onze de domínio + a trilha `contrato_fechamento_eventos`), **uma view** `chamados_com_sla` (`security_invoker`), **cinco colunas** em `contratos` com as **duas listas de grant de coluna reconcedidas inteiras**, **uma coluna** em `cargos`, **cinco colunas de snapshot** em `contrato_aditivos`, **um gatilho** em `espacos`, as funções de calendário, as RPCs do ciclo, de configuração e de horas, e 🔴 **CINCO republicações** de função viva — `montar_linhas_de_fatura`, `emitir_fatura`, `previa_de_fatura`, `cancelar_fatura` e `registrar_aditivo_de_contrato` — quatro delas com **`drop` da assinatura antiga na mesma transação**. No app: **uma aba nova** (`/empresa/suporte`, a nav passa de **13 para 14** itens), a ficha do chamado, a configuração em `/empresa/perfil/suporte`, a seção Contatos na ficha do cliente, os blocos Pacote de horas e Fechamentos na ficha do contrato, as seções de horas no diálogo de emissão, **e um espelho TS do relógio** (`lib/suporte.ts`) só para a contagem regressiva, provado pela **mesma tabela de casos** do PGlite.

**Tech Stack:** Postgres 17.6 (Supabase) + PGlite **18.3** para provar SQL; React 19 + TypeScript strict, TanStack Query, Tailwind (tokens do tema empresa), Playwright (`playwright/test`, projetos `unit`, `visual-empresa`, `visual`).

**Spec:** `docs/superpowers/specs/2026-09-14-suporte-fase1-design.md`, **revisão 2** (999 linhas, 17 seções, HEAD `8a8a076` quando este plano foi escrito). Ela passou por **auditoria externa dupla com 22 achados incorporados** (§17). 🔴 **Não re-litigar o desenho.** As decisões do dono estão em §1.0 (**S1–S4**); o que a spec decidiu sozinha está em §14, *"assumido, revisar"* — **este plano EXECUTA, não RATIFICA**.

**Base:** worktree `C:\Users\felip\Documents\app financ\.claude\worktrees\suporte`, branch `worktree-suporte`, **HEAD `8a8a076`**. A `0061` e a `0062` estão **aplicadas em produção desde 14/09** e são **imutáveis**, assim como a `0057`, a `0058` e a `0060`.

---

## 🔴 Divergências spec × código — conferidas no arquivo, com a resolução

A spec mandou *"o plano confere"* em quatro pontos e deixou outros implícitos. **D13 e D14 entraram na revisão de 14/09 do plano** (revisão Claude M7/M8 e auditoria Codex, média 2). Cada linha abaixo foi lida no HEAD `8a8a076`. **Nenhuma re-litiga desenho: todas são fato de código que a spec não podia ver ou pediu para conferir.**

| # | O que a spec diz | O que o código diz (arquivo:linha) | Resolução, e por quê |
|---|---|---|---|
| **D1** | §4.9: "a RPC de registrar aditivo da `0058` é republicada com cinco parâmetros novos opcionais"; §7.8 só manda `drop` para `emitir_fatura` e `previa_de_fatura` | O nome real é **`public.registrar_aditivo_de_contrato(p_contrato uuid, p_tipo text, p_percentual numeric, p_valor_novo numeric, p_data_fim_nova date, p_vigencia date, p_indice text, p_observacao text) returns integer`** — `0058_contratos_fase2.sql:276-278`, grant em `:890` e `:893`. O `update` de efeito só toca `valor_periodo`/`data_fim` (`:452-465`). A guarda 4 chama `posso_gerir_contrato` **sem `coalesce`** (`:344`) | 🔴 **Acrescentar parâmetros MUDA a assinatura** — `create or replace` criaria sobrecarga viva. A `0064` faz **`drop function if exists public.registrar_aditivo_de_contrato(uuid, text, numeric, numeric, date, date, text, text)`** e recria com **treze** parâmetros (os cinco novos com `default null`, no fim). A republicação envolve a guarda 4 em `coalesce(..., false)` (doutrina do nulo). "A constraint de `contrato_aditivos` ganha cinco colunas" é lido como **a tabela** ganha cinco colunas `pacote_*` + **uma** constraint `contrato_aditivos_pacote_so_escopo`. **T6** |
| **D2** | §4.10: "entra na lista de colunas graváveis de `cargos` (mesmo molde de §4.9 **se** a escrita de `cargos` for por coluna — o plano confere)" | **A escrita de `cargos` é de TABELA INTEIRA**: `grant select, insert, update, delete on public.cargos to authenticated` (`0030_setores_e_cargos.sql:166`); quem recorta é a RLS (`cargos_update` republicada em `0045_hierarquia_de_cargos.sql:66-67` e `0047_escopo_na_hierarquia_de_cargos.sql:112-113`). Nenhuma migration posterior revoga coluna de `cargos` | **Nenhum grant de coluna para `cargos`.** A coluna `fator_consumo_horas` nasce com `not null default 1` e já é gravável por quem a policy deixa. ⚠️ **Não inventar `revoke`/`grant` de coluna aqui** — derrubaria a escrita de `nome`, `escopo` e `permissoes` que a tela de cargos usa hoje. **T3** |
| **D3** | §5.1: "reusa a função de vigência se ela já existir"; "confere o nome exato das colunas na `0057`" | **Não existe função de vigência de contrato.** O predicado `v_ja_vigorou := (status = 'vigente' and vigente_desde <= current_date)` é **copiado inline** em `0058:350-351`, `0057:981`, `0057:1106` e `0060:1031-1032` (o comentário de `0060:1020-1024` conta **cinco** consumidores). Colunas reais: **`vigente_desde date`** (`0057:196`), **`data_fim date`** (`0057:167`, nulo = indeterminada), `status public.status_contrato` (`0057:137`), `numero integer` nulo em rascunho (`0057:116`), `periodicidade text` com `check` em `('unica','mensal','trimestral','semestral','anual')` (`0057:153-154`), `setor_id uuid` nulável (`0057:129`) | **A `0064` cria `public.contrato_em_vigor_em(p_contrato uuid, p_data date) returns boolean`** com o predicado da spec (`status = 'vigente' and vigente_desde <= p_data and (data_fim is null or data_fim >= p_data)`). ⚠️ **As cinco cópias inline das fases anteriores NÃO são tocadas** — estão em funções aplicadas e imutáveis. **T3** (a função) + **T4** (o consumidor) |
| **D4** | §1.2 e §7.8: "**quatro** republicações" | A emissão e a prévia **não montam item nenhum**: as duas chamam `public.montar_linhas_de_fatura(p_cliente uuid, p_cobrancas uuid[], p_itens_avulsos jsonb, p_vencimento date)` (`0060:670-684`, chamada em `0062:2147` e `0062:2514`). Essa auxiliar **recusa fatura sem cobrança nem avulso** (guarda 8, `0060:802-807`), **recusa total zero** (guarda 11, `:1040`) e é **a única** que roda a alçada por setor (guarda 4, `:1006-1016`) | 🔴 **`montar_linhas_de_fatura` é a QUINTA republicação**, com `drop` da assinatura de quatro tipos. Sem ela, uma fatura **só de horas** morre na guarda 8, e montar as linhas de horas fora dela quebraria a paridade prévia × emissão que a `0060` (N6) garante **por estrutura**. A mensagem da guarda 8 **não muda** (o tradutor `services/faturamento.ts:502` a casa literal); só a condição passa a olhar as quatro listas. **T6** |
| **D5** | §7.6/§7.7: o item de horas carrega `contrato_id` do contrato (excedente) | A **D3** de `emitir_fatura` (`0062:2382-2458`) trata "**primeira fatura deste contrato**" como *existe item com este `contrato_id`* e, na primeira, **apaga as parcelas do pedido de origem**. Até a `0064`, todo item com `contrato_id` vinha de cobrança **pela montagem** — o avulso nasce com `contrato_id := null` (`0060:985-988`); a constraint `fatura_itens_cobranca_tem_contrato` (`0060:259-260`) prova só o inverso (cobrança ⇒ contrato). Um item de **excedente** seria contado como "primeira fatura" e dispararia a D3 | **A D3 passa a olhar só item com `cobranca_id is not null`** — no laço **e** no `exists` de `v_primeira`, em `emitir_fatura` e na leitura da D3 de `previa_de_fatura`. Para os itens de antes da `0064` o predicado é **idêntico** (todo item com contrato tinha cobrança). Preso pela asserção **M20** (T6, as duas pernas nas duas portas, com `\m` de início de palavra) **e pelo C47**, que emite horas de um contrato **nascido de pedido** e prova que as parcelas seguem vivas, com a âncora da primeira fatura de cobrança apagando-as. **T6** |
| **D6** | §4.7: "para cada espaço existente" e "pelo gatilho `after insert on public.espacos` para todo espaço criado depois" | `public.espacos` tem **`pessoal boolean`** (`0022_tenancy.sql:96`) e **o signup cria o espaço pessoal** dentro de `handle_new_user` (`0026_tipo_conta.sql:105`). Um gatilho sem recorte faria **todo signup** depender do seed de Suporte — se ele falhar, o GoTrue devolve 500 | 🔴 **O seed e o gatilho recortam `not pessoal`.** Suporte é do Volt Empresa; espaço pessoal não tem cliente, contrato nem fila. O risco R10 da spec ("gatilho impedindo criar empresa") continua coberto, e **o signup não passa a depender desta fase**. Caso **C4** com a âncora oposta (o pessoal NÃO ganha seed). **T3** |
| **D7** | §4.1: o pré-voo aborta "se alguma tabela desta fase já existe" | Todas as migrations desde a `0057` são **idempotentes** e as fases anteriores têm caso de reaplicação (`migration-0062.spec.ts:580`) | **O pré-voo faz o que a spec manda**: a `0064` **NÃO é reaplicável** e o caso **C7** prova a recusa (reaplicar → `55000` com a mensagem, e a primeira aplicação intacta). Os `if not exists` continuam no arquivo como rede. ⚠️ **Não "consertar" o pré-voo para aceitar reaplicação.** **T3** |
| **D8** | §10.4: fumaça "abrir chamado → registrar resposta → apontar → ver a barra de consumo" | A política vigente (memória `feedback-testes-de-fumaca-volt`, reescrita nas Global Constraints do plano Fiscal) é **"um teste de fumaça por fase, sem simular ponteiro nem formulário"** | **O smoke renderiza o ESTADO depois do fluxo**: a ficha de um chamado com a abertura, uma resposta registrada, um apontamento e a barra de consumo, por rede mockada, **sem cliques**. O fluxo em si é provado pelos casos PGlite **C14, C16, C31, C32** e pelo roteiro manual (§16, passos 3, 5 e 8). **T13** |
| **D9** | §4.15 lista as colunas de `contrato_saldo_consumos` e `contrato_fechamento_eventos` sem `espaco_id` | Toda tabela do Volt Empresa tem `espaco_id` para RLS e FK composta (molde `contrato_assinaturas`, `0057:380`) | **As duas ganham `espaco_id uuid not null`.** Sem ele a policy teria de subir por `exists` em duas tabelas, e a FK composta para `contrato_fechamentos_horas (espaco_id, id)` seria impossível. **T5** |
| **D10** | §4.13: `apontamentos.usuario_id not null` "quem trabalhou" | FK `not null` para `auth.users` com `on delete set null` é impossível, e `cascade` apagaria horas trabalhadas; a armadilha do Bloco B2 da `0032` (`0032:451-463`) é `deleteUser` falhando | **`usuario_id` NÃO tem FK para `auth.users`**, declarado no comentário da coluna. `criado_por` tem (nulável, `set null`). **T5** |
| **D11** | §9.4: "Emissão da fatura: seções **Horas excedentes a faturar** e **Atendimentos sem contrato a faturar**" | O diálogo de emissão (`DialogoEmitirFatura.tsx:60-71`) é aberto por `FaturamentoPage.tsx:199-208` **só para cliente com cobrança faturável** (`listarCobrancasFaturaveis`). Cliente com **só horas pendentes** nunca abre o diálogo | **A `0064` cria `public.horas_a_faturar(p_espaco uuid) returns jsonb`** (leitura, verbo `faturar`) e `FaturamentoPage` passa a listar o cliente que tem **cobrança OU horas** pendentes. **T5** (a função) + **T12** (a tela) |
| **D12** | §7.6/§7.7: o retorno de `emitir_fatura` e `previa_de_fatura` | `migration-0062.spec.ts` confere **as chaves exatas** dos dois retornos (`chaves` em `:1737` para a emissão e em `:1092` para a prévia) e as chaves de cada item da prévia | **Nenhuma chave nova** nos dois retornos nem nos itens da prévia. Os itens de horas entram em `itens` com as **mesmas nove chaves**. **T6** |
| **D13** | §4.14: `saldo_expira_apos = periodo_fim + (saldo_validade_periodos × intervalo da periodicidade)` | Os períodos são alinhados a `data_inicio` e terminam no dia anterior ao próximo início (`periodo_do_contrato`, T5). A soma literal sofre o arredondamento de fim de mês do Postgres: `date '2027-02-28' + interval '2 months'` = **28/04**, e o período que ela deveria cobrir termina em **30/04**. Como a elegibilidade do lote é `saldo_expira_apos >= periodo_fim` do consumidor (§7.3), o lote gerado em fevereiro **expiraria dois dias antes** do período que a validade promete — e o resultado mudaria conforme o comprimento do mês | **`saldo_expira_apos` grava o FIM do período que CONTÉM `periodo_fim + V × intervalo`** — o mesmo "V períodos seguintes" da spec, sem depender do tamanho do mês. É o que o C34 prova com data relativa ao relógio. **T5** |
| **D14** | §5.4: a continuação "copia cliente, contato, contrato e setor" | §5.1 exige "contrato em vigor na data de abertura" (a mesma guarda que `abrir_chamado` aplica, `contrato_em_vigor_em`) | **A continuação copia o contrato SÓ se ele ainda estiver em vigor hoje**; senão nasce avulsa (tempo e material, §3 P4). Copiar um contrato encerrado criaria um chamado que a guarda de vigência recusaria por qualquer outra porta. **T4** (C23) |

---

## 🔴 Os fatos que invalidam arquivo de fase anterior — medidos no HEAD `8a8a076`

**A regra que a Fiscal escreveu com sangue:** a lista da tarefa é **ponto de partida, nunca teto**; toda tarefa fecha com `npm run build`, `git status --short`, `git diff --stat` e **dois `grep` com padrões diferentes**, e **arquivo que o `grep` achar fora da lista ENTRA no commit**.

| # | O fato | Todos os arquivos que ele invalida (medidos) | Tarefa |
|---|---|---|---|
| **F1** | `permissao_cargo` ganha `atender_chamados` e `gerir_suporte` (**15 → 17**) | `supabase/migrations/0063_verbos_suporte.sql` (novo) · `rollback/0063_down.sql` (novo) · `app/src/lib/permissoes.ts` (`PERMISSOES` **e** `ROTULO_PERMISSAO`) · `app/tests/migration-0050.spec.ts` (`VERBOS_DO_ADMIN_HOJE` em `:88-95` **e** o docblock de `:74-86`, que hoje fala do "décimo sexto") · 🔴 `app/tests/visual/hierarquia.spec.ts:117` (título "os 15 verbos") e `:122` (`toHaveCount(15)`) · 🔴 `app/tests/visual-empresa/criar-cargo-uma-etapa.spec.ts:172` (comentário "Os quinze verbos") e `:173` (`toHaveCount(15)`) · `app/tests/permissoes.spec.ts` (deriva de `PERMISSOES` e de `verbosDoEnumNoBanco`, que lê os `alter type` do disco — **sem número literal**, conferido em `:96`) | **T2** |
| **F2** | 🔴 **A `0063` e a `0064` tornam IMPOSSÍVEL reaplicar a `0062` e a `0060` sobre o disco inteiro** — `bancoComMigrationsReais()` sem `ate` aplica `0063`/`0064`, e depois disso (a) a asserção 3 da `0062` afirma **15** verbos, (b) o `create or replace emitir_fatura` de **sete** tipos cria **sobrecarga** ao lado da de nove | `app/tests/migration-0062.spec.ts:581` (caso 24, reaplica a `0062` em `:615` e `:625`) e `:3505` (sonda R1, reaplica a `0060` em `:3531`) — os dois passam a **`bancoComMigrationsReais(62)`** (spec de época, molde de `helpers/pglite-rls.ts:95-111`). 🔴 **O caso 24 quebra JÁ na T2** (revisão I1): basta a `0063` no disco para a asserção 3 da `0062` (`0062:3928-3929`, `if v_n <> 15`) abortar a reaplicação | **T2** |
| **F3** | Os `rollback` que derrubam tabela referenciada por FK nova | `rollback/0051_down.sql:15` (`projetos` ← `apontamentos`) · `rollback/0052_down.sql:26` (`clientes` ← `cliente_contatos`, `chamados`) · `rollback/0057_down.sql:72` (`contratos` ← `chamados`, `contrato_fechamentos_horas`) · `rollback/0058_down.sql:70` (o `drop function` da assinatura de **oito** tipos não acha a de **treze**) · `rollback/0060_down.sql:77` (`fatura_itens` ← `apontamentos`, `contrato_fechamentos_horas`) · `rollback/0062_down.sql` (republica as RPCs com a assinatura antiga: **precisa rodar DEPOIS da `0064_down`**, e o cabeçalho passa a dizer isso) | **T3** (0051, 0052, 0057, 0060) + **T6** (0058, 0062) |
| **F4** | 🔴 **A nav ganha "Suporte" (13 → 14; sem `gerir_pessoas`, 12 → 13)** — `itensParaNav` (`app/src/features/empresa/itensDeNavegacao.ts`) | `tests/visual/empresa-shell.spec.ts:48,146` · `tests/visual-empresa/cadastro-pendente.spec.ts:171,282` · `espaco-ativo-admin.spec.ts:243,266` · `nav-gaveta.spec.ts:164,276` · `nav-por-permissao.spec.ts:65` (título), `:71` (12), `:97` (título), `:105` (13) · `nav-retratil.spec.ts:43,65,90,189,262` · `paleta.spec.ts:190,214` (12), `:236,248` (13) e `:241` (`rotulosDaBarra[12]` → `[13]`) e o título de `:220` ("13º destino") · `primeira-pessoa.spec.ts:198` (comentário), `:234,252,265` · `topbar-durante-resolucao-nav.spec.ts:98`. ⚠️ **NÃO são nav, e NÃO se tocam:** `estados-hierarquia.spec.ts:478` (12 pessoas), `dre-janela.spec.ts:38,58` (12 meses), `migration-*` (12 categorias/cobranças) | **T10** |
| **F5** | `emitir_fatura`, `previa_de_fatura` e `registrar_aditivo_de_contrato` ganham parâmetros | `app/src/types/database.ts:1681-1694` (Args do aditivo) e as Args de `emitir_fatura`/`previa_de_fatura` · `app/src/lib/services/faturamento.ts:383-440` · `app/src/lib/services/contratos.ts:365-378` · `traduzirErroDeFatura` (`faturamento.ts:569`) e `traduzirErroDeContrato` (`contratos.ts:612`) com as mensagens novas | **T7** |
| **F6** | A rota `/empresa/suporte` e `/empresa/perfil/suporte` existem | `app/src/routes/paths.ts` · `app/src/routes/router.tsx` (rotas protegidas em `:679-706` e a de preview no molde de `:568-587`) · `app/src/features/empresa/lazy.ts` · o cartão em `pages/PerfilPage.tsx` (molde do cartão Fiscal em `:187-215`) | **T9** (config) + **T10** (aba) |

---

## Contrato de encerramento — vale para TODAS as tarefas deste plano

Cada tarefa é despachada a um subagente. **O bloco abaixo entra no despacho de cada uma**, sem exceção. Fonte: `C:\Users\felip\.claude\scripts\moldes\contrato-de-encerramento.txt`.

```
REGRAS DE ENCERRAMENTO, valem acima de qualquer impulso de melhorar:

1. ENTREGUE E PARE. No momento em que o artefato pedido existir no caminho
   pedido e passar na conferência que eu listei, seu trabalho acabou. Escreva o
   relatório final e encerre o turno. Não volte para polir, não procure mais
   casos de borda, não faça uma segunda passada de qualidade que ninguém pediu.
2. NÃO CRIE SUBAGENTES. Você não despacha ninguém. Se a tarefa parecer grande
   demais para você sozinho, diga isso no relatório e encerre; quem decide
   dividir sou eu.
3. NÃO AMPLIE O ESCOPO. Se você encontrar algo fora do que eu pedi que pareça
   valer a pena, escreva no relatório em uma linha e NÃO faça.
4. UMA RODADA DE VERIFICAÇÃO, não duas. Conferir o que eu listei uma vez basta.
   Se a conferência passar, encerre; se falhar, conserte o que falhou e encerre.
5. NÃO ENCERRE ANUNCIANDO ESPERA, em nenhum idioma. Se você deixou algo em
   background, leia o resultado agora, em foreground, e só então encerre.

O relatório final é a última coisa que você produz. Depois dele, silêncio.
```

🔴 **E o parágrafo que esta fase acrescenta ao despacho de TODA tarefa:**

```
A SUITE INTEIRA NAO E SUA. Rode SOMENTE os arquivos que a sua tarefa nomeia,
com --project e o caminho do arquivo, em foreground e com timeout 600000:
  cd app && npx playwright test --project=unit tests/<arquivo>.spec.ts
  cd app && npx playwright test --project=visual-empresa tests/visual-empresa/<arquivo>.spec.ts
  cd app && npx playwright test --project=visual tests/visual/<arquivo>.spec.ts
NUNCA rode `npm test`, nunca `--project=visual-empresa` sem caminho de arquivo,
nunca `--project=visual` sem caminho, nunca duas suites ao mesmo tempo, nunca
com `| tail` (mascara o exit code -- leia a linha `N passed`/`N failed`).
O portao completo e do orquestrador, na tarefa de fecho.
```

---

## Quem executa cada tarefa — o modelo, e por quê

Regra de `docs/HARNESS.md:8-11,30`: **o modelo da sessão só orquestra**; execução vai para `Agent` com `model` explícito, **nunca `fork`**. `sonnet` para mecânico; 🔴 **`opus` para permissão (RLS), migração de motor e dado de produção**.

| Tarefa | Modelo | Por quê — uma linha |
|---|---|---|
| **T1** — `lib/suporte.ts` (puras + espelho do relógio) e o unit, com a tabela de casos **compartilhada** | `sonnet` | Decisão sem I/O presa por teste; roda primeiro porque T4 (PGlite), T9–T13 consomem |
| 🔴 **T2** — `0063`, `permissoes.ts`, os **quatro** arquivos de teste que o enum derruba e a época 62 de `migration-0062.spec.ts` | 🔴 **`opus`** | **Verbo de permissão** e motor de enum com `55P04` do outro lado |
| 🔴 **T3** — `0064` parte 1: pré-voo, enums, configuração, contatos, colunas e grants de `contratos`, `cargos`, seed + gatilho, migração de `sla_horas`, concessão retroativa | 🔴 **`opus`** | **RLS, privilégio de coluna em tabela viva e dado de produção migrado** (R4, R8, R10) |
| 🔴 **T4** — `0064` parte 2: `chamados`, interações, calendário, snapshot, ciclo, view, RLS | 🔴 **`opus`** | **É o número que o cliente cobra (R2) e é RLS por escopo** (`setor`/`proprios`) |
| 🔴 **T5** — `0064` parte 3: apontamentos, fechamentos, lotes FIFO, eventos, RPCs de horas, `cancelar_chamado`, `horas_a_faturar` | 🔴 **`opus`** | **Dinheiro (R1, R5)** e trava que só a transação garante |
| 🔴 **T6** — `0064` parte 4: as **cinco** republicações com `drop` + os casos de faturamento e aditivo | 🔴 **`opus`** | 🔴 **Função VIVA em produção e dinheiro** (R1, R6) |
| **T7** — `types/database.ts` + `services/suporte.ts` + alterações em `clientes`, `contratos`, `faturamento` | `sonnet` | Tradução de schema para TS, com as armadilhas de embed declaradas |
| **T8** — `hooks/useSuporte.ts` | `sonnet` | Molde existente (`useContratos.ts`) |
| **T9** — `/empresa/perfil/suporte` (calendários, feriados, políticas, hora avulsa, prévia) | `sonnet` (+ skill `impeccable`) | UI dentro do produto (`docs/HARNESS.md:393-397`) |
| **T10** — aba Suporte: fila, "Abrir chamado", "Pegar o próximo", nav 13 → 14 | `sonnet` (+ skill `impeccable`) | idem, e as contagens de nav (F4) |
| **T11** — ficha do chamado + apontamento | `sonnet` (+ skill `impeccable`) | idem |
| **T12** — Contatos no cliente + Pacote de horas e Fechamentos no contrato + horas na emissão | `sonnet` (+ skill `impeccable`) | idem |
| **T13** — o smoke de browser (arquivo novo) | `sonnet` | Um arquivo, sem ponteiro (D8) |
| **T14** — fecho: portão do orquestrador, sonda de compilação, mapa (setor 8), ROADMAP (233–244), `PENDENTE-DO-DONO`, `RETOMAR-AQUI`, memória | `sonnet` (portão: **orquestrador**) | `docs/HARNESS.md:29` põe a sonda no barato |
| **T15** — aplicar `0063` e `0064` em produção | — | 🔴 **FORA da execução. Exige autorização do dono na hora** |

**Ordem de execução:** T1 → T2 → T3 → T4 → T5 → T6 → T7 → T8 → T9 → T10 → T11 → T12 → T13 → T14.

> ### 🔴 Por que a `0064` foi partida em QUATRO tarefas, e por que isso NÃO é cortar escopo
>
> **O arquivo é um só e a transação é uma só** — a partição é do trabalho. As fronteiras são de natureza:
>
> | Tarefa | A fronteira | O que ela prova sozinha |
> |---|---|---|
> | **T3** | **o que existe antes do primeiro chamado** | configuração semeada, contatos, grants de coluna de `contratos`, `sla_horas` migrado, verbos concedidos |
> | **T4** | **o chamado e o relógio — nada de hora trabalhada** | o prazo é o do snapshot, a pausa só empurra a resolução, o escopo recorta a fila |
> | **T5** | **a hora trabalhada até virar fechamento — nada de fatura** | apontamento trava, FIFO, refechamento com trilha |
> | **T6** | 🔴 **a primeira vez que função VIVA é tocada** | a hora vira item de fatura na mesma transação e volta com o cancelamento |
>
> 🔴 **A prova de que o corte é seguro:** ao fim de cada uma a migration **aplica limpa**, `migration-0064.spec.ts` roda verde e o repositório compila. Cada tarefa escreve no seu bloco e **deixa marcador de comentário** onde a seguinte insere:
> ```
> -- === Bloco T4: chamados, calendario e ciclo -- ESCRITO NA T4. NAO REMOVER. ===
> -- === Bloco T5: apontamentos e horas -- ESCRITO NA T5. NAO REMOVER. ===
> -- === Bloco T6: as CINCO republicacoes -- ESCRITO NA T6. NAO REMOVER. ===
> -- === Bloco RLS-T4 === / -- === Bloco RLS-T5 ===
> -- === Bloco GRANTS-T4 === / -- === Bloco GRANTS-T5 === / -- === Bloco GRANTS-T6 ===
> -- === Bloco M-T4 === / -- === Bloco M-T5 === / -- === Bloco M-T6 ===
> ```
> ⚠️ **A ordem dos blocos DENTRO do arquivo:** 0 pré-voo → A enums → B auxiliares puras → C tabelas de configuração e contatos → D colunas de `contratos`/`cargos` → **T4** → **T5** → **T6** → E seed, gatilho e migração de `sla_horas` → RLS (T3, T4, T5) → GRANTS (T3, T4, T5, T6) → L2 concessão → M (T3, T4, T5, T6). 🔴 **Funções vêm antes de quem as chama no mesmo arquivo** só por clareza — `plpgsql` não resolve nome de tabela na criação, mas **`language sql` resolve**, e uma função `sql` que cite tabela ainda não criada aborta com `42P01`.

---

## Global Constraints

Valem para **todas** as tarefas. Cada tarefa herda esta seção inteira.

### Banco e migration

- 🔴 **DUAS migrations. A `0063` é UMA INSTRUÇÃO POR VERBO E NADA MAIS** (§4.0): nem `comment on`, nem `update`, nem texto executável que mencione `'atender_chamados'` ou `'gerir_suporte'`. Molde literal de `0061_verbos_fiscais.sql`.
- 🔴 **Os sete enums novos nascem na `0064` e são usados nela** — `create type` seguido de uso é permitido (medido no caso 1 da `0062`); o que o `55P04` proíbe é usar **valor acrescentado a enum preexistente**.
- 🔴 **O pré-voo confere os verbos por `pg_enum`, NUNCA por cast** — `'atender_chamados'::public.permissao_cargo` num banco sem a `0063` levanta `22P02` no próprio teste.
- 🔴 **A `0064` não é reaplicável** (D7): o pré-voo recusa se qualquer das doze tabelas já existir.
- 🔴 **Tabela nova nasce só com `select`** (dívida 130): `grant select` explícito, e nas seladas `revoke insert, update, delete` de `authenticated` + `revoke all` de `anon`. **Seladas desta fase (onze):** `chamados`, `chamado_interacoes`, `apontamentos`, `contrato_fechamentos_horas`, `contrato_saldo_consumos`, `contrato_fechamento_eventos`, `calendarios_expediente`, `feriados`, `politicas_sla`, `politica_sla_metas`, `suporte_configuracoes`. **A única com escrita por RLS:** `cliente_contatos` (grant de coluna, sem `delete`).
- 🔴 **Toda função nasce com `EXECUTE` para `PUBLIC`.** Toda RPC leva `revoke all ... from public, anon, authenticated` **e então** `grant execute ... to authenticated`, **assinatura completa em cada linha**. **As auxiliares internas não ganham grant nenhum** (molde `montar_linhas_de_fatura`, `0060:2117`). **Exceção declarada:** `status_efetivo_do_chamado(public.chamados)` e `estado_de_sla(...)` recebem `grant execute` a `authenticated` porque a view `chamados_com_sla` é `security_invoker` e as chama **com o papel de quem lê**.
- 🔴 **Toda função `security definer` tem `set search_path = ''`** e qualifica tudo com `public.`/`pg_catalog.`.
- 🔴 **Toda chamada a `posso_no_setor`, `posso_gerir_contrato`, `membro_pode_no_setor` e `contrato_em_vigor_em` dentro de `if not` leva `coalesce(..., false)`**, sem exceção (FAIL-OPEN medido em 09/09, `CLAUDE.md`). **A asserção M14 lê `pg_get_functiondef` e aborta se achar `if not public.posso_no_setor` sem `coalesce`.**
- 🔴 **A perna `is null` vem EXPLÍCITA E PRIMEIRO em toda guarda de argumento**, com `22023`. **Onde o nulo É DADO, isso vai escrito na linha de cima** (ex.: `p_responsavel` nulo em `atribuir_chamado` = devolver à fila; `valor_hora_avulsa` nulo = tempo sem contrato não faturável).
- **Arquivo em ASCII puro.** 🔴 **`raise exception U&'...'` NÃO compila (`42601`)**: todo texto acentuado mora em constante `declare` (`c_x constant text := U&'...'`) e sai por `'%'`. Travessão é `\2014`, "×" é `\00D7`, "›" é `\203A`.
- 🔴 **Todo `alter table ... add constraint` vai dentro de `do $$ begin if not exists (select 1 from pg_constraint where conname = '...') then ... end if; end $$;`.**
- 🔴 **Índice único `(espaco_id, id)` no alvo ANTES da FK composta** (lição do `42830`).
- 🔴 **`contratos` tem gatilho de congelamento** (`contrato_congelado`, `0057:427-514`): todo `update` em contrato fora de rascunho — a migração de `sla_horas`, o aditivo — liga `perform pg_catalog.set_config('contratos.motor', 'on', true)` **antes** e, na migration, desliga com `''` **depois**. ⚠️ **FK nova para `contratos` com `on delete set null` NÃO se usa**: o `set null` passa pelo gatilho e morre em `42501` (as sete colunas liberadas estão em `c_vinculos`, `0057:442-444`). `politica_sla_id` usa **`restrict`**.
- 🔴 **Grant fino DEPOIS do martelo, no mesmo bloco.** As duas listas de coluna de `contratos` são **reescritas inteiras** (`revoke insert, update` de tabela → `grant insert (20 colunas)` e `grant update (19 colunas)`), no fim do Bloco GRANTS-T3.
- 🔴 **Intervalo de período nunca soma inteiro a data**: `public.passo_da_periodicidade(text) returns interval` (`'mensal'` → `interval '1 month'` …) e `(data + k * passo)::date`. **Nunca `timestamptz + integer`**: `make_interval(mins => ...)`/`make_interval(days => ...)`.
- 🔴 **Nenhuma data de negócio por `now()` relida**: a RPC lê `now()` uma vez (é a hora da transação) e o `criado_em` do chamado é o que a fórmula de §6.5 usa.
- **PGlite 18.3 × produção 17.6:** `on delete restrict` viola com **`23001`** aqui e **`23503`** lá — **trate os dois**.
- 🔴 **NENHUMA tarefa de execução aplica migration em produção.** A aplicação é a **T15**, com o dono autorizando **na hora, naquela conversa**.

### Código

- `lib/` é a **única porta** ao backend. Componentes não importam `@supabase/supabase-js`.
- **Nenhuma checagem de permissão do lado do app.** A UI **não oferece** o que a policy recusaria — conveniência de exibição por `temVerbo` (molde `ClientesDoEspaco.tsx:25`), nunca segurança.
- 🔴 **O relógio mora no banco.** `somarMinutos` (T1) existe **só para a contagem regressiva na tela**; toda data gravada vem do servidor. **A T14 confere por `grep` que nenhum service ou hook grava vencimento calculado no cliente.**
- 🔴 **A fila, os filtros e a ficha leem `status_efetivo` de `chamados_com_sla`, NUNCA `status` cru** (§3 P3). **A T14 confere por `grep`** que nenhum `.from('chamados')` existe em `app/src`.
- 🔴 **Estado de SLA nunca só por cor**: todo selo tem o texto de `rotuloEstadoSla` (§9.1).
- **Somas de dinheiro em centavos inteiros** (`Math.round(v * 100)`); horas em **centésimos de hora inteiros** (`Math.round(h * 100)`).
- 🔴 **Data só-data sai por `split` da string ISO, NUNCA por `new Date(iso)`.**
- 🔴 **Embed do PostgREST: a DIREÇÃO da FK decide a forma.** `cliente:clientes(nome)` e `contato:cliente_contatos(nome)` a partir de `chamados` são **para-um → OBJETO** (`linha.cliente?.nome`, sem `[0]`).
- TypeScript strict; zero avisos novos de `jsx-a11y`.

### Testes

- **Unit nas puras** + **PGlite** + **UM (1) smoke de browser** para a fase. ⚠️ **Exceções declaradas:** a T2 e a T10 **editam contagens** em testes de browser existentes (F1, F4) — atualização, não teste novo.
- 🔴 **Todo `expect` negativo tem âncora positiva na mesma prova**, e toda asserção responde por escrito, no comentário de cima: **"consegue ficar vermelha? por qual entrada?"**.
- 🔴 **Datas relativas ao relógio do banco**, com **UMA exceção declarada**: a tabela de casos do calendário (`app/tests/fixtures/casos-calendario-sla.json`) usa datas literais **porque fim de semana, feriado, virada de ano e mudança de horário de verão são fatos do calendário** — e a asserção compara o **instante calculado**, nunca "hoje".
- 🔴 **RLS FILTRA em `update`/`delete` onde o papel TEM o privilégio; nas seladas o grant revoga e `42501` é o certo.** Antes de escrever a asserção, veja o bloco de grants.
- 🔴 **Subagente roda por ARQUIVO.** A suíte completa é do **orquestrador**, na T14.
- 🔴 **Vermelho pré-implementação colado no relatório** (`docs/HARNESS.md:154`).
- 🔴 **Migration é uma transação: o Bloco M nasce PARCIAL** e cresce T3 → T4 → T5 → T6, aferindo **só o que existe** (`docs/HARNESS.md:175-191`).
- 🔴 **`migration-0064.spec.ts` NÃO importa de `migration-0062.spec.ts`**: importar um `.spec.ts` registra os `test()` dele de novo. As fábricas desta fase nascem no próprio arquivo (T3).

### Commits

- **Um commit por tarefa**, mensagem em **pt-BR sem acento**, 🔴 **sem `Co-Authored-By` e sem NENHUMA menção a IA**.
- 🔴 **NENHUM `git push`.**
- **Índice do git é compartilhado no worktree**: enquanto um agente commita, ninguém mais faz `git add`/`commit`.

### Textos fixos (copiar literalmente)

| Onde | Texto |
|---|---|
| Rótulos dos verbos na tela de cargos | `Atender chamados de suporte` · `Configurar o suporte (expediente, SLA e hora avulsa)` |
| Item de nav | `Suporte` |
| Botões da fila | `Abrir chamado` · `Pegar o próximo` |
| Abas da caixa de registro | `Registrar resposta ao cliente` · `Nota interna` |
| Subtítulo da aba de resposta | `O Volt não envia mensagens. Registre aqui o que você respondeu por telefone, WhatsApp ou e-mail.` |
| Rótulo da nota interna na linha do tempo | `Nota interna — só a equipe vê` |
| Aviso antes de mudar prioridade (vencimento no passado) | `Com essa prioridade o prazo de resolução já passou — o chamado vai aparecer como estourado.` |
| Seções da ficha do contrato | `Pacote de horas` · `Fechamentos` |
| Seções do diálogo de emissão | `Horas excedentes a faturar` · `Atendimentos sem contrato a faturar` |
| Seção da ficha do cliente | `Contatos` |
| Prévia da configuração | `um chamado urgente aberto agora vence em …` (o `…` é a data formatada `DD/MM/AAAA HH:MM`) |
| Estados de SLA (`rotuloEstadoSla`) | `no_prazo` → `No prazo` · `em_risco` → `Em risco` · `estourado` → `Estourado` · `cumprido` → `Cumprido` · `cumprido_com_atraso` → `Cumprido com atraso` · `pausado` → `Pausado` |
| Status (`rotuloStatusChamado`) | `novo` → `Novo` · `em_atendimento` → `Em atendimento` · `aguardando_cliente` → `Aguardando cliente` · `resolvido` → `Resolvido` · `encerrado` → `Encerrado` · `cancelado` → `Cancelado` |
| Prioridades | `baixa` → `Baixa` · `normal` → `Normal` · `alta` → `Alta` · `urgente` → `Urgente` |
| Origens | `telefone` → `Telefone` · `whatsapp` → `WhatsApp` · `email` → `E-mail` · `presencial` → `Presencial` · `reuniao` → `Reunião` · `interno` → `Interno` |
| Card em `/empresa/perfil` | título `Suporte da empresa` · subtítulo `Expediente, feriados, metas de SLA e valor da hora avulsa` |

### Degradação enquanto as migrations não estiverem em produção

`ehTabelaAusente` (`app/src/lib/tabelaAusente.ts`) já reconhece `PGRST205`, `PGRST204`, `42P01`, `PGRST202` e `42883`. As telas **novas** usam o estado "ainda não disponível" quando o erro for de tabela/função ausente. 🔴 **Mas as TRÊS chamadas novas em telas VELHAS** (`emitirFatura`/`previaDeFatura` com `p_fechamentos`/`p_apontamentos`, e `registrarAditivo` com os cinco parâmetros) **mandariam parâmetro que a função antiga não tem → `PGRST202`** e derrubariam a emissão que hoje funciona. **Regra do T7:** os services só incluem os parâmetros novos **quando a lista não for vazia / o valor não for nulo** — com listas vazias e pacote nulo, o corpo da chamada é **byte a byte o de hoje**. E a regra da T15 continua: **migration primeiro, deploy depois**.

### Pisos do portão de fecho

| Suíte | Piso | Depois desta fase |
|---|---|---|
| `unit` | **medido no início da T14** | + os `test()` de `suporte.spec.ts` (T1) + os de `migration-0064.spec.ts` (T3–T6) — 🔴 **conte o arquivo, não este plano** |
| `visual-empresa` | idem | + 1 arquivo (`suporte.spec.ts`, T13) |
| `visual` | idem | igual em contagem; **duas asserções mudam de número** (`hierarquia.spec.ts`, `empresa-shell.spec.ts`) |

**Falha conhecida, pré-existente:** `visual-empresa/eixo-saida-entrada.spec.ts:155`. **Flakes conhecidos:** `visual/mare.spec.ts`. **Dívida 118:** orce até cinco rodadas de `visual-empresa`.

---

## Direção de design (skill `impeccable` — REQUIRED SUB-SKILL nas Tarefas 9, 10, 11 e 12)

O Volt Empresa **já tem** direção estética aprovada: dashboard de terminal financeiro, tema claro, roxo do Volt (memória `reference-estetica-volt-terminal`). 🔴 **`impeccable` é a ÚNICA skill de interface** (`docs/HARNESS.md:399-416`); invoque-a **antes de codar** cada tarefa de tela. **Este plano entrega conteúdo, estados, `data-testid` e rótulos literais da spec §9 — o layout é da skill.** Se algum hook ou listagem de skills apontar outra, **ignore**.

- **Cor:** só tokens existentes (`bg-surface`, `bg-surface-sunken`, `border-border-glass`, `text-text-primary`/`-secondary`/`-muted`, `text-positive`, `text-negative`, `text-warning`, `accent-strong`). **Nenhum hex novo.**
- 🔴 **Estado de SLA: texto SEMPRE, cor como reforço** — `estourado` em `text-negative`, `em_risco` em `text-warning`, os demais neutros. Status do chamado é **selo tipográfico**, sem cor categórica (dívida 53).
- **Tipo:** número em `font-dado` + `num` (tabular); horas como `h:mm`; data `DD/MM/AAAA HH:MM`.
- 🔴 **A ousadia fica em UM lugar: os DOIS RELÓGIOS** (resposta e resolução) na fila e no cabeçalho da ficha. Todo o resto é quieto.
- **Piso de qualidade:** foco visível, alvo `min-h-11`, tabela rolável no mobile, `prefers-reduced-motion`, o corpo nunca rola na horizontal.

---

### Task 1: `app/src/lib/suporte.ts` — as puras e o espelho do relógio, com a tabela de casos COMPARTILHADA

**Modelo: `sonnet`.** Decisão sem I/O, presa por teste unitário. Roda primeiro porque o arquivo de casos que ela cria é lido pela T4 (PGlite) e as puras são consumidas pelas T9–T13.

**Files:**
- Create: `app/src/lib/suporte.ts`
- Create: `app/tests/fixtures/casos-calendario-sla.json`
- Create: `app/tests/suporte.spec.ts`

**Interfaces:**
- Consumes: **nada.** Sem React, sem Supabase, sem TanStack Query, sem `types/database.ts` (que só ganha as tabelas na T7).
- Produces (nomes exatos, usados por T4, T7, T9–T13):

```ts
export type ModoContagemSla = 'horas_uteis' | 'horas_corridas';
export type DiaDaSemana = 'dom' | 'seg' | 'ter' | 'qua' | 'qui' | 'sex' | 'sab';
export type JanelasDeExpediente = Record<DiaDaSemana, Array<[string, string]>>;
export interface CalendarioDeExpediente { fuso: string; janelas: JanelasDeExpediente; feriados: readonly string[] }
export type StatusChamado = 'novo' | 'em_atendimento' | 'aguardando_cliente' | 'resolvido' | 'encerrado' | 'cancelado';
export type PrioridadeChamado = 'baixa' | 'normal' | 'alta' | 'urgente';
export type NivelAtendimento = 'n1' | 'n2' | 'n3';
export type OrigemChamado = 'telefone' | 'whatsapp' | 'email' | 'presencial' | 'reuniao' | 'interno';
export type EstadoDeSla = 'no_prazo' | 'em_risco' | 'estourado' | 'cumprido' | 'cumprido_com_atraso' | 'pausado';
export type AcaoDeChamado = 'responder' | 'abrir_continuacao' | 'aguardar_cliente' | 'retomar' | 'resolver'
  | 'homologar' | 'reabrir' | 'cancelar' | 'escalonar' | 'atribuir' | 'mudar_prioridade' | 'apontar';

export function somarMinutos(inicioIso: string, minutos: number, modo: ModoContagemSla, cal: CalendarioDeExpediente): string;
export function minutosEntre(deIso: string, ateIso: string, modo: ModoContagemSla, cal: CalendarioDeExpediente): number;
export function estadoDeSla(e: { inicio: string; venceEm: string | null; cumpridoEm: string | null; pausado: boolean; agora: string }): EstadoDeSla | null;
export function slaDoChamado(c: LinhaDeSla, agoraIso: string): { resposta: EstadoDeSla | null; resolucao: EstadoDeSla | null };
export function transicoesPermitidas(status: StatusChamado, temPrimeiraResposta: boolean): AcaoDeChamado[];
export function consumoDeHoras(e: { franquiaHoras: number | string; consumidoHoras: number | string; saldoDisponivelHoras: number | string }): ConsumoDeHoras;
export function formatarMinutos(minutos: number): string;          // 'h:mm'
export const ROTULO_ESTADO_SLA: Record<EstadoDeSla, string>;
export const ROTULO_STATUS_CHAMADO: Record<StatusChamado, string>;
export const ROTULO_PRIORIDADE: Record<PrioridadeChamado, string>;
export const ROTULO_ORIGEM: Record<OrigemChamado, string>;
```

> ### 🔴 Por que o espelho existe, e o que ele NÃO faz
>
> A verdade do prazo é `public.somar_minutos` (T4). **`somarMinutos` existe só para a contagem regressiva na tela** (§6.1): sem ele a fila teria de perguntar ao banco a cada segundo. Ele **nunca grava** nada — a T14 confere por `grep`. **A prova de que os dois não divergem é a tabela de casos compartilhada**: o mesmo JSON roda aqui e no PGlite (caso **C10** da T4). Mudar um caso muda os dois testes.
>
> ⚠️ **O fuso é resolvido por `Intl.DateTimeFormat`** (o Node do CI tem ICU completo), em duas passadas — a hora de parede local vira instante por `parede − offset(palpite)`. É o mesmo algoritmo do `timestamp at time zone` do Postgres para horários que existem; nenhum caso usa horário inexistente (a janela de 02:00 da mudança de horário não está em calendário nenhum).
>
> ⚠️ **"Em risco" é a razão de RELÓGIO DE PAREDE** — `(vence − agora) ≤ 0,2 × (vence − início)` —, idêntica em `estado_de_sla` (SQL, T4). A spec diz "≤ 20% do prazo restante" sem fixar a base; a base de parede é a que as duas pontas conseguem calcular sem o calendário, e **é a mesma nas duas**.

- [ ] **Step 1: Escrever a tabela de casos `app/tests/fixtures/casos-calendario-sla.json`**

🔴 **A exceção declarada à regra de datas relativas:** fim de semana, feriado, virada de ano e mudança de horário de verão são **fatos do calendário**, e só existem em datas literais. Conferido: 14/09/2026 é segunda; 18/09 é sexta; 31/12/2026 é quinta; 01/11/2026 é domingo (fim do horário de verão nos EUA).

```json
{
  "calendarios": {
    "padrao_sp": {
      "fuso": "America/Sao_Paulo",
      "janelas": {
        "dom": [],
        "seg": [["08:00", "12:00"], ["13:00", "18:00"]],
        "ter": [["08:00", "12:00"], ["13:00", "18:00"]],
        "qua": [["08:00", "12:00"], ["13:00", "18:00"]],
        "qui": [["08:00", "12:00"], ["13:00", "18:00"]],
        "sex": [["08:00", "12:00"], ["13:00", "18:00"]],
        "sab": []
      }
    },
    "comercial_ny": {
      "fuso": "America/New_York",
      "janelas": {
        "dom": [],
        "seg": [["09:00", "17:00"]],
        "ter": [["09:00", "17:00"]],
        "qua": [["09:00", "17:00"]],
        "qui": [["09:00", "17:00"]],
        "sex": [["09:00", "17:00"]],
        "sab": []
      }
    }
  },
  "somar": [
    { "nome": "janela partida: 11h30 de segunda + 60 uteis pula o almoco", "calendario": "padrao_sp", "feriados": [], "inicio": "2026-09-14T14:30:00Z", "minutos": 60, "modo": "horas_uteis", "esperado": "2026-09-14T16:30:00Z" },
    { "nome": "fim de semana: sexta 17h + 120 uteis cai na segunda 9h", "calendario": "padrao_sp", "feriados": [], "inicio": "2026-09-18T20:00:00Z", "minutos": 120, "modo": "horas_uteis", "esperado": "2026-09-21T12:00:00Z" },
    { "nome": "feriado: a mesma sexta com a segunda feriado cai na terca 9h", "calendario": "padrao_sp", "feriados": ["2026-09-21"], "inicio": "2026-09-18T20:00:00Z", "minutos": 120, "modo": "horas_uteis", "esperado": "2026-09-22T12:00:00Z" },
    { "nome": "virada de ano: 31/12 17h30 + 60 com 01/01 feriado cai em 04/01 8h30", "calendario": "padrao_sp", "feriados": ["2027-01-01"], "inicio": "2026-12-31T20:30:00Z", "minutos": 60, "modo": "horas_uteis", "esperado": "2027-01-04T11:30:00Z" },
    { "nome": "antes do expediente: 6h + 60 uteis vence 9h", "calendario": "padrao_sp", "feriados": [], "inicio": "2026-09-14T09:00:00Z", "minutos": 60, "modo": "horas_uteis", "esperado": "2026-09-14T12:00:00Z" },
    { "nome": "zero minuto devolve o proprio inicio, mesmo fora do expediente", "calendario": "padrao_sp", "feriados": [], "inicio": "2026-09-19T15:00:00Z", "minutos": 0, "modo": "horas_uteis", "esperado": "2026-09-19T15:00:00Z" },
    { "nome": "horas corridas na mesma politica: sexta 17h + 120 corridas vence sexta 19h", "calendario": "padrao_sp", "feriados": [], "inicio": "2026-09-18T20:00:00Z", "minutos": 120, "modo": "horas_corridas", "esperado": "2026-09-18T22:00:00Z" },
    { "nome": "fuso com mudanca de horario: NY sexta 16h EDT + 120 uteis vence segunda 10h EST", "calendario": "comercial_ny", "feriados": [], "inicio": "2026-10-30T20:00:00Z", "minutos": 120, "modo": "horas_uteis", "esperado": "2026-11-02T15:00:00Z" }
  ],
  "entre": [
    { "nome": "pausa de sexta 17h a segunda 9h vale 120 uteis", "calendario": "padrao_sp", "feriados": [], "de": "2026-09-18T20:00:00Z", "ate": "2026-09-21T12:00:00Z", "modo": "horas_uteis", "esperado": 120 },
    { "nome": "a mesma pausa vale 3840 corridas", "calendario": "padrao_sp", "feriados": [], "de": "2026-09-18T20:00:00Z", "ate": "2026-09-21T12:00:00Z", "modo": "horas_corridas", "esperado": 3840 },
    { "nome": "pausa atravessando a mudanca de horario em NY vale 120 uteis", "calendario": "comercial_ny", "feriados": [], "de": "2026-10-30T20:00:00Z", "ate": "2026-11-02T15:00:00Z", "modo": "horas_uteis", "esperado": 120 },
    { "nome": "fim antes do inicio vale zero", "calendario": "padrao_sp", "feriados": [], "de": "2026-09-21T12:00:00Z", "ate": "2026-09-18T20:00:00Z", "modo": "horas_uteis", "esperado": 0 }
  ]
}
```

- [ ] **Step 2: Escrever `app/tests/suporte.spec.ts` — e vê-lo falhar**

```ts
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'playwright/test';
import {
  ROTULO_ESTADO_SLA,
  ROTULO_ORIGEM,
  ROTULO_PRIORIDADE,
  ROTULO_STATUS_CHAMADO,
  consumoDeHoras,
  estadoDeSla,
  formatarMinutos,
  minutosEntre,
  slaDoChamado,
  somarMinutos,
  transicoesPermitidas,
  type CalendarioDeExpediente,
  type JanelasDeExpediente,
  type ModoContagemSla,
} from '../src/lib/suporte';

/**
 * As puras da fase Suporte (setor 8, `8.2` e `8.6`). A TABELA DE CASOS do
 * calendario e LIDA DO MESMO ARQUIVO que `migration-0064.spec.ts` (caso C10)
 * roda contra `public.somar_minutos` -- e isso que prova que o espelho da tela
 * nao diverge do banco. As datas literais moram SO no JSON, e o motivo esta
 * escrito no plano (T1, Step 1): sao fatos do calendario.
 */

type Fixture = {
  calendarios: Record<string, { fuso: string; janelas: JanelasDeExpediente }>;
  somar: Array<{ nome: string; calendario: string; feriados: string[]; inicio: string; minutos: number; modo: ModoContagemSla; esperado: string }>;
  entre: Array<{ nome: string; calendario: string; feriados: string[]; de: string; ate: string; modo: ModoContagemSla; esperado: number }>;
};

const CASOS = JSON.parse(
  readFileSync(join(process.cwd(), 'tests', 'fixtures', 'casos-calendario-sla.json'), 'utf8'),
) as Fixture;

function calendario(nome: string, feriados: string[]): CalendarioDeExpediente {
  const c = CASOS.calendarios[nome];
  return { fuso: c.fuso, janelas: c.janelas, feriados };
}

// Ancora de que a tabela foi lida: sem ela, um JSON vazio faria os lacos
// abaixo passarem sem afirmar nada. Fica vermelha se alguem esvaziar a tabela.
test('a tabela compartilhada tem os oito casos de somar e os quatro de entre', () => {
  expect(CASOS.somar).toHaveLength(8);
  expect(CASOS.entre).toHaveLength(4);
});

for (const caso of CASOS.somar) {
  // Fica vermelha por: janela lida fora de ordem, feriado ignorado, fuso
  // resolvido em UTC (o caso de NY erra por 1h), ou modo trocado.
  test(`somarMinutos -- ${caso.nome}`, () => {
    const r = somarMinutos(caso.inicio, caso.minutos, caso.modo, calendario(caso.calendario, caso.feriados));
    expect(Date.parse(r)).toBe(Date.parse(caso.esperado));
  });
}

for (const caso of CASOS.entre) {
  test(`minutosEntre -- ${caso.nome}`, () => {
    expect(minutosEntre(caso.de, caso.ate, caso.modo, calendario(caso.calendario, caso.feriados))).toBe(caso.esperado);
  });
}

test('somarMinutos recusa minutos negativos e inicio invalido -- e aceita zero', () => {
  const cal = calendario('padrao_sp', []);
  expect(() => somarMinutos('2026-09-14T12:00:00Z', -1, 'horas_uteis', cal)).toThrow();
  expect(() => somarMinutos('nao-e-data', 10, 'horas_uteis', cal)).toThrow();
  // Ancora positiva: o mesmo calendario com argumento valido responde.
  expect(Date.parse(somarMinutos('2026-09-14T12:00:00Z', 0, 'horas_uteis', cal))).toBe(Date.parse('2026-09-14T12:00:00Z'));
});

test('somarMinutos em calendario sem janela nenhuma lanca, em vez de girar para sempre', () => {
  const vazio: CalendarioDeExpediente = {
    fuso: 'America/Sao_Paulo',
    janelas: { dom: [], seg: [], ter: [], qua: [], qui: [], sex: [], sab: [] },
    feriados: [],
  };
  expect(() => somarMinutos('2026-09-14T12:00:00Z', 60, 'horas_uteis', vazio)).toThrow(/400 dias/);
  // Ancora: horas corridas nao olham janela e respondem no mesmo calendario.
  expect(Date.parse(somarMinutos('2026-09-14T12:00:00Z', 60, 'horas_corridas', vazio))).toBe(Date.parse('2026-09-14T13:00:00Z'));
});

test('estadoDeSla -- os seis estados, cada um com a entrada que o produz', () => {
  const base = { inicio: '2026-09-14T12:00:00Z', venceEm: '2026-09-14T22:00:00Z', pausado: false };
  expect(estadoDeSla({ ...base, cumpridoEm: '2026-09-14T20:00:00Z', agora: '2026-09-15T00:00:00Z' })).toBe('cumprido');
  expect(estadoDeSla({ ...base, cumpridoEm: '2026-09-14T23:00:00Z', agora: '2026-09-15T00:00:00Z' })).toBe('cumprido_com_atraso');
  expect(estadoDeSla({ ...base, cumpridoEm: null, pausado: true, agora: '2026-09-15T00:00:00Z' })).toBe('pausado');
  expect(estadoDeSla({ ...base, cumpridoEm: null, agora: '2026-09-14T22:00:01Z' })).toBe('estourado');
  // 10h de prazo: 20% = 2h. Faltando exatamente 2h ja e risco; faltando 2h01, nao.
  expect(estadoDeSla({ ...base, cumpridoEm: null, agora: '2026-09-14T20:00:00Z' })).toBe('em_risco');
  expect(estadoDeSla({ ...base, cumpridoEm: null, agora: '2026-09-14T19:59:00Z' })).toBe('no_prazo');
  // Cumprido VENCE pausado e estourado: fica vermelha se a ordem dos ramos inverter.
  expect(estadoDeSla({ ...base, cumpridoEm: '2026-09-14T13:00:00Z', pausado: true, agora: '2026-09-16T00:00:00Z' })).toBe('cumprido');
  expect(estadoDeSla({ ...base, venceEm: null, cumpridoEm: null, agora: '2026-09-14T13:00:00Z' })).toBeNull();
});

test('slaDoChamado -- cancelado nao tem relogio; aguardando pausa SO a resolucao', () => {
  const linha = {
    status: 'aguardando_cliente' as const,
    criado_em: '2026-09-14T12:00:00Z',
    primeira_resposta_vence_em: '2026-09-14T14:00:00Z',
    primeira_resposta_em: '2026-09-14T13:00:00Z',
    resolucao_vence_em: '2026-09-15T12:00:00Z',
    resolvido_em: null,
  };
  expect(slaDoChamado(linha, '2026-09-16T00:00:00Z')).toEqual({ resposta: 'cumprido', resolucao: 'pausado' });
  expect(slaDoChamado({ ...linha, status: 'cancelado' }, '2026-09-16T00:00:00Z')).toEqual({ resposta: null, resolucao: null });
  // Ancora: o mesmo chamado em atendimento estoura a resolucao na mesma hora.
  expect(slaDoChamado({ ...linha, status: 'em_atendimento' }, '2026-09-16T00:00:00Z').resolucao).toBe('estourado');
});

test('transicoesPermitidas -- a maquina de estados de §5.2, com a trava da primeira resposta', () => {
  //  §5.2 (a correcao da revisao 1 da spec): de `novo` SO a resposta publica leva a
  // em_atendimento -- nao ha acao de "iniciar atendimento".
  expect(transicoesPermitidas('novo', false)).toEqual(
    ['responder', 'escalonar', 'atribuir', 'mudar_prioridade', 'cancelar', 'apontar'],
  );
  expect(transicoesPermitidas('novo', false)).not.toContain('aguardar_cliente');
  // A metade que a auditoria achou (§5.2): sem resposta publica, nem aguardar nem resolver.
  expect(transicoesPermitidas('em_atendimento', false)).not.toContain('aguardar_cliente');
  expect(transicoesPermitidas('em_atendimento', false)).not.toContain('resolver');
  // Ancora positiva no MESMO teste: com a resposta dada, as duas aparecem.
  expect(transicoesPermitidas('em_atendimento', true)).toContain('aguardar_cliente');
  expect(transicoesPermitidas('em_atendimento', true)).toContain('resolver');
  expect(transicoesPermitidas('aguardando_cliente', true)).toContain('retomar');
  expect(transicoesPermitidas('aguardando_cliente', true)).not.toContain('resolver');
  expect(transicoesPermitidas('resolvido', true)).toEqual(['responder', 'homologar', 'reabrir', 'apontar']);
  //  §5.4: o encerrado so oferece a CONTINUACAO; o cancelado, nada.
  expect(transicoesPermitidas('encerrado', true)).toEqual(['abrir_continuacao']);
  expect(transicoesPermitidas('cancelado', true)).toEqual([]);
});

test('consumoDeHoras -- franquia, saldo FIFO e excedente em centesimos de hora', () => {
  // 10h de franquia, 3h de saldo, 14,5h consumidas: 10 da franquia, 3 do saldo, 1,5 excedente.
  expect(consumoDeHoras({ franquiaHoras: '10.00', consumidoHoras: '14.50', saldoDisponivelHoras: '3.00' })).toEqual({
    daFranquia: 1000, doSaldo: 300, excedente: 150, percentualDaFranquia: 100,
  });
  // Ancora: abaixo da franquia, saldo intocado e excedente zero.
  expect(consumoDeHoras({ franquiaHoras: 10, consumidoHoras: 2.5, saldoDisponivelHoras: 3 })).toEqual({
    daFranquia: 250, doSaldo: 0, excedente: 0, percentualDaFranquia: 25,
  });
});

test('formatarMinutos e os rotulos cobrem todo valor, sem undefined', () => {
  expect(formatarMinutos(0)).toBe('0:00');
  expect(formatarMinutos(95)).toBe('1:35');
  expect(formatarMinutos(1440)).toBe('24:00');
  expect(ROTULO_ESTADO_SLA).toEqual({
    no_prazo: 'No prazo', em_risco: 'Em risco', estourado: 'Estourado',
    cumprido: 'Cumprido', cumprido_com_atraso: 'Cumprido com atraso', pausado: 'Pausado',
  });
  expect(ROTULO_STATUS_CHAMADO).toEqual({
    novo: 'Novo', em_atendimento: 'Em atendimento', aguardando_cliente: 'Aguardando cliente',
    resolvido: 'Resolvido', encerrado: 'Encerrado', cancelado: 'Cancelado',
  });
  expect(ROTULO_PRIORIDADE).toEqual({ baixa: 'Baixa', normal: 'Normal', alta: 'Alta', urgente: 'Urgente' });
  expect(ROTULO_ORIGEM).toEqual({
    telefone: 'Telefone', whatsapp: 'WhatsApp', email: 'E-mail',
    presencial: 'Presencial', reuniao: 'Reunião', interno: 'Interno',
  });
});
```

```
cd app && npx playwright test --project=unit tests/suporte.spec.ts
```
Esperado: **FAIL** — `Cannot find module '../src/lib/suporte'`. Cole o vermelho literal.

- [ ] **Step 3: Implementar `app/src/lib/suporte.ts`**

```ts
/**
 * As puras da fase Suporte (setor 8 do mapa, microprocessos `8.2` e `8.6`).
 * Nada de React, Supabase ou TanStack Query aqui.
 *
 * 🔴 O RELOGIO MORA NO BANCO. `somarMinutos` e `minutosEntre` espelham
 * `public.somar_minutos` e `public.minutos_entre` (migration 0064) SO para a
 * contagem regressiva na tela. Nada daqui e gravado. A prova de paridade e a
 * tabela `app/tests/fixtures/casos-calendario-sla.json`, lida pelos dois testes.
 */

export type ModoContagemSla = 'horas_uteis' | 'horas_corridas';
export type DiaDaSemana = 'dom' | 'seg' | 'ter' | 'qua' | 'qui' | 'sex' | 'sab';
export type JanelasDeExpediente = Record<DiaDaSemana, Array<[string, string]>>;
export interface CalendarioDeExpediente {
  fuso: string;
  janelas: JanelasDeExpediente;
  /** Datas ISO `AAAA-MM-DD`. Feriado suspende o dia inteiro (§4.5). */
  feriados: readonly string[];
}
export type StatusChamado = 'novo' | 'em_atendimento' | 'aguardando_cliente' | 'resolvido' | 'encerrado' | 'cancelado';
export type PrioridadeChamado = 'baixa' | 'normal' | 'alta' | 'urgente';
export type NivelAtendimento = 'n1' | 'n2' | 'n3';
export type OrigemChamado = 'telefone' | 'whatsapp' | 'email' | 'presencial' | 'reuniao' | 'interno';
export type EstadoDeSla = 'no_prazo' | 'em_risco' | 'estourado' | 'cumprido' | 'cumprido_com_atraso' | 'pausado';
export type AcaoDeChamado =
  | 'responder' | 'abrir_continuacao' | 'aguardar_cliente' | 'retomar' | 'resolver'
  | 'homologar' | 'reabrir' | 'cancelar' | 'escalonar' | 'atribuir' | 'mudar_prioridade' | 'apontar';

const DIAS: readonly DiaDaSemana[] = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'];
/** O MESMO limite de `public.somar_minutos` (§6.1). */
const LIMITE_DIAS = 400;
const MS_MIN = 60_000;
const MS_DIA = 86_400_000;

/** Offset do fuso no instante `ms`, em minutos (local = UTC + offset). */
function offsetDoFuso(ms: number, fuso: string): number {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: fuso,
    hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(ms));
  const v = (t: Intl.DateTimeFormatPartTypes) => Number(partes.find((p) => p.type === t)?.value);
  const comoUtc = Date.UTC(v('year'), v('month') - 1, v('day'), v('hour'), v('minute'), v('second'));
  return Math.round((comoUtc - Math.floor(ms / 1000) * 1000) / MS_MIN);
}

/** Instante -> "hora de parede" local, representada como ms num relogio UTC. */
function paraParede(ms: number, fuso: string): number {
  return ms + offsetDoFuso(ms, fuso) * MS_MIN;
}

/** "Hora de parede" local -> instante. Duas passadas: o offset do palpite decide. */
function daParede(parede: number, fuso: string): number {
  const palpite = parede - offsetDoFuso(parede, fuso) * MS_MIN;
  return parede - offsetDoFuso(palpite, fuso) * MS_MIN;
}

function hhmmParaMs(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h * 60 + m) * MS_MIN;
}

function janelasDoDia(cal: CalendarioDeExpediente, diaParede: number): Array<[number, number]> {
  const iso = new Date(diaParede).toISOString().slice(0, 10);
  if (cal.feriados.includes(iso)) return [];
  const chave = DIAS[new Date(diaParede).getUTCDay()];
  return [...cal.janelas[chave]]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([ini, fim]) => [diaParede + hhmmParaMs(ini), diaParede + hhmmParaMs(fim)]);
}

export function somarMinutos(inicioIso: string, minutos: number, modo: ModoContagemSla, cal: CalendarioDeExpediente): string {
  const inicio = Date.parse(inicioIso);
  if (Number.isNaN(inicio)) throw new Error('somarMinutos: inicio invalido');
  if (!Number.isFinite(minutos) || minutos < 0) throw new Error('somarMinutos: minutos invalidos');
  if (modo === 'horas_corridas') return new Date(inicio + minutos * MS_MIN).toISOString();
  if (minutos === 0) return new Date(inicio).toISOString();

  const local = paraParede(inicio, cal.fuso);
  let restante = minutos * MS_MIN;
  let dia = Math.floor(local / MS_DIA) * MS_DIA;
  for (let i = 0; i <= LIMITE_DIAS; i += 1) {
    for (const [ini, fim] of janelasDoDia(cal, dia)) {
      if (fim <= local) continue;
      const cursor = Math.max(ini, local);
      const disponivel = fim - cursor;
      if (restante <= disponivel) return new Date(daParede(cursor + restante, cal.fuso)).toISOString();
      restante -= disponivel;
    }
    dia += MS_DIA;
  }
  throw new Error(`somarMinutos: o calendario nao tem expediente suficiente em ${LIMITE_DIAS} dias`);
}

export function minutosEntre(deIso: string, ateIso: string, modo: ModoContagemSla, cal: CalendarioDeExpediente): number {
  const de = Date.parse(deIso);
  const ate = Date.parse(ateIso);
  if (Number.isNaN(de) || Number.isNaN(ate)) throw new Error('minutosEntre: data invalida');
  if (ate <= de) return 0;
  if (modo === 'horas_corridas') return Math.floor((ate - de) / MS_MIN);

  const localDe = paraParede(de, cal.fuso);
  const localAte = paraParede(ate, cal.fuso);
  let total = 0;
  let dia = Math.floor(localDe / MS_DIA) * MS_DIA;
  for (let i = 0; i <= LIMITE_DIAS && dia <= localAte; i += 1) {
    for (const [ini, fim] of janelasDoDia(cal, dia)) {
      const a = Math.max(ini, localDe);
      const b = Math.min(fim, localAte);
      if (b > a) total += b - a;
    }
    dia += MS_DIA;
  }
  return Math.floor(total / MS_MIN);
}

/** Espelho literal de `public.estado_de_sla` (0064). A ORDEM DOS RAMOS e a regra. */
export function estadoDeSla(e: {
  inicio: string; venceEm: string | null; cumpridoEm: string | null; pausado: boolean; agora: string;
}): EstadoDeSla | null {
  if (e.venceEm === null) return null;
  const inicio = Date.parse(e.inicio);
  const vence = Date.parse(e.venceEm);
  const agora = Date.parse(e.agora);
  if (e.cumpridoEm !== null) return Date.parse(e.cumpridoEm) <= vence ? 'cumprido' : 'cumprido_com_atraso';
  if (e.pausado) return 'pausado';
  if (agora > vence) return 'estourado';
  if (vence - agora <= (vence - inicio) * 0.2) return 'em_risco';
  return 'no_prazo';
}

export interface LinhaDeSla {
  status: StatusChamado;
  criado_em: string;
  primeira_resposta_vence_em: string;
  primeira_resposta_em: string | null;
  resolucao_vence_em: string;
  resolvido_em: string | null;
}

/** Os dois relogios da fila e da ficha (§6.4). Cancelado nao tem relogio. */
export function slaDoChamado(c: LinhaDeSla, agoraIso: string): { resposta: EstadoDeSla | null; resolucao: EstadoDeSla | null } {
  if (c.status === 'cancelado') return { resposta: null, resolucao: null };
  return {
    resposta: estadoDeSla({
      inicio: c.criado_em, venceEm: c.primeira_resposta_vence_em, cumpridoEm: c.primeira_resposta_em,
      pausado: false, agora: agoraIso,
    }),
    resolucao: estadoDeSla({
      inicio: c.criado_em, venceEm: c.resolucao_vence_em, cumpridoEm: c.resolvido_em,
      pausado: c.status === 'aguardando_cliente', agora: agoraIso,
    }),
  };
}

/**
 * As acoes que a ficha OFERECE (§5.2). Espelho das guardas das RPCs da 0064 --
 * a UI nunca oferece o que o banco recusaria. `encerrado` oferece so a
 * continuacao (§5.4) e `cancelado` nada: o apontamento tardio num encerrado
 * recente o banco aceita (§7.1), mas a tela nao o oferece -- oferecer menos
 * nao e mentir.
 */
export function transicoesPermitidas(status: StatusChamado, temPrimeiraResposta: boolean): AcaoDeChamado[] {
  switch (status) {
    case 'novo':
      //  Sem "iniciar atendimento": so a resposta publica tira de `novo` (§5.2).
      return ['responder', 'escalonar', 'atribuir', 'mudar_prioridade', 'cancelar', 'apontar'];
    case 'em_atendimento':
      return [
        'responder',
        ...(temPrimeiraResposta ? (['aguardar_cliente', 'resolver'] as const) : []),
        'escalonar', 'atribuir', 'mudar_prioridade', 'cancelar', 'apontar',
      ];
    case 'aguardando_cliente':
      return ['responder', 'retomar', 'escalonar', 'atribuir', 'mudar_prioridade', 'cancelar', 'apontar'];
    case 'resolvido':
      return ['responder', 'homologar', 'reabrir', 'apontar'];
    case 'encerrado':
      //  §5.4: resposta nova num encerrado vira CHAMADO DE CONTINUACAO.
      return ['abrir_continuacao'];
    case 'cancelado':
      return [];
  }
}

export interface ConsumoDeHoras {
  /** Tudo em CENTESIMOS DE HORA inteiros. */
  daFranquia: number;
  doSaldo: number;
  excedente: number;
  /** 0..100, inteiro -- a largura da barra da franquia. */
  percentualDaFranquia: number;
}

const centesimos = (v: number | string) => Math.round(Number(v) * 100);

/** A ordem de §7.3: franquia, depois saldo, o resto e excedente. */
export function consumoDeHoras(e: {
  franquiaHoras: number | string; consumidoHoras: number | string; saldoDisponivelHoras: number | string;
}): ConsumoDeHoras {
  const franquia = centesimos(e.franquiaHoras);
  const consumido = centesimos(e.consumidoHoras);
  const saldo = centesimos(e.saldoDisponivelHoras);
  const daFranquia = Math.min(consumido, franquia);
  const doSaldo = Math.min(consumido - daFranquia, saldo);
  const excedente = consumido - daFranquia - doSaldo;
  const percentualDaFranquia = franquia === 0 ? 0 : Math.min(100, Math.round((daFranquia * 100) / franquia));
  return { daFranquia, doSaldo, excedente, percentualDaFranquia };
}

export function formatarMinutos(minutos: number): string {
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  return `${h}:${String(m).padStart(2, '0')}`;
}

export const ROTULO_ESTADO_SLA: Record<EstadoDeSla, string> = {
  no_prazo: 'No prazo',
  em_risco: 'Em risco',
  estourado: 'Estourado',
  cumprido: 'Cumprido',
  cumprido_com_atraso: 'Cumprido com atraso',
  pausado: 'Pausado',
};

export const ROTULO_STATUS_CHAMADO: Record<StatusChamado, string> = {
  novo: 'Novo',
  em_atendimento: 'Em atendimento',
  aguardando_cliente: 'Aguardando cliente',
  resolvido: 'Resolvido',
  encerrado: 'Encerrado',
  cancelado: 'Cancelado',
};

export const ROTULO_PRIORIDADE: Record<PrioridadeChamado, string> = {
  baixa: 'Baixa', normal: 'Normal', alta: 'Alta', urgente: 'Urgente',
};

export const ROTULO_ORIGEM: Record<OrigemChamado, string> = {
  telefone: 'Telefone', whatsapp: 'WhatsApp', email: 'E-mail',
  presencial: 'Presencial', reuniao: 'Reunião', interno: 'Interno',
};
```

- [ ] **Step 4: Rodar e ver verde**

```
cd app && npx playwright test --project=unit tests/suporte.spec.ts
```
Esperado: **PASS** (todos). ⚠️ **Se só o caso de NY falhar**, o `Intl` do ambiente não tem o fuso — **PARE e relate**, não troque o caso.

- [ ] **Step 5: `cd app && npm run lint && npm run build`** — limpos.

- [ ] **Step 6: A conferência do repositório — DOIS `grep`, as duas saídas coladas**

```
git status --short && git diff --stat
grep -rn "somarMinutos\|minutosEntre\|slaDoChamado\|transicoesPermitidas\|consumoDeHoras" app/src app/tests
grep -rn "new Date(" app/src/lib/suporte.ts
```
🔴 O primeiro só acha os três arquivos desta tarefa. 🔴 O segundo acha **só** `new Date(ms)`/`new Date(diaParede)`/`new Date(inicio + …)` sobre **número**, nunca `new Date(iso)` — leia e diga no relatório.

- [ ] **Step 7: Commit**

```bash
git add app/src/lib/suporte.ts app/tests/suporte.spec.ts app/tests/fixtures/casos-calendario-sla.json
git commit -m "feat(empresa): as puras de suporte e o espelho do relogio de SLA -- somarMinutos e minutosEntre com fuso por Intl, a tabela de casos compartilhada com o PGlite, os seis estados de SLA, a maquina de estados com a trava da primeira resposta e o consumo do pacote em centesimos de hora (fase Suporte, T1)"
```

**Critério de pronto:** doze casos da tabela verdes; `estadoDeSla` e `slaDoChamado` com a ordem dos ramos provada; `transicoesPermitidas` com as duas metades da trava no mesmo teste; nenhum import de React/Supabase; nenhum `new Date(iso)`.

---

### Task 2: 🔴 O FATO DO ENUM — a `0063`, `permissoes.ts`, e os QUATRO arquivos de teste que ele derruba

🔴 **Modelo: `opus`.** Verbo de permissão num enum que toda policy do repo lê, com `55P04` do outro lado.

**Files:**
- Create: `supabase/migrations/0063_verbos_suporte.sql`
- Create: `supabase/migrations/rollback/0063_down.sql`
- Modify: `app/src/lib/permissoes.ts` (`PERMISSOES`, `ROTULO_PERMISSAO` e o docblock)
- Modify: `app/tests/migration-0050.spec.ts` (`VERBOS_DO_ADMIN_HOJE` `:88-95` e docblock `:74-86`)
- 🔴 Modify: `app/tests/visual/hierarquia.spec.ts` (`:117` título, `:122` contagem, âncora nova depois de `:126`)
- 🔴 Modify: `app/tests/visual-empresa/criar-cargo-uma-etapa.spec.ts` (`:172` comentário, `:173` contagem)
- 🔴 Modify: `app/tests/migration-0062.spec.ts` (`:581` caso 24 e `:3505` sonda R1 → `bancoComMigrationsReais(62)`, F2 — revisão I1)

🔴 **Por que a `migration-0062.spec.ts` é desta tarefa.** O caso 24 aplica o disco inteiro e **reaplica a `0062`** (`:615`, `:625`); a asserção 3 dela (`0062:3928-3929`) exige **15** verbos. No instante em que a `0063` existe, são **17**, e o caso aborta. A sonda R1 só quebra na T6 (sobrecarga de `emitir_fatura`), mas é fixada junto: época 62 é o banco para o qual as duas foram escritas. 🔴 **NÃO reescreva a `0062`** — ela está aplicada e é imutável.

⚠️ **`app/tests/permissoes.spec.ts` NÃO muda** — `verbosDoEnumNoBanco` (`:60-93`) reconstrói o enum lendo os `alter type` do disco e compara com `PERMISSOES` por `toEqual` ordenado. **Ele fica vermelho no Step 1 e verde no Step 2 sem edição.** Conferido: nenhum número literal ali. 🔴 **NÃO acrescente entrada em `MOTOR_PENDENTE` nem a `0063` em `DECLARACOES`** — a `0063` nomeia os verbos fora de comentário, exatamente como a `0061`.

**Interfaces:**
- Consumes: `enum_range(null::public.permissao_cargo)`.
- Produces: o enum com **dezessete** valores, os dois últimos `atender_chamados`, `gerir_suporte`, nesta ordem.

- [ ] **Step 1: Escrever a `0063`, o `0063_down` e a mudança em `permissoes.ts` — e ver os QUATRO vermelhos antes de tocar teste**

`supabase/migrations/0063_verbos_suporte.sql`:

```sql
-- ============================================================================
-- 0063 -- DOIS verbos novos em `permissao_cargo`, e SO isso.
--
-- ## Por que uma migration so para isto
-- O Postgres NAO permite USAR um valor de enum na MESMA transacao em que ele
-- foi acrescentado (erro 55P04). As policies, as RPCs e a concessao retroativa
-- que consomem estes dois verbos vivem na 0064. NAO ACRESCENTE NADA A ESTE
-- ARQUIVO: qualquer policy, funcao, `update` de cargo ou ate um `comment on`
-- que MENCIONE os dois nomes aqui quebra a aplicacao. Molde literal de
-- 0061_verbos_fiscais.sql, 0059, 0056, 0053 e 0042.
--
-- ## Os dois verbos (fase Suporte, setor 8 do mapa)
--   * `atender_chamados` -- abrir, responder, escalonar, atribuir, resolver,
--     homologar, reabrir chamado e apontar horas, NO SETOR DO CHAMADO; e criar
--     o contato solicitante na abertura. Pontos de aplicacao: as RPCs do ciclo
--     e `apontar`, na 0064.
--   * `gerir_suporte` -- calendarios, feriados, politicas de SLA, valor da hora
--     avulsa, cancelar chamado e (junto de `gerir_contratos`) reabrir fechamento
--     de horas. Pontos de aplicacao: as RPCs de configuracao, `cancelar_chamado`
--     e `reabrir_fechamento`, na 0064.
--
-- ATENCAO -- REAPLICAR A 0062 SOZINHA NUM BANCO QUE JA TEM ESTA MIGRATION
-- DERRUBA A TRANSACAO: a assercao 3 daquela migration afirma QUINZE valores, e
-- com este arquivo sao DEZESSETE. NAO "conserte" o numero la. Por isso o caso
-- 24 e a sonda R1 de migration-0062.spec.ts passam a fixar a epoca 62 (T6).
--
-- ORDEM DE APLICACAO -- transacao PROPRIA, ANTES da 0064.
-- Idempotente (`if not exists`). PG 17.6; provado no PGlite via
-- app/tests/migration-0064.spec.ts e app/tests/permissoes.spec.ts.
-- ============================================================================

alter type public.permissao_cargo add value if not exists 'atender_chamados';

alter type public.permissao_cargo add value if not exists 'gerir_suporte';
```

`supabase/migrations/rollback/0063_down.sql`:

```sql
-- ============================================================================
-- 0063_down -- NO-OP DELIBERADO, e nao esquecimento.
--
-- O Postgres NAO remove valor de enum: nao existe `alter type ... drop value`.
-- A unica saida seria recriar `permissao_cargo`, referenciado por
-- `cargos.permissoes` e por toda policy do repo. Um rollback desta fase deixa
-- `atender_chamados` e `gerir_suporte` no enum para sempre, INERTES -- a
-- 0064_down derruba todo ponto de aplicacao deles.
-- Precedente literal: 0061_down.sql e 0059_down.sql.
-- ============================================================================
select 1;
```

Em `app/src/lib/permissoes.ts`, acrescentar **ao fim** de `PERMISSOES` (depois de `'gerir_clientes'`):

```ts
  'atender_chamados',
  'gerir_suporte',
```

e ao fim de `ROTULO_PERMISSAO`:

```ts
  atender_chamados: 'Atender chamados de suporte',
  gerir_suporte: 'Configurar o suporte (expediente, SLA e hora avulsa)',
```

e no docblock de `PERMISSOES` o parágrafo: *"A 0063 (fase Suporte) acrescentou `atender_chamados` e `gerir_suporte`, o décimo sexto e o décimo sétimo; a concessão ao cargo nível 1 protegido é da 0064."*

Rode os quatro, **antes de tocar teste**, e cole a saída:

```
cd app && npx playwright test --project=unit tests/permissoes.spec.ts tests/migration-0050.spec.ts
cd app && npx playwright test --project=visual tests/visual/hierarquia.spec.ts
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/criar-cargo-uma-etapa.spec.ts
cd app && npx playwright test --project=unit tests/migration-0062.spec.ts
```
🔴 **Esperado: `migration-0050`, `hierarquia`, `criar-cargo-uma-etapa` e o CASO 24 de `migration-0062` VERMELHOS** (este com `0062: o enum permissao_cargo tem 17 valores, esperava 15`); **`permissoes.spec.ts` VERDE** (ele deriva as duas pontas do disco e de `PERMISSOES`, que mudaram juntas). ⚠️ **Se `hierarquia.spec.ts` ficar verde, PARE**: a tela de cargos deixou de derivar os checkboxes de `PERMISSOES` (`CamposDeCargo.tsx:63-66`).

- [ ] **Step 2: Consertar os três e ver verde**

`app/tests/migration-0050.spec.ts` — `VERBOS_DO_ADMIN_HOJE` ganha as duas linhas finais:

```ts
  'parametrizar_fiscal',
  'gerir_clientes',
  'atender_chamados',
  'gerir_suporte',
];
```

e o docblock, depois de *"…de novo sem tocar a v7, pelo mesmo `enum_range`."*, a frase: *"E a **0063** acrescentou `atender_chamados` e `gerir_suporte`, o **décimo sexto** e o **décimo sétimo**, com a concessão retroativa na **0064**."* — e o *"Quem acrescentar o **décimo sexto**"* passa a *"**décimo oitavo**"*.

`app/tests/visual/hierarquia.spec.ts` — título de `:117` para `'o editor lista os 17 verbos e nenhum a mais'`, `:122` para `toHaveCount(17)`, e **depois** da âncora de `:126`:

```ts
  // Ancora POSITIVA dos dois verbos desta fase: sem ela, `toHaveCount(17)`
  // passaria com dois checkboxes quaisquer.
  await expect(page.getByLabel('Atender chamados de suporte')).toBeVisible();
```

`app/tests/visual-empresa/criar-cargo-uma-etapa.spec.ts` — `:172` para `// Os dezessete verbos, nenhum a mais (mesma contagem de \`hierarquia.spec.ts\`).` e `:173` para `toHaveCount(17)`.

`app/tests/migration-0062.spec.ts` — **só duas linhas**: `:581` (dentro de `test('caso 24: …')`) e `:3505` (dentro de `test('sonda R1: …')`), `const db = await bancoComMigrationsReais();` → `const db = await bancoComMigrationsReais(62);`, e acima de cada uma:

```ts
  //  EPOCA 62 (fase Suporte, T2): este caso REAPLICA a 0062/0060 sobre o banco.
  // Com a 0063 no disco a assercao 3 da 0062 (15 verbos) aborta, e com a 0064 o
  // `create or replace` de sete tipos criaria sobrecarga ao lado da
  // `emitir_fatura` de nove. A garantia de HOJE e da migration-0064.
```

```
cd app && npx playwright test --project=unit tests/migration-0062.spec.ts
cd app && npx playwright test --project=unit tests/permissoes.spec.ts tests/migration-0050.spec.ts
cd app && npx playwright test --project=visual tests/visual/hierarquia.spec.ts
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/criar-cargo-uma-etapa.spec.ts
```
Esperado: **PASS** nos cinco.

- [ ] **Step 3: A conferência — TRÊS `grep`, as três saídas coladas**

```
cd app && npm run lint && npm run build
git status --short && git diff --stat
grep -rn "atender_chamados\|gerir_suporte" app/src app/tests supabase/migrations
grep -rnE "toHaveCount\(15\)|os 15 verbos|quinze verbos" app/tests
grep -rn "\.count()" app/tests | grep -i "checkbox\|verbo\|caixa"
```
🔴 O primeiro acha **só** os arquivos desta tarefa. 🔴 O segundo vem **vazio**. 🔴 O terceiro: leia cada ocorrência e diga se é contagem de verbo; se for, entra neste commit.

- [ ] **Step 4: Commit**

```bash
git add supabase/migrations/0063_verbos_suporte.sql supabase/migrations/rollback/0063_down.sql app/src/lib/permissoes.ts app/tests/migration-0050.spec.ts app/tests/visual/hierarquia.spec.ts app/tests/visual-empresa/criar-cargo-uma-etapa.spec.ts app/tests/migration-0062.spec.ts
git commit -m "feat(db): migration 0063 -- os dois verbos de suporte sozinhos numa transacao propria por causa do 55P04, os rotulos na tela de cargos e as duas contagens de checkbox de 15 para 17 com a ancora do rotulo novo, e o caso 24 e a sonda R1 da 0062 fixados na epoca 62 (fase Suporte, T2)"
```

**Critério de pronto:** a `0063` tem duas instruções executáveis (`grep -n "atender_chamados\|gerir_suporte" supabase/migrations/0063_verbos_suporte.sql` acha os dois `alter type` e comentários — cole); `0063_down` declara o no-op; `PERMISSOES` com dezessete valores na ordem do enum; nenhuma entrada em `MOTOR_PENDENTE`/`DECLARACOES`; os quatro vermelhos colados no Step 1 e verdes no Step 2; `migration-0062.spec.ts` verde com a época 62 nas duas linhas; build e lint limpos; nada em produção.

---

### Task 3: 🔴 A `0064`, parte 1 — pré-voo, enums, configuração, contatos, colunas e grants de `contratos`, `cargos`, seed e gatilho, migração de `sla_horas`, concessão retroativa

🔴 **Modelo: `opus`.** RLS, **privilégio de coluna numa tabela viva de produção** (R4), **dado de produção migrado** (R8) e **gatilho na criação de empresa** (R10).

**Files:**
- Create: `supabase/migrations/0064_suporte.sql` (blocos 0, A, B, C, D, marcadores T4/T5/T6, E, RLS-T3, GRANTS-T3, L2, M-T3)
- Create: `supabase/migrations/rollback/0064_down.sql` (a parte desta tarefa; T4–T6 acrescentam)
- 🔴 Modify: `supabase/migrations/rollback/0051_down.sql` (antes de `:15`)
- 🔴 Modify: `supabase/migrations/rollback/0052_down.sql` (antes de `:25`)
- 🔴 Modify: `supabase/migrations/rollback/0057_down.sql` (antes de `:63`)
- 🔴 Modify: `supabase/migrations/rollback/0060_down.sql` (antes de `:75`)
- Create: `app/tests/migration-0064.spec.ts` (fábricas + casos **C1–C9**)

🔴 **Esta tarefa NÃO toca produção.**

**Interfaces:**
- Consumes (existem, nada é recriado): `espacos_meus()`, `espacos_meus_como_dono()`, `espacos_escopo_tudo()`, `meus_setores()` (`0032:55-160`); `posso_no_setor(uuid, uuid, public.permissao_cargo)` (`0060:594`); `clientes (espaco_id, id)` via `uq_clientes_espaco_id` (`0052:96`); `contratos` com o grant por lista de `0057:1272-1291`; `cargos` com grant de tabela (`0030:166`); `espacos.pessoal` (`0022:96`).
- Produces (nomes exatos para T4–T12):
  - enums `public.origem_chamado`, `public.prioridade_chamado`, `public.nivel_atendimento`, `public.status_chamado`, `public.tipo_interacao`, `public.modo_contagem_sla`, `public.evento_fechamento`;
  - `public.janelas_de_expediente_validas(jsonb) returns boolean` (imutável, sem grant);
  - `public.passo_da_periodicidade(text) returns interval` (imutável, sem grant);
  - `public.contrato_em_vigor_em(uuid, date) returns boolean` (sem grant);
  - `public.membro_pode_no_setor(uuid, uuid, uuid, public.permissao_cargo) returns boolean` (sem grant);
  - `public.semear_suporte_do_espaco(uuid) returns void` e o gatilho `trg_semear_suporte_do_espaco` (função `public.gatilho_semear_suporte()`);
  - tabelas `cliente_contatos`, `suporte_configuracoes`, `calendarios_expediente`, `feriados`, `politicas_sla`, `politica_sla_metas`;
  - colunas `contratos.politica_sla_id`, `horas_franquia_periodo`, `saldo_teto_percentual`, `saldo_validade_periodos`, `valor_hora_excedente`; `cargos.fator_consumo_horas`;
  - fábricas de teste exportadas **dentro de `migration-0064.spec.ts`** (não importáveis por outro spec): `montarCenario`, `novoEspacoComDono`, `usuarioComCargo`, `novoCliente`, `contratoVigente`, `sqlDa`.

- [ ] **Step 1: Escrever o esqueleto de `app/tests/migration-0064.spec.ts` com as fábricas e os casos C1–C9 — antes de qualquer SQL**

```ts
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PGlite } from '@electric-sql/pglite';
import { expect, test } from 'playwright/test';
import {
  bancoComMigrationsReais,
  comoUsuario,
  criarUsuario,
  erroDe,
  pastaDasMigrations,
} from './helpers/pglite-rls';

/**
 * Suporte fase 1 (migrations 0063 + 0064 -- setor 8 do mapa, `8.1` a `8.6`).
 *
 * DATAS RELATIVAS AO RELOGIO DO BANCO, com UMA excecao declarada: os casos do
 * calendario leem `tests/fixtures/casos-calendario-sla.json` (fatos do
 * calendario -- fim de semana, feriado, virada de ano, horario de verao).
 *
 * ESTE ARQUIVO NAO IMPORTA DE migration-0062.spec.ts, de proposito: importar
 * um .spec.ts registra os test() dele de novo. As fabricas nascem aqui.
 *
 * O QUE ESTE ARQUIVO NAO PROVA: `rollback/0064_down.sql` (nenhum rollback tem
 * teste neste repo, divida 69); a concessao retroativa em PRODUCAO (so a T15
 * Passo 9 prova -- aqui o caso C9c semeia um Admin legado).
 */

export function sqlDa(arquivo: string): string {
  return readFileSync(join(pastaDasMigrations(), arquivo), 'utf8');
}

const VERBOS_BASE = 'lancar,anexar_nota,editar_proprio';

export type Cenario = {
  espaco: string;
  dono: string;
  setorA: string;
  setorB: string;
  cliente: string;
  cliente2: string;
  conta: string;
  /** escopo `setor`, setor A, COM `atender_chamados`, SEM `gerir_clientes`. */
  atendenteA: string;
  /** escopo `setor`, setor B, COM `atender_chamados`. */
  atendenteB: string;
  /** escopo `proprios`, setor A, COM `atender_chamados`. */
  proprio: string;
  /** escopo `setor`, setor A, COM `gerir_clientes` e SEM `atender_chamados`. */
  comercial: string;
  /** escopo `tudo`, COM `gerir_suporte`, `gerir_contratos`, `atender_chamados` e `faturar`. */
  gestor: string;
};

export async function novoEspacoComDono(db: PGlite, nome: string): Promise<{ espaco: string; dono: string }> {
  const dono = await criarUsuario(db, { email: `dono-${randomUUID().slice(0, 8)}@sup064.local` });
  const { rows } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ($1, false) returning id`,
    [nome],
  );
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1, $2, 'dono')`,
    [rows[0].id, dono],
  );
  return { espaco: rows[0].id, dono };
}

export async function novoCliente(db: PGlite, espaco: string, nome: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.clientes (espaco_id, nome) values ($1, $2) returning id`,
    [espaco, nome],
  );
  return rows[0].id;
}

export async function usuarioComCargo(
  db: PGlite,
  espaco: string,
  nome: string,
  escopo: 'tudo' | 'setor' | 'proprios',
  permissoes: string,
  setor: string | null,
): Promise<string> {
  const uid = await criarUsuario(db, { email: `cargo-${randomUUID().slice(0, 8)}@sup064.local` });
  const { rows } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1, $2, $3::public.escopo_cargo, $4::public.permissao_cargo[]) returning id`,
    [espaco, `${nome} ${randomUUID().slice(0, 4)}`, escopo, `{${permissoes}}`],
  );
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
     values ($1, $2, 'membro', $3, $4)`,
    [espaco, uid, rows[0].id, setor],
  );
  return uid;
}

export async function montarCenario(db: PGlite): Promise<Cenario> {
  const { espaco, dono } = await novoEspacoComDono(db, 'Acme Suporte');
  const setor = async (nome: string) =>
    (await db.query<{ id: string }>(
      `insert into public.setores (espaco_id, nome) values ($1, $2) returning id`,
      [espaco, nome],
    )).rows[0].id;
  const setorA = await setor('Suporte N1');
  const setorB = await setor('Infraestrutura');
  const { rows: cta } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo) values ($1, 'Caixa', 'carteira') returning id`,
    [espaco],
  );
  return {
    espaco,
    dono,
    setorA,
    setorB,
    cliente: await novoCliente(db, espaco, 'Padaria Central'),
    cliente2: await novoCliente(db, espaco, 'Mercearia do Bairro'),
    conta: cta[0].id,
    atendenteA: await usuarioComCargo(db, espaco, 'Atendente A', 'setor', `${VERBOS_BASE},atender_chamados`, setorA),
    atendenteB: await usuarioComCargo(db, espaco, 'Atendente B', 'setor', `${VERBOS_BASE},atender_chamados`, setorB),
    proprio: await usuarioComCargo(db, espaco, 'Estagiario', 'proprios', `${VERBOS_BASE},atender_chamados`, setorA),
    comercial: await usuarioComCargo(db, espaco, 'Comercial', 'setor', `${VERBOS_BASE},gerir_clientes`, setorA),
    gestor: await usuarioComCargo(
      db, espaco, 'Gestor de suporte', 'tudo',
      `${VERBOS_BASE},atender_chamados,gerir_suporte,gerir_contratos,faturar`, null,
    ),
  };
}

/**
 * Contrato VIGENTE inserido pelo papel privilegiado (o ciclo 6.1-6.3 e provado
 * na 0057; aqui e fixture). `inicioExpr` e uma EXPRESSAO SQL de data escrita
 * pelo proprio teste (nunca entrada externa), relativa a `current_date`.
 */
export async function contratoVigente(
  db: PGlite,
  c: Cenario,
  o: {
    cliente?: string;
    setor?: string | null;
    numero: number;
    periodicidade?: 'mensal' | 'trimestral' | 'semestral' | 'anual' | 'unica';
    /** Padrao: `current_date - 120`. */
    inicioExpr?: string;
    franquia?: number | null;
    teto?: number | null;
    validade?: number | null;
    valorHora?: number | null;
    politica?: string | null;
  },
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.contratos
       (espaco_id, cliente_id, setor_id, titulo, numero, status, valor_periodo, periodicidade,
        dia_vencimento, data_inicio, vigente_desde, horas_franquia_periodo, saldo_teto_percentual,
        saldo_validade_periodos, valor_hora_excedente, politica_sla_id)
     values ($1, $2, $3, $4, $5, 'vigente'::public.status_contrato, 1000, $6, 10,
             (${o.inicioExpr ?? 'current_date - 120'})::date,
             (${o.inicioExpr ?? 'current_date - 120'})::date,
             $7, $8, $9, $10, $11)
     returning id`,
    [
      c.espaco, o.cliente ?? c.cliente, o.setor === undefined ? c.setorA : o.setor,
      `Contrato de suporte ${o.numero}`, o.numero, o.periodicidade ?? 'mensal',
      o.franquia ?? null, o.teto ?? null, o.validade ?? null,
      o.valorHora ?? null, o.politica ?? null,
    ],
  );
  return rows[0].id;
}

// ── C1 ──────────────────────────────────────────────────────────────────────
test('C1: a 0063 e a 0064 aplicam em ordem, sem 55P04, com os sete enums e os dois verbos USADOS', async () => {
  // Fica vermelha por: verbo usado na 0063 (55P04), enum com valor a menos, ou
  // a 0064 abortando no pre-voo num banco que tem a 0063.
  const db = await bancoComMigrationsReais();
  const { rows } = await db.query<{ tipo: string; n: number }>(
    `select t.typname as tipo, count(*)::int as n from pg_type t join pg_enum e on e.enumtypid = t.oid
      where t.typname in ('origem_chamado','prioridade_chamado','nivel_atendimento','status_chamado',
                          'tipo_interacao','modo_contagem_sla','evento_fechamento')
      group by t.typname order by t.typname`,
  );
  expect(rows).toEqual([
    { tipo: 'evento_fechamento', n: 2 },
    { tipo: 'modo_contagem_sla', n: 2 },
    { tipo: 'nivel_atendimento', n: 3 },
    { tipo: 'origem_chamado', n: 6 },
    { tipo: 'prioridade_chamado', n: 4 },
    { tipo: 'status_chamado', n: 6 },
    { tipo: 'tipo_interacao', n: 8 },
  ]);
  const { rows: verbos } = await db.query<{ v: string }>(
    `select unnest(enum_range(null::public.permissao_cargo))::text as v`,
  );
  expect(verbos.map((r) => r.v).slice(-2)).toEqual(['atender_chamados', 'gerir_suporte']);
  expect(verbos).toHaveLength(17);
});

// ── C2 ──────────────────────────────────────────────────────────────────────
test('C2: as cinco tabelas de configuracao sao SELADAS -- insert direto levanta 42501, e o select do mesmo usuario le o seed', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  // Ancora positiva: o gestor LE o calendario semeado pelo gatilho.
  const lidos = await comoUsuario(db, c.gestor, () =>
    db.query<{ n: number }>(`select count(*)::int as n from public.calendarios_expediente where espaco_id = $1`, [c.espaco]),
  );
  expect(lidos.rows[0].n).toBe(1);
  // A metade negativa: nem o gestor com `gerir_suporte` escreve direto -- a porta e a RPC.
  for (const sql of [
    `insert into public.calendarios_expediente (espaco_id, nome, janelas) values ($1, 'X', '{}'::jsonb)`,
    `insert into public.suporte_configuracoes (espaco_id, valor_hora_avulsa) values ($1, 1)`,
    `update public.politicas_sla set nome = 'X' where espaco_id = $1`,
    `insert into public.feriados (calendario_id, data, descricao)
       select id, current_date, 'X' from public.calendarios_expediente where espaco_id = $1`,
    `delete from public.politica_sla_metas where politica_id in (select id from public.politicas_sla where espaco_id = $1)`,
  ]) {
    const e = await comoUsuario(db, c.gestor, () => erroDe(() => db.query(sql, [c.espaco])));
    expect(e.code, sql).toBe('42501');
  }
});

// ── C3 ──────────────────────────────────────────────────────────────────────
test('C3: contratos.sla_horas vira politica em horas CORRIDAS na prioridade normal -- sem violar o check, com nome em rascunho, e sla_horas intacto', async () => {
  // EPOCA 62: os contratos existem ANTES da 0064, como em producao.
  const db = await bancoComMigrationsReais(62);
  const { espaco } = await novoEspacoComDono(db, 'Acme epoca 62');
  const cliente = await novoCliente(db, espaco, 'Cliente SLA');
  const inserir = async (numero: number | null, status: string, sla: number | null, titulo: string) =>
    (await db.query<{ id: string }>(
      `insert into public.contratos (espaco_id, cliente_id, titulo, numero, status, sla_horas,
                                     periodicidade, data_inicio, vigente_desde)
       values ($1, $2, $3, $4, $5::public.status_contrato, $6, 'mensal', current_date,
               case when $7::boolean then current_date end)
       returning id`,
      [espaco, cliente, titulo, numero, status, sla, status === 'vigente'],
    )).rows[0].id;
  const curto = await inserir(7, 'vigente', 2, 'Suporte curto');
  const longo = await inserir(8, 'vigente', 48, 'Suporte longo');
  const tituloRascunho = 'Suporte da loja nova no centro com atendimento estendido aos sabados';
  const rascunho = await inserir(null, 'rascunho', 24, tituloRascunho);
  const semSla = await inserir(9, 'vigente', null, 'Sem SLA');

  await db.exec(sqlDa('0063_verbos_suporte.sql'));
  await db.exec(sqlDa('0064_suporte.sql'));

  const meta = async (contrato: string, prioridade: string) =>
    (await db.query<{ nome: string; modo: string; pr: number; res: number }>(
      `select p.nome, m.modo::text as modo, m.primeira_resposta_min as pr, m.resolucao_min as res
         from public.contratos ct join public.politicas_sla p on p.id = ct.politica_sla_id
         join public.politica_sla_metas m on m.politica_id = p.id
        where ct.id = $1 and m.prioridade = $2::public.prioridade_chamado`,
      [contrato, prioridade],
    )).rows[0];

  // sla_horas = 2 com meta padrao de primeira resposta 480: `least` impede 480 > 120.
  expect(await meta(curto, 'normal')).toEqual({ nome: 'Contrato 7', modo: 'horas_corridas', pr: 120, res: 120 });
  // As outras tres prioridades sao COPIA da padrao, em horas uteis.
  expect(await meta(curto, 'urgente')).toEqual({ nome: 'Contrato 7', modo: 'horas_uteis', pr: 60, res: 240 });
  expect(await meta(longo, 'normal')).toEqual({ nome: 'Contrato 8', modo: 'horas_corridas', pr: 480, res: 2880 });
  expect((await meta(rascunho, 'normal')).nome).toBe(`Contrato sem número — ${tituloRascunho.slice(0, 60)}`);

  // Ancora negativa com a positiva ao lado: sem sla_horas, nenhuma politica.
  const { rows: sem } = await db.query<{ politica_sla_id: string | null }>(
    `select politica_sla_id from public.contratos where id = $1`, [semSla],
  );
  expect(sem[0].politica_sla_id).toBeNull();

  // sla_horas NAO se apaga nem se reescreve (§4.8).
  const { rows: sla } = await db.query<{ id: string; sla_horas: number }>(
    `select id, sla_horas from public.contratos where id = any($1::uuid[]) order by numero nulls last`,
    [`{${curto},${longo},${rascunho}}`],
  );
  expect(sla.map((r) => r.sla_horas)).toEqual([2, 48, 24]);
});

// ── C4 ──────────────────────────────────────────────────────────────────────
test('C4: empresa NOVA nasce com calendario, politica de quatro metas e configuracao -- e o espaco PESSOAL nao ganha nada', async () => {
  const db = await bancoComMigrationsReais();
  const admin = await criarUsuario(db, { email: `admin-${randomUUID().slice(0, 8)}@sup064.local` });
  const { rows } = await comoUsuario(db, admin, () =>
    db.query<{ id: string }>(`select public.criar_espaco_empresa('Empresa Nova', '33000167000101') as id`),
  );
  const espaco = rows[0].id;
  const conta = async (sql: string, id: string) => (await db.query<{ n: number }>(sql, [id])).rows[0].n;
  expect(await conta(`select count(*)::int as n from public.calendarios_expediente where espaco_id = $1 and padrao`, espaco)).toBe(1);
  expect(await conta(
    `select count(*)::int as n from public.politica_sla_metas m join public.politicas_sla p on p.id = m.politica_id
      where p.espaco_id = $1 and p.padrao`, espaco)).toBe(4);
  expect(await conta(`select count(*)::int as n from public.suporte_configuracoes where espaco_id = $1 and valor_hora_avulsa is null`, espaco)).toBe(1);

  // D6: o espaco pessoal EXISTE (ancora) e NAO tem seed.
  expect(await conta(`select count(*)::int as n from public.espacos where id = $1 and pessoal`, admin)).toBe(1);
  expect(await conta(`select count(*)::int as n from public.calendarios_expediente where espaco_id = $1`, admin)).toBe(0);
});

// ── C5 ──────────────────────────────────────────────────────────────────────
test('C5: cliente_contatos -- gerir_clientes escreve; o atendente sem ele NAO escreve pela tabela; ninguem apaga', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const inserir = (uid: string) =>
    comoUsuario(db, uid, () =>
      db.query<{ id: string }>(
        `insert into public.cliente_contatos (espaco_id, cliente_id, nome, email) values ($1, $2, 'Joana', 'joana@padaria.test') returning id`,
        [c.espaco, c.cliente],
      ),
    );
  // Ancora positiva: o comercial com o verbo grava.
  const { rows } = await inserir(c.comercial);
  expect(rows).toHaveLength(1);
  // O atendente sem `gerir_clientes`: o WITH CHECK do insert LEVANTA.
  const e = await comoUsuario(db, c.atendenteA, () =>
    erroDe(() => db.query(
      `insert into public.cliente_contatos (espaco_id, cliente_id, nome) values ($1, $2, 'Pedro')`,
      [c.espaco, c.cliente],
    )),
  );
  expect(e.code).toBe('42501');
  // No UPDATE o atendente TEM o grant de coluna -- a RLS FILTRA: zero linhas e releitura.
  const upd = await comoUsuario(db, c.atendenteA, () =>
    db.query(`update public.cliente_contatos set nome = 'Hackeado' where id = $1`, [rows[0].id]),
  );
  expect(upd.affectedRows).toBe(0);
  const { rows: rel } = await db.query<{ nome: string }>(`select nome from public.cliente_contatos where id = $1`, [rows[0].id]);
  expect(rel[0].nome).toBe('Joana');
  // DELETE nao tem grant para ninguem (inativar, nunca apagar): 42501 ate para o dono.
  const del = await comoUsuario(db, c.dono, () =>
    erroDe(() => db.query(`delete from public.cliente_contatos where id = $1`, [rows[0].id])),
  );
  expect(del.code).toBe('42501');
});

// ── C6 ──────────────────────────────────────────────────────────────────────
test('C6: as duas listas de grant de coluna de contratos tem as cinco colunas NOVAS e as ANTIGAS -- e pedido_id continua fora', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const { rows } = await comoUsuario(db, c.dono, () =>
    db.query<{ id: string }>(
      `insert into public.contratos (espaco_id, cliente_id, setor_id, titulo, status, periodicidade,
                                     horas_franquia_periodo, saldo_teto_percentual, valor_hora_excedente)
       values ($1, $2, $3, 'Com pacote', 'rascunho', 'mensal', 10, 0, 150) returning id`,
      [c.espaco, c.cliente, c.setorA],
    ),
  );
  expect(rows).toHaveLength(1);
  // Coluna ANTIGA continua no update (R4): se a lista perdeu `titulo`, isto vira 42501.
  const upd = await comoUsuario(db, c.dono, () =>
    db.query(`update public.contratos set titulo = 'Renomeado', horas_franquia_periodo = 20 where id = $1`, [rows[0].id]),
  );
  expect(upd.affectedRows).toBe(1);
  // A metade negativa: `pedido_id` fora das duas listas.
  const e = await comoUsuario(db, c.dono, () =>
    erroDe(() => db.query(`update public.contratos set pedido_id = null where id = $1`, [rows[0].id])),
  );
  expect(e.code).toBe('42501');
});

// ── C7 ──────────────────────────────────────────────────────────────────────
test('C7: a 0064 NAO e reaplicavel -- o pre-voo recusa com 55000 e nada muda', async () => {
  const db = await bancoComMigrationsReais();
  const antes = (await db.query<{ n: number }>(`select count(*)::int as n from public.calendarios_expediente`)).rows[0].n;
  const e = await erroDe(() => db.exec(sqlDa('0064_suporte.sql')));
  expect(e.message).toMatch(/0064: a tabela .* ja existe/);
  const depois = (await db.query<{ n: number }>(`select count(*)::int as n from public.calendarios_expediente`)).rows[0].n;
  expect(depois).toBe(antes);
});

// ── C8 ──────────────────────────────────────────────────────────────────────
test('C8: o pacote de horas e coerente por constraint -- unica com franquia e franquia sem valor recusam, o completo passa', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const tentar = (periodicidade: string, franquia: number | null, teto: number | null, validade: number | null, valor: number | null) =>
    db.query(
      `insert into public.contratos (espaco_id, cliente_id, titulo, periodicidade, horas_franquia_periodo,
                                     saldo_teto_percentual, saldo_validade_periodos, valor_hora_excedente)
       values ($1, $2, 'P', $3, $4, $5, $6, $7)`,
      [c.espaco, c.cliente, periodicidade, franquia, teto, validade, valor],
    );
  expect((await erroDe(() => tentar('unica', 10, 0, null, 100))).code).toBe('23514');
  expect((await erroDe(() => tentar('mensal', 10, 0, null, null))).code).toBe('23514');
  expect((await erroDe(() => tentar('mensal', 10, 25, null, 100))).code).toBe('23514');
  expect((await erroDe(() => tentar('mensal', null, 0, null, null))).code).toBe('23514');
  // Ancoras: o pacote completo e o contrato sem pacote passam.
  await tentar('mensal', 10, 25, 3, 100);
  await tentar('mensal', null, null, null, null);
});

// ── C9 ──────────────────────────────────────────────────────────────────────
test('C9: janelas de expediente validas por funcao imutavel -- sobreposicao e semana vazia recusam', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const semana = (seg: unknown) =>
    JSON.stringify({ dom: [], seg, ter: [], qua: [], qui: [], sex: [], sab: [] });
  const tentar = (janelas: string) =>
    db.query(`insert into public.calendarios_expediente (espaco_id, nome, janelas) values ($1, 'T', $2::jsonb)`, [c.espaco, janelas]);
  expect((await erroDe(() => tentar(semana([['08:00', '12:00'], ['11:00', '14:00']])))).code).toBe('23514');
  expect((await erroDe(() => tentar(semana([])))).code).toBe('23514');
  expect((await erroDe(() => tentar(semana([['12:00', '08:00']])))).code).toBe('23514');
  expect((await erroDe(() => tentar(semana([['8:00', '12:00']])))).code).toBe('23514');
  // Ancora: janela partida valida passa.
  await tentar(semana([['08:00', '12:00'], ['13:00', '18:00']]));
});

test('C9b: cargos.fator_consumo_horas nasce 1 e respeita a faixa 0,1 a 10', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const { rows } = await db.query<{ f: string }>(
    `select fator_consumo_horas::text as f from public.cargos where espaco_id = $1 limit 1`, [c.espaco],
  );
  expect(rows[0].f).toBe('1.00');
  const e = await erroDe(() => db.query(`update public.cargos set fator_consumo_horas = 0.05 where espaco_id = $1`, [c.espaco]));
  expect(e.code).toBe('23514');
  await db.query(`update public.cargos set fator_consumo_horas = 2 where espaco_id = $1`, [c.espaco]);
});

test('C9c: a concessao retroativa da os DOIS verbos, UMA vez, ao Admin legado nivel 1 protegido -- e nao ao cargo do cliente', async () => {
  // EPOCA 62: o Admin existe antes da 0064, como em producao. Sem este cargo o
  // Bloco L2 passaria por vacuidade no PGlite.
  const db = await bancoComMigrationsReais(62);
  const { espaco } = await novoEspacoComDono(db, 'Acme legado');
  const cargo = async (nome: string, nivel: number, protegido: boolean) =>
    (await db.query<{ id: string }>(
      `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel, protegido)
       values ($1, $2, 'tudo', '{lancar,faturar}'::public.permissao_cargo[], $3, $4) returning id`,
      [espaco, nome, nivel, protegido],
    )).rows[0].id;
  const admin = await cargo('Admin legado', 1, true);
  const cliente = await cargo('Gerente do cliente', 1, false);
  await db.exec(sqlDa('0063_verbos_suporte.sql'));
  await db.exec(sqlDa('0064_suporte.sql'));
  const verbos = async (id: string) =>
    (await db.query<{ v: string[] }>(`select permissoes::text[] as v from public.cargos where id = $1`, [id])).rows[0].v;
  const doAdmin = await verbos(admin);
  expect(doAdmin.filter((v) => v === 'atender_chamados')).toHaveLength(1);
  expect(doAdmin.filter((v) => v === 'gerir_suporte')).toHaveLength(1);
  expect(await verbos(cliente)).not.toContain('atender_chamados');
});
```

```
cd app && npx playwright test --project=unit tests/migration-0064.spec.ts
```
Esperado: **FAIL** — `0064_suporte.sql` não existe. Cole o vermelho.

- [ ] **Step 2: Escrever a `0064`, parte 1**

`supabase/migrations/0064_suporte.sql` — cabeçalho e blocos desta tarefa, **nesta ordem, com os marcadores literais**:

```sql
-- supabase/migrations/0064_suporte.sql
-- ============================================================================
-- 0064 -- SUPORTE fase 1: chamado com origem e contato, SLA em horas uteis por
-- prioridade com snapshot, apontamento unico (chamado ou projeto), pacote de
-- horas com fechamento de periodo e tempo e material na emissao.
--
-- Microprocessos `8.1` a `8.6` do setor 8 do mapa.
-- Spec: docs/superpowers/specs/2026-09-14-suporte-fase1-design.md (revisao 2).
--
-- SEGUNDA DE UM PAR: a 0063 acrescenta `atender_chamados` e `gerir_suporte` ao
-- enum e NADA MAIS (55P04). O pre-voo (Bloco 0) confere por `pg_enum`.
--
-- ESTA MIGRATION NAO E REAPLICAVEL (spec 4.1): o pre-voo recusa se qualquer
-- tabela desta fase ja existir. Os `if not exists` ficam como rede.
--
-- BLOCOS, EM ORDEM: 0 pre-voo - A enums - B auxiliares puras - C configuracao e
-- contatos - D colunas de contratos e cargos - T4 chamados e ciclo - T5 horas -
-- T6 as CINCO republicacoes - E seed, gatilho e migracao de sla_horas - RLS -
-- GRANTS - L2 concessao retroativa - M auto-verificacao.
--
-- O QUE ESTA MIGRATION NAO FAZ:
--  - NAO reescreve linha da 0057, 0058, 0060 ou 0062 (aplicadas, imutaveis). O
--    que ela faz com as cinco funcoes vivas e REPUBLICAR num arquivo novo;
--  - NAO apaga nem reescreve `contratos.sla_horas` (spec 4.8);
--  - NAO toca o grant de `cargos` (tabela inteira desde 0030:166 -- D2 do plano);
--  - NAO semeia espaco PESSOAL (D6 do plano): o signup nao passa a depender
--    desta fase;
--  - NAO toca `alter default privileges`.
--
-- ARQUIVO EM ASCII PURO. `raise exception U&'...'` NAO COMPILA: todo texto
-- acentuado mora numa constante `declare` e sai por '%'.
-- CADA `add constraint` vai em `do $$ if not exists (pg_constraint)`.
-- INDICE UNICO (espaco_id, id) ANTES DE TODA FK COMPOSTA (42830).
-- `contratos` TEM GATILHO DE CONGELAMENTO (0057:427): todo update em contrato
-- fora de rascunho liga `contratos.motor` antes.
-- ============================================================================


-- === Bloco 0: PRE-VOO -- RODA ANTES DE QUALQUER DDL =========================
do $$
declare
  v_n    integer;
  v_nome text;
  v_tab  text;
begin
  -- 1. OS DOIS VERBOS DA 0063, por pg_enum e NUNCA por cast.
  select count(*) into v_n
    from pg_enum e join pg_type t on t.oid = e.enumtypid
   where t.typname = 'permissao_cargo'
     and e.enumlabel in ('atender_chamados', 'gerir_suporte');
  if v_n <> 2 then
    raise exception '0064: a 0063 nao rodou -- achei % dos 2 verbos novos no enum', v_n
      using errcode = '55000';
  end if;

  -- 2. A 0062 APLICADA: o marcador dela no corpo de emitir_fatura.
  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'emitir_fatura'
     and pg_catalog.pg_get_functiondef(p.oid) like '%-- 0062 %';
  if v_n <> 1 then
    raise exception '0064: a 0062 nao esta aplicada -- achei % emitir_fatura com o marcador 0062', v_n
      using errcode = '55000';
  end if;

  -- 3. NENHUMA DAS CINCO FUNCOES QUE O BLOCO T6 REPUBLICA ESTA DUPLICADA.
  select p.proname, count(*) into v_nome, v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('montar_linhas_de_fatura', 'emitir_fatura', 'previa_de_fatura',
                       'cancelar_fatura', 'registrar_aditivo_de_contrato')
   group by p.proname
  having count(*) <> 1
   limit 1;
  if v_nome is not null then
    raise exception '0064: % tem % assinaturas -- sobrecarga viva', v_nome, v_n
      using errcode = '55000';
  end if;

  -- 4. NENHUMA TABELA DESTA FASE EXISTE (spec 4.1 -- D7 do plano).
  foreach v_tab in array array['cliente_contatos', 'suporte_configuracoes',
                               'calendarios_expediente', 'feriados', 'politicas_sla',
                               'politica_sla_metas', 'chamados', 'chamado_interacoes',
                               'apontamentos', 'contrato_fechamentos_horas',
                               'contrato_saldo_consumos', 'contrato_fechamento_eventos'] loop
    if to_regclass('public.' || v_tab) is not null then
      raise exception '0064: a tabela % ja existe -- esta migration nao e reaplicavel', v_tab
        using errcode = '55000';
    end if;
  end loop;
end $$;


-- === Bloco A: os SETE enums da fase =========================================
do $$ begin
  if not exists (select 1 from pg_type where typname = 'origem_chamado') then
    create type public.origem_chamado as enum
      ('telefone', 'whatsapp', 'email', 'presencial', 'reuniao', 'interno');
  end if;
  if not exists (select 1 from pg_type where typname = 'prioridade_chamado') then
    create type public.prioridade_chamado as enum ('baixa', 'normal', 'alta', 'urgente');
  end if;
  if not exists (select 1 from pg_type where typname = 'nivel_atendimento') then
    create type public.nivel_atendimento as enum ('n1', 'n2', 'n3');
  end if;
  --  `homologado` NAO E STATUS (spec 4.2): e o ATO de o cliente confirmar.
  if not exists (select 1 from pg_type where typname = 'status_chamado') then
    create type public.status_chamado as enum
      ('novo', 'em_atendimento', 'aguardando_cliente', 'resolvido', 'encerrado', 'cancelado');
  end if;
  if not exists (select 1 from pg_type where typname = 'tipo_interacao') then
    create type public.tipo_interacao as enum
      ('resposta_publica', 'nota_interna', 'mudanca_status', 'escalonamento',
       'atribuicao', 'mudanca_prioridade', 'reabertura', 'homologacao');
  end if;
  if not exists (select 1 from pg_type where typname = 'modo_contagem_sla') then
    create type public.modo_contagem_sla as enum ('horas_uteis', 'horas_corridas');
  end if;
  if not exists (select 1 from pg_type where typname = 'evento_fechamento') then
    create type public.evento_fechamento as enum ('fechado', 'reaberto');
  end if;
end $$;


-- === Bloco B: as auxiliares PURAS (antes das tabelas que as usam) ===========

--  `check` NAO pode consultar catalogo nem outra tabela; esta funcao e
-- IMUTAVEL e so olha o jsonb. Horarios `HH:MM`, inicio < fim, sem sobreposicao
-- no mesmo dia, AO MENOS UMA janela na semana, e EXATAMENTE as sete chaves.
create or replace function public.janelas_de_expediente_validas(p_janelas jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  c_dias constant text[] := array['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'];
  c_hora constant text := '^([01][0-9]|2[0-3]):[0-5][0-9]$';
  v_dia text;
  v_lista jsonb;
  v_par jsonb;
  v_ini text;
  v_fim text;
  v_fim_anterior text;
  v_total integer := 0;
begin
  if p_janelas is null or pg_catalog.jsonb_typeof(p_janelas) <> 'object' then
    return false;
  end if;
  if (select count(*) from pg_catalog.jsonb_object_keys(p_janelas)) <> 7 then
    return false;
  end if;
  foreach v_dia in array c_dias loop
    v_lista := p_janelas -> v_dia;
    if v_lista is null or pg_catalog.jsonb_typeof(v_lista) <> 'array' then
      return false;
    end if;
    v_fim_anterior := null;
    for v_par in
      select e.el from pg_catalog.jsonb_array_elements(v_lista) as e(el)
       order by (e.el ->> 0) collate "C"
    loop
      if pg_catalog.jsonb_typeof(v_par) <> 'array' or pg_catalog.jsonb_array_length(v_par) <> 2 then
        return false;
      end if;
      v_ini := v_par ->> 0;
      v_fim := v_par ->> 1;
      if v_ini is null or v_fim is null or v_ini !~ c_hora or v_fim !~ c_hora then
        return false;
      end if;
      if v_ini collate "C" >= v_fim collate "C" then
        return false;
      end if;
      if v_fim_anterior is not null and v_ini collate "C" < v_fim_anterior collate "C" then
        return false;
      end if;
      v_fim_anterior := v_fim;
      v_total := v_total + 1;
    end loop;
  end loop;
  return v_total > 0;
end $$;

--  O PASSO DO PERIODO como INTERVALO, e nunca um inteiro somado a data (achado
-- 15 da auditoria). `unica` devolve NULO: pacote de horas e recorrente.
create or replace function public.passo_da_periodicidade(p_periodicidade text)
returns interval
language sql
immutable
set search_path = ''
as $$
  select case p_periodicidade
           when 'mensal'     then interval '1 month'
           when 'trimestral' then interval '3 months'
           when 'semestral'  then interval '6 months'
           when 'anual'      then interval '12 months'
           else null
         end;
$$;

--  A GUARDA DE VIGENCIA (spec 5.1, D3 do plano). NAO EXISTIA funcao; o
-- predicado vivia copiado inline em cinco funcoes aplicadas, que NAO sao
-- tocadas. `p_data` nula da `false` (fail-closed): `vigente_desde <= null` e
-- NULL e `exists` com predicado NULL nao acha linha.
create or replace function public.contrato_em_vigor_em(p_contrato uuid, p_data date)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.contratos ct
     where ct.id = p_contrato
       and ct.status = 'vigente'::public.status_contrato
       and ct.vigente_desde <= p_data
       and (ct.data_fim is null or ct.data_fim >= p_data));
$$;

--  `posso_no_setor` responde pelo CHAMADOR (auth.uid()). Atribuir e escalonar
-- precisam perguntar por OUTRO membro (spec 5.1: "responsavel precisa ser
-- membro ativo com o verbo no setor"). A regua: dono passa; o verbo no cargo;
-- setor nulo passa o alcance; escopo `tudo` passa; escopos `setor` e
-- `proprios` passam SO no setor do proprio vinculo. DIVERGE de `posso_no_setor`
-- num ponto, e e de dominio: o atendente de escopo `proprios` PODE ser o
-- responsavel por um chamado do setor dele -- e isso que o escopo `proprios`
-- da fila (8.2 da spec: "responsavel ou autor") pressupoe.
create or replace function public.membro_pode_no_setor(
  p_espaco uuid, p_usuario uuid, p_setor uuid, p_verbo public.permissao_cargo)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select (m.papel = 'dono'::public.papel_espaco or p_verbo = any (c.permissoes))
       and (p_setor is null
            or m.papel = 'dono'::public.papel_espaco
            or c.escopo = 'tudo'::public.escopo_cargo
            or (c.escopo in ('setor'::public.escopo_cargo, 'proprios'::public.escopo_cargo)
                and m.setor_id = p_setor))
      from public.espaco_membros m
      left join public.cargos c on c.id = m.cargo_id and c.espaco_id = m.espaco_id
     where m.espaco_id = p_espaco and m.usuario_id = p_usuario and m.ativo), false);
$$;


-- === Bloco C: configuracao e contatos =======================================

--  `cliente_contatos` (4.3). NAO e tabela de usuario; na fase 2 ganha
-- `usuario_id` nulavel para o portal. Inativar, NUNCA apagar (sem grant de
-- delete). Nenhum dado pessoal sensivel -- a leitura acompanha a de clientes.
create table if not exists public.cliente_contatos (
  id          uuid        primary key default gen_random_uuid(),
  espaco_id   uuid        not null references public.espacos (id) on delete cascade,
  cliente_id  uuid        not null,
  nome        text        not null,
  email       text,
  telefone    text,
  cargo       text,
  principal   boolean     not null default false,
  ativo       boolean     not null default true,
  criado_em   timestamptz not null default now(),
  criado_por  uuid        default auth.uid() references auth.users (id) on delete set null,
  constraint cliente_contatos_nome_tamanho check (length(btrim(nome)) between 1 and 200),
  constraint cliente_contatos_email_formato
    check (email is null or email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')
);
create unique index if not exists uq_cliente_contatos_espaco_id
  on public.cliente_contatos (espaco_id, id);
create unique index if not exists uq_cliente_contatos_principal
  on public.cliente_contatos (cliente_id) where principal and ativo;
create index if not exists idx_cliente_contatos_cliente
  on public.cliente_contatos (espaco_id, cliente_id);

--  `suporte_configuracoes` (4.4). `valor_hora_avulsa` NULO E DADO: tempo sem
-- contrato NAO e faturavel ate o dono informar (a emissao recusa com 22023).
create table if not exists public.suporte_configuracoes (
  espaco_id         uuid          primary key references public.espacos (id) on delete cascade,
  valor_hora_avulsa numeric(12,2) check (valor_hora_avulsa >= 0)
                                  check (valor_hora_avulsa <> 'NaN'::numeric),
  atualizado_em     timestamptz   not null default now(),
  atualizado_por    uuid          references auth.users (id) on delete set null
);

--  `calendarios_expediente` (4.5). `fuso` e validado contra pg_timezone_names
-- NA RPC (check nao consulta catalogo).
create table if not exists public.calendarios_expediente (
  id         uuid        primary key default gen_random_uuid(),
  espaco_id  uuid        not null references public.espacos (id) on delete cascade,
  nome       text        not null,
  fuso       text        not null default 'America/Sao_Paulo',
  padrao     boolean     not null default false,
  janelas    jsonb       not null,
  criado_em  timestamptz not null default now(),
  constraint calendarios_nome_tamanho check (length(btrim(nome)) between 1 and 120),
  constraint calendarios_janelas_validas check (public.janelas_de_expediente_validas(janelas))
);
create unique index if not exists uq_calendarios_espaco_id
  on public.calendarios_expediente (espaco_id, id);
create unique index if not exists uq_calendarios_padrao
  on public.calendarios_expediente (espaco_id) where padrao;

--  `feriados` (4.5). Feriado suspende o DIA INTEIRO. Meio expediente e janela
-- menor, nao feriado.
create table if not exists public.feriados (
  id            uuid primary key default gen_random_uuid(),
  calendario_id uuid not null references public.calendarios_expediente (id) on delete cascade,
  data          date not null,
  descricao     text not null,
  constraint feriados_descricao_tamanho check (length(btrim(descricao)) between 1 and 120),
  constraint uq_feriados_calendario_data unique (calendario_id, data)
);

--  `politicas_sla` (4.6). Politica padrao tem de estar ativa.
create table if not exists public.politicas_sla (
  id                 uuid        primary key default gen_random_uuid(),
  espaco_id          uuid        not null references public.espacos (id) on delete cascade,
  nome               text        not null,
  calendario_id      uuid        not null,
  dias_para_encerrar integer     not null default 4 check (dias_para_encerrar between 1 and 28),
  padrao             boolean     not null default false,
  ativa              boolean     not null default true,
  criado_em          timestamptz not null default now(),
  constraint politicas_sla_nome_tamanho check (length(btrim(nome)) between 1 and 200),
  constraint politicas_sla_padrao_ativa check (not padrao or ativa)
);
create unique index if not exists uq_politicas_sla_espaco_id
  on public.politicas_sla (espaco_id, id);
create unique index if not exists uq_politicas_sla_padrao
  on public.politicas_sla (espaco_id) where padrao;

--  `politica_sla_metas` (4.6). O MODO E POR PRIORIDADE (achado 9). Toda
-- politica tem as quatro -- quem garante e `salvar_politica_sla`, que recebe as
-- quatro juntas.
create table if not exists public.politica_sla_metas (
  politica_id           uuid    not null references public.politicas_sla (id) on delete cascade,
  prioridade            public.prioridade_chamado not null,
  modo                  public.modo_contagem_sla  not null,
  primeira_resposta_min integer not null check (primeira_resposta_min > 0),
  resolucao_min         integer not null check (resolucao_min > 0),
  primary key (politica_id, prioridade),
  constraint politica_sla_metas_resolucao_depois check (resolucao_min >= primeira_resposta_min)
);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'fk_contato_cliente') then
    alter table public.cliente_contatos
      add constraint fk_contato_cliente
      foreign key (espaco_id, cliente_id) references public.clientes (espaco_id, id)
      on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_politica_calendario') then
    alter table public.politicas_sla
      add constraint fk_politica_calendario
      foreign key (espaco_id, calendario_id) references public.calendarios_expediente (espaco_id, id)
      on delete restrict;
  end if;
end $$;


-- === Bloco D: as colunas novas de `contratos` e `cargos` ====================
--  NULAVEIS E SEM DEFAULT em `contratos` (tabela viva): nao reescreve a tabela.
alter table public.contratos add column if not exists politica_sla_id        uuid;
alter table public.contratos add column if not exists horas_franquia_periodo numeric(8,2);
alter table public.contratos add column if not exists saldo_teto_percentual  numeric(5,2);
alter table public.contratos add column if not exists saldo_validade_periodos integer;
alter table public.contratos add column if not exists valor_hora_excedente   numeric(12,2);

--  `not null default 1` CONSTANTE nao reescreve a tabela no PG 11+.
alter table public.cargos add column if not exists fator_consumo_horas numeric(4,2) not null default 1;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'contratos_franquia_faixa') then
    alter table public.contratos add constraint contratos_franquia_faixa
      check (horas_franquia_periodo is null
             or (horas_franquia_periodo > 0 and horas_franquia_periodo <> 'NaN'::numeric));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'contratos_teto_faixa') then
    alter table public.contratos add constraint contratos_teto_faixa
      check (saldo_teto_percentual is null or saldo_teto_percentual between 0 and 100);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'contratos_validade_faixa') then
    alter table public.contratos add constraint contratos_validade_faixa
      check (saldo_validade_periodos is null or saldo_validade_periodos between 1 and 12);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'contratos_valor_hora_faixa') then
    alter table public.contratos add constraint contratos_valor_hora_faixa
      check (valor_hora_excedente is null
             or (valor_hora_excedente >= 0 and valor_hora_excedente <> 'NaN'::numeric));
  end if;
  --  A COERENCIA DO PACOTE (4.9): franquia nula => as outras tres nulas;
  -- franquia nao nula => teto e valor nao nulos, periodicidade recorrente, e
  -- validade obrigatoria quando o teto e maior que zero.
  if not exists (select 1 from pg_constraint where conname = 'contratos_pacote_coerente') then
    alter table public.contratos add constraint contratos_pacote_coerente
      check (
        (horas_franquia_periodo is null and saldo_teto_percentual is null
         and saldo_validade_periodos is null and valor_hora_excedente is null)
        or
        (horas_franquia_periodo is not null and saldo_teto_percentual is not null
         and valor_hora_excedente is not null and periodicidade <> 'unica'
         and (saldo_teto_percentual = 0 or saldo_validade_periodos is not null))
      );
  end if;
  --  `restrict`, NUNCA `set null`: o set null e um UPDATE em `contratos` e
  -- morreria no gatilho de congelamento (0057:442-444). Politica nao se apaga,
  -- se inativa.
  if not exists (select 1 from pg_constraint where conname = 'fk_contrato_politica_sla') then
    alter table public.contratos add constraint fk_contrato_politica_sla
      foreign key (espaco_id, politica_sla_id) references public.politicas_sla (espaco_id, id)
      on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'cargos_fator_consumo_faixa') then
    alter table public.cargos add constraint cargos_fator_consumo_faixa
      check (fator_consumo_horas between 0.1 and 10);
  end if;
end $$;


-- === Bloco T4: chamados, calendario e ciclo -- ESCRITO NA T4. NAO REMOVER. ===

-- === Bloco T5: apontamentos e horas -- ESCRITO NA T5. NAO REMOVER. ===

-- === Bloco T6: as CINCO republicacoes -- ESCRITO NA T6. NAO REMOVER. ===


-- === Bloco E: seed, gatilho de `espacos` e a migracao de `sla_horas` ========

--  O SEED DE UM ESPACO (4.7). IDEMPOTENTE por construcao (so cria o que falta):
-- o gatilho e a migracao chamam a mesma funcao. Metas da secao 14.1 (assumido).
create or replace function public.semear_suporte_do_espaco(p_espaco uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_calendario constant text := U&'Expediente padr\00E3o';
  c_politica   constant text := U&'Pol\00EDtica padr\00E3o';
  v_cal uuid;
  v_pol uuid;
begin
  if p_espaco is null then
    raise exception '0064: semear_suporte_do_espaco sem espaco' using errcode = '22023';
  end if;

  select c.id into v_cal from public.calendarios_expediente c
   where c.espaco_id = p_espaco and c.padrao;
  if v_cal is null then
    insert into public.calendarios_expediente (espaco_id, nome, fuso, padrao, janelas)
    values (p_espaco, c_calendario, 'America/Sao_Paulo', true,
            '{"dom": [], "seg": [["08:00","12:00"],["13:00","18:00"]],
              "ter": [["08:00","12:00"],["13:00","18:00"]],
              "qua": [["08:00","12:00"],["13:00","18:00"]],
              "qui": [["08:00","12:00"],["13:00","18:00"]],
              "sex": [["08:00","12:00"],["13:00","18:00"]], "sab": []}'::jsonb)
    returning id into v_cal;
  end if;

  select p.id into v_pol from public.politicas_sla p
   where p.espaco_id = p_espaco and p.padrao;
  if v_pol is null then
    insert into public.politicas_sla (espaco_id, nome, calendario_id, dias_para_encerrar, padrao, ativa)
    values (p_espaco, c_politica, v_cal, 4, true, true)
    returning id into v_pol;
    insert into public.politica_sla_metas (politica_id, prioridade, modo, primeira_resposta_min, resolucao_min)
    values (v_pol, 'urgente', 'horas_uteis', 60, 240),
           (v_pol, 'alta',    'horas_uteis', 240, 960),
           (v_pol, 'normal',  'horas_uteis', 480, 2400),
           (v_pol, 'baixa',   'horas_uteis', 960, 4800);
  end if;

  insert into public.suporte_configuracoes (espaco_id, valor_hora_avulsa)
  values (p_espaco, null)
  on conflict (espaco_id) do nothing;
end $$;

--  O GATILHO roda NA MESMA TRANSACAO da criacao do espaco: se falhar, a
-- empresa nao nasce -- intencional (espaco sem calendario quebraria o
-- primeiro chamado). SO EMPRESA (D6): o signup nao depende disto.
create or replace function public.gatilho_semear_suporte()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not new.pessoal then
    perform public.semear_suporte_do_espaco(new.id);
  end if;
  return null;
end $$;

drop trigger if exists trg_semear_suporte_do_espaco on public.espacos;
create trigger trg_semear_suporte_do_espaco
  after insert on public.espacos
  for each row execute function public.gatilho_semear_suporte();

--  OS ESPACOS QUE JA EXISTEM.
do $$
declare
  v record;
begin
  for v in select e.id from public.espacos e where not e.pessoal order by e.criado_em loop
    perform public.semear_suporte_do_espaco(v.id);
  end loop;
end $$;

--  A MIGRACAO DE `sla_horas` (4.8). A COLUNA NAO SE APAGA NEM SE REESCREVE.
-- `normal` em HORAS CORRIDAS (e o que o numero significava quando a 0057 o
-- gravou), `resolucao = sla_horas * 60` e `primeira = least(meta_padrao,
-- sla_horas * 60)` para nunca violar o check. `numero` e NULO em rascunho
-- (0057:116) -- dai o coalesce do nome. So contrato AINDA sem politica.
do $$
declare
  c_sem_numero constant text := U&'sem n\00FAmero \2014 ';
  v        record;
  v_padrao uuid;
  v_pol    uuid;
  v_min    integer;
begin
  perform pg_catalog.set_config('contratos.motor', 'on', true);
  for v in
    select ct.id, ct.espaco_id, ct.numero, ct.titulo, ct.sla_horas
      from public.contratos ct
     where ct.sla_horas is not null and ct.politica_sla_id is null
     order by ct.espaco_id, ct.criado_em
  loop
    select p.id into v_padrao from public.politicas_sla p
     where p.espaco_id = v.espaco_id and p.padrao;
    if v_padrao is null then
      perform public.semear_suporte_do_espaco(v.espaco_id);
      select p.id into v_padrao from public.politicas_sla p
       where p.espaco_id = v.espaco_id and p.padrao;
    end if;
    v_min := v.sla_horas * 60;

    insert into public.politicas_sla (espaco_id, nome, calendario_id, dias_para_encerrar, padrao, ativa)
    select v.espaco_id,
           'Contrato ' || coalesce(v.numero::text, c_sem_numero || left(v.titulo, 60)),
           p.calendario_id, p.dias_para_encerrar, false, true
      from public.politicas_sla p where p.id = v_padrao
    returning id into v_pol;

    insert into public.politica_sla_metas (politica_id, prioridade, modo, primeira_resposta_min, resolucao_min)
    select v_pol, m.prioridade,
           case when m.prioridade = 'normal' then 'horas_corridas'::public.modo_contagem_sla else m.modo end,
           case when m.prioridade = 'normal' then least(m.primeira_resposta_min, v_min) else m.primeira_resposta_min end,
           case when m.prioridade = 'normal' then v_min else m.resolucao_min end
      from public.politica_sla_metas m
     where m.politica_id = v_padrao;

    update public.contratos set politica_sla_id = v_pol where id = v.id;
  end loop;
  --  DESLIGA O MOTOR: o resto da transacao nao pode herdar a liberacao.
  perform pg_catalog.set_config('contratos.motor', '', true);
end $$;


-- === Bloco RLS-T3 ===========================================================
alter table public.cliente_contatos       enable row level security;
alter table public.suporte_configuracoes  enable row level security;
alter table public.calendarios_expediente enable row level security;
alter table public.feriados               enable row level security;
alter table public.politicas_sla          enable row level security;
alter table public.politica_sla_metas     enable row level security;

--  CONFIGURACAO: todo membro LE (o prazo aparece na tela de quem atende).
-- NENHUMA policy de escrita: seladas, a porta e a RPC (8.3).
drop policy if exists suporte_configuracoes_select on public.suporte_configuracoes;
create policy suporte_configuracoes_select on public.suporte_configuracoes
  for select to authenticated using (espaco_id in (select public.espacos_meus()));

drop policy if exists calendarios_expediente_select on public.calendarios_expediente;
create policy calendarios_expediente_select on public.calendarios_expediente
  for select to authenticated using (espaco_id in (select public.espacos_meus()));

drop policy if exists politicas_sla_select on public.politicas_sla;
create policy politicas_sla_select on public.politicas_sla
  for select to authenticated using (espaco_id in (select public.espacos_meus()));

--  As duas filhas sobem pela mae. A RLS da mae e aplicada dentro do exists e
-- a mae nao nomeia a filha: sem ciclo.
drop policy if exists feriados_select on public.feriados;
create policy feriados_select on public.feriados
  for select to authenticated
  using (exists (select 1 from public.calendarios_expediente c
                  where c.id = feriados.calendario_id
                    and c.espaco_id in (select public.espacos_meus())));

drop policy if exists politica_sla_metas_select on public.politica_sla_metas;
create policy politica_sla_metas_select on public.politica_sla_metas
  for select to authenticated
  using (exists (select 1 from public.politicas_sla p
                  where p.id = politica_sla_metas.politica_id
                    and p.espaco_id in (select public.espacos_meus())));

--  CONTATOS: leitura de quem le o cliente (0052:219-221); escrita do dono ou
-- de `gerir_clientes` (molde literal de clientes_insert/update, 0062:3614-3631).
-- A SEGUNDA PORTA de escrita e `abrir_chamado` (T4), security definer.
drop policy if exists cliente_contatos_select on public.cliente_contatos;
create policy cliente_contatos_select on public.cliente_contatos
  for select to authenticated using (espaco_id in (select public.espacos_meus()));

drop policy if exists cliente_contatos_insert on public.cliente_contatos;
create policy cliente_contatos_insert on public.cliente_contatos
  for insert to authenticated
  with check (espaco_id in (select public.espacos_meus_como_dono())
              or coalesce(public.posso_no_setor(espaco_id, null::uuid,
                            'gerir_clientes'::public.permissao_cargo), false));

drop policy if exists cliente_contatos_update on public.cliente_contatos;
create policy cliente_contatos_update on public.cliente_contatos
  for update to authenticated
  using      (espaco_id in (select public.espacos_meus_como_dono())
              or coalesce(public.posso_no_setor(espaco_id, null::uuid,
                            'gerir_clientes'::public.permissao_cargo), false))
  with check (espaco_id in (select public.espacos_meus_como_dono())
              or coalesce(public.posso_no_setor(espaco_id, null::uuid,
                            'gerir_clientes'::public.permissao_cargo), false));

-- === Bloco RLS-T4 ===

-- === Bloco RLS-T5 ===


-- === Bloco GRANTS-T3 ========================================================
grant select on public.suporte_configuracoes  to authenticated;
grant select on public.calendarios_expediente to authenticated;
grant select on public.feriados               to authenticated;
grant select on public.politicas_sla          to authenticated;
grant select on public.politica_sla_metas     to authenticated;
grant select on public.cliente_contatos       to authenticated;

revoke insert, update, delete on public.suporte_configuracoes  from authenticated;
revoke insert, update, delete on public.calendarios_expediente from authenticated;
revoke insert, update, delete on public.feriados               from authenticated;
revoke insert, update, delete on public.politicas_sla          from authenticated;
revoke insert, update, delete on public.politica_sla_metas     from authenticated;
revoke all on public.suporte_configuracoes  from anon;
revoke all on public.calendarios_expediente from anon;
revoke all on public.feriados               from anon;
revoke all on public.politicas_sla          from anon;
revoke all on public.politica_sla_metas     from anon;
revoke all on public.cliente_contatos       from anon;

--  CONTATOS: grant de COLUNA. `espaco_id` e `cliente_id` so no insert (mover
-- contato de cliente nao e operacao). SEM delete: inativar, nunca apagar.
revoke insert, update, delete on table public.cliente_contatos from authenticated;
grant insert (espaco_id, cliente_id, nome, email, telefone, cargo, principal, ativo)
  on table public.cliente_contatos to authenticated;
grant update (nome, email, telefone, cargo, principal, ativo)
  on table public.cliente_contatos to authenticated;

--  AS DUAS LISTAS DE `contratos`, REESCRITAS INTEIRAS (4.9, R4). O erro e
-- SILENCIOSO NOS DOIS SENTIDOS (0057:1272-1274): omitir coluna antiga apaga o
-- campo da tela com 42501; faltar a nova no insert faz o defeito parecer
-- intermitente. Molde: revoke amplo -> grant da lista, DEPOIS de tudo.
revoke insert, update on table public.contratos from authenticated;
grant insert (espaco_id, cliente_id, setor_id, titulo, objeto,
              status, valor_periodo, periodicidade, dia_vencimento,
              data_inicio, data_fim, renovacao_automatica, aviso_dias,
              sla_horas, indice_reajuste,
              politica_sla_id, horas_franquia_periodo, saldo_teto_percentual,
              saldo_validade_periodos, valor_hora_excedente)
  on table public.contratos to authenticated;   -- VINTE colunas (15 + 5)
grant update (cliente_id, setor_id, titulo, objeto, status, valor_periodo,
              periodicidade, dia_vencimento, data_inicio, data_fim,
              renovacao_automatica, aviso_dias, sla_horas, indice_reajuste,
              politica_sla_id, horas_franquia_periodo, saldo_teto_percentual,
              saldo_validade_periodos, valor_hora_excedente)
  on table public.contratos to authenticated;   -- DEZENOVE colunas (14 + 5)

--  AS AUXILIARES DESTA PARTE: SEM grant nenhum.
revoke all on function public.janelas_de_expediente_validas(jsonb) from public, anon, authenticated;
revoke all on function public.passo_da_periodicidade(text) from public, anon, authenticated;
revoke all on function public.contrato_em_vigor_em(uuid, date) from public, anon, authenticated;
revoke all on function public.membro_pode_no_setor(uuid, uuid, uuid, public.permissao_cargo) from public, anon, authenticated;
revoke all on function public.semear_suporte_do_espaco(uuid) from public, anon, authenticated;
revoke all on function public.gatilho_semear_suporte() from public, anon, authenticated;

-- === Bloco GRANTS-T4 ===

-- === Bloco GRANTS-T5 ===

-- === Bloco GRANTS-T6 ===


-- === Bloco L2: a concessao retroativa ao cargo nivel 1 protegido ============
--  Recorte `nivel = 1 and protegido` (0062:3821). Dois updates, um por verbo,
-- com `not (@>)`: idempotente POR VERBO. Espaco NOVO ja nasce com o enum
-- inteiro (`criar_espaco_empresa` usa enum_range).
update public.cargos
   set permissoes = permissoes || array['atender_chamados']::public.permissao_cargo[]
 where nivel = 1 and protegido
   and not (permissoes @> array['atender_chamados']::public.permissao_cargo[]);

update public.cargos
   set permissoes = permissoes || array['gerir_suporte']::public.permissao_cargo[]
 where nivel = 1 and protegido
   and not (permissoes @> array['gerir_suporte']::public.permissao_cargo[]);


-- === Bloco M: auto-verificacao ==============================================
--  O BLOCO NASCE PARCIAL, E O "POR QUE" E ESTE: migration e UMA transacao, e
-- uma assercao que afere o que ainda nao foi escrito derruba o arquivo inteiro
-- e apaga o sinal de todos os casos (docs/HARNESS.md:175-191). As assercoes
-- M10-M19 entram nas T4, T5 e T6, quando os objetos existirem. TODA MENSAGEM
-- DIZ O NUMERO ACHADO.
do $$
declare
  v_n      integer;
  v_dentro integer;
  v_tab    text;
  v_msg    text;
  c_insert constant text[] := array['espaco_id','cliente_id','setor_id','titulo','objeto',
    'status','valor_periodo','periodicidade','dia_vencimento','data_inicio','data_fim',
    'renovacao_automatica','aviso_dias','sla_horas','indice_reajuste','politica_sla_id',
    'horas_franquia_periodo','saldo_teto_percentual','saldo_validade_periodos','valor_hora_excedente'];
begin
  -- M1. AS SEIS TABELAS DESTA PARTE EXISTEM COM RLS LIGADA.
  --     Vermelha se: uma tabela faltar ou o `enable row level security` sumir.
  foreach v_tab in array array['cliente_contatos','suporte_configuracoes','calendarios_expediente',
                               'feriados','politicas_sla','politica_sla_metas'] loop
    select count(*) into v_n from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relname = v_tab and c.relkind = 'r' and c.relrowsecurity;
    if v_n <> 1 then
      raise exception '0064 M1: % ausente ou sem RLS (achei %)', v_tab, v_n;
    end if;
  end loop;

  -- M2. OS SETE ENUMS COM A CONTAGEM EXATA.
  select string_agg(x.tipo || '=' || coalesce(y.n, 0)::text, ', ') into v_msg
    from (values ('origem_chamado', 6), ('prioridade_chamado', 4), ('nivel_atendimento', 3),
                 ('status_chamado', 6), ('tipo_interacao', 8), ('modo_contagem_sla', 2),
                 ('evento_fechamento', 2)) as x(tipo, esperado)
    left join (select t.typname::text as typname, count(*)::int as n
                 from pg_type t join pg_enum e on e.enumtypid = t.oid group by t.typname) y
      on y.typname = x.tipo
   where coalesce(y.n, 0) <> x.esperado;
  if v_msg is not null then
    raise exception '0064 M2: enums com contagem errada: %', v_msg;
  end if;

  -- M3. `permissao_cargo` TEM DEZESSETE VALORES e os dois desta fase.
  select count(*) into v_n from unnest(enum_range(null::public.permissao_cargo));
  if v_n <> 17 then
    raise exception '0064 M3: permissao_cargo tem % valores, esperava 17 -- a 0063 rodou?', v_n;
  end if;

  -- M4. AS COLUNAS: cinco em contratos, uma em cargos, e `sla_horas` INTACTA.
  foreach v_tab in array array['politica_sla_id','horas_franquia_periodo','saldo_teto_percentual',
                               'saldo_validade_periodos','valor_hora_excedente','sla_horas'] loop
    if not exists (select 1 from information_schema.columns
                    where table_schema = 'public' and table_name = 'contratos' and column_name = v_tab) then
      raise exception '0064 M4: contratos NAO TEM a coluna %', v_tab;
    end if;
  end loop;
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'cargos'
                    and column_name = 'fator_consumo_horas' and is_nullable = 'NO') then
    raise exception '0064 M4: cargos sem fator_consumo_horas NOT NULL';
  end if;

  -- M5. AS DUAS LISTAS DE GRANT DE COLUNA DE `contratos` (R4), por
  --     `has_column_privilege` (molde 0022:839) -- contar linhas de
  --     column_privileges duplicaria com mais de um grantor. Vermelha se:
  --     faltar coluna nova, sumir coluna antiga, ou abrir coluna da trilha.
  foreach v_tab in array c_insert loop
    if not has_column_privilege('authenticated', 'public.contratos', v_tab, 'INSERT') then
      raise exception '0064 M5: contratos.% sem grant de INSERT para authenticated', v_tab;
    end if;
    if v_tab <> 'espaco_id' and not has_column_privilege('authenticated', 'public.contratos', v_tab, 'UPDATE') then
      raise exception '0064 M5: contratos.% sem grant de UPDATE para authenticated', v_tab;
    end if;
  end loop;
  foreach v_tab in array array['pedido_id', 'numero', 'vigente_desde', 'aprovado_por', 'encerrado_em'] loop
    if has_column_privilege('authenticated', 'public.contratos', v_tab, 'INSERT')
       or has_column_privilege('authenticated', 'public.contratos', v_tab, 'UPDATE') then
      raise exception '0064 M5: contratos.% (trilha) ficou gravavel pelo cliente', v_tab;
    end if;
  end loop;
  if has_column_privilege('authenticated', 'public.contratos', 'espaco_id', 'UPDATE') then
    raise exception '0064 M5: contratos.espaco_id ficou com UPDATE';
  end if;

  -- M6. SELADAS SEM ESCRITA, COM LEITURA (ancora), E anon SEM NADA.
  foreach v_tab in array array['suporte_configuracoes','calendarios_expediente','feriados',
                               'politicas_sla','politica_sla_metas'] loop
    if has_table_privilege('authenticated', 'public.' || v_tab, 'INSERT')
       or has_table_privilege('authenticated', 'public.' || v_tab, 'UPDATE')
       or has_table_privilege('authenticated', 'public.' || v_tab, 'DELETE') then
      raise exception '0064 M6: % nao esta selada para authenticated', v_tab;
    end if;
    if not has_table_privilege('authenticated', 'public.' || v_tab, 'SELECT') then
      raise exception '0064 M6: % sem select para authenticated -- a tela levaria 42501', v_tab;
    end if;
    if has_table_privilege('anon', 'public.' || v_tab, 'SELECT') then
      raise exception '0064 M6: anon le %', v_tab;
    end if;
  end loop;
  if has_table_privilege('authenticated', 'public.cliente_contatos', 'DELETE')
     or not has_column_privilege('authenticated', 'public.cliente_contatos', 'nome', 'UPDATE')
     or has_column_privilege('authenticated', 'public.cliente_contatos', 'cliente_id', 'UPDATE') then
    raise exception '0064 M6: grants de cliente_contatos fora do desenho';
  end if;

  -- M7. O GATILHO DE `espacos` (AFTER INSERT FOR EACH ROW) E O SEED COMPLETO.
  select count(*) into v_n from pg_trigger t
   where t.tgname = 'trg_semear_suporte_do_espaco'
     and t.tgrelid = 'public.espacos'::regclass and not t.tgisinternal
     and (t.tgtype & 1) = 1 and (t.tgtype & 2) = 0 and (t.tgtype & 4) = 4;
  if v_n <> 1 then
    raise exception '0064 M7: trg_semear_suporte_do_espaco ausente ou nao e AFTER INSERT FOR EACH ROW (achei %)', v_n;
  end if;
  select count(*) into v_n from public.espacos e
   where not e.pessoal
     and (not exists (select 1 from public.calendarios_expediente c where c.espaco_id = e.id and c.padrao)
          or not exists (select 1 from public.suporte_configuracoes s where s.espaco_id = e.id)
          or (select count(*) from public.politica_sla_metas m join public.politicas_sla p on p.id = m.politica_id
               where p.espaco_id = e.id and p.padrao) <> 4);
  if v_n <> 0 then
    raise exception '0064 M7: % empresas sem seed completo de suporte', v_n;
  end if;

  -- M8. CADA CONTRATO COM sla_horas TEM POLITICA (4.8).
  select count(*) into v_n from public.contratos
   where sla_horas is not null and politica_sla_id is null;
  if v_n <> 0 then
    raise exception '0064 M8: % contratos com sla_horas sem politica migrada', v_n;
  end if;

  -- M9. OS DOIS VERBOS NO CARGO NIVEL 1 PROTEGIDO. ATENCAO: no PGlite nao ha
  --     cargo quando a migration roda e esta assercao passa por VACUIDADE --
  --     quem prova e o caso C9c e, em producao, a T15 Passo 9.
  select count(*) into v_n from public.cargos
   where nivel = 1 and protegido
     and not (permissoes @> array['atender_chamados', 'gerir_suporte']::public.permissao_cargo[]);
  if v_n <> 0 then
    raise exception '0064 M9: % cargos nivel 1 protegidos sem os dois verbos de suporte', v_n;
  end if;
end $$;

-- === Bloco M-T4 ===

-- === Bloco M-T5 ===

-- === Bloco M-T6 ===
```

`supabase/migrations/rollback/0064_down.sql` — a parte desta tarefa (as T4–T6 inserem **acima** do bloco "T3" as suas partes, porque o `down` desfaz na ordem inversa):

```sql
-- ============================================================================
-- 0064_down -- desfaz a 0064. RODA ANTES DA 0062_down, NUNCA DEPOIS.
--
-- NAO devolve verbo nenhum dos cargos (verbo inerte nao faz mal) e NAO remove
-- os valores do enum (0063_down e no-op). NAO apaga `contratos.sla_horas`
-- (nunca foi tocada). APAGA as politicas migradas junto com as tabelas.
-- ============================================================================

-- === DOWN-T6 (a T6 escreve aqui: as cinco funcoes voltam ao corpo COPIADO da 0062/0058) ===

-- === DOWN-T5 (a T5 escreve aqui) ===

-- === DOWN-T4 (a T4 escreve aqui) ===

-- === DOWN-T3 ===
drop trigger if exists trg_semear_suporte_do_espaco on public.espacos;
drop function if exists public.gatilho_semear_suporte();
drop function if exists public.semear_suporte_do_espaco(uuid);

--  AS DUAS LISTAS DE `contratos` VOLTAM A 15/14 -- ANTES de derrubar as colunas.
revoke insert, update on table public.contratos from authenticated;
grant insert (espaco_id, cliente_id, setor_id, titulo, objeto,
              status, valor_periodo, periodicidade, dia_vencimento,
              data_inicio, data_fim, renovacao_automatica, aviso_dias,
              sla_horas, indice_reajuste)
  on table public.contratos to authenticated;
grant update (cliente_id, setor_id, titulo, objeto, status, valor_periodo,
              periodicidade, dia_vencimento, data_inicio, data_fim,
              renovacao_automatica, aviso_dias, sla_horas, indice_reajuste)
  on table public.contratos to authenticated;

alter table public.contratos drop constraint if exists fk_contrato_politica_sla;
alter table public.contratos drop constraint if exists contratos_pacote_coerente;
alter table public.contratos drop constraint if exists contratos_valor_hora_faixa;
alter table public.contratos drop constraint if exists contratos_validade_faixa;
alter table public.contratos drop constraint if exists contratos_teto_faixa;
alter table public.contratos drop constraint if exists contratos_franquia_faixa;
alter table public.contratos drop column if exists valor_hora_excedente;
alter table public.contratos drop column if exists saldo_validade_periodos;
alter table public.contratos drop column if exists saldo_teto_percentual;
alter table public.contratos drop column if exists horas_franquia_periodo;
alter table public.contratos drop column if exists politica_sla_id;
alter table public.cargos drop constraint if exists cargos_fator_consumo_faixa;
alter table public.cargos drop column if exists fator_consumo_horas;

drop table if exists public.politica_sla_metas;
drop table if exists public.politicas_sla;
drop table if exists public.feriados;
drop table if exists public.calendarios_expediente;
drop table if exists public.suporte_configuracoes;
drop table if exists public.cliente_contatos;

drop function if exists public.membro_pode_no_setor(uuid, uuid, uuid, public.permissao_cargo);
drop function if exists public.contrato_em_vigor_em(uuid, date);
drop function if exists public.passo_da_periodicidade(text);
drop function if exists public.janelas_de_expediente_validas(jsonb);

drop type if exists public.evento_fechamento;
drop type if exists public.modo_contagem_sla;
drop type if exists public.tipo_interacao;
drop type if exists public.status_chamado;
drop type if exists public.nivel_atendimento;
drop type if exists public.prioridade_chamado;
drop type if exists public.origem_chamado;
```

E os quatro rollbacks anteriores (F3) — cada um ganha, **imediatamente antes** do `drop table` indicado, o bloco:

`rollback/0051_down.sql` (antes de `:15`) e `rollback/0052_down.sql` (antes de `:25`) e `rollback/0057_down.sql` (antes de `:63`) e `rollback/0060_down.sql` (antes de `:75`):

```sql
-- 0064 (Suporte) aponta FK para esta tabela. Sem estas linhas o drop abaixo
-- falha enquanto a 0064 estiver aplicada. A 0064_down e a porta certa; estas
-- linhas sao a rede para quem rodar este down sozinho.
--  A VIEW E AS FUNCOES QUE DEPENDEM DO TIPO-LINHA VEM ANTES (2BP01): a view
-- `chamados_com_sla` le `chamados`; `status_efetivo_do_chamado` recebe
-- `public.chamados`; `chamado_para_escrita` e `apontamento_para_escrita`
-- devolvem o tipo-linha das tabelas.
drop view if exists public.chamados_com_sla;
drop function if exists public.status_efetivo_do_chamado(public.chamados);
drop function if exists public.chamado_para_escrita(uuid, public.permissao_cargo);
drop function if exists public.apontamento_para_escrita(uuid);
drop table if exists public.contrato_fechamento_eventos;
drop table if exists public.contrato_saldo_consumos;
drop table if exists public.apontamentos;
drop table if exists public.contrato_fechamentos_horas;
drop table if exists public.chamado_interacoes;
drop table if exists public.chamados;
drop table if exists public.cliente_contatos;
```

- [ ] **Step 3: Rodar os casos desta tarefa e ver verde**

```
cd app && npx playwright test --project=unit tests/migration-0064.spec.ts
```
Esperado: **C1–C9c PASS**. ⚠️ **Se o C3 falhar por `42501` do gatilho de congelamento**, o `set_config('contratos.motor', 'on', true)` não está antes do `update` — é o que ele prova.

- [ ] **Step 4: Rodar os vizinhos que leem o mesmo disco**

```
cd app && npx playwright test --project=unit tests/migration-0062.spec.ts tests/migration-0060.spec.ts tests/migration-0058.spec.ts tests/migration-0057.spec.ts tests/migration-0050.spec.ts tests/migration-0052.spec.ts
```
Esperado: **PASS** em todos — inclusive `migration-0062.spec.ts`, cujo caso 24 e sonda R1 a **T2** já fixou na época 62. ⚠️ **Se qualquer um ficar vermelho, PARE e relate** — a parte 1 mexeu onde não devia.

- [ ] **Step 5: `cd app && npm run lint && npm run build`; a conferência — TRÊS `grep`, as saídas coladas**

```
git status --short && git diff --stat
grep -rn "politica_sla_id\|horas_franquia_periodo\|fator_consumo_horas" app/src app/tests supabase/migrations
grep -n "drop table if exists public.chamados" supabase/migrations/rollback/*.sql
grep -n "contratos.motor" supabase/migrations/0064_suporte.sql
```
🔴 O segundo acha **quatro** arquivos nesta tarefa (`0051`, `0052`, `0057`, `0060`); o `0064_down` ganha a linha na T4. 🔴 O terceiro acha o `'on'` **e** o `''` da migração de `sla_horas`.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/0064_suporte.sql supabase/migrations/rollback/0064_down.sql supabase/migrations/rollback/0051_down.sql supabase/migrations/rollback/0052_down.sql supabase/migrations/rollback/0057_down.sql supabase/migrations/rollback/0060_down.sql app/tests/migration-0064.spec.ts
git commit -m "feat(db): migration 0064 parte 1 -- pre-voo que recusa reaplicacao, os sete enums, configuracao selada e contatos com escrita por gerir_clientes, as cinco colunas de pacote em contratos com as duas listas de grant reescritas inteiras, o fator de consumo em cargos, o seed por gatilho so em empresa, sla_horas migrado em horas corridas e a concessao retroativa (fase Suporte, T3)"
```

**Critério de pronto:** C1–C9c verdes; o Bloco M com **M1–M9** e o "por quê" da forma parcial escrito; os marcadores T4/T5/T6/RLS/GRANTS/M presentes; os quatro rollbacks anteriores com o bloco novo; `migration-0062/0060/0058/0057/0050/0052` verdes; build limpo; nada em produção.

---

### Task 4: 🔴 A `0064`, parte 2 — `chamados`, interações, o relógio, o snapshot, o ciclo, a configuração e a view

🔴 **Modelo: `opus`.** É **o número que o cliente cobra** (R2, R7, R9) e é **RLS por escopo** (`setor` e `proprios`).

**Files:**
- Modify: `supabase/migrations/0064_suporte.sql` (**só por adição** nos marcadores `Bloco T4`, `Bloco RLS-T4`, `Bloco GRANTS-T4`, `Bloco M-T4`)
- Modify: `supabase/migrations/rollback/0064_down.sql` (marcador `DOWN-T4`)
- Modify: `app/tests/migration-0064.spec.ts` (casos **C10–C30**)

**Interfaces:**
- Consumes (T3): enums; `public.contrato_em_vigor_em(uuid, date)`; `public.membro_pode_no_setor(uuid, uuid, uuid, public.permissao_cargo)`; tabelas de configuração e `cliente_contatos`; fábricas `montarCenario`, `contratoVigente`, `novoCliente`, `sqlDa` do spec. Existentes: `posso_no_setor` (`0060:594`), `meu_setor_no(uuid)` (`0032:225`).
- Produces (nomes exatos para T5–T12):
  - tabelas `public.chamados`, `public.chamado_interacoes`; view `public.chamados_com_sla` (todas as colunas de `chamados` + `status_efetivo public.status_chamado`, `sla_resposta text`, `sla_resolucao text`);
  - auxiliares **sem grant**: `somar_minutos(timestamptz, integer, public.modo_contagem_sla, uuid) returns timestamptz`, `minutos_entre(timestamptz, timestamptz, public.modo_contagem_sla, uuid) returns integer`, `snapshot_de_politica(uuid) returns jsonb`, `vencimentos_pelo_snapshot(timestamptz, jsonb, public.prioridade_chamado, integer) returns table(primeira_resposta_vence_em timestamptz, resolucao_vence_em timestamptz)`, `chamado_para_escrita(uuid, public.permissao_cargo) returns public.chamados`;
  - **com grant** (a view as chama): `status_efetivo_do_chamado(public.chamados) returns public.status_chamado`, `estado_de_sla(timestamptz, timestamptz, timestamptz, boolean, timestamptz) returns text`;
  - RPCs (grant a `authenticated`): `abrir_chamado(p_cliente uuid, p_contato uuid, p_novo_contato jsonb, p_contrato uuid, p_setor uuid, p_origem public.origem_chamado, p_prioridade public.prioridade_chamado, p_titulo text, p_descricao text, p_categoria text, p_faturavel boolean, p_continuacao_de uuid) returns uuid` · `responder_chamado(p_chamado uuid, p_texto text, p_publica boolean) returns uuid` · `mudar_status_chamado(p_chamado uuid, p_status public.status_chamado, p_texto text) returns void` · `escalonar_chamado(p_chamado uuid, p_nivel public.nivel_atendimento, p_motivo text, p_responsavel uuid) returns void` · `atribuir_chamado(p_chamado uuid, p_responsavel uuid) returns void` · `pegar_proximo_chamado(p_setor uuid) returns uuid` · `mudar_prioridade_chamado(p_chamado uuid, p_prioridade public.prioridade_chamado, p_texto text) returns void` · `resolver_chamado(p_chamado uuid, p_solucao text) returns void` · `homologar_chamado(p_chamado uuid, p_contato uuid, p_via public.origem_chamado) returns void` · `reabrir_chamado(p_chamado uuid, p_motivo text) returns void` · `salvar_calendario(p_espaco uuid, p_id uuid, p_nome text, p_fuso text, p_janelas jsonb, p_padrao boolean) returns uuid` · `salvar_feriado(p_calendario uuid, p_data date, p_descricao text) returns uuid` · `remover_feriado(p_feriado uuid) returns void` · `salvar_politica_sla(p_espaco uuid, p_politica jsonb, p_metas jsonb) returns uuid` · `definir_configuracao_suporte(p_espaco uuid, p_valor_hora_avulsa numeric) returns void` · `previa_de_vencimentos(p_politica uuid, p_inicio timestamptz) returns jsonb`.
  - ⚠️ `cancelar_chamado` **não** está aqui: ela lê `apontamentos` (T5).

> ### 🔴 As cinco regras do relógio, e onde cada uma é presa
>
> 1. **O prazo é o do SNAPSHOT** (§3 P2): `abrir_chamado` copia metas, modos, calendário e `dias_para_encerrar` para `sla_snapshot`. **Nenhuma RPC relê `politicas_sla` depois da abertura.** → **C20**.
> 2. **A fórmula é UMA** (§6.5): `resolucao_vence_em = somar_minutos(criado_em, meta.resolucao_min + pausa_acumulada_min, meta.modo, cal)`, **sempre a partir da abertura**. Abertura, saída de pausa, mudança de prioridade e reabertura chamam **`vencimentos_pelo_snapshot`** e mais nada. → **C18, C19**.
> 3. **A pausa entra no modo da meta de RESOLUÇÃO da prioridade atual** (§6.3), medida por `minutos_entre`. → **C18**.
> 4. **`aguardando_cliente` exige `primeira_resposta_em`** (§5.2); **nota interna não cumpre** (§2.3). → **C16, C17**.
> 5. **Encerrado por decurso é leitura** (§3 P3): `status_efetivo_do_chamado` em toda RPC de escrita e na view. → **C22**.

> ### ⚠️ A alçada do escopo `proprios`, e por que ela diverge do verbo cru
>
> `posso_no_setor` (`0060:594`) nega o escopo `proprios` em qualquer setor não nulo. Aplicada crua, o atendente `proprios` **não abriria nem atenderia chamado nenhum**, e o recorte de leitura de §8.2 ("responsável ou autor") não teria o que mostrar. **A regra desta fase:** abre no **próprio setor do vínculo** (`meu_setor_no`, a mesma perna de `posso_gerir_contrato`, `0057:547`) e escreve em chamado **do qual é responsável ou autor** — sempre com o verbo. Está em `chamado_para_escrita` e em `abrir_chamado`, com o caso **C26**.

- [ ] **Step 1: 🔴 A sonda do fuso no PGlite, ANTES de escrever teste**

```
cd app && node -e "const {PGlite}=require('@electric-sql/pglite');(async()=>{const db=new PGlite();const r=await db.query(\"select name from pg_timezone_names where name in ('America/Sao_Paulo','America/New_York') order by 1\");console.log(JSON.stringify(r.rows));await db.close()})()"
```
Esperado: `[{"name":"America/New_York"},{"name":"America/Sao_Paulo"}]`. 🔴 **Se vier vazio, PARE**: o PGlite não tem a base de fusos, os casos C10/C11 não podem rodar aqui, e isso é **divergência registrada**, nunca troca silenciosa de fuso. Cole a saída.

- [ ] **Step 2: Escrever os casos C10–C30 em `migration-0064.spec.ts` e vê-los falhar**

Acrescentar ao fim do arquivo:

```ts
// ── utilitarios da T4 ───────────────────────────────────────────────────────

type Fixture = {
  calendarios: Record<string, { fuso: string; janelas: unknown }>;
  somar: Array<{ nome: string; calendario: string; feriados: string[]; inicio: string; minutos: number; modo: string; esperado: string }>;
  entre: Array<{ nome: string; calendario: string; feriados: string[]; de: string; ate: string; modo: string; esperado: number }>;
};

const CASOS = JSON.parse(
  readFileSync(join(process.cwd(), 'tests', 'fixtures', 'casos-calendario-sla.json'), 'utf8'),
) as Fixture;

/** RPC como usuario, devolvendo a primeira coluna da primeira linha. */
async function rpc<T = unknown>(db: PGlite, uid: string, sql: string, params: unknown[] = []): Promise<T> {
  return comoUsuario(db, uid, async () => {
    const { rows } = await db.query<{ r: T }>(`select ${sql} as r`, params);
    return rows[0].r;
  });
}

type ArgsAbrir = {
  cliente?: string | null;
  contato?: string | null;
  novoContato?: Record<string, string> | null;
  contrato?: string | null;
  setor?: string | null;
  origem?: string;
  prioridade?: string | null;
  titulo?: string;
  descricao?: string;
  faturavel?: boolean | null;
  continuacaoDe?: string | null;
};

function sqlAbrir(c: Cenario, o: ArgsAbrir) {
  return {
    sql: `public.abrir_chamado($1, $2, $3::jsonb, $4, $5, $6::public.origem_chamado,
                               $7::public.prioridade_chamado, $8, $9, null, $10, $11)`,
    params: [
      o.cliente === undefined ? c.cliente : o.cliente,
      o.contato ?? null,
      o.novoContato === undefined ? JSON.stringify({ nome: 'Joana Lima', email: 'joana@padaria.test' })
        : o.novoContato === null ? null : JSON.stringify(o.novoContato),
      o.contrato ?? null,
      o.setor === undefined ? c.setorA : o.setor,
      o.origem ?? 'telefone',
      o.prioridade === undefined ? 'normal' : o.prioridade,
      o.titulo ?? 'Impressora fiscal nao imprime',
      o.descricao ?? 'Desde ontem a impressora do caixa 2 nao emite cupom.',
      o.faturavel ?? null,
      o.continuacaoDe ?? null,
    ],
  };
}

async function abrir(db: PGlite, c: Cenario, uid: string, o: ArgsAbrir = {}): Promise<string> {
  const { sql, params } = sqlAbrir(c, o);
  return rpc<string>(db, uid, sql, params);
}

function abrirErro(db: PGlite, c: Cenario, uid: string, o: ArgsAbrir = {}) {
  const { sql, params } = sqlAbrir(c, o);
  return comoUsuario(db, uid, () => erroDe(() => db.query(`select ${sql}`, params)));
}

type LinhaChamado = {
  numero: number; status: string; prioridade: string; nivel: string;
  responsavel_id: string | null; contato_id: string | null; setor_id: string;
  criado_em: string; pausado_desde: string | null; pausa_acumulada_min: number;
  primeira_resposta_em: string | null; primeira_resposta_vence_em: string; resolucao_vence_em: string;
  resolvido_em: string | null; encerrado_em: string | null; continuacao_de_id: string | null;
  sla_snapshot: { calendario_id: string; dias_para_encerrar: number; metas: Record<string, { modo: string; primeira_resposta_min: number; resolucao_min: number }> };
};

async function chamado(db: PGlite, id: string): Promise<LinhaChamado> {
  const { rows } = await db.query<LinhaChamado>(
    `select numero, status::text as status, prioridade::text as prioridade, nivel::text as nivel,
            responsavel_id, contato_id, setor_id, criado_em::text as criado_em,
            pausado_desde::text as pausado_desde, pausa_acumulada_min,
            primeira_resposta_em::text as primeira_resposta_em,
            primeira_resposta_vence_em::text as primeira_resposta_vence_em,
            resolucao_vence_em::text as resolucao_vence_em, resolvido_em::text as resolvido_em,
            encerrado_em::text as encerrado_em, continuacao_de_id, sla_snapshot
       from public.chamados where id = $1`,
    [id],
  );
  return rows[0];
}

/** Diferenca em minutos entre dois timestamptz, calculada PELO BANCO. */
async function minutosDesde(db: PGlite, a: string, b: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    `select round(extract(epoch from ($2::timestamptz - $1::timestamptz)) / 60)::int as n`, [a, b],
  );
  return rows[0].n;
}

/** Politica padrao do espaco com as QUATRO metas em horas CORRIDAS -- aritmetica sem calendario. */
async function politicaCorrida(db: PGlite, c: Cenario): Promise<string> {
  const { rows } = await db.query<{ id: string; cal: string }>(
    `select id, calendario_id as cal from public.politicas_sla where espaco_id = $1 and padrao`, [c.espaco],
  );
  return rpc<string>(db, c.gestor, `public.salvar_politica_sla($1, $2::jsonb, $3::jsonb)`, [
    c.espaco,
    JSON.stringify({ id: rows[0].id, nome: 'Politica corrida', calendario_id: rows[0].cal, dias_para_encerrar: 4, padrao: true, ativa: true }),
    JSON.stringify({
      urgente: { modo: 'horas_corridas', primeira_resposta_min: 30, resolucao_min: 120 },
      alta: { modo: 'horas_corridas', primeira_resposta_min: 60, resolucao_min: 300 },
      normal: { modo: 'horas_corridas', primeira_resposta_min: 60, resolucao_min: 600 },
      baixa: { modo: 'horas_corridas', primeira_resposta_min: 120, resolucao_min: 1200 },
    }),
  ]);
}

// ── C10 / C11 ───────────────────────────────────────────────────────────────
test('C10: somar_minutos da a MESMA resposta que o espelho TS, caso a caso da tabela compartilhada', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  expect(CASOS.somar.length).toBe(8); // ancora: a tabela foi lida
  for (const caso of CASOS.somar) {
    const cal = CASOS.calendarios[caso.calendario];
    const { rows } = await db.query<{ id: string }>(
      `insert into public.calendarios_expediente (espaco_id, nome, fuso, janelas)
       values ($1, $2, $3, $4::jsonb) returning id`,
      [c.espaco, caso.nome.slice(0, 100), cal.fuso, JSON.stringify(cal.janelas)],
    );
    for (const f of caso.feriados) {
      await db.query(`insert into public.feriados (calendario_id, data, descricao) values ($1, $2::date, 'Feriado')`, [rows[0].id, f]);
    }
    const { rows: r } = await db.query<{ v: string }>(
      `select to_char(public.somar_minutos($1::timestamptz, $2, $3::public.modo_contagem_sla, $4) at time zone 'UTC',
                      'YYYY-MM-DD"T"HH24:MI:SS"Z"') as v`,
      [caso.inicio, caso.minutos, caso.modo, rows[0].id],
    );
    expect(r[0].v, caso.nome).toBe(caso.esperado);
  }
});

test('C11: minutos_entre da a MESMA resposta que o espelho TS -- e a pausa atravessando a mudanca de horario vale 120', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  expect(CASOS.entre.length).toBe(4);
  for (const caso of CASOS.entre) {
    const cal = CASOS.calendarios[caso.calendario];
    const { rows } = await db.query<{ id: string }>(
      `insert into public.calendarios_expediente (espaco_id, nome, fuso, janelas)
       values ($1, $2, $3, $4::jsonb) returning id`,
      [c.espaco, caso.nome.slice(0, 100), cal.fuso, JSON.stringify(cal.janelas)],
    );
    const { rows: r } = await db.query<{ n: number }>(
      `select public.minutos_entre($1::timestamptz, $2::timestamptz, $3::public.modo_contagem_sla, $4) as n`,
      [caso.de, caso.ate, caso.modo, rows[0].id],
    );
    expect(r[0].n, caso.nome).toBe(caso.esperado);
  }
});

// ── C12 / C13 ───────────────────────────────────────────────────────────────
test('C12: salvar_calendario valida o fuso contra o catalogo, exige gerir_suporte e mantem UM padrao', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const janelas = JSON.stringify(CASOS.calendarios.padrao_sp.janelas);
  const salvar = (uid: string, fuso: string, padrao: boolean) =>
    comoUsuario(db, uid, () => erroDe(() => db.query(
      `select public.salvar_calendario($1, null, 'Plantao', $2, $3::jsonb, $4)`, [c.espaco, fuso, janelas, padrao])));
  expect((await salvar(c.gestor, 'Marte/Olimpo', false)).code).toBe('22023');
  expect((await salvar(c.atendenteA, 'America/Sao_Paulo', false)).code).toBe('42501');
  // Ancora positiva: o gestor com fuso valido grava, e o novo padrao DESMARCA o antigo.
  const id = await rpc<string>(db, c.gestor, `public.salvar_calendario($1, null, 'Plantao', 'America/Sao_Paulo', $2::jsonb, true)`, [c.espaco, janelas]);
  const { rows } = await db.query<{ id: string }>(
    `select id from public.calendarios_expediente where espaco_id = $1 and padrao`, [c.espaco]);
  expect(rows).toEqual([{ id }]);
});

test('C13: salvar_politica_sla exige as QUATRO prioridades e resolucao >= primeira resposta', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const { rows } = await db.query<{ cal: string }>(
    `select id as cal from public.calendarios_expediente where espaco_id = $1 and padrao`, [c.espaco]);
  const meta = { modo: 'horas_uteis', primeira_resposta_min: 60, resolucao_min: 120 };
  const salvar = (metas: unknown) =>
    comoUsuario(db, c.gestor, () => erroDe(() => db.query(
      `select public.salvar_politica_sla($1, $2::jsonb, $3::jsonb)`,
      [c.espaco, JSON.stringify({ nome: 'VIP', calendario_id: rows[0].cal, dias_para_encerrar: 2, padrao: false, ativa: true }), JSON.stringify(metas)])));
  expect((await salvar({ urgente: meta, alta: meta, normal: meta })).code).toBe('22023');
  expect((await salvar({ urgente: meta, alta: meta, normal: meta, baixa: { ...meta, resolucao_min: 30 } })).code).toBe('22023');
  expect((await salvar({ urgente: meta, alta: meta, normal: meta, baixa: { ...meta, modo: 'dias' } })).code).toBe('22023');
  const id = await rpc<string>(db, c.gestor, `public.salvar_politica_sla($1, $2::jsonb, $3::jsonb)`, [
    c.espaco,
    JSON.stringify({ nome: 'VIP', calendario_id: rows[0].cal, dias_para_encerrar: 2, padrao: false, ativa: true }),
    JSON.stringify({ urgente: meta, alta: meta, normal: meta, baixa: meta }),
  ]);
  const { rows: n } = await db.query<{ n: number }>(`select count(*)::int as n from public.politica_sla_metas where politica_id = $1`, [id]);
  expect(n[0].n).toBe(4);
});

// ── C14 ─────────────────────────────────────────────────────────────────────
test('C14: abrir_chamado copia o snapshot, calcula os vencimentos pelo calendario, numera, registra a abertura -- e cria o contato que o atendente NAO cria pela tabela', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const id = await abrir(db, c, c.atendenteA);
  const ch = await chamado(db, id);
  expect(ch.numero).toBe(1);
  expect(ch.status).toBe('novo');
  expect(Object.keys(ch.sla_snapshot.metas).sort()).toEqual(['alta', 'baixa', 'normal', 'urgente']);
  expect(ch.sla_snapshot.metas.normal).toEqual({ modo: 'horas_uteis', primeira_resposta_min: 480, resolucao_min: 2400 });
  // Os vencimentos SAO os de somar_minutos sobre o calendario do snapshot.
  const { rows: v } = await db.query<{ ok: boolean }>(
    `select c.primeira_resposta_vence_em = public.somar_minutos(c.criado_em, 480, 'horas_uteis', (c.sla_snapshot->>'calendario_id')::uuid)
        and c.resolucao_vence_em = public.somar_minutos(c.criado_em, 2400, 'horas_uteis', (c.sla_snapshot->>'calendario_id')::uuid) as ok
       from public.chamados c where c.id = $1`, [id]);
  expect(v[0].ok).toBe(true);
  // O contato nasceu pela abertura, com autoria.
  const { rows: ct } = await db.query<{ nome: string; criado_por: string }>(
    `select nome, criado_por from public.cliente_contatos where id = $1`, [ch.contato_id]);
  expect(ct[0]).toEqual({ nome: 'Joana Lima', criado_por: c.atendenteA });
  const { rows: it } = await db.query<{ tipo: string; para_valor: string }>(
    `select tipo::text as tipo, para_valor from public.chamado_interacoes where chamado_id = $1`, [id]);
  expect(it).toEqual([{ tipo: 'mudanca_status', para_valor: 'novo' }]);
  // A metade de C5 que so existe aqui: o MESMO atendente nao cria contato pela tabela.
  const e = await comoUsuario(db, c.atendenteA, () => erroDe(() => db.query(
    `insert into public.cliente_contatos (espaco_id, cliente_id, nome) values ($1, $2, 'Direto')`, [c.espaco, c.cliente])));
  expect(e.code).toBe('42501');
  // Sem contato e sem novo contato, fora de origem interna: recusa. Com origem interna: aceita.
  expect((await abrirErro(db, c, c.atendenteA, { novoContato: null })).code).toBe('22023');
  await abrir(db, c, c.atendenteA, { novoContato: null, origem: 'interno' });
});

// ── C15 ─────────────────────────────────────────────────────────────────────
test('C15: contrato que ainda NAO esta em vigor, ou de outro cliente, e recusado -- o em vigor e aceito e da o setor', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const futuro = await contratoVigente(db, c, { numero: 1, inicioExpr: 'current_date + 10' });
  const alheio = await contratoVigente(db, c, { numero: 2, cliente: c.cliente2 });
  const valido = await contratoVigente(db, c, { numero: 3, setor: c.setorA });
  expect((await abrirErro(db, c, c.atendenteA, { contrato: futuro })).code).toBe('22023');
  expect((await abrirErro(db, c, c.atendenteA, { contrato: alheio })).code).toBe('22023');
  const id = await abrir(db, c, c.atendenteA, { contrato: valido, setor: null });
  expect((await chamado(db, id)).setor_id).toBe(c.setorA);
});

// ── C16 / C17 ───────────────────────────────────────────────────────────────
test('C16: nota interna NAO cumpre a primeira resposta; a resposta publica cumpre e tira de novo', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const id = await abrir(db, c, c.atendenteA);
  await rpc(db, c.atendenteA, `public.responder_chamado($1, 'Vou verificar o driver', false)`, [id]);
  let ch = await chamado(db, id);
  expect(ch.primeira_resposta_em).toBeNull();
  expect(ch.status).toBe('novo');
  await rpc(db, c.atendenteA, `public.responder_chamado($1, 'Liguei e orientei reiniciar', true)`, [id]);
  ch = await chamado(db, id);
  expect(ch.primeira_resposta_em).not.toBeNull();
  expect(ch.status).toBe('em_atendimento');
  // A segunda resposta publica NAO move a primeira.
  const primeira = ch.primeira_resposta_em;
  await rpc(db, c.atendenteA, `public.responder_chamado($1, 'Retornei de novo', true)`, [id]);
  expect((await chamado(db, id)).primeira_resposta_em).toBe(primeira);
});

test('C17: aguardando_cliente sem resposta publica e recusado PELA GUARDA DA RESPOSTA -- com a resposta, pausa', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const id = await abrir(db, c, c.atendenteA);
  //  Pela RPC nao ha como chegar a `em_atendimento` sem resposta publica (§5.2,
  // Codex alta 2). Para provar a guarda `c_sem_resposta` SOZINHA, o papel
  // privilegiado forja esse estado -- e a mensagem distingue esta guarda da de
  // transicao, que nesta entrada NAO barra (em_atendimento -> aguardando_cliente
  // e permitida). Vermelha se a guarda da resposta for apagada: a pausa passaria.
  await db.query(`update public.chamados set status = 'em_atendimento' where id = $1`, [id]);
  const e = await comoUsuario(db, c.atendenteA, () => erroDe(() =>
    db.query(`select public.mudar_status_chamado($1, 'aguardando_cliente', 'esperando')`, [id])));
  expect(e.code).toBe('22023');
  expect(e.message).toBe('só se aguarda o cliente depois de responder a ele -- registre a resposta primeiro');
  await rpc(db, c.atendenteA, `public.responder_chamado($1, 'Pedi a foto do erro', true)`, [id]);
  await rpc(db, c.atendenteA, `public.mudar_status_chamado($1, 'aguardando_cliente', 'esperando foto')`, [id]);
  const ch = await chamado(db, id);
  expect(ch.status).toBe('aguardando_cliente');
  expect(ch.pausado_desde).not.toBeNull();
});

// ── C18 / C19 / C20 ─────────────────────────────────────────────────────────
test('C18: a pausa empurra SO a resolucao, pelos minutos pausados, a partir da abertura', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  await politicaCorrida(db, c);
  const id = await abrir(db, c, c.atendenteA);
  await rpc(db, c.atendenteA, `public.responder_chamado($1, 'Respondi', true)`, [id]);
  await rpc(db, c.atendenteA, `public.mudar_status_chamado($1, 'aguardando_cliente', null)`, [id]);
  const antes = await chamado(db, id);
  // O relogio "andou" 30 minutos na pausa: recua `pausado_desde` pelo papel privilegiado.
  await db.query(`update public.chamados set pausado_desde = pausado_desde - interval '30 minutes' where id = $1`, [id]);
  await rpc(db, c.atendenteA, `public.mudar_status_chamado($1, 'em_atendimento', 'cliente mandou a foto')`, [id]);
  const depois = await chamado(db, id);
  expect(depois.pausa_acumulada_min).toBe(30);
  expect(await minutosDesde(db, depois.criado_em, depois.resolucao_vence_em)).toBe(600 + 30);
  expect(depois.primeira_resposta_vence_em).toBe(antes.primeira_resposta_vence_em);
  expect(depois.pausado_desde).toBeNull();
});

test('C19: mudar a prioridade PRESERVA a pausa acumulada e nao recalcula a primeira resposta cumprida', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  await politicaCorrida(db, c);
  const id = await abrir(db, c, c.atendenteA);
  await rpc(db, c.atendenteA, `public.responder_chamado($1, 'Respondi', true)`, [id]);
  await rpc(db, c.atendenteA, `public.mudar_status_chamado($1, 'aguardando_cliente', null)`, [id]);
  await db.query(`update public.chamados set pausado_desde = pausado_desde - interval '30 minutes' where id = $1`, [id]);
  await rpc(db, c.atendenteA, `public.mudar_status_chamado($1, 'em_atendimento', null)`, [id]);
  const antes = await chamado(db, id);
  await rpc(db, c.atendenteA, `public.mudar_prioridade_chamado($1, 'alta', 'cliente parado')`, [id]);
  const depois = await chamado(db, id);
  expect(depois.prioridade).toBe('alta');
  // A metade que a auditoria achou (§6.5): 300 da meta ALTA + os 30 pausados, nao 300.
  expect(await minutosDesde(db, depois.criado_em, depois.resolucao_vence_em)).toBe(300 + 30);
  expect(depois.primeira_resposta_vence_em).toBe(antes.primeira_resposta_vence_em);
});

test('C20: editar a politica NAO muda o chamado aberto -- e o chamado aberto DEPOIS usa a meta nova', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  await politicaCorrida(db, c);
  const velho = await abrir(db, c, c.atendenteA);
  const antes = await chamado(db, velho);
  const { rows } = await db.query<{ id: string; cal: string }>(
    `select id, calendario_id as cal from public.politicas_sla where espaco_id = $1 and padrao`, [c.espaco]);
  const meta = (pr: number, res: number) => ({ modo: 'horas_corridas', primeira_resposta_min: pr, resolucao_min: res });
  await rpc(db, c.gestor, `public.salvar_politica_sla($1, $2::jsonb, $3::jsonb)`, [
    c.espaco,
    JSON.stringify({ id: rows[0].id, nome: 'Apertada', calendario_id: rows[0].cal, dias_para_encerrar: 4, padrao: true, ativa: true }),
    JSON.stringify({ urgente: meta(5, 10), alta: meta(5, 10), normal: meta(10, 20), baixa: meta(10, 20) }),
  ]);
  const depois = await chamado(db, velho);
  expect(depois.resolucao_vence_em).toBe(antes.resolucao_vence_em);
  expect(depois.sla_snapshot).toEqual(antes.sla_snapshot);
  const novo = await abrir(db, c, c.atendenteA);
  const n = await chamado(db, novo);
  expect(await minutosDesde(db, n.criado_em, n.resolucao_vence_em)).toBe(20);
});

// ── C21 / C22 / C23 / C24 ───────────────────────────────────────────────────
test('C21: transicoes fora do desenho sao recusadas PELA GUARDA DE TRANSICAO -- cada negativa conferida pela MENSAGEM -- e a resposta publica e a unica porta de novo para em_atendimento', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const id = await abrir(db, c, c.atendenteA);
  const contato = (await chamado(db, id)).contato_id;
  const tentar = (sql: string, params: unknown[] = [id]) =>
    comoUsuario(db, c.atendenteA, () => erroDe(() => db.query(`select ${sql}`, params)));

  //  Cada negativa compara a MENSAGEM da guarda de transicao: outra guarda que
  // devolva o mesmo 22023 (a da resposta, a do contato) tem outro texto, e o
  // caso fica vermelho se a guarda de transicao for apagada.
  //  (a) Codex alta 2 -- novo -> em_atendimento SEM resposta publica e recusado.
  const semResposta = await tentar(`public.mudar_status_chamado($1, 'em_atendimento', null)`);
  expect([semResposta.code, semResposta.message]).toEqual(['22023', 'transição fora do desenho: novo -> em_atendimento']);
  //  (b) novo -> aguardando_cliente: a guarda da resposta tambem barraria, mas com OUTRA mensagem.
  const pausa = await tentar(`public.mudar_status_chamado($1, 'aguardando_cliente', null)`);
  expect([pausa.code, pausa.message]).toEqual(['22023', 'transição fora do desenho: novo -> aguardando_cliente']);
  //  (c) destino que tem acao propria.
  const proprio = await tentar(`public.mudar_status_chamado($1, 'resolvido', null)`);
  expect(proprio.message).toBe('para resolver, homologar, reabrir ou cancelar use a ação própria');
  //  (d) resolver a partir de novo: a guarda da resposta tem outra mensagem.
  const resolver = await tentar(`public.resolver_chamado($1, 'feito')`);
  expect([resolver.code, resolver.message]).toEqual(['22023', 'só se resolve chamado em atendimento']);
  //  (e) homologar com contato VALIDO e via VALIDA: SO a transicao barra.
  const homologar = await tentar(`public.homologar_chamado($1, $2, 'telefone')`, [id, contato]);
  expect([homologar.code, homologar.message]).toEqual(['22023', 'só se homologa chamado resolvido e ainda não encerrado']);
  //  (f) reabrir a partir de novo.
  const reabrir = await tentar(`public.reabrir_chamado($1, 'de novo')`);
  expect([reabrir.code, reabrir.message]).toEqual(['22023', 'só se reabre chamado resolvido']);

  //  ANCORA POSITIVA: a resposta publica leva de novo a em_atendimento, e dali a pausa passa.
  await rpc(db, c.atendenteA, `public.responder_chamado($1, 'Liguei para o cliente', true)`, [id]);
  expect((await chamado(db, id)).status).toBe('em_atendimento');
  await rpc(db, c.atendenteA, `public.mudar_status_chamado($1, 'aguardando_cliente', null)`, [id]);
  expect((await chamado(db, id)).status).toBe('aguardando_cliente');
});

async function resolvido(db: PGlite, c: Cenario): Promise<string> {
  const id = await abrir(db, c, c.atendenteA);
  await rpc(db, c.atendenteA, `public.responder_chamado($1, 'Orientei o cliente', true)`, [id]);
  await rpc(db, c.atendenteA, `public.resolver_chamado($1, 'Driver reinstalado')`, [id]);
  return id;
}

test('C22: resolvido ha mais de dias_para_encerrar e ENCERRADO para leitura e escrita -- a coluna crua continua resolvido', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const id = await resolvido(db, c);
  // Ancora: dentro do prazo a view diz resolvido e a resposta passa.
  const efetivo = async () => (await comoUsuario(db, c.atendenteA, () =>
    db.query<{ s: string }>(`select status_efetivo::text as s from public.chamados_com_sla where id = $1`, [id]))).rows[0].s;
  expect(await efetivo()).toBe('resolvido');
  await rpc(db, c.atendenteA, `public.responder_chamado($1, 'Confirmando', true)`, [id]);
  await db.query(`update public.chamados set resolvido_em = now() - interval '10 days' where id = $1`, [id]);
  expect(await efetivo()).toBe('encerrado');
  expect((await chamado(db, id)).status).toBe('resolvido');
  const e = await comoUsuario(db, c.atendenteA, () => erroDe(() =>
    db.query(`select public.responder_chamado($1, 'Tarde demais', true)`, [id])));
  expect(e.code).toBe('55000');
  const r = await comoUsuario(db, c.atendenteA, () => erroDe(() =>
    db.query(`select public.reabrir_chamado($1, 'voltou a falhar')`, [id])));
  expect(r.code).toBe('55000');
});

test('C23: chamado de continuacao copia cliente, contato e setor do encerrado -- e nao nasce de chamado vivo', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const vivo = await abrir(db, c, c.atendenteA);
  expect((await abrirErro(db, c, c.atendenteA, { cliente: null, novoContato: null, setor: null, continuacaoDe: vivo })).code).toBe('22023');
  const velho = await resolvido(db, c);
  await db.query(`update public.chamados set resolvido_em = now() - interval '10 days' where id = $1`, [velho]);
  const novo = await abrir(db, c, c.atendenteA, { cliente: null, novoContato: null, setor: null, continuacaoDe: velho });
  const [a, b] = [await chamado(db, velho), await chamado(db, novo)];
  expect(b.continuacao_de_id).toBe(velho);
  expect([b.contato_id, b.setor_id]).toEqual([a.contato_id, a.setor_id]);
  expect(b.numero).toBe(a.numero + 1);
});

test('C24: o numero retenta a colisao 23505 ate cinco vezes -- quatro colisoes passam, cinco derrubam', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  //  SEQUENCIA, e nao tabela: `nextval` NAO volta no rollback do subbloco da RPC,
  // entao ela conta as TENTATIVAS de verdade.
  await db.exec(`
    create sequence public.teste_colisao_seq;
    create table public.teste_colisao_limite (n integer not null);
    insert into public.teste_colisao_limite values (4);
    create function public.teste_forca_colisao() returns trigger language plpgsql as $f$
    begin
      if nextval('public.teste_colisao_seq') <= (select n from public.teste_colisao_limite) then
        raise exception 'colisao simulada' using errcode = '23505';
      end if;
      return new;
    end $f$;
    create trigger trg_teste_colisao before insert on public.chamados
      for each row execute function public.teste_forca_colisao();
  `);
  const id = await abrir(db, c, c.atendenteA);
  expect((await chamado(db, id)).numero).toBe(1);
  const tentativas = async () => (await db.query<{ n: number }>(`select last_value::int as n from public.teste_colisao_seq`)).rows[0].n;
  expect(await tentativas()).toBe(5); // quatro colisoes + o insert que passou
  await db.exec(`alter sequence public.teste_colisao_seq restart with 1; update public.teste_colisao_limite set n = 5;`);
  expect((await abrirErro(db, c, c.atendenteA)).code).toBe('23505');
  expect(await tentativas()).toBe(5); // e parou na quinta, nao girou para sempre
});

// ── C25 / C26 / C27 ─────────────────────────────────────────────────────────
test('C25: escopo setor LE o chamado do seu setor e NAO le o do outro -- com releitura pelo dono', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const doA = await abrir(db, c, c.atendenteA, { setor: c.setorA });
  const doB = await abrir(db, c, c.atendenteB, { setor: c.setorB });
  const visiveis = async (uid: string, tabela: string) => (await comoUsuario(db, uid, () =>
    db.query<{ id: string }>(`select id from public.${tabela} order by numero`))).rows.map((r) => r.id);
  expect(await visiveis(c.atendenteA, 'chamados_com_sla')).toEqual([doA]);
  expect(await visiveis(c.dono, 'chamados_com_sla')).toEqual([doA, doB]);
  const interacoesDeB = await comoUsuario(db, c.atendenteA, () => db.query(
    `select 1 from public.chamado_interacoes where chamado_id = $1`, [doB]));
  expect(interacoesDeB.rows).toHaveLength(0);
  const interacoesDeA = await comoUsuario(db, c.atendenteA, () => db.query(
    `select 1 from public.chamado_interacoes where chamado_id = $1`, [doA]));
  expect(interacoesDeA.rows).toHaveLength(1);
});

test('C26: escopo proprios LE o que criou e o que e responsavel -- e NAO o do colega do mesmo setor', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const meu = await abrir(db, c, c.proprio, { setor: c.setorA });
  const doColega = await abrir(db, c, c.atendenteA, { setor: c.setorA });
  const outro = await abrir(db, c, c.atendenteA, { setor: c.setorA });
  const visiveis = async () => (await comoUsuario(db, c.proprio, () =>
    db.query<{ id: string }>(`select id from public.chamados_com_sla order by numero`))).rows.map((r) => r.id);
  expect(await visiveis()).toEqual([meu]);
  await rpc(db, c.gestor, `public.atribuir_chamado($1, $2)`, [outro, c.proprio]);
  expect(await visiveis()).toEqual([meu, outro]);
  expect(await visiveis()).not.toContain(doColega);
});

test('C27: chamados e interacoes sao SELADAS -- insert e update diretos levantam 42501, e o select funciona', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const id = await abrir(db, c, c.atendenteA);
  const tentar = (sql: string, params: unknown[]) => comoUsuario(db, c.atendenteA, () => erroDe(() => db.query(sql, params)));
  expect((await tentar(`update public.chamados set status = 'resolvido' where id = $1`, [id])).code).toBe('42501');
  expect((await tentar(`update public.chamados set primeira_resposta_em = now() where id = $1`, [id])).code).toBe('42501');
  expect((await tentar(`insert into public.chamado_interacoes (chamado_id, espaco_id, tipo, texto) values ($1, $2, 'nota_interna', 'x')`, [id, c.espaco])).code).toBe('42501');
  const { rows } = await comoUsuario(db, c.atendenteA, () => db.query(`select id from public.chamados where id = $1`, [id]));
  expect(rows).toHaveLength(1);
});

// ── C28 / C29 / C30 ─────────────────────────────────────────────────────────
test('C28: atribuir exige o verbo NO SETOR do chamado; pegar_proximo pega o que VENCE PRIMEIRO', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const normal = await abrir(db, c, c.gestor, { setor: c.setorA, prioridade: 'normal' });
  const urgente = await abrir(db, c, c.gestor, { setor: c.setorA, prioridade: 'urgente' });
  const e = await comoUsuario(db, c.gestor, () => erroDe(() =>
    db.query(`select public.atribuir_chamado($1, $2)`, [normal, c.atendenteB])));
  expect(e.code).toBe('22023');
  expect(await rpc(db, c.atendenteA, `public.pegar_proximo_chamado($1)`, [c.setorA])).toBe(urgente);
  expect((await chamado(db, urgente)).responsavel_id).toBe(c.atendenteA);
  expect(await rpc(db, c.atendenteA, `public.pegar_proximo_chamado($1)`, [c.setorA])).toBe(normal);
  expect(await rpc(db, c.atendenteA, `public.pegar_proximo_chamado($1)`, [c.setorA])).toBeNull();
});

test('C29: escalonar exige motivo e nivel diferente -- e NAO mexe no SLA', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const id = await abrir(db, c, c.atendenteA);
  const antes = await chamado(db, id);
  const tentar = (sql: string) => comoUsuario(db, c.atendenteA, () => erroDe(() => db.query(`select ${sql}`, [id])));
  expect((await tentar(`public.escalonar_chamado($1, 'n2', '  ', null)`)).code).toBe('22023');
  expect((await tentar(`public.escalonar_chamado($1, 'n1', 'motivo', null)`)).code).toBe('22023');
  await rpc(db, c.atendenteA, `public.escalonar_chamado($1, 'n2', 'Precisa de acesso ao servidor', null)`, [id]);
  const depois = await chamado(db, id);
  expect(depois.nivel).toBe('n2');
  expect(depois.resolucao_vence_em).toBe(antes.resolucao_vence_em);
  const { rows } = await db.query<{ texto: string }>(
    `select texto from public.chamado_interacoes where chamado_id = $1 and tipo = 'escalonamento'`, [id]);
  expect(rows).toEqual([{ texto: 'Precisa de acesso ao servidor' }]);
});

test('C30: resolver exige solucao; homologar exige contato do cliente e encerra; reabrir no prazo volta a em_atendimento', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const id = await abrir(db, c, c.atendenteA);
  await rpc(db, c.atendenteA, `public.responder_chamado($1, 'Orientei', true)`, [id]);
  const semSolucao = await comoUsuario(db, c.atendenteA, () => erroDe(() => db.query(`select public.resolver_chamado($1, '')`, [id])));
  expect(semSolucao.code).toBe('22023');
  await rpc(db, c.atendenteA, `public.resolver_chamado($1, 'Troquei o cabo')`, [id]);
  const { rows: alheio } = await db.query<{ id: string }>(
    `insert into public.cliente_contatos (espaco_id, cliente_id, nome) values ($1, $2, 'De outro') returning id`, [c.espaco, c.cliente2]);
  const h = await comoUsuario(db, c.atendenteA, () => erroDe(() =>
    db.query(`select public.homologar_chamado($1, $2, 'telefone')`, [id, alheio[0].id])));
  expect(h.code).toBe('22023');
  const outro = await resolvido(db, c);
  await rpc(db, c.atendenteA, `public.reabrir_chamado($1, 'Voltou a falhar')`, [outro]);
  const reaberto = await chamado(db, outro);
  expect([reaberto.status, reaberto.resolvido_em]).toEqual(['em_atendimento', null]);
  const contato = (await chamado(db, id)).contato_id;
  await rpc(db, c.atendenteA, `public.homologar_chamado($1, $2, 'whatsapp')`, [id, contato]);
  const encerrado = await chamado(db, id);
  expect(encerrado.status).toBe('encerrado');
  expect(encerrado.encerrado_em).not.toBeNull();
});

test('C30b: feriado exige gerir_suporte, e UMA linha por data; remover exige o mesmo verbo; a previa de vencimentos responde as quatro prioridades so para quem e da empresa', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const politica = await politicaCorrida(db, c);
  const { rows: cal } = await db.query<{ id: string }>(
    `select calendario_id as id from public.politicas_sla where id = $1`, [politica]);
  const calendario = cal[0].id;

  const semVerbo = await comoUsuario(db, c.atendenteA, () => erroDe(() =>
    db.query(`select public.salvar_feriado($1, current_date, 'Aniversario da cidade')`, [calendario])));
  expect(semVerbo.code).toBe('42501');
  const id1 = await rpc<string>(db, c.gestor, `public.salvar_feriado($1, current_date, 'Aniversario da cidade')`, [calendario]);
  const id2 = await rpc<string>(db, c.gestor, `public.salvar_feriado($1, current_date, 'Padroeira')`, [calendario]);
  expect(id2).toBe(id1); // a mesma data e a MESMA linha, com a descricao nova
  const { rows: f } = await db.query<{ n: number; d: string }>(
    `select count(*)::int as n, max(descricao) as d from public.feriados where calendario_id = $1`, [calendario]);
  expect(f[0]).toEqual({ n: 1, d: 'Padroeira' });

  const removerSemVerbo = await comoUsuario(db, c.atendenteA, () => erroDe(() =>
    db.query(`select public.remover_feriado($1)`, [id1])));
  expect(removerSemVerbo.code).toBe('42501');
  const { rows: ainda } = await db.query<{ n: number }>(`select count(*)::int as n from public.feriados where id = $1`, [id1]);
  expect(ainda[0].n).toBe(1);
  await rpc(db, c.gestor, `public.remover_feriado($1)`, [id1]);
  const { rows: depois } = await db.query<{ n: number }>(`select count(*)::int as n from public.feriados where id = $1`, [id1]);
  expect(depois[0].n).toBe(0);

  //  Politica em horas CORRIDAS: urgente 30/120 a partir do inicio informado.
  const p = await rpc<Record<string, { primeira_resposta_vence_em: string; resolucao_vence_em: string }>>(
    db, c.atendenteA, `public.previa_de_vencimentos($1, '2026-09-14T12:00:00Z'::timestamptz)`, [politica]);
  expect(Object.keys(p).sort()).toEqual(['alta', 'baixa', 'normal', 'urgente']);
  expect(Date.parse(p.urgente.primeira_resposta_vence_em)).toBe(Date.parse('2026-09-14T12:30:00Z'));
  expect(Date.parse(p.urgente.resolucao_vence_em)).toBe(Date.parse('2026-09-14T14:00:00Z'));
  const { dono: estranho } = await novoEspacoComDono(db, 'Outra empresa');
  const fora = await comoUsuario(db, estranho, () => erroDe(() =>
    db.query(`select public.previa_de_vencimentos($1, null)`, [politica])));
  expect(fora.code).toBe('42501');
});
```

```
cd app && npx playwright test --project=unit tests/migration-0064.spec.ts
```
Esperado: **C1–C9c PASS e C10–C30b FAIL** (`42883`/`42P01`: as funções e a view não existem). Cole o vermelho.

- [ ] **Step 3: Escrever o Bloco T4 no marcador**

Logo abaixo de `-- === Bloco T4: chamados, calendario e ciclo -- ESCRITO NA T4. NAO REMOVER. ===`:

```sql
--  `chamados` (4.11). SELADA: toda escrita e RPC security definer. Motivo de
-- dominio: o SLA e compromisso com o cliente, e um update direto em
-- `primeira_resposta_em` ou `status` apagaria a prova do cumprimento.
create table if not exists public.chamados (
  id                         uuid        primary key default gen_random_uuid(),
  espaco_id                  uuid        not null references public.espacos (id) on delete cascade,
  numero                     integer     not null,
  cliente_id                 uuid        not null,
  contato_id                 uuid,
  contrato_id                uuid,
  setor_id                   uuid        not null,
  titulo                     text        not null,
  descricao                  text        not null,
  origem                     public.origem_chamado     not null,
  categoria                  text,
  prioridade                 public.prioridade_chamado not null default 'normal',
  nivel                      public.nivel_atendimento  not null default 'n1',
  status                     public.status_chamado     not null default 'novo',
  responsavel_id             uuid        references auth.users (id) on delete set null,
  --  REFERENCIA de trilha. O prazo NAO a le: le o snapshot.
  politica_sla_id            uuid,
  sla_snapshot               jsonb       not null,
  primeira_resposta_vence_em timestamptz not null,
  resolucao_vence_em         timestamptz not null,
  primeira_resposta_em       timestamptz,
  pausado_desde              timestamptz,
  pausa_acumulada_min        integer     not null default 0 check (pausa_acumulada_min >= 0),
  resolvido_em               timestamptz,
  solucao                    text,
  homologado_em              timestamptz,
  homologado_por_contato_id  uuid,
  homologacao_via            public.origem_chamado,
  encerrado_em               timestamptz,
  continuacao_de_id          uuid,
  faturavel                  boolean     not null default true,
  criado_em                  timestamptz not null default now(),
  criado_por                 uuid        references auth.users (id) on delete set null,
  constraint chamados_titulo_tamanho check (length(btrim(titulo)) between 1 and 200),
  constraint chamados_descricao_nao_vazia check (length(btrim(descricao)) > 0),
  constraint chamados_contato_obrigatorio check (origem = 'interno' or contato_id is not null),
  constraint chamados_pausa_coerente check ((status = 'aguardando_cliente') = (pausado_desde is not null)),
  constraint chamados_resolvido_tem_solucao
    check (status <> 'resolvido' or (resolvido_em is not null and length(btrim(coalesce(solucao, ''))) > 0)),
  --  `encerrado_em` so em cancelamento ou homologacao (4.11). O encerrado por
  -- DECURSO continua `resolvido` na coluna e sem `encerrado_em` (3 P3).
  constraint chamados_encerrado_datado check ((status in ('encerrado', 'cancelado')) = (encerrado_em is not null)),
  constraint chamados_homologacao_coerente
    check ((homologado_em is null) = (homologado_por_contato_id is null)
           and (homologado_em is null) = (homologacao_via is null)),
  constraint chamados_snapshot_forma
    check (jsonb_typeof(sla_snapshot) = 'object' and sla_snapshot ? 'calendario_id'
           and sla_snapshot ? 'dias_para_encerrar' and sla_snapshot ? 'metas')
);
create unique index if not exists uq_chamados_espaco_id on public.chamados (espaco_id, id);
create unique index if not exists uq_chamados_numero    on public.chamados (espaco_id, numero);
create index if not exists idx_chamados_fila            on public.chamados (espaco_id, setor_id, status);
create index if not exists idx_chamados_vence_primeiro  on public.chamados (resolucao_vence_em)
  where status in ('novo', 'em_atendimento');
create index if not exists idx_chamados_cliente         on public.chamados (espaco_id, cliente_id);
create index if not exists idx_chamados_contrato        on public.chamados (espaco_id, contrato_id);

--  `chamado_interacoes` (4.12). APPEND-ONLY E SELADA.
create table if not exists public.chamado_interacoes (
  id          uuid        primary key default gen_random_uuid(),
  chamado_id  uuid        not null,
  espaco_id   uuid        not null references public.espacos (id) on delete cascade,
  tipo        public.tipo_interacao not null,
  texto       text,
  de_valor    text,
  para_valor  text,
  autor_id    uuid        references auth.users (id) on delete set null,
  criado_em   timestamptz not null default now(),
  constraint chamado_interacoes_texto_obrigatorio
    check (tipo not in ('escalonamento', 'resposta_publica', 'nota_interna', 'reabertura')
           or length(btrim(coalesce(texto, ''))) > 0)
);
create index if not exists idx_chamado_interacoes_linha on public.chamado_interacoes (chamado_id, criado_em);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'fk_chamado_cliente') then
    alter table public.chamados add constraint fk_chamado_cliente
      foreign key (espaco_id, cliente_id) references public.clientes (espaco_id, id) on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_chamado_contato') then
    alter table public.chamados add constraint fk_chamado_contato
      foreign key (espaco_id, contato_id) references public.cliente_contatos (espaco_id, id) on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_chamado_homologado_por') then
    alter table public.chamados add constraint fk_chamado_homologado_por
      foreign key (espaco_id, homologado_por_contato_id) references public.cliente_contatos (espaco_id, id) on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_chamado_contrato') then
    alter table public.chamados add constraint fk_chamado_contrato
      foreign key (espaco_id, contrato_id) references public.contratos (espaco_id, id) on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_chamado_setor') then
    alter table public.chamados add constraint fk_chamado_setor
      foreign key (espaco_id, setor_id) references public.setores (espaco_id, id) on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_chamado_politica') then
    alter table public.chamados add constraint fk_chamado_politica
      foreign key (espaco_id, politica_sla_id) references public.politicas_sla (espaco_id, id) on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_chamado_continuacao') then
    alter table public.chamados add constraint fk_chamado_continuacao
      foreign key (espaco_id, continuacao_de_id) references public.chamados (espaco_id, id) on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_interacao_chamado') then
    alter table public.chamado_interacoes add constraint fk_interacao_chamado
      foreign key (espaco_id, chamado_id) references public.chamados (espaco_id, id) on delete cascade;
  end if;
end $$;


--  O RELOGIO (6.1). Em horas uteis anda janela a janela NO FUSO DO CALENDARIO,
-- pulando feriado, com limite de 400 dias. O calendario e lido VIVO (feriado
-- cadastrado depois vale para chamado aberto -- 3 P2). Espelho em lib/suporte.ts,
-- provado pela MESMA tabela de casos (C10).
create or replace function public.somar_minutos(
  p_inicio timestamptz, p_minutos integer, p_modo public.modo_contagem_sla, p_calendario uuid)
returns timestamptz
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c_limite constant integer := 400;
  c_dias   constant text[]  := array['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'];
  v_fuso     text;
  v_janelas  jsonb;
  v_local    timestamp;
  v_dia      date;
  v_i        integer;
  v_restante numeric;
  v_par      jsonb;
  v_ini      timestamp;
  v_fim      timestamp;
  v_cursor   timestamp;
  v_disp     numeric;
begin
  if p_inicio is null or p_minutos is null or p_modo is null then
    raise exception '0064: somar_minutos com argumento nulo' using errcode = '22023';
  end if;
  if p_minutos < 0 then
    raise exception '0064: somar_minutos com % minutos', p_minutos using errcode = '22023';
  end if;
  if p_modo = 'horas_corridas' then
    return p_inicio + pg_catalog.make_interval(mins => p_minutos);
  end if;
  if p_minutos = 0 then
    return p_inicio;
  end if;

  select c.fuso, c.janelas into v_fuso, v_janelas
    from public.calendarios_expediente c where c.id = p_calendario;
  if not found then
    raise exception '0064: calendario % nao encontrado', p_calendario using errcode = 'P0002';
  end if;

  v_local    := p_inicio at time zone v_fuso;
  v_dia      := v_local::date;
  v_restante := p_minutos;
  for v_i in 0 .. c_limite loop
    if not exists (select 1 from public.feriados f
                    where f.calendario_id = p_calendario and f.data = v_dia) then
      for v_par in
        select e.el
          from pg_catalog.jsonb_array_elements(v_janelas -> c_dias[extract(dow from v_dia)::integer + 1]) as e(el)
         order by (e.el ->> 0) collate "C"
      loop
        v_ini := v_dia + (v_par ->> 0)::time;
        v_fim := v_dia + (v_par ->> 1)::time;
        if v_fim <= v_local then
          continue;
        end if;
        v_cursor := greatest(v_ini, v_local);
        v_disp   := extract(epoch from (v_fim - v_cursor)) / 60;
        if v_restante <= v_disp then
          return (v_cursor + v_restante * interval '1 minute') at time zone v_fuso;
        end if;
        v_restante := v_restante - v_disp;
      end loop;
    end if;
    v_dia := v_dia + 1;
  end loop;
  raise exception '0064: o calendario % nao tem expediente suficiente em 400 dias', p_calendario
    using errcode = '22023';
end $$;

--  A INVERSA, usada na PAUSA (6.3). Arredonda PARA BAIXO: pausa de 59s nao
-- vira um minuto de prazo a mais.
create or replace function public.minutos_entre(
  p_de timestamptz, p_ate timestamptz, p_modo public.modo_contagem_sla, p_calendario uuid)
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c_limite constant integer := 400;
  c_dias   constant text[]  := array['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'];
  v_fuso      text;
  v_janelas   jsonb;
  v_local_de  timestamp;
  v_local_ate timestamp;
  v_dia       date;
  v_i         integer := 0;
  v_par       jsonb;
  v_ini       timestamp;
  v_fim       timestamp;
  v_total     numeric := 0;
begin
  if p_de is null or p_ate is null or p_modo is null then
    raise exception '0064: minutos_entre com argumento nulo' using errcode = '22023';
  end if;
  if p_ate <= p_de then
    return 0;
  end if;
  if p_modo = 'horas_corridas' then
    return floor(extract(epoch from (p_ate - p_de)) / 60)::integer;
  end if;

  select c.fuso, c.janelas into v_fuso, v_janelas
    from public.calendarios_expediente c where c.id = p_calendario;
  if not found then
    raise exception '0064: calendario % nao encontrado', p_calendario using errcode = 'P0002';
  end if;

  v_local_de  := p_de at time zone v_fuso;
  v_local_ate := p_ate at time zone v_fuso;
  v_dia       := v_local_de::date;
  while v_dia <= v_local_ate::date loop
    if v_i > c_limite then
      raise exception '0064: minutos_entre acima de 400 dias' using errcode = '22023';
    end if;
    if not exists (select 1 from public.feriados f
                    where f.calendario_id = p_calendario and f.data = v_dia) then
      for v_par in
        select e.el
          from pg_catalog.jsonb_array_elements(v_janelas -> c_dias[extract(dow from v_dia)::integer + 1]) as e(el)
      loop
        v_ini := greatest(v_dia + (v_par ->> 0)::time, v_local_de);
        v_fim := least(v_dia + (v_par ->> 1)::time, v_local_ate);
        if v_fim > v_ini then
          v_total := v_total + extract(epoch from (v_fim - v_ini)) / 60;
        end if;
      end loop;
    end if;
    v_dia := v_dia + 1;
    v_i   := v_i + 1;
  end loop;
  return floor(v_total)::integer;
end $$;

--  O SNAPSHOT (3 P2): metas, modos, calendario e dias para encerrar COPIADOS.
create or replace function public.snapshot_de_politica(p_politica uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
           'politica_id', p.id,
           'calendario_id', p.calendario_id,
           'dias_para_encerrar', p.dias_para_encerrar,
           'metas', (select pg_catalog.jsonb_object_agg(
                              m.prioridade::text,
                              pg_catalog.jsonb_build_object(
                                'modo', m.modo::text,
                                'primeira_resposta_min', m.primeira_resposta_min,
                                'resolucao_min', m.resolucao_min))
                       from public.politica_sla_metas m where m.politica_id = p.id))
    from public.politicas_sla p where p.id = p_politica;
$$;

--  A FORMULA UNICA (6.5). A pausa entra SOMADA a meta, e a conta parte SEMPRE
-- da abertura -- e isso que faz a mudanca de prioridade preservar a pausa.
create or replace function public.vencimentos_pelo_snapshot(
  p_criado_em timestamptz, p_snapshot jsonb, p_prioridade public.prioridade_chamado, p_pausa_min integer)
returns table (primeira_resposta_vence_em timestamptz, resolucao_vence_em timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_meta jsonb;
  v_modo public.modo_contagem_sla;
  v_cal  uuid;
begin
  if p_criado_em is null or p_snapshot is null or p_prioridade is null or p_pausa_min is null then
    raise exception '0064: vencimentos_pelo_snapshot com argumento nulo' using errcode = '22023';
  end if;
  v_meta := p_snapshot -> 'metas' -> p_prioridade::text;
  if v_meta is null then
    raise exception '0064: o snapshot nao tem a meta da prioridade %', p_prioridade using errcode = '22023';
  end if;
  v_modo := (v_meta ->> 'modo')::public.modo_contagem_sla;
  v_cal  := (p_snapshot ->> 'calendario_id')::uuid;
  primeira_resposta_vence_em := public.somar_minutos(
    p_criado_em, (v_meta ->> 'primeira_resposta_min')::integer, v_modo, v_cal);
  resolucao_vence_em := public.somar_minutos(
    p_criado_em, (v_meta ->> 'resolucao_min')::integer + p_pausa_min, v_modo, v_cal);
  return next;
end $$;

--  O ENCERRADO POR DECURSO E LEITURA (3 P3): dias CORRIDOS, como o Zendesk.
-- `make_interval(days => ...)`, NUNCA `timestamptz + integer` (achado 15).
create or replace function public.status_efetivo_do_chamado(p public.chamados)
returns public.status_chamado
language sql
stable
set search_path = ''
as $$
  select case
           when p.status = 'resolvido'::public.status_chamado
            and p.resolvido_em + pg_catalog.make_interval(days => (p.sla_snapshot ->> 'dias_para_encerrar')::integer)
                < pg_catalog.now()
           then 'encerrado'::public.status_chamado
           else p.status
         end;
$$;

--  OS SEIS ESTADOS DE SLA (6.4). A ORDEM DOS RAMOS E A REGRA, e e a MESMA de
-- `estadoDeSla` em lib/suporte.ts. "Em risco" e razao de relogio de parede.
create or replace function public.estado_de_sla(
  p_inicio timestamptz, p_vence timestamptz, p_cumprido timestamptz, p_pausado boolean, p_agora timestamptz)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
           when p_vence is null or p_inicio is null or p_agora is null then null
           when p_cumprido is not null then
             case when p_cumprido <= p_vence then 'cumprido' else 'cumprido_com_atraso' end
           when coalesce(p_pausado, false) then 'pausado'
           when p_agora > p_vence then 'estourado'
           when (p_vence - p_agora) <= (p_vence - p_inicio) * 0.2 then 'em_risco'
           else 'no_prazo'
         end;
$$;

--  A PORTA COMUM DAS RPCs DO CICLO: sessao, linha travada, vinculo e ALCADA.
-- A alcada: o verbo no setor do chamado (posso_no_setor) OU o verbo e ser o
-- responsavel/autor -- a perna que da sentido ao escopo `proprios` (8.2).
create or replace function public.chamado_para_escrita(p_chamado uuid, p_verbo public.permissao_cargo)
returns public.chamados
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_sessao  constant text := U&'sess\00E3o ausente';
  c_sem_id      constant text := U&'informe o chamado';
  c_sem_chamado constant text := U&'chamado n\00E3o encontrado';
  c_sem_vinculo constant text := U&'voc\00EA n\00E3o participa desta empresa';
  c_sem_alcada  constant text := U&'voc\00EA n\00E3o tem al\00E7ada para esta a\00E7\00E3o neste chamado';
  v_uid uuid;
  v_ch  public.chamados%rowtype;
begin
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception '%', c_sem_sessao using errcode = '28000';
  end if;
  if p_chamado is null then
    raise exception '%', c_sem_id using errcode = '22023';
  end if;
  select * into v_ch from public.chamados ch where ch.id = p_chamado for update;
  if not found then
    raise exception '%', c_sem_chamado using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.espaco_membros m
                  where m.espaco_id = v_ch.espaco_id and m.usuario_id = v_uid and m.ativo) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;
  if not ( coalesce(public.posso_no_setor(v_ch.espaco_id, v_ch.setor_id, p_verbo), false)
           or ( coalesce(public.posso_no_setor(v_ch.espaco_id, null::uuid, p_verbo), false)
                and (v_ch.responsavel_id = v_uid or v_ch.criado_por = v_uid) ) ) then
    raise exception '%', c_sem_alcada using errcode = '42501';
  end if;
  return v_ch;
end $$;

--  `abrir_chamado` (5.1). Onze guardas de argumento, o contato inline (4.3),
-- a guarda de vigencia (5.1), o snapshot e a numeracao com retentativa (4.11).
create or replace function public.abrir_chamado(
  p_cliente uuid, p_contato uuid, p_novo_contato jsonb, p_contrato uuid, p_setor uuid,
  p_origem public.origem_chamado, p_prioridade public.prioridade_chamado,
  p_titulo text, p_descricao text, p_categoria text, p_faturavel boolean, p_continuacao_de uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_sessao      constant text := U&'sess\00E3o ausente';
  c_sem_cliente     constant text := U&'cliente n\00E3o encontrado';
  c_sem_vinculo     constant text := U&'voc\00EA n\00E3o participa desta empresa';
  c_sem_alcada      constant text := U&'voc\00EA n\00E3o tem al\00E7ada para atender chamados deste setor';
  c_sem_origem      constant text := U&'o chamado precisa da origem (por onde ele chegou)';
  c_sem_titulo      constant text := U&'o chamado precisa de um t\00EDtulo';
  c_sem_descricao   constant text := U&'o chamado precisa de uma descri\00E7\00E3o';
  c_sem_setor       constant text := U&'o chamado precisa de um setor (a fila que vai atend\00EA-lo)';
  c_setor_alheio    constant text := U&'o setor escolhido n\00E3o \00E9 desta empresa';
  c_dois_contatos   constant text := U&'informe o contato existente ou o novo contato, n\00E3o os dois';
  c_sem_contato     constant text := U&'o chamado precisa do contato que pediu o atendimento';
  c_contato_alheio  constant text := U&'o contato escolhido n\00E3o \00E9 deste cliente ou est\00E1 inativo';
  c_contato_nome    constant text := U&'o novo contato precisa de um nome';
  c_contato_email   constant text := U&'o e-mail do novo contato n\00E3o parece um e-mail';
  c_contrato_alheio constant text := U&'o contrato escolhido n\00E3o \00E9 deste cliente';
  c_contrato_fora   constant text := U&'o contrato escolhido n\00E3o est\00E1 em vigor hoje';
  c_sem_politica    constant text :=
    U&'esta empresa n\00E3o tem pol\00EDtica de SLA padr\00E3o ativa -- configure em Perfil \203A Suporte';
  c_sem_orig_ch     constant text := U&'o chamado de origem n\00E3o foi encontrado';
  c_orig_viva       constant text := U&'s\00F3 se abre continua\00E7\00E3o de um chamado encerrado';
  c_cont_copia      constant text :=
    U&'a continua\00E7\00E3o copia cliente, contato, contrato e setor do chamado de origem -- n\00E3o informe esses campos';
  c_email constant text := '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$';

  v_uid        uuid;
  v_espaco     uuid;
  v_cliente    uuid;
  v_contato    uuid;
  v_contrato   uuid;
  v_setor      uuid;
  v_orig       public.chamados%rowtype;
  v_ct         public.contratos%rowtype;
  v_politica   uuid;
  v_snapshot   jsonb;
  v_prioridade public.prioridade_chamado;
  v_agora      timestamptz := pg_catalog.now();
  v_venc       record;
  v_numero     integer;
  v_tentativa  integer := 0;
  v_id         uuid;
begin
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception '%', c_sem_sessao using errcode = '28000';
  end if;

  -- GUARDA 1 -- A CONTINUACAO (5.4) copia e nao aceita os campos que copia.
  if p_continuacao_de is not null then
    if p_cliente is not null or p_contato is not null or p_novo_contato is not null
       or p_contrato is not null or p_setor is not null then
      raise exception '%', c_cont_copia using errcode = '22023';
    end if;
    select * into v_orig from public.chamados ch where ch.id = p_continuacao_de;
    --  VINCULO ANTES DE QUALQUER COISA SOBRE A ORIGEM (revisao M10): chamado de
    -- outra empresa e chamado inexistente dao a MESMA resposta.
    if not found
       or not exists (select 1 from public.espaco_membros m
                       where m.espaco_id = v_orig.espaco_id and m.usuario_id = v_uid and m.ativo) then
      raise exception '%', c_sem_orig_ch using errcode = 'P0002';
    end if;
    if public.status_efetivo_do_chamado(v_orig) <> 'encerrado'::public.status_chamado then
      raise exception '%', c_orig_viva using errcode = '22023';
    end if;
    v_cliente := v_orig.cliente_id;
    v_contato := v_orig.contato_id;
    v_setor   := v_orig.setor_id;
    --  O contrato so e copiado se AINDA estiver em vigor hoje: continuacao de
    -- chamado de contrato encerrado nasce avulsa (tempo e material, 3 P4).
    v_contrato := case when coalesce(public.contrato_em_vigor_em(v_orig.contrato_id, current_date), false)
                       then v_orig.contrato_id end;
  else
    v_cliente  := p_cliente;
    v_contato  := p_contato;
    v_contrato := p_contrato;
    v_setor    := p_setor;
  end if;

  -- GUARDA 2 -- o cliente. `v_cliente` nulo cai aqui como "nao encontrado".
  select cl.espaco_id into v_espaco from public.clientes cl where cl.id = v_cliente;
  if not found then
    raise exception '%', c_sem_cliente using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.espaco_membros m
                  where m.espaco_id = v_espaco and m.usuario_id = v_uid and m.ativo) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;

  -- GUARDAS 3 a 5 -- origem, titulo, descricao, com a perna do nulo primeiro.
  if p_origem is null then
    raise exception '%', c_sem_origem using errcode = '22023';
  end if;
  if coalesce(pg_catalog.btrim(p_titulo), '') = '' then
    raise exception '%', c_sem_titulo using errcode = '22023';
  end if;
  if coalesce(pg_catalog.btrim(p_descricao), '') = '' then
    raise exception '%', c_sem_descricao using errcode = '22023';
  end if;

  -- GUARDA 6 -- o contrato: do cliente E em vigor na data de abertura (5.1).
  if v_contrato is not null then
    select * into v_ct from public.contratos ct
     where ct.id = v_contrato and ct.espaco_id = v_espaco and ct.cliente_id = v_cliente;
    if not found then
      raise exception '%', c_contrato_alheio using errcode = '22023';
    end if;
    if not coalesce(public.contrato_em_vigor_em(v_contrato, current_date), false) then
      raise exception '%', c_contrato_fora using errcode = '22023';
    end if;
    v_setor := coalesce(v_setor, v_ct.setor_id);
  end if;

  -- GUARDA 7 -- o setor (a fila).
  if v_setor is null then
    raise exception '%', c_sem_setor using errcode = '22023';
  end if;
  if not exists (select 1 from public.setores s where s.id = v_setor and s.espaco_id = v_espaco) then
    raise exception '%', c_setor_alheio using errcode = '22023';
  end if;

  -- GUARDA 8 -- A ALCADA: o verbo no setor, ou o verbo e o PROPRIO setor do
  -- vinculo (a perna de posso_gerir_contrato, 0057:547) -- e o que deixa o
  -- escopo `proprios` abrir chamado da propria fila.
  if not ( coalesce(public.posso_no_setor(v_espaco, v_setor, 'atender_chamados'::public.permissao_cargo), false)
           or ( coalesce(public.posso_no_setor(v_espaco, null::uuid, 'atender_chamados'::public.permissao_cargo), false)
                and v_setor is not distinct from (select public.meu_setor_no(v_espaco)) ) ) then
    raise exception '%', c_sem_alcada using errcode = '42501';
  end if;

  -- GUARDA 9 -- o contato, ou o contato NOVO criado inline (4.3, achado 18).
  if p_continuacao_de is null then
    if p_contato is not null and p_novo_contato is not null then
      raise exception '%', c_dois_contatos using errcode = '22023';
    end if;
    if p_contato is not null
       and not exists (select 1 from public.cliente_contatos cc
                        where cc.id = p_contato and cc.espaco_id = v_espaco
                          and cc.cliente_id = v_cliente and cc.ativo) then
      raise exception '%', c_contato_alheio using errcode = '22023';
    end if;
    if p_novo_contato is not null then
      if pg_catalog.jsonb_typeof(p_novo_contato) <> 'object'
         or coalesce(pg_catalog.btrim(p_novo_contato ->> 'nome'), '') = '' then
        raise exception '%', c_contato_nome using errcode = '22023';
      end if;
      if nullif(pg_catalog.btrim(p_novo_contato ->> 'email'), '') is not null
         and pg_catalog.btrim(p_novo_contato ->> 'email') !~ c_email then
        raise exception '%', c_contato_email using errcode = '22023';
      end if;
      insert into public.cliente_contatos (espaco_id, cliente_id, nome, email, telefone, cargo, criado_por)
      values (v_espaco, v_cliente,
              pg_catalog.btrim(p_novo_contato ->> 'nome'),
              nullif(pg_catalog.btrim(p_novo_contato ->> 'email'), ''),
              nullif(pg_catalog.btrim(p_novo_contato ->> 'telefone'), ''),
              nullif(pg_catalog.btrim(p_novo_contato ->> 'cargo'), ''),
              v_uid)
      returning id into v_contato;
    end if;
  end if;
  if v_contato is null and p_origem <> 'interno'::public.origem_chamado then
    raise exception '%', c_sem_contato using errcode = '22023';
  end if;

  -- GUARDA 10 -- A POLITICA: a do contrato; sem ela, a padrao ATIVA do espaco.
  v_politica := v_ct.politica_sla_id;
  if v_politica is null then
    select p.id into v_politica from public.politicas_sla p
     where p.espaco_id = v_espaco and p.padrao and p.ativa;
  end if;
  if v_politica is null then
    raise exception '%', c_sem_politica using errcode = '22023';
  end if;

  v_snapshot := public.snapshot_de_politica(v_politica);
  --  O NULO DA PRIORIDADE E DADO: `normal` e o default da coluna (4.11).
  v_prioridade := coalesce(p_prioridade, 'normal'::public.prioridade_chamado);
  select * into v_venc from public.vencimentos_pelo_snapshot(v_agora, v_snapshot, v_prioridade, 0);

  --  A NUMERACAO (4.11): max+1 por espaco e, em 23505, TENTA DE NOVO ate 5
  -- vezes -- o molde da 0057:114, trazido para dentro da RPC. NAO e lock.
  loop
    v_tentativa := v_tentativa + 1;
    select coalesce(max(ch.numero), 0) + 1 into v_numero
      from public.chamados ch where ch.espaco_id = v_espaco;
    begin
      insert into public.chamados
        (espaco_id, numero, cliente_id, contato_id, contrato_id, setor_id, titulo, descricao,
         origem, categoria, prioridade, politica_sla_id, sla_snapshot,
         primeira_resposta_vence_em, resolucao_vence_em, continuacao_de_id, faturavel,
         criado_em, criado_por)
      values
        (v_espaco, v_numero, v_cliente, v_contato, v_contrato, v_setor,
         pg_catalog.btrim(p_titulo), p_descricao, p_origem,
         nullif(pg_catalog.btrim(p_categoria), ''), v_prioridade, v_politica, v_snapshot,
         v_venc.primeira_resposta_vence_em, v_venc.resolucao_vence_em, p_continuacao_de,
         --  O NULO DE `p_faturavel` E DADO: todo chamado nasce faturavel (4.11).
         coalesce(p_faturavel, true),
         v_agora, v_uid)
      returning id into v_id;
      exit;
    exception when unique_violation then
      if v_tentativa >= 5 then
        raise;
      end if;
    end;
  end loop;

  insert into public.chamado_interacoes (chamado_id, espaco_id, tipo, de_valor, para_valor, autor_id)
  values (v_id, v_espaco, 'mudanca_status', null, 'novo', v_uid);

  return v_id;
end $$;

--  `responder_chamado` (5.1). SO a resposta PUBLICA cumpre a primeira resposta
-- (2.3), e a primeira publica em `novo` passa a `em_atendimento`. Nesta fase a
-- resposta publica e o REGISTRO de que o atendente respondeu por fora (4.12).
create or replace function public.responder_chamado(p_chamado uuid, p_texto text, p_publica boolean)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_tipo  constant text := U&'diga se \00E9 resposta ao cliente ou nota interna';
  c_sem_texto constant text := U&'a resposta precisa de texto';
  c_encerrado constant text := U&'este chamado est\00E1 encerrado -- abra um chamado de continua\00E7\00E3o';
  v_uid     uuid := (select auth.uid());
  v_ch      public.chamados%rowtype;
  v_efetivo public.status_chamado;
  v_id      uuid;
begin
  v_ch := public.chamado_para_escrita(p_chamado, 'atender_chamados'::public.permissao_cargo);
  if p_publica is null then
    raise exception '%', c_sem_tipo using errcode = '22023';
  end if;
  if coalesce(pg_catalog.btrim(p_texto), '') = '' then
    raise exception '%', c_sem_texto using errcode = '22023';
  end if;
  v_efetivo := public.status_efetivo_do_chamado(v_ch);
  if v_efetivo in ('encerrado', 'cancelado') then
    raise exception '%', c_encerrado using errcode = '55000';
  end if;

  insert into public.chamado_interacoes (chamado_id, espaco_id, tipo, texto, autor_id)
  values (v_ch.id, v_ch.espaco_id,
          case when p_publica then 'resposta_publica'::public.tipo_interacao
               else 'nota_interna'::public.tipo_interacao end,
          p_texto, v_uid)
  returning id into v_id;

  if p_publica then
    update public.chamados ch
       set primeira_resposta_em = coalesce(ch.primeira_resposta_em, pg_catalog.now()),
           status = case when ch.status = 'novo' then 'em_atendimento'::public.status_chamado else ch.status end
     where ch.id = v_ch.id;
    if v_ch.status = 'novo' then
      insert into public.chamado_interacoes (chamado_id, espaco_id, tipo, de_valor, para_valor, autor_id)
      values (v_ch.id, v_ch.espaco_id, 'mudanca_status', 'novo', 'em_atendimento', v_uid);
    end if;
  end if;
  return v_id;
end $$;

--  `mudar_status_chamado` (5.2). SO as duas transicoes da pausa; resolver,
-- homologar, reabrir e cancelar tem acao propria.
create or replace function public.mudar_status_chamado(
  p_chamado uuid, p_status public.status_chamado, p_texto text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_status   constant text := U&'informe o status de destino';
  c_acao_propria constant text :=
    U&'para resolver, homologar, reabrir ou cancelar use a a\00E7\00E3o pr\00F3pria';
  c_transicao    constant text := U&'transi\00E7\00E3o fora do desenho: ';
  c_sem_resposta constant text :=
    U&'s\00F3 se aguarda o cliente depois de responder a ele -- registre a resposta primeiro';
  v_uid     uuid := (select auth.uid());
  v_ch      public.chamados%rowtype;
  v_efetivo public.status_chamado;
  v_meta    jsonb;
  v_pausa   integer;
  v_venc    record;
  v_msg     text;
begin
  v_ch := public.chamado_para_escrita(p_chamado, 'atender_chamados'::public.permissao_cargo);
  if p_status is null then
    raise exception '%', c_sem_status using errcode = '22023';
  end if;
  if p_status not in ('em_atendimento', 'aguardando_cliente') then
    raise exception '%', c_acao_propria using errcode = '22023';
  end if;
  v_efetivo := public.status_efetivo_do_chamado(v_ch);
  --  `novo -> em_atendimento` NAO ESTA AQUI, e a ausencia e a correcao da secao 5.2:
  -- so a RESPOSTA PUBLICA tira de `novo` (`responder_chamado`); atribuicao e
  -- botao nao mudam status. Reintroduzi-la foi o achado alto da auditoria.
  if not ( (v_efetivo = 'em_atendimento' and p_status = 'aguardando_cliente')
           or (v_efetivo = 'aguardando_cliente' and p_status = 'em_atendimento') ) then
    v_msg := c_transicao || v_efetivo::text || ' -> ' || p_status::text;
    raise exception '%', v_msg using errcode = '22023';
  end if;
  --  REDE: com a transicao acima, `em_atendimento` sem resposta nao nasce pela
  -- RPC; dado importado ou forjado ainda pode existir, e o C17 prova esta guarda
  -- sozinha.
  if p_status = 'aguardando_cliente' and v_ch.primeira_resposta_em is null then
    raise exception '%', c_sem_resposta using errcode = '22023';
  end if;

  if p_status = 'aguardando_cliente' then
    update public.chamados ch
       set status = 'aguardando_cliente', pausado_desde = pg_catalog.now()
     where ch.id = v_ch.id;
  elsif v_efetivo = 'aguardando_cliente' then
    --  SAIDA DA PAUSA (6.3): os minutos pausados no MODO DA META DE RESOLUCAO da
    -- prioridade ATUAL, somados a acumulada, e a formula unica de 6.5.
    v_meta  := v_ch.sla_snapshot -> 'metas' -> v_ch.prioridade::text;
    v_pausa := v_ch.pausa_acumulada_min
               + public.minutos_entre(v_ch.pausado_desde, pg_catalog.now(),
                                      (v_meta ->> 'modo')::public.modo_contagem_sla,
                                      (v_ch.sla_snapshot ->> 'calendario_id')::uuid);
    select * into v_venc from public.vencimentos_pelo_snapshot(
      v_ch.criado_em, v_ch.sla_snapshot, v_ch.prioridade, v_pausa);
    update public.chamados ch
       set status = 'em_atendimento', pausado_desde = null,
           pausa_acumulada_min = v_pausa,
           resolucao_vence_em = v_venc.resolucao_vence_em
     where ch.id = v_ch.id;
  end if;

  insert into public.chamado_interacoes (chamado_id, espaco_id, tipo, texto, de_valor, para_valor, autor_id)
  values (v_ch.id, v_ch.espaco_id, 'mudanca_status', nullif(pg_catalog.btrim(p_texto), ''),
          v_efetivo::text, p_status::text, v_uid);
end $$;

--  `escalonar_chamado` (5.3). Nivel so muda com motivo; NAO mexe no SLA.
create or replace function public.escalonar_chamado(
  p_chamado uuid, p_nivel public.nivel_atendimento, p_motivo text, p_responsavel uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_nivel   constant text := U&'informe o n\00EDvel de destino';
  c_sem_motivo  constant text := U&'o escalonamento precisa do motivo';
  c_mesmo_nivel constant text := U&'o chamado j\00E1 est\00E1 neste n\00EDvel';
  c_fora        constant text := U&'s\00F3 se escalona chamado em aberto';
  c_resp_alheio constant text := U&'o respons\00E1vel escolhido n\00E3o atende chamados deste setor';
  v_uid uuid := (select auth.uid());
  v_ch  public.chamados%rowtype;
begin
  v_ch := public.chamado_para_escrita(p_chamado, 'atender_chamados'::public.permissao_cargo);
  if p_nivel is null then
    raise exception '%', c_sem_nivel using errcode = '22023';
  end if;
  if coalesce(pg_catalog.btrim(p_motivo), '') = '' then
    raise exception '%', c_sem_motivo using errcode = '22023';
  end if;
  if public.status_efetivo_do_chamado(v_ch) not in ('novo', 'em_atendimento', 'aguardando_cliente') then
    raise exception '%', c_fora using errcode = '22023';
  end if;
  if p_nivel = v_ch.nivel then
    raise exception '%', c_mesmo_nivel using errcode = '22023';
  end if;
  --  `p_responsavel` NULO E DADO: escalonar sem trocar o responsavel.
  if p_responsavel is not null
     and not coalesce(public.membro_pode_no_setor(v_ch.espaco_id, p_responsavel, v_ch.setor_id,
                                                  'atender_chamados'::public.permissao_cargo), false) then
    raise exception '%', c_resp_alheio using errcode = '22023';
  end if;

  update public.chamados ch
     set nivel = p_nivel, responsavel_id = coalesce(p_responsavel, ch.responsavel_id)
   where ch.id = v_ch.id;
  insert into public.chamado_interacoes (chamado_id, espaco_id, tipo, texto, de_valor, para_valor, autor_id)
  values (v_ch.id, v_ch.espaco_id, 'escalonamento', p_motivo, v_ch.nivel::text, p_nivel::text, v_uid);
  if p_responsavel is not null and p_responsavel is distinct from v_ch.responsavel_id then
    insert into public.chamado_interacoes (chamado_id, espaco_id, tipo, de_valor, para_valor, autor_id)
    values (v_ch.id, v_ch.espaco_id, 'atribuicao', v_ch.responsavel_id::text, p_responsavel::text, v_uid);
  end if;
end $$;

--  `atribuir_chamado` (8.3). Atribuicao NAO muda status (5.2).
create or replace function public.atribuir_chamado(p_chamado uuid, p_responsavel uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_fora        constant text := U&'s\00F3 se atribui chamado em aberto';
  c_resp_alheio constant text := U&'o respons\00E1vel escolhido n\00E3o atende chamados deste setor';
  v_uid uuid := (select auth.uid());
  v_ch  public.chamados%rowtype;
begin
  v_ch := public.chamado_para_escrita(p_chamado, 'atender_chamados'::public.permissao_cargo);
  if public.status_efetivo_do_chamado(v_ch) not in ('novo', 'em_atendimento', 'aguardando_cliente') then
    raise exception '%', c_fora using errcode = '22023';
  end if;
  --  `p_responsavel` NULO E DADO: devolve o chamado a fila ("sem responsavel").
  if p_responsavel is not null
     and not coalesce(public.membro_pode_no_setor(v_ch.espaco_id, p_responsavel, v_ch.setor_id,
                                                  'atender_chamados'::public.permissao_cargo), false) then
    raise exception '%', c_resp_alheio using errcode = '22023';
  end if;
  update public.chamados ch set responsavel_id = p_responsavel where ch.id = v_ch.id;
  insert into public.chamado_interacoes (chamado_id, espaco_id, tipo, de_valor, para_valor, autor_id)
  values (v_ch.id, v_ch.espaco_id, 'atribuicao', v_ch.responsavel_id::text, p_responsavel::text, v_uid);
end $$;

--  `pegar_proximo_chamado` (1.3): atribui a si o NAO atribuido que vence
-- primeiro. `skip locked`: dois atendentes no mesmo clique nao pegam o mesmo.
create or replace function public.pegar_proximo_chamado(p_setor uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_sessao  constant text := U&'sess\00E3o ausente';
  c_sem_setor   constant text := U&'informe a fila (setor)';
  c_setor       constant text := U&'setor n\00E3o encontrado';
  c_sem_vinculo constant text := U&'voc\00EA n\00E3o participa desta empresa';
  c_sem_alcada  constant text := U&'voc\00EA n\00E3o tem al\00E7ada para atender chamados deste setor';
  v_uid    uuid := (select auth.uid());
  v_espaco uuid;
  v_id     uuid;
begin
  if v_uid is null then
    raise exception '%', c_sem_sessao using errcode = '28000';
  end if;
  if p_setor is null then
    raise exception '%', c_sem_setor using errcode = '22023';
  end if;
  select s.espaco_id into v_espaco from public.setores s where s.id = p_setor;
  if not found then
    raise exception '%', c_setor using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.espaco_membros m
                  where m.espaco_id = v_espaco and m.usuario_id = v_uid and m.ativo) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;
  if not coalesce(public.membro_pode_no_setor(v_espaco, v_uid, p_setor,
                                              'atender_chamados'::public.permissao_cargo), false) then
    raise exception '%', c_sem_alcada using errcode = '42501';
  end if;

  select ch.id into v_id from public.chamados ch
   where ch.espaco_id = v_espaco and ch.setor_id = p_setor and ch.responsavel_id is null
     and ch.status in ('novo', 'em_atendimento', 'aguardando_cliente')
   order by ch.resolucao_vence_em, ch.numero
   limit 1
   for update skip locked;
  if v_id is null then
    return null;
  end if;
  update public.chamados ch set responsavel_id = v_uid where ch.id = v_id;
  insert into public.chamado_interacoes (chamado_id, espaco_id, tipo, de_valor, para_valor, autor_id)
  values (v_id, v_espaco, 'atribuicao', null, v_uid::text, v_uid);
  return v_id;
end $$;

--  `mudar_prioridade_chamado` (6.5): recalcula pelo snapshot, PRESERVANDO a
-- pausa; a primeira resposta cumprida nao se recalcula. Vencimento no passado
-- aparece estourado -- a tela avisa ANTES (9.3).
create or replace function public.mudar_prioridade_chamado(
  p_chamado uuid, p_prioridade public.prioridade_chamado, p_texto text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_prioridade constant text := U&'informe a prioridade';
  c_mesma          constant text := U&'o chamado j\00E1 tem esta prioridade';
  c_fora           constant text := U&'s\00F3 se muda a prioridade de chamado em aberto';
  v_uid  uuid := (select auth.uid());
  v_ch   public.chamados%rowtype;
  v_venc record;
begin
  v_ch := public.chamado_para_escrita(p_chamado, 'atender_chamados'::public.permissao_cargo);
  if p_prioridade is null then
    raise exception '%', c_sem_prioridade using errcode = '22023';
  end if;
  if public.status_efetivo_do_chamado(v_ch) not in ('novo', 'em_atendimento', 'aguardando_cliente') then
    raise exception '%', c_fora using errcode = '22023';
  end if;
  if p_prioridade = v_ch.prioridade then
    raise exception '%', c_mesma using errcode = '22023';
  end if;
  select * into v_venc from public.vencimentos_pelo_snapshot(
    v_ch.criado_em, v_ch.sla_snapshot, p_prioridade, v_ch.pausa_acumulada_min);
  update public.chamados ch
     set prioridade = p_prioridade,
         primeira_resposta_vence_em = case when ch.primeira_resposta_em is null
                                           then v_venc.primeira_resposta_vence_em
                                           else ch.primeira_resposta_vence_em end,
         resolucao_vence_em = v_venc.resolucao_vence_em
   where ch.id = v_ch.id;
  insert into public.chamado_interacoes (chamado_id, espaco_id, tipo, texto, de_valor, para_valor, autor_id)
  values (v_ch.id, v_ch.espaco_id, 'mudanca_prioridade', nullif(pg_catalog.btrim(p_texto), ''),
          v_ch.prioridade::text, p_prioridade::text, v_uid);
end $$;

--  `resolver_chamado` (8.5): solucao obrigatoria e ao menos UMA resposta publica.
create or replace function public.resolver_chamado(p_chamado uuid, p_solucao text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_solucao  constant text := U&'a resolu\00E7\00E3o precisa da solu\00E7\00E3o aplicada';
  c_transicao    constant text := U&'s\00F3 se resolve chamado em atendimento';
  c_sem_resposta constant text := U&'registre ao menos uma resposta ao cliente antes de resolver';
  v_uid uuid := (select auth.uid());
  v_ch  public.chamados%rowtype;
begin
  v_ch := public.chamado_para_escrita(p_chamado, 'atender_chamados'::public.permissao_cargo);
  if coalesce(pg_catalog.btrim(p_solucao), '') = '' then
    raise exception '%', c_sem_solucao using errcode = '22023';
  end if;
  if public.status_efetivo_do_chamado(v_ch) <> 'em_atendimento' then
    raise exception '%', c_transicao using errcode = '22023';
  end if;
  if v_ch.primeira_resposta_em is null then
    raise exception '%', c_sem_resposta using errcode = '22023';
  end if;
  update public.chamados ch
     set status = 'resolvido', resolvido_em = pg_catalog.now(), solucao = p_solucao
   where ch.id = v_ch.id;
  insert into public.chamado_interacoes (chamado_id, espaco_id, tipo, texto, de_valor, para_valor, autor_id)
  values (v_ch.id, v_ch.espaco_id, 'mudanca_status', p_solucao, 'em_atendimento', 'resolvido', v_uid);
end $$;

--  `homologar_chamado` (8.5, 4.2): o ATO de o cliente confirmar, registrado
-- pelo atendente nesta fase. Encerra.
create or replace function public.homologar_chamado(p_chamado uuid, p_contato uuid, p_via public.origem_chamado)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_contato constant text := U&'informe o contato que confirmou a solu\00E7\00E3o';
  c_sem_via     constant text := U&'informe por onde o cliente confirmou';
  c_via_interna constant text := U&'a homologa\00E7\00E3o vem do cliente -- a via n\00E3o pode ser interna';
  c_transicao   constant text := U&'s\00F3 se homologa chamado resolvido e ainda n\00E3o encerrado';
  c_alheio      constant text := U&'o contato escolhido n\00E3o \00E9 deste cliente';
  v_uid uuid := (select auth.uid());
  v_ch  public.chamados%rowtype;
begin
  v_ch := public.chamado_para_escrita(p_chamado, 'atender_chamados'::public.permissao_cargo);
  if public.status_efetivo_do_chamado(v_ch) <> 'resolvido' then
    raise exception '%', c_transicao using errcode = '22023';
  end if;
  if p_contato is null then
    raise exception '%', c_sem_contato using errcode = '22023';
  end if;
  if p_via is null then
    raise exception '%', c_sem_via using errcode = '22023';
  end if;
  if p_via = 'interno' then
    raise exception '%', c_via_interna using errcode = '22023';
  end if;
  if not exists (select 1 from public.cliente_contatos cc
                  where cc.id = p_contato and cc.espaco_id = v_ch.espaco_id and cc.cliente_id = v_ch.cliente_id) then
    raise exception '%', c_alheio using errcode = '22023';
  end if;
  update public.chamados ch
     set status = 'encerrado', encerrado_em = pg_catalog.now(), homologado_em = pg_catalog.now(),
         homologado_por_contato_id = p_contato, homologacao_via = p_via
   where ch.id = v_ch.id;
  insert into public.chamado_interacoes (chamado_id, espaco_id, tipo, de_valor, para_valor, autor_id)
  values (v_ch.id, v_ch.espaco_id, 'homologacao', 'resolvido', 'encerrado', v_uid);
end $$;

--  `reabrir_chamado` (5.4): SO dentro de `dias_para_encerrar`. Volta a
-- `em_atendimento` e recalcula a resolucao pela formula unica.
create or replace function public.reabrir_chamado(p_chamado uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_motivo constant text := U&'a reabertura precisa do motivo';
  c_decurso    constant text :=
    U&'o prazo para reabrir j\00E1 passou -- abra um chamado de continua\00E7\00E3o';
  c_transicao  constant text := U&'s\00F3 se reabre chamado resolvido';
  v_uid     uuid := (select auth.uid());
  v_ch      public.chamados%rowtype;
  v_efetivo public.status_chamado;
  v_venc    record;
begin
  v_ch := public.chamado_para_escrita(p_chamado, 'atender_chamados'::public.permissao_cargo);
  v_efetivo := public.status_efetivo_do_chamado(v_ch);
  if v_ch.status = 'resolvido' and v_efetivo = 'encerrado' then
    raise exception '%', c_decurso using errcode = '55000';
  end if;
  if v_efetivo <> 'resolvido' then
    raise exception '%', c_transicao using errcode = '22023';
  end if;
  if coalesce(pg_catalog.btrim(p_motivo), '') = '' then
    raise exception '%', c_sem_motivo using errcode = '22023';
  end if;
  select * into v_venc from public.vencimentos_pelo_snapshot(
    v_ch.criado_em, v_ch.sla_snapshot, v_ch.prioridade, v_ch.pausa_acumulada_min);
  update public.chamados ch
     set status = 'em_atendimento', resolvido_em = null, solucao = null,
         resolucao_vence_em = v_venc.resolucao_vence_em
   where ch.id = v_ch.id;
  insert into public.chamado_interacoes (chamado_id, espaco_id, tipo, texto, de_valor, para_valor, autor_id)
  values (v_ch.id, v_ch.espaco_id, 'reabertura', p_motivo, 'resolvido', 'em_atendimento', v_uid);
end $$;

--  A PORTA COMUM DA CONFIGURACAO: sessao, vinculo e `gerir_suporte`.
create or replace function public.exigir_gerir_suporte(p_espaco uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c_sem_sessao  constant text := U&'sess\00E3o ausente';
  c_sem_espaco  constant text := U&'informe a empresa';
  c_sem_vinculo constant text := U&'voc\00EA n\00E3o participa desta empresa';
  c_sem_alcada  constant text := U&'voc\00EA n\00E3o tem al\00E7ada para configurar o suporte';
begin
  if (select auth.uid()) is null then
    raise exception '%', c_sem_sessao using errcode = '28000';
  end if;
  if p_espaco is null then
    raise exception '%', c_sem_espaco using errcode = '22023';
  end if;
  if not exists (select 1 from public.espaco_membros m
                  where m.espaco_id = p_espaco and m.usuario_id = (select auth.uid()) and m.ativo) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;
  if not coalesce(public.posso_no_setor(p_espaco, null::uuid, 'gerir_suporte'::public.permissao_cargo), false) then
    raise exception '%', c_sem_alcada using errcode = '42501';
  end if;
end $$;

--  `salvar_calendario` (4.5). O fuso contra pg_timezone_names (check nao
-- consulta catalogo). Um padrao so por espaco; o padrao nao se desmarca sem
-- eleger outro.
create or replace function public.salvar_calendario(
  p_espaco uuid, p_id uuid, p_nome text, p_fuso text, p_janelas jsonb, p_padrao boolean)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_nome     constant text := U&'o calend\00E1rio precisa de um nome';
  c_fuso         constant text := U&'fuso hor\00E1rio desconhecido';
  c_janelas      constant text :=
    U&'as janelas de expediente s\00E3o inv\00E1lidas: HH:MM, in\00EDcio antes do fim, sem sobreposi\00E7\00E3o e ao menos uma na semana';
  c_sem_cal      constant text := U&'calend\00E1rio n\00E3o encontrado';
  c_tirar_padrao constant text := U&'escolha outro calend\00E1rio como padr\00E3o antes de desmarcar este';
  v_cal    public.calendarios_expediente%rowtype;
  v_padrao boolean;
  v_id     uuid;
begin
  perform public.exigir_gerir_suporte(p_espaco);
  if coalesce(pg_catalog.btrim(p_nome), '') = '' then
    raise exception '%', c_sem_nome using errcode = '22023';
  end if;
  if p_fuso is null or not exists (select 1 from pg_catalog.pg_timezone_names z where z.name = p_fuso) then
    raise exception '%', c_fuso using errcode = '22023';
  end if;
  if not coalesce(public.janelas_de_expediente_validas(p_janelas), false) then
    raise exception '%', c_janelas using errcode = '22023';
  end if;

  if p_id is null then
    --  O NULO DE `p_padrao` E DADO: calendario novo nasce nao padrao.
    v_padrao := coalesce(p_padrao, false);
    if v_padrao then
      update public.calendarios_expediente c set padrao = false where c.espaco_id = p_espaco and c.padrao;
    end if;
    insert into public.calendarios_expediente (espaco_id, nome, fuso, padrao, janelas)
    values (p_espaco, pg_catalog.btrim(p_nome), p_fuso, v_padrao, p_janelas)
    returning id into v_id;
    return v_id;
  end if;

  select * into v_cal from public.calendarios_expediente c
   where c.id = p_id and c.espaco_id = p_espaco for update;
  if not found then
    raise exception '%', c_sem_cal using errcode = 'P0002';
  end if;
  --  Na edicao, o NULO de `p_padrao` e "nao muda".
  v_padrao := coalesce(p_padrao, v_cal.padrao);
  if v_cal.padrao and not v_padrao then
    raise exception '%', c_tirar_padrao using errcode = '22023';
  end if;
  if v_padrao and not v_cal.padrao then
    update public.calendarios_expediente c set padrao = false where c.espaco_id = p_espaco and c.padrao;
  end if;
  update public.calendarios_expediente c
     set nome = pg_catalog.btrim(p_nome), fuso = p_fuso, janelas = p_janelas, padrao = v_padrao
   where c.id = p_id;
  return p_id;
end $$;

create or replace function public.salvar_feriado(p_calendario uuid, p_data date, p_descricao text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_cal  constant text := U&'calend\00E1rio n\00E3o encontrado';
  c_sem_data constant text := U&'o feriado precisa da data';
  c_sem_desc constant text := U&'o feriado precisa de uma descri\00E7\00E3o';
  v_espaco uuid;
  v_id     uuid;
begin
  select c.espaco_id into v_espaco from public.calendarios_expediente c where c.id = p_calendario;
  if not found then
    raise exception '%', c_sem_cal using errcode = 'P0002';
  end if;
  perform public.exigir_gerir_suporte(v_espaco);
  if p_data is null then
    raise exception '%', c_sem_data using errcode = '22023';
  end if;
  if coalesce(pg_catalog.btrim(p_descricao), '') = '' then
    raise exception '%', c_sem_desc using errcode = '22023';
  end if;
  insert into public.feriados (calendario_id, data, descricao)
  values (p_calendario, p_data, pg_catalog.btrim(p_descricao))
  on conflict (calendario_id, data) do update set descricao = excluded.descricao
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.remover_feriado(p_feriado uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_feriado constant text := U&'feriado n\00E3o encontrado';
  v_espaco uuid;
begin
  select c.espaco_id into v_espaco
    from public.feriados f join public.calendarios_expediente c on c.id = f.calendario_id
   where f.id = p_feriado;
  if not found then
    raise exception '%', c_sem_feriado using errcode = 'P0002';
  end if;
  perform public.exigir_gerir_suporte(v_espaco);
  delete from public.feriados f where f.id = p_feriado;
end $$;

--  `salvar_politica_sla` (4.6, 5.1): as QUATRO prioridades juntas, e o modo por
-- prioridade. `p_politica` = {id?, nome, calendario_id, dias_para_encerrar,
-- padrao, ativa}; `p_metas` = {urgente|alta|normal|baixa: {modo,
-- primeira_resposta_min, resolucao_min}}. Editar NAO toca chamado aberto (3 P2).
create or replace function public.salvar_politica_sla(p_espaco uuid, p_politica jsonb, p_metas jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_forma        constant text := U&'a pol\00EDtica precisa ser um objeto';
  c_sem_nome     constant text := U&'a pol\00EDtica precisa de um nome';
  c_cal          constant text := U&'o calend\00E1rio escolhido n\00E3o \00E9 desta empresa';
  c_dias         constant text := U&'dias para encerrar deve ficar entre 1 e 28';
  c_quatro       constant text := U&'a pol\00EDtica precisa das quatro prioridades: urgente, alta, normal e baixa';
  c_modo         constant text := U&'o modo de cada meta \00E9 horas_uteis ou horas_corridas';
  c_minutos      constant text := U&'as metas s\00E3o minutos inteiros maiores que zero, e a resolu\00E7\00E3o n\00E3o vem antes da primeira resposta';
  c_padrao_ativa constant text := U&'a pol\00EDtica padr\00E3o precisa estar ativa';
  c_sem_pol      constant text := U&'pol\00EDtica n\00E3o encontrada';
  c_tirar_padrao constant text := U&'escolha outra pol\00EDtica como padr\00E3o antes de desmarcar esta';
  v_id      uuid;
  v_atual   public.politicas_sla%rowtype;
  v_cal     uuid;
  v_dias    integer;
  v_padrao  boolean;
  v_ativa   boolean;
  v_p       text;
  v_m       jsonb;
begin
  perform public.exigir_gerir_suporte(p_espaco);
  if p_politica is null or pg_catalog.jsonb_typeof(p_politica) <> 'object' then
    raise exception '%', c_forma using errcode = '22023';
  end if;
  if coalesce(pg_catalog.btrim(p_politica ->> 'nome'), '') = '' then
    raise exception '%', c_sem_nome using errcode = '22023';
  end if;
  v_cal := nullif(p_politica ->> 'calendario_id', '')::uuid;
  if v_cal is null or not exists (select 1 from public.calendarios_expediente c
                                   where c.id = v_cal and c.espaco_id = p_espaco) then
    raise exception '%', c_cal using errcode = '22023';
  end if;
  if pg_catalog.jsonb_typeof(p_politica -> 'dias_para_encerrar') is distinct from 'number'
     or (p_politica ->> 'dias_para_encerrar')::numeric not between 1 and 28 then
    raise exception '%', c_dias using errcode = '22023';
  end if;
  v_dias := (p_politica ->> 'dias_para_encerrar')::integer;
  if p_metas is null or pg_catalog.jsonb_typeof(p_metas) <> 'object'
     or (select count(*) from pg_catalog.jsonb_object_keys(p_metas)) <> 4 then
    raise exception '%', c_quatro using errcode = '22023';
  end if;
  foreach v_p in array array['urgente', 'alta', 'normal', 'baixa'] loop
    v_m := p_metas -> v_p;
    if v_m is null or pg_catalog.jsonb_typeof(v_m) <> 'object' then
      raise exception '%', c_quatro using errcode = '22023';
    end if;
    if coalesce(v_m ->> 'modo', '') not in ('horas_uteis', 'horas_corridas') then
      raise exception '%', c_modo using errcode = '22023';
    end if;
    if pg_catalog.jsonb_typeof(v_m -> 'primeira_resposta_min') is distinct from 'number'
       or pg_catalog.jsonb_typeof(v_m -> 'resolucao_min') is distinct from 'number'
       or (v_m ->> 'primeira_resposta_min')::numeric <= 0
       or (v_m ->> 'primeira_resposta_min')::numeric <> trunc((v_m ->> 'primeira_resposta_min')::numeric)
       or (v_m ->> 'resolucao_min')::numeric <> trunc((v_m ->> 'resolucao_min')::numeric)
       or (v_m ->> 'resolucao_min')::numeric < (v_m ->> 'primeira_resposta_min')::numeric then
      raise exception '%', c_minutos using errcode = '22023';
    end if;
  end loop;

  v_id := nullif(p_politica ->> 'id', '')::uuid;
  if v_id is not null then
    select * into v_atual from public.politicas_sla p where p.id = v_id and p.espaco_id = p_espaco for update;
    if not found then
      raise exception '%', c_sem_pol using errcode = 'P0002';
    end if;
  end if;
  --  O NULO de `padrao`/`ativa` e "nao muda" na edicao e o default na criacao.
  v_padrao := coalesce((p_politica ->> 'padrao')::boolean, v_atual.padrao, false);
  v_ativa  := coalesce((p_politica ->> 'ativa')::boolean, v_atual.ativa, true);
  if v_padrao and not v_ativa then
    raise exception '%', c_padrao_ativa using errcode = '22023';
  end if;
  if coalesce(v_atual.padrao, false) and not v_padrao then
    raise exception '%', c_tirar_padrao using errcode = '22023';
  end if;
  if v_padrao and not coalesce(v_atual.padrao, false) then
    update public.politicas_sla p set padrao = false where p.espaco_id = p_espaco and p.padrao;
  end if;

  if v_id is null then
    insert into public.politicas_sla (espaco_id, nome, calendario_id, dias_para_encerrar, padrao, ativa)
    values (p_espaco, pg_catalog.btrim(p_politica ->> 'nome'), v_cal, v_dias, v_padrao, v_ativa)
    returning id into v_id;
  else
    update public.politicas_sla p
       set nome = pg_catalog.btrim(p_politica ->> 'nome'), calendario_id = v_cal,
           dias_para_encerrar = v_dias, padrao = v_padrao, ativa = v_ativa
     where p.id = v_id;
    delete from public.politica_sla_metas m where m.politica_id = v_id;
  end if;
  insert into public.politica_sla_metas (politica_id, prioridade, modo, primeira_resposta_min, resolucao_min)
  select v_id, k.p::public.prioridade_chamado, (p_metas -> k.p ->> 'modo')::public.modo_contagem_sla,
         (p_metas -> k.p ->> 'primeira_resposta_min')::integer, (p_metas -> k.p ->> 'resolucao_min')::integer
    from unnest(array['urgente', 'alta', 'normal', 'baixa']) as k(p);
  return v_id;
end $$;

--  `definir_configuracao_suporte` (4.4). O NULO E DADO: "nao faturavel ate o
-- dono informar".
create or replace function public.definir_configuracao_suporte(p_espaco uuid, p_valor_hora_avulsa numeric)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_negativo constant text := U&'o valor da hora avulsa n\00E3o pode ser negativo';
begin
  perform public.exigir_gerir_suporte(p_espaco);
  if p_valor_hora_avulsa is not null
     and (p_valor_hora_avulsa < 0 or p_valor_hora_avulsa = 'NaN'::numeric) then
    raise exception '%', c_negativo using errcode = '22023';
  end if;
  insert into public.suporte_configuracoes (espaco_id, valor_hora_avulsa, atualizado_em, atualizado_por)
  values (p_espaco, p_valor_hora_avulsa, pg_catalog.now(), (select auth.uid()))
  on conflict (espaco_id) do update
     set valor_hora_avulsa = excluded.valor_hora_avulsa,
         atualizado_em = excluded.atualizado_em,
         atualizado_por = excluded.atualizado_por;
end $$;

--  A PREVIA DA CONFIGURACAO (9.5): "um chamado urgente aberto agora vence em".
-- Le a politica VIVA (e a configuracao, nao um chamado). Todo membro le.
create or replace function public.previa_de_vencimentos(p_politica uuid, p_inicio timestamptz)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c_sem_pol     constant text := U&'pol\00EDtica n\00E3o encontrada';
  c_sem_vinculo constant text := U&'voc\00EA n\00E3o participa desta empresa';
  v_espaco uuid;
  v_snap   jsonb;
  v_inicio timestamptz;
  v_saida  jsonb := '{}'::jsonb;
  v_p      text;
  v_venc   record;
begin
  select p.espaco_id into v_espaco from public.politicas_sla p where p.id = p_politica;
  if not found then
    raise exception '%', c_sem_pol using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.espaco_membros m
                  where m.espaco_id = v_espaco and m.usuario_id = (select auth.uid()) and m.ativo) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;
  --  O NULO DE `p_inicio` E DADO: "agora".
  v_inicio := coalesce(p_inicio, pg_catalog.now());
  v_snap := public.snapshot_de_politica(p_politica);
  foreach v_p in array array['urgente', 'alta', 'normal', 'baixa'] loop
    select * into v_venc from public.vencimentos_pelo_snapshot(v_inicio, v_snap, v_p::public.prioridade_chamado, 0);
    v_saida := v_saida || pg_catalog.jsonb_build_object(v_p, pg_catalog.jsonb_build_object(
      'primeira_resposta_vence_em', v_venc.primeira_resposta_vence_em,
      'resolucao_vence_em', v_venc.resolucao_vence_em));
  end loop;
  return v_saida;
end $$;

--  A VIEW DA FILA (3 P3): a fila, os filtros e a ficha leem `status_efetivo`,
-- NUNCA `status` cru. `security_invoker`: a RLS de `chamados` vale para quem le.
create or replace view public.chamados_com_sla
with (security_invoker = true) as
select c.*,
       public.status_efetivo_do_chamado(c) as status_efetivo,
       case when c.status = 'cancelado' then null
            else public.estado_de_sla(c.criado_em, c.primeira_resposta_vence_em,
                                      c.primeira_resposta_em, false, pg_catalog.now()) end as sla_resposta,
       case when c.status = 'cancelado' then null
            else public.estado_de_sla(c.criado_em, c.resolucao_vence_em, c.resolvido_em,
                                      c.status = 'aguardando_cliente', pg_catalog.now()) end as sla_resolucao
  from public.chamados c;
```

- [ ] **Step 4: RLS, grants e o Bloco M desta tarefa, nos marcadores**

Abaixo de `-- === Bloco RLS-T4 ===`:

```sql
alter table public.chamados           enable row level security;
alter table public.chamado_interacoes enable row level security;

--  LEITURA POR ESCOPO SOBRE O SETOR DO CHAMADO (8.2): `tudo`; `setor` = o setor
-- do membro; e para qualquer escopo, o que e RESPONSAVEL ou AUTOR -- e o que
-- sobra ao `proprios`. NENHUMA policy de escrita: seladas.
drop policy if exists chamados_select on public.chamados;
create policy chamados_select on public.chamados
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and ( espaco_id in (select public.espacos_escopo_tudo())
          or setor_id in (select public.meus_setores())
          or responsavel_id = (select auth.uid())
          or criado_por = (select auth.uid()) )
  );

--  As interacoes sobem pelo chamado. A RLS de `chamados` e aplicada DENTRO do
-- exists; `chamados_select` nao nomeia interacoes: sem ciclo (42P17).
--  ATENCAO (R3): nesta fase `nota_interna` e `resposta_publica` tem a MESMA
-- leitura -- nao ha leitor externo. A fase 2 exclui a nota do contato do portal.
drop policy if exists chamado_interacoes_select on public.chamado_interacoes;
create policy chamado_interacoes_select on public.chamado_interacoes
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and exists (select 1 from public.chamados ch where ch.id = chamado_interacoes.chamado_id)
  );
```

Abaixo de `-- === Bloco GRANTS-T4 ===`:

```sql
grant select on public.chamados           to authenticated;
grant select on public.chamado_interacoes to authenticated;
grant select on public.chamados_com_sla   to authenticated;
revoke insert, update, delete on public.chamados           from authenticated;
revoke insert, update, delete on public.chamado_interacoes from authenticated;
revoke all on public.chamados           from anon;
revoke all on public.chamado_interacoes from anon;
revoke all on public.chamados_com_sla   from anon;

--  AUXILIARES SEM GRANT.
revoke all on function public.somar_minutos(timestamptz, integer, public.modo_contagem_sla, uuid) from public, anon, authenticated;
revoke all on function public.minutos_entre(timestamptz, timestamptz, public.modo_contagem_sla, uuid) from public, anon, authenticated;
revoke all on function public.snapshot_de_politica(uuid) from public, anon, authenticated;
revoke all on function public.vencimentos_pelo_snapshot(timestamptz, jsonb, public.prioridade_chamado, integer) from public, anon, authenticated;
revoke all on function public.chamado_para_escrita(uuid, public.permissao_cargo) from public, anon, authenticated;
revoke all on function public.exigir_gerir_suporte(uuid) from public, anon, authenticated;

--  AS DUAS QUE A VIEW `security_invoker` CHAMA COM O PAPEL DE QUEM LE.
revoke all on function public.status_efetivo_do_chamado(public.chamados) from public, anon, authenticated;
revoke all on function public.estado_de_sla(timestamptz, timestamptz, timestamptz, boolean, timestamptz) from public, anon, authenticated;
grant execute on function public.status_efetivo_do_chamado(public.chamados) to authenticated;
grant execute on function public.estado_de_sla(timestamptz, timestamptz, timestamptz, boolean, timestamptz) to authenticated;

--  AS DEZESSEIS RPCs. `revoke` ANTES do `grant`, ASSINATURA COMPLETA.
revoke all on function public.abrir_chamado(uuid, uuid, jsonb, uuid, uuid, public.origem_chamado, public.prioridade_chamado, text, text, text, boolean, uuid) from public, anon, authenticated;
revoke all on function public.responder_chamado(uuid, text, boolean) from public, anon, authenticated;
revoke all on function public.mudar_status_chamado(uuid, public.status_chamado, text) from public, anon, authenticated;
revoke all on function public.escalonar_chamado(uuid, public.nivel_atendimento, text, uuid) from public, anon, authenticated;
revoke all on function public.atribuir_chamado(uuid, uuid) from public, anon, authenticated;
revoke all on function public.pegar_proximo_chamado(uuid) from public, anon, authenticated;
revoke all on function public.mudar_prioridade_chamado(uuid, public.prioridade_chamado, text) from public, anon, authenticated;
revoke all on function public.resolver_chamado(uuid, text) from public, anon, authenticated;
revoke all on function public.homologar_chamado(uuid, uuid, public.origem_chamado) from public, anon, authenticated;
revoke all on function public.reabrir_chamado(uuid, text) from public, anon, authenticated;
revoke all on function public.salvar_calendario(uuid, uuid, text, text, jsonb, boolean) from public, anon, authenticated;
revoke all on function public.salvar_feriado(uuid, date, text) from public, anon, authenticated;
revoke all on function public.remover_feriado(uuid) from public, anon, authenticated;
revoke all on function public.salvar_politica_sla(uuid, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.definir_configuracao_suporte(uuid, numeric) from public, anon, authenticated;
revoke all on function public.previa_de_vencimentos(uuid, timestamptz) from public, anon, authenticated;

grant execute on function public.abrir_chamado(uuid, uuid, jsonb, uuid, uuid, public.origem_chamado, public.prioridade_chamado, text, text, text, boolean, uuid) to authenticated;
grant execute on function public.responder_chamado(uuid, text, boolean) to authenticated;
grant execute on function public.mudar_status_chamado(uuid, public.status_chamado, text) to authenticated;
grant execute on function public.escalonar_chamado(uuid, public.nivel_atendimento, text, uuid) to authenticated;
grant execute on function public.atribuir_chamado(uuid, uuid) to authenticated;
grant execute on function public.pegar_proximo_chamado(uuid) to authenticated;
grant execute on function public.mudar_prioridade_chamado(uuid, public.prioridade_chamado, text) to authenticated;
grant execute on function public.resolver_chamado(uuid, text) to authenticated;
grant execute on function public.homologar_chamado(uuid, uuid, public.origem_chamado) to authenticated;
grant execute on function public.reabrir_chamado(uuid, text) to authenticated;
grant execute on function public.salvar_calendario(uuid, uuid, text, text, jsonb, boolean) to authenticated;
grant execute on function public.salvar_feriado(uuid, date, text) to authenticated;
grant execute on function public.remover_feriado(uuid) to authenticated;
grant execute on function public.salvar_politica_sla(uuid, jsonb, jsonb) to authenticated;
grant execute on function public.definir_configuracao_suporte(uuid, numeric) to authenticated;
grant execute on function public.previa_de_vencimentos(uuid, timestamptz) to authenticated;
```

Abaixo de `-- === Bloco M-T4 ===`:

```sql
do $$
declare
  v_n   integer;
  v_tab text;
  c_rpcs constant text[] := array['abrir_chamado','responder_chamado','mudar_status_chamado',
    'escalonar_chamado','atribuir_chamado','pegar_proximo_chamado','mudar_prioridade_chamado',
    'resolver_chamado','homologar_chamado','reabrir_chamado','salvar_calendario','salvar_feriado',
    'remover_feriado','salvar_politica_sla','definir_configuracao_suporte','previa_de_vencimentos'];
  c_internas constant text[] := array['somar_minutos','minutos_entre','snapshot_de_politica',
    'vencimentos_pelo_snapshot','chamado_para_escrita','exigir_gerir_suporte',
    'janelas_de_expediente_validas','passo_da_periodicidade','contrato_em_vigor_em',
    'membro_pode_no_setor','semear_suporte_do_espaco','gatilho_semear_suporte'];
begin
  -- M10. CHAMADOS E INTERACOES: RLS ligada, seladas, select concedido, anon sem nada.
  foreach v_tab in array array['chamados', 'chamado_interacoes'] loop
    select count(*) into v_n from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relname = v_tab and c.relrowsecurity;
    if v_n <> 1 then raise exception '0064 M10: % sem RLS (achei %)', v_tab, v_n; end if;
    if has_table_privilege('authenticated', 'public.' || v_tab, 'INSERT')
       or has_table_privilege('authenticated', 'public.' || v_tab, 'UPDATE')
       or has_table_privilege('authenticated', 'public.' || v_tab, 'DELETE')
       or not has_table_privilege('authenticated', 'public.' || v_tab, 'SELECT')
       or has_table_privilege('anon', 'public.' || v_tab, 'SELECT') then
      raise exception '0064 M10: privilegios de % fora do desenho selado', v_tab;
    end if;
  end loop;

  -- M11. A VIEW E `security_invoker` -- sem isso ela le com o DONO e fura a RLS.
  select count(*) into v_n from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'chamados_com_sla' and c.relkind = 'v'
     and c.reloptions @> array['security_invoker=true'];
  if v_n <> 1 then raise exception '0064 M11: chamados_com_sla ausente ou sem security_invoker (achei %)', v_n; end if;

  -- M13 (lista da T4). TODA security definer DESTA FASE COM search_path = ''.
  --     Ancora: a lista inteira foi ACHADA (senao a checagem passaria vazia).
  select count(*) into v_n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = any (c_rpcs || c_internas);
  if v_n <> array_length(c_rpcs || c_internas, 1) then
    raise exception '0064 M13: esperava % funcoes da T3/T4, achei %', array_length(c_rpcs || c_internas, 1), v_n;
  end if;
  select count(*) into v_n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = any (c_rpcs || c_internas)
     and p.prosecdef and not coalesce(p.proconfig @> array['search_path=""'], false);
  if v_n <> 0 then raise exception '0064 M13: % funcoes security definer sem search_path vazio', v_n; end if;

  -- M14 (lista da T4). NENHUM `not public.posso_no_setor` SEM coalesce -- em `if not`,
  --     `and not` ou `or not` (revisao M5: o `\m` e inicio de palavra).
  select count(*) into v_n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = any (c_rpcs || c_internas)
     and pg_catalog.pg_get_functiondef(p.oid) ~* '\mnot\s+public\.(posso_no_setor|membro_pode_no_setor|contrato_em_vigor_em)';
  if v_n <> 0 then raise exception '0064 M14: % funcoes com checagem de permissao sem coalesce', v_n; end if;
  select count(*) into v_n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'abrir_chamado'
     and pg_catalog.pg_get_functiondef(p.oid) like '%coalesce(public.posso_no_setor%';
  if v_n <> 1 then raise exception '0064 M14: ancora -- abrir_chamado nao tem o coalesce(public.posso_no_setor'; end if;

  -- M15 (lista da T4). AS RPCs: execute SO para authenticated. AS INTERNAS: para ninguem.
  select count(*) into v_n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = any (c_rpcs)
     and ( not has_function_privilege('authenticated', p.oid, 'EXECUTE')
           or has_function_privilege('anon', p.oid, 'EXECUTE')
           or p.proacl is null
           or exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0 and a.privilege_type = 'EXECUTE') );
  if v_n <> 0 then raise exception '0064 M15: % RPCs da T4 com execute fora do desenho', v_n; end if;
  select count(*) into v_n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = any (c_internas)
     and ( has_function_privilege('authenticated', p.oid, 'EXECUTE') or p.proacl is null );
  if v_n <> 0 then raise exception '0064 M15: % auxiliares internas com execute para authenticated', v_n; end if;
end $$;
```

Abaixo de `-- === DOWN-T4 (a T4 escreve aqui) ===` em `0064_down.sql`:

```sql
drop view if exists public.chamados_com_sla;
drop function if exists public.previa_de_vencimentos(uuid, timestamptz);
drop function if exists public.definir_configuracao_suporte(uuid, numeric);
drop function if exists public.salvar_politica_sla(uuid, jsonb, jsonb);
drop function if exists public.remover_feriado(uuid);
drop function if exists public.salvar_feriado(uuid, date, text);
drop function if exists public.salvar_calendario(uuid, uuid, text, text, jsonb, boolean);
drop function if exists public.exigir_gerir_suporte(uuid);
drop function if exists public.reabrir_chamado(uuid, text);
drop function if exists public.homologar_chamado(uuid, uuid, public.origem_chamado);
drop function if exists public.resolver_chamado(uuid, text);
drop function if exists public.mudar_prioridade_chamado(uuid, public.prioridade_chamado, text);
drop function if exists public.pegar_proximo_chamado(uuid);
drop function if exists public.atribuir_chamado(uuid, uuid);
drop function if exists public.escalonar_chamado(uuid, public.nivel_atendimento, text, uuid);
drop function if exists public.mudar_status_chamado(uuid, public.status_chamado, text);
drop function if exists public.responder_chamado(uuid, text, boolean);
drop function if exists public.abrir_chamado(uuid, uuid, jsonb, uuid, uuid, public.origem_chamado, public.prioridade_chamado, text, text, text, boolean, uuid);
drop function if exists public.chamado_para_escrita(uuid, public.permissao_cargo);
drop function if exists public.estado_de_sla(timestamptz, timestamptz, timestamptz, boolean, timestamptz);
drop function if exists public.vencimentos_pelo_snapshot(timestamptz, jsonb, public.prioridade_chamado, integer);
drop function if exists public.snapshot_de_politica(uuid);
drop function if exists public.minutos_entre(timestamptz, timestamptz, public.modo_contagem_sla, uuid);
drop function if exists public.somar_minutos(timestamptz, integer, public.modo_contagem_sla, uuid);
drop table if exists public.chamado_interacoes;
drop function if exists public.status_efetivo_do_chamado(public.chamados);
drop table if exists public.chamados;
```

- [ ] **Step 5: Rodar e ver verde**

```
cd app && npx playwright test --project=unit tests/migration-0064.spec.ts tests/suporte.spec.ts
```
Esperado: **C1–C30b PASS** e o unit da T1 intacto.

- [ ] **Step 6: 🔴 A sonda de falso verde do M14 — obrigatória, as duas saídas coladas**

1. Em `exigir_gerir_suporte`, troque **localmente** a linha `if not coalesce(public.posso_no_setor(p_espaco, null::uuid, 'gerir_suporte'::public.permissao_cargo), false) then` por `if not public.posso_no_setor(p_espaco, null::uuid, 'gerir_suporte'::public.permissao_cargo) then`, rode `migration-0064.spec.ts` e **confirme que a migration ABORTA com `0064 M14`**. Cole a saída.
2. Restaure e confirme o verde. Cole. 🔴 **Se a metade 1 ficar verde, o regex do M14 não afere nada — conserte e refaça.**

- [ ] **Step 7: `cd app && npm run lint && npm run build`; a conferência — DOIS `grep`, saídas coladas**

```
git status --short && git diff --stat
grep -n "status_efetivo_do_chamado" supabase/migrations/0064_suporte.sql
grep -n "if not public\." supabase/migrations/0064_suporte.sql
```
🔴 O primeiro mostra a função **usada** em `responder`, `mudar_status`, `escalonar`, `atribuir`, `mudar_prioridade`, `resolver`, `homologar`, `reabrir`, na continuação de `abrir` e na view. 🔴 O segundo vem **vazio**.

- [ ] **Step 8: Commit**

```bash
git add supabase/migrations/0064_suporte.sql supabase/migrations/rollback/0064_down.sql app/tests/migration-0064.spec.ts
git commit -m "feat(db): migration 0064 parte 2 -- chamados selados com snapshot de SLA, somar_minutos em horas uteis no fuso do calendario provado pela tabela compartilhada, a formula unica de vencimento que preserva a pausa, as dez RPCs do ciclo com status efetivo por decurso, a configuracao por RPC com fuso validado e a view da fila com security_invoker e RLS por escopo setor e proprios (fase Suporte, T4)"
```

**Critério de pronto:** C1–C30b verdes; **M10, M11, M13, M14, M15** no Bloco M-T4; a sonda do M14 com as duas metades coladas; o fuso sondado no Step 1; nenhum `if not public.` no arquivo; build limpo; nada em produção.

---

### Task 5: 🔴 A `0064`, parte 3 — apontamentos, fechamentos, lotes FIFO, a trilha, as RPCs de horas, `cancelar_chamado` e `horas_a_faturar`

🔴 **Modelo: `opus`.** É **dinheiro** (R1, R5): apontamento editado depois de fechado muda margem e fatura, e o saldo FIFO errado cobra hora que o cliente já pagou.

**Files:**
- Modify: `supabase/migrations/0064_suporte.sql` (marcadores `Bloco T5`, `Bloco RLS-T5`, `Bloco GRANTS-T5`, `Bloco M-T5`)
- Modify: `supabase/migrations/rollback/0064_down.sql` (marcador `DOWN-T5`)
- Modify: `app/tests/migration-0064.spec.ts` (casos **C31–C39b**)

**Interfaces:**
- Consumes (T3/T4): `passo_da_periodicidade(text)`, `chamado_para_escrita(uuid, public.permissao_cargo)`, `status_efetivo_do_chamado(public.chamados)`, `chamados`; fábricas `montarCenario`, `contratoVigente` (com `inicioExpr`), `abrir`, `rpc`, `chamado`.
- Produces (nomes exatos para T6–T12):
  - tabelas `public.apontamentos`, `public.contrato_fechamentos_horas`, `public.contrato_saldo_consumos`, `public.contrato_fechamento_eventos`;
  - auxiliar **sem grant**: `periodo_do_contrato(p_contrato uuid, p_data date) returns table(periodo_inicio date, periodo_fim date)`;
  - RPCs: `apontar(p_chamado uuid, p_data date, p_minutos integer, p_descricao text, p_faturavel boolean) returns uuid` · `corrigir_apontamento(p_apontamento uuid, p_data date, p_minutos integer, p_descricao text, p_faturavel boolean) returns void` · `excluir_apontamento(p_apontamento uuid) returns void` · `consumo_de_horas(p_contrato uuid, p_referencia date) returns jsonb` (chaves: `tem_pacote`, `fechado`, `periodo_inicio`, `periodo_fim`, `franquia_horas`, `consumido_horas`, `saldo_disponivel_horas`, `excedente_horas`, `valor_excedente`) · `fechar_periodo_de_horas(p_contrato uuid, p_periodo_inicio date) returns uuid` · `reabrir_fechamento(p_fechamento uuid, p_motivo text) returns void` · `periodos_a_fechar(p_contrato uuid) returns table(periodo_inicio date, periodo_fim date, situacao text)` · `horas_a_faturar(p_espaco uuid) returns jsonb` (chaves: `valor_hora_avulsa`, `excedentes[]`, `atendimentos[]` — D11) · `cancelar_chamado(p_chamado uuid, p_motivo text) returns void`.

> ### 🔴 As quatro regras do dinheiro de hora
>
> 1. **Uma linha por período, para sempre** (§4.14): refechar é **`update` da mesma linha**, e cada fechar/reabrir grava **um evento** com a foto. → **C36**.
> 2. **FIFO com validade** (§7.3): franquia primeiro; depois os lotes **do mais antigo para o mais novo**, só os com `saldo_expira_apos >= periodo_fim` do consumidor; o resto é excedente. O lote consumido fica **rastreado** em `contrato_saldo_consumos`. → **C34**.
> 3. **A validade é o FIM do V-ésimo período seguinte**, lido de `periodo_do_contrato` — é `periodo_fim + V × passo` (§4.14) **sem** o arredondamento de fim de mês (28/02 + 2 meses é 28/04, e o período termina em 30/04). **Nunca inteiro somado a data.**
> 4. **A trava**: apontamento com `fechamento_id` ou `fatura_item_id` **não se corrige nem se exclui** (`55000`); só a reabertura (T5) ou o cancelamento da fatura (T6) destrava. **O fechamento trava TODOS os apontamentos do contrato no período** (faturáveis ou não): o dado fechado é o que a Controladoria lê, e o faturável é só o que o **consumo** soma.

- [ ] **Step 1: Escrever os casos C31–C39b e vê-los falhar**

Acrescentar ao fim de `migration-0064.spec.ts`:

```ts
// ── utilitarios da T5 ───────────────────────────────────────────────────────

/** Contrato mensal com pacote cujo PRIMEIRO periodo comecou no dia 1 de quatro meses atras. */
async function contratoComPacote(
  db: PGlite, c: Cenario, o: { numero: number; franquia: number; teto: number; validade: number | null; valorHora: number },
): Promise<string> {
  return contratoVigente(db, c, {
    numero: o.numero, franquia: o.franquia, teto: o.teto, validade: o.validade, valorHora: o.valorHora,
    inicioExpr: `date_trunc('month', current_date) - interval '4 months'`,
  });
}

/** O inicio do periodo N (1 = o mais antigo) como texto ISO, calculado pelo banco. */
async function inicioDoPeriodo(db: PGlite, n: number): Promise<string> {
  const { rows } = await db.query<{ d: string }>(
    `select (date_trunc('month', current_date) - make_interval(months => $1))::date::text as d`, [5 - n]);
  return rows[0].d;
}

async function apontar(db: PGlite, uid: string, chamadoId: string, dataIso: string, minutos: number, faturavel = true): Promise<string> {
  return rpc<string>(db, uid, `public.apontar($1, $2::date, $3, 'Trabalho no chamado', $4)`, [chamadoId, dataIso, minutos, faturavel]);
}

async function fechar(db: PGlite, uid: string, contrato: string, inicioIso: string): Promise<string> {
  return rpc<string>(db, uid, `public.fechar_periodo_de_horas($1, $2::date)`, [contrato, inicioIso]);
}

type Fechamento = {
  id: string; situacao: string; consumido_horas: string; saldo_anterior_usado_horas: string;
  saldo_gerado_horas: string; saldo_expira_apos: string | null; excedente_horas: string; valor_excedente: string;
};

async function fechamento(db: PGlite, id: string): Promise<Fechamento> {
  const { rows } = await db.query<Fechamento>(
    `select id, situacao::text as situacao, consumido_horas::text as consumido_horas,
            saldo_anterior_usado_horas::text as saldo_anterior_usado_horas,
            saldo_gerado_horas::text as saldo_gerado_horas, saldo_expira_apos::text as saldo_expira_apos,
            excedente_horas::text as excedente_horas, valor_excedente::text as valor_excedente
       from public.contrato_fechamentos_horas where id = $1`, [id]);
  return rows[0];
}

async function consumosDe(db: PGlite, consumidor: string): Promise<Array<{ origem: string; horas: string }>> {
  const { rows } = await db.query<{ origem: string; horas: string }>(
    `select fechamento_origem_id as origem, horas::text as horas
       from public.contrato_saldo_consumos where fechamento_consumidor_id = $1 order by horas`, [consumidor]);
  return rows;
}

// ── C31 / C32 ───────────────────────────────────────────────────────────────
test('C31: apontar fotografa o fator do cargo, recusa data futura e minutos fora da faixa, e herda o nao-faturavel do chamado', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  await db.query(`update public.cargos set fator_consumo_horas = 1.5 where id = (select cargo_id from public.espaco_membros where usuario_id = $1)`, [c.atendenteA]);
  const id = await abrir(db, c, c.atendenteA);
  const tentar = (data: string, minutos: number) => comoUsuario(db, c.atendenteA, () => erroDe(() =>
    db.query(`select public.apontar($1, (${data})::date, $2, 'x', true)`, [id, minutos])));
  expect((await tentar('current_date + 1', 30)).code).toBe('22023');
  expect((await tentar('current_date', 0)).code).toBe('22023');
  expect((await tentar('current_date', 1441)).code).toBe('22023');
  const ap = await rpc<string>(db, c.atendenteA, `public.apontar($1, current_date, 45, 'Diagnostico', true)`, [id]);
  // O fator e FOTO: mudar o cargo depois nao reescreve o apontamento.
  await db.query(`update public.cargos set fator_consumo_horas = 3 where id = (select cargo_id from public.espaco_membros where usuario_id = $1)`, [c.atendenteA]);
  const { rows } = await db.query<{ fator: string; faturavel: boolean }>(
    `select fator_consumo::text as fator, faturavel from public.apontamentos where id = $1`, [ap]);
  expect(rows[0]).toEqual({ fator: '1.50', faturavel: true });
  // Chamado nao faturavel forca o apontamento nao faturavel.
  const cortesia = await abrir(db, c, c.atendenteA, { faturavel: false });
  const ap2 = await rpc<string>(db, c.atendenteA, `public.apontar($1, current_date, 30, 'Cortesia', true)`, [cortesia]);
  const { rows: r2 } = await db.query<{ faturavel: boolean }>(`select faturavel from public.apontamentos where id = $1`, [ap2]);
  expect(r2[0].faturavel).toBe(false);
  // Atendente de OUTRO setor nao aponta no chamado do setor A.
  const e = await comoUsuario(db, c.atendenteB, () => erroDe(() =>
    db.query(`select public.apontar($1, current_date, 30, 'x', true)`, [id])));
  expect(e.code).toBe('42501');
});

test('C32: consumo_de_horas do periodo corrente soma minutos x fator dos faturaveis e projeta o excedente', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  await db.query(`update public.cargos set fator_consumo_horas = 2 where id = (select cargo_id from public.espaco_membros where usuario_id = $1)`, [c.gestor]);
  const contrato = await contratoComPacote(db, c, { numero: 1, franquia: 4, teto: 0, validade: null, valorHora: 150 });
  const id = await abrir(db, c, c.gestor, { contrato, setor: null });
  await apontar(db, c.gestor, id, (await db.query<{ d: string }>(`select current_date::text as d`)).rows[0].d, 150);
  await apontar(db, c.gestor, id, (await db.query<{ d: string }>(`select current_date::text as d`)).rows[0].d, 60, false);
  const r = await rpc<Record<string, unknown>>(db, c.gestor, `public.consumo_de_horas($1, current_date)`, [contrato]);
  // 150 min x fator 2 = 5h; o nao faturavel nao entra. Franquia 4 -> excedente projetado 1h.
  expect(r).toMatchObject({ tem_pacote: true, fechado: false, franquia_horas: 4, consumido_horas: 5, saldo_disponivel_horas: 0, excedente_horas: 1, valor_excedente: 150 });
  // Ancora: contrato sem pacote responde `tem_pacote: false`, sem inventar zero.
  const sem = await contratoVigente(db, c, { numero: 2 });
  expect(await rpc(db, c.gestor, `public.consumo_de_horas($1, current_date)`, [sem])).toEqual({ tem_pacote: false });
});

// ── C33 ─────────────────────────────────────────────────────────────────────
test('C33: fechar recusa periodo que nao terminou e periodo pulado; o fechado TRAVA corrigir, excluir e apontar dentro dele', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const contrato = await contratoComPacote(db, c, { numero: 1, franquia: 10, teto: 0, validade: null, valorHora: 150 });
  const id = await abrir(db, c, c.gestor, { contrato, setor: null });
  const p1 = await inicioDoPeriodo(db, 1);
  const p2 = await inicioDoPeriodo(db, 2);
  const corrente = await inicioDoPeriodo(db, 5);
  const ap = await apontar(db, c.gestor, id, p1, 120);
  const tentarFechar = (inicio: string) => comoUsuario(db, c.gestor, () => erroDe(() =>
    db.query(`select public.fechar_periodo_de_horas($1, $2::date)`, [contrato, inicio])));
  expect((await tentarFechar(corrente)).code).toBe('22023');
  expect((await tentarFechar(p2)).code).toBe('22023');
  const f1 = await fechar(db, c.gestor, contrato, p1);
  const { rows } = await db.query<{ f: string }>(`select fechamento_id as f from public.apontamentos where id = $1`, [ap]);
  expect(rows[0].f).toBe(f1);
  const corrigir = await comoUsuario(db, c.gestor, () => erroDe(() =>
    db.query(`select public.corrigir_apontamento($1, $2::date, 90, 'x', true)`, [ap, p1])));
  expect(corrigir.code).toBe('55000');
  const excluir = await comoUsuario(db, c.gestor, () => erroDe(() => db.query(`select public.excluir_apontamento($1)`, [ap])));
  expect(excluir.code).toBe('55000');
  const dentro = await comoUsuario(db, c.gestor, () => erroDe(() =>
    db.query(`select public.apontar($1, $2::date, 30, 'x', true)`, [id, p1])));
  expect(dentro.code).toBe('22023');
  // Ancora: apontar no periodo seguinte ao fechado passa.
  await apontar(db, c.gestor, id, p2, 30);
  expect((await tentarFechar(p1)).code).toBe('22023'); // e fechar de novo o fechado recusa
});

test('C33b: so quem apontou corrige ou exclui -- o colega leva 42501 e o valor nao muda; o autor corrige', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const id = await abrir(db, c, c.atendenteA);
  const ap = await rpc<string>(db, c.atendenteA, `public.apontar($1, current_date, 30, 'Visita', true)`, [id]);
  const corrigir = await comoUsuario(db, c.gestor, () => erroDe(() =>
    db.query(`select public.corrigir_apontamento($1, current_date, 300, 'x', true)`, [ap])));
  expect(corrigir.code).toBe('42501');
  const excluir = await comoUsuario(db, c.gestor, () => erroDe(() => db.query(`select public.excluir_apontamento($1)`, [ap])));
  expect(excluir.code).toBe('42501');
  const minutos = async () => (await db.query<{ m: number }>(`select minutos as m from public.apontamentos where id = $1`, [ap])).rows[0].m;
  expect(await minutos()).toBe(30);
  // Ancora positiva: o AUTOR corrige.
  await rpc(db, c.atendenteA, `public.corrigir_apontamento($1, current_date, 45, 'Visita longa', true)`, [ap]);
  expect(await minutos()).toBe(45);
});

// ── C34 / C35 ───────────────────────────────────────────────────────────────
test('C34: FIFO com DOIS lotes e expiracao -- o mais antigo sai primeiro, e o expirado nao e usado', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  // Franquia 10, teto 50% (lote de ate 5h), validade 2 periodos.
  const contrato = await contratoComPacote(db, c, { numero: 1, franquia: 10, teto: 50, validade: 2, valorHora: 150 });
  const id = await abrir(db, c, c.gestor, { contrato, setor: null });
  const p = [await inicioDoPeriodo(db, 1), await inicioDoPeriodo(db, 2), await inicioDoPeriodo(db, 3), await inicioDoPeriodo(db, 4)];
  await apontar(db, c.gestor, id, p[0], 120);   // P1: 2h  -> gera min(8, 5) = 5h
  await apontar(db, c.gestor, id, p[1], 60);    // P2: 1h  -> gera min(9, 5) = 5h
  await apontar(db, c.gestor, id, p[2], 720);   // P3: 12h -> 2h alem da franquia
  await apontar(db, c.gestor, id, p[3], 1200);  // P4: 20h -> 10h alem da franquia
  const f = [] as string[];
  for (const inicio of p) f.push(await fechar(db, c.gestor, contrato, inicio));

  // P3: os 2h saem do lote de P1 (o MAIS ANTIGO), nao do de P2.
  expect(await consumosDe(db, f[2])).toEqual([{ origem: f[0], horas: '2.00' }]);
  expect((await fechamento(db, f[2])).excedente_horas).toBe('0.00');
  // P4: o lote de P1 EXPIROU no fim de P3 (sobravam 3h, que nao sao usadas); o de P2 da 5h.
  expect(await consumosDe(db, f[3])).toEqual([{ origem: f[1], horas: '5.00' }]);
  expect(await fechamento(db, f[3])).toMatchObject({ saldo_anterior_usado_horas: '5.00', excedente_horas: '5.00', valor_excedente: '750.00' });
  // A validade e o FIM do segundo periodo seguinte: o lote de P1 vence no fim de P3.
  const { rows } = await db.query<{ ok: boolean }>(
    `select (select saldo_expira_apos from public.contrato_fechamentos_horas where id = $1)
          = ((date_trunc('month', current_date) - interval '1 month')::date - 1) as ok`, [f[0]]);
  expect(rows[0].ok).toBe(true);
});

test('C35: teto ZERO nunca gera saldo -- o excedente do periodo seguinte nao tem lote', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const contrato = await contratoComPacote(db, c, { numero: 1, franquia: 10, teto: 0, validade: null, valorHora: 100 });
  const id = await abrir(db, c, c.gestor, { contrato, setor: null });
  const [p1, p2] = [await inicioDoPeriodo(db, 1), await inicioDoPeriodo(db, 2)];
  await apontar(db, c.gestor, id, p1, 120);
  await apontar(db, c.gestor, id, p2, 720);
  const f1 = await fechar(db, c.gestor, contrato, p1);
  const f2 = await fechar(db, c.gestor, contrato, p2);
  expect(await fechamento(db, f1)).toMatchObject({ saldo_gerado_horas: '0.00', saldo_expira_apos: null });
  expect(await fechamento(db, f2)).toMatchObject({ saldo_anterior_usado_horas: '0.00', excedente_horas: '2.00', valor_excedente: '200.00' });
  expect(await consumosDe(db, f2)).toEqual([]);
});

// ── C36 / C37 ───────────────────────────────────────────────────────────────
test('C36: reabrir e REFECHAR o mesmo periodo -- UMA linha, TRES eventos, a correcao entra no numero', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const contrato = await contratoComPacote(db, c, { numero: 1, franquia: 10, teto: 0, validade: null, valorHora: 150 });
  const id = await abrir(db, c, c.gestor, { contrato, setor: null });
  const p1 = await inicioDoPeriodo(db, 1);
  const ap = await apontar(db, c.gestor, id, p1, 120);
  const f1 = await fechar(db, c.gestor, contrato, p1);
  const semMotivo = await comoUsuario(db, c.gestor, () => erroDe(() => db.query(`select public.reabrir_fechamento($1, ' ')`, [f1])));
  expect(semMotivo.code).toBe('22023');
  await rpc(db, c.gestor, `public.reabrir_fechamento($1, 'apontamento lancado a menor')`, [f1]);
  expect((await fechamento(db, f1)).situacao).toBe('reaberto');
  await rpc(db, c.gestor, `public.corrigir_apontamento($1, $2::date, 180, 'Corrigido', true)`, [ap, p1]);
  const refechado = await fechar(db, c.gestor, contrato, p1);
  expect(refechado).toBe(f1);
  expect(await fechamento(db, f1)).toMatchObject({ situacao: 'fechado', consumido_horas: '3.00' });
  const { rows: linhas } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.contrato_fechamentos_horas where contrato_id = $1`, [contrato]);
  expect(linhas[0].n).toBe(1);
  const { rows: ev } = await db.query<{ evento: string; motivo: string | null; consumido: string }>(
    `select evento::text as evento, motivo, foto->>'consumido_horas' as consumido
       from public.contrato_fechamento_eventos where fechamento_id = $1 order by criado_em, id`, [f1]);
  expect(ev.map((e) => e.evento)).toEqual(['fechado', 'reaberto', 'fechado']);
  expect(ev[1].motivo).toBe('apontamento lancado a menor');
  expect(ev[1].consumido).toBe('2.00'); // a foto de ANTES da reabertura
});

test('C37: reabrir exige gerir_suporte E gerir_contratos, e recusa quando ha periodo POSTERIOR fechado', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const soContratos = await usuarioComCargo(db, c.espaco, 'So contratos', 'tudo', 'lancar,gerir_contratos,atender_chamados', null);
  //  A OUTRA perna do AND (revisao M9): gerir_suporte sem gerir_contratos tambem nao reabre.
  const soSuporte = await usuarioComCargo(db, c.espaco, 'So suporte', 'tudo', 'lancar,gerir_suporte,atender_chamados', null);
  const contrato = await contratoComPacote(db, c, { numero: 1, franquia: 10, teto: 0, validade: null, valorHora: 150 });
  const id = await abrir(db, c, c.gestor, { contrato, setor: null });
  const [p1, p2] = [await inicioDoPeriodo(db, 1), await inicioDoPeriodo(db, 2)];
  await apontar(db, c.gestor, id, p1, 60);
  await apontar(db, c.gestor, id, p2, 60);
  const f1 = await fechar(db, c.gestor, contrato, p1);
  const f2 = await fechar(db, c.gestor, contrato, p2);
  const reabrir = (uid: string, f: string) => comoUsuario(db, uid, () => erroDe(() =>
    db.query(`select public.reabrir_fechamento($1, 'motivo')`, [f])));
  expect((await reabrir(soContratos, f2)).code).toBe('42501');
  expect((await reabrir(soSuporte, f2)).code).toBe('42501');
  expect((await reabrir(c.gestor, f1)).code).toBe('55000');
  await rpc(db, c.gestor, `public.reabrir_fechamento($1, 'motivo')`, [f2]);
  await rpc(db, c.gestor, `public.reabrir_fechamento($1, 'motivo')`, [f1]);
  expect((await fechamento(db, f1)).situacao).toBe('reaberto');
});

test('C37b: periodos_a_fechar lista os terminados nao fechados, em ordem -- fechar tira, reabrir devolve como reaberto; sem pacote nao lista; de fora da empresa, 42501', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const contrato = await contratoComPacote(db, c, { numero: 1, franquia: 10, teto: 0, validade: null, valorHora: 150 });
  const p = [await inicioDoPeriodo(db, 1), await inicioDoPeriodo(db, 2), await inicioDoPeriodo(db, 3), await inicioDoPeriodo(db, 4)];
  const lista = async (ct: string) => (await comoUsuario(db, c.gestor, () =>
    db.query<{ i: string; situacao: string }>(`select periodo_inicio::text as i, situacao from public.periodos_a_fechar($1)`, [ct]))).rows;

  //  Os QUATRO terminados, na ordem; o corrente (o quinto) fica fora.
  expect(await lista(contrato)).toEqual(p.map((i) => ({ i, situacao: 'aberto' })));
  const f1 = await fechar(db, c.gestor, contrato, p[0]);
  expect((await lista(contrato)).map((r) => r.i)).toEqual(p.slice(1));
  await rpc(db, c.gestor, `public.reabrir_fechamento($1, 'conferir as horas')`, [f1]);
  const depois = await lista(contrato);
  expect(depois).toHaveLength(4);
  expect(depois[0]).toEqual({ i: p[0], situacao: 'reaberto' });

  const semPacote = await contratoVigente(db, c, { numero: 2 });
  expect(await lista(semPacote)).toEqual([]);
  const { dono: estranho } = await novoEspacoComDono(db, 'Outra empresa');
  const fora = await comoUsuario(db, estranho, () => erroDe(() =>
    db.query(`select * from public.periodos_a_fechar($1)`, [contrato])));
  expect(fora.code).toBe('42501');
});

// ── C38 / C39 ───────────────────────────────────────────────────────────────
test('C38: cancelar_chamado exige gerir_suporte e e recusado com apontamento travado', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const contrato = await contratoComPacote(db, c, { numero: 1, franquia: 10, teto: 0, validade: null, valorHora: 150 });
  const travado = await abrir(db, c, c.gestor, { contrato, setor: null });
  await apontar(db, c.gestor, travado, await inicioDoPeriodo(db, 1), 60);
  await fechar(db, c.gestor, contrato, await inicioDoPeriodo(db, 1));
  const livre = await abrir(db, c, c.atendenteA);
  const cancelar = (uid: string, ch: string) => comoUsuario(db, uid, () => erroDe(() =>
    db.query(`select public.cancelar_chamado($1, 'duplicado')`, [ch])));
  expect((await cancelar(c.atendenteA, livre)).code).toBe('42501');
  expect((await cancelar(c.gestor, travado)).code).toBe('55000');
  await rpc(db, c.gestor, `public.cancelar_chamado($1, 'duplicado')`, [livre]);
  const ch = await chamado(db, livre);
  expect([ch.status, ch.encerrado_em !== null]).toEqual(['cancelado', true]);
});

test('C39: apontamentos -- o autor le sempre; o atendente de outro setor nao le; o do setor le', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const id = await abrir(db, c, c.proprio, { setor: c.setorA });
  const ap = await rpc<string>(db, c.proprio, `public.apontar($1, current_date, 30, 'Visita', true)`, [id]);
  const le = async (uid: string) => (await comoUsuario(db, uid, () =>
    db.query(`select 1 from public.apontamentos where id = $1`, [ap]))).rows.length;
  expect(await le(c.proprio)).toBe(1);
  expect(await le(c.atendenteA)).toBe(1);
  expect(await le(c.atendenteB)).toBe(0);
  // Tabela SELADA: insert direto e 42501 mesmo para o autor.
  const e = await comoUsuario(db, c.proprio, () => erroDe(() => db.query(
    `insert into public.apontamentos (espaco_id, usuario_id, data_trabalho, minutos, descricao, chamado_id, faturavel, fator_consumo)
     values ($1, $2, current_date, 10, 'x', $3, true, 1)`, [c.espaco, c.proprio, id])));
  expect(e.code).toBe('42501');
});

test('C39b: horas_a_faturar lista o excedente fechado e o atendimento sem contrato -- e exige faturar', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const contrato = await contratoComPacote(db, c, { numero: 1, franquia: 1, teto: 0, validade: null, valorHora: 150 });
  const comContrato = await abrir(db, c, c.gestor, { contrato, setor: null });
  await apontar(db, c.gestor, comContrato, await inicioDoPeriodo(db, 1), 120);
  const f1 = await fechar(db, c.gestor, contrato, await inicioDoPeriodo(db, 1));
  const avulso = await abrir(db, c, c.gestor, { cliente: c.cliente2 });
  const a1 = await apontar(db, c.gestor, avulso, (await db.query<{ d: string }>(`select current_date::text as d`)).rows[0].d, 90);
  const r = await rpc<{ excedentes: Array<{ fechamento_id: string; valor_excedente: number }>; atendimentos: Array<{ chamado_id: string; minutos: number; apontamento_ids: string[] }> }>(
    db, c.gestor, `public.horas_a_faturar($1)`, [c.espaco]);
  expect(r.excedentes).toEqual([expect.objectContaining({ fechamento_id: f1, valor_excedente: 150 })]);
  expect(r.atendimentos).toEqual([expect.objectContaining({ chamado_id: avulso, minutos: 90, apontamento_ids: [a1] })]);
  const e = await comoUsuario(db, c.atendenteA, () => erroDe(() => db.query(`select public.horas_a_faturar($1)`, [c.espaco])));
  expect(e.code).toBe('42501');
});
```

```
cd app && npx playwright test --project=unit tests/migration-0064.spec.ts
```
Esperado: **C1–C30b PASS, C31–C39b FAIL** (`42883`). Cole o vermelho.

- [ ] **Step 2: Escrever o Bloco T5 no marcador**

Abaixo de `-- === Bloco T5: apontamentos e horas -- ESCRITO NA T5. NAO REMOVER. ===`:

```sql
--  `contrato_fechamentos_horas` (4.14). SELADA. UMA LINHA POR PERIODO, PARA
-- SEMPRE: refechar e UPDATE da mesma linha (a unicidade abaixo).
create table if not exists public.contrato_fechamentos_horas (
  id                         uuid          primary key default gen_random_uuid(),
  espaco_id                  uuid          not null references public.espacos (id) on delete cascade,
  contrato_id                uuid          not null,
  periodo_inicio             date          not null,
  periodo_fim                date          not null,
  situacao                   public.evento_fechamento not null,
  franquia_horas             numeric(8,2)  not null check (franquia_horas > 0),
  consumido_horas            numeric(8,2)  not null check (consumido_horas >= 0),
  saldo_anterior_usado_horas numeric(8,2)  not null default 0 check (saldo_anterior_usado_horas >= 0),
  saldo_gerado_horas         numeric(8,2)  not null default 0 check (saldo_gerado_horas >= 0),
  saldo_expira_apos          date,
  excedente_horas            numeric(8,2)  not null default 0 check (excedente_horas >= 0),
  valor_hora_excedente       numeric(12,2) not null check (valor_hora_excedente >= 0),
  valor_excedente            numeric(14,2) not null default 0 check (valor_excedente >= 0),
  fatura_item_id             uuid          references public.fatura_itens (id),
  fechado_em                 timestamptz   not null default now(),
  fechado_por                uuid          references auth.users (id) on delete set null,
  constraint fechamentos_periodo_coerente check (periodo_fim >= periodo_inicio),
  constraint fechamentos_saldo_tem_validade check ((saldo_gerado_horas > 0) = (saldo_expira_apos is not null)),
  constraint uq_fechamento_por_periodo unique (contrato_id, periodo_inicio)
);
create unique index if not exists uq_fechamentos_espaco_id on public.contrato_fechamentos_horas (espaco_id, id);
create index if not exists idx_fechamentos_a_faturar on public.contrato_fechamentos_horas (espaco_id)
  where situacao = 'fechado' and valor_excedente > 0 and fatura_item_id is null;

--  `apontamentos` (4.13). SELADA. UM alvo (chamado OU projeto) e UMA trava.
--  `usuario_id` SEM FK para auth.users, DE PROPOSITO (D10 do plano): `not null`
-- com `set null` e impossivel e `cascade` apagaria hora trabalhada.
--  SEM coluna de custo: custo e leitura derivada na Controladoria.
create table if not exists public.apontamentos (
  id             uuid         primary key default gen_random_uuid(),
  espaco_id      uuid         not null references public.espacos (id) on delete cascade,
  usuario_id     uuid         not null,
  data_trabalho  date         not null,
  minutos        integer      not null check (minutos between 1 and 1440),
  descricao      text         not null check (length(btrim(descricao)) > 0),
  chamado_id     uuid,
  projeto_id     uuid,
  faturavel      boolean      not null,
  fator_consumo  numeric(4,2) not null check (fator_consumo between 0.1 and 10),
  fechamento_id  uuid,
  fatura_item_id uuid         references public.fatura_itens (id),
  criado_em      timestamptz  not null default now(),
  criado_por     uuid         references auth.users (id) on delete set null,
  alterado_em    timestamptz,
  constraint apontamentos_um_alvo check (num_nonnulls(chamado_id, projeto_id) = 1),
  constraint apontamentos_uma_trava check (num_nonnulls(fechamento_id, fatura_item_id) <= 1)
);
create index if not exists idx_apontamentos_chamado on public.apontamentos (chamado_id);
create index if not exists idx_apontamentos_pessoa  on public.apontamentos (espaco_id, usuario_id, data_trabalho);
create index if not exists idx_apontamentos_a_faturar on public.apontamentos (chamado_id)
  where faturavel and fechamento_id is null and fatura_item_id is null;

--  `contrato_saldo_consumos` (4.15): O LOTE FIFO, RASTREAVEL. `espaco_id`
-- acrescentado (D9 do plano) para RLS e FK composta.
create table if not exists public.contrato_saldo_consumos (
  espaco_id                uuid         not null references public.espacos (id) on delete cascade,
  fechamento_consumidor_id uuid         not null,
  fechamento_origem_id     uuid         not null,
  horas                    numeric(8,2) not null check (horas > 0),
  primary key (fechamento_consumidor_id, fechamento_origem_id)
);

--  `contrato_fechamento_eventos` (4.15): APPEND-ONLY E SELADA. A trilha que o
-- refechamento por update nao pode perder.
create table if not exists public.contrato_fechamento_eventos (
  id            uuid        primary key default gen_random_uuid(),
  espaco_id     uuid        not null references public.espacos (id) on delete cascade,
  fechamento_id uuid        not null,
  evento        public.evento_fechamento not null,
  foto          jsonb       not null,
  motivo        text,
  autor_id      uuid        references auth.users (id) on delete set null,
  criado_em     timestamptz not null default clock_timestamp(),
  constraint fechamento_eventos_motivo check (evento <> 'reaberto' or length(btrim(coalesce(motivo, ''))) > 0)
);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'fk_fechamento_contrato') then
    alter table public.contrato_fechamentos_horas add constraint fk_fechamento_contrato
      foreign key (espaco_id, contrato_id) references public.contratos (espaco_id, id) on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_apontamento_chamado') then
    alter table public.apontamentos add constraint fk_apontamento_chamado
      foreign key (espaco_id, chamado_id) references public.chamados (espaco_id, id) on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_apontamento_projeto') then
    alter table public.apontamentos add constraint fk_apontamento_projeto
      foreign key (espaco_id, projeto_id) references public.projetos (espaco_id, id) on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_apontamento_fechamento') then
    alter table public.apontamentos add constraint fk_apontamento_fechamento
      foreign key (espaco_id, fechamento_id) references public.contrato_fechamentos_horas (espaco_id, id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_consumo_consumidor') then
    alter table public.contrato_saldo_consumos add constraint fk_consumo_consumidor
      foreign key (espaco_id, fechamento_consumidor_id) references public.contrato_fechamentos_horas (espaco_id, id) on delete cascade;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_consumo_origem') then
    alter table public.contrato_saldo_consumos add constraint fk_consumo_origem
      foreign key (espaco_id, fechamento_origem_id) references public.contrato_fechamentos_horas (espaco_id, id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_evento_fechamento') then
    alter table public.contrato_fechamento_eventos add constraint fk_evento_fechamento
      foreign key (espaco_id, fechamento_id) references public.contrato_fechamentos_horas (espaco_id, id) on delete cascade;
  end if;
end $$;

--  O PERIODO QUE CONTEM UMA DATA. Os periodos se alinham a `data_inicio` do
-- contrato e andam pelo PASSO da periodicidade (intervalo, nunca inteiro).
-- Sem periodicidade recorrente, ou data antes do inicio: NENHUMA linha.
create or replace function public.periodo_do_contrato(p_contrato uuid, p_data date)
returns table (periodo_inicio date, periodo_fim date)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ini   date;
  v_passo interval;
  v_k     integer := 0;
begin
  if p_contrato is null or p_data is null then
    return;
  end if;
  select ct.data_inicio, public.passo_da_periodicidade(ct.periodicidade)
    into v_ini, v_passo
    from public.contratos ct where ct.id = p_contrato;
  if v_passo is null or p_data < v_ini then
    return;
  end if;
  while (v_ini + (v_k + 1) * v_passo)::date <= p_data loop
    v_k := v_k + 1;
    if v_k > 1200 then
      raise exception '0064: periodo alem de 1200 passos' using errcode = '22023';
    end if;
  end loop;
  periodo_inicio := (v_ini + v_k * v_passo)::date;
  periodo_fim    := (v_ini + (v_k + 1) * v_passo)::date - 1;
  return next;
end $$;

--  `apontar` (7.1).
create or replace function public.apontar(
  p_chamado uuid, p_data date, p_minutos integer, p_descricao text, p_faturavel boolean)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_data     constant text := U&'informe a data do trabalho';
  c_futura       constant text := U&'n\00E3o se aponta trabalho em data futura';
  c_minutos      constant text := U&'os minutos ficam entre 1 e 1440';
  c_sem_desc     constant text := U&'o apontamento precisa de descri\00E7\00E3o';
  c_sem_fat      constant text := U&'diga se o apontamento \00E9 fatur\00E1vel';
  c_cancelado    constant text := U&'n\00E3o se aponta em chamado cancelado';
  c_tarde        constant text := U&'este chamado est\00E1 encerrado h\00E1 mais tempo do que o prazo para apontar';
  c_fechado_ini  constant text := U&'a data cai num per\00EDodo j\00E1 fechado do contrato (at\00E9 ';
  v_uid    uuid := (select auth.uid());
  v_ch     public.chamados%rowtype;
  v_dias   integer;
  v_marco  timestamptz;
  v_ultimo date;
  v_fator  numeric(4,2);
  v_id     uuid;
  v_msg    text;
begin
  v_ch := public.chamado_para_escrita(p_chamado, 'atender_chamados'::public.permissao_cargo);
  if p_data is null then
    raise exception '%', c_sem_data using errcode = '22023';
  end if;
  if p_data > current_date then
    raise exception '%', c_futura using errcode = '22023';
  end if;
  if p_minutos is null or p_minutos not between 1 and 1440 then
    raise exception '%', c_minutos using errcode = '22023';
  end if;
  if coalesce(pg_catalog.btrim(p_descricao), '') = '' then
    raise exception '%', c_sem_desc using errcode = '22023';
  end if;
  if p_faturavel is null then
    raise exception '%', c_sem_fat using errcode = '22023';
  end if;
  if v_ch.status = 'cancelado' then
    raise exception '%', c_cancelado using errcode = '55000';
  end if;
  --  Apontar em chamado recem-resolvido e legitimo (7.1): o limite e o MARCO de
  -- encerramento (homologacao, ou resolucao + dias) mais `dias_para_encerrar`.
  v_dias  := (v_ch.sla_snapshot ->> 'dias_para_encerrar')::integer;
  v_marco := case v_ch.status
               when 'encerrado' then v_ch.encerrado_em
               when 'resolvido' then v_ch.resolvido_em + pg_catalog.make_interval(days => v_dias)
             end;
  if v_marco is not null and pg_catalog.now() > v_marco + pg_catalog.make_interval(days => v_dias) then
    raise exception '%', c_tarde using errcode = '55000';
  end if;
  if v_ch.contrato_id is not null then
    --  A TRAVA DO CONTRATO VEM ANTES DA LEITURA DO PERIODO (auditoria, alta 1).
    -- `fechar_periodo_de_horas` trava a MESMA linha com lock exclusivo antes de
    -- somar e marcar; com o compartilhado aqui, o apontamento espera o
    -- fechamento terminar e so entao le o periodo -- nunca fica fora da soma
    -- nem destravado dentro de um periodo que acabou de fechar. Asercao M21.
    perform 1 from public.contratos ct where ct.id = v_ch.contrato_id for share;
    select max(f.periodo_fim) into v_ultimo from public.contrato_fechamentos_horas f
     where f.contrato_id = v_ch.contrato_id and f.situacao = 'fechado';
    if v_ultimo is not null and p_data <= v_ultimo then
      v_msg := c_fechado_ini || pg_catalog.to_char(v_ultimo, 'DD/MM/YYYY') || ')';
      raise exception '%', v_msg using errcode = '22023';
    end if;
  end if;
  --  O FATOR E FOTO do cargo ATUAL de quem aponta (7.1). Membro sem cargo = 1.
  select coalesce(c.fator_consumo_horas, 1) into v_fator
    from public.espaco_membros m
    left join public.cargos c on c.id = m.cargo_id and c.espaco_id = m.espaco_id
   where m.espaco_id = v_ch.espaco_id and m.usuario_id = v_uid;

  insert into public.apontamentos
    (espaco_id, usuario_id, data_trabalho, minutos, descricao, chamado_id, faturavel, fator_consumo, criado_por)
  values
    (v_ch.espaco_id, v_uid, p_data, p_minutos, pg_catalog.btrim(p_descricao), v_ch.id,
     --  Chamado nao faturavel FORCA o apontamento nao faturavel (7.1).
     p_faturavel and v_ch.faturavel, coalesce(v_fator, 1), v_uid)
  returning id into v_id;
  return v_id;
end $$;

--  A PORTA COMUM DE CORRIGIR E EXCLUIR: so QUEM APONTOU, e so DESTRAVADO.
create or replace function public.apontamento_para_escrita(p_apontamento uuid)
returns public.apontamentos
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_sessao constant text := U&'sess\00E3o ausente';
  c_sem_id     constant text := U&'informe o apontamento';
  c_sem_ap     constant text := U&'apontamento n\00E3o encontrado';
  c_so_autor   constant text := U&'s\00F3 quem apontou corrige ou exclui o apontamento';
  c_travado    constant text :=
    U&'este apontamento est\00E1 travado por fechamento de per\00EDodo ou por fatura -- reabra o per\00EDodo ou cancele a fatura antes';
  v_uid uuid := (select auth.uid());
  v_ap  public.apontamentos%rowtype;
begin
  if v_uid is null then
    raise exception '%', c_sem_sessao using errcode = '28000';
  end if;
  if p_apontamento is null then
    raise exception '%', c_sem_id using errcode = '22023';
  end if;
  --  A TRAVA DO CONTRATO ANTES DA LINHA DO APONTAMENTO (auditoria, alta 1):
  -- `fechar_periodo_de_horas` trava o contrato com lock exclusivo e so depois
  -- soma e marca; sem esta espera, uma exclusao ou correcao simultanea mudaria
  -- o que o fechamento acabou de somar. Asercao M21.
  perform 1
    from public.contratos ct
    join public.chamados ch on ch.contrato_id = ct.id
    join public.apontamentos a on a.chamado_id = ch.id
   where a.id = p_apontamento
     for share of ct;
  select * into v_ap from public.apontamentos a where a.id = p_apontamento for update;
  if not found then
    raise exception '%', c_sem_ap using errcode = 'P0002';
  end if;
  if v_ap.usuario_id <> v_uid
     or not exists (select 1 from public.espaco_membros m
                     where m.espaco_id = v_ap.espaco_id and m.usuario_id = v_uid and m.ativo) then
    raise exception '%', c_so_autor using errcode = '42501';
  end if;
  if v_ap.fechamento_id is not null or v_ap.fatura_item_id is not null then
    raise exception '%', c_travado using errcode = '55000';
  end if;
  return v_ap;
end $$;

create or replace function public.corrigir_apontamento(
  p_apontamento uuid, p_data date, p_minutos integer, p_descricao text, p_faturavel boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_data    constant text := U&'informe a data do trabalho';
  c_futura      constant text := U&'n\00E3o se aponta trabalho em data futura';
  c_minutos     constant text := U&'os minutos ficam entre 1 e 1440';
  c_sem_desc    constant text := U&'o apontamento precisa de descri\00E7\00E3o';
  c_sem_fat     constant text := U&'diga se o apontamento \00E9 fatur\00E1vel';
  c_fechado_ini constant text := U&'a data cai num per\00EDodo j\00E1 fechado do contrato (at\00E9 ';
  v_ap     public.apontamentos%rowtype;
  v_ch     public.chamados%rowtype;
  v_ultimo date;
  v_msg    text;
begin
  v_ap := public.apontamento_para_escrita(p_apontamento);
  if p_data is null then
    raise exception '%', c_sem_data using errcode = '22023';
  end if;
  if p_data > current_date then
    raise exception '%', c_futura using errcode = '22023';
  end if;
  if p_minutos is null or p_minutos not between 1 and 1440 then
    raise exception '%', c_minutos using errcode = '22023';
  end if;
  if coalesce(pg_catalog.btrim(p_descricao), '') = '' then
    raise exception '%', c_sem_desc using errcode = '22023';
  end if;
  if p_faturavel is null then
    raise exception '%', c_sem_fat using errcode = '22023';
  end if;
  if v_ap.chamado_id is not null then
    select * into v_ch from public.chamados ch where ch.id = v_ap.chamado_id;
    if v_ch.contrato_id is not null then
      --  A mesma trava de `apontar` (M21), antes da leitura do periodo.
      perform 1 from public.contratos ct where ct.id = v_ch.contrato_id for share;
      select max(f.periodo_fim) into v_ultimo from public.contrato_fechamentos_horas f
       where f.contrato_id = v_ch.contrato_id and f.situacao = 'fechado';
      if v_ultimo is not null and p_data <= v_ultimo then
        v_msg := c_fechado_ini || pg_catalog.to_char(v_ultimo, 'DD/MM/YYYY') || ')';
        raise exception '%', v_msg using errcode = '22023';
      end if;
    end if;
  end if;
  update public.apontamentos a
     set data_trabalho = p_data, minutos = p_minutos, descricao = pg_catalog.btrim(p_descricao),
         faturavel = p_faturavel and coalesce(v_ch.faturavel, true),
         alterado_em = pg_catalog.now()
   where a.id = v_ap.id;
end $$;

create or replace function public.excluir_apontamento(p_apontamento uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ap public.apontamentos%rowtype;
begin
  v_ap := public.apontamento_para_escrita(p_apontamento);
  delete from public.apontamentos a where a.id = v_ap.id;
end $$;

--  `consumo_de_horas` (7.2): a barra do Movidesk. Periodo fechado devolve a
-- FOTO; aberto devolve a PROJECAO (mesma ordem de 7.3). Todo membro que le o
-- contrato le a barra; os totais nao dependem do escopo de quem olha.
create or replace function public.consumo_de_horas(p_contrato uuid, p_referencia date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c_sem_args     constant text := U&'informe o contrato e a data de refer\00EAncia';
  c_sem_contrato constant text := U&'contrato n\00E3o encontrado';
  c_sem_vinculo  constant text := U&'voc\00EA n\00E3o participa desta empresa';
  v_ct        public.contratos%rowtype;
  v_per       record;
  v_fech      public.contrato_fechamentos_horas%rowtype;
  v_consumido numeric;
  v_saldo     numeric;
  v_exc       numeric;
begin
  if p_contrato is null or p_referencia is null then
    raise exception '%', c_sem_args using errcode = '22023';
  end if;
  select * into v_ct from public.contratos ct where ct.id = p_contrato;
  if not found then
    raise exception '%', c_sem_contrato using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.espaco_membros m
                  where m.espaco_id = v_ct.espaco_id and m.usuario_id = (select auth.uid()) and m.ativo) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;
  if v_ct.horas_franquia_periodo is null then
    return pg_catalog.jsonb_build_object('tem_pacote', false);
  end if;
  select * into v_per from public.periodo_do_contrato(p_contrato, p_referencia);
  if v_per.periodo_inicio is null then
    return pg_catalog.jsonb_build_object('tem_pacote', true, 'fechado', false, 'periodo_inicio', null);
  end if;

  select * into v_fech from public.contrato_fechamentos_horas f
   where f.contrato_id = p_contrato and f.periodo_inicio = v_per.periodo_inicio and f.situacao = 'fechado';
  if found then
    return pg_catalog.jsonb_build_object(
      'tem_pacote', true, 'fechado', true,
      'periodo_inicio', v_per.periodo_inicio, 'periodo_fim', v_per.periodo_fim,
      'franquia_horas', v_fech.franquia_horas, 'consumido_horas', v_fech.consumido_horas,
      'saldo_disponivel_horas', v_fech.saldo_anterior_usado_horas,
      'excedente_horas', v_fech.excedente_horas, 'valor_excedente', v_fech.valor_excedente);
  end if;

  select coalesce(round(sum(a.minutos * a.fator_consumo) / 60.0, 2), 0) into v_consumido
    from public.apontamentos a join public.chamados ch on ch.id = a.chamado_id
   where ch.contrato_id = p_contrato and a.faturavel
     and a.data_trabalho between v_per.periodo_inicio and v_per.periodo_fim;
  select coalesce(sum(f.saldo_gerado_horas
                      - coalesce((select sum(s.horas) from public.contrato_saldo_consumos s
                                   where s.fechamento_origem_id = f.id), 0)), 0)
    into v_saldo
    from public.contrato_fechamentos_horas f
   where f.contrato_id = p_contrato and f.situacao = 'fechado' and f.saldo_gerado_horas > 0
     and f.saldo_expira_apos >= v_per.periodo_fim and f.periodo_inicio < v_per.periodo_inicio;
  v_exc := greatest(v_consumido - v_ct.horas_franquia_periodo - v_saldo, 0);
  return pg_catalog.jsonb_build_object(
    'tem_pacote', true, 'fechado', false,
    'periodo_inicio', v_per.periodo_inicio, 'periodo_fim', v_per.periodo_fim,
    'franquia_horas', v_ct.horas_franquia_periodo, 'consumido_horas', v_consumido,
    'saldo_disponivel_horas', v_saldo, 'excedente_horas', v_exc,
    'valor_excedente', round(v_exc * v_ct.valor_hora_excedente, 2));
end $$;

--  `fechar_periodo_de_horas` (7.4). Ato humano (sem agendador, divida 236).
create or replace function public.fechar_periodo_de_horas(p_contrato uuid, p_periodo_inicio date)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_sessao    constant text := U&'sess\00E3o ausente';
  c_sem_args      constant text := U&'informe o contrato e o in\00EDcio do per\00EDodo';
  c_sem_contrato  constant text := U&'contrato n\00E3o encontrado';
  c_sem_vinculo   constant text := U&'voc\00EA n\00E3o participa desta empresa';
  c_sem_alcada    constant text := U&'voc\00EA n\00E3o tem al\00E7ada para gerir contratos deste setor';
  c_sem_pacote    constant text := U&'este contrato n\00E3o tem pacote de horas';
  c_desalinhado   constant text := U&'a data informada n\00E3o \00E9 o in\00EDcio de um per\00EDodo deste contrato';
  c_nao_terminou  constant text := U&'o per\00EDodo ainda n\00E3o terminou';
  c_ja_fechado    constant text := U&'este per\00EDodo j\00E1 est\00E1 fechado';
  c_anterior_ini  constant text := U&'feche antes o per\00EDodo anterior, que come\00E7a em ';
  v_uid       uuid := (select auth.uid());
  v_ct        public.contratos%rowtype;
  v_per       record;
  v_ant       record;
  v_fech      public.contrato_fechamentos_horas%rowtype;
  v_existe    boolean;
  v_consumido numeric(10,2);
  v_da_franq  numeric(10,2);
  v_resto     numeric(10,2);
  v_usado     numeric(10,2) := 0;
  v_lotes     jsonb := '[]'::jsonb;
  v_lote      record;
  v_usa       numeric(10,2);
  v_gerado    numeric(10,2);
  v_expira    date;
  v_valor     numeric(14,2);
  v_id        uuid;
  v_msg       text;
begin
  if v_uid is null then
    raise exception '%', c_sem_sessao using errcode = '28000';
  end if;
  if p_contrato is null or p_periodo_inicio is null then
    raise exception '%', c_sem_args using errcode = '22023';
  end if;
  select * into v_ct from public.contratos ct where ct.id = p_contrato for update;
  if not found then
    raise exception '%', c_sem_contrato using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.espaco_membros m
                  where m.espaco_id = v_ct.espaco_id and m.usuario_id = v_uid and m.ativo) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;
  if not coalesce(public.posso_no_setor(v_ct.espaco_id, v_ct.setor_id, 'gerir_contratos'::public.permissao_cargo), false) then
    raise exception '%', c_sem_alcada using errcode = '42501';
  end if;
  if v_ct.horas_franquia_periodo is null then
    raise exception '%', c_sem_pacote using errcode = '22023';
  end if;
  select * into v_per from public.periodo_do_contrato(p_contrato, p_periodo_inicio);
  if v_per.periodo_inicio is distinct from p_periodo_inicio then
    raise exception '%', c_desalinhado using errcode = '22023';
  end if;
  if v_per.periodo_fim >= current_date then
    raise exception '%', c_nao_terminou using errcode = '22023';
  end if;
  --  NAO SE PULA PERIODO (7.4).
  if p_periodo_inicio > v_ct.data_inicio then
    select * into v_ant from public.periodo_do_contrato(p_contrato, p_periodo_inicio - 1);
    if not exists (select 1 from public.contrato_fechamentos_horas f
                    where f.contrato_id = p_contrato and f.periodo_inicio = v_ant.periodo_inicio
                      and f.situacao = 'fechado') then
      v_msg := c_anterior_ini || pg_catalog.to_char(v_ant.periodo_inicio, 'DD/MM/YYYY');
      raise exception '%', v_msg using errcode = '22023';
    end if;
  end if;
  select * into v_fech from public.contrato_fechamentos_horas f
   where f.contrato_id = p_contrato and f.periodo_inicio = p_periodo_inicio for update;
  v_existe := found;
  if v_existe and v_fech.situacao = 'fechado' then
    raise exception '%', c_ja_fechado using errcode = '22023';
  end if;

  --  7.3, PASSO 1: a franquia.
  select coalesce(round(sum(a.minutos * a.fator_consumo) / 60.0, 2), 0) into v_consumido
    from public.apontamentos a join public.chamados ch on ch.id = a.chamado_id
   where ch.contrato_id = p_contrato and a.faturavel
     and a.fechamento_id is null and a.fatura_item_id is null
     and a.data_trabalho between v_per.periodo_inicio and v_per.periodo_fim;
  v_da_franq := least(v_consumido, v_ct.horas_franquia_periodo);
  v_resto    := v_consumido - v_da_franq;

  --  7.3, PASSO 2: os lotes, DO MAIS ANTIGO PARA O MAIS NOVO, so os validos no
  -- fim DESTE periodo. O disponivel de um lote e o gerado menos o que TODOS os
  -- consumidores ja tiraram dele.
  for v_lote in
    select f.id as id,
           f.saldo_gerado_horas - coalesce((select sum(s.horas) from public.contrato_saldo_consumos s
                                             where s.fechamento_origem_id = f.id), 0) as disp
      from public.contrato_fechamentos_horas f
     where f.contrato_id = p_contrato and f.situacao = 'fechado' and f.saldo_gerado_horas > 0
       and f.saldo_expira_apos >= v_per.periodo_fim and f.periodo_inicio < p_periodo_inicio
     order by f.periodo_inicio
  loop
    exit when v_resto <= 0;
    v_usa := least(v_lote.disp, v_resto);
    if v_usa > 0 then
      v_lotes := v_lotes || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('origem', v_lote.id, 'horas', v_usa));
      v_resto := v_resto - v_usa;
      v_usado := v_usado + v_usa;
    end if;
  end loop;

  --  7.3, PASSO 3: o resto e excedente. E o saldo GERADO ja limitado pelo teto;
  -- teto zero nunca gera (14.3).
  v_gerado := case when v_ct.saldo_teto_percentual = 0 then 0
                   else least(v_ct.horas_franquia_periodo - v_da_franq,
                              round(v_ct.horas_franquia_periodo * v_ct.saldo_teto_percentual / 100, 2)) end;
  --  A VALIDADE: o FIM do V-esimo periodo seguinte -- `periodo_fim + V passos`
  -- (4.14) resolvido pelo periodo que CONTEM essa data, sem o arredondamento de
  -- fim de mes.
  v_expira := case when v_gerado > 0 then
                (select pf.periodo_fim from public.periodo_do_contrato(
                   p_contrato,
                   (v_per.periodo_fim + v_ct.saldo_validade_periodos * public.passo_da_periodicidade(v_ct.periodicidade))::date) pf)
              end;
  v_valor := round(v_resto * v_ct.valor_hora_excedente, 2);

  if v_existe then
    update public.contrato_fechamentos_horas f
       set situacao = 'fechado', franquia_horas = v_ct.horas_franquia_periodo,
           consumido_horas = v_consumido, saldo_anterior_usado_horas = v_usado,
           saldo_gerado_horas = v_gerado, saldo_expira_apos = v_expira,
           excedente_horas = v_resto, valor_hora_excedente = v_ct.valor_hora_excedente,
           valor_excedente = v_valor, fatura_item_id = null,
           fechado_em = pg_catalog.now(), fechado_por = v_uid
     where f.id = v_fech.id;
    v_id := v_fech.id;
  else
    insert into public.contrato_fechamentos_horas
      (espaco_id, contrato_id, periodo_inicio, periodo_fim, situacao, franquia_horas, consumido_horas,
       saldo_anterior_usado_horas, saldo_gerado_horas, saldo_expira_apos, excedente_horas,
       valor_hora_excedente, valor_excedente, fechado_por)
    values
      (v_ct.espaco_id, p_contrato, v_per.periodo_inicio, v_per.periodo_fim, 'fechado',
       v_ct.horas_franquia_periodo, v_consumido, v_usado, v_gerado, v_expira, v_resto,
       v_ct.valor_hora_excedente, v_valor, v_uid)
    returning id into v_id;
  end if;

  insert into public.contrato_saldo_consumos (espaco_id, fechamento_consumidor_id, fechamento_origem_id, horas)
  select v_ct.espaco_id, v_id, (x.el ->> 'origem')::uuid, (x.el ->> 'horas')::numeric
    from pg_catalog.jsonb_array_elements(v_lotes) as x(el);

  --  A TRAVA: TODOS os apontamentos do contrato no periodo, faturaveis ou nao.
  update public.apontamentos a
     set fechamento_id = v_id
    from public.chamados ch
   where ch.id = a.chamado_id and ch.contrato_id = p_contrato
     and a.fechamento_id is null and a.fatura_item_id is null
     and a.data_trabalho between v_per.periodo_inicio and v_per.periodo_fim;

  insert into public.contrato_fechamento_eventos (espaco_id, fechamento_id, evento, foto, autor_id)
  select v_ct.espaco_id, v_id, 'fechado', pg_catalog.to_jsonb(f) || pg_catalog.jsonb_build_object('consumos', v_lotes), v_uid
    from public.contrato_fechamentos_horas f where f.id = v_id;
  return v_id;
end $$;

--  `reabrir_fechamento` (7.5): gerir_suporte E gerir_contratos. Molde do
-- un-post do Autotask: ato de administrador, com trilha.
create or replace function public.reabrir_fechamento(p_fechamento uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_sessao  constant text := U&'sess\00E3o ausente';
  c_sem_fech    constant text := U&'fechamento n\00E3o encontrado';
  c_sem_vinculo constant text := U&'voc\00EA n\00E3o participa desta empresa';
  c_sem_alcada  constant text :=
    U&'reabrir fechamento exige gerir contratos e configurar o suporte neste setor';
  c_sem_motivo  constant text := U&'a reabertura precisa do motivo';
  c_nao_fechado constant text := U&'s\00F3 se reabre per\00EDodo fechado';
  c_faturado    constant text := U&'este per\00EDodo j\00E1 foi faturado -- cancele a fatura antes';
  c_posterior   constant text := U&'reabra primeiro o per\00EDodo mais recente -- o saldo corre para frente';
  v_uid  uuid := (select auth.uid());
  v_f    public.contrato_fechamentos_horas%rowtype;
  v_ct   public.contratos%rowtype;
  v_foto jsonb;
begin
  if v_uid is null then
    raise exception '%', c_sem_sessao using errcode = '28000';
  end if;
  select * into v_f from public.contrato_fechamentos_horas f where f.id = p_fechamento for update;
  if not found then
    raise exception '%', c_sem_fech using errcode = 'P0002';
  end if;
  select * into v_ct from public.contratos ct where ct.id = v_f.contrato_id;
  if not exists (select 1 from public.espaco_membros m
                  where m.espaco_id = v_f.espaco_id and m.usuario_id = v_uid and m.ativo) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;
  if not ( coalesce(public.posso_no_setor(v_f.espaco_id, v_ct.setor_id, 'gerir_contratos'::public.permissao_cargo), false)
           and coalesce(public.posso_no_setor(v_f.espaco_id, v_ct.setor_id, 'gerir_suporte'::public.permissao_cargo), false) ) then
    raise exception '%', c_sem_alcada using errcode = '42501';
  end if;
  if coalesce(pg_catalog.btrim(p_motivo), '') = '' then
    raise exception '%', c_sem_motivo using errcode = '22023';
  end if;
  if v_f.situacao <> 'fechado' then
    raise exception '%', c_nao_fechado using errcode = '22023';
  end if;
  if v_f.fatura_item_id is not null then
    raise exception '%', c_faturado using errcode = '55000';
  end if;
  if exists (select 1 from public.contrato_fechamentos_horas f
              where f.contrato_id = v_f.contrato_id and f.periodo_inicio > v_f.periodo_inicio
                and f.situacao = 'fechado') then
    raise exception '%', c_posterior using errcode = '55000';
  end if;

  v_foto := pg_catalog.to_jsonb(v_f) || pg_catalog.jsonb_build_object('consumos',
    coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('origem', s.fechamento_origem_id, 'horas', s.horas))
                from public.contrato_saldo_consumos s where s.fechamento_consumidor_id = v_f.id), '[]'::jsonb));
  delete from public.contrato_saldo_consumos s where s.fechamento_consumidor_id = v_f.id;
  update public.apontamentos a set fechamento_id = null where a.fechamento_id = v_f.id;
  update public.contrato_fechamentos_horas f set situacao = 'reaberto' where f.id = v_f.id;
  insert into public.contrato_fechamento_eventos (espaco_id, fechamento_id, evento, foto, motivo, autor_id)
  values (v_f.espaco_id, v_f.id, 'reaberto', v_foto, p_motivo, v_uid);
end $$;

--  "PERIODOS A FECHAR" (7.4): os terminados que nao estao fechados, em ordem.
create or replace function public.periodos_a_fechar(p_contrato uuid)
returns table (periodo_inicio date, periodo_fim date, situacao text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c_sem_contrato constant text := U&'contrato n\00E3o encontrado';
  c_sem_vinculo  constant text := U&'voc\00EA n\00E3o participa desta empresa';
  v_ct    public.contratos%rowtype;
  v_passo interval;
  v_k     integer := 0;
  v_sit   public.evento_fechamento;
  v_ini   date;
  v_n     integer := 0;
begin
  select * into v_ct from public.contratos ct where ct.id = p_contrato;
  if not found then
    raise exception '%', c_sem_contrato using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.espaco_membros m
                  where m.espaco_id = v_ct.espaco_id and m.usuario_id = (select auth.uid()) and m.ativo) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;
  v_passo := public.passo_da_periodicidade(v_ct.periodicidade);
  if v_ct.horas_franquia_periodo is null or v_passo is null then
    return;
  end if;
  while ((v_ct.data_inicio + (v_k + 1) * v_passo)::date - 1) < current_date and v_k <= 1200 and v_n < 120 loop
    --  `v_ini` e nao `periodo_inicio` no where: a coluna OUT tem o MESMO nome da
    -- coluna da tabela, e o plpgsql recusa a referencia ambigua em runtime.
    v_ini := (v_ct.data_inicio + v_k * v_passo)::date;
    periodo_inicio := v_ini;
    periodo_fim    := (v_ct.data_inicio + (v_k + 1) * v_passo)::date - 1;
    select f.situacao into v_sit from public.contrato_fechamentos_horas f
     where f.contrato_id = p_contrato and f.periodo_inicio = v_ini;
    if v_sit is distinct from 'fechado' then
      situacao := coalesce(v_sit::text, 'aberto');
      v_n := v_n + 1;
      return next;
    end if;
    v_sit := null;
    v_k := v_k + 1;
  end loop;
end $$;

--  HORAS A FATURAR (D11 do plano): a fonte das duas secoes do dialogo de
-- emissao (9.4) e do cliente com SO horas pendentes em FaturamentoPage.
create or replace function public.horas_a_faturar(p_espaco uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c_sem_espaco  constant text := U&'informe a empresa';
  c_sem_vinculo constant text := U&'voc\00EA n\00E3o participa desta empresa';
  c_sem_alcada  constant text := U&'voc\00EA n\00E3o tem al\00E7ada para emitir faturas nesta empresa';
begin
  if p_espaco is null then
    raise exception '%', c_sem_espaco using errcode = '22023';
  end if;
  if not exists (select 1 from public.espaco_membros m
                  where m.espaco_id = p_espaco and m.usuario_id = (select auth.uid()) and m.ativo) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;
  if not coalesce(public.posso_no_setor(p_espaco, null::uuid, 'faturar'::public.permissao_cargo), false) then
    raise exception '%', c_sem_alcada using errcode = '42501';
  end if;
  return pg_catalog.jsonb_build_object(
    'valor_hora_avulsa', (select sc.valor_hora_avulsa from public.suporte_configuracoes sc where sc.espaco_id = p_espaco),
    'excedentes', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'fechamento_id', f.id, 'cliente_id', ct.cliente_id, 'cliente_nome', cl.nome,
               'contrato_id', ct.id, 'contrato_numero', ct.numero,
               'periodo_inicio', f.periodo_inicio, 'periodo_fim', f.periodo_fim,
               'excedente_horas', f.excedente_horas, 'valor_excedente', f.valor_excedente)
             order by cl.nome, f.periodo_inicio)
        from public.contrato_fechamentos_horas f
        join public.contratos ct on ct.id = f.contrato_id
        join public.clientes cl on cl.id = ct.cliente_id
       where f.espaco_id = p_espaco and f.situacao = 'fechado'
         and f.valor_excedente > 0 and f.fatura_item_id is null
         --  ESCOPO (revisao M11): a lista nao le mais do que `chamados_select` e
         -- `faturas_select` deixariam -- `tudo`, o setor do membro, ou sem setor.
         and ( p_espaco in (select public.espacos_escopo_tudo())
               or ct.setor_id is null
               or ct.setor_id in (select public.meus_setores()) )), '[]'::jsonb),
    'atendimentos', coalesce((
      select pg_catalog.jsonb_agg(s.x order by s.x ->> 'cliente_nome', (s.x ->> 'chamado_numero')::integer)
        from (select pg_catalog.jsonb_build_object(
                       'chamado_id', ch.id, 'chamado_numero', ch.numero, 'chamado_titulo', ch.titulo,
                       'cliente_id', ch.cliente_id, 'cliente_nome', cl.nome,
                       'minutos', sum(a.minutos),
                       'apontamento_ids', pg_catalog.jsonb_agg(a.id order by a.id)) as x
                from public.apontamentos a
                join public.chamados ch on ch.id = a.chamado_id
                join public.clientes cl on cl.id = ch.cliente_id
               where a.espaco_id = p_espaco and ch.contrato_id is null and a.faturavel
                 and a.fechamento_id is null and a.fatura_item_id is null
                 --  Chamado CANCELADO nao se fatura (revisao M13).
                 and ch.status <> 'cancelado'
                 and ( p_espaco in (select public.espacos_escopo_tudo())
                       or ch.setor_id in (select public.meus_setores()) )
               group by ch.id, ch.numero, ch.titulo, ch.cliente_id, cl.nome) s), '[]'::jsonb));
end $$;

--  `cancelar_chamado` (5.1): gerir_suporte; recusado com apontamento travado.
create or replace function public.cancelar_chamado(p_chamado uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_motivo constant text := U&'o cancelamento precisa do motivo';
  c_transicao  constant text := U&'s\00F3 se cancela chamado novo, em atendimento ou aguardando o cliente';
  c_travado    constant text :=
    U&'este chamado tem horas fechadas ou faturadas -- reabra o per\00EDodo ou cancele a fatura antes';
  v_uid     uuid := (select auth.uid());
  v_ch      public.chamados%rowtype;
  v_efetivo public.status_chamado;
begin
  v_ch := public.chamado_para_escrita(p_chamado, 'gerir_suporte'::public.permissao_cargo);
  if coalesce(pg_catalog.btrim(p_motivo), '') = '' then
    raise exception '%', c_sem_motivo using errcode = '22023';
  end if;
  v_efetivo := public.status_efetivo_do_chamado(v_ch);
  if v_efetivo not in ('novo', 'em_atendimento', 'aguardando_cliente') then
    raise exception '%', c_transicao using errcode = '22023';
  end if;
  if exists (select 1 from public.apontamentos a
              where a.chamado_id = v_ch.id and (a.fechamento_id is not null or a.fatura_item_id is not null)) then
    raise exception '%', c_travado using errcode = '55000';
  end if;
  update public.chamados ch
     set status = 'cancelado', encerrado_em = pg_catalog.now(), pausado_desde = null
   where ch.id = v_ch.id;
  insert into public.chamado_interacoes (chamado_id, espaco_id, tipo, texto, de_valor, para_valor, autor_id)
  values (v_ch.id, v_ch.espaco_id, 'mudanca_status', p_motivo, v_efetivo::text, 'cancelado', v_uid);
end $$;
```

- [ ] **Step 3: RLS, grants, M-T5 e o down**

Abaixo de `-- === Bloco RLS-T5 ===`:

```sql
alter table public.apontamentos                enable row level security;
alter table public.contrato_fechamentos_horas  enable row level security;
alter table public.contrato_saldo_consumos     enable row level security;
alter table public.contrato_fechamento_eventos enable row level security;

--  APONTAMENTOS (8.2): o AUTOR sempre; o de chamado, quem le o chamado (a RLS de
-- `chamados` aplicada dentro do exists); o de projeto, o escopo `tudo`.
drop policy if exists apontamentos_select on public.apontamentos;
create policy apontamentos_select on public.apontamentos
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and ( usuario_id = (select auth.uid())
          or (chamado_id is not null
              and exists (select 1 from public.chamados ch where ch.id = apontamentos.chamado_id))
          or (projeto_id is not null and espaco_id in (select public.espacos_escopo_tudo())) )
  );

--  FECHAMENTOS, CONSUMOS E EVENTOS: quem le o CONTRATO (contratos_select, 0057:1188).
drop policy if exists contrato_fechamentos_horas_select on public.contrato_fechamentos_horas;
create policy contrato_fechamentos_horas_select on public.contrato_fechamentos_horas
  for select to authenticated using (espaco_id in (select public.espacos_meus()));
drop policy if exists contrato_saldo_consumos_select on public.contrato_saldo_consumos;
create policy contrato_saldo_consumos_select on public.contrato_saldo_consumos
  for select to authenticated using (espaco_id in (select public.espacos_meus()));
drop policy if exists contrato_fechamento_eventos_select on public.contrato_fechamento_eventos;
create policy contrato_fechamento_eventos_select on public.contrato_fechamento_eventos
  for select to authenticated using (espaco_id in (select public.espacos_meus()));
```

Abaixo de `-- === Bloco GRANTS-T5 ===`:

```sql
grant select on public.apontamentos                to authenticated;
grant select on public.contrato_fechamentos_horas  to authenticated;
grant select on public.contrato_saldo_consumos     to authenticated;
grant select on public.contrato_fechamento_eventos to authenticated;
revoke insert, update, delete on public.apontamentos                from authenticated;
revoke insert, update, delete on public.contrato_fechamentos_horas  from authenticated;
revoke insert, update, delete on public.contrato_saldo_consumos     from authenticated;
revoke insert, update, delete on public.contrato_fechamento_eventos from authenticated;
revoke all on public.apontamentos                from anon;
revoke all on public.contrato_fechamentos_horas  from anon;
revoke all on public.contrato_saldo_consumos     from anon;
revoke all on public.contrato_fechamento_eventos from anon;

revoke all on function public.periodo_do_contrato(uuid, date) from public, anon, authenticated;
revoke all on function public.apontamento_para_escrita(uuid) from public, anon, authenticated;

revoke all on function public.apontar(uuid, date, integer, text, boolean) from public, anon, authenticated;
revoke all on function public.corrigir_apontamento(uuid, date, integer, text, boolean) from public, anon, authenticated;
revoke all on function public.excluir_apontamento(uuid) from public, anon, authenticated;
revoke all on function public.consumo_de_horas(uuid, date) from public, anon, authenticated;
revoke all on function public.fechar_periodo_de_horas(uuid, date) from public, anon, authenticated;
revoke all on function public.reabrir_fechamento(uuid, text) from public, anon, authenticated;
revoke all on function public.periodos_a_fechar(uuid) from public, anon, authenticated;
revoke all on function public.horas_a_faturar(uuid) from public, anon, authenticated;
revoke all on function public.cancelar_chamado(uuid, text) from public, anon, authenticated;
grant execute on function public.apontar(uuid, date, integer, text, boolean) to authenticated;
grant execute on function public.corrigir_apontamento(uuid, date, integer, text, boolean) to authenticated;
grant execute on function public.excluir_apontamento(uuid) to authenticated;
grant execute on function public.consumo_de_horas(uuid, date) to authenticated;
grant execute on function public.fechar_periodo_de_horas(uuid, date) to authenticated;
grant execute on function public.reabrir_fechamento(uuid, text) to authenticated;
grant execute on function public.periodos_a_fechar(uuid) to authenticated;
grant execute on function public.horas_a_faturar(uuid) to authenticated;
grant execute on function public.cancelar_chamado(uuid, text) to authenticated;
```

Abaixo de `-- === Bloco M-T5 ===`:

```sql
do $$
declare
  v_n   integer;
  v_tab text;
  c_rpcs constant text[] := array['apontar','corrigir_apontamento','excluir_apontamento','consumo_de_horas',
    'fechar_periodo_de_horas','reabrir_fechamento','periodos_a_fechar','horas_a_faturar','cancelar_chamado'];
  c_internas constant text[] := array['periodo_do_contrato','apontamento_para_escrita'];
  v_def text;
begin
  -- M21. A TRAVA DO CONTRATO VEM ANTES DA LEITURA DO PERIODO FECHADO (auditoria,
  --     alta 1). PGlite e UMA conexao e nao reproduz a corrida; o corpo e a prova
  --     da ordem. Vermelha se o `for share` sumir ou descer para depois da leitura.
  foreach v_tab in array array['apontar', 'corrigir_apontamento'] loop
    select pg_catalog.pg_get_functiondef(p.oid) into v_def
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = v_tab;
    if position('for share' in v_def) = 0
       or position('for share' in v_def) > position('from public.contrato_fechamentos_horas' in v_def) then
      raise exception '0064 M21: % le o periodo fechado sem travar o contrato antes', v_tab;
    end if;
  end loop;
  select pg_catalog.pg_get_functiondef(p.oid) into v_def
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'apontamento_para_escrita';
  if position('for share of ct' in v_def) = 0
     or position('for share of ct' in v_def) > position('where a.id = p_apontamento for update' in v_def) then
    raise exception '0064 M21: apontamento_para_escrita trava o apontamento antes do contrato';
  end if;

  -- M12. AS QUATRO TABELAS DE HORAS: RLS, seladas, select, anon sem nada.
  foreach v_tab in array array['apontamentos','contrato_fechamentos_horas',
                               'contrato_saldo_consumos','contrato_fechamento_eventos'] loop
    select count(*) into v_n from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relname = v_tab and c.relrowsecurity;
    if v_n <> 1 then raise exception '0064 M12: % sem RLS (achei %)', v_tab, v_n; end if;
    if has_table_privilege('authenticated', 'public.' || v_tab, 'INSERT')
       or has_table_privilege('authenticated', 'public.' || v_tab, 'UPDATE')
       or has_table_privilege('authenticated', 'public.' || v_tab, 'DELETE')
       or not has_table_privilege('authenticated', 'public.' || v_tab, 'SELECT')
       or has_table_privilege('anon', 'public.' || v_tab, 'SELECT') then
      raise exception '0064 M12: privilegios de % fora do desenho selado', v_tab;
    end if;
  end loop;
  --     E A UNICIDADE QUE FAZ REFECHAR SER UPDATE (4.14).
  if not exists (select 1 from pg_constraint where conname = 'uq_fechamento_por_periodo' and contype = 'u') then
    raise exception '0064 M12: falta uq_fechamento_por_periodo';
  end if;

  -- M13 (lista da T5).
  select count(*) into v_n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = any (c_rpcs || c_internas);
  if v_n <> array_length(c_rpcs || c_internas, 1) then
    raise exception '0064 M13: esperava % funcoes da T5, achei %', array_length(c_rpcs || c_internas, 1), v_n;
  end if;
  select count(*) into v_n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = any (c_rpcs || c_internas)
     and p.prosecdef and not coalesce(p.proconfig @> array['search_path=""'], false);
  if v_n <> 0 then raise exception '0064 M13: % funcoes da T5 sem search_path vazio', v_n; end if;

  -- M14 (lista da T5).
  select count(*) into v_n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = any (c_rpcs || c_internas)
     and pg_catalog.pg_get_functiondef(p.oid) ~* '\mnot\s+public\.(posso_no_setor|membro_pode_no_setor|contrato_em_vigor_em)';
  if v_n <> 0 then raise exception '0064 M14: % funcoes da T5 com checagem sem coalesce', v_n; end if;

  -- M15 (lista da T5).
  select count(*) into v_n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = any (c_rpcs)
     and ( not has_function_privilege('authenticated', p.oid, 'EXECUTE')
           or has_function_privilege('anon', p.oid, 'EXECUTE')
           or p.proacl is null
           or exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0 and a.privilege_type = 'EXECUTE') );
  if v_n <> 0 then raise exception '0064 M15: % RPCs da T5 com execute fora do desenho', v_n; end if;
  select count(*) into v_n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = any (c_internas)
     and ( has_function_privilege('authenticated', p.oid, 'EXECUTE') or p.proacl is null );
  if v_n <> 0 then raise exception '0064 M15: % auxiliares da T5 com execute para authenticated', v_n; end if;
end $$;
```

Abaixo de `-- === DOWN-T5 (a T5 escreve aqui) ===`:

```sql
drop function if exists public.cancelar_chamado(uuid, text);
drop function if exists public.horas_a_faturar(uuid);
drop function if exists public.periodos_a_fechar(uuid);
drop function if exists public.reabrir_fechamento(uuid, text);
drop function if exists public.fechar_periodo_de_horas(uuid, date);
drop function if exists public.consumo_de_horas(uuid, date);
drop function if exists public.excluir_apontamento(uuid);
drop function if exists public.corrigir_apontamento(uuid, date, integer, text, boolean);
drop function if exists public.apontamento_para_escrita(uuid);
drop function if exists public.apontar(uuid, date, integer, text, boolean);
drop function if exists public.periodo_do_contrato(uuid, date);
drop table if exists public.contrato_fechamento_eventos;
drop table if exists public.contrato_saldo_consumos;
drop table if exists public.apontamentos;
drop table if exists public.contrato_fechamentos_horas;
```

- [ ] **Step 4: Rodar e ver verde**

```
cd app && npx playwright test --project=unit tests/migration-0064.spec.ts
```
Esperado: **C1–C39b PASS**. ⚠️ **Se o C34 falhar só na última asserção (a data de validade)**, confira se `v_expira` usa `periodo_do_contrato` — `periodo_fim + 2 months` cru dá o dia errado em mês curto, e é isso que o caso pega.

- [ ] **Step 5: 🔴 A sonda de falso verde do FIFO — obrigatória, as duas saídas coladas**

1. Troque **localmente** `order by f.periodo_inicio` do laço de lotes de `fechar_periodo_de_horas` por `order by f.periodo_inicio desc`, rode `migration-0064.spec.ts` e **confirme o C34 VERMELHO** na asserção do consumo de P3 (o lote de P2 seria usado antes do de P1). Cole.
2. Restaure e confirme verde. Cole.

- [ ] **Step 6: `cd app && npm run lint && npm run build`; a conferência — DOIS `grep`, saídas coladas**

```
git status --short && git diff --stat
grep -n "fatura_item_id" supabase/migrations/0064_suporte.sql
grep -nE "periodo_fim \+ [a-z_]+::integer|\+ v_ct\.saldo_validade_periodos\b[^*]" supabase/migrations/0064_suporte.sql
```
🔴 O primeiro mostra `fatura_item_id` como **trava** (apontar/corrigir/fechar/reabrir/cancelar_chamado) e ainda **nenhuma escrita** fora de `fechar` (que o zera no refechamento) — a escrita é da T6. 🔴 O segundo vem **vazio**: nenhum inteiro somado a data.

- [ ] **Step 7: Commit**

```bash
git add supabase/migrations/0064_suporte.sql supabase/migrations/rollback/0064_down.sql app/tests/migration-0064.spec.ts
git commit -m "feat(db): migration 0064 parte 3 -- apontamento unico selado com fator fotografado e trava, fechamento de periodo em linha unica com refechamento por update e trilha de eventos, saldo FIFO rastreavel com teto e validade pelo fim do periodo, reabertura com as duas alcadas, a barra de consumo, os periodos a fechar, as horas a faturar e o cancelamento de chamado (fase Suporte, T5)"
```

**Critério de pronto:** C1–C39b verdes (com C33b e C37b); **M12**, **M21** e as listas da T5 em M13–M15; a sonda do FIFO com as duas metades; o `grep` de inteiro-em-data vazio; build limpo; nada em produção.

---

### Task 6: 🔴 A `0064`, parte 4 — as CINCO republicações com `drop`, os casos de faturamento e de aditivo, e os testes de época da `0062`

🔴 **Modelo: `opus`.** **Função VIVA em produção e dinheiro** (R1, R6). A hora faturada duas vezes é o dano número um desta fase.

**Files:**
- Modify: `supabase/migrations/0064_suporte.sql` (marcadores `Bloco T6`, `Bloco GRANTS-T6`, `Bloco M-T6`)
- Modify: `supabase/migrations/rollback/0064_down.sql` (marcador `DOWN-T6`)
- 🔴 Modify: `supabase/migrations/rollback/0058_down.sql` (a linha de `:70`, F3)
- 🔴 Modify: `supabase/migrations/rollback/0062_down.sql` (cabeçalho, F3)
- Modify: `app/tests/migration-0064.spec.ts` (casos **C40–C49**)

**Interfaces:**
- Consumes: tudo da T3–T5. As bodies VIVAS a copiar, **literais**: `montar_linhas_de_fatura` = `0060_faturamento.sql:670-1045`; `emitir_fatura` = `0062_fiscal.sql:2058-2476`; `previa_de_fatura` = `0062_fiscal.sql:2482-2673`; `cancelar_fatura` = `0062_fiscal.sql:2692-2910`; `registrar_aditivo_de_contrato` = `0058_contratos_fase2.sql:276-471`.
- Produces (assinaturas finais — as da T7 e da T12):
  - `montar_linhas_de_fatura(p_cliente uuid, p_cobrancas uuid[], p_itens_avulsos jsonb, p_vencimento date, p_fechamentos uuid[] default '{}', p_apontamentos uuid[] default '{}')` — retorno com **duas colunas a mais**: `fechamento_id uuid`, `apontamento_ids uuid[]`; **sem grant**;
  - `emitir_fatura(p_cliente uuid, p_conta uuid, p_cobrancas uuid[], p_itens_avulsos jsonb, p_vencimento date, p_observacao text, p_contrato_origem uuid, p_fechamentos uuid[] default '{}', p_apontamentos uuid[] default '{}') returns jsonb` — **as mesmas sete chaves**;
  - `previa_de_fatura(p_cliente uuid, p_cobrancas uuid[], p_itens_avulsos jsonb, p_vencimento date, p_fechamentos uuid[] default '{}', p_apontamentos uuid[] default '{}') returns jsonb` — **as mesmas sete chaves, itens com as mesmas nove**;
  - `cancelar_fatura(p_fatura uuid, p_motivo text) returns integer` — **assinatura idêntica**;
  - `registrar_aditivo_de_contrato(p_contrato uuid, p_tipo text, p_percentual numeric, p_valor_novo numeric, p_data_fim_nova date, p_vigencia date, p_indice text, p_observacao text, p_politica_sla uuid default null, p_horas_franquia_periodo numeric default null, p_saldo_teto_percentual numeric default null, p_saldo_validade_periodos integer default null, p_valor_hora_excedente numeric default null) returns integer`;
  - colunas `contrato_aditivos.pacote_politica_sla_id`, `pacote_horas_franquia_periodo`, `pacote_saldo_teto_percentual`, `pacote_saldo_validade_periodos`, `pacote_valor_hora_excedente`.

> ### 🔴 REPUBLICAR FUNÇÃO VIVA — as seis regras, nenhuma opcional
>
> 1. **Parâmetro novo muda a assinatura** → **`drop function if exists` da antiga, com a lista de tipos exata, ANTES do `create`** (§7.8). Sem o `drop`, o `create or replace` cria **sobrecarga viva**, com a regra velha chamável — foi o `PARE` do Passo 3 da T14 da Fiscal. **M16** conta uma assinatura por nome; **M18** confere a lista de tipos.
> 2. **Os parâmetros novos vão NO FIM e com `default '{}'`/`default null`**: a chamada de sete argumentos de `migration-0062.spec.ts:1705-1719` e de `services/faturamento.ts:428-436` continua resolvendo — **C49**.
> 3. **O corpo é COPIADO da versão viva e EDITADO nos pontos nomeados abaixo.** Nada mais muda: nenhuma guarda some, nenhuma mensagem é reescrita, **os marcadores `-- 0062 ` do corpo copiado ficam**.
> 4. **O marcador `-- 0064 ` entra no corpo das cinco** (a primeira linha depois de `begin`). **M17** lê `pg_get_functiondef`.
> 5. **`comment on function` não acompanha `create`**: os cinco comentários são reescritos com a assinatura nova.
> 6. **`revoke`/`grant` explícito com a assinatura NOVA completa**, e `montar_linhas_de_fatura` sem grant (`0060:2117`). **M15-T6**.

- [ ] **Step 1: Confirmar que a época 62 da T2 está no lugar — antes de qualquer SQL**

```
grep -n "bancoComMigrationsReais(62)" app/tests/migration-0062.spec.ts
cd app && npx playwright test --project=unit tests/migration-0062.spec.ts
```
Esperado: **duas** linhas (`caso 24` e `sonda R1`) e **PASS**. 🔴 **Se faltar alguma, PARE**: a T2 não fechou o F2, e as republicações desta tarefa deixariam a sonda R1 vermelha por sobrecarga.

- [ ] **Step 2: Escrever os casos C40–C49 e vê-los falhar**

Acrescentar ao fim de `migration-0064.spec.ts`:

```ts
// ── utilitarios da T6 ───────────────────────────────────────────────────────

/** Parametro fiscal do SIMPLES (uma linha `das`, sem retencao e sem exigir documento do tomador -- caso 8 da 0062). */
async function parametrosSimples(db: PGlite, espaco: string): Promise<void> {
  await db.query(
    `insert into public.parametros_fiscais
       (espaco_id, vigencia_inicio, regime, iss_regra_retencao, cbs_aliquota, ibs_aliquota, cbs_ibs_efeito,
        retencao_valor_minimo, irrf_regra_minimo, simples_anexo, simples_rbt12, simples_folha12)
     values ($1, date_trunc('month', current_date)::date, 'simples_nacional', 'nunca', 0.009, 0.001,
             'informativo', 10, 'acumula', 'III', 600000, 180000)`,
    [espaco],
  );
}

type OpcoesFatura = { cliente?: string; fechamentos?: string[]; apontamentos?: string[]; avulsos?: unknown[] | null };

function argsFatura(c: Cenario, o: OpcoesFatura) {
  return [
    o.cliente ?? c.cliente,
    o.avulsos === undefined || o.avulsos === null ? null : JSON.stringify(o.avulsos),
    `{${(o.fechamentos ?? []).join(',')}}`,
    `{${(o.apontamentos ?? []).join(',')}}`,
  ];
}

async function emitirHoras(db: PGlite, c: Cenario, uid: string, o: OpcoesFatura): Promise<{ numero: number; chaves: string }> {
  const [cliente, avulsos, fech, apts] = argsFatura(c, o);
  return comoUsuario(db, uid, async () => {
    const { rows } = await db.query<{ numero: number; chaves: string }>(
      `select (r->>'numero')::int as numero,
              (select string_agg(k, ',' order by k) from jsonb_object_keys(r) k) as chaves
         from (select public.emitir_fatura($1, $2, null, $3::jsonb, current_date + 10, null, null,
                                           $4::uuid[], $5::uuid[]) as r) x`,
      [cliente, c.conta, avulsos, fech, apts],
    );
    return rows[0];
  });
}

async function previaHoras(db: PGlite, c: Cenario, uid: string, o: OpcoesFatura): Promise<{ total: number | string; itens: Array<Record<string, unknown>> }> {
  const [cliente, avulsos, fech, apts] = argsFatura(c, o);
  return comoUsuario(db, uid, async () => {
    const { rows } = await db.query<{ r: { total: number | string; itens: Array<Record<string, unknown>> } }>(
      `select public.previa_de_fatura($1, null, $2::jsonb, current_date + 10, $3::uuid[], $4::uuid[]) as r`,
      [cliente, avulsos, fech, apts],
    );
    return rows[0].r;
  });
}

async function itensDaFatura(db: PGlite, c: Cenario, numero: number): Promise<Array<{ id: string; descricao: string; valor: string; contrato_id: string | null; setor_id: string | null }>> {
  const { rows } = await db.query<{ id: string; descricao: string; valor: string; contrato_id: string | null; setor_id: string | null }>(
    `select fi.id, fi.descricao, fi.valor::text as valor, fi.contrato_id, fi.setor_id
       from public.fatura_itens fi join public.faturas f on f.id = fi.fatura_id
      where f.espaco_id = $1 and f.numero = $2 order by fi.descricao`, [c.espaco, numero]);
  return rows;
}

async function cenarioComExcedente(db: PGlite) {
  const c = await montarCenario(db);
  await parametrosSimples(db, c.espaco);
  const contrato = await contratoComPacote(db, c, { numero: 7, franquia: 1, teto: 0, validade: null, valorHora: 150 });
  const ch = await abrir(db, c, c.gestor, { contrato, setor: null });
  const p1 = await inicioDoPeriodo(db, 1);
  await apontar(db, c.gestor, ch, p1, 120);
  const f1 = await fechar(db, c.gestor, contrato, p1);
  return { c, contrato, ch, p1, f1 };
}

// ── C40 / C41 / C42 ─────────────────────────────────────────────────────────
test('C40: o excedente fechado vira UM item na emissao, grava fatura_item_id na MESMA transacao, e a previa mostra o MESMO item', async () => {
  const db = await bancoComMigrationsReais();
  const { c, contrato, f1, p1 } = await cenarioComExcedente(db);
  const previa = await previaHoras(db, c, c.gestor, { fechamentos: [f1] });
  const r = await emitirHoras(db, c, c.gestor, { fechamentos: [f1] });
  // D12: as SETE chaves de sempre, nenhuma a mais.
  expect(r.chaves).toBe('numero,parcelas_mantidas,parcelas_neutralizadas,pro_rata,retencoes,titulos,titulos_de_retencao');
  const itens = await itensDaFatura(db, c, r.numero);
  const { rows: d } = await db.query<{ d: string }>(`select to_char($1::date, 'DD/MM/YYYY') as d`, [p1]);
  expect(itens).toHaveLength(1);
  expect(itens[0]).toMatchObject({ valor: '150.00', contrato_id: contrato, setor_id: c.setorA });
  expect(itens[0].descricao).toMatch(new RegExp(`^Horas excedentes — Contrato #7 — ${d[0].d} a `));
  const { rows } = await db.query<{ item: string }>(`select fatura_item_id as item from public.contrato_fechamentos_horas where id = $1`, [f1]);
  expect(rows[0].item).toBe(itens[0].id);
  // Paridade N6: a previa listou a MESMA linha, com as MESMAS nove chaves de item.
  expect(previa.itens).toHaveLength(1);
  expect(Object.keys(previa.itens[0]).sort()).toEqual(
    ['competencia', 'contrato_numero', 'descricao', 'pro_rata_dias', 'pro_rata_dias_base', 'setor', 'valor', 'valor_integral', 'vencimento']);
  expect(previa.itens[0].descricao).toBe(itens[0].descricao);
  // R1: o mesmo fechamento NAO fatura duas vezes.
  const de_novo = await comoUsuario(db, c.gestor, () => erroDe(() => db.query(
    `select public.emitir_fatura($1, $2, null, null, current_date + 10, null, null, $3::uuid[], '{}')`, [c.cliente, c.conta, `{${f1}}`])));
  expect(de_novo.code).toBe('22023');
});

test('C41: tempo e material vira UM item POR CHAMADO -- horas x hora avulsa -- e trava os apontamentos', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  await parametrosSimples(db, c.espaco);
  await rpc(db, c.gestor, `public.definir_configuracao_suporte($1, 120)`, [c.espaco]);
  const ch = await abrir(db, c, c.gestor);
  const hoje = (await db.query<{ d: string }>(`select current_date::text as d`)).rows[0].d;
  const a1 = await apontar(db, c.gestor, ch, hoje, 60);
  const a2 = await apontar(db, c.gestor, ch, hoje, 30);
  const r = await emitirHoras(db, c, c.gestor, { apontamentos: [a1, a2] });
  const itens = await itensDaFatura(db, c, r.numero);
  const numero = (await chamado(db, ch)).numero;
  expect(itens).toEqual([expect.objectContaining({
    descricao: `Atendimento #${numero} — 1:30 × R$ 120,00`, valor: '180.00', contrato_id: null, setor_id: c.setorA })]);
  const { rows } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.apontamentos where id = any($1::uuid[]) and fatura_item_id = $2`, [`{${a1},${a2}}`, itens[0].id]);
  expect(rows[0].n).toBe(2);
  const corrigir = await comoUsuario(db, c.gestor, () => erroDe(() =>
    db.query(`select public.corrigir_apontamento($1, current_date, 10, 'x', true)`, [a1])));
  expect(corrigir.code).toBe('55000');
});

test('C42: sem valor_hora_avulsa as DUAS portas recusam o tempo e material com a MESMA mensagem -- e com o valor, respondem', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  await parametrosSimples(db, c.espaco);
  const ch = await abrir(db, c, c.gestor);
  const a = await apontar(db, c.gestor, ch, (await db.query<{ d: string }>(`select current_date::text as d`)).rows[0].d, 60);
  const [cliente, avulsos, fech, apts] = argsFatura(c, { apontamentos: [a] });
  const e1 = await comoUsuario(db, c.gestor, () => erroDe(() => db.query(
    `select public.emitir_fatura($1, $2, null, $3::jsonb, current_date + 10, null, null, $4::uuid[], $5::uuid[])`, [cliente, c.conta, avulsos, fech, apts])));
  const e2 = await comoUsuario(db, c.gestor, () => erroDe(() => db.query(
    `select public.previa_de_fatura($1, null, $2::jsonb, current_date + 10, $3::uuid[], $4::uuid[])`, [cliente, avulsos, fech, apts])));
  expect([e1.code, e2.code]).toEqual(['22023', '22023']);
  expect(e1.message).toBe(e2.message);
  expect(e1.message).toMatch(/hora avulsa/);
  await rpc(db, c.gestor, `public.definir_configuracao_suporte($1, 100)`, [c.espaco]);
  expect(Number((await previaHoras(db, c, c.gestor, { apontamentos: [a] })).total)).toBe(100);
});

// ── C43 / C44 / C45 ─────────────────────────────────────────────────────────
test('C43: cancelar_fatura devolve o excedente E o tempo e material a "a faturar"', async () => {
  const db = await bancoComMigrationsReais();
  const { c, f1 } = await cenarioComExcedente(db);
  await rpc(db, c.gestor, `public.definir_configuracao_suporte($1, 80)`, [c.espaco]);
  const avulso = await abrir(db, c, c.gestor);
  const a = await apontar(db, c.gestor, avulso, (await db.query<{ d: string }>(`select current_date::text as d`)).rows[0].d, 60);
  const r = await emitirHoras(db, c, c.gestor, { fechamentos: [f1], apontamentos: [a] });
  const { rows: fat } = await db.query<{ id: string }>(`select id from public.faturas where espaco_id = $1 and numero = $2`, [c.espaco, r.numero]);
  // O gestor nao tem creditar_fatura: quem anula e o dono.
  await rpc(db, c.dono, `public.cancelar_fatura($1, 'emitida para o cliente errado')`, [fat[0].id]);
  const { rows } = await db.query<{ f: string | null; a: string | null }>(
    `select (select fatura_item_id from public.contrato_fechamentos_horas where id = $1) as f,
            (select fatura_item_id from public.apontamentos where id = $2) as a`, [f1, a]);
  expect(rows[0]).toEqual({ f: null, a: null });
  const pendentes = await rpc<{ excedentes: unknown[]; atendimentos: unknown[] }>(db, c.gestor, `public.horas_a_faturar($1)`, [c.espaco]);
  expect([pendentes.excedentes.length, pendentes.atendimentos.length]).toEqual([1, 1]);
});

test('C44: reabrir fechamento JA FATURADO e recusado com 55000 -- e depois do cancelamento da fatura, passa', async () => {
  const db = await bancoComMigrationsReais();
  const { c, f1 } = await cenarioComExcedente(db);
  const r = await emitirHoras(db, c, c.gestor, { fechamentos: [f1] });
  const e = await comoUsuario(db, c.gestor, () => erroDe(() => db.query(`select public.reabrir_fechamento($1, 'erro')`, [f1])));
  expect(e.code).toBe('55000');
  const { rows: fat } = await db.query<{ id: string }>(`select id from public.faturas where espaco_id = $1 and numero = $2`, [c.espaco, r.numero]);
  await rpc(db, c.dono, `public.cancelar_fatura($1, 'refazer')`, [fat[0].id]);
  await rpc(db, c.gestor, `public.reabrir_fechamento($1, 'erro')`, [f1]);
});

```

🔴 **O C45 é o caso de SUCESSO de uma RPC: a chamada que deve passar vai por `rpc`, NUNCA por `erroDe` — `erroDe` LANÇA quando a consulta passa.**

```ts
test('C45: aditivo de ESCOPO muda o pacote a partir do periodo seguinte ao ultimo fechado -- e aditivo de outro tipo com pacote e recusado', async () => {
  const db = await bancoComMigrationsReais();
  const { c, contrato, ch, f1 } = await cenarioComExcedente(db);
  const sql = `public.registrar_aditivo_de_contrato($1, $2, null, $3::numeric, null, current_date, null, 'Pacote ampliado',
                                                    null, $4::numeric, 0, null, 200)`;
  const recusa = await comoUsuario(db, c.gestor, () => erroDe(() => db.query(`select ${sql}`, [contrato, 'valor', 2000, 20])));
  expect(recusa.code).toBe('22023');
  const numero = await rpc<number>(db, c.gestor, sql, [contrato, 'escopo', null, 20]);
  expect(numero).toBe(1);
  const { rows: ct } = await db.query<{ f: string; v: string }>(
    `select horas_franquia_periodo::text as f, valor_hora_excedente::text as v from public.contratos where id = $1`, [contrato]);
  expect(ct[0]).toEqual({ f: '20.00', v: '200.00' });
  const { rows: ad } = await db.query<{ f: string }>(
    `select pacote_horas_franquia_periodo::text as f from public.contrato_aditivos where contrato_id = $1 and numero = 1`, [contrato]);
  expect(ad[0].f).toBe('20.00');
  // O fechamento de P1 NAO foi reescrito; o de P2 nasce com a franquia nova.
  expect((await fechamento(db, f1)).consumido_horas).toBe('2.00');
  const { rows: f1row } = await db.query<{ f: string }>(`select franquia_horas::text as f from public.contrato_fechamentos_horas where id = $1`, [f1]);
  expect(f1row[0].f).toBe('1.00');
  const p2 = await inicioDoPeriodo(db, 2);
  await apontar(db, c.gestor, ch, p2, 60);
  const f2 = await fechar(db, c.gestor, contrato, p2);
  const { rows: f2row } = await db.query<{ f: string }>(`select franquia_horas::text as f from public.contrato_fechamentos_horas where id = $1`, [f2]);
  expect(f2row[0].f).toBe('20.00');
});

// ── C46 / C47 / C48 / C49 ───────────────────────────────────────────────────
/**
 * Contrato NASCIDO DE PEDIDO APROVADO, com pacote -- o unico que tem parcelas de
 * pedido vivas para a D3 apagar. Caminho real de `contratoDePedidoAprovado`
 * (`migration-0060.spec.ts:267-316`), pelo dono.
 */
async function contratoDePedidoComPacote(db: PGlite, c: Cenario): Promise<{ contrato: string; pedido: string }> {
  const { rows: op } = await db.query<{ id: string }>(
    `insert into public.oportunidades (espaco_id, cliente_id, titulo, estagio)
     values ($1, $2, 'Negocio com pacote', 'ganho') returning id`,
    [c.espaco, c.cliente],
  );
  const pedido = await comoUsuario(db, c.dono, async () => {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.pedidos (espaco_id, cliente_id, oportunidade_id, conta_id, setor_id, desconto_pct, condicao_dias)
       values ($1, $2, $3, $4, $5, 0, '{30,60,90,120}'::integer[]) returning id`,
      [c.espaco, c.cliente, op[0].id, c.conta, c.setorA],
    );
    await db.query(
      `insert into public.pedido_itens (espaco_id, pedido_id, ordem, descricao, quantidade, valor_unitario)
       values ($1, $2, 0, 'Implantacao', 1, 4000)`,
      [c.espaco, rows[0].id],
    );
    await db.query(`select public.aprovar_pedido($1)`, [rows[0].id]);
    return rows[0].id;
  });
  const contrato = await rpc<string>(db, c.dono, `public.criar_contrato_do_pedido($1)`, [pedido]);
  //  Ainda RASCUNHO: o congelamento nao alcanca. Mensal, com pacote, inicio quatro meses atras.
  await db.query(
    `update public.contratos
        set periodicidade = 'mensal', valor_periodo = 1000,
            data_inicio = (date_trunc('month', current_date) - interval '4 months')::date,
            horas_franquia_periodo = 1, saldo_teto_percentual = 0, valor_hora_excedente = 150
      where id = $1`,
    [contrato],
  );
  await db.exec(`
    begin;
    select set_config('contratos.motor', 'on', true);
    update public.contratos set status = 'vigente', vigente_desde = data_inicio where id = '${contrato}';
    commit;`);
  return { contrato, pedido };
}

test('C47: fatura SO de horas emite e NAO dispara a D3 -- as parcelas do pedido seguem vivas; a primeira fatura de COBRANCA do mesmo contrato dispara, na previa e na emissao (D5)', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  await parametrosSimples(db, c.espaco);

  //  A guarda 8 olha as QUATRO listas: vazias continuam recusadas com a mensagem de sempre.
  const vazia = await comoUsuario(db, c.dono, () => erroDe(() => db.query(
    `select public.emitir_fatura($1, $2, null, null, current_date + 10, null, null, '{}', '{}')`, [c.cliente, c.conta])));
  expect(vazia.code).toBe('22023');
  expect(vazia.message).toBe('a fatura precisa de ao menos uma cobrança ou um item avulso');

  const { contrato, pedido } = await contratoDePedidoComPacote(db, c);
  const parcelasVivas = async () => (await db.query<{ n: number }>(
    `select count(*)::int as n from public.pedido_parcelas where pedido_id = $1 and transacao_id is not null`, [pedido])).rows[0].n;
  expect(await parcelasVivas()).toBe(4); // ancora: HA o que a D3 apagaria

  const ch = await abrir(db, c, c.dono, { contrato, setor: null });
  const p1 = await inicioDoPeriodo(db, 1);
  await apontar(db, c.dono, ch, p1, 120);
  const f1 = await fechar(db, c.dono, contrato, p1);
  const numero = async (sql: string, params: unknown[]) => comoUsuario(db, c.dono, async () =>
    (await db.query<{ n: number }>(`select (${sql})::int as n`, params)).rows[0].n);

  //  NEGATIVA, NAS DUAS PORTAS: o item de horas NAO e "primeira fatura" do contrato.
  //  Vermelha se o recorte `x.cobranca_id is not null` (previa) ou `fi.cobranca_id is not null` (emissao) sumir.
  expect(await numero(
    `public.previa_de_fatura($1, null, null, current_date + 10, $2::uuid[], '{}') ->> 'parcelas_a_substituir'`,
    [c.cliente, `{${f1}}`])).toBe(0);
  expect(await numero(
    `public.emitir_fatura($1, $2, null, null, current_date + 10, null, null, $3::uuid[], '{}') ->> 'parcelas_neutralizadas'`,
    [c.cliente, c.conta, `{${f1}}`])).toBe(0);
  expect(await parcelasVivas()).toBe(4);

  //  ANCORA POSITIVA: a primeira fatura de COBRANCA ainda e "a primeira" -- o item
  // de horas ja emitido NAO conta no `v_primeira` -- e a D3 roda nas duas portas.
  //  Vermelha se o recorte `i.cobranca_id is not null` sumir de qualquer uma delas.
  await rpc(db, c.dono, `public.gerar_plano_de_cobranca($1, date_trunc('month', current_date)::date)`, [contrato]);
  const { rows: cob } = await db.query<{ id: string }>(
    `select id from public.contrato_cobrancas where contrato_id = $1 order by numero limit 1`, [contrato]);
  expect(await numero(
    `public.previa_de_fatura($1, $2::uuid[], null, current_date + 10) ->> 'parcelas_a_substituir'`,
    [c.cliente, `{${cob[0].id}}`])).toBe(4);
  expect(await numero(
    `public.emitir_fatura($1, $2, $3::uuid[], null, current_date + 10, null, null) ->> 'parcelas_neutralizadas'`,
    [c.cliente, c.conta, `{${cob[0].id}}`])).toBe(4);
  expect(await parcelasVivas()).toBe(0);
});

test('C48: o item de horas entra na BASE do tributo como servico -- o DAS do Simples incide sobre o excedente', async () => {
  const db = await bancoComMigrationsReais();
  const { c, f1 } = await cenarioComExcedente(db);
  const r = await emitirHoras(db, c, c.gestor, { fechamentos: [f1] });
  const { rows } = await db.query<{ tributo: string; base: string }>(
    `select ft.tributo::text as tributo, ft.base::text as base
       from public.fatura_tributos ft join public.faturas f on f.id = ft.fatura_id
      where f.espaco_id = $1 and f.numero = $2`, [c.espaco, r.numero]);
  expect(rows).toEqual([{ tributo: 'das', base: '150.00' }]);
});

test('C49: UMA assinatura por funcao republicada -- e a chamada de SETE argumentos da 0062 continua resolvendo', async () => {
  const db = await bancoComMigrationsReais();
  const { rows } = await db.query<{ nome: string; args: string }>(
    `select p.proname as nome, pg_get_function_identity_arguments(p.oid) as args
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.proname in ('emitir_fatura', 'previa_de_fatura', 'montar_linhas_de_fatura', 'cancelar_fatura', 'registrar_aditivo_de_contrato')
      order by p.proname`,
  );
  expect(rows.map((r) => r.nome)).toEqual(['cancelar_fatura', 'emitir_fatura', 'montar_linhas_de_fatura', 'previa_de_fatura', 'registrar_aditivo_de_contrato']);
  expect(rows.find((r) => r.nome === 'emitir_fatura')!.args).toBe(
    'p_cliente uuid, p_conta uuid, p_cobrancas uuid[], p_itens_avulsos jsonb, p_vencimento date, p_observacao text, p_contrato_origem uuid, p_fechamentos uuid[], p_apontamentos uuid[]');
  // A chamada LEGADA, exatamente como services/faturamento.ts a faz hoje.
  const c = await montarCenario(db);
  await parametrosSimples(db, c.espaco);
  const n = await rpc<{ numero: number }>(db, c.dono,
    `public.emitir_fatura($1, $2, null, $3::jsonb, current_date + 10, null, null)`,
    [c.cliente, c.conta, JSON.stringify([{ descricao: 'Servico avulso', valor: 500 }])]);
  expect(n.numero).toBe(1);
});
```

O caso **C46** (trava depois da fatura) está dentro do **C41** (o `corrigir_apontamento` → `55000`).

```
cd app && npx playwright test --project=unit tests/migration-0064.spec.ts
```
Esperado: **C1–C39b PASS, C40–C49 FAIL** (`42883`: as funções com a assinatura nova não existem). Cole.

- [ ] **Step 3: Escrever o Bloco T6 no marcador — os `drop`, as colunas do aditivo e as cinco funções**

Abaixo de `-- === Bloco T6: as CINCO republicacoes -- ESCRITO NA T6. NAO REMOVER. ===`:

```sql
--  AS CINCO REPUBLICACOES (7.8, D1 e D4 do plano). Os `drop` VEM ANTES: com a
-- lista de parametros nova, `create or replace` CRIARIA uma segunda funcao e
-- deixaria a antiga viva, chamavel, com a regra velha. `cancelar_fatura` NAO
-- muda de assinatura e por isso NAO tem drop.
drop function if exists public.emitir_fatura(uuid, uuid, uuid[], jsonb, date, text, uuid);
drop function if exists public.previa_de_fatura(uuid, uuid[], jsonb, date);
drop function if exists public.montar_linhas_de_fatura(uuid, uuid[], jsonb, date);
drop function if exists public.registrar_aditivo_de_contrato(uuid, text, numeric, numeric, date, date, text, text);

--  AS CINCO COLUNAS DE SNAPSHOT DO PACOTE NOVO NO ADITIVO (4.9). Nulas em todo
-- aditivo que nao mexe no pacote.
alter table public.contrato_aditivos add column if not exists pacote_politica_sla_id        uuid;
alter table public.contrato_aditivos add column if not exists pacote_horas_franquia_periodo numeric(8,2);
alter table public.contrato_aditivos add column if not exists pacote_saldo_teto_percentual  numeric(5,2);
alter table public.contrato_aditivos add column if not exists pacote_saldo_validade_periodos integer;
alter table public.contrato_aditivos add column if not exists pacote_valor_hora_excedente   numeric(12,2);
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'contrato_aditivos_pacote_so_escopo') then
    alter table public.contrato_aditivos add constraint contrato_aditivos_pacote_so_escopo
      check (tipo = 'escopo'
             or num_nonnulls(pacote_politica_sla_id, pacote_horas_franquia_periodo, pacote_saldo_teto_percentual,
                             pacote_saldo_validade_periodos, pacote_valor_hora_excedente) = 0);
  end if;
  --  A POLITICA DO SNAPSHOT EXISTE (revisao M12). `restrict`: politica nao se
  -- apaga, se inativa -- e o aditivo e trilha.
  if not exists (select 1 from pg_constraint where conname = 'fk_aditivo_pacote_politica') then
    alter table public.contrato_aditivos add constraint fk_aditivo_pacote_politica
      foreign key (espaco_id, pacote_politica_sla_id) references public.politicas_sla (espaco_id, id)
      on delete restrict;
  end if;
end $$;
```

**3-a. `montar_linhas_de_fatura`.** Copie `0060_faturamento.sql:670-1045` inteiro para logo abaixo e aplique **exatamente** estas edições:

(1) A assinatura e o `returns table` passam a ser:

```sql
create or replace function public.montar_linhas_de_fatura(
  p_cliente uuid, p_cobrancas uuid[], p_itens_avulsos jsonb, p_vencimento date,
  p_fechamentos uuid[] default '{}'::uuid[], p_apontamentos uuid[] default '{}'::uuid[])
returns table (
  espaco_id          uuid,
  cobranca_id        uuid,
  contrato_id        uuid,
  setor_id           uuid,
  competencia        date,
  vencimento         date,
  descricao          text,
  valor              numeric(14,2),
  valor_integral     numeric(14,2),
  pro_rata_dias      integer,
  pro_rata_dias_base integer,
  --  0064 -- DE ONDE A LINHA DE HORAS VEIO. NULOS na cobranca e no avulso;
  -- `emitir_fatura` le as duas para gravar a volta na MESMA transacao (7.6/7.7).
  fechamento_id      uuid,
  apontamento_ids    uuid[]
)
```

(2) No `declare`, **depois** de `c_periodicidade`, acrescente:

```sql
  --  0064 -- AS MENSAGENS DAS GUARDAS 10-B (fechamentos) E 10-C (apontamentos).
  c_fech_repetido      constant text := U&'o mesmo fechamento de horas aparece duas vezes na sele\00E7\00E3o';
  c_fech_inexistente   constant text := U&'um dos fechamentos de horas selecionados n\00E3o existe';
  c_fech_alheio        constant text := U&'um dos fechamentos de horas \00E9 de contrato de outro cliente';
  c_fech_nao_fechado   constant text := U&'um dos per\00EDodos de horas n\00E3o est\00E1 fechado';
  c_fech_sem_excedente constant text := U&'um dos fechamentos n\00E3o tem horas excedentes a faturar';
  c_fech_faturado      constant text := U&'um dos fechamentos de horas j\00E1 foi faturado';
  c_apt_repetido       constant text := U&'o mesmo apontamento aparece duas vezes na sele\00E7\00E3o';
  c_apt_inexistente    constant text := U&'um dos apontamentos selecionados n\00E3o existe';
  c_apt_alheio         constant text := U&'um dos apontamentos \00E9 de chamado de outro cliente';
  c_apt_com_contrato   constant text :=
    U&'um dos apontamentos \00E9 de chamado com contrato -- as horas dele saem pelo fechamento do per\00EDodo';
  c_apt_nao_faturavel  constant text := U&'um dos apontamentos n\00E3o \00E9 fatur\00E1vel';
  c_apt_travado        constant text := U&'um dos apontamentos j\00E1 foi fechado ou faturado';
  c_apt_cancelado      constant text := U&'um dos apontamentos \00E9 de chamado cancelado';
  c_sem_valor_hora     constant text :=
    U&'esta empresa ainda n\00E3o tem o valor da hora avulsa -- informe em Perfil \203A Suporte antes de faturar atendimento sem contrato';
  c_travessao          constant text := U&' \2014 ';
  c_vezes              constant text := U&' \00D7 ';
  v_fh                 record;
  v_at                 record;
  v_valor_hora         numeric(12,2);
```

(3) A primeira linha depois de `begin`:

```sql
  -- 0064 -- montar_linhas_de_fatura republicada: as linhas de horas (7.6/7.7).
```

(4) A **guarda 8** passa a olhar as QUATRO listas — a mensagem **não muda**:

```sql
  if coalesce(array_length(p_cobrancas, 1), 0) = 0
     and coalesce(array_length(p_fechamentos, 1), 0) = 0
     and coalesce(array_length(p_apontamentos, 1), 0) = 0
     and (p_itens_avulsos is null
          or (pg_catalog.jsonb_typeof(p_itens_avulsos) = 'array'
              and pg_catalog.jsonb_array_length(p_itens_avulsos) = 0)) then
    raise exception '%', c_sem_linhas using errcode = '22023';
  end if;
```

(5) **Depois do `end if;` que fecha a GUARDA 10** (antes do comentário `A MONTAGEM, EM MEMORIA`), as guardas novas:

```sql
  --  0064 -- GUARDA 10-B: OS FECHAMENTOS DE HORAS (7.6). Vazio e nulo SAO DADO.
  if coalesce(array_length(p_fechamentos, 1), 0) > 0 then
    select count(distinct u.x) into v_n from pg_catalog.unnest(p_fechamentos) as u(x);
    if v_n <> array_length(p_fechamentos, 1) then
      raise exception '%', c_fech_repetido using errcode = '22023';
    end if;
    select count(*) into v_n from public.contrato_fechamentos_horas fh
     where fh.espaco_id = v_espaco and fh.id = any (p_fechamentos);
    if v_n <> array_length(p_fechamentos, 1) then
      raise exception '%', c_fech_inexistente using errcode = '22023';
    end if;
    if exists (select 1 from public.contrato_fechamentos_horas fh
                 join public.contratos ct on ct.id = fh.contrato_id
                where fh.id = any (p_fechamentos) and ct.cliente_id <> p_cliente) then
      raise exception '%', c_fech_alheio using errcode = '22023';
    end if;
    if exists (select 1 from public.contrato_fechamentos_horas fh
                where fh.id = any (p_fechamentos) and fh.situacao <> 'fechado') then
      raise exception '%', c_fech_nao_fechado using errcode = '22023';
    end if;
    if exists (select 1 from public.contrato_fechamentos_horas fh
                where fh.id = any (p_fechamentos) and fh.valor_excedente <= 0) then
      raise exception '%', c_fech_sem_excedente using errcode = '22023';
    end if;
    if exists (select 1 from public.contrato_fechamentos_horas fh
                where fh.id = any (p_fechamentos) and fh.fatura_item_id is not null) then
      raise exception '%', c_fech_faturado using errcode = '22023';
    end if;
  end if;

  --  0064 -- GUARDA 10-C: OS APONTAMENTOS DE TEMPO E MATERIAL (7.7).
  if coalesce(array_length(p_apontamentos, 1), 0) > 0 then
    select count(distinct u.x) into v_n from pg_catalog.unnest(p_apontamentos) as u(x);
    if v_n <> array_length(p_apontamentos, 1) then
      raise exception '%', c_apt_repetido using errcode = '22023';
    end if;
    select count(*) into v_n from public.apontamentos a
     where a.espaco_id = v_espaco and a.id = any (p_apontamentos) and a.chamado_id is not null;
    if v_n <> array_length(p_apontamentos, 1) then
      raise exception '%', c_apt_inexistente using errcode = '22023';
    end if;
    if exists (select 1 from public.apontamentos a join public.chamados ch on ch.id = a.chamado_id
                where a.id = any (p_apontamentos) and ch.cliente_id <> p_cliente) then
      raise exception '%', c_apt_alheio using errcode = '22023';
    end if;
    if exists (select 1 from public.apontamentos a join public.chamados ch on ch.id = a.chamado_id
                where a.id = any (p_apontamentos) and ch.contrato_id is not null) then
      raise exception '%', c_apt_com_contrato using errcode = '22023';
    end if;
    if exists (select 1 from public.apontamentos a where a.id = any (p_apontamentos) and not a.faturavel) then
      raise exception '%', c_apt_nao_faturavel using errcode = '22023';
    end if;
    if exists (select 1 from public.apontamentos a where a.id = any (p_apontamentos)
                  and (a.fechamento_id is not null or a.fatura_item_id is not null)) then
      raise exception '%', c_apt_travado using errcode = '22023';
    end if;
    if exists (select 1 from public.apontamentos a join public.chamados ch on ch.id = a.chamado_id
                where a.id = any (p_apontamentos) and ch.status = 'cancelado') then
      raise exception '%', c_apt_cancelado using errcode = '22023';
    end if;
    select sc.valor_hora_avulsa into v_valor_hora
      from public.suporte_configuracoes sc where sc.espaco_id = v_espaco;
    if v_valor_hora is null then
      raise exception '%', c_sem_valor_hora using errcode = '22023';
    end if;
  end if;
```

(6) Nos **dois** laços existentes (cobranças e avulsos), **imediatamente antes de cada `return next;`**:

```sql
      fechamento_id   := null;
      apontamento_ids := null;
```

(7) **Depois do `end if;` que fecha o bloco dos avulsos** (antes da GUARDA 4):

```sql
  --  0064 -- AS HORAS EXCEDENTES (7.6): UMA linha por fechamento, com contrato
  -- e setor DO CONTRATO -- e por isso a guarda 4 (alcada por setor) e a 5
  -- (contrato em curso ou encerrado) valem para elas pelo mesmo laco de baixo.
  if coalesce(array_length(p_fechamentos, 1), 0) > 0 then
    for v_fh in
      select fh.id as fech_id, fh.contrato_id as ct_id, fh.periodo_inicio as ini, fh.periodo_fim as fim,
             fh.valor_excedente as val, ct.setor_id as setor, ct.numero as ct_numero
        from public.contrato_fechamentos_horas fh
        join public.contratos ct on ct.id = fh.contrato_id
       where fh.id = any (p_fechamentos)
       order by fh.periodo_inicio, ct.numero
    loop
      espaco_id          := v_espaco;
      cobranca_id        := null;
      contrato_id        := v_fh.ct_id;
      setor_id           := v_fh.setor;
      competencia        := v_fh.ini;
      vencimento         := p_vencimento;
      descricao          := 'Horas excedentes' || c_travessao || 'Contrato #' || coalesce(v_fh.ct_numero::text, '?')
                            || c_travessao || pg_catalog.to_char(v_fh.ini, 'DD/MM/YYYY')
                            || ' a ' || pg_catalog.to_char(v_fh.fim, 'DD/MM/YYYY');
      valor              := v_fh.val;
      valor_integral     := v_fh.val;
      pro_rata_dias      := null;
      pro_rata_dias_base := null;
      fechamento_id      := v_fh.fech_id;
      apontamento_ids    := null;
      v_total := v_total + valor;
      if v_fh.setor is null then
        v_sem_setor := true;
      elsif not (v_fh.setor = any (v_setores)) then
        v_setores := v_setores || v_fh.setor;
      end if;
      if not (v_fh.ct_id = any (v_contratos)) then
        v_contratos := v_contratos || v_fh.ct_id;
      end if;
      return next;
    end loop;
  end if;

  --  0064 -- O TEMPO E MATERIAL (7.7): UM item POR CHAMADO (14.8), horas
  -- CORRIDAS apontadas x hora avulsa -- o fator de consumo e do pacote, nao da
  -- hora avulsa. `contrato_id` NULO (avulso, 10.1), setor DO CHAMADO.
  if coalesce(array_length(p_apontamentos, 1), 0) > 0 then
    for v_at in
      select ch.id as ch_id, ch.numero as ch_numero, ch.setor_id as setor,
             sum(a.minutos)::integer as mins, array_agg(a.id order by a.id) as ids
        from public.apontamentos a
        join public.chamados ch on ch.id = a.chamado_id
       where a.id = any (p_apontamentos)
       group by ch.id, ch.numero, ch.setor_id
       order by ch.numero
    loop
      espaco_id          := v_espaco;
      cobranca_id        := null;
      contrato_id        := null;
      setor_id           := v_at.setor;
      competencia        := null;
      vencimento         := p_vencimento;
      descricao          := 'Atendimento #' || v_at.ch_numero::text || c_travessao
                            || (v_at.mins / 60)::text || ':' || pg_catalog.lpad((v_at.mins % 60)::text, 2, '0')
                            || c_vezes || 'R$ '
                            || pg_catalog.replace(pg_catalog.to_char(v_valor_hora, 'FM999999990.00'), '.', ',');
      valor              := round(v_at.mins * v_valor_hora / 60.0, 2);
      valor_integral     := valor;
      pro_rata_dias      := null;
      pro_rata_dias_base := null;
      fechamento_id      := null;
      apontamento_ids    := v_at.ids;
      v_total := v_total + valor;
      if not (v_at.setor = any (v_setores)) then
        v_setores := v_setores || v_at.setor;
      end if;
      return next;
    end loop;
  end if;
```

(8) O comentário, depois do `end $$;`:

```sql
comment on function public.montar_linhas_de_fatura(uuid, uuid[], jsonb, date, uuid[], uuid[]) is
  'Monta, EM MEMORIA, uma linha por item da fatura (8.3-A da 0060) -- desde a 0064 tambem as linhas de HORAS: uma por fechamento com excedente (7.6) e uma por chamado de tempo e material (7.7), com fechamento_id/apontamento_ids para a emissao gravar a volta na mesma transacao. As guardas compartilhadas da 0060 mais a 10-B (fechamentos) e a 10-C (apontamentos e valor da hora avulsa). A guarda 8 olha as QUATRO listas com a mesma mensagem. E A GARANTIA ESTRUTURAL DE N6. Republicada pela 0064 com drop da assinatura de quatro tipos. SEM EXECUTE PARA NINGUEM.';
```

**3-b. `emitir_fatura`.** Copie `0062_fiscal.sql:2058-2476` e aplique:

(1) Assinatura:

```sql
create or replace function public.emitir_fatura(
  p_cliente uuid, p_conta uuid, p_cobrancas uuid[], p_itens_avulsos jsonb,
  p_vencimento date, p_observacao text, p_contrato_origem uuid,
  p_fechamentos uuid[] default '{}'::uuid[], p_apontamentos uuid[] default '{}'::uuid[])
returns jsonb   --  as SETE chaves de sempre (D12 do plano: nenhuma a mais)
```

(2) No `declare`, depois de `v_r record;`:

```sql
  v_h        record;
  v_item     uuid;
```

(3) A primeira linha depois de `begin`: `  -- 0064 -- emitir_fatura republicada: as horas viram item na MESMA transacao (7.6/7.7).`

(4) **Logo depois** de `perform 1 from public.clientes cl where cl.id = p_cliente for update;`:

```sql
  --  0064 -- TRAVAR AS HORAS SELECIONADAS antes da montagem, para que as guardas
  -- 10-B/10-C leiam sob a trava e duas emissoes simultaneas nao faturem a mesma hora (R1).
  perform 1 from public.contrato_fechamentos_horas fh where fh.id = any (p_fechamentos) for update;
  perform 1 from public.apontamentos a where a.id = any (p_apontamentos) for update;
```

(5) A chamada da montagem (`0062:2147`) passa a:

```sql
    from public.montar_linhas_de_fatura(p_cliente, p_cobrancas, p_itens_avulsos, p_vencimento,
                                        p_fechamentos, p_apontamentos) l;
```

(6) O `insert into public.fatura_itens … select … from jsonb_to_recordset(v_linhas) as x(...)` dos PASSOS 4 e 5 (`0062:2204-2213`) ganha as duas colunas no recordset e um `where`, e **logo depois dele** entra o laço das horas:

```sql
  insert into public.fatura_itens
    (espaco_id, fatura_id, cobranca_id, contrato_id, setor_id, competencia,
     vencimento, descricao, valor, valor_integral, pro_rata_dias, pro_rata_dias_base)
  select v_espaco, v_fatura, x.cobranca_id, x.contrato_id, x.setor_id, x.competencia,
         x.vencimento, x.descricao, x.valor, x.valor_integral,
         x.pro_rata_dias, x.pro_rata_dias_base
    from pg_catalog.jsonb_to_recordset(v_linhas)
      as x(cobranca_id uuid, contrato_id uuid, setor_id uuid, competencia date,
           vencimento date, descricao text, valor numeric, valor_integral numeric,
           pro_rata_dias integer, pro_rata_dias_base integer,
           fechamento_id uuid, apontamento_ids uuid[])
   where x.fechamento_id is null and x.apontamento_ids is null;

  --  0064 -- AS LINHAS DE HORAS, UMA A UMA, porque cada item precisa do PROPRIO
  -- id para a volta. A volta e conferida por `get diagnostics`: se alguem
  -- faturou a mesma hora entre a guarda e o update, 40001 e nada fica gravado (R1).
  for v_h in
    select x.contrato_id, x.setor_id, x.competencia, x.vencimento, x.descricao,
           x.valor, x.valor_integral, x.fechamento_id, x.apontamento_ids
      from pg_catalog.jsonb_to_recordset(v_linhas)
        as x(contrato_id uuid, setor_id uuid, competencia date, vencimento date, descricao text,
             valor numeric, valor_integral numeric, fechamento_id uuid, apontamento_ids uuid[])
     where x.fechamento_id is not null or x.apontamento_ids is not null
     order by x.descricao
  loop
    insert into public.fatura_itens
      (espaco_id, fatura_id, cobranca_id, contrato_id, setor_id, competencia,
       vencimento, descricao, valor, valor_integral, pro_rata_dias, pro_rata_dias_base)
    values (v_espaco, v_fatura, null, v_h.contrato_id, v_h.setor_id, v_h.competencia,
            v_h.vencimento, v_h.descricao, v_h.valor, v_h.valor_integral, null, null)
    returning id into v_item;
    if v_h.fechamento_id is not null then
      update public.contrato_fechamentos_horas fh
         set fatura_item_id = v_item
       where fh.id = v_h.fechamento_id and fh.situacao = 'fechado' and fh.fatura_item_id is null;
      get diagnostics v_n = row_count;
      if v_n <> 1 then
        raise exception '%', c_corrida using errcode = '40001';
      end if;
    else
      update public.apontamentos a
         set fatura_item_id = v_item
       where a.id = any (v_h.apontamento_ids) and a.fechamento_id is null and a.fatura_item_id is null;
      get diagnostics v_n = row_count;
      if v_n <> array_length(v_h.apontamento_ids, 1) then
        raise exception '%', c_corrida using errcode = '40001';
      end if;
    end if;
  end loop;
```

(7) **A D3 (D5 do plano)** — no laço do PASSO 9 (`0062:2382-2388`) e no `exists` de `v_primeira` (`0062:2395-2399`), acrescente o recorte por cobrança:

```sql
  for v_c in
    select distinct ct.id as id, ct.pedido_id as pedido_id
      from public.fatura_itens fi
      join public.contratos ct on ct.id = fi.contrato_id
     where fi.fatura_id = v_fatura
       and fi.contrato_id is not null
       and fi.cobranca_id is not null   -- 0064 -- item de HORAS nao e "primeira fatura" do contrato (D5)
       and ct.pedido_id  is not null
  loop
    v_primeira := not exists (
      select 1 from public.fatura_itens i
       where i.espaco_id   = v_espaco
         and i.contrato_id = v_c.id
         and i.cobranca_id is not null   -- 0064 -- idem
         and i.fatura_id  <> v_fatura);
```

(8) O comentário, depois do `end $$;`:

```sql
comment on function public.emitir_fatura(uuid, uuid, uuid[], jsonb, date, text, uuid, uuid[], uuid[]) is
  'Emite a fatura do CLIENTE (10.4, N5), apurada pela 0062 (passo 6.5), e desde a 0064 com as HORAS: p_fechamentos (excedente de pacote, 7.6) e p_apontamentos (tempo e material, 7.7) viram itens pela MESMA montar_linhas_de_fatura, e fatura_item_id e gravado no fechamento e nos apontamentos NA MESMA TRANSACAO, conferido por get diagnostics (40001). A D3 so conta item de COBRANCA como primeira fatura do contrato. Devolve as MESMAS SETE chaves. Republicada pela 0064 com drop da assinatura de sete tipos; os dois parametros novos tem default vazio e a chamada de sete argumentos continua resolvendo.';
```

**3-c. `previa_de_fatura`.** Copie `0062_fiscal.sql:2482-2673` e aplique:

(1) Assinatura:

```sql
create or replace function public.previa_de_fatura(
  p_cliente uuid, p_cobrancas uuid[], p_itens_avulsos jsonb, p_vencimento date,
  p_fechamentos uuid[] default '{}'::uuid[], p_apontamentos uuid[] default '{}'::uuid[])
returns jsonb
```

(2) Primeira linha depois de `begin`: `  -- 0064 -- previa_de_fatura republicada: as MESMAS linhas de horas da emissao (N6).`

(3) A chamada da montagem (`0062:2514`):

```sql
    from public.montar_linhas_de_fatura(p_cliente, p_cobrancas, p_itens_avulsos, p_vencimento,
                                        p_fechamentos, p_apontamentos) l;
```

(4) A leitura da D3 (`0062:2622-2633`):

```sql
  for v_c in
    select distinct ct.id as id, ct.pedido_id as pedido_id
      from pg_catalog.jsonb_to_recordset(v_linhas) as x(contrato_id uuid, cobranca_id uuid)
      join public.contratos ct on ct.id = x.contrato_id
     where x.contrato_id is not null
       and x.cobranca_id is not null   -- 0064 -- D5
       and ct.pedido_id is not null
  loop
    v_primeira := not exists (
      select 1 from public.fatura_itens i
       where i.espaco_id = v_espaco and i.contrato_id = v_c.id
         and i.cobranca_id is not null);   -- 0064 -- D5
```

(5) O comentário:

```sql
comment on function public.previa_de_fatura(uuid, uuid[], jsonb, date, uuid[], uuid[]) is
  'A previa da fatura (8.6, N6), SO LE, pela MESMA montar_linhas_de_fatura que emitir_fatura chama -- desde a 0064 com as linhas de horas (7.6/7.7), que entram em itens com as MESMAS nove chaves. Tributos pela MESMA calcular_tributos_da_fatura com p_data_emissao := current_date (divida 226). A leitura da D3 so conta item de cobranca. Republicada pela 0064 com drop da assinatura de quatro tipos. NAO grava, NAO trava.';
```

**3-d. `cancelar_fatura`.** Copie `0062_fiscal.sql:2692-2910` **com a assinatura idêntica** e aplique:

(1) Primeira linha depois de `begin`: `  -- 0064 -- cancelar_fatura republicada: as horas voltam a "a faturar" (7.8).`

(2) **Logo depois** de `get diagnostics v_n = row_count;` do EFEITO 2 (`0062:2896`):

```sql
  --  EFEITO 2-B -- 0064 -- AS HORAS VOLTAM A "A FATURAR" (7.8). O excedente do
  -- fechamento e o tempo e material dos itens desta fatura perdem a trava de
  -- fatura; o fechamento continua `fechado`. Depois do `get diagnostics`, de
  -- proposito: o retorno continua contando SO as cobrancas.
  update public.contrato_fechamentos_horas fh
     set fatura_item_id = null
   where fh.fatura_item_id in (select fi.id from public.fatura_itens fi where fi.fatura_id = p_fatura);
  update public.apontamentos a
     set fatura_item_id = null
   where a.fatura_item_id in (select fi.id from public.fatura_itens fi where fi.fatura_id = p_fatura);
```

(3) O comentário: o texto de `0062:2913` com a frase acrescentada ao fim: `' Desde a 0064 tambem LIMPA fatura_item_id dos fechamentos de horas e dos apontamentos dos itens -- o excedente e o tempo e material voltam a a faturar (7.8). emitir_credito_de_fatura NAO muda (14.7).'`.

**3-e. `registrar_aditivo_de_contrato`.** Copie `0058_contratos_fase2.sql:276-471` e aplique:

(1) Assinatura:

```sql
create or replace function public.registrar_aditivo_de_contrato(
  p_contrato uuid, p_tipo text, p_percentual numeric, p_valor_novo numeric,
  p_data_fim_nova date, p_vigencia date, p_indice text, p_observacao text,
  p_politica_sla uuid default null, p_horas_franquia_periodo numeric default null,
  p_saldo_teto_percentual numeric default null, p_saldo_validade_periodos integer default null,
  p_valor_hora_excedente numeric default null)
returns integer
```

(2) No `declare`, depois de `v_valor_novo numeric(14,2);`:

```sql
  --  0064 -- O PACOTE DE HORAS POR ADITIVO DE ESCOPO (4.9).
  c_pacote_so_escopo constant text := U&'o pacote de horas s\00F3 muda por aditivo de escopo';
  c_pacote_politica  constant text := U&'a pol\00EDtica de SLA escolhida n\00E3o \00E9 desta empresa ou est\00E1 inativa';
  c_pacote_sem_franq constant text := U&'teto, validade e valor da hora s\00F3 existem com a franquia de horas';
  c_pacote_incompleto constant text :=
    U&'o pacote de horas precisa da franquia, do teto de saldo (0 = n\00E3o acumula) e do valor da hora excedente';
  c_pacote_validade  constant text := U&'com teto de saldo maior que zero, informe a validade em per\00EDodos';
  c_pacote_unica     constant text := U&'contrato de cobran\00E7a \00FAnica n\00E3o tem pacote de horas -- o pacote \00E9 recorrente';
  v_mexe_pacote boolean;
```

(3) Primeira linha depois de `begin`: `  -- 0064 -- registrar_aditivo_de_contrato republicada: o pacote de horas pelo aditivo de escopo.`

(4) A **GUARDA 4** (`0058:344`) passa a `if not coalesce(public.posso_gerir_contrato(v_espaco, v_contrato.setor_id), false) then` (doutrina do nulo).

(5) **Depois da GUARDA 9** (antes de `-- O EFEITO, EM DUAS METADES`):

```sql
  --  0064 -- GUARDA 10: O PACOTE. Os cinco nulos SAO DADO: o aditivo nao mexe no
  -- pacote. Qualquer um preenchido => so em aditivo de escopo, e a franquia
  -- decide as outras tres (a mesma coerencia de `contratos_pacote_coerente`).
  v_mexe_pacote := num_nonnulls(p_politica_sla, p_horas_franquia_periodo, p_saldo_teto_percentual,
                                p_saldo_validade_periodos, p_valor_hora_excedente) > 0;
  if v_mexe_pacote and p_tipo <> 'escopo' then
    raise exception '%', c_pacote_so_escopo using errcode = '22023';
  end if;
  if p_politica_sla is not null
     and not exists (select 1 from public.politicas_sla p
                      where p.id = p_politica_sla and p.espaco_id = v_espaco and p.ativa) then
    raise exception '%', c_pacote_politica using errcode = '22023';
  end if;
  if p_horas_franquia_periodo is null
     and (p_saldo_teto_percentual is not null or p_saldo_validade_periodos is not null
          or p_valor_hora_excedente is not null) then
    raise exception '%', c_pacote_sem_franq using errcode = '22023';
  end if;
  if p_horas_franquia_periodo is not null
     and (p_saldo_teto_percentual is null or p_valor_hora_excedente is null) then
    raise exception '%', c_pacote_incompleto using errcode = '22023';
  end if;
  if p_horas_franquia_periodo is not null and p_saldo_teto_percentual > 0 and p_saldo_validade_periodos is null then
    raise exception '%', c_pacote_validade using errcode = '22023';
  end if;
  if p_horas_franquia_periodo is not null and v_contrato.periodicidade = 'unica' then
    raise exception '%', c_pacote_unica using errcode = '22023';
  end if;
```

(6) O `insert into public.contrato_aditivos` ganha as cinco colunas **no fim** da lista e os cinco valores:

```sql
  insert into public.contrato_aditivos
    (espaco_id, contrato_id, numero, tipo, percentual,
     valor_anterior, valor_novo, data_fim_anterior, data_fim_nova,
     vigencia, indice, observacao, registrado_por,
     pacote_politica_sla_id, pacote_horas_franquia_periodo, pacote_saldo_teto_percentual,
     pacote_saldo_validade_periodos, pacote_valor_hora_excedente)
  values
    (v_espaco, p_contrato, v_numero, p_tipo,
     case when p_tipo = 'reajuste' then p_percentual else null end,
     v_contrato.valor_periodo, v_valor_novo,
     v_contrato.data_fim,
     case when p_tipo = 'prazo' then p_data_fim_nova else v_contrato.data_fim end,
     p_vigencia, p_indice, p_observacao, v_uid,
     --  0064 -- O PACOTE NOVO, como vai ficar no contrato (trilha do que mudou).
     case when v_mexe_pacote then coalesce(p_politica_sla, v_contrato.politica_sla_id) end,
     case when v_mexe_pacote then coalesce(p_horas_franquia_periodo, v_contrato.horas_franquia_periodo) end,
     case when v_mexe_pacote then case when p_horas_franquia_periodo is not null
                                       then p_saldo_teto_percentual else v_contrato.saldo_teto_percentual end end,
     case when v_mexe_pacote then case when p_horas_franquia_periodo is not null
                                       then p_saldo_validade_periodos else v_contrato.saldo_validade_periodos end end,
     case when v_mexe_pacote then case when p_horas_franquia_periodo is not null
                                       then p_valor_hora_excedente else v_contrato.valor_hora_excedente end end);
```

(7) **Depois do `end if;` do bloco `if p_tipo in ('reajuste', 'valor', 'prazo')`**:

```sql
  --  0064 -- O EFEITO NO PACOTE, NO ATO. "A partir do periodo seguinte ao
  -- ultimo fechado" (4.9) e CONSEQUENCIA, nao agendamento: o fechamento
  -- FOTOGRAFA a franquia no ato de fechar, entao todo periodo ja fechado
  -- guarda a antiga e todo periodo ainda aberto fecha com a nova. Nenhum
  -- fechamento e reescrito (C45).
  if v_mexe_pacote then
    perform pg_catalog.set_config('contratos.motor', 'on', true);
    update public.contratos
       set politica_sla_id         = coalesce(p_politica_sla, politica_sla_id),
           horas_franquia_periodo  = case when p_horas_franquia_periodo is not null then p_horas_franquia_periodo  else horas_franquia_periodo  end,
           saldo_teto_percentual   = case when p_horas_franquia_periodo is not null then p_saldo_teto_percentual   else saldo_teto_percentual   end,
           saldo_validade_periodos = case when p_horas_franquia_periodo is not null then p_saldo_validade_periodos else saldo_validade_periodos end,
           valor_hora_excedente    = case when p_horas_franquia_periodo is not null then p_valor_hora_excedente    else valor_hora_excedente    end
     where id = p_contrato;
  end if;
```

(8) O comentário:

```sql
comment on function public.registrar_aditivo_de_contrato(uuid, text, numeric, numeric, date, date, text, text, uuid, numeric, numeric, integer, numeric) is
  'Registra um aditivo (6.5) e aplica o efeito NO ATO (divida 180). Desde a 0064, o aditivo de ESCOPO aceita os cinco parametros do pacote de horas (politica de SLA, franquia, teto, validade, valor da hora excedente), grava o snapshot nas colunas pacote_* e muda o contrato: periodo ja fechado guarda a franquia antiga pela foto, periodo aberto fecha com a nova. A guarda 4 passa a coalesce (doutrina do nulo). Republicada pela 0064 com drop da assinatura de oito tipos.';
```

- [ ] **Step 4: Grants, o Bloco M-T6, o down e os dois rollbacks anteriores**

Abaixo de `-- === Bloco GRANTS-T6 ===`:

```sql
revoke all on function public.montar_linhas_de_fatura(uuid, uuid[], jsonb, date, uuid[], uuid[]) from public, anon, authenticated;

revoke all on function public.emitir_fatura(uuid, uuid, uuid[], jsonb, date, text, uuid, uuid[], uuid[]) from public, anon, authenticated;
revoke all on function public.previa_de_fatura(uuid, uuid[], jsonb, date, uuid[], uuid[]) from public, anon, authenticated;
revoke all on function public.cancelar_fatura(uuid, text) from public, anon, authenticated;
revoke all on function public.registrar_aditivo_de_contrato(uuid, text, numeric, numeric, date, date, text, text, uuid, numeric, numeric, integer, numeric) from public, anon, authenticated;
grant execute on function public.emitir_fatura(uuid, uuid, uuid[], jsonb, date, text, uuid, uuid[], uuid[]) to authenticated;
grant execute on function public.previa_de_fatura(uuid, uuid[], jsonb, date, uuid[], uuid[]) to authenticated;
grant execute on function public.cancelar_fatura(uuid, text) to authenticated;
grant execute on function public.registrar_aditivo_de_contrato(uuid, text, numeric, numeric, date, date, text, text, uuid, numeric, numeric, integer, numeric) to authenticated;
```

Abaixo de `-- === Bloco M-T6 ===`:

```sql
do $$
declare
  v_n    integer;
  v_tab  text;
  v_args text;
  c_cinco constant text[] := array['montar_linhas_de_fatura', 'emitir_fatura', 'previa_de_fatura',
                                   'cancelar_fatura', 'registrar_aditivo_de_contrato'];
begin
  -- M16. UMA ASSINATURA POR NOME -- a sobrecarga silenciosa (R6).
  foreach v_tab in array c_cinco loop
    select count(*) into v_n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = v_tab;
    if v_n <> 1 then raise exception '0064 M16: % tem % assinaturas -- sobrecarga viva', v_tab, v_n; end if;
  end loop;

  -- M17. O MARCADOR `-- 0064 ` NO CORPO DAS CINCO. O espaco depois de 0064 e parte dele.
  foreach v_tab in array c_cinco loop
    select count(*) into v_n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = v_tab
       and pg_catalog.pg_get_functiondef(p.oid) like '%-- 0064 %';
    if v_n <> 1 then raise exception '0064 M17: % sem o marcador 0064 -- foi republicada de verdade?', v_tab; end if;
  end loop;

  -- M18. AS LISTAS DE TIPOS NOVAS, EXATAS.
  select pg_catalog.pg_get_function_identity_arguments(p.oid) into v_args
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'emitir_fatura';
  if v_args is distinct from 'p_cliente uuid, p_conta uuid, p_cobrancas uuid[], p_itens_avulsos jsonb, p_vencimento date, p_observacao text, p_contrato_origem uuid, p_fechamentos uuid[], p_apontamentos uuid[]' then
    raise exception '0064 M18: emitir_fatura com assinatura %', v_args;
  end if;
  select pg_catalog.pg_get_function_identity_arguments(p.oid) into v_args
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'previa_de_fatura';
  if v_args is distinct from 'p_cliente uuid, p_cobrancas uuid[], p_itens_avulsos jsonb, p_vencimento date, p_fechamentos uuid[], p_apontamentos uuid[]' then
    raise exception '0064 M18: previa_de_fatura com assinatura %', v_args;
  end if;
  select pg_catalog.pg_get_function_identity_arguments(p.oid) into v_args
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'registrar_aditivo_de_contrato';
  if v_args is distinct from 'p_contrato uuid, p_tipo text, p_percentual numeric, p_valor_novo numeric, p_data_fim_nova date, p_vigencia date, p_indice text, p_observacao text, p_politica_sla uuid, p_horas_franquia_periodo numeric, p_saldo_teto_percentual numeric, p_saldo_validade_periodos integer, p_valor_hora_excedente numeric' then
    raise exception '0064 M18: registrar_aditivo_de_contrato com assinatura %', v_args;
  end if;

  -- M19. AS CINCO COLUNAS DE SNAPSHOT EM contrato_aditivos E A CONSTRAINT.
  select count(*) into v_n from information_schema.columns
   where table_schema = 'public' and table_name = 'contrato_aditivos' and column_name like 'pacote\_%';
  if v_n <> 5 then raise exception '0064 M19: contrato_aditivos tem % colunas pacote_, esperava 5', v_n; end if;
  if not exists (select 1 from pg_constraint where conname = 'contrato_aditivos_pacote_so_escopo') then
    raise exception '0064 M19: falta contrato_aditivos_pacote_so_escopo';
  end if;

  -- M20. A D3 SO CONTA ITEM DE COBRANCA (D5): as DUAS pernas (o laco e o
  --     `v_primeira`) nas DUAS portas, cada uma conferida sozinha. `\m` e INICIO
  --     DE PALAVRA: `\mi\.cobranca_id` NAO casa dentro de `fi.cobranca_id` --
  --     sem ele, apagar o recorte do `v_primeira` deixava esta assercao verde.
  foreach v_tab in array array['emitir_fatura|\mfi\.cobranca_id is not null',
                               'emitir_fatura|\mi\.cobranca_id is not null',
                               'previa_de_fatura|\mx\.cobranca_id is not null',
                               'previa_de_fatura|\mi\.cobranca_id is not null'] loop
    select count(*) into v_n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = split_part(v_tab, '|', 1)
       and pg_catalog.pg_get_functiondef(p.oid) ~ split_part(v_tab, '|', 2);
    if v_n <> 1 then
      raise exception '0064 M20: % sem o recorte % da D3 (D5)', split_part(v_tab, '|', 1), split_part(v_tab, '|', 2);
    end if;
  end loop;

  -- M13/M14/M15 (lista da T6).
  select count(*) into v_n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = any (c_cinco)
     and p.prosecdef and not coalesce(p.proconfig @> array['search_path=""'], false);
  if v_n <> 0 then raise exception '0064 M13: % republicadas sem search_path vazio', v_n; end if;
  select count(*) into v_n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = any (c_cinco)
     and pg_catalog.pg_get_functiondef(p.oid) ~* '\mnot\s+public\.(posso_no_setor|posso_gerir_contrato|membro_pode_no_setor|contrato_em_vigor_em)';
  if v_n <> 0 then raise exception '0064 M14: % republicadas com checagem sem coalesce', v_n; end if;
  select count(*) into v_n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = any (array['emitir_fatura', 'previa_de_fatura', 'cancelar_fatura', 'registrar_aditivo_de_contrato'])
     and ( not has_function_privilege('authenticated', p.oid, 'EXECUTE')
           or has_function_privilege('anon', p.oid, 'EXECUTE')
           or p.proacl is null
           or exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0 and a.privilege_type = 'EXECUTE') );
  if v_n <> 0 then raise exception '0064 M15: % republicadas com execute fora do desenho', v_n; end if;
  select count(*) into v_n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'montar_linhas_de_fatura'
     and ( has_function_privilege('authenticated', p.oid, 'EXECUTE') or p.proacl is null );
  if v_n <> 0 then raise exception '0064 M15: montar_linhas_de_fatura com execute para authenticated'; end if;
end $$;
```

Abaixo de `-- === DOWN-T6 … ===` em `0064_down.sql`:

```sql
--  AS CINCO VOLTAM A VERSAO VIVA ANTERIOR, COM O CORPO COPIADO -- nunca
-- referenciado: um down que dependa de outro arquivo nao roda quando mais precisa.
drop function if exists public.emitir_fatura(uuid, uuid, uuid[], jsonb, date, text, uuid, uuid[], uuid[]);
drop function if exists public.previa_de_fatura(uuid, uuid[], jsonb, date, uuid[], uuid[]);
drop function if exists public.montar_linhas_de_fatura(uuid, uuid[], jsonb, date, uuid[], uuid[]);
drop function if exists public.registrar_aditivo_de_contrato(uuid, text, numeric, numeric, date, date, text, text, uuid, numeric, numeric, integer, numeric);
alter table public.contrato_aditivos drop constraint if exists fk_aditivo_pacote_politica;
alter table public.contrato_aditivos drop constraint if exists contrato_aditivos_pacote_so_escopo;
alter table public.contrato_aditivos drop column if exists pacote_valor_hora_excedente;
alter table public.contrato_aditivos drop column if exists pacote_saldo_validade_periodos;
alter table public.contrato_aditivos drop column if exists pacote_saldo_teto_percentual;
alter table public.contrato_aditivos drop column if exists pacote_horas_franquia_periodo;
alter table public.contrato_aditivos drop column if exists pacote_politica_sla_id;
```

e, **logo abaixo**, os cinco corpos colados **literalmente** das fontes vivas, cada um com o seu `comment on` original e o seu `revoke`/`grant` original: `0060_faturamento.sql:670-1048` (montar), `0062_fiscal.sql:2058-2479` (emitir), `0062_fiscal.sql:2482-2676` (prévia), `0062_fiscal.sql:2692-2913` (cancelar) e `0058_contratos_fase2.sql:276-474` (aditivo); e os grants de assinatura antiga copiados de `0062_fiscal.sql:3751-3767` e `0058_contratos_fase2.sql:890,893`, mais `revoke all on function public.montar_linhas_de_fatura(uuid, uuid[], jsonb, date) from public, anon, authenticated;`.

`rollback/0058_down.sql:70` — **acrescentar, na linha de cima**:

```sql
-- 0064 (Suporte) republicou esta RPC com TREZE parametros. Sem esta linha o
-- drop de oito tipos abaixo nao acha nada e a funcao da 0064 fica viva.
drop function if exists public.registrar_aditivo_de_contrato(uuid, text, numeric, numeric, date, date, text, text, uuid, numeric, numeric, integer, numeric);
```

`rollback/0062_down.sql` — no cabeçalho, depois da linha `-- ROLLBACK DA 0062 -- ESTE ARQUIVO NAO E UMA MIGRATION.`:

```sql
--
-- 🔴 COM A 0064 APLICADA, RODE A 0064_down ANTES DESTE ARQUIVO. A 0064
-- republicou emitir_fatura, previa_de_fatura e montar_linhas_de_fatura com
-- assinatura NOVA; os `create or replace` de assinatura antiga abaixo criariam
-- SOBRECARGA ao lado delas.
```

⚠️ **ASCII puro no `0062_down.sql`**: troque o `🔴` do bloco acima por `ATENCAO --` ao colar.

- [ ] **Step 5: Rodar e ver verde — o arquivo novo, os vizinhos e o front de faturamento**

```
cd app && npx playwright test --project=unit tests/migration-0064.spec.ts tests/migration-0062.spec.ts tests/migration-0060.spec.ts tests/migration-0058.spec.ts tests/migration-0057.spec.ts
```
Esperado: **PASS** nos cinco. 🔴 **Se um caso da `0060`/`0062` que chama `emitir_fatura`/`previa_de_fatura` com sete/quatro argumentos falhar com `42725` (ambiguous) ou `42883`, o `drop` não rodou ou o `default` sumiu — é o que o C49 também prova.**

- [ ] **Step 6: 🔴 As TRÊS sondas de falso verde — obrigatórias, as saídas coladas**

1. **M17:** apague **localmente** a linha `-- 0064 -- cancelar_fatura republicada…` do corpo de `cancelar_fatura`, rode `migration-0064.spec.ts` e confirme o aborto com `0064 M17: cancelar_fatura`. Restaure, confirme verde.
2. **M16:** comente **localmente** o `drop function if exists public.previa_de_fatura(uuid, uuid[], jsonb, date);`, rode e confirme o aborto com `0064 M16: previa_de_fatura tem 2 assinaturas`. Restaure, confirme verde.
3. **M20 e C47:** apague **localmente** a linha `and i.cobranca_id is not null   -- 0064 -- idem` do `v_primeira` de `emitir_fatura`, rode e confirme o aborto com `0064 M20: emitir_fatura sem o recorte \mi\.cobranca_id is not null`. Depois, **com o M20 comentado localmente**, rode de novo e confirme o **C47 vermelho** na âncora positiva (`parcelas_neutralizadas` 0 em vez de 4). Restaure os dois, confirme verde.

- [ ] **Step 7: `cd app && npm run lint && npm run build`; a conferência — TRÊS `grep`, saídas coladas**

```
git status --short && git diff --stat
grep -n "drop function if exists public\.\(emitir_fatura\|previa_de_fatura\|montar_linhas_de_fatura\|registrar_aditivo_de_contrato\)" supabase/migrations/0064_suporte.sql
grep -n "\-\- 0064 " supabase/migrations/0064_suporte.sql
grep -rn "bancoComMigrationsReais(62)" app/tests
```
🔴 O primeiro acha **quatro** `drop` no Bloco T6 (e nenhum de `cancelar_fatura`). 🔴 O segundo mostra o marcador dentro das **cinco**. 🔴 O terceiro acha o C3, o C9c (T3) e as **duas** linhas da `migration-0062.spec.ts` que a **T2** escreveu.

- [ ] **Step 8: Commit**

```bash
git add supabase/migrations/0064_suporte.sql supabase/migrations/rollback/0064_down.sql supabase/migrations/rollback/0058_down.sql supabase/migrations/rollback/0062_down.sql app/tests/migration-0064.spec.ts
git commit -m "feat(db): migration 0064 parte 4 -- as cinco republicacoes com drop da assinatura antiga, o excedente e o tempo e material virando item de fatura com a volta gravada na mesma transacao, o cancelamento devolvendo as horas, a D3 contando so item de cobranca, o pacote de horas por aditivo de escopo (fase Suporte, T6)"
```

**Critério de pronto:** C1–C49 verdes; `migration-0062/0060/0058/0057` verdes; **M16–M20** e a lista da T6 em M13–M15; as **três** sondas com as saídas coladas; `emitir_fatura` e `previa_de_fatura` **sem chave nova**; build limpo; nada em produção.

---

### Task 7: `types/database.ts`, `services/suporte.ts` (novo) e as mudanças em `clientes`, `contratos` e `faturamento`

**Modelo: `sonnet`.** Tradução de schema para TS, com as três armadilhas declaradas: embed para-um é **objeto**; duas FKs de `chamados` para `cliente_contatos` exigem **`!fk_chamado_contato`**; e os parâmetros novos só vão na chamada **quando não vazios** (degradação, Global Constraints).

**Files:**
- Modify: `app/src/types/database.ts` (tabelas, a view — `Views` deixa de ser `Record<string, never>` —, as funções, as colunas novas de `contratos` e `cargos`, e as Args novas de `emitir_fatura`, `previa_de_fatura`, `registrar_aditivo_de_contrato`)
- Create: `app/src/lib/services/suporte.ts`
- Modify: `app/src/lib/services/clientes.ts` (contatos)
- Modify: `app/src/lib/services/contratos.ts` (`Contrato`, `COLUNAS`, `EntradaDeContrato`, `AlteracaoDeContrato`, `EntradaDeAditivo`, `registrarAditivo`, `TEXTOS_22023`)
- Modify: `app/src/lib/services/faturamento.ts` (`ParametrosDeSelecaoDeFatura`, `previaDeFatura`, `emitirFatura`)

**Interfaces:**
- Consumes: T1 (`StatusChamado`, `PrioridadeChamado`, `NivelAtendimento`, `OrigemChamado`, `EstadoDeSla`, `ModoContagemSla`, `JanelasDeExpediente`); o schema da T3–T6.
- Produces (usados por T8–T13):

```ts
// services/suporte.ts
export interface ChamadoDaFila {
  id: UUID; numero: number; titulo: string; status: StatusChamado; status_efetivo: StatusChamado;
  prioridade: PrioridadeChamado; nivel: NivelAtendimento; responsavel_id: UUID | null; setor_id: UUID;
  cliente_id: UUID; contrato_id: UUID | null; contato_id: UUID | null; origem: OrigemChamado; categoria: string | null;
  criado_em: DataHoraISO; primeira_resposta_vence_em: DataHoraISO; primeira_resposta_em: DataHoraISO | null;
  resolucao_vence_em: DataHoraISO; resolvido_em: DataHoraISO | null; pausado_desde: DataHoraISO | null;
  sla_resposta: EstadoDeSla | null; sla_resolucao: EstadoDeSla | null;
  cliente: { nome: string } | null; setor: { nome: string } | null;
}
export interface ChamadoCompleto extends ChamadoDaFila {
  descricao: string; solucao: string | null; homologado_em: DataHoraISO | null; encerrado_em: DataHoraISO | null;
  continuacao_de_id: UUID | null; faturavel: boolean; pausa_acumulada_min: number;
  sla_snapshot: { calendario_id: UUID; dias_para_encerrar: number; metas: Record<PrioridadeChamado, { modo: ModoContagemSla; primeira_resposta_min: number; resolucao_min: number }> };
  contato: { nome: string; email: string | null; telefone: string | null } | null;
}
export type FiltroResponsavel = 'todos' | 'meus' | 'sem';
export interface FiltroDaFila { setorId: UUID | null; status: StatusChamado[]; prioridade: PrioridadeChamado | null; responsavel: FiltroResponsavel; estadoSla: EstadoDeSla | null; usuarioId: UUID | null }
export interface InteracaoDoChamado { id: UUID; tipo: TipoInteracao; texto: string | null; de_valor: string | null; para_valor: string | null; autor_id: UUID | null; criado_em: DataHoraISO }
export interface Apontamento { id: UUID; usuario_id: UUID; data_trabalho: DataISO; minutos: number; descricao: string; faturavel: boolean; fator_consumo: number | string; fechamento_id: UUID | null; fatura_item_id: UUID | null; criado_em: DataHoraISO }
export interface EntradaDeChamado { cliente_id: UUID; contato_id: UUID | null; novo_contato: NovoContato | null; contrato_id: UUID | null; setor_id: UUID | null; origem: OrigemChamado; prioridade: PrioridadeChamado; titulo: string; descricao: string; categoria: string | null; faturavel: boolean }
export interface NovoContato { nome: string; email?: string | null; telefone?: string | null; cargo?: string | null }
export type AcaoNoChamado =
  | { acao: 'responder'; chamadoId: UUID; texto: string; publica: boolean }
  | { acao: 'mudar_status'; chamadoId: UUID; status: 'em_atendimento' | 'aguardando_cliente'; texto: string | null }
  | { acao: 'escalonar'; chamadoId: UUID; nivel: NivelAtendimento; motivo: string; responsavelId: UUID | null }
  | { acao: 'atribuir'; chamadoId: UUID; responsavelId: UUID | null }
  | { acao: 'mudar_prioridade'; chamadoId: UUID; prioridade: PrioridadeChamado; texto: string | null }
  | { acao: 'resolver'; chamadoId: UUID; solucao: string }
  | { acao: 'homologar'; chamadoId: UUID; contatoId: UUID; via: OrigemChamado }
  | { acao: 'reabrir'; chamadoId: UUID; motivo: string }
  | { acao: 'cancelar'; chamadoId: UUID; motivo: string };
export interface ConsumoDoPeriodo { tem_pacote: boolean; fechado?: boolean; periodo_inicio?: DataISO | null; periodo_fim?: DataISO; franquia_horas?: number; consumido_horas?: number; saldo_disponivel_horas?: number; excedente_horas?: number; valor_excedente?: number }
export interface FechamentoDeHoras { id: UUID; contrato_id: UUID; periodo_inicio: DataISO; periodo_fim: DataISO; situacao: 'fechado' | 'reaberto'; franquia_horas: string; consumido_horas: string; saldo_anterior_usado_horas: string; saldo_gerado_horas: string; saldo_expira_apos: DataISO | null; excedente_horas: string; valor_excedente: string; fatura_item_id: UUID | null; fechado_em: DataHoraISO }
export interface EventoDeFechamento { id: UUID; evento: 'fechado' | 'reaberto'; motivo: string | null; autor_id: UUID | null; criado_em: DataHoraISO }
export interface PeriodoAFechar { periodo_inicio: DataISO; periodo_fim: DataISO; situacao: 'aberto' | 'reaberto' }
export interface HorasAFaturar { valor_hora_avulsa: number | null; excedentes: ExcedenteAFaturar[]; atendimentos: AtendimentoAFaturar[] }
export interface ExcedenteAFaturar { fechamento_id: UUID; cliente_id: UUID; cliente_nome: string; contrato_id: UUID; contrato_numero: number | null; periodo_inicio: DataISO; periodo_fim: DataISO; excedente_horas: number; valor_excedente: number }
export interface AtendimentoAFaturar { chamado_id: UUID; chamado_numero: number; chamado_titulo: string; cliente_id: UUID; cliente_nome: string; minutos: number; apontamento_ids: UUID[] }
export interface CalendarioComFeriados { id: UUID; nome: string; fuso: string; padrao: boolean; janelas: JanelasDeExpediente; feriados: Array<{ id: UUID; data: DataISO; descricao: string }> }
export interface PoliticaComMetas { id: UUID; nome: string; calendario_id: UUID; dias_para_encerrar: number; padrao: boolean; ativa: boolean; metas: Array<{ prioridade: PrioridadeChamado; modo: ModoContagemSla; primeira_resposta_min: number; resolucao_min: number }> }
export interface ConfiguracaoDoSuporte { calendarios: CalendarioComFeriados[]; politicas: PoliticaComMetas[]; valor_hora_avulsa: number | null }

export async function listarFila(espacoId: UUID, filtro: FiltroDaFila): Promise<ChamadoDaFila[]>;
export async function lerChamado(chamadoId: UUID): Promise<ChamadoCompleto | null>;
export async function listarInteracoes(chamadoId: UUID): Promise<InteracaoDoChamado[]>;
export async function listarApontamentos(chamadoId: UUID): Promise<Apontamento[]>;
export async function abrirChamado(entrada: EntradaDeChamado): Promise<UUID>;
export async function abrirContinuacao(chamadoOrigemId: UUID, e: { origem: OrigemChamado; prioridade: PrioridadeChamado; titulo: string; descricao: string }): Promise<UUID>;
export async function executarAcaoNoChamado(a: AcaoNoChamado): Promise<void>;
export async function pegarProximoChamado(setorId: UUID): Promise<UUID | null>;
export async function apontar(chamadoId: UUID, data: DataISO, minutos: number, descricao: string, faturavel: boolean): Promise<UUID>;
export async function corrigirApontamento(id: UUID, data: DataISO, minutos: number, descricao: string, faturavel: boolean): Promise<void>;
export async function excluirApontamento(id: UUID): Promise<void>;
export async function consumoDeHoras(contratoId: UUID, referencia: DataISO): Promise<ConsumoDoPeriodo>;
export async function listarFechamentos(contratoId: UUID): Promise<FechamentoDeHoras[]>;
export async function listarEventosDoFechamento(fechamentoId: UUID): Promise<EventoDeFechamento[]>;
export async function periodosAFechar(contratoId: UUID): Promise<PeriodoAFechar[]>;
export async function fecharPeriodo(contratoId: UUID, periodoInicio: DataISO): Promise<UUID>;
export async function reabrirFechamento(fechamentoId: UUID, motivo: string): Promise<void>;
export async function horasAFaturar(espacoId: UUID): Promise<HorasAFaturar>;
export async function lerConfiguracaoDoSuporte(espacoId: UUID): Promise<ConfiguracaoDoSuporte>;
export async function salvarCalendario(espacoId: UUID, c: { id: UUID | null; nome: string; fuso: string; janelas: JanelasDeExpediente; padrao: boolean }): Promise<UUID>;
export async function salvarFeriado(calendarioId: UUID, data: DataISO, descricao: string): Promise<UUID>;
export async function removerFeriado(feriadoId: UUID): Promise<void>;
export async function salvarPoliticaSla(espacoId: UUID, p: Omit<PoliticaComMetas, 'id'> & { id: UUID | null }): Promise<UUID>;
export async function definirValorHoraAvulsa(espacoId: UUID, valor: number | null): Promise<void>;
export async function previaDeVencimentos(politicaId: UUID): Promise<Record<PrioridadeChamado, { primeira_resposta_vence_em: DataHoraISO; resolucao_vence_em: DataHoraISO }>>;
export function traduzirErroDeSuporte(erro: unknown): string;

// services/clientes.ts (acrescimo)
export interface ContatoDeCliente { id: UUID; cliente_id: UUID; nome: string; email: string | null; telefone: string | null; cargo: string | null; principal: boolean; ativo: boolean }
export async function listarContatos(clienteId: UUID): Promise<ContatoDeCliente[]>;
export async function criarContato(espacoId: UUID, clienteId: UUID, e: Omit<ContatoDeCliente, 'id' | 'cliente_id' | 'ativo'>): Promise<ContatoDeCliente>;
export async function atualizarContato(id: UUID, a: Partial<Omit<ContatoDeCliente, 'id' | 'cliente_id'>>): Promise<ContatoDeCliente>;

// services/faturamento.ts (mudanca)
export interface ParametrosDeSelecaoDeFatura { cliente_id: UUID; cobrancas: UUID[] | null; itens_avulsos: ItemAvulsoDeFatura[] | null; vencimento: DataISO; fechamentos?: UUID[]; apontamentos?: UUID[] }

// services/contratos.ts (mudanca)
export interface PacoteDeHoras { politica_sla_id: UUID | null; horas_franquia_periodo: number | null; saldo_teto_percentual: number | null; saldo_validade_periodos: number | null; valor_hora_excedente: number | null }
// EntradaDeAditivo ganha `pacote?: PacoteDeHoras | null`; Contrato, EntradaDeContrato e AlteracaoDeContrato ganham os cinco campos.
```

- [ ] **Step 1: Escrever `services/suporte.ts`**

```ts
import { supabase } from '../supabase';
import type {
  EstadoDeSla, JanelasDeExpediente, ModoContagemSla, NivelAtendimento, OrigemChamado,
  PrioridadeChamado, StatusChamado,
} from '../suporte';
import type { DataHoraISO, DataISO, UUID } from '../../types';

/**
 * Suporte fase 1 (setor 8 do mapa, `8.1` a `8.6`, migrations 0063 + 0064).
 *
 * 🔴 A fila, os filtros e a ficha leem `chamados_com_sla` -- NUNCA
 * `chamados` cru (§3 P3 da spec): o encerrado por decurso so existe em
 * `status_efetivo`. Toda escrita e RPC `security definer`; nenhuma tabela desta
 * fase aceita insert/update direto (seladas, 42501).
 *
 * 🔴 EMBED PARA-UM E OBJETO (`CLAUDE.md`): `cliente`, `setor` e `contato` sao
 * lidos como `linha.cliente?.nome`, sem `[0]`. E `chamados` tem DUAS FKs para
 * `cliente_contatos` (`contato_id` e `homologado_por_contato_id`): o embed do
 * solicitante precisa de `!fk_chamado_contato`, ou o PostgREST devolve
 * PGRST201 (relacao ambigua).
 */

export type TipoInteracao =
  | 'resposta_publica' | 'nota_interna' | 'mudanca_status' | 'escalonamento'
  | 'atribuicao' | 'mudanca_prioridade' | 'reabertura' | 'homologacao';

// (as interfaces do bloco Interfaces da T7, literais)

const COLUNAS_FILA =
  'id, numero, titulo, status, status_efetivo, prioridade, nivel, responsavel_id, setor_id, cliente_id, contrato_id, contato_id, origem, categoria, criado_em, primeira_resposta_vence_em, primeira_resposta_em, resolucao_vence_em, resolvido_em, pausado_desde, sla_resposta, sla_resolucao, cliente:clientes(nome), setor:setores(nome)';

const COLUNAS_FICHA =
  'id, numero, titulo, status, status_efetivo, prioridade, nivel, responsavel_id, setor_id, cliente_id, contrato_id, contato_id, origem, categoria, criado_em, primeira_resposta_vence_em, primeira_resposta_em, resolucao_vence_em, resolvido_em, pausado_desde, sla_resposta, sla_resolucao, descricao, solucao, homologado_em, encerrado_em, continuacao_de_id, faturavel, pausa_acumulada_min, sla_snapshot, cliente:clientes(nome), setor:setores(nome), contato:cliente_contatos!fk_chamado_contato(nome, email, telefone)';

export async function listarFila(espacoId: UUID, filtro: FiltroDaFila): Promise<ChamadoDaFila[]> {
  let q = supabase.from('chamados_com_sla').select(COLUNAS_FILA).eq('espaco_id', espacoId);
  if (filtro.setorId !== null) q = q.eq('setor_id', filtro.setorId);
  if (filtro.status.length > 0) q = q.in('status_efetivo', filtro.status);
  if (filtro.prioridade !== null) q = q.eq('prioridade', filtro.prioridade);
  if (filtro.responsavel === 'meus' && filtro.usuarioId !== null) q = q.eq('responsavel_id', filtro.usuarioId);
  if (filtro.responsavel === 'sem') q = q.is('responsavel_id', null);
  if (filtro.estadoSla !== null) q = q.eq('sla_resolucao', filtro.estadoSla);
  //  "Vence primeiro" (§9.1) e a ordenacao PADRAO e UNICA desta fase.
  const { data, error } = await q.order('resolucao_vence_em', { ascending: true }).order('numero', { ascending: true });
  if (error) throw error;
  return data ?? [];
}

export async function lerChamado(chamadoId: UUID): Promise<ChamadoCompleto | null> {
  const { data, error } = await supabase.from('chamados_com_sla').select(COLUNAS_FICHA).eq('id', chamadoId).maybeSingle();
  if (error) throw error;
  return data;
}

export async function listarInteracoes(chamadoId: UUID): Promise<InteracaoDoChamado[]> {
  const { data, error } = await supabase
    .from('chamado_interacoes')
    .select('id, tipo, texto, de_valor, para_valor, autor_id, criado_em')
    .eq('chamado_id', chamadoId)
    .order('criado_em', { ascending: true });
  if (error) throw error;
  return data ?? [];
}

export async function listarApontamentos(chamadoId: UUID): Promise<Apontamento[]> {
  const { data, error } = await supabase
    .from('apontamentos')
    .select('id, usuario_id, data_trabalho, minutos, descricao, faturavel, fator_consumo, fechamento_id, fatura_item_id, criado_em')
    .eq('chamado_id', chamadoId)
    .order('data_trabalho', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function abrirChamado(e: EntradaDeChamado): Promise<UUID> {
  const { data, error } = await supabase.rpc('abrir_chamado', {
    p_cliente: e.cliente_id,
    p_contato: e.contato_id,
    p_novo_contato: e.novo_contato,
    p_contrato: e.contrato_id,
    p_setor: e.setor_id,
    p_origem: e.origem,
    p_prioridade: e.prioridade,
    p_titulo: e.titulo,
    p_descricao: e.descricao,
    p_categoria: e.categoria,
    p_faturavel: e.faturavel,
    p_continuacao_de: null,
  });
  if (error) throw error;
  return data;
}

/**
 * Chamado de CONTINUACAO (§5.4): a RPC copia cliente, contato e setor do
 * encerrado (e o contrato, se ainda em vigor -- D14). Os quatro campos copiados
 * vao NULOS de proposito: a RPC recusa com 22023 quem os informa.
 */
export async function abrirContinuacao(
  chamadoOrigemId: UUID,
  e: { origem: OrigemChamado; prioridade: PrioridadeChamado; titulo: string; descricao: string },
): Promise<UUID> {
  const { data, error } = await supabase.rpc('abrir_chamado', {
    p_cliente: null,
    p_contato: null,
    p_novo_contato: null,
    p_contrato: null,
    p_setor: null,
    p_origem: e.origem,
    p_prioridade: e.prioridade,
    p_titulo: e.titulo,
    p_descricao: e.descricao,
    p_categoria: null,
    p_faturavel: true,
    p_continuacao_de: chamadoOrigemId,
  });
  if (error) throw error;
  return data;
}

export async function executarAcaoNoChamado(a: AcaoNoChamado): Promise<void> {
  const chamada = (() => {
    switch (a.acao) {
      case 'responder':
        return supabase.rpc('responder_chamado', { p_chamado: a.chamadoId, p_texto: a.texto, p_publica: a.publica });
      case 'mudar_status':
        return supabase.rpc('mudar_status_chamado', { p_chamado: a.chamadoId, p_status: a.status, p_texto: a.texto });
      case 'escalonar':
        return supabase.rpc('escalonar_chamado', { p_chamado: a.chamadoId, p_nivel: a.nivel, p_motivo: a.motivo, p_responsavel: a.responsavelId });
      case 'atribuir':
        return supabase.rpc('atribuir_chamado', { p_chamado: a.chamadoId, p_responsavel: a.responsavelId });
      case 'mudar_prioridade':
        return supabase.rpc('mudar_prioridade_chamado', { p_chamado: a.chamadoId, p_prioridade: a.prioridade, p_texto: a.texto });
      case 'resolver':
        return supabase.rpc('resolver_chamado', { p_chamado: a.chamadoId, p_solucao: a.solucao });
      case 'homologar':
        return supabase.rpc('homologar_chamado', { p_chamado: a.chamadoId, p_contato: a.contatoId, p_via: a.via });
      case 'reabrir':
        return supabase.rpc('reabrir_chamado', { p_chamado: a.chamadoId, p_motivo: a.motivo });
      case 'cancelar':
        return supabase.rpc('cancelar_chamado', { p_chamado: a.chamadoId, p_motivo: a.motivo });
    }
  })();
  const { error } = await chamada;
  if (error) throw error;
}

export async function pegarProximoChamado(setorId: UUID): Promise<UUID | null> {
  const { data, error } = await supabase.rpc('pegar_proximo_chamado', { p_setor: setorId });
  if (error) throw error;
  return data;
}

export async function apontar(chamadoId: UUID, data: DataISO, minutos: number, descricao: string, faturavel: boolean): Promise<UUID> {
  const { data: id, error } = await supabase.rpc('apontar', {
    p_chamado: chamadoId, p_data: data, p_minutos: minutos, p_descricao: descricao, p_faturavel: faturavel,
  });
  if (error) throw error;
  return id;
}

export async function corrigirApontamento(id: UUID, data: DataISO, minutos: number, descricao: string, faturavel: boolean): Promise<void> {
  const { error } = await supabase.rpc('corrigir_apontamento', {
    p_apontamento: id, p_data: data, p_minutos: minutos, p_descricao: descricao, p_faturavel: faturavel,
  });
  if (error) throw error;
}

export async function excluirApontamento(id: UUID): Promise<void> {
  const { error } = await supabase.rpc('excluir_apontamento', { p_apontamento: id });
  if (error) throw error;
}

export async function consumoDeHoras(contratoId: UUID, referencia: DataISO): Promise<ConsumoDoPeriodo> {
  const { data, error } = await supabase.rpc('consumo_de_horas', { p_contrato: contratoId, p_referencia: referencia });
  if (error) throw error;
  return data;
}

export async function listarFechamentos(contratoId: UUID): Promise<FechamentoDeHoras[]> {
  const { data, error } = await supabase
    .from('contrato_fechamentos_horas')
    .select('id, contrato_id, periodo_inicio, periodo_fim, situacao, franquia_horas, consumido_horas, saldo_anterior_usado_horas, saldo_gerado_horas, saldo_expira_apos, excedente_horas, valor_excedente, fatura_item_id, fechado_em')
    .eq('contrato_id', contratoId)
    .order('periodo_inicio', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function listarEventosDoFechamento(fechamentoId: UUID): Promise<EventoDeFechamento[]> {
  const { data, error } = await supabase
    .from('contrato_fechamento_eventos')
    .select('id, evento, motivo, autor_id, criado_em')
    .eq('fechamento_id', fechamentoId)
    .order('criado_em', { ascending: true });
  if (error) throw error;
  return data ?? [];
}

export async function periodosAFechar(contratoId: UUID): Promise<PeriodoAFechar[]> {
  const { data, error } = await supabase.rpc('periodos_a_fechar', { p_contrato: contratoId });
  if (error) throw error;
  return data ?? [];
}

export async function fecharPeriodo(contratoId: UUID, periodoInicio: DataISO): Promise<UUID> {
  const { data, error } = await supabase.rpc('fechar_periodo_de_horas', { p_contrato: contratoId, p_periodo_inicio: periodoInicio });
  if (error) throw error;
  return data;
}

export async function reabrirFechamento(fechamentoId: UUID, motivo: string): Promise<void> {
  const { error } = await supabase.rpc('reabrir_fechamento', { p_fechamento: fechamentoId, p_motivo: motivo });
  if (error) throw error;
}

export async function horasAFaturar(espacoId: UUID): Promise<HorasAFaturar> {
  const { data, error } = await supabase.rpc('horas_a_faturar', { p_espaco: espacoId });
  if (error) throw error;
  return data;
}

export async function lerConfiguracaoDoSuporte(espacoId: UUID): Promise<ConfiguracaoDoSuporte> {
  //  Tres leituras em paralelo. `feriados:feriados(...)` e `metas:politica_sla_metas(...)`
  // sao relacoes REVERSAS (mae -> filhas): voltam ARRAY.
  const [cal, pol, conf] = await Promise.all([
    supabase.from('calendarios_expediente')
      .select('id, nome, fuso, padrao, janelas, feriados:feriados(id, data, descricao)')
      .eq('espaco_id', espacoId).order('padrao', { ascending: false }).order('nome'),
    supabase.from('politicas_sla')
      .select('id, nome, calendario_id, dias_para_encerrar, padrao, ativa, metas:politica_sla_metas(prioridade, modo, primeira_resposta_min, resolucao_min)')
      .eq('espaco_id', espacoId).order('padrao', { ascending: false }).order('nome'),
    supabase.from('suporte_configuracoes').select('valor_hora_avulsa').eq('espaco_id', espacoId).maybeSingle(),
  ]);
  if (cal.error) throw cal.error;
  if (pol.error) throw pol.error;
  if (conf.error) throw conf.error;
  return {
    calendarios: cal.data ?? [],
    politicas: pol.data ?? [],
    valor_hora_avulsa: conf.data?.valor_hora_avulsa === null || conf.data === null ? null : Number(conf.data.valor_hora_avulsa),
  };
}

export async function salvarCalendario(espacoId: UUID, c: { id: UUID | null; nome: string; fuso: string; janelas: JanelasDeExpediente; padrao: boolean }): Promise<UUID> {
  const { data, error } = await supabase.rpc('salvar_calendario', {
    p_espaco: espacoId, p_id: c.id, p_nome: c.nome, p_fuso: c.fuso, p_janelas: c.janelas, p_padrao: c.padrao,
  });
  if (error) throw error;
  return data;
}

export async function salvarFeriado(calendarioId: UUID, data: DataISO, descricao: string): Promise<UUID> {
  const { data: id, error } = await supabase.rpc('salvar_feriado', { p_calendario: calendarioId, p_data: data, p_descricao: descricao });
  if (error) throw error;
  return id;
}

export async function removerFeriado(feriadoId: UUID): Promise<void> {
  const { error } = await supabase.rpc('remover_feriado', { p_feriado: feriadoId });
  if (error) throw error;
}

export async function salvarPoliticaSla(espacoId: UUID, p: Omit<PoliticaComMetas, 'id'> & { id: UUID | null }): Promise<UUID> {
  const metas = Object.fromEntries(
    p.metas.map((m) => [m.prioridade, { modo: m.modo, primeira_resposta_min: m.primeira_resposta_min, resolucao_min: m.resolucao_min }]),
  );
  const { data, error } = await supabase.rpc('salvar_politica_sla', {
    p_espaco: espacoId,
    p_politica: { id: p.id, nome: p.nome, calendario_id: p.calendario_id, dias_para_encerrar: p.dias_para_encerrar, padrao: p.padrao, ativa: p.ativa },
    p_metas: metas,
  });
  if (error) throw error;
  return data;
}

export async function definirValorHoraAvulsa(espacoId: UUID, valor: number | null): Promise<void> {
  const { error } = await supabase.rpc('definir_configuracao_suporte', { p_espaco: espacoId, p_valor_hora_avulsa: valor });
  if (error) throw error;
}

export async function previaDeVencimentos(politicaId: UUID): Promise<Record<PrioridadeChamado, { primeira_resposta_vence_em: DataHoraISO; resolucao_vence_em: DataHoraISO }>> {
  const { data, error } = await supabase.rpc('previa_de_vencimentos', { p_politica: politicaId, p_inicio: null });
  if (error) throw error;
  return data;
}

/**
 * `22023`, `55000`, `42501` e `P0002` das RPCs desta fase saem PRONTOS do banco
 * (textos de dominio, `0064_suporte.sql`) -- devolve a mensagem crua. `40001`
 * e corrida: "tente de novo". `23505` so escapa da abertura depois das cinco
 * retentativas.
 */
export function traduzirErroDeSuporte(erro: unknown): string {
  const codigo = typeof erro === 'object' && erro !== null && 'code' in erro ? String((erro as { code: unknown }).code ?? '') : '';
  const bruta = typeof erro === 'object' && erro !== null && 'message' in erro ? String((erro as { message: unknown }).message ?? '') : '';
  if (codigo === '40001') return 'Alguém mexeu nisto agora há pouco. Tente de novo.';
  if (codigo === '23505') return 'Outro chamado foi aberto no mesmo instante. Tente de novo.';
  if (['22023', '55000', '42501', 'P0002'].includes(codigo) && bruta.trim() !== '') return bruta;
  if (bruta.trim() !== '') return bruta;
  return 'Não foi possível concluir agora. Tente de novo.';
}

export { ehTabelaAusente } from '../tabelaAusente';
```

- [ ] **Step 2: Contatos em `services/clientes.ts`** (acrescentar ao fim, antes do último `export`):

```ts
export interface ContatoDeCliente {
  id: UUID;
  cliente_id: UUID;
  nome: string;
  email: string | null;
  telefone: string | null;
  cargo: string | null;
  principal: boolean;
  ativo: boolean;
}

const COLUNAS_CONTATO = 'id, cliente_id, nome, email, telefone, cargo, principal, ativo';

/** Contatos do cliente (`8.1`, 0064). Inativar, nunca apagar -- nao ha `delete` aqui de proposito. */
export async function listarContatos(clienteId: UUID): Promise<ContatoDeCliente[]> {
  const { data, error } = await supabase
    .from('cliente_contatos').select(COLUNAS_CONTATO)
    .eq('cliente_id', clienteId).order('principal', { ascending: false }).order('nome');
  if (error) throw error;
  return data ?? [];
}

export async function criarContato(
  espacoId: UUID, clienteId: UUID, e: Omit<ContatoDeCliente, 'id' | 'cliente_id' | 'ativo'>,
): Promise<ContatoDeCliente> {
  const { data, error } = await supabase
    .from('cliente_contatos')
    .insert({ espaco_id: espacoId, cliente_id: clienteId, nome: e.nome, email: e.email, telefone: e.telefone, cargo: e.cargo, principal: e.principal })
    .select(COLUNAS_CONTATO).single();
  if (error) throw error;
  return data;
}

/** RLS FILTRA no update: sem `gerir_clientes` volta ZERO linhas e sucesso -- por isso o `.single()`, que transforma o silencio em erro. */
export async function atualizarContato(id: UUID, a: Partial<Omit<ContatoDeCliente, 'id' | 'cliente_id'>>): Promise<ContatoDeCliente> {
  const { data, error } = await supabase.from('cliente_contatos').update(a).eq('id', id).select(COLUNAS_CONTATO).single();
  if (error) throw error;
  return data;
}
```

- [ ] **Step 3: `services/faturamento.ts` e `services/contratos.ts` — só incluir o parâmetro novo quando ele não for vazio**

Em `faturamento.ts`, `ParametrosDeSelecaoDeFatura` ganha `fechamentos?: UUID[]` e `apontamentos?: UUID[]`, e as duas chamadas passam a:

```ts
/**
 * 🔴 DEGRADACAO (plano Suporte, Global Constraints): os dois parametros novos
 * da 0064 so entram no corpo quando HA hora selecionada. Com as listas vazias o
 * corpo e byte a byte o de antes, e a emissao continua funcionando contra um
 * banco sem a 0064 (PGRST202 derrubaria a tela que hoje funciona).
 */
function argsDeHoras(params: ParametrosDeSelecaoDeFatura): { p_fechamentos?: UUID[]; p_apontamentos?: UUID[] } {
  return {
    ...((params.fechamentos ?? []).length > 0 ? { p_fechamentos: params.fechamentos } : {}),
    ...((params.apontamentos ?? []).length > 0 ? { p_apontamentos: params.apontamentos } : {}),
  };
}
```

e em `previaDeFatura` e `emitirFatura` o objeto do `supabase.rpc(...)` ganha `...argsDeHoras(params)` como **última** propriedade.

Em `contratos.ts`: `Contrato`, `EntradaDeContrato` e `AlteracaoDeContrato` ganham `politica_sla_id: UUID | null; horas_franquia_periodo: number | null; saldo_teto_percentual: number | null; saldo_validade_periodos: number | null; valor_hora_excedente: number | null;` (opcionais nas duas de entrada); `COLUNAS` ganha `, politica_sla_id, horas_franquia_periodo, saldo_teto_percentual, saldo_validade_periodos, valor_hora_excedente` **depois de `indice_reajuste`**; `EntradaDeAditivo` ganha `pacote?: PacoteDeHoras | null`; e `registrarAditivo`:

```ts
export async function registrarAditivo(contratoId: UUID, entrada: EntradaDeAditivo): Promise<number> {
  const pacote = entrada.pacote ?? null;
  const { data, error } = await supabase.rpc('registrar_aditivo_de_contrato', {
    p_contrato: contratoId,
    p_tipo: entrada.tipo,
    p_percentual: entrada.percentual ?? null,
    p_valor_novo: entrada.valor_novo ?? null,
    p_data_fim_nova: entrada.data_fim_nova ?? null,
    p_vigencia: entrada.vigencia,
    p_indice: entrada.indice ?? null,
    p_observacao: entrada.observacao ?? null,
    //  🔴 SO COM PACOTE: sem ele o corpo e o de antes da 0064 (degradacao).
    ...(pacote === null
      ? {}
      : {
          p_politica_sla: pacote.politica_sla_id,
          p_horas_franquia_periodo: pacote.horas_franquia_periodo,
          p_saldo_teto_percentual: pacote.saldo_teto_percentual,
          p_saldo_validade_periodos: pacote.saldo_validade_periodos,
          p_valor_hora_excedente: pacote.valor_hora_excedente,
        }),
  });
  if (error) throw error;
  return data;
}
```

e `TEXTOS_22023` ganha as seis chaves **literais** das constantes da T6 (3-e):

```ts
  'o pacote de horas só muda por aditivo de escopo': 'O pacote de horas só muda por aditivo de escopo.',
  'a política de SLA escolhida não é desta empresa ou está inativa': 'Escolha uma política de SLA ativa desta empresa.',
  'teto, validade e valor da hora só existem com a franquia de horas': 'Informe a franquia de horas antes do teto, da validade e do valor da hora.',
  'o pacote de horas precisa da franquia, do teto de saldo (0 = não acumula) e do valor da hora excedente':
    'Informe a franquia, o teto de saldo (0 = não acumula) e o valor da hora excedente.',
  'com teto de saldo maior que zero, informe a validade em períodos': 'Com teto de saldo, informe a validade em períodos.',
  'contrato de cobrança única não tem pacote de horas -- o pacote é recorrente': 'Contrato de cobrança única não tem pacote de horas.',
```

- [ ] **Step 4: `types/database.ts`**

No bloco `Tables`, acrescentar (com as `Linha*` declaradas no topo do arquivo, no molde de `LinhaContratoAditivo`, espelhando as interfaces do Step 1):

```ts
      // ── Suporte fase 1 (0064) ─────────────────────────────────────────────
      // SELADAS: toda escrita e RPC. `Insert`/`Update: never`.
      chamados: {
        Row: LinhaChamado;
        Insert: never;
        Update: never;
        Relationships: [
          { foreignKeyName: 'fk_chamado_cliente'; columns: ['espaco_id', 'cliente_id']; isOneToOne: false; referencedRelation: 'clientes'; referencedColumns: ['espaco_id', 'id'] },
          { foreignKeyName: 'fk_chamado_contato'; columns: ['espaco_id', 'contato_id']; isOneToOne: false; referencedRelation: 'cliente_contatos'; referencedColumns: ['espaco_id', 'id'] },
          { foreignKeyName: 'fk_chamado_homologado_por'; columns: ['espaco_id', 'homologado_por_contato_id']; isOneToOne: false; referencedRelation: 'cliente_contatos'; referencedColumns: ['espaco_id', 'id'] },
          { foreignKeyName: 'fk_chamado_setor'; columns: ['espaco_id', 'setor_id']; isOneToOne: false; referencedRelation: 'setores'; referencedColumns: ['espaco_id', 'id'] },
        ];
      };
      chamado_interacoes: { Row: LinhaChamadoInteracao; Insert: never; Update: never; Relationships: [] };
      apontamentos: { Row: LinhaApontamento; Insert: never; Update: never; Relationships: [] };
      contrato_fechamentos_horas: { Row: LinhaFechamentoHoras; Insert: never; Update: never; Relationships: [] };
      contrato_fechamento_eventos: { Row: LinhaFechamentoEvento; Insert: never; Update: never; Relationships: [] };
      calendarios_expediente: {
        Row: LinhaCalendarioExpediente; Insert: never; Update: never;
        Relationships: [];
      };
      feriados: {
        Row: LinhaFeriado; Insert: never; Update: never;
        Relationships: [{ foreignKeyName: 'feriados_calendario_id_fkey'; columns: ['calendario_id']; isOneToOne: false; referencedRelation: 'calendarios_expediente'; referencedColumns: ['id'] }];
      };
      politicas_sla: { Row: LinhaPoliticaSla; Insert: never; Update: never; Relationships: [] };
      politica_sla_metas: {
        Row: LinhaPoliticaSlaMeta; Insert: never; Update: never;
        Relationships: [{ foreignKeyName: 'politica_sla_metas_politica_id_fkey'; columns: ['politica_id']; isOneToOne: false; referencedRelation: 'politicas_sla'; referencedColumns: ['id'] }];
      };
      suporte_configuracoes: { Row: LinhaSuporteConfiguracao; Insert: never; Update: never; Relationships: [] };
      //  A UNICA com escrita por RLS (gerir_clientes) e grant de COLUNA.
      cliente_contatos: {
        Row: LinhaClienteContato;
        Insert: { espaco_id: string; cliente_id: string; nome: string; email?: string | null; telefone?: string | null; cargo?: string | null; principal?: boolean; ativo?: boolean };
        Update: { nome?: string; email?: string | null; telefone?: string | null; cargo?: string | null; principal?: boolean; ativo?: boolean };
        Relationships: [];
      };
```

`Views: Record<string, never>;` passa a:

```ts
    Views: {
      //  0064 -- a FILA. `security_invoker`: a RLS de `chamados` vale para quem le.
      chamados_com_sla: {
        Row: LinhaChamado & { status_efetivo: StatusChamado; sla_resposta: EstadoDeSla | null; sla_resolucao: EstadoDeSla | null };
        Relationships: [
          { foreignKeyName: 'fk_chamado_cliente'; columns: ['espaco_id', 'cliente_id']; isOneToOne: false; referencedRelation: 'clientes'; referencedColumns: ['espaco_id', 'id'] },
          { foreignKeyName: 'fk_chamado_contato'; columns: ['espaco_id', 'contato_id']; isOneToOne: false; referencedRelation: 'cliente_contatos'; referencedColumns: ['espaco_id', 'id'] },
          { foreignKeyName: 'fk_chamado_setor'; columns: ['espaco_id', 'setor_id']; isOneToOne: false; referencedRelation: 'setores'; referencedColumns: ['espaco_id', 'id'] },
        ];
      };
    };
```

Em `Functions`: as Args de `emitir_fatura` e `previa_de_fatura` ganham `p_fechamentos?: string[]; p_apontamentos?: string[];`; as de `registrar_aditivo_de_contrato` ganham `p_politica_sla?: string | null; p_horas_franquia_periodo?: number | null; p_saldo_teto_percentual?: number | null; p_saldo_validade_periodos?: number | null; p_valor_hora_excedente?: number | null;` (e o docblock "NENHUM parâmetro tem `default`" passa a "os oito primeiros não têm `default`; os cinco do pacote, desde a 0064, têm"); e as vinte e seis RPCs novas, cada uma com `Args` idênticos aos objetos do Step 1 e `Returns` (`string` para `uuid`, `undefined` para `void`, as interfaces para `jsonb`/`table`). As colunas novas entram em `LinhaContrato` (as cinco) e `LinhaCargo` (`fator_consumo_horas: number`).

- [ ] **Step 5: `cd app && npm run lint && npm run build`** — limpos. ⚠️ **Se o `tsc` gritar num embed**, o conserto é a `Relationships` em `database.ts`, **nunca um `as`**.

- [ ] **Step 6: A conferência — TRÊS `grep`, saídas coladas**

```
git status --short && git diff --stat
grep -rn "from('chamados')" app/src
grep -rn "?\.\[0\]" app/src/lib/services/suporte.ts
grep -rn "p_fechamentos\|p_apontamentos\|p_horas_franquia_periodo" app/src
```
🔴 O primeiro e o segundo vêm **vazios**. 🔴 O terceiro acha só `database.ts`, `faturamento.ts` (dentro de `argsDeHoras`) e `contratos.ts` (dentro do spread do pacote).

- [ ] **Step 7: Commit**

```bash
git add app/src/types/database.ts app/src/lib/services/suporte.ts app/src/lib/services/clientes.ts app/src/lib/services/contratos.ts app/src/lib/services/faturamento.ts
git commit -m "feat(empresa): servicos de suporte -- a fila lida da view com status efetivo, o embed do solicitante com a FK nomeada, as RPCs do ciclo, das horas e da configuracao, os contatos do cliente, e os parametros de horas e de pacote enviados so quando nao vazios para a emissao e o aditivo sobreviverem a um banco sem a 0064 (fase Suporte, T7)"
```

**Critério de pronto:** build e lint limpos; nenhum `from('chamados')`; nenhum `?.[0]`; os parâmetros novos só no spread condicional; nenhum `as unknown as` novo em `suporte.ts`.

---

### Task 8: Hooks — `app/src/lib/hooks/useSuporte.ts` (arquivo NOVO)

**Modelo: `sonnet`.** Molde: `useContratos.ts` (queries + mutations sem `onMutate`, `avisar` no sucesso e no erro).

**Files:**
- Create: `app/src/lib/hooks/useSuporte.ts`
- Modify: `app/src/lib/hooks/index.ts` (uma linha: `export * from './useSuporte';`)
- Modify: `app/src/lib/hooks/useClientes.ts` **ou o arquivo onde `useClientes` mora** (`grep -rn "export function useClientes" app/src/lib/hooks` — cole a saída) — acrescentar `useContatosDoCliente`, `useCriarContato`, `useAtualizarContato`

**Interfaces:**
- Consumes: T7.
- Produces: `CHAVE_SUPORTE = ['suporte'] as const`; `useFilaDeChamados(espacoId, filtro)`, `useChamado(chamadoId)`, `useInteracoes(chamadoId)`, `useApontamentos(chamadoId)`, `useConfiguracaoDoSuporte(espacoId)`, `useConsumoDeHoras(contratoId, referencia)`, `useFechamentos(contratoId)`, `useEventosDoFechamento(fechamentoId)`, `usePeriodosAFechar(contratoId)`, `useHorasAFaturar(espacoId)`, `usePreviaDeVencimentos(politicaId)`; mutações `useAbrirChamado()`, `useAbrirContinuacao()`, `useAcaoNoChamado()`, `usePegarProximo()`, `useApontar()`, `useCorrigirApontamento()`, `useExcluirApontamento()`, `useFecharPeriodo()`, `useReabrirFechamento()`, `useSalvarCalendario(espacoId)`, `useSalvarFeriado()`, `useRemoverFeriado()`, `useSalvarPoliticaSla(espacoId)`, `useDefinirValorHoraAvulsa(espacoId)`; e `useContatosDoCliente(clienteId)`, `useCriarContato(espacoId, clienteId)`, `useAtualizarContato(clienteId)`.

- [ ] **Step 1: Escrever `useSuporte.ts`**

```ts
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  abrirChamado, abrirContinuacao, consumoDeHoras, corrigirApontamento, definirValorHoraAvulsa, excluirApontamento,
  executarAcaoNoChamado, fecharPeriodo, horasAFaturar, lerChamado, lerConfiguracaoDoSuporte,
  listarApontamentos, listarEventosDoFechamento, listarFechamentos, listarFila, listarInteracoes,
  pegarProximoChamado, periodosAFechar, previaDeVencimentos, reabrirFechamento, removerFeriado,
  salvarCalendario, salvarFeriado, salvarPoliticaSla, traduzirErroDeSuporte, apontar,
  type AcaoNoChamado, type EntradaDeChamado, type FiltroDaFila, type PoliticaComMetas,
} from '../services/suporte';
import type { JanelasDeExpediente, OrigemChamado, PrioridadeChamado } from '../suporte';
import { CHAVE_CONTRATOS } from './useContratos';
import { avisar } from '../avisos';
import type { DataISO, UUID } from '../../types';

/**
 * Suporte fase 1 (setor 8, `8.1`-`8.6`). SEM `onMutate` em NENHUMA mutacao:
 * mostrar "resolvido" e reverter depois que o banco recusou por alcada seria
 * mentir sobre autorizacao (molde de `useContratos.ts`). O erro passa SEMPRE por
 * `traduzirErroDeSuporte`.
 *
 * 🔴 O RELOGIO NAO E RECALCULADO AQUI: toda acao invalida a chave do chamado e
 * a da fila, e o vencimento volta do banco (§6.1).
 */
export const CHAVE_SUPORTE = ['suporte'] as const;

export function useFilaDeChamados(espacoId: UUID | null, filtro: FiltroDaFila) {
  return useQuery({
    queryKey: [...CHAVE_SUPORTE, 'fila', espacoId, filtro],
    queryFn: () => listarFila(espacoId as UUID, filtro),
    enabled: espacoId !== null,
    //  Os relogios da fila mudam de estado com o tempo: releitura a cada minuto.
    refetchInterval: 60_000,
  });
}

export function useChamado(chamadoId: UUID | null) {
  return useQuery({ queryKey: [...CHAVE_SUPORTE, 'chamado', chamadoId], queryFn: () => lerChamado(chamadoId as UUID), enabled: chamadoId !== null });
}

export function useInteracoes(chamadoId: UUID | null) {
  return useQuery({ queryKey: [...CHAVE_SUPORTE, 'interacoes', chamadoId], queryFn: () => listarInteracoes(chamadoId as UUID), enabled: chamadoId !== null });
}

export function useApontamentos(chamadoId: UUID | null) {
  return useQuery({ queryKey: [...CHAVE_SUPORTE, 'apontamentos', chamadoId], queryFn: () => listarApontamentos(chamadoId as UUID), enabled: chamadoId !== null });
}

export function useConfiguracaoDoSuporte(espacoId: UUID | null) {
  return useQuery({ queryKey: [...CHAVE_SUPORTE, 'configuracao', espacoId], queryFn: () => lerConfiguracaoDoSuporte(espacoId as UUID), enabled: espacoId !== null });
}

export function useConsumoDeHoras(contratoId: UUID | null, referencia: DataISO) {
  return useQuery({ queryKey: [...CHAVE_SUPORTE, 'consumo', contratoId, referencia], queryFn: () => consumoDeHoras(contratoId as UUID, referencia), enabled: contratoId !== null });
}

export function useFechamentos(contratoId: UUID | null) {
  return useQuery({ queryKey: [...CHAVE_SUPORTE, 'fechamentos', contratoId], queryFn: () => listarFechamentos(contratoId as UUID), enabled: contratoId !== null });
}

export function useEventosDoFechamento(fechamentoId: UUID | null) {
  return useQuery({ queryKey: [...CHAVE_SUPORTE, 'eventos', fechamentoId], queryFn: () => listarEventosDoFechamento(fechamentoId as UUID), enabled: fechamentoId !== null });
}

export function usePeriodosAFechar(contratoId: UUID | null) {
  return useQuery({ queryKey: [...CHAVE_SUPORTE, 'periodos', contratoId], queryFn: () => periodosAFechar(contratoId as UUID), enabled: contratoId !== null });
}

export function useHorasAFaturar(espacoId: UUID | null) {
  return useQuery({ queryKey: [...CHAVE_SUPORTE, 'a-faturar', espacoId], queryFn: () => horasAFaturar(espacoId as UUID), enabled: espacoId !== null });
}

export function usePreviaDeVencimentos(politicaId: UUID | null) {
  return useQuery({ queryKey: [...CHAVE_SUPORTE, 'previa', politicaId], queryFn: () => previaDeVencimentos(politicaId as UUID), enabled: politicaId !== null, refetchInterval: 60_000 });
}

function invalidarSuporte(qc: ReturnType<typeof useQueryClient>): void {
  qc.invalidateQueries({ queryKey: [...CHAVE_SUPORTE] });
}

export function useAbrirChamado() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (e: EntradaDeChamado) => abrirChamado(e),
    onSuccess: () => {
      invalidarSuporte(qc);
      //  O contato criado inline (4.3) aparece na ficha do cliente.
      qc.invalidateQueries({ queryKey: ['clientes', 'contatos'] });
      avisar.sucesso('Chamado aberto');
    },
    onError: (erro) => avisar.erro(traduzirErroDeSuporte(erro)),
  });
}

const TOAST_DA_ACAO: Record<AcaoNoChamado['acao'], string> = {
  responder: 'Registrado no chamado',
  mudar_status: 'Status atualizado',
  escalonar: 'Chamado escalonado',
  atribuir: 'Responsável atualizado',
  mudar_prioridade: 'Prioridade alterada',
  resolver: 'Chamado resolvido',
  homologar: 'Solução confirmada pelo cliente',
  reabrir: 'Chamado reaberto',
  cancelar: 'Chamado cancelado',
};

export function useAbrirContinuacao() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: { chamadoOrigemId: UUID; origem: OrigemChamado; prioridade: PrioridadeChamado; titulo: string; descricao: string }) =>
      abrirContinuacao(p.chamadoOrigemId, { origem: p.origem, prioridade: p.prioridade, titulo: p.titulo, descricao: p.descricao }),
    onSuccess: () => { invalidarSuporte(qc); avisar.sucesso('Chamado de continuação aberto'); },
    onError: (erro) => avisar.erro(traduzirErroDeSuporte(erro)),
  });
}

export function useAcaoNoChamado() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (a: AcaoNoChamado) => executarAcaoNoChamado(a),
    onSuccess: (_d, a) => {
      invalidarSuporte(qc);
      avisar.sucesso(TOAST_DA_ACAO[a.acao]);
    },
    onError: (erro) => avisar.erro(traduzirErroDeSuporte(erro)),
  });
}

export function usePegarProximo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (setorId: UUID) => pegarProximoChamado(setorId),
    onSuccess: (id) => {
      invalidarSuporte(qc);
      //  Fila vazia NAO e erro: e o toast que diz.
      avisar.sucesso(id === null ? 'Nenhum chamado sem responsável nesta fila' : 'Chamado atribuído a você');
    },
    onError: (erro) => avisar.erro(traduzirErroDeSuporte(erro)),
  });
}

export function useApontar() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: { chamadoId: UUID; data: DataISO; minutos: number; descricao: string; faturavel: boolean }) =>
      apontar(p.chamadoId, p.data, p.minutos, p.descricao, p.faturavel),
    onSuccess: () => { invalidarSuporte(qc); avisar.sucesso('Horas apontadas'); },
    onError: (erro) => avisar.erro(traduzirErroDeSuporte(erro)),
  });
}

export function useCorrigirApontamento() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: { id: UUID; data: DataISO; minutos: number; descricao: string; faturavel: boolean }) =>
      corrigirApontamento(p.id, p.data, p.minutos, p.descricao, p.faturavel),
    onSuccess: () => { invalidarSuporte(qc); avisar.sucesso('Apontamento corrigido'); },
    onError: (erro) => avisar.erro(traduzirErroDeSuporte(erro)),
  });
}

export function useExcluirApontamento() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: UUID) => excluirApontamento(id),
    onSuccess: () => { invalidarSuporte(qc); avisar.sucesso('Apontamento excluído'); },
    onError: (erro) => avisar.erro(traduzirErroDeSuporte(erro)),
  });
}

export function useFecharPeriodo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: { contratoId: UUID; periodoInicio: DataISO }) => fecharPeriodo(p.contratoId, p.periodoInicio),
    onSuccess: () => { invalidarSuporte(qc); qc.invalidateQueries({ queryKey: [...CHAVE_CONTRATOS] }); avisar.sucesso('Período fechado'); },
    onError: (erro) => avisar.erro(traduzirErroDeSuporte(erro)),
  });
}

export function useReabrirFechamento() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: { fechamentoId: UUID; motivo: string }) => reabrirFechamento(p.fechamentoId, p.motivo),
    onSuccess: () => { invalidarSuporte(qc); avisar.sucesso('Período reaberto'); },
    onError: (erro) => avisar.erro(traduzirErroDeSuporte(erro)),
  });
}

export function useSalvarCalendario(espacoId: UUID | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (c: { id: UUID | null; nome: string; fuso: string; janelas: JanelasDeExpediente; padrao: boolean }) => salvarCalendario(espacoId as UUID, c),
    onSuccess: () => { invalidarSuporte(qc); avisar.sucesso('Calendário salvo'); },
    onError: (erro) => avisar.erro(traduzirErroDeSuporte(erro)),
  });
}

export function useSalvarFeriado() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: { calendarioId: UUID; data: DataISO; descricao: string }) => salvarFeriado(p.calendarioId, p.data, p.descricao),
    onSuccess: () => { invalidarSuporte(qc); avisar.sucesso('Feriado salvo'); },
    onError: (erro) => avisar.erro(traduzirErroDeSuporte(erro)),
  });
}

export function useRemoverFeriado() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: UUID) => removerFeriado(id),
    onSuccess: () => { invalidarSuporte(qc); avisar.sucesso('Feriado removido'); },
    onError: (erro) => avisar.erro(traduzirErroDeSuporte(erro)),
  });
}

export function useSalvarPoliticaSla(espacoId: UUID | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: Omit<PoliticaComMetas, 'id'> & { id: UUID | null }) => salvarPoliticaSla(espacoId as UUID, p),
    onSuccess: () => { invalidarSuporte(qc); avisar.sucesso('Política de SLA salva'); },
    onError: (erro) => avisar.erro(traduzirErroDeSuporte(erro)),
  });
}

export function useDefinirValorHoraAvulsa(espacoId: UUID | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (valor: number | null) => definirValorHoraAvulsa(espacoId as UUID, valor),
    onSuccess: () => { invalidarSuporte(qc); avisar.sucesso('Valor da hora avulsa salvo'); },
    onError: (erro) => avisar.erro(traduzirErroDeSuporte(erro)),
  });
}
```

E no arquivo de `useClientes`:

```ts
export function useContatosDoCliente(clienteId: UUID | null) {
  return useQuery({ queryKey: ['clientes', 'contatos', clienteId], queryFn: () => listarContatos(clienteId as UUID), enabled: clienteId !== null });
}

export function useCriarContato(espacoId: UUID | null, clienteId: UUID | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (e: Omit<ContatoDeCliente, 'id' | 'cliente_id' | 'ativo'>) => criarContato(espacoId as UUID, clienteId as UUID, e),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['clientes', 'contatos', clienteId] }); avisar.sucesso('Contato salvo'); },
    onError: (erro) => avisar.erro(traduzirErroDeSuporte(erro)),
  });
}

export function useAtualizarContato(clienteId: UUID | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: { id: UUID; alteracao: Partial<Omit<ContatoDeCliente, 'id' | 'cliente_id'>> }) => atualizarContato(p.id, p.alteracao),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['clientes', 'contatos', clienteId] }); avisar.sucesso('Contato atualizado'); },
    onError: (erro) => avisar.erro(traduzirErroDeSuporte(erro)),
  });
}
```

- [ ] **Step 2: `cd app && npm run lint && npm run build`** — limpos.

- [ ] **Step 3: Conferência — DOIS `grep`, saídas coladas**

```
git status --short && git diff --stat
grep -rn "onMutate" app/src/lib/hooks/useSuporte.ts
grep -rn "CHAVE_SUPORTE" app/src
```
🔴 O primeiro vem **vazio**. 🔴 O segundo acha só `useSuporte.ts`.

- [ ] **Step 4: Commit**

```bash
git add app/src/lib/hooks/useSuporte.ts app/src/lib/hooks/index.ts app/src/lib/hooks/useClientes.ts
git commit -m "feat(empresa): hooks de suporte -- a fila relida a cada minuto, a ficha, as horas, a configuracao e os contatos, todas as mutacoes sem otimismo e com o erro traduzido (fase Suporte, T8)"
```
⚠️ Se o arquivo de `useClientes` tiver outro nome, o `git add` usa o nome que o `grep` do Files achou.

**Critério de pronto:** build e lint limpos; nenhum `onMutate`; a chave não sai do módulo.

---

### Task 9: `/empresa/perfil/suporte` — calendários, feriados, políticas, hora avulsa e a prévia

**Modelo: `sonnet`** + 🔴 **REQUIRED SUB-SKILL: `impeccable`** (invocar antes de codar; layout é dela, conteúdo é deste plano).

**Files:**
- Create: `app/src/features/empresa/pages/SuporteConfigPage.tsx`
- Modify: `app/src/routes/paths.ts` (`empresaPerfilSuporte: '/empresa/perfil/suporte'`, ao lado de `empresaPerfilFiscal`)
- Modify: `app/src/routes/router.tsx` (a rota ao lado de `:706`)
- Modify: `app/src/features/empresa/lazy.ts` (`SuporteConfigPage`, molde de `FiscalPage` em `:107-111`)
- Modify: `app/src/features/empresa/pages/PerfilPage.tsx` (o cartão, molde de `:187-215`)

**Interfaces:**
- Consumes: T8 (`useConfiguracaoDoSuporte`, `useSalvarCalendario`, `useSalvarFeriado`, `useRemoverFeriado`, `useSalvarPoliticaSla`, `useDefinirValorHoraAvulsa`, `usePreviaDeVencimentos`); T1 (`ROTULO_PRIORIDADE`); `useEspacoAtivo`, `useMeuVinculo`.
- Produces: `data-testid` `suporte-config`, `suporte-config-calendario`, `suporte-config-feriados`, `suporte-config-politica`, `suporte-config-hora-avulsa`, `suporte-config-previa`.

**Conteúdo (§9.5), e ele é literal:**
- Cartão em `/empresa/perfil`: título `Suporte da empresa`, subtítulo `Expediente, feriados, metas de SLA e valor da hora avulsa`.
- Seção **Calendário de expediente**: **seletor `Calendário`** e `Novo calendário`; **`Nome do calendário` e `Fuso horário` editáveis**; as sete linhas `Domingo`…`Sábado` com pares início/fim (`type="time"`), `Adicionar janela`/`Remover`, checkbox `Calendário padrão`, botão `Salvar calendário`. **Feriados**: data + descrição + `Adicionar feriado`, lista com `Remover`.
- Seção **Políticas de SLA**: **seletor `Política`** e `Nova política`; `Nome da política`, `Calendário da política` (select), `Dias para encerrar` (1–28), e **uma linha por prioridade** (`Urgente`, `Alta`, `Normal`, `Baixa`) com `Modo` (`Horas úteis`/`Horas corridas`), `Primeira resposta (min)` e `Resolução (min)`; `Política padrão`, `Ativa`, `Salvar política`.
- Seção **Valor da hora avulsa**: campo em R$, com o texto `Sem valor, o atendimento sem contrato não é faturável.` e `Salvar`.
- **Prévia**, sob a política escolhida: `um chamado urgente aberto agora vence em DD/MM/AAAA HH:MM` (primeira resposta) — e a mesma frase para a resolução —, lida de `usePreviaDeVencimentos`. **Nunca calculada no cliente.**
- **Gate de exibição:** os botões de salvar só aparecem com `temVerbo(vinculo, 'gerir_suporte')` (dono ou verbo). Sem o verbo a página é **leitura** com o texto `Só quem tem o verbo "Configurar o suporte" altera esta página.`
- **Estados:** carregando (`role="status"`), erro de tabela ausente (`Esta área ainda não foi publicada nesta empresa. Fale com quem cuida do sistema.`), erro genérico.

- [ ] **Step 1: Invocar `impeccable`** com o brief: *tela de parametrização rara, quieta, tokens do Volt Empresa, a única ousadia desta fase está na fila (T10) — aqui nada ganha destaque além da prévia.* Cole a direção decidida no relatório.

- [ ] **Step 2: Escrever a página** — o esqueleto funcional abaixo é o contrato de dados; o layout sai do Step 1:

```tsx
import { useState } from 'react';
import { GlassCard, Button } from '../../../components/ui';
import { RotuloDeMicroprocesso } from '../components/RotuloDeMicroprocesso';
import {
  ehTabelaAusente, useConfiguracaoDoSuporte, useDefinirValorHoraAvulsa, useMeuVinculo,
  usePreviaDeVencimentos, useRemoverFeriado, useSalvarCalendario, useSalvarFeriado, useSalvarPoliticaSla,
} from '../../../lib/hooks';
import {
  ROTULO_PRIORIDADE, type DiaDaSemana, type JanelasDeExpediente, type ModoContagemSla, type PrioridadeChamado,
} from '../../../lib/suporte';
import type { CalendarioComFeriados, PoliticaComMetas } from '../../../lib/services/suporte';
import { useEspacoAtivo } from '../../../lib/espacoAtivoContexto';
import type { MeuVinculo } from '../../../lib/hooks/useMeuVinculo';
import type { Permissao } from '../../../lib/permissoes';
import type { DataISO } from '../../../types';

/** Conveniencia de EXIBICAO, nunca seguranca -- molde de `ClientesDoEspaco.tsx:25`. */
function temVerbo(vinculo: MeuVinculo | null, verbo: Permissao): boolean {
  if (vinculo === null) return false;
  return vinculo.papel === 'dono' || (vinculo.permissoes ?? []).includes(verbo);
}

const DIAS: Array<{ chave: DiaDaSemana; rotulo: string }> = [
  { chave: 'dom', rotulo: 'Domingo' }, { chave: 'seg', rotulo: 'Segunda' }, { chave: 'ter', rotulo: 'Terça' },
  { chave: 'qua', rotulo: 'Quarta' }, { chave: 'qui', rotulo: 'Quinta' }, { chave: 'sex', rotulo: 'Sexta' },
  { chave: 'sab', rotulo: 'Sábado' },
];
const PRIORIDADES: PrioridadeChamado[] = ['urgente', 'alta', 'normal', 'baixa'];

const JANELAS_PADRAO: JanelasDeExpediente = {
  dom: [], seg: [['08:00', '12:00'], ['13:00', '18:00']], ter: [['08:00', '12:00'], ['13:00', '18:00']],
  qua: [['08:00', '12:00'], ['13:00', '18:00']], qui: [['08:00', '12:00'], ['13:00', '18:00']],
  sex: [['08:00', '12:00'], ['13:00', '18:00']], sab: [],
};

type RascunhoCalendario = { id: string | null; nome: string; fuso: string; padrao: boolean; janelas: JanelasDeExpediente };
type RascunhoPolitica = Omit<PoliticaComMetas, 'id'> & { id: string | null };

function rascunhoDeCalendario(c: CalendarioComFeriados): RascunhoCalendario {
  return { id: c.id, nome: c.nome, fuso: c.fuso, padrao: c.padrao, janelas: c.janelas };
}
function rascunhoDePolitica(p: PoliticaComMetas): RascunhoPolitica {
  return { ...p };
}

/** `DD/MM/AAAA HH:MM` no fuso do navegador -- so EXIBE o instante que veio do banco. */
function formatarInstante(iso: string): string {
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso));
}

/**
 * Suporte da empresa (fase Suporte, `8.2`, T9) -- sub-rota de Perfil, molde de
 * `FiscalPage`. §9.5: calendarios (ESCOLHER, criar, editar nome, fuso, padrao,
 * janelas por dia e feriados), politicas (ESCOLHER, criar, editar nome,
 * calendario, dias para encerrar, padrao, ATIVA e as metas com modo POR
 * PRIORIDADE) e o valor da hora avulsa. A previa de vencimento vem de
 * `previa_de_vencimentos` (banco), nunca de `somarMinutos`.
 */
export function SuporteConfigPage() {
  const { espacoId } = useEspacoAtivo();
  const { vinculo } = useMeuVinculo();
  const podeGerir = temVerbo(vinculo, 'gerir_suporte');
  const config = useConfiguracaoDoSuporte(espacoId);
  const salvarCal = useSalvarCalendario(espacoId);
  const salvarFer = useSalvarFeriado();
  const removerFer = useRemoverFeriado();
  const salvarPol = useSalvarPoliticaSla(espacoId);
  const salvarHora = useDefinirValorHoraAvulsa(espacoId);

  const calendarios = config.data?.calendarios ?? [];
  const politicas = config.data?.politicas ?? [];
  const [calendarioId, setCalendarioId] = useState<string | null>(null);
  const [politicaId, setPoliticaId] = useState<string | null>(null);
  const [cal, setCal] = useState<RascunhoCalendario | null>(null);
  const [pol, setPol] = useState<RascunhoPolitica | null>(null);
  const [valorHora, setValorHora] = useState<string | null>(null);
  const [feriado, setFeriado] = useState({ data: '', descricao: '' });

  //  O ESCOLHIDO: o do seletor; sem escolha, o padrao; sem padrao, o primeiro.
  const calendarioEscolhido =
    calendarios.find((c) => c.id === calendarioId) ?? calendarios.find((c) => c.padrao) ?? calendarios[0] ?? null;
  const politicaEscolhida =
    politicas.find((p) => p.id === politicaId) ?? politicas.find((p) => p.padrao) ?? politicas[0] ?? null;
  const calEmEdicao = cal ?? (calendarioEscolhido ? rascunhoDeCalendario(calendarioEscolhido) : null);
  const polEmEdicao = pol ?? (politicaEscolhida ? rascunhoDePolitica(politicaEscolhida) : null);
  const previa = usePreviaDeVencimentos(politicaEscolhida?.id ?? null);

  if (espacoId === null || config.isLoading) {
    return <div role="status" aria-live="polite" data-testid="suporte-config"><span className="sr-only">Carregando…</span></div>;
  }
  if (config.isError) {
    return (
      <p role="alert" data-testid="suporte-config" className="text-sm text-negative">
        {ehTabelaAusente(config.error)
          ? 'Esta área ainda não foi publicada nesta empresa. Fale com quem cuida do sistema.'
          : 'Não consegui carregar a configuração do suporte agora.'}
      </p>
    );
  }

  const mudarJanela = (chave: DiaDaSemana, i: number, lado: 0 | 1, valor: string) =>
    calEmEdicao && setCal({
      ...calEmEdicao,
      janelas: { ...calEmEdicao.janelas, [chave]: calEmEdicao.janelas[chave].map((p, j) => (j === i ? (lado === 0 ? [valor, p[1]] : [p[0], valor]) : p)) },
    });

  return (
    <div className="flex flex-col gap-6" data-testid="suporte-config">
      <div className="flex flex-col gap-1">
        <RotuloDeMicroprocesso codigo="8.2" texto="classificação e SLA" />
        <h2 className="text-lg font-semibold text-text-primary">Suporte da empresa</h2>
        {!podeGerir ? <p className="text-sm text-text-secondary">Só quem tem o verbo "Configurar o suporte" altera esta página.</p> : null}
      </div>

      <GlassCard data-testid="suporte-config-calendario" className="flex flex-col gap-3 p-5">
        <h3 className="text-base font-semibold text-text-primary">Calendário de expediente</h3>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Calendário" value={calendarioEscolhido?.id ?? ''}
            onChange={(e) => { setCalendarioId(e.target.value); setCal(null); }}>
            {calendarios.map((c) => <option key={c.id} value={c.id}>{c.nome}{c.padrao ? ' (padrão)' : ''}</option>)}
          </select>
          {podeGerir ? (
            <Button variant="ghost" onClick={() => setCal({ id: null, nome: 'Novo calendário', fuso: 'America/Sao_Paulo', padrao: false, janelas: JANELAS_PADRAO })}>
              Novo calendário
            </Button>
          ) : null}
        </div>
        {calEmEdicao ? (
          <>
            <label>Nome do calendário
              <input value={calEmEdicao.nome} disabled={!podeGerir} onChange={(e) => setCal({ ...calEmEdicao, nome: e.target.value })} />
            </label>
            <label>Fuso horário
              <input value={calEmEdicao.fuso} disabled={!podeGerir} onChange={(e) => setCal({ ...calEmEdicao, fuso: e.target.value })} />
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={calEmEdicao.padrao} disabled={!podeGerir}
                onChange={(e) => setCal({ ...calEmEdicao, padrao: e.target.checked })} />
              Calendário padrão
            </label>
            {DIAS.map(({ chave, rotulo }) => (
              <div key={chave} className="flex flex-wrap items-center gap-2">
                <span className="w-24 text-sm text-text-primary">{rotulo}</span>
                {calEmEdicao.janelas[chave].map(([ini, fim], i) => (
                  <span key={`${chave}-${i}`} className="flex items-center gap-1">
                    <input aria-label={`${rotulo} início ${i + 1}`} type="time" value={ini} disabled={!podeGerir} onChange={(e) => mudarJanela(chave, i, 0, e.target.value)} />
                    <input aria-label={`${rotulo} fim ${i + 1}`} type="time" value={fim} disabled={!podeGerir} onChange={(e) => mudarJanela(chave, i, 1, e.target.value)} />
                    {podeGerir ? (
                      <Button variant="ghost" onClick={() => setCal({ ...calEmEdicao, janelas: { ...calEmEdicao.janelas, [chave]: calEmEdicao.janelas[chave].filter((_, j) => j !== i) } })}>Remover</Button>
                    ) : null}
                  </span>
                ))}
                {podeGerir ? (
                  <Button variant="ghost" onClick={() => setCal({ ...calEmEdicao, janelas: { ...calEmEdicao.janelas, [chave]: [...calEmEdicao.janelas[chave], ['08:00', '12:00']] } })}>Adicionar janela</Button>
                ) : null}
              </div>
            ))}
            {podeGerir ? (
              <Button onClick={() => salvarCal.mutate(calEmEdicao, { onSuccess: (id) => { setCalendarioId(id); setCal(null); } })}>Salvar calendário</Button>
            ) : null}
          </>
        ) : null}

        {calendarioEscolhido && calEmEdicao?.id === calendarioEscolhido.id ? (
          <div data-testid="suporte-config-feriados" className="flex flex-col gap-2">
            <h4 className="text-sm font-semibold text-text-primary">Feriados</h4>
            <ul>
              {calendarioEscolhido.feriados.map((f) => (
                <li key={f.id} className="flex items-center gap-2 text-sm">
                  <span className="font-dado num">{f.data.split('-').reverse().join('/')}</span>
                  <span>{f.descricao}</span>
                  {podeGerir ? <Button variant="ghost" onClick={() => removerFer.mutate(f.id)}>Remover</Button> : null}
                </li>
              ))}
            </ul>
            {podeGerir ? (
              <div className="flex flex-wrap gap-2">
                <input aria-label="Data do feriado" type="date" value={feriado.data} onChange={(e) => setFeriado({ ...feriado, data: e.target.value })} />
                <input aria-label="Descrição do feriado" value={feriado.descricao} onChange={(e) => setFeriado({ ...feriado, descricao: e.target.value })} />
                <Button onClick={() => salvarFer.mutate({ calendarioId: calendarioEscolhido.id, data: feriado.data as DataISO, descricao: feriado.descricao }, { onSuccess: () => setFeriado({ data: '', descricao: '' }) })}>Adicionar feriado</Button>
              </div>
            ) : null}
          </div>
        ) : null}
      </GlassCard>

      <GlassCard data-testid="suporte-config-politica" className="flex flex-col gap-3 p-5">
        <h3 className="text-base font-semibold text-text-primary">Políticas de SLA</h3>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Política" value={politicaEscolhida?.id ?? ''}
            onChange={(e) => { setPoliticaId(e.target.value); setPol(null); }}>
            {politicas.map((p) => (
              <option key={p.id} value={p.id}>{p.nome}{p.padrao ? ' (padrão)' : ''}{p.ativa ? '' : ' (inativa)'}</option>
            ))}
          </select>
          {podeGerir && polEmEdicao ? (
            <Button variant="ghost" onClick={() => setPol({ ...polEmEdicao, id: null, nome: 'Nova política', padrao: false, ativa: true })}>Nova política</Button>
          ) : null}
        </div>
        {polEmEdicao ? (
          <>
            <label>Nome da política
              <input value={polEmEdicao.nome} disabled={!podeGerir} onChange={(e) => setPol({ ...polEmEdicao, nome: e.target.value })} />
            </label>
            <label>Calendário da política
              <select value={polEmEdicao.calendario_id} disabled={!podeGerir} onChange={(e) => setPol({ ...polEmEdicao, calendario_id: e.target.value })}>
                {calendarios.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
            </label>
            <label>Dias para encerrar
              <input type="number" min={1} max={28} value={polEmEdicao.dias_para_encerrar} disabled={!podeGerir}
                onChange={(e) => setPol({ ...polEmEdicao, dias_para_encerrar: Number(e.target.value) })} />
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={polEmEdicao.padrao} disabled={!podeGerir} onChange={(e) => setPol({ ...polEmEdicao, padrao: e.target.checked })} />
              Política padrão
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={polEmEdicao.ativa} disabled={!podeGerir} onChange={(e) => setPol({ ...polEmEdicao, ativa: e.target.checked })} />
              Ativa
            </label>
            {PRIORIDADES.map((pr) => {
              const m = polEmEdicao.metas.find((x) => x.prioridade === pr);
              if (!m) return null;
              const trocar = (campo: 'modo' | 'primeira_resposta_min' | 'resolucao_min', v: string) =>
                setPol({
                  ...polEmEdicao,
                  metas: polEmEdicao.metas.map((x) =>
                    x.prioridade === pr ? (campo === 'modo' ? { ...x, modo: v as ModoContagemSla } : { ...x, [campo]: Number(v) }) : x),
                });
              return (
                <div key={pr} className="flex flex-wrap items-center gap-2">
                  <span className="w-24 text-sm">{ROTULO_PRIORIDADE[pr]}</span>
                  <select aria-label={`Modo ${ROTULO_PRIORIDADE[pr]}`} value={m.modo} disabled={!podeGerir} onChange={(e) => trocar('modo', e.target.value)}>
                    <option value="horas_uteis">Horas úteis</option>
                    <option value="horas_corridas">Horas corridas</option>
                  </select>
                  <input aria-label={`Primeira resposta (min) ${ROTULO_PRIORIDADE[pr]}`} type="number" min={1} value={m.primeira_resposta_min} disabled={!podeGerir} onChange={(e) => trocar('primeira_resposta_min', e.target.value)} />
                  <input aria-label={`Resolução (min) ${ROTULO_PRIORIDADE[pr]}`} type="number" min={1} value={m.resolucao_min} disabled={!podeGerir} onChange={(e) => trocar('resolucao_min', e.target.value)} />
                </div>
              );
            })}
            {podeGerir ? (
              <Button onClick={() => salvarPol.mutate(polEmEdicao, { onSuccess: (id) => { setPoliticaId(id); setPol(null); } })}>Salvar política</Button>
            ) : null}
          </>
        ) : null}
        <div data-testid="suporte-config-previa" className="text-sm text-text-secondary">
          {previa.data ? (
            <>
              <p>um chamado urgente aberto agora vence em {formatarInstante(previa.data.urgente.primeira_resposta_vence_em)} (primeira resposta)</p>
              <p>um chamado urgente aberto agora vence em {formatarInstante(previa.data.urgente.resolucao_vence_em)} (resolução)</p>
            </>
          ) : null}
        </div>
      </GlassCard>

      <GlassCard data-testid="suporte-config-hora-avulsa" className="flex flex-col gap-2 p-5">
        <h3 className="text-base font-semibold text-text-primary">Valor da hora avulsa</h3>
        <p className="text-sm text-text-secondary">Sem valor, o atendimento sem contrato não é faturável.</p>
        <input aria-label="Valor da hora avulsa" inputMode="decimal" disabled={!podeGerir}
          value={valorHora ?? (config.data?.valor_hora_avulsa === null ? '' : String(config.data?.valor_hora_avulsa ?? ''))}
          onChange={(e) => setValorHora(e.target.value)} />
        {podeGerir ? (
          <Button onClick={() => salvarHora.mutate(valorHora === null || valorHora.trim() === '' ? null : Number(valorHora.replace(',', '.')))}>Salvar</Button>
        ) : null}
      </GlassCard>
    </div>
  );
}
```

⚠️ O "padrão" só se desmarca elegendo outro: a RPC recusa com `22023` e o toast mostra a mensagem do banco.

Rota (`router.tsx`, logo abaixo de `:706`):

```tsx
          // Suporte (fase Suporte, microprocesso 8.2, T9) — sub-rota de Perfil, molde de Fiscal.
          { path: paths.empresaPerfilSuporte, element: <SuporteConfigPage /> },
```

Cartão (`PerfilPage.tsx`, logo abaixo do cartão Fiscal) — **cópia estrutural do cartão de `:187-215`** com `to={paths.empresaPerfilSuporte}`, `aria-label="Suporte da empresa. Expediente, feriados, metas de SLA e valor da hora avulsa."`, título `Suporte da empresa` e subtítulo `Expediente, feriados, metas de SLA e valor da hora avulsa`.

- [ ] **Step 3: `cd app && npm run lint && npm run build`** — limpos, zero `jsx-a11y`.

- [ ] **Step 4: Conferência — DOIS `grep`, saídas coladas**

```
git status --short && git diff --stat
grep -rn "somarMinutos\|minutosEntre" app/src/features
grep -n "gerir_suporte" app/src/features/empresa/pages/SuporteConfigPage.tsx
```
🔴 O primeiro vem **vazio** (a prévia é do banco). 🔴 O segundo acha o `temVerbo(vinculo, 'gerir_suporte')` que decide leitura × edição — e nada mais.

- [ ] **Step 5: Commit**

```bash
git add app/src/features/empresa/pages/SuporteConfigPage.tsx app/src/routes/paths.ts app/src/routes/router.tsx app/src/features/empresa/lazy.ts app/src/features/empresa/pages/PerfilPage.tsx
git commit -m "feat(empresa): perfil suporte -- expediente com janelas por dia e feriados, politica de SLA com modo por prioridade, valor da hora avulsa e a previa de vencimento lida do banco, com o cartao em perfil (fase Suporte, T9)"
```

**Critério de pronto:** build/lint limpos; os textos literais da §9.5; nenhuma conta de prazo no cliente; a rota e o cartão existem; a direção da `impeccable` colada.

---

### Task 10: A aba Suporte — a fila, "Abrir chamado", "Pegar o próximo", e a nav de 13 para 14

**Modelo: `sonnet`** + 🔴 **REQUIRED SUB-SKILL: `impeccable`**.

**Files:**
- Create: `app/src/features/empresa/SuportePage.tsx`
- Create: `app/src/features/empresa/components/suporte/RelogioDeSla.tsx`
- Create: `app/src/features/empresa/components/suporte/DialogoAbrirChamado.tsx`
- Modify: `app/src/routes/paths.ts` (`empresaSuporte: '/empresa/suporte'`, `previewEmpresaSuporte: '/__preview/empresa-suporte'`)
- Modify: `app/src/routes/router.tsx` (rota protegida ao lado de `:681`; preview no molde de `:568-587`)
- Modify: `app/src/features/empresa/lazy.ts`
- Modify: `app/src/features/empresa/itensDeNavegacao.ts` (o item `Suporte`, **depois de `Faturamento`**, ícone `LifeBuoy` de `lucide-react`)
- 🔴 Modify (F4, as contagens de nav — **todas as linhas medidas no HEAD `8a8a076`**): `app/tests/visual/empresa-shell.spec.ts:48,146` · `app/tests/visual-empresa/cadastro-pendente.spec.ts:171,282` · `espaco-ativo-admin.spec.ts:243,266` · `nav-gaveta.spec.ts:164,276` · `nav-por-permissao.spec.ts:65,71,97,105` · `nav-retratil.spec.ts:43,65,90,189,262` · `paleta.spec.ts:173,190,214,220,236,241,248` · `primeira-pessoa.spec.ts:198,234,252,265` · `topbar-durante-resolucao-nav.spec.ts:98`

**Interfaces:**
- Consumes: T1 (`slaDoChamado`, `ROTULO_ESTADO_SLA`, `ROTULO_STATUS_CHAMADO`, `ROTULO_PRIORIDADE`, `ROTULO_ORIGEM`); T8 (`useFilaDeChamados`, `useAbrirChamado`, `usePegarProximo`, `usePreviaDeVencimentos`); `useClientes`, `useContratos`, `useSetores`, `useMembros`, `useContatosDoCliente`.
- Produces: `data-testid` `suporte-fila`, `suporte-linha-chamado` (uma por linha, com `data-chamado-id`), `suporte-relogio-resposta`, `suporte-relogio-resolucao`, `suporte-abrir-chamado`, `suporte-pegar-proximo`, `suporte-dialogo-abrir`, `suporte-previa-prazos`; `RelogioDeSla({ rotulo, estado, venceEm })`; a ficha é aberta por **`?chamado=<id>`** na mesma página (T11).

**Conteúdo (§9.1–§9.2), literal:**
- **Filtros:** setor; status efetivo (multi: `Novo`, `Em atendimento`, `Aguardando cliente`, `Resolvido`, `Encerrado`, `Cancelado` — padrão os **três abertos**); prioridade; responsável (`Todos`, `Meus`, `Sem responsável`); estado de SLA (os seis rótulos). Ordenação: **vence primeiro** (sem seletor).
- **Cada linha:** `#<numero>`, título, cliente, prioridade, nível (`N1`/`N2`/`N3`), responsável (nome via `useMembros`, ou `Sem responsável`), e **os dois relógios** — `Resposta` e `Resolução` — cada um com o **texto** de `ROTULO_ESTADO_SLA` e a data de vencimento; **cor só como reforço** (`estourado` → `text-negative`, `em_risco` → `text-warning`).
- **Botões:** `Abrir chamado` (se `temVerbo(vinculo, 'atender_chamados')`); `Pegar o próximo` (idem, e exige um setor escolhido no filtro — sem setor, o botão fica **desabilitado** com `title="Escolha a fila (setor) para pegar o próximo"`).
- **Diálogo "Abrir chamado"** na ordem da §9.2: Cliente → Contato (select dos ativos + opção `Novo contato`, que abre nome/e-mail/telefone inline e grava junto) → Contrato em vigor (select dos contratos `vigente` do cliente; **pré-seleciona se houver um só**) → Setor (pré-preenchido pelo setor do contrato) → Origem → Prioridade → Título/Descrição → **antes do botão `Abrir chamado`**, o bloco `suporte-previa-prazos` com `Primeira resposta até DD/MM/AAAA HH:MM` e `Resolução até DD/MM/AAAA HH:MM`, lidos de `usePreviaDeVencimentos(politicaDoContrato ?? politicaPadrao)` na prioridade escolhida.
- **Estados:** carregando, tabela ausente (texto fixo da T9), fila vazia `Nenhum chamado neste recorte.`

- [ ] **Step 1: Ver o vermelho das contagens ANTES de mexer em teste**

Acrescente o item de nav:

```ts
    { para: paths.empresaSuporte,     rotulo: 'Suporte',     Icone: LifeBuoy,      grupo: 'operacao' },
```

**logo depois** da linha de `Faturamento` em `itensParaNav`, e `LifeBuoy` no import de `lucide-react`. Rode, sem tocar teste, e cole:

```
cd app && npx playwright test --project=visual tests/visual/empresa-shell.spec.ts
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/nav-por-permissao.spec.ts tests/visual-empresa/paleta.spec.ts tests/visual-empresa/nav-retratil.spec.ts
```
🔴 **Esperado: VERMELHOS.** ⚠️ Se algum ficar verde, a nav deixou de derivar de `itensParaNav` — **PARE e relate**.

- [ ] **Step 2: Consertar as contagens (F4) — número a número, com a âncora do rótulo novo**

Em cada linha listada em Files: `toHaveCount(13)` → `toHaveCount(14)`, `toBe(13)` → `toBe(14)`, `toHaveCount(12)` → `toHaveCount(13)` (os de "sem `gerir_pessoas`" em `nav-por-permissao.spec.ts:71` e `paleta.spec.ts:190,214`), os títulos (`12 itens, não 13` → `13 itens, não 14`; `13 itens` → `14 itens`; `os 12 destinos` → `os 13 destinos`; `o 13º destino` → `o 14º destino`), o comentário de `primeira-pessoa.spec.ts:198` e o de `empresa-shell.spec.ts:146` (acrescentar `14 desde a fase Suporte (14/09) — ` no início), e `paleta.spec.ts:241` → `expect(rotulosDaBarra[13]).toBe('Hierarquia');`. 🔴 **E a âncora positiva em `nav-por-permissao.spec.ts`, logo depois de `:105`:**

```ts
  // Ancora POSITIVA da fase Suporte: sem ela `toHaveCount(14)` passaria com qualquer 14o item.
  await expect(page.getByRole('link', { name: 'Suporte' })).toBeVisible();
```

⚠️ **Rotas dos testes de nav com rede mockada:** a aba Suporte não é visitada por eles; se algum deles abrir `/empresa/suporte` por navegação, acrescente `page.route('**/rest/v1/chamados_com_sla*', …'[]')` no arquivo — e diga no relatório qual.

- [ ] **Step 3: Invocar `impeccable`** com o brief: *a fila é a tela onde a fase se decide; a ousadia é UMA — os dois relógios, legíveis de longe, texto sempre, cor como reforço; todo o resto quieto, tokens do Volt Empresa.* Cole a direção.

- [ ] **Step 4: `RelogioDeSla.tsx`**

```tsx
import { cn } from '../../../../components/ui';
import { ROTULO_ESTADO_SLA, type EstadoDeSla } from '../../../../lib/suporte';

/** Um relogio de SLA (§6.4, §9.1): TEXTO sempre, cor so como reforco -- nunca so cor. */
export function RelogioDeSla({ rotulo, estado, venceEm, testId }: { rotulo: string; estado: EstadoDeSla | null; venceEm: string; testId: string }) {
  const quando = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(venceEm));
  return (
    <span data-testid={testId} data-estado={estado ?? 'sem-relogio'} className="flex flex-col">
      <span className="text-xs text-text-muted">{rotulo}</span>
      <span className={cn('text-sm font-semibold', estado === 'estourado' && 'text-negative', estado === 'em_risco' && 'text-warning')}>
        {estado === null ? '—' : ROTULO_ESTADO_SLA[estado]}
      </span>
      <span className="font-dado num text-xs text-text-secondary">{quando}</span>
    </span>
  );
}
```

- [ ] **Step 5: `SuportePage.tsx` e `DialogoAbrirChamado.tsx`** — o contrato de dados (o layout sai do Step 3):

```tsx
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button, GlassCard } from '../../components/ui';
import { RotuloDeMicroprocesso } from './components/RotuloDeMicroprocesso';
import { RelogioDeSla } from './components/suporte/RelogioDeSla';
import { DialogoAbrirChamado } from './components/suporte/DialogoAbrirChamado';
import { FichaDoChamado } from './components/suporte/FichaDoChamado';
import { ehTabelaAusente, useFilaDeChamados, useMembros, useMeuVinculo, usePegarProximo, useSetores } from '../../lib/hooks';
import {
  ROTULO_ESTADO_SLA, ROTULO_PRIORIDADE, ROTULO_STATUS_CHAMADO,
  type EstadoDeSla, type PrioridadeChamado, type StatusChamado,
} from '../../lib/suporte';
import type { FiltroDaFila, FiltroResponsavel } from '../../lib/services/suporte';
import { useEspacoAtivo } from '../../lib/espacoAtivoContexto';
import type { MeuVinculo } from '../../lib/hooks/useMeuVinculo';
import type { Permissao } from '../../lib/permissoes';

function temVerbo(vinculo: MeuVinculo | null, verbo: Permissao): boolean {
  if (vinculo === null) return false;
  return vinculo.papel === 'dono' || (vinculo.permissoes ?? []).includes(verbo);
}

const ABERTOS: StatusChamado[] = ['novo', 'em_atendimento', 'aguardando_cliente'];

/**
 * Suporte (fase Suporte, `8.1`/`8.3`, T10) -- a 14a aba. A fila le
 * `chamados_com_sla` e filtra por `status_efetivo`, NUNCA por `status` cru.
 * Ordenacao unica: vence primeiro. A ficha abre por `?chamado=` (T11).
 */
export function SuportePage() {
  const { espacoId, usuarioId } = useEspacoAtivo();
  const { vinculo } = useMeuVinculo();
  const setores = useSetores(espacoId);
  const membros = useMembros(espacoId);
  const [params, setParams] = useSearchParams();
  const chamadoAberto = params.get('chamado');
  const [filtro, setFiltro] = useState<FiltroDaFila>({
    setorId: null, status: ABERTOS, prioridade: null, responsavel: 'todos', estadoSla: null, usuarioId: usuarioId ?? null,
  });
  const fila = useFilaDeChamados(espacoId, filtro);
  const pegar = usePegarProximo();
  const [abrindo, setAbrindo] = useState(false);
  const podeAtender = temVerbo(vinculo, 'atender_chamados');
  const nomeDe = (uid: string | null) =>
    uid === null ? 'Sem responsável' : (membros.data ?? []).find((m) => m.usuario_id === uid)?.nome ?? '—';

  function abrirFicha(id: string) {
    setParams((prev) => { const p = new URLSearchParams(prev); p.set('chamado', id); return p; }, { replace: true });
  }

  return (
    <div className="flex flex-col gap-6">
      <GlassCard className="flex flex-col gap-3 p-5">
        <RotuloDeMicroprocesso codigo="8.3" texto="triagem e atribuição" />
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-semibold text-text-primary">Suporte</h2>
          {podeAtender ? (
            <>
              <Button data-testid="suporte-abrir-chamado" onClick={() => setAbrindo(true)}>Abrir chamado</Button>
              <Button data-testid="suporte-pegar-proximo" variant="ghost" disabled={filtro.setorId === null}
                title={filtro.setorId === null ? 'Escolha a fila (setor) para pegar o próximo' : undefined}
                onClick={() => filtro.setorId && pegar.mutate(filtro.setorId, { onSuccess: (id) => id && abrirFicha(id) })}>
                Pegar o próximo
              </Button>
            </>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <select aria-label="Setor" value={filtro.setorId ?? ''} onChange={(e) => setFiltro({ ...filtro, setorId: e.target.value || null })}>
            <option value="">Todos os setores</option>
            {(setores.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
          </select>
          <select aria-label="Responsável" value={filtro.responsavel} onChange={(e) => setFiltro({ ...filtro, responsavel: e.target.value as FiltroResponsavel })}>
            <option value="todos">Todos</option>
            <option value="meus">Meus</option>
            <option value="sem">Sem responsável</option>
          </select>
          <select aria-label="Prioridade" value={filtro.prioridade ?? ''}
            onChange={(e) => setFiltro({ ...filtro, prioridade: e.target.value === '' ? null : (e.target.value as PrioridadeChamado) })}>
            <option value="">Todas as prioridades</option>
            {(Object.keys(ROTULO_PRIORIDADE) as PrioridadeChamado[]).map((p) => <option key={p} value={p}>{ROTULO_PRIORIDADE[p]}</option>)}
          </select>
          {/* O estado de SLA filtra o relogio de RESOLUCAO (`sla_resolucao`, services/suporte.ts). */}
          <select aria-label="Estado de SLA" value={filtro.estadoSla ?? ''}
            onChange={(e) => setFiltro({ ...filtro, estadoSla: e.target.value === '' ? null : (e.target.value as EstadoDeSla) })}>
            <option value="">Todos os estados de SLA</option>
            {(Object.keys(ROTULO_ESTADO_SLA) as EstadoDeSla[]).map((s) => <option key={s} value={s}>{ROTULO_ESTADO_SLA[s]}</option>)}
          </select>
          {(Object.keys(ROTULO_STATUS_CHAMADO) as StatusChamado[]).map((s) => (
            <label key={s} className="flex items-center gap-1 text-sm">
              <input type="checkbox" checked={filtro.status.includes(s)}
                onChange={(e) => setFiltro({ ...filtro, status: e.target.checked ? [...filtro.status, s] : filtro.status.filter((x) => x !== s) })} />
              {ROTULO_STATUS_CHAMADO[s]}
            </label>
          ))}
        </div>
      </GlassCard>

      <GlassCard padding="none" className="overflow-x-auto" data-testid="suporte-fila">
        {espacoId === null || fila.isLoading ? (
          <div role="status" aria-live="polite" className="p-5"><span className="sr-only">Carregando a fila…</span></div>
        ) : fila.isError ? (
          <p role="alert" className="p-5 text-sm text-negative">
            {ehTabelaAusente(fila.error) ? 'Esta área ainda não foi publicada nesta empresa. Fale com quem cuida do sistema.' : 'Não consegui carregar a fila agora.'}
          </p>
        ) : (fila.data ?? []).length === 0 ? (
          <p className="p-5 text-sm text-text-secondary">Nenhum chamado neste recorte.</p>
        ) : (
          <ul>
            {(fila.data ?? []).map((ch) => (
              <li key={ch.id} data-testid="suporte-linha-chamado" data-chamado-id={ch.id}>
                <button type="button" className="flex w-full flex-wrap items-center gap-4 p-4 text-left" onClick={() => abrirFicha(ch.id)}>
                  <span className="font-dado num">#{ch.numero}</span>
                  <span className="font-semibold text-text-primary">{ch.titulo}</span>
                  <span className="text-text-secondary">{ch.cliente?.nome ?? '—'}</span>
                  <span>{ROTULO_PRIORIDADE[ch.prioridade]}</span>
                  <span>{ch.nivel.toUpperCase()}</span>
                  <span>{nomeDe(ch.responsavel_id)}</span>
                  <span>{ROTULO_STATUS_CHAMADO[ch.status_efetivo]}</span>
                  <RelogioDeSla rotulo="Resposta" estado={ch.sla_resposta} venceEm={ch.primeira_resposta_vence_em} testId="suporte-relogio-resposta" />
                  <RelogioDeSla rotulo="Resolução" estado={ch.sla_resolucao} venceEm={ch.resolucao_vence_em} testId="suporte-relogio-resolucao" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </GlassCard>

      {chamadoAberto ? <FichaDoChamado key={chamadoAberto} chamadoId={chamadoAberto} /> : null}
      {abrindo ? <DialogoAbrirChamado open onClose={() => setAbrindo(false)} onAberto={(id) => { setAbrindo(false); abrirFicha(id); }} /> : null}
    </div>
  );
}
```

⚠️ **A T10 NÃO pode importar `FichaDoChamado` antes da T11 existir** (import de arquivo ausente não compila). **Na T10, a linha `{chamadoAberto ? <FichaDoChamado … /> : null}` e o import ficam FORA**; a T11 os acrescenta. Confira `m.usuario_id`/`m.nome` contra o tipo real de `useMembros` (`grep -n "export function useMembros" -A12 app/src/lib/hooks/*.ts`, cole) e use os nomes de lá.

`DialogoAbrirChamado.tsx`:

```tsx
import { useMemo, useState } from 'react';
import { Button, Dialog } from '../../../../components/ui';
import {
  useAbrirChamado, useClientes, useConfiguracaoDoSuporte, useContatosDoCliente, useContratos,
  usePreviaDeVencimentos, useSetores,
} from '../../../../lib/hooks';
import { ROTULO_ORIGEM, ROTULO_PRIORIDADE, type OrigemChamado, type PrioridadeChamado } from '../../../../lib/suporte';
import { useEspacoAtivo } from '../../../../lib/espacoAtivoContexto';

const NOVO = '__novo__';

/** Abrir chamado (§9.2, `8.1`): os dois prazos que vao nascer aparecem ANTES de gravar, lidos do banco. */
export function DialogoAbrirChamado({ open, onClose, onAberto }: { open: boolean; onClose: () => void; onAberto: (id: string) => void }) {
  const { espacoId } = useEspacoAtivo();
  const clientes = useClientes(espacoId);
  const setores = useSetores(espacoId);
  const contratos = useContratos(espacoId, 'andamento');
  const config = useConfiguracaoDoSuporte(espacoId);
  const abrir = useAbrirChamado();
  const [clienteId, setClienteId] = useState('');
  const contatos = useContatosDoCliente(clienteId || null);
  const [contatoId, setContatoId] = useState('');
  const [novo, setNovo] = useState({ nome: '', email: '', telefone: '' });
  const [contratoEscolhido, setContratoEscolhido] = useState<string | null>(null);
  const [setorEscolhido, setSetorEscolhido] = useState<string | null>(null);
  const [origem, setOrigem] = useState<OrigemChamado>('telefone');
  const [prioridade, setPrioridade] = useState<PrioridadeChamado>('normal');
  const [titulo, setTitulo] = useState('');
  const [descricao, setDescricao] = useState('');

  const doCliente = useMemo(
    () => (contratos.data ?? []).filter((c) => c.cliente_id === clienteId && c.status === 'vigente'),
    [contratos.data, clienteId],
  );
  //  Pre-seleciona se houver UM so (§9.2).
  const contratoId = contratoEscolhido ?? (doCliente.length === 1 ? doCliente[0].id : null);
  const contrato = doCliente.find((c) => c.id === contratoId) ?? null;
  const setorId = setorEscolhido ?? contrato?.setor_id ?? null;
  const politicaId = contrato?.politica_sla_id ?? config.data?.politicas.find((p) => p.padrao)?.id ?? null;
  const previa = usePreviaDeVencimentos(politicaId);
  const quando = (iso: string) => new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso));

  function confirmar() {
    abrir.mutate(
      {
        cliente_id: clienteId,
        contato_id: contatoId && contatoId !== NOVO ? contatoId : null,
        novo_contato: contatoId === NOVO ? { nome: novo.nome, email: novo.email || null, telefone: novo.telefone || null } : null,
        contrato_id: contratoId,
        setor_id: setorId,
        origem, prioridade, titulo, descricao, categoria: null, faturavel: true,
      },
      { onSuccess: (id) => onAberto(id) },
    );
  }

  return (
    <Dialog open={open} onClose={onClose} titulo="Abrir chamado" largura="lg"
      footer={<Button data-testid="suporte-confirmar-abertura" onClick={confirmar} disabled={abrir.isPending}>Abrir chamado</Button>}>
      <div data-testid="suporte-dialogo-abrir" className="flex flex-col gap-3">
        <label>Cliente
          <select value={clienteId} onChange={(e) => { setClienteId(e.target.value); setContatoId(''); setContratoEscolhido(null); }}>
            <option value="">Escolha o cliente</option>
            {(clientes.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        </label>
        <label>Contato
          <select value={contatoId} onChange={(e) => setContatoId(e.target.value)} disabled={clienteId === ''}>
            <option value="">Escolha o contato</option>
            {(contatos.data ?? []).filter((c) => c.ativo).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            <option value={NOVO}>Novo contato</option>
          </select>
        </label>
        {contatoId === NOVO ? (
          <fieldset className="flex flex-col gap-2">
            <legend>Novo contato</legend>
            <input aria-label="Nome do contato" value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} />
            <input aria-label="E-mail do contato" value={novo.email} onChange={(e) => setNovo({ ...novo, email: e.target.value })} />
            <input aria-label="Telefone do contato" value={novo.telefone} onChange={(e) => setNovo({ ...novo, telefone: e.target.value })} />
          </fieldset>
        ) : null}
        <label>Contrato em vigor
          <select value={contratoId ?? ''} onChange={(e) => setContratoEscolhido(e.target.value || null)}>
            <option value="">Sem contrato (tempo e material)</option>
            {doCliente.map((c) => <option key={c.id} value={c.id}>#{c.numero} — {c.titulo}</option>)}
          </select>
        </label>
        <label>Setor
          <select value={setorId ?? ''} onChange={(e) => setSetorEscolhido(e.target.value || null)}>
            <option value="">Escolha a fila</option>
            {(setores.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
          </select>
        </label>
        <label>Origem
          <select value={origem} onChange={(e) => setOrigem(e.target.value as OrigemChamado)}>
            {(Object.keys(ROTULO_ORIGEM) as OrigemChamado[]).map((o) => <option key={o} value={o}>{ROTULO_ORIGEM[o]}</option>)}
          </select>
        </label>
        <label>Prioridade
          <select value={prioridade} onChange={(e) => setPrioridade(e.target.value as PrioridadeChamado)}>
            {(Object.keys(ROTULO_PRIORIDADE) as PrioridadeChamado[]).map((p) => <option key={p} value={p}>{ROTULO_PRIORIDADE[p]}</option>)}
          </select>
        </label>
        <label>Título<input value={titulo} onChange={(e) => setTitulo(e.target.value)} /></label>
        <label>Descrição<textarea value={descricao} onChange={(e) => setDescricao(e.target.value)} /></label>
        <div data-testid="suporte-previa-prazos" className="text-sm text-text-secondary">
          {previa.data ? (
            <>
              <p>Primeira resposta até {quando(previa.data[prioridade].primeira_resposta_vence_em)}</p>
              <p>Resolução até {quando(previa.data[prioridade].resolucao_vence_em)}</p>
            </>
          ) : null}
        </div>
      </div>
    </Dialog>
  );
}
```

⚠️ `Contrato` (T7) já tem `politica_sla_id`; `Dialog`/`Button` são os de `components/ui` usados por `DialogoEmitirFatura.tsx` — confira as props reais (`grep -n "export function Dialog" -A20 app/src/components/ui/*.tsx`, cole).

Rota protegida (`router.tsx`, ao lado de `:681`):

```tsx
          // Suporte (fase Suporte) — a 14ª aba: a fila de chamados, com a ficha por `?chamado=`.
          { path: paths.empresaSuporte, element: <SuportePage /> },
```

e a de preview no molde literal de `:568-587`, com `path: paths.previewEmpresaSuporte` e `children: [{ index: true, element: <SuportePage /> }]`.

- [ ] **Step 6: Verde nos arquivos de nav e build**

```
cd app && npm run lint && npm run build
cd app && npx playwright test --project=visual tests/visual/empresa-shell.spec.ts
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/cadastro-pendente.spec.ts tests/visual-empresa/espaco-ativo-admin.spec.ts tests/visual-empresa/nav-gaveta.spec.ts tests/visual-empresa/nav-por-permissao.spec.ts
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/nav-retratil.spec.ts tests/visual-empresa/paleta.spec.ts tests/visual-empresa/primeira-pessoa.spec.ts tests/visual-empresa/topbar-durante-resolucao-nav.spec.ts
cd app && npx playwright test --project=unit tests/nav-item-wip.spec.ts
```
Esperado: **PASS** em todos (cole as linhas `N passed`).

- [ ] **Step 7: A conferência — TRÊS `grep`, saídas coladas**

```
git status --short && git diff --stat
grep -rnE "toHaveCount\(13\)|toBe\(13\)" app/tests/visual app/tests/visual-empresa
grep -rn "nav.locator('a')\|\[data-nav-empresa\] a\|itens.count()" app/tests
grep -rn "\.status\b" app/src/features/empresa/SuportePage.tsx
```
🔴 O primeiro: **nenhuma** ocorrência de nav (as que sobrarem são de outra coisa — diga cada uma). 🔴 O segundo: toda ocorrência está num arquivo desta tarefa. 🔴 O terceiro vem **vazio** (a fila usa `status_efetivo`).

- [ ] **Step 8: Commit**

```bash
git add app/src/features/empresa/SuportePage.tsx app/src/features/empresa/components/suporte/RelogioDeSla.tsx app/src/features/empresa/components/suporte/DialogoAbrirChamado.tsx app/src/routes/paths.ts app/src/routes/router.tsx app/src/features/empresa/lazy.ts app/src/features/empresa/itensDeNavegacao.ts app/tests/visual/empresa-shell.spec.ts app/tests/visual-empresa/cadastro-pendente.spec.ts app/tests/visual-empresa/espaco-ativo-admin.spec.ts app/tests/visual-empresa/nav-gaveta.spec.ts app/tests/visual-empresa/nav-por-permissao.spec.ts app/tests/visual-empresa/nav-retratil.spec.ts app/tests/visual-empresa/paleta.spec.ts app/tests/visual-empresa/primeira-pessoa.spec.ts app/tests/visual-empresa/topbar-durante-resolucao-nav.spec.ts
git commit -m "feat(empresa): aba suporte -- a fila por status efetivo e vence primeiro, os dois relogios com texto e cor de reforco, abrir chamado com contato novo inline e os prazos mostrados antes de gravar, pegar o proximo, e a nav de 13 para 14 com a ancora do rotulo novo (fase Suporte, T10)"
```

**Critério de pronto:** as contagens vistas vermelhas no Step 1 e verdes no Step 6; a âncora `Suporte`; nenhum `.status` cru na fila; build/lint limpos; a direção da `impeccable` colada.

---

### Task 11: A ficha do chamado — cabeçalho, linha do tempo, caixa de registro, ações e o bloco Horas

**Modelo: `sonnet`** + 🔴 **REQUIRED SUB-SKILL: `impeccable`**.

**Files:**
- Create: `app/src/features/empresa/components/suporte/FichaDoChamado.tsx`
- Create: `app/src/features/empresa/components/suporte/BarraDeConsumo.tsx`
- Modify: `app/src/features/empresa/SuportePage.tsx` (o import e a linha `{chamadoAberto ? <FichaDoChamado … /> : null}` que a T10 deixou fora)

**Interfaces:**
- Consumes: T1 (`transicoesPermitidas`, `consumoDeHoras`, `formatarMinutos`, `somarMinutos`, `ROTULO_*`); T8 (`useChamado`, `useInteracoes`, `useApontamentos`, `useAcaoNoChamado`, `useApontar`, `useExcluirApontamento`, `useConsumoDeHoras`, `useConfiguracaoDoSuporte`, `useContatosDoCliente`); `useMembros`.
- Produces: `data-testid` `suporte-ficha`, `suporte-ficha-cabecalho`, `suporte-linha-do-tempo`, `suporte-interacao` (com `data-tipo`), `suporte-caixa-registro`, `suporte-aba-resposta`, `suporte-aba-nota`, `suporte-acoes`, `suporte-horas`, `suporte-apontamento` (uma por linha), `suporte-barra-consumo`; `BarraDeConsumo({ consumo })`.

**Conteúdo (§9.3), literal:**
- **Cabeçalho:** `#<numero> <título>`, status efetivo, os dois `RelogioDeSla`, nível, responsável, cliente, contato.
- **Linha do tempo:** cada interação com autor, data e texto; `nota_interna` com **fundo distinto** (`bg-surface-sunken`) e o rótulo **`Nota interna — só a equipe vê`**; `mudanca_status`/`escalonamento`/`atribuicao`/`mudanca_prioridade`/`reabertura`/`homologacao` como linhas de sistema (`de → para`).
- **Caixa de registro** com duas abas: **`Registrar resposta ao cliente`** (subtítulo **`O Volt não envia mensagens. Registre aqui o que você respondeu por telefone, WhatsApp ou e-mail.`**) e **`Nota interna`**; o botão `Registrar`.
- **Ações**, só as de `transicoesPermitidas(status_efetivo, primeira_resposta_em !== null)`, com os rótulos: `Aguardar cliente`, `Retomar`, `Resolver` (pede `Solução`), `Confirmar solução com o cliente` (homologar: contato + via), `Reabrir` (pede motivo), `Escalonar` (nível + motivo), `Atribuir`, `Mudar prioridade`, `Cancelar chamado` (só com `temVerbo(vinculo, 'gerir_suporte')`; pede motivo), e — **só no encerrado** — `Abrir continuação` (título, origem e descrição; a ficha passa para o chamado novo). 🔴 **Não existe "Iniciar atendimento"**: de `novo` só a resposta pública leva a `em_atendimento` (§5.2).
- 🔴 **O aviso de §6.5 na mudança de prioridade:** antes de confirmar, a ficha calcula **com o espelho** se `somarMinutos(criado_em, meta.resolucao_min + pausa_acumulada_min, meta.modo, calendario)` da prioridade nova **já passou**; se sim, mostra **`Com essa prioridade o prazo de resolução já passou — o chamado vai aparecer como estourado.`** ⚠️ **É EXIBIÇÃO, não gravação** — a data gravada volta do banco na releitura. O calendário para o espelho vem de `useConfiguracaoDoSuporte` pelo `sla_snapshot.calendario_id`.
- **Bloco Horas:** a lista de apontamentos (`data`, `h:mm`, descrição, `Faturável`/`Não faturável`, e `Travado` quando `fechamento_id` ou `fatura_item_id`), o formulário `Apontar horas` (data, minutos, descrição, faturável) e, **se o chamado tem contrato**, a `BarraDeConsumo` do período corrente (§7.2).

- [ ] **Step 1: Invocar `impeccable`** (brief: *a ficha é leitura longa; a linha do tempo precisa separar resposta ao cliente de nota interna à primeira vista; relógios no cabeçalho com o mesmo desenho da fila*). Cole a direção.

- [ ] **Step 2: `BarraDeConsumo.tsx`**

```tsx
import { consumoDeHoras } from '../../../../lib/suporte';
import type { ConsumoDoPeriodo } from '../../../../lib/services/suporte';

/** A barra do Movidesk (§7.2): franquia, saldo e excedente, em texto e em barra -- centesimos de hora da pura. */
export function BarraDeConsumo({ consumo }: { consumo: ConsumoDoPeriodo }) {
  if (!consumo.tem_pacote || consumo.periodo_inicio === null || consumo.periodo_inicio === undefined) return null;
  const c = consumoDeHoras({
    franquiaHoras: consumo.franquia_horas ?? 0,
    consumidoHoras: consumo.consumido_horas ?? 0,
    saldoDisponivelHoras: consumo.saldo_disponivel_horas ?? 0,
  });
  const h = (centesimos: number) => (centesimos / 100).toFixed(2).replace('.', ',');
  const periodo = `${consumo.periodo_inicio.split('-').reverse().join('/')} a ${(consumo.periodo_fim ?? '').split('-').reverse().join('/')}`;
  return (
    <div data-testid="suporte-barra-consumo" className="flex flex-col gap-1">
      <p className="text-xs text-text-muted">Pacote de horas — {periodo}{consumo.fechado ? ' (fechado)' : ''}</p>
      <div role="img" aria-label={`${c.percentualDaFranquia}% da franquia consumida`} className="h-2 w-full rounded bg-surface-sunken">
        <div className="h-2 rounded bg-accent-strong" style={{ width: `${c.percentualDaFranquia}%` }} />
      </div>
      <p className="font-dado num text-sm">
        Franquia {h(c.daFranquia)} h · Saldo usado {h(c.doSaldo)} h · Excedente {h(c.excedente)} h
      </p>
    </div>
  );
}
```

- [ ] **Step 3: `FichaDoChamado.tsx`** — o contrato de dados:

```tsx
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button, GlassCard, cn } from '../../../../components/ui';
import { RelogioDeSla } from './RelogioDeSla';
import { BarraDeConsumo } from './BarraDeConsumo';
import {
  useAbrirContinuacao, useAcaoNoChamado, useApontamentos, useApontar, useChamado, useConfiguracaoDoSuporte,
  useConsumoDeHoras, useContatosDoCliente, useExcluirApontamento, useInteracoes, useMembros, useMeuVinculo,
} from '../../../../lib/hooks';
import {
  ROTULO_ORIGEM, ROTULO_PRIORIDADE, ROTULO_STATUS_CHAMADO, formatarMinutos, somarMinutos, transicoesPermitidas,
  type NivelAtendimento, type OrigemChamado, type PrioridadeChamado,
} from '../../../../lib/suporte';
import { useEspacoAtivo } from '../../../../lib/espacoAtivoContexto';
import type { MeuVinculo } from '../../../../lib/hooks/useMeuVinculo';
import type { Permissao } from '../../../../lib/permissoes';
import type { DataISO } from '../../../../types';

function temVerbo(vinculo: MeuVinculo | null, verbo: Permissao): boolean {
  if (vinculo === null) return false;
  return vinculo.papel === 'dono' || (vinculo.permissoes ?? []).includes(verbo);
}

function hojeIso(): DataISO {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` as DataISO;
}

type FormDeAcao = 'resolver' | 'homologar' | 'reabrir' | 'escalonar' | 'atribuir' | 'cancelar' | 'continuacao';
const CAMPO_VAZIO = { texto: '', titulo: '', contatoId: '', via: 'telefone' as OrigemChamado, nivel: 'n2' as NivelAtendimento, responsavelId: '' };

/**
 * A ficha do chamado (§9.3, `8.4`/`8.5`/`8.6`, T11). As acoes oferecidas sao as
 * de `transicoesPermitidas` -- a UI nao oferece o que a RPC recusaria.
 */
export function FichaDoChamado({ chamadoId }: { chamadoId: string }) {
  const { espacoId } = useEspacoAtivo();
  const { vinculo } = useMeuVinculo();
  const chamado = useChamado(chamadoId);
  const interacoes = useInteracoes(chamadoId);
  const apontamentos = useApontamentos(chamadoId);
  const config = useConfiguracaoDoSuporte(espacoId);
  const acao = useAcaoNoChamado();
  const apontarM = useApontar();
  const excluir = useExcluirApontamento();
  const consumo = useConsumoDeHoras(chamado.data?.contrato_id ?? null, hojeIso());
  const [aba, setAba] = useState<'resposta' | 'nota'>('resposta');
  const [texto, setTexto] = useState('');
  const [novaPrioridade, setNovaPrioridade] = useState<PrioridadeChamado | null>(null);
  const [apontamento, setApontamento] = useState({ data: hojeIso() as string, minutos: '', descricao: '', faturavel: true });
  //  Os seis formularios de acao que pedem campo. Hooks ANTES de qualquer retorno antecipado.
  const [form, setForm] = useState<FormDeAcao | null>(null);
  const [campo, setCampo] = useState(CAMPO_VAZIO);
  const contatos = useContatosDoCliente(chamado.data?.cliente_id ?? null);
  const membros = useMembros(espacoId);
  const limpar = () => { setForm(null); setCampo(CAMPO_VAZIO); };
  const continuar = useAbrirContinuacao();
  const [, setParams] = useSearchParams();

  if (chamado.isLoading) return <div role="status" data-testid="suporte-ficha"><span className="sr-only">Carregando o chamado…</span></div>;
  const ch = chamado.data;
  if (!ch) return null;
  const acoes = transicoesPermitidas(ch.status_efetivo, ch.primeira_resposta_em !== null);

  function confirmarAcao(id: string) {
    const opcoes = { onSuccess: limpar };
    if (form === 'resolver') acao.mutate({ acao: 'resolver', chamadoId: id, solucao: campo.texto }, opcoes);
    if (form === 'homologar') acao.mutate({ acao: 'homologar', chamadoId: id, contatoId: campo.contatoId, via: campo.via }, opcoes);
    if (form === 'reabrir') acao.mutate({ acao: 'reabrir', chamadoId: id, motivo: campo.texto }, opcoes);
    if (form === 'escalonar') acao.mutate({ acao: 'escalonar', chamadoId: id, nivel: campo.nivel, motivo: campo.texto, responsavelId: null }, opcoes);
    if (form === 'atribuir') acao.mutate({ acao: 'atribuir', chamadoId: id, responsavelId: campo.responsavelId || null }, opcoes);
    if (form === 'cancelar') acao.mutate({ acao: 'cancelar', chamadoId: id, motivo: campo.texto }, opcoes);
    if (form === 'continuacao' && ch) {
      continuar.mutate(
        { chamadoOrigemId: id, origem: campo.via, prioridade: ch.prioridade, titulo: campo.titulo, descricao: campo.texto },
        { onSuccess: (novo) => { limpar(); setParams((prev) => { const p = new URLSearchParams(prev); p.set('chamado', novo); return p; }, { replace: true }); } },
      );
    }
  }

  //  O AVISO DE §6.5 -- EXIBICAO pelo espelho, nunca gravacao.
  const calendario = config.data?.calendarios.find((c) => c.id === ch.sla_snapshot.calendario_id) ?? null;
  const vaiEstourar = (() => {
    if (novaPrioridade === null || calendario === null) return false;
    const meta = ch.sla_snapshot.metas[novaPrioridade];
    const vence = somarMinutos(ch.criado_em, meta.resolucao_min + ch.pausa_acumulada_min, meta.modo,
      { fuso: calendario.fuso, janelas: calendario.janelas, feriados: calendario.feriados.map((f) => f.data) });
    return Date.parse(vence) < Date.now();
  })();

  return (
    <GlassCard data-testid="suporte-ficha" className="flex flex-col gap-4 p-5">
      <div data-testid="suporte-ficha-cabecalho" className="flex flex-wrap items-start gap-4">
        <h3 className="text-base font-semibold text-text-primary">#{ch.numero} {ch.titulo}</h3>
        <span>{ROTULO_STATUS_CHAMADO[ch.status_efetivo]}</span>
        <RelogioDeSla rotulo="Resposta" estado={ch.sla_resposta} venceEm={ch.primeira_resposta_vence_em} testId="suporte-relogio-resposta" />
        <RelogioDeSla rotulo="Resolução" estado={ch.sla_resolucao} venceEm={ch.resolucao_vence_em} testId="suporte-relogio-resolucao" />
        <span>{ch.nivel.toUpperCase()} · {ROTULO_PRIORIDADE[ch.prioridade]}</span>
        <span>{ch.cliente?.nome ?? '—'} · {ch.contato?.nome ?? 'Sem contato'}</span>
      </div>

      <ol data-testid="suporte-linha-do-tempo" className="flex flex-col gap-2">
        {(interacoes.data ?? []).map((i) => (
          <li key={i.id} data-testid="suporte-interacao" data-tipo={i.tipo}
            className={cn('rounded p-3', i.tipo === 'nota_interna' && 'bg-surface-sunken')}>
            {i.tipo === 'nota_interna' ? <p className="text-xs font-semibold text-text-muted">Nota interna — só a equipe vê</p> : null}
            {i.tipo === 'resposta_publica' ? <p className="text-xs font-semibold text-text-muted">Resposta ao cliente (registrada)</p> : null}
            {i.texto ? <p className="text-sm text-text-primary">{i.texto}</p> : null}
            {i.de_valor !== null || i.para_valor !== null ? <p className="text-xs text-text-secondary">{i.de_valor ?? '—'} → {i.para_valor ?? '—'}</p> : null}
            <p className="font-dado num text-xs text-text-muted">{new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(i.criado_em))}</p>
          </li>
        ))}
      </ol>

      {acoes.includes('responder') ? (
        <div data-testid="suporte-caixa-registro" className="flex flex-col gap-2">
          <div role="tablist" className="flex gap-2">
            <button type="button" role="tab" aria-selected={aba === 'resposta'} data-testid="suporte-aba-resposta" onClick={() => setAba('resposta')}>Registrar resposta ao cliente</button>
            <button type="button" role="tab" aria-selected={aba === 'nota'} data-testid="suporte-aba-nota" onClick={() => setAba('nota')}>Nota interna</button>
          </div>
          {aba === 'resposta' ? <p className="text-sm text-text-secondary">O Volt não envia mensagens. Registre aqui o que você respondeu por telefone, WhatsApp ou e-mail.</p> : null}
          <textarea aria-label={aba === 'resposta' ? 'Resposta ao cliente' : 'Nota interna'} value={texto} onChange={(e) => setTexto(e.target.value)} />
          <Button onClick={() => acao.mutate({ acao: 'responder', chamadoId: ch.id, texto, publica: aba === 'resposta' }, { onSuccess: () => setTexto('') })}>Registrar</Button>
        </div>
      ) : null}

      <div data-testid="suporte-acoes" className="flex flex-wrap gap-2">
        {acoes.includes('abrir_continuacao') ? (
          <Button variant="ghost" onClick={() => { setCampo({ ...CAMPO_VAZIO, titulo: `Continuação do #${ch.numero}` }); setForm('continuacao'); }}>Abrir continuação</Button>
        ) : null}
        {acoes.includes('aguardar_cliente') ? <Button variant="ghost" onClick={() => acao.mutate({ acao: 'mudar_status', chamadoId: ch.id, status: 'aguardando_cliente', texto: null })}>Aguardar cliente</Button> : null}
        {acoes.includes('retomar') ? <Button variant="ghost" onClick={() => acao.mutate({ acao: 'mudar_status', chamadoId: ch.id, status: 'em_atendimento', texto: null })}>Retomar</Button> : null}
        {acoes.includes('mudar_prioridade') ? (
          <span className="flex flex-wrap items-center gap-2">
            <select aria-label="Nova prioridade" value={novaPrioridade ?? ''} onChange={(e) => setNovaPrioridade((e.target.value || null) as PrioridadeChamado | null)}>
              <option value="">Mudar prioridade</option>
              {(Object.keys(ROTULO_PRIORIDADE) as PrioridadeChamado[]).filter((p) => p !== ch.prioridade).map((p) => <option key={p} value={p}>{ROTULO_PRIORIDADE[p]}</option>)}
            </select>
            {vaiEstourar ? <span role="alert" className="text-sm text-warning">Com essa prioridade o prazo de resolução já passou — o chamado vai aparecer como estourado.</span> : null}
            {novaPrioridade ? <Button onClick={() => acao.mutate({ acao: 'mudar_prioridade', chamadoId: ch.id, prioridade: novaPrioridade, texto: null }, { onSuccess: () => setNovaPrioridade(null) })}>Confirmar prioridade</Button> : null}
          </span>
        ) : null}
        {acoes.includes('resolver') ? <Button variant="ghost" onClick={() => setForm('resolver')}>Resolver</Button> : null}
        {acoes.includes('homologar') ? <Button variant="ghost" onClick={() => setForm('homologar')}>Confirmar solução com o cliente</Button> : null}
        {acoes.includes('reabrir') ? <Button variant="ghost" onClick={() => setForm('reabrir')}>Reabrir</Button> : null}
        {acoes.includes('escalonar') ? (
          <Button variant="ghost" onClick={() => { setCampo({ ...CAMPO_VAZIO, nivel: ch.nivel === 'n1' ? 'n2' : 'n1' }); setForm('escalonar'); }}>Escalonar</Button>
        ) : null}
        {acoes.includes('atribuir') ? <Button variant="ghost" onClick={() => setForm('atribuir')}>Atribuir</Button> : null}
        {acoes.includes('cancelar') && temVerbo(vinculo, 'gerir_suporte') ? (
          <Button variant="ghost" onClick={() => setForm('cancelar')}>Cancelar chamado</Button>
        ) : null}
      </div>

      {form !== null ? (
        <div data-testid="suporte-form-acao" className="flex flex-col gap-2">
          {form === 'homologar' ? (
            <>
              <select aria-label="Contato que confirmou" value={campo.contatoId} onChange={(e) => setCampo({ ...campo, contatoId: e.target.value })}>
                <option value="">Escolha o contato</option>
                {(contatos.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
              <select aria-label="Por onde o cliente confirmou" value={campo.via} onChange={(e) => setCampo({ ...campo, via: e.target.value as OrigemChamado })}>
                {(Object.keys(ROTULO_ORIGEM) as OrigemChamado[]).filter((o) => o !== 'interno').map((o) => <option key={o} value={o}>{ROTULO_ORIGEM[o]}</option>)}
              </select>
            </>
          ) : null}
          {form === 'escalonar' ? (
            <select aria-label="Nível" value={campo.nivel} onChange={(e) => setCampo({ ...campo, nivel: e.target.value as NivelAtendimento })}>
              {(['n1', 'n2', 'n3'] as NivelAtendimento[]).filter((n) => n !== ch.nivel).map((n) => <option key={n} value={n}>{n.toUpperCase()}</option>)}
            </select>
          ) : null}
          {form === 'atribuir' ? (
            <select aria-label="Responsável" value={campo.responsavelId} onChange={(e) => setCampo({ ...campo, responsavelId: e.target.value })}>
              <option value="">Sem responsável</option>
              {(membros.data ?? []).map((m) => <option key={m.usuario_id} value={m.usuario_id}>{m.nome}</option>)}
            </select>
          ) : null}
          {form === 'continuacao' ? (
            <>
              <input aria-label="Título da continuação" value={campo.titulo} onChange={(e) => setCampo({ ...campo, titulo: e.target.value })} />
              <select aria-label="Origem da continuação" value={campo.via} onChange={(e) => setCampo({ ...campo, via: e.target.value as OrigemChamado })}>
                {(Object.keys(ROTULO_ORIGEM) as OrigemChamado[]).map((o) => <option key={o} value={o}>{ROTULO_ORIGEM[o]}</option>)}
              </select>
              <textarea aria-label="Descrição da continuação" value={campo.texto} onChange={(e) => setCampo({ ...campo, texto: e.target.value })} />
            </>
          ) : null}
          {form === 'resolver' || form === 'reabrir' || form === 'escalonar' || form === 'cancelar' ? (
            <textarea aria-label={form === 'resolver' ? 'Solução' : 'Motivo'} value={campo.texto} onChange={(e) => setCampo({ ...campo, texto: e.target.value })} />
          ) : null}
          <div className="flex gap-2">
            <Button onClick={() => confirmarAcao(ch.id)} disabled={acao.isPending}>Confirmar</Button>
            <Button variant="ghost" onClick={limpar}>Voltar</Button>
          </div>
        </div>
      ) : null}

      <div data-testid="suporte-horas" className="flex flex-col gap-2">
        <h4 className="text-sm font-semibold text-text-primary">Horas</h4>
        {consumo.data ? <BarraDeConsumo consumo={consumo.data} /> : null}
        <ul>
          {(apontamentos.data ?? []).map((a) => {
            const travado = a.fechamento_id !== null || a.fatura_item_id !== null;
            return (
              <li key={a.id} data-testid="suporte-apontamento" className="flex flex-wrap gap-3 text-sm">
                <span className="font-dado num">{a.data_trabalho.split('-').reverse().join('/')}</span>
                <span className="font-dado num">{formatarMinutos(a.minutos)}</span>
                <span>{a.descricao}</span>
                <span>{a.faturavel ? 'Faturável' : 'Não faturável'}</span>
                {travado ? <span>Travado</span> : <Button variant="ghost" onClick={() => excluir.mutate(a.id)}>Excluir</Button>}
              </li>
            );
          })}
        </ul>
        {acoes.includes('apontar') ? (
          <div className="flex flex-wrap gap-2">
            <input aria-label="Data do trabalho" type="date" value={apontamento.data} onChange={(e) => setApontamento({ ...apontamento, data: e.target.value })} />
            <input aria-label="Minutos" type="number" min={1} max={1440} value={apontamento.minutos} onChange={(e) => setApontamento({ ...apontamento, minutos: e.target.value })} />
            <input aria-label="Descrição do trabalho" value={apontamento.descricao} onChange={(e) => setApontamento({ ...apontamento, descricao: e.target.value })} />
            <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={apontamento.faturavel} onChange={(e) => setApontamento({ ...apontamento, faturavel: e.target.checked })} />Faturável</label>
            <Button onClick={() => apontarM.mutate({ chamadoId: ch.id, data: apontamento.data as DataISO, minutos: Number(apontamento.minutos), descricao: apontamento.descricao, faturavel: apontamento.faturavel })}>Apontar horas</Button>
          </div>
        ) : null}
      </div>
    </GlassCard>
  );
}
```

⚠️ `m.usuario_id`/`m.nome` são os nomes que a T10 conferiu no tipo real de `useMembros`; use os mesmos. **O critério de pronto confere os seis rótulos por `grep`.**

- [ ] **Step 4: Plugar a ficha na `SuportePage`** — o import `import { FichaDoChamado } from './components/suporte/FichaDoChamado';` e a linha `{chamadoAberto ? <FichaDoChamado key={chamadoAberto} chamadoId={chamadoAberto} /> : null}` depois do `GlassCard` da fila.

- [ ] **Step 5: `cd app && npm run lint && npm run build`** — limpos.

- [ ] **Step 6: Conferência — TRÊS `grep`, saídas coladas**

```
git status --short && git diff --stat
grep -n "Resolver\|Confirmar solução com o cliente\|Reabrir\|Escalonar\|Atribuir\|Cancelar chamado\|Abrir continuação\|Iniciar atendimento" app/src/features/empresa/components/suporte/FichaDoChamado.tsx
grep -n "Nota interna — só a equipe vê\|O Volt não envia mensagens" app/src/features/empresa/components/suporte/FichaDoChamado.tsx
grep -rn "somarMinutos" app/src/lib/services app/src/lib/hooks
```
🔴 O primeiro acha **os sete rótulos** (os seis + `Abrir continuação`) como texto de botão e **nenhum** `Iniciar atendimento`. 🔴 O segundo acha os **dois** textos literais. 🔴 O terceiro vem **vazio** (o espelho nunca vai a service nem hook).

- [ ] **Step 7: Commit**

```bash
git add app/src/features/empresa/components/suporte/FichaDoChamado.tsx app/src/features/empresa/components/suporte/BarraDeConsumo.tsx app/src/features/empresa/SuportePage.tsx
git commit -m "feat(empresa): ficha do chamado -- relogios no cabecalho, linha do tempo com a nota interna marcada, a caixa de registro que diz que o Volt nao envia mensagem, as acoes da maquina de estados, o aviso de prazo estourado antes de mudar a prioridade e o bloco de horas com a barra de consumo (fase Suporte, T11)"
```

**Critério de pronto:** os seis botões escritos, `Abrir continuação` no encerrado e nenhum `Iniciar atendimento`; os textos literais; o aviso de §6.5; nenhuma gravação de vencimento no cliente; build/lint limpos; a direção colada.

---

### Task 12: Contatos no cliente, Pacote de horas e Fechamentos no contrato, e as horas na emissão

**Modelo: `sonnet`** + 🔴 **REQUIRED SUB-SKILL: `impeccable`**.

**Files:**
- Create: `app/src/features/empresa/components/suporte/ContatosDoCliente.tsx`
- Create: `app/src/features/empresa/components/suporte/SecaoPacoteDeHoras.tsx`
- Create: `app/src/features/empresa/components/suporte/SecaoFechamentosDeHoras.tsx`
- Modify: `app/src/features/empresa/components/AddClienteDialog.tsx` (monta `ContatosDoCliente` quando `registroEmEdicao` não é nulo, depois da seção "Dados fiscais" de `:653`)
- Modify: `app/src/features/empresa/components/FichaDoContrato.tsx` (monta as duas seções entre `<SecaoPlanoDeCobranca … />` de `:188` e `<SecaoFaturasDoContrato` de `:189`)
- Modify: `app/src/features/empresa/components/DialogoEmitirFatura.tsx` (as duas seções de horas, marcadas por padrão, e `fechamentos`/`apontamentos` na prévia e na emissão)
- Modify: `app/src/features/empresa/FaturamentoPage.tsx` (o cliente com **só horas** pendentes aparece — D11)

**Interfaces:**
- Consumes: T7 (`registrarAditivo` com `pacote`, `ParametrosDeSelecaoDeFatura.fechamentos/apontamentos`); T8 (`useContatosDoCliente`, `useCriarContato`, `useAtualizarContato`, `useFechamentos`, `usePeriodosAFechar`, `useFecharPeriodo`, `useReabrirFechamento`, `useEventosDoFechamento`, `useConsumoDeHoras`, `useHorasAFaturar`, `useConfiguracaoDoSuporte`); `useRegistrarAditivo`, `useAtualizarContrato` (existentes); `BarraDeConsumo` (T11).
- Produces: `data-testid` `cliente-contatos`, `contrato-pacote-horas`, `contrato-fechamentos`, `contrato-periodo-a-fechar`, `emissao-horas-excedentes`, `emissao-atendimentos-sem-contrato`.

**Conteúdo (§9.4), literal:**
- **Ficha do cliente — seção `Contatos`:** lista (nome, e-mail, telefone, cargo, `Principal`, `Inativo`), `Adicionar contato`, `Editar`, `Inativar`/`Reativar`. **Gate:** escrever só com `temVerbo(vinculo, 'gerir_clientes')` (a mesma régua `podeEditarCliente` de `ClientesDoEspaco.tsx:88`, que já é passada ao diálogo). **Nenhum botão de apagar** (não há `delete`).
- **Ficha do contrato — `Pacote de horas`:** as cinco colunas (`Política de SLA`, `Franquia por período (h)`, `Teto de saldo (%)`, `Validade do saldo (períodos)`, `Valor da hora excedente`), a `BarraDeConsumo` do período corrente. **Em rascunho:** editar pelos campos (`useAtualizarContrato`). **Em vigor:** botão `Alterar pacote por aditivo de escopo`, que pede os cinco campos, a **descrição do escopo** (obrigatória no aditivo de escopo) e a vigência, e chama `useRegistrarAditivo` com `tipo: 'escopo'` e `pacote`. Sem pacote: `Este contrato não tem pacote de horas — as horas servem só à controladoria.`
- **`Fechamentos`:** `Períodos a fechar` (de `usePeriodosAFechar`, cada um com `Fechar período` — só com `temVerbo(vinculo, 'gerir_contratos')`); a lista de fechamentos (período, `Fechado`/`Reaberto`, consumido, saldo usado, saldo gerado com `vence em DD/MM/AAAA`, excedente, `Faturado` quando `fatura_item_id`), `Reabrir` (pede motivo; só com **`gerir_contratos` E `gerir_suporte`**), e a trilha (`useEventosDoFechamento`) recolhida num `<details>` `Trilha`.
- **Diálogo de emissão:** duas seções — **`Horas excedentes a faturar`** (uma linha por fechamento do cliente: contrato, período, horas, valor) e **`Atendimentos sem contrato a faturar`** (uma linha por chamado: `#numero título`, `h:mm`) —, **todas marcadas por padrão**, com checkbox para desmarcar; as marcadas vão em `fechamentos`/`apontamentos` da prévia e da emissão. Se `valor_hora_avulsa` for nulo e houver atendimento, o aviso `Sem valor da hora avulsa: configure em Perfil › Suporte para faturar atendimento sem contrato.` e a seção fica **desmarcada e desabilitada**.

- [ ] **Step 1: Invocar `impeccable`** (brief: *três enxertos em telas existentes; nada novo ganha destaque; a barra de consumo é a mesma da ficha do chamado*). Cole a direção.

- [ ] **Step 2: As duas seções de horas no `DialogoEmitirFatura.tsx`** — as mudanças exatas:

```tsx
// imports
import { useHorasAFaturar } from '../../../lib/hooks';
import { formatarMinutos } from '../../../lib/suporte';

// dentro do componente, depois de `const emitir = useEmitirFatura(espacoId);`
const horas = useHorasAFaturar(espacoId);
const excedentesDoCliente = useMemo(() => (horas.data?.excedentes ?? []).filter((e) => e.cliente_id === clienteId), [horas.data, clienteId]);
const atendimentosDoCliente = useMemo(() => (horas.data?.atendimentos ?? []).filter((a) => a.cliente_id === clienteId), [horas.data, clienteId]);
const semValorHora = (horas.data?.valor_hora_avulsa ?? null) === null;
//  Marcadas por padrao (§9.4): guardamos quem foi DESMARCADO.
const [fechDesmarcados, setFechDesmarcados] = useState<Set<string>>(new Set());
const [atdDesmarcados, setAtdDesmarcados] = useState<Set<string>>(new Set());
const fechamentosSelecionados = useMemo(
  () => excedentesDoCliente.filter((e) => !fechDesmarcados.has(e.fechamento_id)).map((e) => e.fechamento_id),
  [excedentesDoCliente, fechDesmarcados],
);
const apontamentosSelecionados = useMemo(
  () => (semValorHora ? [] : atendimentosDoCliente.filter((a) => !atdDesmarcados.has(a.chamado_id)).flatMap((a) => a.apontamento_ids)),
  [atendimentosDoCliente, atdDesmarcados, semValorHora],
);
```

- O `useEffect` da prévia: a guarda passa a `if (cobrancaIds.length === 0 && itensAvulsosValidos.length === 0 && fechamentosSelecionados.length === 0 && apontamentosSelecionados.length === 0) return;`, o objeto de `previa.mutate` ganha `fechamentos: fechamentosSelecionados, apontamentos: apontamentosSelecionados`, e a lista de dependências ganha `JSON.stringify(fechamentosSelecionados), JSON.stringify(apontamentosSelecionados)`.
- `semNadaSelecionado` ganha as duas listas na mesma forma.
- `confirmar()` ganha `fechamentos: fechamentosSelecionados, apontamentos: apontamentosSelecionados` no objeto de `emitir.mutate`.
- No corpo do diálogo, **antes da prévia**:

```tsx
{excedentesDoCliente.length > 0 ? (
  <fieldset data-testid="emissao-horas-excedentes" className="flex flex-col gap-2">
    <legend className="text-sm font-semibold text-text-primary">Horas excedentes a faturar</legend>
    {excedentesDoCliente.map((e) => (
      <label key={e.fechamento_id} className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={!fechDesmarcados.has(e.fechamento_id)}
          onChange={() => setFechDesmarcados((p) => { const n = new Set(p); if (n.has(e.fechamento_id)) n.delete(e.fechamento_id); else n.add(e.fechamento_id); return n; })} />
        Contrato #{e.contrato_numero ?? '?'} · {e.periodo_inicio.split('-').reverse().join('/')} a {e.periodo_fim.split('-').reverse().join('/')} · {String(e.excedente_horas).replace('.', ',')} h · {formatBRL(Number(e.valor_excedente))}
      </label>
    ))}
  </fieldset>
) : null}
{atendimentosDoCliente.length > 0 ? (
  <fieldset data-testid="emissao-atendimentos-sem-contrato" disabled={semValorHora} className="flex flex-col gap-2">
    <legend className="text-sm font-semibold text-text-primary">Atendimentos sem contrato a faturar</legend>
    {semValorHora ? <p role="alert" className="text-sm text-warning">Sem valor da hora avulsa: configure em Perfil › Suporte para faturar atendimento sem contrato.</p> : null}
    {atendimentosDoCliente.map((a) => (
      <label key={a.chamado_id} className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={!semValorHora && !atdDesmarcados.has(a.chamado_id)}
          onChange={() => setAtdDesmarcados((p) => { const n = new Set(p); if (n.has(a.chamado_id)) n.delete(a.chamado_id); else n.add(a.chamado_id); return n; })} />
        #{a.chamado_numero} {a.chamado_titulo} · {formatarMinutos(a.minutos)}
      </label>
    ))}
  </fieldset>
) : null}
```

⚠️ `formatBRL` já é importado pelo diálogo? Confira (`grep -n "formatBRL" app/src/features/empresa/components/DialogoEmitirFatura.tsx`, cole); se não, importe de `../../../lib/format`. **E `cobrancas` passa a poder ser vazia** (cliente só com horas): o diálogo já trata `cobrancaIds.length === 0`.

- [ ] **Step 3: `FaturamentoPage.tsx` — o cliente com só horas (D11)**

Depois de `const grupos = useMemo(() => agruparPorCliente(cobrancas.data ?? []), [cobrancas.data]);`:

```tsx
const horas = useHorasAFaturar(espacoId);
//  D11 do plano: o cliente com SO horas pendentes tambem abre o dialogo de emissao.
const clientesSoComHoras = useMemo(() => {
  const comCobranca = new Set(grupos.map((g) => g.clienteId));
  const mapa = new Map<string, string>();
  for (const e of horas.data?.excedentes ?? []) if (!comCobranca.has(e.cliente_id)) mapa.set(e.cliente_id, e.cliente_nome);
  for (const a of horas.data?.atendimentos ?? []) if (!comCobranca.has(a.cliente_id)) mapa.set(a.cliente_id, a.cliente_nome);
  return [...mapa.entries()].map(([clienteId, clienteNome]) => ({ clienteId, clienteNome }));
}, [grupos, horas.data]);
```

e, dentro do `GlassCard` `faturamento-cobrancas`, **depois** da lista de grupos (e também no ramo "Nenhuma cobrança a faturar neste período."):

```tsx
{clientesSoComHoras.length > 0 ? (
  <ul data-testid="faturamento-clientes-so-horas" className="flex flex-col p-5 sm:p-6">
    {clientesSoComHoras.map((c) => (
      <li key={c.clienteId} className="flex items-center justify-between gap-2">
        <span>{c.clienteNome} — horas a faturar</span>
        <Button onClick={() => setClienteParaEmitir({ clienteId: c.clienteId, clienteNome: c.clienteNome, cobrancas: [] } as GrupoDeCliente)}>Emitir fatura</Button>
      </li>
    ))}
  </ul>
) : null}
```

⚠️ **O `as GrupoDeCliente` acima é o único cast desta tarefa e ele É um defeito a evitar:** leia o tipo real de `GrupoDeCliente` (`grep -n "GrupoDeCliente" -A12 app/src/features/empresa/FaturamentoPage.tsx`, cole) e **construa o objeto com todos os campos obrigatórios** — sem `as`. A T14 (sonda de compilação) procura exatamente isto.

- [ ] **Step 4: `ContatosDoCliente.tsx`, `SecaoPacoteDeHoras.tsx`, `SecaoFechamentosDeHoras.tsx`** — o contrato de dados de cada um:

```tsx
// ContatosDoCliente.tsx
import { useState } from 'react';
import { Button } from '../../../../components/ui';
import { useAtualizarContato, useContatosDoCliente, useCriarContato } from '../../../../lib/hooks';

/** Contatos do cliente (§9.4, `8.1`). Inativar, NUNCA apagar. `podeEditar` e a regua `podeEditarCliente` do dialogo pai. */
export function ContatosDoCliente({ espacoId, clienteId, podeEditar }: { espacoId: string; clienteId: string; podeEditar: boolean }) {
  const contatos = useContatosDoCliente(clienteId);
  const criar = useCriarContato(espacoId, clienteId);
  const atualizar = useAtualizarContato(clienteId);
  const [novo, setNovo] = useState({ nome: '', email: '', telefone: '', cargo: '' });
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [edicao, setEdicao] = useState({ nome: '', email: '', telefone: '', cargo: '' });
  return (
    <section data-testid="cliente-contatos" className="flex flex-col gap-2">
      <h4 className="text-sm font-semibold text-text-primary">Contatos</h4>
      <ul>
        {(contatos.data ?? []).map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold">{c.nome}</span>
            <span>{c.email ?? '—'}</span>
            <span>{c.telefone ?? '—'}</span>
            <span>{c.cargo ?? ''}</span>
            {c.principal ? <span>Principal</span> : null}
            {!c.ativo ? <span>Inativo</span> : null}
            {podeEditar && editandoId !== c.id ? (
              <Button variant="ghost" onClick={() => { setEditandoId(c.id); setEdicao({ nome: c.nome, email: c.email ?? '', telefone: c.telefone ?? '', cargo: c.cargo ?? '' }); }}>Editar</Button>
            ) : null}
            {podeEditar ? (
              <Button variant="ghost" onClick={() => atualizar.mutate({ id: c.id, alteracao: { ativo: !c.ativo } })}>{c.ativo ? 'Inativar' : 'Reativar'}</Button>
            ) : null}
            {editandoId === c.id ? (
              <span className="flex flex-wrap gap-2">
                <input aria-label="Nome do contato em edição" value={edicao.nome} onChange={(e) => setEdicao({ ...edicao, nome: e.target.value })} />
                <input aria-label="E-mail do contato em edição" value={edicao.email} onChange={(e) => setEdicao({ ...edicao, email: e.target.value })} />
                <input aria-label="Telefone do contato em edição" value={edicao.telefone} onChange={(e) => setEdicao({ ...edicao, telefone: e.target.value })} />
                <input aria-label="Cargo do contato em edição" value={edicao.cargo} onChange={(e) => setEdicao({ ...edicao, cargo: e.target.value })} />
                <Button onClick={() => atualizar.mutate(
                  { id: c.id, alteracao: { nome: edicao.nome, email: edicao.email || null, telefone: edicao.telefone || null, cargo: edicao.cargo || null } },
                  { onSuccess: () => setEditandoId(null) })}>Salvar contato</Button>
                <Button variant="ghost" onClick={() => setEditandoId(null)}>Voltar</Button>
              </span>
            ) : null}
          </li>
        ))}
      </ul>
      {podeEditar ? (
        <div className="flex flex-wrap gap-2">
          <input aria-label="Nome do contato" value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} />
          <input aria-label="E-mail do contato" value={novo.email} onChange={(e) => setNovo({ ...novo, email: e.target.value })} />
          <input aria-label="Telefone do contato" value={novo.telefone} onChange={(e) => setNovo({ ...novo, telefone: e.target.value })} />
          <input aria-label="Cargo do contato" value={novo.cargo} onChange={(e) => setNovo({ ...novo, cargo: e.target.value })} />
          <Button onClick={() => criar.mutate({ nome: novo.nome, email: novo.email || null, telefone: novo.telefone || null, cargo: novo.cargo || null, principal: false },
            { onSuccess: () => setNovo({ nome: '', email: '', telefone: '', cargo: '' }) })}>Adicionar contato</Button>
        </div>
      ) : null}
    </section>
  );
}
```

```tsx
// SecaoPacoteDeHoras.tsx
import { useState } from 'react';
import { Button, GlassCard } from '../../../../components/ui';
import { BarraDeConsumo } from './BarraDeConsumo';
import { useAtualizarContrato, useConfiguracaoDoSuporte, useConsumoDeHoras, useRegistrarAditivo } from '../../../../lib/hooks';
import { formatBRL } from '../../../../lib/format';
import type { Contrato, PacoteDeHoras } from '../../../../lib/services/contratos';
import type { MeuVinculo } from '../../../../lib/hooks/useMeuVinculo';
import type { Permissao } from '../../../../lib/permissoes';
import type { DataISO, UUID } from '../../../../types';

function temVerbo(vinculo: MeuVinculo | null, verbo: Permissao): boolean {
  if (vinculo === null) return false;
  return vinculo.papel === 'dono' || (vinculo.permissoes ?? []).includes(verbo);
}
function hojeIso(): DataISO {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` as DataISO;
}
const numeroOuNulo = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')));

/**
 * Pacote de horas do contrato (§9.4, `8.6`). Em RASCUNHO se edita pela linha
 * (grant de coluna, 4.9); EM VIGOR so por ADITIVO DE ESCOPO -- e o periodo ja
 * fechado guarda a franquia antiga pela foto do fechamento.
 */
export function SecaoPacoteDeHoras({ contrato, espacoId, vinculo }: { contrato: Contrato; espacoId: UUID | null; vinculo: MeuVinculo | null }) {
  const podeGerir = temVerbo(vinculo, 'gerir_contratos');
  const temPacote = contrato.horas_franquia_periodo !== null;
  const consumo = useConsumoDeHoras(temPacote ? contrato.id : null, hojeIso());
  const config = useConfiguracaoDoSuporte(espacoId);
  const atualizar = useAtualizarContrato(espacoId, 'andamento');
  const aditivo = useRegistrarAditivo(espacoId);
  const [editando, setEditando] = useState(false);
  const [f, setF] = useState({
    politica: contrato.politica_sla_id ?? '',
    franquia: String(contrato.horas_franquia_periodo ?? ''),
    teto: String(contrato.saldo_teto_percentual ?? '0'),
    validade: String(contrato.saldo_validade_periodos ?? ''),
    valor: String(contrato.valor_hora_excedente ?? ''),
    escopo: '',
    vigencia: hojeIso() as string,
  });
  const emRascunho = contrato.status === 'rascunho';
  const emVigor = contrato.status === 'vigente';
  const pacote: PacoteDeHoras = {
    politica_sla_id: f.politica === '' ? null : f.politica,
    horas_franquia_periodo: numeroOuNulo(f.franquia),
    saldo_teto_percentual: numeroOuNulo(f.teto),
    saldo_validade_periodos: numeroOuNulo(f.validade),
    valor_hora_excedente: numeroOuNulo(f.valor),
  };

  function salvar() {
    if (emRascunho) {
      atualizar.mutate({ id: contrato.id, alteracoes: pacote }, { onSuccess: () => setEditando(false) });
      return;
    }
    aditivo.mutate(
      { contratoId: contrato.id, entrada: { tipo: 'escopo', vigencia: f.vigencia as DataISO, observacao: f.escopo, pacote } },
      { onSuccess: () => setEditando(false) },
    );
  }

  return (
    <GlassCard data-testid="contrato-pacote-horas" className="flex flex-col gap-3 p-5">
      <h3 className="text-base font-semibold text-text-primary">Pacote de horas</h3>
      {!temPacote ? (
        <p className="text-sm text-text-secondary">Este contrato não tem pacote de horas — as horas servem só à controladoria.</p>
      ) : (
        <dl className="grid grid-cols-2 gap-2 text-sm">
          <dt>Política de SLA</dt>
          <dd>{config.data?.politicas.find((p) => p.id === contrato.politica_sla_id)?.nome ?? 'Padrão da empresa'}</dd>
          <dt>Franquia por período (h)</dt>
          <dd className="font-dado num">{contrato.horas_franquia_periodo}</dd>
          <dt>Teto de saldo (%)</dt>
          <dd className="font-dado num">{contrato.saldo_teto_percentual}</dd>
          <dt>Validade do saldo (períodos)</dt>
          <dd className="font-dado num">{contrato.saldo_validade_periodos ?? '—'}</dd>
          <dt>Valor da hora excedente</dt>
          <dd className="font-dado num">{formatBRL(Number(contrato.valor_hora_excedente ?? 0))}</dd>
        </dl>
      )}
      {consumo.data ? <BarraDeConsumo consumo={consumo.data} /> : null}
      {podeGerir && (emRascunho || emVigor) && !editando ? (
        <Button variant="ghost" onClick={() => setEditando(true)}>
          {emRascunho ? 'Editar pacote' : 'Alterar pacote por aditivo de escopo'}
        </Button>
      ) : null}
      {editando ? (
        <div className="flex flex-col gap-2">
          <label>
            Política de SLA
            <select value={f.politica} onChange={(e) => setF({ ...f, politica: e.target.value })}>
              <option value="">Padrão da empresa</option>
              {(config.data?.politicas ?? []).filter((p) => p.ativa).map((p) => (
                <option key={p.id} value={p.id}>{p.nome}</option>
              ))}
            </select>
          </label>
          <label>Franquia por período (h)<input inputMode="decimal" value={f.franquia} onChange={(e) => setF({ ...f, franquia: e.target.value })} /></label>
          <label>Teto de saldo (%)<input inputMode="decimal" value={f.teto} onChange={(e) => setF({ ...f, teto: e.target.value })} /></label>
          <label>Validade do saldo (períodos)<input inputMode="numeric" value={f.validade} onChange={(e) => setF({ ...f, validade: e.target.value })} /></label>
          <label>Valor da hora excedente<input inputMode="decimal" value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} /></label>
          {emVigor ? (
            <>
              <label>Descrição do novo escopo<textarea value={f.escopo} onChange={(e) => setF({ ...f, escopo: e.target.value })} /></label>
              <label>Vigência<input type="date" value={f.vigencia} onChange={(e) => setF({ ...f, vigencia: e.target.value })} /></label>
            </>
          ) : null}
          <div className="flex gap-2">
            <Button onClick={salvar} disabled={atualizar.isPending || aditivo.isPending}>Salvar pacote</Button>
            <Button variant="ghost" onClick={() => setEditando(false)}>Voltar</Button>
          </div>
        </div>
      ) : null}
    </GlassCard>
  );
}
```

⚠️ Confirme a forma do argumento de `useAtualizarContrato` antes de escrever o `mutate` (`grep -n "export function useAtualizarContrato" -A12 app/src/lib/hooks/useContratos.ts` e `grep -n "export function criarHooksCrud" -A40 app/src/lib/hooks/crud.ts`, cole as duas saídas); se a chave não for `alteracoes`, use a real e diga no relatório.

```tsx
// SecaoFechamentosDeHoras.tsx
import { useState } from 'react';
import { Button, GlassCard } from '../../../../components/ui';
import { useEventosDoFechamento, useFecharPeriodo, useFechamentos, usePeriodosAFechar, useReabrirFechamento } from '../../../../lib/hooks';
import { formatBRL } from '../../../../lib/format';
import type { Contrato } from '../../../../lib/services/contratos';
import type { MeuVinculo } from '../../../../lib/hooks/useMeuVinculo';
import type { Permissao } from '../../../../lib/permissoes';

function temVerbo(vinculo: MeuVinculo | null, verbo: Permissao): boolean {
  if (vinculo === null) return false;
  return vinculo.papel === 'dono' || (vinculo.permissoes ?? []).includes(verbo);
}
const dataBr = (iso: string) => iso.split('-').reverse().join('/');
const horas = (v: string | number) => String(v).replace('.', ',');

function TrilhaDoFechamento({ fechamentoId }: { fechamentoId: string }) {
  const eventos = useEventosDoFechamento(fechamentoId);
  return (
    <details>
      <summary>Trilha</summary>
      <ol className="text-xs text-text-secondary">
        {(eventos.data ?? []).map((e) => (
          <li key={e.id}>
            {e.evento === 'fechado' ? 'Fechado' : 'Reaberto'} ·{' '}
            {new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(e.criado_em))}
            {e.motivo ? ` · ${e.motivo}` : ''}
          </li>
        ))}
      </ol>
    </details>
  );
}

/**
 * Fechamentos de horas (§7.4, §7.5, §9.4). Fechar exige `gerir_contratos`;
 * reabrir exige `gerir_contratos` E `gerir_suporte` e nao existe para periodo
 * faturado -- a UI nao oferece o que a RPC recusa.
 */
export function SecaoFechamentosDeHoras({ contrato, vinculo }: { contrato: Contrato; vinculo: MeuVinculo | null }) {
  const temPacote = contrato.horas_franquia_periodo !== null;
  const periodos = usePeriodosAFechar(temPacote ? contrato.id : null);
  const fechamentos = useFechamentos(temPacote ? contrato.id : null);
  const fechar = useFecharPeriodo();
  const reabrir = useReabrirFechamento();
  const [reabrindo, setReabrindo] = useState<string | null>(null);
  const [motivo, setMotivo] = useState('');
  if (!temPacote) return null;
  const podeFechar = temVerbo(vinculo, 'gerir_contratos');
  const podeReabrir = podeFechar && temVerbo(vinculo, 'gerir_suporte');

  return (
    <GlassCard className="flex flex-col gap-3 p-5">
      <h3 className="text-base font-semibold text-text-primary">Fechamentos</h3>
      <ul data-testid="contrato-periodo-a-fechar" className="flex flex-col gap-1">
        {(periodos.data ?? []).map((p) => (
          <li key={p.periodo_inicio} className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-dado num">{dataBr(p.periodo_inicio)} a {dataBr(p.periodo_fim)}</span>
            {p.situacao === 'reaberto' ? <span>Reaberto</span> : null}
            {podeFechar ? (
              <Button onClick={() => fechar.mutate({ contratoId: contrato.id, periodoInicio: p.periodo_inicio })} disabled={fechar.isPending}>
                Fechar período
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      <ul data-testid="contrato-fechamentos" className="flex flex-col gap-2">
        {(fechamentos.data ?? []).map((f) => (
          <li key={f.id} className="flex flex-col gap-1 text-sm">
            <span className="flex flex-wrap gap-2">
              <span className="font-dado num">{dataBr(f.periodo_inicio)} a {dataBr(f.periodo_fim)}</span>
              <span>{f.situacao === 'fechado' ? 'Fechado' : 'Reaberto'}</span>
              <span>Consumido {horas(f.consumido_horas)} h</span>
              <span>Saldo usado {horas(f.saldo_anterior_usado_horas)} h</span>
              <span>
                Saldo gerado {horas(f.saldo_gerado_horas)} h{f.saldo_expira_apos ? ` · vence em ${dataBr(f.saldo_expira_apos)}` : ''}
              </span>
              <span>Excedente {horas(f.excedente_horas)} h · {formatBRL(Number(f.valor_excedente))}</span>
              {f.fatura_item_id !== null ? <span>Faturado</span> : null}
            </span>
            {podeReabrir && f.situacao === 'fechado' && f.fatura_item_id === null && reabrindo !== f.id ? (
              <Button variant="ghost" onClick={() => setReabrindo(f.id)}>Reabrir</Button>
            ) : null}
            {reabrindo === f.id ? (
              <span className="flex flex-wrap gap-2">
                <input aria-label="Motivo da reabertura" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
                <Button onClick={() => reabrir.mutate({ fechamentoId: f.id, motivo }, { onSuccess: () => { setReabrindo(null); setMotivo(''); } })}>
                  Confirmar reabertura
                </Button>
                <Button variant="ghost" onClick={() => setReabrindo(null)}>Voltar</Button>
              </span>
            ) : null}
            <TrilhaDoFechamento fechamentoId={f.id} />
          </li>
        ))}
      </ul>
    </GlassCard>
  );
}
```

Montagem em `FichaDoContrato.tsx`, entre `:188` e `:189`:

```tsx
      <SecaoPacoteDeHoras contrato={contrato} espacoId={espacoId} vinculo={vinculo} />
      <SecaoFechamentosDeHoras contrato={contrato} vinculo={vinculo} />
```

e em `AddClienteDialog.tsx`, depois do bloco "Dados fiscais" (`:653` em diante), **só em edição**:

```tsx
        {registroEmEdicao && espacoId ? (
          <ContatosDoCliente espacoId={espacoId} clienteId={registroEmEdicao.id} podeEditar={podeEditarCliente} />
        ) : null}
```

- [ ] **Step 5: `cd app && npm run lint && npm run build`** — limpos.

- [ ] **Step 6: Rodar os testes de browser que tocam as telas enxertadas** (a rede delas não conhece as tabelas novas; o estado vazio tem de ser silencioso):

```
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/faturamento.spec.ts tests/visual-empresa/contratos.spec.ts tests/visual-empresa/comercial.spec.ts tests/visual-empresa/fiscal.spec.ts
```
Esperado: **PASS**. 🔴 **Se algum quebrar por rota não mockada** (`horas_a_faturar`, `consumo_de_horas`, `periodos_a_fechar`, `contrato_fechamentos_horas`, `cliente_contatos`), o conserto é **a seção tratar erro/ausência como vazio** (`ehTabelaAusente` → não renderiza), **não** mexer no teste. Diga qual.

- [ ] **Step 7: Conferência — TRÊS `grep`, saídas coladas**

```
git status --short && git diff --stat
grep -rn " as GrupoDeCliente\| as unknown as" app/src/features/empresa/FaturamentoPage.tsx app/src/features/empresa/components/suporte
grep -rn "delete\|apagarContato" app/src/features/empresa/components/suporte/ContatosDoCliente.tsx
grep -n "Horas excedentes a faturar\|Atendimentos sem contrato a faturar\|Pacote de horas\|Fechamentos\|Contatos" app/src/features/empresa/components/DialogoEmitirFatura.tsx app/src/features/empresa/components/suporte/*.tsx
```
🔴 O primeiro e o segundo vêm **vazios**. 🔴 O terceiro acha os **cinco** títulos literais.

- [ ] **Step 8: Commit**

```bash
git add app/src/features/empresa/components/suporte/ContatosDoCliente.tsx app/src/features/empresa/components/suporte/SecaoPacoteDeHoras.tsx app/src/features/empresa/components/suporte/SecaoFechamentosDeHoras.tsx app/src/features/empresa/components/AddClienteDialog.tsx app/src/features/empresa/components/FichaDoContrato.tsx app/src/features/empresa/components/DialogoEmitirFatura.tsx app/src/features/empresa/FaturamentoPage.tsx
git commit -m "feat(empresa): horas na ficha do cliente, do contrato e na emissao -- contatos que se inativam e nao se apagam, o pacote de horas editavel em rascunho e por aditivo de escopo em vigor, os periodos a fechar com reabertura e trilha, e as horas excedentes e os atendimentos sem contrato marcados por padrao na fatura, com o cliente so de horas visivel no faturamento (fase Suporte, T12)"
```

**Critério de pronto:** as três seções e as duas da emissão com os textos literais; nenhum cast novo; nenhum `delete` de contato; os quatro arquivos de browser verdes; build/lint limpos; a direção colada.

---

### Task 13: O smoke de browser — `app/tests/visual-empresa/suporte.spec.ts` (arquivo NOVO)

**Modelo: `sonnet`.** **UM** teste, **sem ponteiro** (D8).

**Files:**
- Create: `app/tests/visual-empresa/suporte.spec.ts`

**Interfaces:**
- Consumes: os `data-testid` da T10 e da T11; a rota `/__preview/empresa-suporte`; o molde de rede de `app/tests/visual-empresa/fiscal.spec.ts:195-247`.

- [ ] **Step 1: Escrever o smoke — e vê-lo falhar antes das telas (se rodar antes da T11, é vermelho; aqui ele nasce depois e o "vermelho" é a sonda do Step 3)**

```ts
/**
 * Suporte -- fumaca da fase inteira (setor 8, `8.1`-`8.6`). UM teste, SEM
 * cliques (D8 do plano): a rede mockada entrega o ESTADO DEPOIS do fluxo
 * "abrir chamado -> registrar resposta -> apontar", e o teste prova que a fila
 * e a ficha o mostram -- os dois relogios com texto, a resposta registrada, a
 * nota interna marcada, o apontamento e a barra de consumo. O fluxo em si e
 * provado em PGlite (C14, C16, C31, C32) e no roteiro manual (§16).
 */
import { expect, test } from 'playwright/test';

const MOMENTO = new Date('2026-09-15T15:00:00Z');

const MEMBRO_DONO = { usuario_id: 'usuario-mock', papel: 'dono', cargo_id: null, setor_id: null, ativo: true, criado_em: '2026-01-01T00:00:00Z' };

const CHAMADO = {
  id: 'ch-1', numero: 42, titulo: 'Impressora fiscal nao imprime', status: 'em_atendimento', status_efetivo: 'em_atendimento',
  prioridade: 'alta', nivel: 'n1', responsavel_id: 'usuario-mock', setor_id: 'set-1', cliente_id: 'cli-1',
  contrato_id: 'ct-1', contato_id: 'cont-1', origem: 'telefone', categoria: null,
  criado_em: '2026-09-15T12:00:00Z', primeira_resposta_vence_em: '2026-09-15T16:00:00Z',
  primeira_resposta_em: '2026-09-15T12:30:00Z', resolucao_vence_em: '2026-09-15T15:30:00Z', resolvido_em: null,
  pausado_desde: null, sla_resposta: 'cumprido', sla_resolucao: 'em_risco',
  descricao: 'Caixa 2 sem cupom', solucao: null, homologado_em: null, encerrado_em: null, continuacao_de_id: null,
  faturavel: true, pausa_acumulada_min: 0,
  sla_snapshot: { calendario_id: 'cal-1', dias_para_encerrar: 4, metas: {
    urgente: { modo: 'horas_uteis', primeira_resposta_min: 60, resolucao_min: 240 },
    alta: { modo: 'horas_uteis', primeira_resposta_min: 240, resolucao_min: 960 },
    normal: { modo: 'horas_uteis', primeira_resposta_min: 480, resolucao_min: 2400 },
    baixa: { modo: 'horas_uteis', primeira_resposta_min: 960, resolucao_min: 4800 } } },
  cliente: { nome: 'Padaria Central' }, setor: { nome: 'Suporte N1' },
  contato: { nome: 'Joana Lima', email: 'joana@padaria.test', telefone: null },
};

const INTERACOES = [
  { id: 'i-1', tipo: 'mudanca_status', texto: null, de_valor: null, para_valor: 'novo', autor_id: 'usuario-mock', criado_em: '2026-09-15T12:00:00Z' },
  { id: 'i-2', tipo: 'nota_interna', texto: 'Verificar driver', de_valor: null, para_valor: null, autor_id: 'usuario-mock', criado_em: '2026-09-15T12:10:00Z' },
  { id: 'i-3', tipo: 'resposta_publica', texto: 'Liguei e orientei reiniciar', de_valor: null, para_valor: null, autor_id: 'usuario-mock', criado_em: '2026-09-15T12:30:00Z' },
];

const APONTAMENTOS = [
  { id: 'ap-1', usuario_id: 'usuario-mock', data_trabalho: '2026-09-15', minutos: 95, descricao: 'Diagnostico remoto', faturavel: true, fator_consumo: '1.00', fechamento_id: null, fatura_item_id: null, criado_em: '2026-09-15T13:00:00Z' },
];

const CONSUMO = { tem_pacote: true, fechado: false, periodo_inicio: '2026-09-01', periodo_fim: '2026-09-30', franquia_horas: 10, consumido_horas: 12.5, saldo_disponivel_horas: 1, excedente_horas: 1.5, valor_excedente: 225 };

test('Suporte: a fila mostra os dois relogios com texto e a ficha mostra a resposta registrada, a nota interna marcada, o apontamento e a barra de consumo (8.1-8.6)', async ({ page }) => {
  await page.clock.setFixedTime(MOMENTO);
  for (const tabela of ['categorias', 'setores', 'cargos', 'orcamentos', 'transacoes', 'contratos', 'clientes', 'calendarios_expediente', 'politicas_sla', 'suporte_configuracoes', 'cliente_contatos']) {
    await page.route(`**/rest/v1/${tabela}*`, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  }
  await page.route('**/rest/v1/rpc/membros_do_espaco*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await page.route('**/rest/v1/espaco_membros*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([MEMBRO_DONO]) }));
  // A fila (lista) e a ficha (maybeSingle, `id=eq.ch-1`) usam a MESMA view -- distinguidas pela URL.
  await page.route('**/rest/v1/chamados_com_sla*', (r) => {
    const url = new URL(r.request().url());
    const umSo = url.searchParams.get('id') === 'eq.ch-1';
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(umSo ? CHAMADO : [CHAMADO]) });
  });
  await page.route('**/rest/v1/chamado_interacoes*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(INTERACOES) }));
  await page.route('**/rest/v1/apontamentos*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(APONTAMENTOS) }));
  await page.route('**/rest/v1/rpc/consumo_de_horas*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(CONSUMO) }));
  await page.route('**/rest/v1/rpc/previa_de_vencimentos*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: 'null' }));

  await page.goto('/__preview/empresa-suporte?chamado=ch-1');

  // ── A fila: UMA linha, os dois relogios com TEXTO (nunca so cor) ──────────
  const linha = page.getByTestId('suporte-linha-chamado');
  await expect(linha).toHaveCount(1);
  await expect(linha).toContainText('#42');
  await expect(linha.getByTestId('suporte-relogio-resposta')).toContainText('Cumprido');
  await expect(linha.getByTestId('suporte-relogio-resolucao')).toContainText('Em risco');
  // Ancora negativa com a positiva acima: nenhum relogio da fila diz "Estourado".
  await expect(linha.getByText('Estourado')).toHaveCount(0);

  // ── A ficha: resposta registrada e nota interna MARCADA ───────────────────
  const ficha = page.getByTestId('suporte-ficha');
  await expect(ficha).toBeVisible();
  const nota = ficha.locator('[data-testid="suporte-interacao"][data-tipo="nota_interna"]');
  await expect(nota).toContainText('Nota interna — só a equipe vê');
  await expect(nota).toContainText('Verificar driver');
  const resposta = ficha.locator('[data-testid="suporte-interacao"][data-tipo="resposta_publica"]');
  await expect(resposta).toContainText('Liguei e orientei reiniciar');
  // Ancora: o rotulo da nota NAO aparece na resposta ao cliente.
  await expect(resposta.getByText('Nota interna — só a equipe vê')).toHaveCount(0);
  await expect(ficha.getByTestId('suporte-caixa-registro')).toContainText('O Volt não envia mensagens.');

  // ── As horas: o apontamento em h:mm e a barra de consumo ──────────────────
  await expect(ficha.getByTestId('suporte-apontamento')).toContainText('1:35');
  const barra = ficha.getByTestId('suporte-barra-consumo');
  await expect(barra).toContainText('Franquia 10,00 h');
  await expect(barra).toContainText('Saldo usado 1,00 h');
  await expect(barra).toContainText('Excedente 1,50 h');
});
```

- [ ] **Step 2: Rodar**

```
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/suporte.spec.ts
```
Esperado: **PASS**.

- [ ] **Step 3: 🔴 A sonda de falso verde — obrigatória, as duas saídas coladas**

1. Em `BarraDeConsumo.tsx`, troque **localmente** `c.excedente` por `c.doSaldo` no texto `Excedente`, rode e **confirme VERMELHO** na última asserção. Cole.
2. Restaure, confirme verde. Cole.

- [ ] **Step 4: Commit**

```bash
git add app/tests/visual-empresa/suporte.spec.ts
git commit -m "test(empresa): smoke da fase suporte -- a fila com os dois relogios em texto e a ficha com a resposta registrada, a nota interna marcada, o apontamento e a barra de consumo, sem simular ponteiro (fase Suporte, T13)"
```

**Critério de pronto:** um teste verde; a sonda com as duas metades; nenhum `click`, `fill` ou `hover` no arquivo (`grep -n "click\|fill(\|hover" app/tests/visual-empresa/suporte.spec.ts` → vazio, cole).

---

### Task 14: Fecho — portão do orquestrador, sonda de compilação, mapa de processos, ROADMAP, `PENDENTE-DO-DONO`, `RETOMAR-AQUI` e memória

**Modelo: `sonnet`** (`docs/HARNESS.md:29`). 🔴 **O portão do Step 1 é do ORQUESTRADOR, em foreground, e NÃO do subagente.**

**Files:**
- Modify: `docs/MAPA-DE-PROCESSOS.md` (setor 8, `:65`, e o quadro de cobertura de `:118`)
- Modify: `docs/ROADMAP-EMPRESA.md` (seção nova, dívidas **233–244**)
- Modify: `docs/PENDENTE-DO-DONO.md`
- Modify: `RETOMAR-AQUI.md` (bloco no topo)
- Create: `C:\Users\felip\.claude\projects\C--Users-felip\memory\project_volt_fase_suporte.md`
- Modify: `C:\Users\felip\.claude\projects\C--Users-felip\memory\MEMORY.md` (uma linha)

- [ ] **Step 1: O portão — ORQUESTRADOR, uma suíte por vez, foreground, `timeout: 600000`**

Antes de cada rodada, nenhum Playwright residual:
```powershell
Get-Process node -ErrorAction SilentlyContinue | Select-Object Id, StartTime
```
Medir o piso **antes** (a contagem de `N passed` de cada projeto no HEAD da T13) e rodar, lendo `N passed`/`N failed` — **nunca** o exit code, **nunca** com `| tail`:
```
cd app && npm run lint
cd app && npm run build
cd app && npx playwright test --project=unit
cd app && npx playwright test --project=visual-empresa
cd app && npx playwright test --project=visual
```
**Falha conhecida, pré-existente:** `visual-empresa/eixo-saida-entrada.spec.ts:155` — se for a **única**, o portão passou; **anote por escrito**. **Flake:** `visual/mare.spec.ts`. **Dívida 118:** até cinco rodadas de `visual-empresa`. 🔴 **Dezenas de falhas de uma vez → re-rode a suíte SOZINHA antes de investigar.**

- [ ] **Step 2: 🔴 A sonda de compilação (`docs/HARNESS.md:116-143`)**

Alvos garantidos: (1) todo `as` sobre resultado de consulta em `services/suporte.ts`, `services/faturamento.ts` (o `data as unknown as` de `previaDeFatura`/`emitirFatura`), `services/contratos.ts`; (2) 🔴 **o `Views` novo de `database.ts`** — um `Relationships` errado ali some com o tipo de `cliente`/`setor`/`contato` da fila; (3) `FaturamentoPage.tsx` (o objeto de `clientesSoComHoras`).
1. Listar todo `as unknown as` e `as X` sobre resultado de consulta nos arquivos da fase.
2. Remover cada um localmente.
3. `npx tsc -b` de dentro de `app/`.
4. **Colar a saída literal.**
5. Restaurar.
🔴 **Âncora positiva na mesma rodada:** `lerChamado` (sem cast) compila.

- [ ] **Step 3: 🔴 As QUATRO verificações de AUSÊNCIA — as quatro saídas coladas**

```
grep -rn "from('chamados')" app/src
grep -rn "somarMinutos\|minutosEntre" app/src/lib/services app/src/lib/hooks
grep -rnE "\bch\.status\b|\.status ===" app/src/features/empresa/SuportePage.tsx app/src/features/empresa/components/suporte
grep -rn " as unknown as" app/src/lib/services/suporte.ts
```
1. Nenhuma leitura de `chamados` crua (§3 P3). 2. O espelho do relógio nunca vai a service nem hook (§6.1). 3. Nenhum `status` cru na fila e na ficha — ⚠️ `contrato.status` em `SecaoPacoteDeHoras` é do **contrato** e é legítimo: **leia cada ocorrência e diga qual é qual**. 4. Nenhum `as unknown as` no service novo.

- [ ] **Step 4: Grep de `TODO`/`FIXME` nos arquivos tocados** — zero órfão (`docs/HARNESS.md:195`).

- [ ] **Step 5: `docs/MAPA-DE-PROCESSOS.md` — setor 8**

Em `:65`, abaixo de `- **8. Suporte** *(tickets e SLA)* → ticket resolvido e SLA`:
```
  - `8.1` abertura, `8.2` classificação e SLA, `8.3` triagem e atribuição, `8.4` atendimento N1–N3, `8.5` solução e homologação, `8.6` consumo do pacote de horas — **cobertos pela fase Suporte 1 (migrations 0063/0064)**.
  - `8.7` encerramento e CSAT — **fase 2** (o CSAT é respondido pelo cliente; sem portal nem e-mail, não há quem responda).
  - E-mail que vira chamado e notificação ao cliente — **NÃO COBERTO**: exige domínio verificado e provedor do dono (mesmo motivo do `10.6`).
```
E no quadro de `:118`, o setor **8** sai de "⬜ zerados" para "🟨 parcial (8.1–8.6; 8.7 na fase 2)".

- [ ] **Step 6: `docs/ROADMAP-EMPRESA.md`** — seção nova *"Da fase Suporte 1 — chamado, SLA e pacote de horas (14/09)"*, cabeçalho **IMPLEMENTADA, sem publicar e sem aplicar**, com as dívidas **233–244 literais da §13 da spec** e, logo abaixo, a subseção **"Divergências spec × código, resolvidas no plano"** com as catorze linhas **D1–D14** do topo do plano, uma linha cada. 🔴 **As que mudam comportamento de quem codar depois, com texto próprio:** a **242** (numeração `0063`/`0064` × campanha Controladoria — **combinar antes da fase A**), a **236** (fechamento é manual), a **244** (crédito sobre item de horas não reabre fechamento) e **D5** (a D3 passou a olhar só item de cobrança — quem mexer em `emitir_fatura` depois tem de manter o recorte). Dívidas novas da execução entram como `244-A`, `244-B`…

- [ ] **Step 7: `docs/PENDENTE-DO-DONO.md`**, na forma da lista:
1. 🔴 **Aplicar `0063` e `0064` em produção** (T15) — **duas transações, nesta ordem**, pré-voo dias antes, fora do expediente.
2. 🔴 **Combinar a numeração com a campanha Controladoria** (dívida 242) **antes** de qualquer migration daquela campanha.
3. **Dar `atender_chamados` e `gerir_suporte` aos cargos que não são o Admin** — só o nível 1 protegido recebe pela migration.
4. **As cinco perguntas da §15 da spec**: feriados municipais e expediente real; valor da hora avulsa; tolerância do excedente; domínio + provedor de e-mail; **qual setor é o de Suporte**.
5. **O roteiro manual de 12 passos** (§16), com as frases de parada literais.
6. **As oito decisões assumidas da §14**, com o motivo de cada uma.

- [ ] **Step 8: `RETOMAR-AQUI.md`** — bloco no topo: fase fechada, os hashes das T1–T13, os três números do portão, a falha pré-existente, e em destaque: 🔴 **`0063`/`0064` NÃO aplicadas**, 🔴 **sem push**, 🔴 **MIGRATION PRIMEIRO, DEPLOY DEPOIS** — e as **lacunas declaradas** (tela da configuração: portão é `tsc` + roteiro passo 1; os seis formulários da ficha: roteiro passos 4–7; a concessão retroativa: só T15 Passo 9; o escopo `setor` na TELA: roteiro passo 9, **PARE A FASE**).

- [ ] **Step 9: Memória** — `project_volt_fase_suporte.md` (frontmatter no molde dos vizinhos) com: o que cobre (`8.1`–`8.6`) e o que não; o par `0063`/`0064` e o `55P04`; **as cinco republicações com `drop`** e o M16/M17; **D4 (`montar_linhas_de_fatura`) e D5 (a D3)**, que são os fatos mais fáceis de esquecer; a fórmula única de vencimento; a numeração a combinar com a Controladoria; e que nada foi aplicado. **Uma** linha em `MEMORY.md`.

- [ ] **Step 10: Commit**

```bash
git add docs/MAPA-DE-PROCESSOS.md docs/ROADMAP-EMPRESA.md docs/PENDENTE-DO-DONO.md RETOMAR-AQUI.md
git commit -m "docs: fecho da fase Suporte 1 -- setor 8 com 8.1 a 8.6 cobertos e 8.7 na fase 2, dividas 233 a 244 com as catorze divergencias spec x codigo, a numeracao a combinar com a controladoria e o roteiro manual de doze passos (fase Suporte, T14)"
```

- [ ] **Step 11: Relatório final ao dono** — os três números, a falha pré-existente, a sonda colada, as quatro ausências coladas, o estado das migrations, a §15 e o roteiro. **Nada de `git push`.** Rodar `~/.claude/scripts/coleta-cota-agy.ps1` ao fim.

**Critério de pronto:** portão com os três números; sonda e ausências coladas; mapa, ROADMAP, pendências, retomada e memória atualizados; nenhum push; nada em produção.

---

### Task 15: Aplicar a `0063` e a `0064` em produção — ⚠️ EXIGE AUTORIZAÇÃO EXPLÍCITA DO DONO NA HORA

**Esta tarefa NÃO faz parte da execução do plano.** Existe escrita para que ninguém improvise. **Este plano não é autorização.**

🔴 **Duas aplicações, duas transações, em sequência. Juntá-las aborta com `55P04`.**

**Pré-condições:** (1) o dono autorizou **naquela conversa**; (2) T1–T14 fechadas e portão verde; (3) fila não aplicada = **duas** (`0063`, `0064`); (4) **fora do expediente**; (5) **migration primeiro, deploy depois**, janela de minutos.

- [ ] **Passo 1 — Pré-voo SÓ LEITURA, dias antes.** Pooler `aws-1-sa-east-1.pooler.supabase.com:5432`, usuário `postgres.<ref>`, script ao lado do `node_modules` que tem `pg`, credencial pelo `tail -1` do arquivo de credenciais (nunca em arquivo versionado):
```sql
select count(*) as contratos_com_sla from public.contratos where sla_horas is not null;
select count(*) as rascunhos_com_sla from public.contratos where sla_horas is not null and numero is null;
select count(*) as empresas from public.espacos where not pessoal;
select count(*) as admins from public.cargos where nivel = 1 and protegido;
select max(sla_horas) as maior_sla_horas from public.contratos;
select p.proname, pg_get_function_identity_arguments(p.oid) as args
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname in ('montar_linhas_de_fatura','emitir_fatura','previa_de_fatura','cancelar_fatura','registrar_aditivo_de_contrato')
 order by 1;
```
🔴 **PARE se** `maior_sla_horas` passar de **35.791.394** (a migração de `sla_horas` calcula `sla_horas*60` em `integer` e estoura), ou se qualquer das cinco tiver **duas** linhas (sobrecarga viva) ou se as assinaturas não forem as de `0060:670`, `0062:2058`, `0062:2482`, `0062:2692` e `0058:276`.

- [ ] **Passo 2 — Ensaio a seco.** Imprimir a lista de instruções que o aplicador separou da `0064` e conferir **uma a uma** contra o arquivo, contando o total esperado **antes** de ler o relatado (a `0019` perdeu 10 de 24 em silêncio). 🔴 **A `0064` tem dezenas de `do $$ … $$;` e mais de quarenta corpos de função: é o pior caso do separador. Divergência → PARE.**

- [ ] **Passo 3 — A foto de ANTES** (guardar a saída): as consultas do Passo 1 + `select count(*) from public.contrato_aditivos;` + a consulta de `has_column_privilege` do Passo 6-d **com as quinze colunas de `0057:1281-1283`** (esperado hoje: `true, true, false`) e, para as cinco novas, `false` — elas ainda não existem.

- [ ] **Passo 4 — A `0063` SOZINHA**, e a conferência ENTRE as duas:
```sql
select count(*) from unnest(enum_range(null::public.permissao_cargo));
-- esperado: 17
```
🔴 **Se não for 17, PARE**: a `0064` morre no pré-voo.

- [ ] **Passo 5 — A `0064`, instrução por instrução**, dentro de `BEGIN`/`COMMIT`, conferindo o resultado de cada uma. **Nunca o arquivo inteiro numa query.**

- [ ] **Passo 6 — A FOTO DE DEPOIS, linha a linha contra a de antes.** 🔴 **PARE e corrija antes de qualquer outra coisa se:**
```sql
-- (a) UMA assinatura por nome, e as listas novas
select p.proname, count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname in ('montar_linhas_de_fatura','emitir_fatura','previa_de_fatura','cancelar_fatura','registrar_aditivo_de_contrato')
 group by 1;                                                     -- cinco linhas, todas 1
-- (b) o marcador nas cinco
select p.proname, pg_get_functiondef(p.oid) like '%-- 0064 %' from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname in ('montar_linhas_de_fatura','emitir_fatura','previa_de_fatura','cancelar_fatura','registrar_aditivo_de_contrato');  -- todas true
-- (c) execute
select p.proname, has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth, has_function_privilege('anon', p.oid, 'EXECUTE') as anon
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.proname in ('emitir_fatura','previa_de_fatura','cancelar_fatura','registrar_aditivo_de_contrato','abrir_chamado','apontar');  -- auth true, anon false
-- (d) R4: as listas de coluna de contratos
select bool_and(has_column_privilege('authenticated', 'public.contratos', c, 'INSERT')) as insert_ok,
       bool_and(has_column_privilege('authenticated', 'public.contratos', c, 'UPDATE')) filter (where c <> 'espaco_id') as update_ok,
       has_column_privilege('authenticated', 'public.contratos', 'pedido_id', 'UPDATE') as trilha_aberta
  from unnest(array['espaco_id','cliente_id','setor_id','titulo','objeto','status','valor_periodo','periodicidade',
                    'dia_vencimento','data_inicio','data_fim','renovacao_automatica','aviso_dias','sla_horas',
                    'indice_reajuste','politica_sla_id','horas_franquia_periodo','saldo_teto_percentual',
                    'saldo_validade_periodos','valor_hora_excedente']) as c;               -- true, true, false
-- (e) R8: politicas migradas
select count(*) from public.contratos where sla_horas is not null and politica_sla_id is null;  -- 0
select count(*) from public.contratos where sla_horas is not null;                               -- igual ao de antes
-- (f) R10: o gatilho e o seed
select count(*) from pg_trigger where tgname = 'trg_semear_suporte_do_espaco';                    -- 1
select count(*) from public.espacos e where not e.pessoal
   and not exists (select 1 from public.calendarios_expediente c where c.espaco_id = e.id and c.padrao);  -- 0
-- (g) seladas
select table_name, privilege_type from information_schema.table_privileges
 where table_schema='public' and grantee in ('authenticated','anon')
   and table_name in ('chamados','chamado_interacoes','apontamentos','contrato_fechamentos_horas','contrato_saldo_consumos',
                      'contrato_fechamento_eventos','calendarios_expediente','feriados','politicas_sla','politica_sla_metas','suporte_configuracoes')
 order by 1, 2;                                                   -- só SELECT para authenticated; anon ausente
```

- [ ] **Passo 7 — A prova do retroativo, que SÓ produção dá:**
```sql
select count(*) from public.cargos where nivel = 1 and protegido
   and permissoes @> array['atender_chamados','gerir_suporte']::public.permissao_cargo[];  -- igual a "admins" do Passo 1; era 0
```

- [ ] **Passo 8 — Deploy do front imediatamente.** Nada de faturar entre o Passo 5 e este.

- [ ] **Passo 9 — O roteiro manual de 12 passos (§16)**, com as paradas literais. 🔴 **PARE A FASE** se, no passo 9 do roteiro, um usuário de escopo `setor` de **outro** setor vir o chamado; e **PARE** em qualquer outra frase de parada da §16.

---

## Revisão de 14/09 — o que entrou e os Minors diferidos

Duas revisões do HEAD `5fc972d` (Claude opus: 6 Important, 13 Minor; auditoria Codex: 6 achados conferidos). **Entraram:** I1 (época 62 na T2), I2 (M20 com `\m` e C47 com contrato de pedido), I3 (C17 e C21 pela mensagem), I4 (view e funções dependentes antes do `drop table` nos rollbacks), I5 (C30b, C33b, C37b), I6 (`Abrir continuação`), Codex alta 1 (`for share` no contrato + M21), Codex alta 2 (sem `novo → em_atendimento` direto), Codex médias (tela de configuração completa, **D13**, filtros de prioridade e SLA), Codex menor (`Editar` contato) e os Minors M1 (ASCII), M2 (citações), M3 (D5), M4 (C2 com `feriados`), M5 (regex do M14), M6 (`has_column_privilege`), M7 (= D13), M8 (**D14**), M9 (C37 com `gerir_suporte` sem `gerir_contratos`), M10 (vínculo antes da origem da continuação), M11 (`horas_a_faturar` recortada por escopo), M12 (FK de `pacote_politica_sla_id`) e M13 (chamado cancelado fora do tempo e material).

### Minors diferidos

Nenhum. Os treze foram aplicados; o mapa acima diz onde.

---

## Self-review

### Cobertura da spec — seção por seção, com o dono de cada uma

| Seção | Do que trata | Tarefa que a cobre |
|---|---|---|
| §1.0 | S1–S4 | **Global Constraints** (régua de mercado) + **T5** (a entidade única de apontamento, S1) + **T4** (a origem, S2) + **T3–T6** (Abordagem A ligada ao contrato, S3) |
| §1.1 | A régua | **Constraint global**; nenhuma justificativa deste plano fala de esforço — as divergências D1–D14 são fato de código |
| §1.2 | O tamanho | **T3–T6** (duas migrations, doze tabelas, cinco + uma colunas, as funções) — 🔴 **as republicações são CINCO, não quatro (D4)** |
| §1.3 | O que fica fora | **T14 Step 5** (mapa) + **T14 Step 6** (dívidas 233, 234, 237, 240) |
| §2.1–§2.5 | A pesquisa de mercado | **Sem tarefa própria, e é dito:** §2 é fundamento; cada fato dela está preso onde vira regra — §2.1 → T5 (apontamento único, fator, trava); §2.2 → T3/T4 (enum de origem); §2.3 → T3/T4 (modo por prioridade, nota interna não cumpre, C16); §2.4 → T4 (resolvido × encerrado, C22/C23; N1–N3, C29); §2.5 → T5 (FIFO, teto, validade, C34/C35) e T6 (tempo e material, C41) |
| §3 P1 | De quem é o chamado | **T4** (`abrir_chamado`, cliente + contato, contrato opcional) |
| §3 P2 | O snapshot | **T4** (`snapshot_de_politica`, C20) |
| §3 P3 | Estourado e decurso na leitura | **T4** (`status_efetivo_do_chamado`, a view, C22) + **T7/T10** (a fila lê a view) + **T14 Step 3** |
| §3 P4 | Como a hora vira dinheiro | **T5** (fechamento) + **T6** (excedente e tempo e material, C40/C41) + **T12** (a emissão) |
| §4.0 | Por que duas migrations | **T2** (a `0063`) |
| §4.1 | Pré-voo | **T3** Bloco 0 — **com a recusa de reaplicação (D7, C7)** |
| §4.2 | Enums | **T3** Bloco A + M2 |
| §4.3 | `cliente_contatos` | **T3** (tabela, RLS, grant, C5) + **T4** (contato inline, C14) + **T7/T8/T12** (a seção Contatos) |
| §4.4 | `suporte_configuracoes` | **T3** + **T4** (`definir_configuracao_suporte`) + **T9** |
| §4.5 | Calendários e feriados | **T3** (tabelas e `janelas_de_expediente_validas`, C9) + **T4** (RPCs, fuso contra catálogo, C12) + **T9** |
| §4.6 | Políticas e metas | **T3** + **T4** (`salvar_politica_sla`, C13) + **T9** |
| §4.7 | Seed e espaço novo | **T3** (função, gatilho, seed, C4) — **só empresa (D6)** |
| §4.8 | Migração de `sla_horas` | **T3** (C3, M8) + **T15 Passo 6-e** |
| §4.9 | Colunas de `contratos`, grants, aditivo | **T3** (colunas, constraint, as duas listas de grant, C6, C8, M5) + **T6** (a RPC de aditivo real — **D1** —, C45, M18, M19) + **T7** (`registrarAditivo`) + **T12** (`SecaoPacoteDeHoras`) + **T15 Passo 6-d** |
| §4.10 | `cargos.fator_consumo_horas` | **T3** (coluna, C9b) — **sem grant de coluna (D2)** + **T5** (a foto do fator, C31) |
| §4.11 | `chamados` | **T4** (tabela selada, numeração com retentativa C24, C27) |
| §4.12 | `chamado_interacoes` | **T4** (append-only selada, C27) + **T11** (a linha do tempo e o rótulo literal) |
| §4.13 | `apontamentos` | **T5** (tabela, trava, RPCs, C31, C33) — **`usuario_id` sem FK (D10)** |
| §4.14 | Fechamentos | **T5** (linha única, refechar por update, C36; a validade do saldo pelo fim do período — **D13**, C34) |
| §4.15 | Consumos e eventos | **T5** (FIFO rastreável, trilha, C34, C36) — **com `espaco_id` (D9)** |
| §4.16 | Índices | **T4** (fila, vence primeiro, interações) + **T5** (a faturar, pessoa) + **T3** (únicos antes das FKs) |
| §5.1 | As RPCs do ciclo | **T4** (dez do ciclo + cinco de configuração + a prévia) + **T5** (`cancelar_chamado`) — **com `contrato_em_vigor_em` criada (D3)** e `coalesce` em toda checagem (M14, que agora pega `if/and/or not`) + **C30b** (`salvar_feriado`, `remover_feriado`, `previa_de_vencimentos`) + a origem da continuação só respondida a quem é da empresa (revisão M10) |
| §5.2 | Máquina de estados | **T4** (C17 prova a guarda da resposta sozinha; C21 prova a de transição pela MENSAGEM, inclusive `novo → em_atendimento` recusado — a correção da revisão 1 da spec, auditoria alta 2) + **T1** (`transicoesPermitidas` sem "iniciar atendimento") + **T11** (sem o botão) |
| §5.3 | Escalonamento | **T4** (C29) |
| §5.4 | Resolvido, encerrado, continuação | **T4** (C22, C23, C30) + **T7/T8** (`abrirContinuacao`, `useAbrirContinuacao`) + **T11** (`Abrir continuação` no encerrado) — **o contrato só é copiado se em vigor (D14)** |
| §6.1 | Funções de calendário | **T4** (`somar_minutos`, `minutos_entre`, C10, C11) + **T1** (o espelho e a tabela compartilhada) |
| §6.2 | Fuso | **T1/T4** (o caso de NY atravessando a mudança de horário) + **T4 Step 1** (a sonda do fuso no PGlite) |
| §6.3 | Pausa | **T4** (C18) |
| §6.4 | Leitura do estado | **T4** (`estado_de_sla`, a view) + **T1** (`slaDoChamado`) + **T10/T11** (os relógios com texto) |
| §6.5 | A fórmula única | **T4** (`vencimentos_pelo_snapshot`, C18, C19) + **T11** (o aviso literal antes de confirmar) |
| §7.1 | Apontar | **T5** (C31) |
| §7.2 | Consumo corrente | **T5** (`consumo_de_horas`, C32) + **T11/T12** (a barra) |
| §7.3 | Ordem de consumo | **T5** (C34, C35, sonda do FIFO) |
| §7.4 | Fechar | **T5** (C33, C33b, C37b — `periodos_a_fechar`; **M21**, a trava do contrato antes da leitura do período em `apontar`/`corrigir`/`excluir`) + **T12** (períodos a fechar) |
| §7.5 | Reabrir | **T5** (C36, C37) + **T6** (C44) |
| §7.6 | Excedente → fatura | **T6** (C40, C47, C48) + **T12** |
| §7.7 | Tempo e material | **T6** (C41, C42) + **T12** |
| §7.8 | Republicações | **T6** — **cinco (D4), com `drop` de quatro, D3 recortada (D5), sem chave nova (D12)**, M16–M20 |
| §8.1 | Verbos | **T2** (enum) + **T3** L2 (concessão, M9, C9c) + **T15 Passo 7** |
| §8.2 | Leitura | **T3** (configuração, contatos) + **T4** (chamados por escopo, C25, C26) + **T5** (apontamentos, fechamentos, C39) |
| §8.3 | Escrita | **T3–T5** (as onze seladas, M6/M10/M12) + **T3** (contatos por RLS) |
| §9.1 | Aba Suporte | **T10** — os cinco filtros: setor, status efetivo, **prioridade**, responsável e **estado de SLA** |
| §9.2 | Abrir chamado | **T10** (`DialogoAbrirChamado`, prazos antes de gravar) |
| §9.3 | Ficha do chamado | **T11** (com `Abrir continuação`) |
| §9.4 | Cliente, contrato, fatura | **T12** — **com o cliente só de horas no Faturamento (D11)** e `Editar` nos contatos |
| §9.5 | Configuração | **T9** — seletor e criação de calendário e política, nome, fuso, padrão, ativa, dias para encerrar, metas, feriados e hora avulsa |
| §10.1 | Bloco M | **T3** (M1–M9) + **T4** (M10, M11, M13–M15) + **T5** (M12, M21 + listas) + **T6** (M16–M20 + listas; M20 com `\m`) |
| §10.2 | PGlite | **T3** (C1–C9c) + **T4** (C10–C30b) + **T5** (C31–C39b, com C33b e C37b) + **T6** (C40–C49) — mapa item a item: calendário → C10/C11, C30b; SLA → C16–C20; ciclo → C21–C24; permissão → C5, C14, C25–C27, C30b, C33b, C37; horas → C33–C37b, C41; faturamento → C40–C43, C47 (D3 com contrato de pedido), C48; migração → C3; espaço novo → C4; aditivo → C45 |
| §10.3 | Unit | **T1** |
| §10.4 | Fumaça | **T13** — **sem ponteiro (D8)** |
| §11 | Aplicação | **T15** |
| §12 | Riscos | R1 → **T6** (mesma transação, `get diagnostics`, C40 "não fatura duas vezes", C43, C44) · R2 → **T1/T4** (tabela compartilhada, C10) · R3 → **declarado** (fase 2), comentário na policy de interações (T4) · R4 → **T3** (M5, C6) + **T15 Passo 6-d** · R5 → **T5** (C33, C41) · R6 → **T6** (M16, sonda) · R7 → **T4** (C20) · R8 → **T3** (C3) · R9 → **T4** (C22) + **T14 Step 3** · R10 → **T3** (C4, M7) + **T15 Passo 6-f** |
| §13 | Dívidas 233–244 | **T14 Step 6** |
| §14 | Assumido, revisar | **T3** (metas do seed, `dias_para_encerrar` 4, teto 0, `sla_horas` corridas, fator 1) + **T6** (um item por chamado, crédito não reabre) + **T14 Step 7** (a lista ao dono) — **este plano EXECUTA, não ratifica** |
| §15 | O que o dono não decidiu | **T14 Step 7** |
| §16 | Roteiro manual | **T14 Steps 7–8** + **T15 Passo 9** |
| §17 | Registro da auditoria | **Sem tarefa, e é dito:** §17 é histórico; os 22 achados já estão incorporados nas seções acima, e cada seção tem dono nesta tabela |

### As lacunas que nenhum teste automático alcança — declaradas

| Lacuna | Quem cobre |
|---|---|
| A tela de configuração (formulário) | `tsc`/`lint` da **T9** + roteiro passo 1 |
| Os seis formulários de ação da ficha (composição em JSX) | `grep` de rótulo da **T11** + roteiro passos 4–7 |
| O escopo `setor` **na tela** (a policy é provada por C25) | roteiro passo 9 — **PARE A FASE** |
| A concessão retroativa em produção (M9 passa por vacuidade no PGlite; C9c prova com Admin legado) | **T15 Passo 7** |
| A contagem regressiva ao vivo | fora de teste: é exibição do espelho, provado por C10 + unit da T1 |

### Um implementador por arquivo

`lib/suporte.ts` + `suporte.spec.ts` + a tabela de casos (**T1**) · `0063` + `permissoes.ts` + os três testes do enum (**T2**) · 🔴 **`0064_suporte.sql`, `0064_down.sql` e `migration-0064.spec.ts` (T3 → T6, sempre por ADIÇÃO nos marcadores)** · os rollbacks `0051/0052/0057/0060_down` (**T3**) e `0058/0062_down` (**T6**) · `migration-0062.spec.ts` (**T6**, duas linhas) · `database.ts` + os quatro services (**T7**) · `useSuporte.ts` + o arquivo de `useClientes` (**T8**) · `SuporteConfigPage` + rota + cartão (**T9**) · `SuportePage` + `RelogioDeSla` + `DialogoAbrirChamado` + nav + as nove specs de nav (**T10**) · `FichaDoChamado` + `BarraDeConsumo` (**T11**) · os três componentes de horas + `AddClienteDialog` + `FichaDoContrato` + `DialogoEmitirFatura` + `FaturamentoPage` (**T12**) · o smoke (**T13**) · docs e memória (**T14**).

🔴 **Arquivos tocados por mais de uma tarefa, declarados:** `0064_suporte.sql`, `0064_down.sql`, `migration-0064.spec.ts` (T3–T6, partição do trabalho); `paths.ts`, `router.tsx`, `lazy.ts` (T9 e T10, entradas diferentes); `SuportePage.tsx` (T10 cria sem a ficha, T11 pluga — **porque import de arquivo ausente não compila**).

### Consistência de tipos — conferida

- `StatusChamado`, `PrioridadeChamado`, `NivelAtendimento`, `OrigemChamado`, `EstadoDeSla`, `ModoContagemSla`, `JanelasDeExpediente` nascem na **T1** e são importados, sem redefinição, em T7, T9–T13.
- As assinaturas SQL da **T4/T5/T6** batem, parâmetro a parâmetro, com os objetos de `supabase.rpc(...)` da **T7**: `abrir_chamado` (12), `responder_chamado` (3), `mudar_status_chamado` (3), `escalonar_chamado` (4), `atribuir_chamado` (2), `pegar_proximo_chamado` (1), `mudar_prioridade_chamado` (3), `resolver_chamado` (2), `homologar_chamado` (3), `reabrir_chamado` (2), `cancelar_chamado` (2), `apontar`/`corrigir_apontamento` (5), `excluir_apontamento` (1), `consumo_de_horas` (2), `fechar_periodo_de_horas` (2), `reabrir_fechamento` (2), `periodos_a_fechar` (1), `horas_a_faturar` (1), `salvar_calendario` (6), `salvar_feriado` (3), `remover_feriado` (1), `salvar_politica_sla` (3), `definir_configuracao_suporte` (2), `previa_de_vencimentos` (2), `emitir_fatura` (9), `previa_de_fatura` (6), `registrar_aditivo_de_contrato` (13).
- As chaves de `consumo_de_horas` (T5) = `ConsumoDoPeriodo` (T7) = o que `BarraDeConsumo` lê (T11) = o mock do smoke (T13).
- As chaves de `horas_a_faturar` (T5) = `HorasAFaturar`/`ExcedenteAFaturar`/`AtendimentoAFaturar` (T7) = o que `DialogoEmitirFatura` e `FaturamentoPage` leem (T12) = o que C39b/C43 conferem.
- Os `data-testid` da T10/T11 (`suporte-linha-chamado`, `suporte-relogio-resposta`, `suporte-relogio-resolucao`, `suporte-ficha`, `suporte-interacao[data-tipo]`, `suporte-caixa-registro`, `suporte-apontamento`, `suporte-barra-consumo`) são exatamente os que a T13 procura.
- `useAbrirChamado()` sem argumento (T8) é chamado assim em `DialogoAbrirChamado` (T10); `abrirContinuacao(chamadoOrigemId, { origem, prioridade, titulo, descricao })` (T7) = `useAbrirContinuacao()` (T8) = o `continuar.mutate` da ficha (T11); `AcaoDeChamado` troca `iniciar_atendimento` por `abrir_continuacao` na T1 e em nenhum outro lugar; `useCriarContato(espacoId, clienteId)` (T8) em `ContatosDoCliente` (T12).
