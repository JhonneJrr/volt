# Faturamento — a fatura, o título a receber e a nota de crédito

**Data do desenho:** 2026-09-06 · **Setor do mapa:** `10` Faturamento
(*cobrança e recorrência* → fatura e título a receber),
`docs/MAPA-DE-PROCESSOS.md:72-73` ·
**Microprocessos desta fase:** **cinco** — `10.1` identificação do evento ·
`10.2` apuração do período · `10.3` reajuste e pro rata · `10.4` emissão da
fatura · `10.5` créditos e estornos ·
🔴 **`10.6` envio ao cliente FICA DE FORA** (§1.1) ·
**Pré-requisito:** Contratos fase 2
(`docs/superpowers/specs/2026-09-05-contratos-fase2-design.md`), cuja migration
`0058` está 🔴 **APLICADA EM PRODUÇÃO em 06/09 — 40 de 40 instruções numa
transação** (commit `a1fda0f`) ·
**Caminho:** arquitetural (**um PAR de migrations** — `0059_verbos_de_faturamento.sql`
e `0060_faturamento.sql` —, **três** tabelas novas, **uma** coluna nova numa tabela
da fase de Vendas, 🔴 **DOIS verbos novos** (`faturar` e `creditar_fatura`),
**quatro** RPCs `security definer` novas **mais três auxiliares**, **uma** aba
nova) · **Estado:** ✅ **DESENHADA.** Nada implementado.

> 🔴 **Esta spec foi REESCRITA em 06/09 por SEIS decisões do dono**, depois de ele
> ler a primeira versão: *"você precisa tomar escolhas de acordo com o mercado,
> sem querer resumir ou ganhar tempo na implementação."* As seis estão em §1.2
> como **N1–N6**, e elas tornam a fase **maior** de propósito. Onde uma delas
> colidiu com uma decisão anterior, a colisão está escrita no lugar em que mora
> — nunca resolvida por omissão.

> ## 🔴 O que esta fase é, em uma frase
>
> **Ela transforma previsão em dívida do cliente.** `contrato_cobrancas` (a
> régua da `0058`) é **previsão**; `transacoes` é o caixa gerencial. Faturamento
> é a ponte entre as duas, e a ponte tem **três** direções: emitir (a fatura
> nasce e **os títulos a receber** com ela — 🔴 **um por vencimento**, N4),
> anular (a fatura nunca existiu e os títulos somem) e creditar (a fatura
> existiu, o dinheiro volta ou some do que se deve). **Mais uma quarta porta que
> não é direção nenhuma: a PRÉVIA** (N6), que só lê e não escreve.
>
> 🔴 **Nada foi implementado.** Nenhuma migration escrita, nenhum teste rodado.
> Esta spec **não** é o plano — o plano vem depois, em
> `docs/superpowers/plans/`.

**Mapa das seções:** §1 escopo, as decisões do dono e **as seis de 06/09** ·
§2 o que a `0058` deixou pronto · §3 a arquitetura, e por que três tabelas ·
§4 as perguntas que esta spec responde · §5 schema (`0059` + `0060`) ·
§6 `10.1` e `10.2` · §7 `10.3` reajuste e pro rata · §8 `10.4` emissão ·
§9 `10.5` créditos e estornos · §10 UI · §11 verificação e aplicação ·
§12 riscos · §13 dívidas · §14 assumido, revisar · §15 fecho e roteiro manual.

---

## 1. Escopo — as decisões do dono, fechadas em 06/09

> ⚠️ **Nenhuma delas se reabre, se "melhora" ou recebe alternativa.** O que esta
> spec decide sozinha está em §14, com o custo de reverter.

### 1.0 As quatro da primeira rodada

| # | A decisão | Onde ela vira desenho |
|---|---|---|
| **D1** | **Escopo é `10.1` a `10.5`.** Identificação do evento, apuração do período, reajuste e pro rata, emissão da fatura, créditos e estornos | §6, §7, §8, §9 |
| **D2** | 🔴 **Emitir a fatura GRAVA título a receber** — nascem `transacoes` com `efetivada: false`, no mesmo molde que `pedido_parcelas.transacao_id` já usa. ⚠️ **N4 mudou a CARDINALIDADE: um título por vencimento, não um por fatura** | §5.1, §8.4 |
| **D3** | 🔴 **A primeira fatura do contrato CANCELA as parcelas não efetivadas do pedido de origem** — e as **já efetivadas ficam intactas, sempre**. ⚠️ **N5 a tornou POR ITEM**: a régua é o contrato **do item**, não o da fatura | §8.5 |
| **D4** | 🔴 **`10.6` (envio ao cliente) fica FORA** | §1.1 |

### 1.2 🔴 As SEIS de 06/09, segunda rodada — e por que a fase ficou MAIOR

O dono leu a spec inteira e mandou o critério: *"você precisa tomar escolhas de
acordo com o mercado, sem querer resumir ou ganhar tempo na implementação."*
**Seis escolhas tinham sido feitas pela via barata de implementar.** Elas mudam
aqui, e **o custo em tabela, RPC, policy e migration é aceito**.

| # | A decisão | O que ela derruba | Onde vira desenho |
|---|---|---|---|
| **N1** | 🔴 **Faturamento ganha DOIS verbos: `faturar` (emitir) e `creditar_fatura` (anular e creditar)** — segregação de funções, controle interno básico do ciclo de receita. 🔴 **E a migration CONCEDE os dois ao cargo nível 1 no mesmo par em que os cria**: o `editar_alheio` ficou inalcançável por **omissão**, não por impossibilidade | a **§14 item 1 ANTIGA** (*"sem verbo novo"*) e a dívida **191** | §5.0, §5.10, §5.10-B, §11.2 caso 3 |
| **N2** | 🔴 **O void perde a régua de calendário.** Sai *"só fatura do mês corrente"*: o prazo de mercado é contado **em dias desde a emissão** (5 a 30, conforme o município), nunca por mês fechado — e o Volt **não emite documento fiscal** (dívida 202), então nenhum prazo municipal o vincula | a **§14 item 4 ANTIGA** e a condição 4 de §9.1 | §9.1, §9.2, §10.4 |
| **N3** | 🔴 **A leitura de faturamento é restrita por SETOR**, no escopo que já existe (`tudo` / `setor` / `proprios`). Dado financeiro de cliente é acesso controlado; *"coerência com as fases anteriores"* não é argumento quando a coerência é com um defeito | a **§14 item 6 ANTIGA** e a parte de **157** que esta fase alargaria | §5.8 |
| **N4** | 🔴 **Uma fatura gera UM TÍTULO POR VENCIMENTO**, não um título único. É o padrão de ERP (uma fatura, N duplicatas) e é o que torna **baixa parcial** possível | a dívida **197** | §5.1, §5.2, §5.3, §8.4, §9.2, §9.3 |
| **N5** | 🔴 **A fatura é do CLIENTE.** `faturas.cliente_id` é a âncora; `contrato_id` e `setor_id` **descem para `fatura_itens`**. Faturamento consolidado de vários contratos do mesmo cliente é prática corrente em B2B recorrente | as dívidas **189** e **203**, e §3.3 inteira | §3.3, §5.2, §5.3, §7.2, §8.2, §8.5 |
| **N6** | 🔴 **Nasce uma QUARTA RPC: `previa_de_fatura`**, só leitura — total, pro rata item a item, e **quantas parcelas do pedido a D3 vai substituir, e quais**. Operação de dinheiro **sem volta** (dívida 198) não se confirma às cegas | as dívidas **195** e **201** | §5.7, §8.6 |

🔴 **O que NÃO mudou, e não se mexe:** o pro rata sobre os dias reais do
**período** (não do mês); a nota de crédito sobre fatura recebida criando
**saída pendente** de devolução; `pedido_parcelas.substituida_por_fatura_id`; o
`efeito` do crédito **gravado** e não deduzido; a leitura do embed **para-um como
OBJETO** (a direção da FK decide, não a chave composta); D5 (o valor em vigor vem
dos aditivos da `0058`, imutável) e D6 (sem agendador — faturar é ato manual).

### 1.1 🔴 `10.6` envio ao cliente — FORA, e o motivo escrito

**O que ficaria de fora do sistema:** o cliente não recebe nada do Volt. A
fatura existe, tem número, tem título a receber e tem PDF nenhum: quem manda é a
pessoa, pelo canal que já usa.

**Por que é fase própria, e não "meia hora a mais":** enviar de verdade exige
**provedor de e-mail** (conta, custo e limite de envio), **domínio verificado**
(SPF, DKIM e DMARC, sem os quais a fatura cai em spam e ninguém descobre),
**fila de reenvio** com estado por destinatário — e um agendador, que este
sistema **não tem** (dívidas 145/146/167/180, a mesma ausência pela quinta
porta). São três dependências externas e um mecanismo que não existe.

🔴 **A obrigação desta fase a respeito de `10.6`, e ela não é opcional:**

| Onde | O que tem de estar escrito |
|---|---|
| `docs/MAPA-DE-PROCESSOS.md`, linha do setor `10` | **`10.6` marcado como NÃO COBERTO**, com o motivo em uma linha — provedor de e-mail, domínio verificado e fila de reenvio |
| `docs/ROADMAP-EMPRESA.md` | **dívida 187** (§13) |
| A ficha da fatura (§10.3) | **nenhum botão de enviar.** ⚠️ Botão desabilitado com *"em breve"* é pior que botão nenhum: ele promete data |

⚠️ **A leitura fechada é `10.1`–`10.5`.** O dono escolheu *"os seis de uma vez"*
e, na pergunta seguinte, **excluiu `10.6`**. A segunda resposta é a que vale.
**Não reabra isto**, nem "só para deixar preparado".

---

## 2. O que a `0058` já deixou pronto — e o que ela pagou adiantado para cá

⚠️ **A coluna do meio é onde LER.** A fonte da verdade é
`supabase/migrations/0058_contratos_fase2.sql`, **aplicada em produção e
imutável** — não a spec que a descreve.

| O que | Onde, na `0058` | Para que serve aqui |
|---|---|---|
| **`contrato_cobrancas`** (`competencia`, `vencimento`, `valor`, `numero`), **selada** | `0058:135-185` | 🔴 **É a régua de `10.1` e `10.2`.** Uma linha por evento previsto. Faturamento **lê** e **carimba**; nunca reescreve |
| 🔴 **`contrato_cobrancas.faturada_em`** — nasce nula, **sem escritor** | `0058:157-162`, `comment` em `:193` | **Esta fase é o escritor que a dívida 174 prometeu.** `emitir_fatura` a carimba **no mesmo ato** em que emite (§8.3) |
| 🔴 **`uq_contrato_cobrancas_espaco_id`** — único em `(espaco_id, id)`, **sem um único leitor** | `0058:242-245` | **Esta fase é o leitor.** É o alvo da FK composta de `fatura_itens` (§5.5). Sem ele, a FK aborta com `42830` |
| **`idx_contrato_cobrancas_vencimento`**, parcial em `cancelada_em is null` | `0058:250-256` | 🔴 **A consulta de `10.2` inteira** — *o que vence no intervalo, já sem as canceladas*. Ela nasceu rotulada *"a leitura de Faturamento (10.2)"* e esta fase é quem a usa |
| **As duas instruções de cancelamento com a perna `faturada_em is null`** | `0058:826-830` (encerrar) e o `update` da regeneração | **A fronteira**: encerrar contrato e regerar plano **não alcançam** o que já virou fatura. Esta fase é quem torna essa perna verdadeira em vez de inerte |
| **O salto de competência do laço de geração** | `0058:636-650` | Regerar plano **não cria uma segunda linha** para uma competência já faturada. É a defesa contra dupla cobrança, do lado de lá |
| **`gerir_contratos`** (verbo) e **`posso_gerir_contrato(espaco, setor)`** | `0057:529-547` | 🔴 **É o MOLDE dos dois verbos novos** (N1): a auxiliar `posso_no_setor(espaco, setor, verbo)` de §5.10 é ela **generalizada pelo verbo**, e não uma sexta cópia. **Faturar deixa de ser ato de `gerir_contratos`** |
| 🔴 **`criar_espaco_empresa` com `enum_range(null::permissao_cargo)`** | `0054:1140-1167`, `:1265-1275` | 🔴 **É por isso que a concessão de N1 só precisa ser RETROATIVA**: espaço novo já nasce com o Admin cobrindo o enum inteiro. **Quem não recebe nada sozinho são os cargos nível 1 que JÁ existem** — §5.10-B |
| **`cargos.permissoes public.permissao_cargo[]`** | `0030:86-87` | 🔴 **É o que torna o par de migrations INEVITÁVEL** (§5.0): conceder o verbo é *usar* o valor do enum, e usar na mesma transação que o cria é `55P04` |
| **`contratos.valor_periodo`**, mantido pelos aditivos | `0057:149-151`, `0058` bloco D | 🔴 **É o VALOR EM VIGOR** (D4/B13–B16 da fase anterior). O pro rata e o item avulso partem dele. **Não recalcule reajuste a partir de percentual** (§7.1) |
| **`contratos.pedido_id`**, `on delete set null` | `0057:124`, `:291-292` | 🔴 **É o gatilho da D3** (§8.5): contrato com `pedido_id` não nulo tem parcelas de pedido vivas em `transacoes` |
| **`pedido_parcelas` + `pedido_parcelas.transacao_id`**, FK **simples**, `on delete set null` | `0054:291-311`, aviso 2 do cabeçalho (`0054:22-35`) | 🔴 **É o precedente literal da ponte da D2** (§5.1). Leia o aviso 2 **antes** de escrever a FK de `faturas` |
| **`aprovar_pedido`** — cria `transacao` de entrada pendente por parcela | `0054:637-665` | O molde do `insert` em `transacoes`: `efetivada = false`, `setor_id` **explícito**, `criado_por = v_uid` |
| **`cancelar_pedido`** — apaga a previsão não realizada, fail-closed e atômico | `0054:714-880` | 🔴 **O molde de `cancelar_fatura` (§9.2), palavra por palavra** — inclusive a **primeira varredura que só lê** |
| **`ehTabelaAusente`** | `app/src/lib/tabelaAusente.ts:27-36` | Reconhece `PGRST202`/`42883`; as **quatro** RPCs novas degradam por ela sem mudança |
| **`traduzirErroDeContrato`** | `lib/services/contratos.ts:606`, mapa `TEXTOS_22023` em `:550` | Molde do `traduzirErroDeFatura` desta fase (§10.5). ⚠️ **`:410` e `:379` são `resumoDoPedidoDeOrigem` e `gerarPlanoDeCobranca`** — as linhas antigas, conferidas e corrigidas em 06/09 |

### 2.1 🔴 O quinto consumidor de `v_ja_vigorou`, e o comentário que já nasce errado

`v_ja_vigorou` — *`status = 'vigente'` **e** `vigente_desde <= current_date`* —
tem hoje **quatro** consumidores em **duas** funções (`encerrar_contrato` e
`registrar_aditivo_de_contrato`), e **o comentário das duas diz "quatro"**.

🔴 **`emitir_fatura` é o QUINTO, numa TERCEIRA função** (§8.2, guarda 5). E a
`0058` **está aplicada em produção e é imutável**: aqueles dois comentários
**não podem ser corrigidos** por esta fase.

⚠️ **O conserto possível é o único que existe:** o comentário de `emitir_fatura`
diz, por escrito, *"este é o QUINTO consumidor de `v_ja_vigorou`; os comentários
de `encerrar_contrato` e `registrar_aditivo_de_contrato` dizem QUATRO e estão
desatualizados porque a `0058` é imutável"* — e a **dívida 188** registra isso.
**Comentário que diz "quatro" quando são cinco é pior que comentário nenhum**, e
a única defesa contra ele é o comentário novo dizer onde está a mentira.

---

## 3. A arquitetura — três tabelas, e por que não uma

### 3.1 A entidade: `faturas`, e não um carimbo em `contrato_cobrancas`

🔴 **A fatura é entidade própria.** O dono escolheu a opção que dá **número
próprio e histórico**, e é ela que está desenhada aqui.

**Por que o carimbo não serviria**, e são quatro razões independentes:

1. **Número.** *"Fatura 47"* é o que o cliente cita ao ligar. Um carimbo em
   `contrato_cobrancas` só teria o `numero` da **cobrança**, que é **por
   contrato** — duas empresas do mesmo espaço teriam duas "cobranças 3".
2. 🔴 **Agrupamento.** Uma fatura **pode cobrir várias cobranças** (§3.3), e um
   carimbo é 1:1 por construção.
3. **Nota de crédito.** `10.5` credita **a fatura**, não a previsão. Sem
   entidade, o crédito não teria a que se referir.
4. **A ponte com o financeiro.** As `transacoes` da D2 são **uma por
   vencimento** (N4) e precisam de um dono que sobreviva ao cancelamento do
   plano. 🔴 **Com um carimbo elas não teriam dono nenhum:** um título que
   agrupa duas competências do plano não cabe em nenhuma linha de
   `contrato_cobrancas`.

### 3.2 As três tabelas, e o papel de cada uma

| Tabela | Uma linha por | Chave | Selada? |
|---|---|---|---|
| **`faturas`** | documento emitido **para um CLIENTE** (N5) | `id uuid` + `numero` **por espaço** | 🔴 sim |
| **`fatura_itens`** | linha da fatura — uma cobrança **ou** um evento avulso. 🔴 **É aqui que moram `contrato_id`, `setor_id`, `vencimento` e `transacao_id`** (N4/N5) | `id uuid` | 🔴 sim |
| **`fatura_creditos`** | nota de crédito sobre **um título** de uma fatura (N4) | PK composta `(espaco_id, fatura_id, numero)` | 🔴 sim |

🔴 **A assimetria de chave é deliberada e tem o mesmo motivo da `0058`:**
`fatura_creditos` tem PK composta porque **nada aponta para um crédito** — molde
literal de `contrato_aditivos` (`0058:112`). `faturas` e `fatura_itens` têm `id`
porque `pedido_parcelas.substituida_por_fatura_id` aponta para a primeira
(§5.6) e porque `fatura_itens` é o lado que carrega a FK composta para
`contrato_cobrancas`.

⚠️ **`fatura_itens` não é normalização por gosto.** Ela existe porque a fatura
agrupa (§3.3), porque o pro rata mora **na linha** (numa fatura de três
competências, **uma** pode ser proporcional, §7.2) e — desde N4/N5 — porque
**o contrato, o setor, o vencimento e o título a receber também moram na
linha**. 🔴 **`fatura_itens` é a tabela mais importante desta fase.** A fatura é
a capa; o item é o fato.

### 3.3 🔴 Uma fatura agrupa várias cobranças, de vários CONTRATOS do mesmo cliente (N5)

**A âncora é `faturas.cliente_id`, `not null`. `faturas.contrato_id` NÃO
EXISTE** — ele desceu para `fatura_itens.contrato_id`, **nulável**, porque item
avulso não tem contrato.

**Por quê, e é decisão do dono:** faturamento consolidado de vários contratos do
mesmo cliente é **prática corrente em B2B recorrente**, e a fatura é um
**documento do cliente** — é o cliente que a recebe, que a cita ao ligar e que a
paga. Um cliente com dois contratos recebia **duas** faturas no mesmo dia, o que
era comportamento de quem fatura por contrato porque faturar por contrato era
mais fácil de escrever. **Isso mata as dívidas 189 e 203.**

🔴 **A alçada era a objeção, e ela se resolve por EXIGÊNCIA, não por proibição:**

> **O emissor precisa alcançar TODOS os setores envolvidos nos itens.** Um item
> por contrato, um setor por item: se qualquer setor distinto da fatura estiver
> fora do alcance de quem emite, a emissão é **recusada por inteiro**, com
> `42501` e o setor nomeado na mensagem. **Não há emissão parcial**, e não há
> item silenciosamente descartado.

É a guarda 4 de §8.2, e a prova é a asserção do caso 3 (§11.2): *fatura com
itens de dois setores, emissor que alcança só um → recusa*.

**As outras duas objeções, resolvidas do mesmo jeito — explicitamente:**

| Objeção da versão anterior | Como N5 a resolve |
|---|---|
| *"a nota de crédito precisaria dizer qual parte de qual contrato está creditando"* | 🔴 **Ela diz.** Com N4 o crédito incide sobre **um título**, escolhido por `p_titulo`; nulo só é aceito quando a fatura tem **um** título. **Nada é distribuído sozinho** (§9.3, guarda 7) |
| *"a D3 precisaria decidir qual pedido de origem neutralizar"* | 🔴 **Ela decide todos.** A D3 passa a rodar **por contrato distinto dos itens**, e só para aqueles em que esta é a **primeira** fatura daquele contrato (§8.5) |
| *"o pro rata e o valor em vigor perderiam a fonte única"* | 🔴 **A fonte nunca foi a fatura: é a COBRANÇA e o CONTRATO DELA.** Cada item olha o seu próprio contrato (§7.2) |

⚠️ **O custo aceito, e ele é novo:** uma fatura pode ter itens de setores
diferentes, e então ela gera **um título por (vencimento, setor)** — §8.4, a
colisão entre N4 e N5 resolvida onde ela mora.

---

## 4. As cinco perguntas que ninguém tinha decidido — respondidas aqui

⚠️ **Estas eram desta spec, não do dono — e TRÊS DELAS DEIXARAM DE SER em 06/09.**
As respostas de **1** (agrupar), **3** (void × crédito, na metade do calendário) e
**4** (a porta de emissão) foram substituídas por decisão do dono — **N5**, **N2** e
**N5** de novo (§1.2). As que continuam sendo desta spec têm entrada em §14, com o
custo de reverter; **as do dono não têm, e não voltam a ser pergunta**.

| # | A pergunta | A resposta, em uma linha | Vira desenho em |
|---|---|---|---|
| 1 | Entidade própria ou carimbo? Uma fatura agrupa várias cobranças? | **Entidade**, três tabelas; **agrupa, e desde N5 agrupa contratos do mesmo CLIENTE** | §3, §5 |
| 2 | Pro rata: qual a regra? E a cobrança já gerada? | **Dias corridos sobre os dias reais do PERÍODO da cobrança** (1, 3, 6 ou 12 meses, conforme a periodicidade); a cobrança é carimbada e **nunca reescrita** — a diferença vive no item | §7.2, §7.3 |
| 3 | Cancelamento (void) × nota de crédito: o que acontece com a `transacao`? | **Void apaga os títulos** (previsão não realizada); **crédito nunca apaga** — reduz o pendente **de um título** ou cria uma **saída** quando o dinheiro já entrou | §9 |
| 4 | O que dispara uma fatura? Ato manual ou lote? | **Sempre ato manual do gestor**, por duas portas: a ficha do contrato e a **apuração do período** (aba nova), que seleciona em lote e emite **uma fatura por CLIENTE** (N5) | §6 |
| 5 | Reajuste: de onde vem o valor? | 🔴 **Decisão fechada da fase anterior — `contratos.valor_periodo`, mantido pelos aditivos.** Esta fase **não a reabre e não a "conserta"** | §7.1 |

---

## 5. Schema — **um par** de migrations: `0059_verbos_de_faturamento.sql` e `0060_faturamento.sql`

### 5.0 🔴 Por que DUAS, e por que não há caminho dentro de uma

**N1 acrescenta dois valores a `permissao_cargo`** — `faturar` e
`creditar_fatura` —, e isso **obriga** o par. A conta está feita, e não é
preferência:

| O fato | Onde ele está medido |
|---|---|
| `cargos.permissoes` é `public.permissao_cargo[]` — o verbo **é** valor de enum, não texto | `0030:86-87` |
| 🔴 **Conceder o verbo é USAR o valor**: `permissoes \|\| array['faturar','creditar_fatura']::public.permissao_cargo[]` | §5.10-B |
| **Usar um valor de enum na transação que o criou levanta `55P04`** | `0056:1-14`, `0053:9-11`, `0042:1-14` |
| ⚠️ **SQL dinâmico não escapa disso** — a restrição é de **execução**, não de análise: um `execute format(...)` com o valor novo levanta o mesmo `55P04` | — |
| ⚠️ **E não há forma sem enum**: trocar o tipo da coluna `permissoes` seria `alter type` na tabela que **toda policy do repo lê**, em produção | — |

🔴 **Logo: `0059` é UMA instrução por verbo e nada mais** — nem `comment on`, nem
`update`, nem policy que mencione os nomes novos, exatamente como a `0056`
manda. **E `0060` é o resto, numa transação só.**

> 🔴 **A objeção que CAIU, e ela precisa ficar escrita.** A versão anterior desta
> spec recusava o verbo com dois argumentos, e **o segundo era falso**:
> *"verbo novo não é dado a nenhum cargo automaticamente, igual ao
> `editar_alheio`"*. **O `editar_alheio` ficou inalcançável por OMISSÃO, não por
> impossibilidade** — nenhuma migration se deu ao trabalho de concedê-lo. Aqui a
> própria `0060` concede os dois ao **cargo nível 1** (§5.10-B), com a asserção
> **14** do Bloco K provando que nenhum cargo nível 1 protegido ficou sem eles.
> **O primeiro argumento — o par de migrations — era verdadeiro, e o preço está
> pago acima.**

O resto do enum continua fora:

- **`faturas.status` é `text` + `check`, não enum** — molde da decisão 5 da fase
  1 de Contratos e da `0058` (`contrato_aditivos.tipo`): acrescentar valor a um
  `check` é **uma** migration; a um enum, **um par**;
- **`fatura_creditos.efeito` idem** (§5.4).

🔴 **E a `0060` continua sendo UMA transação.** É isso que torna cada armadilha
abaixo **fatal** em vez de chata — qualquer uma derruba **tudo**, inclusive o
vermelho deliberado.

**As DEZ armadilhas, e onde cada uma é respondida** (eram nove; N1 trouxe a décima):

| # | Armadilha | Onde esta spec responde |
|---|---|---|
| 1 | 🔴 **Tabela nova nasce só com `select`** (dívida 130) | §5.9 — as três são **seladas**, o grant é só de `select`, e os `revoke` são cinto e suspensório |
| 2 | 🔴 **Toda função nasce com `EXECUTE` para `PUBLIC`** | §5.9 — `revoke` **antes** do `grant`, assinatura **completa** em cada linha |
| 3 | 🔴 **RLS filtra, não levanta — MAS aqui vale a exceção** | §5.8 e §5.11 asserção 8: as três são **seladas**, o grant revoga `insert/update/delete`, e por isso a asserção certa é **`42501` nos três verbos** |
| 4 | 🔴 **Doutrina do nulo** — perna `is null` **explícita e primeira**, `22023` | §8.2, §9.2, §9.3 — e **negativa própria por `if` com mensagem própria** (§11.2) |
| 5 | 🔴 **`alter default privileges`: produção tem DUAS ACLs em `public`** | §5.11 asserção 11 — `defaclrole = 'postgres'::regrole`, cópia literal de `0057:1535-1544`. **Não simplificar** |
| 6 | ⚠️ **`add constraint` não aceita `if not exists` no PG 17** | §5.5 — **toda** constraint vai em `do $$ ... if not exists (select 1 from pg_constraint) ...` |
| 7 | 🔴 **A migration é UMA transação: o Bloco K nasce PARCIAL na passada vermelha** | §5.11, o bloco do fim |
| 8 | ⚠️ **Somas de dinheiro em centavos inteiros** no cliente (`Math.round(v * 100)`) | §10.4 — e no servidor é `numeric` exato com `round(..., 2)`, nunca `float8` |
| 9 | ⚠️ **`0057_down.sql` e `0058_down.sql` ficam desatualizados** no instante em que esta migration aplicar | §5.12 |
| 10 | 🔴 **`55P04`: o verbo criado e usado na mesma transação** | §5.0 — **o par de migrations**, e a `0059` não diz uma palavra além do `alter type` |

**Blocos da `0060`, em ordem:** 🔴 **0 pré-voo** (§5.11-A) · A `faturas` ·
B `fatura_itens` · C `fatura_creditos` · D FKs e índices · E a coluna nova em
`pedido_parcelas` · 🔴 **F0 `posso_no_setor`, `fatura_emitida_por_mim` e
`montar_linhas_de_fatura`** (as **três** auxiliares — ⚠️ **e `fatura_emitida_por_mim`
tem de existir ANTES do Bloco I**, que é a policy que a chama, §5.8) ·
F `emitir_fatura` · G `cancelar_fatura` ·
H `emitir_credito_de_fatura` · 🔴 **H2 `previa_de_fatura`** · I RLS · J grants ·
🔴 **J2 a concessão dos dois verbos ao cargo nível 1** (§5.10-B) ·
K auto-verificação.

⚠️ **As letras `F0`, `H2` e `J2` são deliberadas e feias.** Renomear a fila para
`A`–`N` empurraria a auto-verificação para outra letra, e **"Bloco K" é citado
por nome em uma dúzia de lugares** desta spec, do teste e do roteiro. **Nome
estável vale mais que alfabeto bonito** — a mesma razão pela qual §10.3 não
renumera as cinco seções da ficha.

🔴 **O Bloco 0 existe porque o Bloco K não alcança o que morre antes dele.** A
migration é **uma transação**: uma instrução que aborta no Bloco D leva tudo
junto e **o Bloco K nunca roda**. Uma verificação que só existe no fim **não
defende nada do que vem antes dela** — e as duas coisas que a `0058` deixou
prontas (§2) são exatamente pré-requisitos do Bloco D. §5.11-A.

⚠️ **Arquivo em ASCII puro**, inclusive nos `comment on`. Todo texto acentuado
mora em constante `declare` e sai por `'%'` — `raise exception U&'...'` **não
compila** (`42601`, medido em 04/09; `0057:44-46`).

### 5.1 🔴 A ponte com o financeiro (D2 + N4) — a FK mora no ITEM, e é um-para-muitos

> 🔴 **N4 mudou a cardinalidade, e essa é a mudança mais profunda desta rodada.**
> Antes: `faturas.transacao_id`, **uma** transação por fatura. Agora:
> **`fatura_itens.transacao_id`**, e uma fatura tem **N** títulos — um por
> vencimento (§8.4). `faturas.transacao_id` **NÃO EXISTE MAIS.**

**Por que o título desceu para o item, e não virou tabela nova.** O título é
`transacoes` — a tabela já existe, já aparece na Agenda, na Fita de Caixa e no
Painel, e é isso que faz metade do valor desta fase. O que faltava era **por onde
o item aponta para o seu título**. Uma tabela intermediária (`fatura_titulos`)
teria de duplicar valor, data e setor de `transacoes` para não mentir, e seria
estado derivado sem reconciliador — a armadilha de `metas.status` de novo.
🔴 **A coluna no item é o mesmo molde de `pedido_parcelas.transacao_id`, literal:
a parcela aponta para o seu lançamento.** Aqui o item aponta para o seu título, e
**vários itens do mesmo vencimento apontam para o MESMO título** — é isso que faz
uma fatura de três competências gerar três títulos, e uma fatura de três itens do
mesmo vencimento gerar um só.

**A pergunta do dono continua valendo, e a resposta continua sendo sim:**
`pedido_parcelas.transacao_id` usa FK **simples** com `on delete set null`
(`PedidosDoEspaco.tsx:55-57`, aviso 2 de `0054:22-35`).

| Aspecto | `pedido_parcelas` | `fatura_itens` | Por quê |
|---|---|---|---|
| **FK simples, não composta por espaço** | sim | 🔴 **sim** | `transacoes` **não tem** `unique`/PK cobrindo `(espaco_id, id)` — só a primária simples e o único parcial de dedupe. A forma composta aborta a migration inteira com **`42830`** antes de qualquer linha rodar (`0054:24-29`) |
| **Criar `unique (espaco_id, id)` em `transacoes` para poder usar a composta** | proibido | 🔴 **continua proibido** | Índice único novo na **maior tabela do banco, em produção**, é exatamente a operação que estas fases existem para evitar (`0054:29-32`) |
| **`on delete`** | `set null` | 🔴 **`set null`** | `cascade` apagaria **uma linha da fatura** — de um documento com número — porque alguém apagou um lançamento na tela de Lançamentos, e o `total` da fatura passaria a mentir. `restrict` quebraria aquela tela |
| **O que segura a integridade de espaço no lugar da constraint** | tabela sem policy de escrita + as duas escritoras nascem os dois lados do mesmo `espaco_id` | 🔴 **igual** | E o **caso 2** do teste (§11.2) prende a invariante `transacoes.espaco_id = fatura_itens.espaco_id`, como `migration-0054.spec.ts` faz do lado de lá |

🔴 **A diferença que NÃO se copia: o significado do nulo na tela.** Em
`pedido_parcelas`, `transacao_id is null` num pedido aprovado é
*"recebível removido"* — estado benigno, documentado, cinco estados no total
(`PedidosDoEspaco.tsx:51-58`). Em `fatura_itens`, `transacao_id is null` numa
fatura `'emitida'` é **uma linha de fatura sem título a receber**: o cliente deve
e o caixa não sabe.

⚠️ **Logo a tela NÃO reusa o rótulo.** A ficha da fatura mostra, **no título
afetado**, *"título a receber removido do caixa — o valor não aparece em nenhuma
previsão"*, em tom de aviso e não de nota de rodapé (§10.3). E **não há RPC de
religação** nesta fase: refazer o título exigiria decidir conta, data e setor de
novo — **dívida 190**.

🔴 **E o aviso vale para o nulo ANÔMALO, não para todo nulo:** o efeito
`'titulo_removido'` de uma nota de crédito **também** zera o `transacao_id` dos
itens daquele título, **e de propósito** (§9.3). **Esse nulo tem documento por
trás e não é falha nenhuma** — ele é o quinto estado de §10.3, *"creditado"*, e
quem os separa é a linha de `fatura_creditos` com o seu snapshot do título
(§5.4). ⚠️ **Um aviso que dispare nos dois é alarme falso**, e alarme falso
ensina a ignorar o alarme verdadeiro — que é a dívida 190.
🔴 **E com N4 o estrago é PARCIAL, o que é melhor e mais difícil de ver:** apagar
um lançamento tira **um** título de uma fatura de três, e os outros dois
continuam de pé. **A ficha mostra o estado POR TÍTULO, nunca um estado só para a
fatura inteira** (§10.3) — um rótulo agregado diria *"a receber"* numa fatura
que perdeu um terço do dinheiro.

⚠️ **E o índice que o `set null` obriga:** sem `idx_fatura_itens_transacao`, cada
`delete` em `transacoes` varre `fatura_itens` inteira. Mesmo raciocínio de
`0054:340-344`, do lado de cá.

### 5.2 Bloco A — `faturas` (`10.4`)

```sql
create table if not exists public.faturas (
  id            uuid          primary key default gen_random_uuid(),
  espaco_id     uuid          not null references public.espacos (id) on delete cascade,
  --  A ANCORA E O CLIENTE (N5). `contrato_id` e `setor_id` NAO MORAM AQUI --
  -- eles desceram para fatura_itens, porque uma fatura pode cobrir varios
  -- contratos do mesmo cliente e um item avulso nao tem contrato nenhum.
  cliente_id    uuid          not null,

  --  O NUMERO E POR ESPACO, e nao por cliente nem por contrato -- e o que o
  -- cliente cita. Molde de contratos.numero (0057:113-115) e pedidos.numero:
  -- colisao concorrente devolve 23505 e O APP RETENTA.
  numero        integer       not null,

  --  DUAS DATAS, e elas NAO se colapsam. `emitida_em` e o ato (timestamptz).
  --  `primeiro_vencimento` e MATERIALIZADO como o total: e o MENOR
  -- fatura_itens.vencimento da fatura. Com N4 a fatura tem N vencimentos, e
  -- uma coluna chamada `vencimento` passaria a mentir sobre qual deles e.
  -- Ele existe para a LISTA (indice 4 de 5.5) e para a ordenacao -- a
  -- promessa de pagamento vive no ITEM e no TITULO, nunca aqui.
  emitida_em    timestamptz   not null default now(),
  primeiro_vencimento date    not null,

  --  O TOTAL E MATERIALIZADO, calculado no servidor a partir dos itens.
  -- Nao e derivado na leitura: o pro rata tem arredondamento, e recalcular a
  -- cada consulta e a receita para duas telas discordarem em um centavo
  -- (0054:299-302, palavra por palavra).
  total         numeric(14,2) not null,

  --  DOIS valores, e nao um `check` com tres. `text` + `check` de proposito
  -- (5.0): a lista VAI crescer ('provisoria' e 'substituida' sao reais).
  status        text          not null default 'emitida'
                  constraint faturas_status_conhecido
                  check (status in ('emitida','cancelada')),

  --  NAO HA `transacao_id` AQUI (N4). A ponte com o financeiro mora em
  -- fatura_itens.transacao_id, e uma fatura tem UM TITULO POR VENCIMENTO --
  -- ver 5.1 e 8.4. Quem "restaurar por simetria" uma coluna de transacao
  -- nesta tabela quebra a baixa parcial, que e a razao inteira de N4.
  observacao    text,

  cancelada_em    timestamptz,
  cancelada_por   uuid,
  cancelamento_motivo text,

  emitida_por   uuid,

  --  DE QUAL FICHA DE CONTRATO ESTA FATURA SAIU (6.2, porta A). NULA quando
  -- ela saiu da aba Faturamento (porta B), e o nulo E DADO.
  --  E TRILHA PURA, E ISSO E O DESENHO: ela NAO decide alcada, NAO decide pro
  -- rata, NAO decide a D3 e NAO entra em conta nenhuma -- quem decide as tres
  -- e o contrato DO ITEM (N5), fatura_itens.contrato_id. Ela responde UMA
  -- pergunta: "de onde o gestor emitiu isto?", e e por ela que a fatura SO DE
  -- AVULSOS emitida na ficha volta a aparecer NAQUELA ficha (10.3).
  --  O NOME E LONGO DE PROPOSITO: `contrato_id` aqui seria lido como a ancora
  -- que N5 removeu, e a assercao 15 do Bloco K continua provando que aquela
  -- coluna nao existe.
  emitida_do_contrato_id uuid,

  constraint faturas_numero_positivo check (numero > 0),
  constraint faturas_total_positivo
    check (total > 0 and total <> 'NaN'::numeric),
  --  O AUTOR NAO E AMARRADO AO FATO -- molde LITERAL de
  -- contrato_cobrancas_cancelamento_coerente (0058:491-492). A bi-implicacao
  -- `(cancelada_em is null) = (cancelada_por is null)` DERRUBA
  -- auth.admin.deleteUser com 23514, porque quem zera `cancelada_por` e o
  -- POSTGRES (FK set null). Leia 5.2 da spec da 0058 antes de "corrigir por
  -- simetria".
  constraint faturas_cancelamento_coerente
    check (cancelada_em is not null or cancelada_por is null),
  --  MOTIVO SO EXISTE COM CANCELAMENTO.
  constraint faturas_motivo_com_cancelamento
    check (cancelada_em is not null or cancelamento_motivo is null)
);
```

🔴 **`total` é `> 0`, e não `>= 0`.** Fatura de zero não é documento: ou é linha
esquecida, ou é a soma de itens que não deveriam ter sido selecionados. A guarda
**11** de `emitir_fatura` (§8.2) barra **antes**; o `check` é rede, não porta.

🔴 **E `> 0` OBRIGA a ordem do fluxo de emissão, não o contrário.** No Postgres,
`CHECK` **não é postergável** — `DEFERRABLE` só existe para chave estrangeira e
unicidade. Logo **não há passo intermediário com `total = 0`**: um `insert` com
zero morre em `23514` na hora e **nenhuma fatura nasceria jamais**. O total é
**calculado antes do `insert`** (é a mesma soma da guarda 11) e o `insert` já
nasce com ele; a soma dos itens gravados é **conferida depois** (§8.3, passo 7).
⚠️ **Quem "consertar" isto invertendo — pôr o `insert` antes da soma — tem de
mudar o `check` para `>= 0`, e aí a defesa acima cai inteira.** As duas metades
são uma decisão só.

🔴 **`faturas_total_positivo` e `faturas_status_conhecido` têm NOME**, e é
deliberado: a asserção 9 do Bloco K (§5.11) os lê **em `pg_constraint`, pelo
nome**. **Nome de constraint que uma asserção lê nunca é o nome que o banco
inventa** — foi a lição da `0058:141-143`. ⚠️ **Em `faturas` TODO `check` tem
nome** — os cinco, inclusive os dois de cancelamento —, e não há exceção a
procurar nesta tabela. 🔴 **Os `check` anônimos desta migration são os de
COLUNA das outras duas tabelas** — `descricao`, `valor` e `valor_integral` de
`fatura_itens` (§5.3) e `motivo` de `fatura_creditos` (§5.4) —, e ali o anonimato
é de propósito: **nenhuma asserção os lê pelo nome**. ⚠️ **A regra é de piso, não
de teto: toda constraint que o Bloco K (§5.11) procura em `pg_constraint` TEM de
ter nome** — nomear as outras é livre e várias já têm (`fatura_itens_pro_rata_faixa`,
`faturas_cancelamento_coerente`), **o que não pode é uma constraint que alguma
asserção lê nascer com o nome que o banco inventa.**

🔴 **`cliente_id` é a ÂNCORA (N5), e é ele que a FK composta prende** — não mais
um espelho de `contratos.cliente_id`. A fatura é documento **do cliente**:
*"para quem foi emitida"* não pode mudar porque alguém corrigiu um contrato
depois, e uma fatura que cobre dois contratos não teria de qual deles copiar.
⚠️ **E ele obriga a guarda 10 de §8.2 a mudar de pergunta:** a cobrança tem de
ser de um contrato **daquele cliente**, e não *"do contrato `p_contrato`"*, que
nem existe mais como parâmetro.

🔴 **`emitida_do_contrato_id` é a ORIGEM, e ela não é a âncora de volta.** A
versão anterior desta spec prometia, em §6.2 e §10.3, que o gestor emite da
ficha do contrato uma fatura **só de avulsos** (a multa isolada do contrato
encerrado) — e a ficha lia as faturas **pelos itens**, por `contrato_id`. **Numa
fatura só de avulsos todos os itens têm `contrato_id` nulo**, logo ela **saía da
ficha e não voltava a ela**: a promessa de §6.4 e §10.3 estava quebrada no
schema. ⚠️ **Gravar a origem é o que documento de cobrança faz em qualquer ERP —
o documento de origem fica registrado no documento emitido** —, e é a única
resposta que **não** mexe no item.
🔴 **As duas alternativas foram recusadas, e as duas por domínio:** dar
`contrato_id` ao item avulso (o que §6.4 já recusa, e que agora seria pior — o
avulso passaria a disparar a **D3** daquele contrato, apagando parcelas de
pedido por causa de uma multa, que é dinheiro perdido pela porta da frente) e
fazer a ficha listar **todas** as faturas do cliente (um cliente com três
contratos veria a mesma multa em três fichas, sem que ela seja de nenhuma).
⚠️ **Ela é `null` na porta B** (a aba), e ali o nulo é o certo: aquela emissão
não saiu de ficha nenhuma.

🔴 **`setor_id` NÃO MORA MAIS AQUI (N5)** — ele desceu para `fatura_itens`, um
por item, snapshot do `contratos.setor_id` **do contrato daquele item** (nulo no
avulso). **A fatura não tem um setor**: ela pode ter dois. ⚠️ **Toda leitura que
precisava do setor da fatura — a alçada do void e do crédito (§9), a policy de
`select` (§5.8) e o `setor_id` do título (§8.4) — passa a ler o CONJUNTO DOS
SETORES DOS ITENS.** É a colisão de N5 com tudo o que supunha um setor só, e ela
está resolvida em cada um daqueles lugares, não aqui.

⚠️ **Sem `atualizado_em`** — o gatilho `set_atualizado_em` é aplicado por **lista
fixa** (`schema.sql:449`), que não inclui tabela nova. Coluna sem gatilho é
coluna que mente. Mesma escolha da `0051`, `0052`, `0054`, `0055`, `0057` e
`0058` (dívida 152).

🔴 **NÃO existe coluna `valor_creditado`, e a ausência é decisão.** O saldo
creditável é `total - sum(fatura_creditos.valor)`, calculado na leitura.
Materializá-lo seria **estado derivado sem quem o reconcilie** — a armadilha de
`metas.status` que este repo já pagou uma vez. **Pelo mesmo motivo não há status
`'creditada'`**: "creditada" é uma leitura, não um estado.

```sql
comment on table public.faturas is
  'A fatura emitida (10.4): numero por espaco, DO CLIENTE (N5 -- ela pode cobrir varios contratos dele), total materializado a partir dos itens. SELADA -- so emitir_fatura, cancelar_fatura e emitir_credito_de_fatura escrevem. NAO TEM contrato_id, setor_id nem transacao_id: os tres moram em fatura_itens. NAO E A PREVISAO: a previsao e contrato_cobrancas (0058), e um item de fatura aponta para ela.';
comment on column public.faturas.total is
  'MATERIALIZADO no servidor, soma de fatura_itens.valor. Nao derive na leitura: o pro rata arredonda, e recalcular a cada consulta faz duas telas discordarem em um centavo.';
comment on column public.faturas.primeiro_vencimento is
  'MATERIALIZADO: o MENOR fatura_itens.vencimento. Serve a LISTA e a ordenacao, nunca a cobranca -- com N4 a fatura tem um titulo POR VENCIMENTO, e a promessa de pagamento vive no item e no titulo. Nao renomeie para `vencimento`: o nome curto mentiria sobre qual dos N.';
comment on column public.faturas.emitida_do_contrato_id is
  'DE QUAL FICHA DE CONTRATO esta fatura foi emitida (6.2, porta A). NULA na porta B (a aba Faturamento), e o nulo E DADO. TRILHA PURA: nao decide alcada, nem pro rata, nem D3 -- quem decide as tres e fatura_itens.contrato_id (N5). Ela existe para a secao 6 da ficha achar a fatura SO DE AVULSOS que saiu dali, e para mais nada. NAO E `contrato_id`: aquela coluna nao existe nesta tabela e a assercao 15 prova.';
comment on column public.faturas.status is
  'emitida | cancelada. NAO EXISTE creditada: credito e leitura (total - soma de fatura_creditos), nunca estado -- estado derivado sem reconciliador e a armadilha de metas.status.';
```

### 5.3 Bloco B — `fatura_itens` (`10.2`, `10.3`, `10.4`)

```sql
create table if not exists public.fatura_itens (
  id              uuid          primary key default gen_random_uuid(),
  espaco_id       uuid          not null references public.espacos (id) on delete cascade,
  fatura_id       uuid          not null,

  --  NULO E DADO: item AVULSO (10.1, evento sem previsao no plano).
  -- Item com cobranca_id aponta para a regua da 0058; sem ele, e evento.
  cobranca_id     uuid,
  --  O CONTRATO DESTE ITEM (N5). NULAVEL, e o nulo E DADO: item avulso nao
  -- tem contrato. A fatura e do CLIENTE; o contrato e da LINHA. E daqui que
  -- saem o pro rata (7.2), o valor em vigor e o pedido de origem da D3 (8.5).
  contrato_id     uuid,
  --  O SETOR DESTE ITEM (N5): snapshot de contratos.setor_id do contrato
  -- acima. NULO no avulso e no contrato sem setor -- e o nulo e ESTADO
  -- LEGITIMO, exatamente como em transacoes (0054:686-692). Ele decide TRES
  -- coisas: a alcada da guarda 4 (8.2), o agrupamento dos titulos (8.4) e a
  -- perna de setor da policy de leitura (5.8).
  setor_id        uuid,
  --  SNAPSHOT da competencia, para o item avulso TAMBEM ter mes.
  competencia     date,
  --  O VENCIMENTO DESTA LINHA (N4), e e ele que agrupa os titulos. Item de
  -- cobranca: snapshot de contrato_cobrancas.vencimento. Item avulso: o
  -- `vencimento` do proprio elemento do jsonb, ou p_vencimento se ele omitir.
  -- NOT NULL: sem ele nao ha titulo em que a linha caiba.
  vencimento      date          not null,
  descricao       text          not null check (length(btrim(descricao)) > 0),

  --  O VALOR COBRADO nesta linha. Com pro rata, e MENOR que valor_integral.
  valor           numeric(14,2) not null check (valor >= 0)
                                         check (valor <> 'NaN'::numeric),
  --  O QUE SERIA COBRADO sem pro rata. SEMPRE preenchido, mesmo sem pro
  -- rata (ai e igual a `valor`) -- snapshot e do MOMENTO, nao do campo.
  -- Molde literal de contrato_aditivos.valor_anterior/valor_novo (0058:380-383).
  valor_integral  numeric(14,2) not null check (valor_integral >= 0)
                                         check (valor_integral <> 'NaN'::numeric),

  --  O PRO RATA (10.3), e ele mora NA LINHA e nao na fatura: numa fatura de
  -- tres competencias, UMA pode ser proporcional.
  pro_rata_dias       integer,
  pro_rata_dias_base  integer,

  --  O TITULO A RECEBER DESTA LINHA (D2 + N4). FK SIMPLES, `on delete set
  -- null` -- 5.1 e o aviso 2 de 0054:22-35. NAO troque por composta: 42830.
  --  VARIOS ITENS COMPARTILHAM O MESMO TITULO quando compartilham
  -- (vencimento, setor_id) -- e por isso ele NAO e unico aqui.
  transacao_id    uuid          references public.transacoes (id) on delete set null,

  criado_em       timestamptz   not null default now(),

  constraint fatura_itens_pro_rata_coerente
    check ( (pro_rata_dias is null) = (pro_rata_dias_base is null) ),
  constraint fatura_itens_pro_rata_faixa
    check ( pro_rata_dias is null
            or (pro_rata_dias > 0
                and pro_rata_dias_base > 0
                and pro_rata_dias <= pro_rata_dias_base) ),
  --  ITEM DE COBRANCA TEM COMPETENCIA, SEMPRE. Item avulso pode nao ter.
  constraint fatura_itens_cobranca_tem_competencia
    check ( cobranca_id is null or competencia is not null ),
  --  ITEM DE COBRANCA TEM CONTRATO, SEMPRE (N5). O avulso pode nao ter, e e
  -- so ELE que pode: cobranca vive dentro de um contrato, por construcao da
  -- 0058. Sem este check, um item de cobranca com contrato_id nulo cairia
  -- fora do pro rata, fora da alcada por setor e fora da D3 -- as tres em
  -- silencio.
  constraint fatura_itens_cobranca_tem_contrato
    check ( cobranca_id is null or contrato_id is not null )
);
```

🔴 **Aqui a bi-implicação é a forma CERTA** (`(pro_rata_dias is null) =
(pro_rata_dias_base is null)`), e em `faturas` ela era a errada (§5.2). **A
diferença é quem zera a coluna:** as duas de pro rata são escritas **juntas pela
RPC** e nada no banco as zera sozinho — é o caso de
`contratos_aviso_coerente` (`0057:236-237`). `cancelada_por` é zerada **pelo
Postgres**. ⚠️ **O mesmo molde, na tabela ao lado, com o veredito invertido —
e o critério é sempre o mesmo: existe alguém além da RPC que mexe nesta coluna?**

🔴 **`valor_integral` é `not null` em TODO item**, com ou sem pro rata. A
alternativa (nulo quando não há proporcionalidade) obrigaria toda leitura a um
`coalesce` e faria *"quanto seria a mensalidade cheia?"* não ter resposta. **É a
lição de `contrato_aditivos.valor_anterior` (`0058:88-95`), literal.**

⚠️ **`cobranca_id` nulo é DADO, não ausência de dado** — é o item avulso de
`10.1` (multa, hora extra, implantação). E `competencia`, `contrato_id` e
`setor_id` nulos só são possíveis **nele**: os dois `check` obrigam o item de
cobrança a ter mês e contrato, e o setor vem do contrato.

🔴 **O item avulso nasce SEM SETOR, e a consequência é nomeada.** Ele não tem
contrato de onde copiar, e inventar um setor (*"o do emissor"*) é exatamente o
defeito que `0054:686-692` descreve e §8.4 combate. **Logo o título do avulso
nasce com `setor_id` nulo**, cai fora da DRE de todo setor e — com N3 — só é
legível por escopo `tudo`, pelo emissor, ou num espaço sem setor nenhum.
**Dívida 205.** ⚠️ **A saída para quem quiser o avulso dentro de um setor é
lançá-lo como item de um contrato**, não um parâmetro novo: `contrato_id` no
avulso reabriria a alçada por uma porta sem guarda.

```sql
comment on table public.fatura_itens is
  'Uma linha da fatura: OU uma cobranca do plano (cobranca_id nao nulo, aponta para contrato_cobrancas da 0058), OU um evento avulso (10.1). E AQUI QUE MORAM contrato_id, setor_id, vencimento e transacao_id (N4/N5): a fatura e do cliente, o resto e da linha. O pro rata (10.3) mora AQUI tambem: numa fatura de tres competencias, UMA pode ser proporcional.';
comment on column public.fatura_itens.transacao_id is
  'O TITULO A RECEBER desta linha (D2 + N4): transacoes com efetivada=false. UM TITULO POR (vencimento, setor_id) -- varias linhas compartilham o mesmo, e por isso nao ha unique aqui. FK SIMPLES para transacoes (id): a composta por espaco e IMPOSSIVEL (42830) e criar unique novo em transacoes esta proibido (aviso 2 de 0054). `on delete set null`: apagar o lancamento na tela de Lancamentos NAO apaga a linha da fatura, e a ficha passa a dizer TITULO REMOVIDO DO CAIXA naquele titulo. Divida 190.';
comment on column public.fatura_itens.vencimento is
  'O vencimento DESTA LINHA (N4), e e ele que agrupa os titulos. Item de cobranca: snapshot de contrato_cobrancas.vencimento. Item avulso: o do proprio elemento do jsonb, ou p_vencimento.';
comment on column public.fatura_itens.setor_id is
  'Snapshot do setor do CONTRATO DESTA LINHA (N5). Nulo no avulso e no contrato sem setor -- estado legitimo. Decide a alcada (guarda 4 de emitir_fatura), o agrupamento dos titulos (8.4) e a perna de setor da policy de leitura (5.8).';
comment on column public.fatura_itens.valor_integral is
  'O que seria cobrado SEM pro rata. Sempre preenchido -- igual a `valor` quando nao ha proporcionalidade. A diferenca entre os dois E A EXPLICACAO do pro rata, e e o unico lugar onde ela existe: contrato_cobrancas.valor NUNCA e reescrito (B1 da 0058).';
```

### 5.4 Bloco C — `fatura_creditos` (`10.5`)

```sql
create table if not exists public.fatura_creditos (
  espaco_id   uuid          not null references public.espacos (id) on delete cascade,
  fatura_id   uuid          not null,
  --  NUMERO POR FATURA, e a PK composta o garante de graca -- molde
  -- literal de contrato_aditivos (0058:112). NADA APONTA PARA UM CREDITO.
  numero      integer       not null,

  valor       numeric(14,2) not null,
  --  MOTIVO OBRIGATORIO. Nota de credito sem motivo nao e documento: e um
  -- abatimento anonimo, e o proximo leitor nao tem a quem perguntar.
  motivo      text          not null check (length(btrim(motivo)) > 0),

  --  O EFEITO NO CAIXA, gravado como FATO e nao deduzido depois (9.3):
  -- titulo_reduzido | titulo_removido | devolucao_criada | sem_titulo.
  efeito      text          not null
                constraint fatura_creditos_efeito_conhecido
                check (efeito in ('titulo_reduzido','titulo_removido',
                                  'devolucao_criada','sem_titulo')),
  --  CONTRA QUAL TITULO ESTE CREDITO INCIDE (N4). Com um titulo por
  -- vencimento, "creditar a fatura" nao e mais uma frase completa: uma fatura
  -- de tres vencimentos tem tres saldos. NASCE nulo so no efeito 'sem_titulo'.
  -- FK simples, `set null` -- o titulo pode ser apagado depois, e o credito
  -- continua sendo o documento que foi. ATENCAO: no efeito 'titulo_removido' o
  -- `set null` dispara NA MESMA TRANSACAO, porque quem apaga a transacao e a
  -- propria RPC. Logo este ponteiro NAO e a trilha -- a trilha sao as tres
  -- colunas abaixo.
  titulo_id    uuid         references public.transacoes (id) on delete set null,
  --  O TITULO CREDITADO, GRAVADO -- o que sobrevive ao apagamento (9.3).
  -- Snapshot, no mesmo molde de fatura_itens.setor_id: e o par
  -- (vencimento, setor) que IDENTIFICA um titulo (8.4), e `valor_antes` e o
  -- saldo que ele tinha imediatamente antes deste credito. SEM FK para
  -- `setores`: uma FK `set null` apagaria justamente a trilha que estas
  -- colunas existem para guardar.
  titulo_vencimento  date,
  titulo_setor_id    uuid,
  titulo_valor_antes numeric(14,2),
  --  A transacao de SAIDA, quando o dinheiro JA TINHA ENTRADO (9.3).
  -- Nula nos outros tres efeitos. FK simples, `set null`, mesmo motivo de 5.1.
  transacao_id uuid         references public.transacoes (id) on delete set null,

  emitido_por uuid,
  emitido_em  timestamptz   not null default now(),

  primary key (espaco_id, fatura_id, numero),
  constraint fatura_creditos_numero_positivo check (numero > 0),
  constraint fatura_creditos_valor_positivo
    check (valor > 0 and valor <> 'NaN'::numeric),
  --  SO `devolucao_criada` NASCE COM TRANSACAO. E a implicacao vai numa
  -- perna so: `set null` da FK pode zerar depois, e amarrar as duas pontas
  -- derrubaria auth.admin.deleteUser pela mesma porta de 0058:520-527.
  constraint fatura_creditos_transacao_coerente
    check ( transacao_id is null or efeito = 'devolucao_criada' ),
  --  CREDITO 'sem_titulo' NUNCA NASCE COM TITULO ALVO. Uma perna so, pelo
  -- mesmo motivo da constraint acima: o `set null` da FK pode zerar
  -- `titulo_id` depois -- e no 'titulo_removido' zera DENTRO da propria RPC --,
  -- e a bi-implicacao derrubaria tanto essa linha quanto o apagamento de um
  -- lancamento a mao, com 23514. O nulo depois e legitimo; o nulo no
  -- NASCIMENTO de um credito que tinha titulo e que nao pode existir -- e
  -- disso quem cuida e a guarda 7 de 9.3, que e a porta.
  constraint fatura_creditos_titulo_coerente
    check ( titulo_id is null or efeito <> 'sem_titulo' ),
  --  O TITULO CREDITADO CONTINUA NOMEADO DEPOIS DE APAGADO. E esta constraint,
  -- e nao a FK, que garante a reconciliacao por titulo: ela olha colunas que
  -- nenhum `set null` alcanca. `titulo_setor_id` NAO entra na exigencia --
  -- nulo ali e estado legitimo (avulso, contrato sem setor, 5.3).
  constraint fatura_creditos_titulo_gravado
    check ( efeito = 'sem_titulo'
            or (titulo_vencimento is not null and titulo_valor_antes > 0) )
);
```

> ### 🔴 `titulo_id` SE APAGA SOZINHO, e a trilha não pode morar nele
>
> ⚠️ **A versão anterior desta seção dizia *"nulo SÓ no efeito `'sem_titulo'`"* e
> estava errada por uma transação de distância:** o efeito `'titulo_removido'`
> **apaga a `transacao` dentro da própria RPC** (§9.3), o `on delete set null`
> dispara **ali mesmo**, e o crédito recém-gravado fica com `titulo_id` **nulo**
> antes de a chamada retornar. **A nota de crédito mais consequente da fase — a
> que zerou um título — era a que perdia o vínculo com o que zerou.**
>
> 🔴 **O `check` NÃO derruba a RPC, e isso foi conferido perna a perna:**
> `fatura_creditos_titulo_coerente` é `titulo_id is null or efeito <>
> 'sem_titulo'`. No `insert` do crédito, `titulo_id` não é nulo e `efeito` é
> `'titulo_removido'` → a segunda perna é verdadeira. No `update` implícito do
> `set null`, `titulo_id` passa a nulo → a **primeira** perna é verdadeira.
> **As duas passam, e é exatamente para isso que a constraint é de uma perna
> só** (o comentário dela já dizia). ⚠️ **Fosse bi-implicação, a RPC morreria
> em `23514` em todo crédito que zerasse um título** — que era o risco a
> descartar antes de qualquer outra coisa.
>
> 🔴 **O conserto é gravar o dado que sobrevive, não fortalecer o ponteiro.** O
> que identifica um título é o par **`(vencimento, setor)`** (§8.4) e o que
> torna o crédito reconciliável é **quanto aquele título valia antes dele**.
> As três colunas são **snapshot**, no mesmo molde de `fatura_itens.setor_id`, e
> por isso não têm FK: **uma FK `set null` apagaria a trilha pela mesma porta.**
> ⚠️ **`titulo_id` continua existindo e continua sendo a chave de junção
> enquanto o título existe** — é ele que a guarda 9 e a guarda 10 de §9.3 usam
> para somar *"os créditos deste título"*, e um título apagado não recebe
> crédito novo. **O ponteiro serve ao cálculo; o snapshot serve ao histórico.**
>
> ⚠️ **E é por isso que a ordem de escrita da RPC é dura** (§9.3, o efeito):
> **grava-se o crédito — com as três colunas preenchidas — ANTES do `delete`.**
> Invertida, o `insert` apontaria para uma `transacao` que já não existe e
> morreria em `23503`.

🔴 **`efeito` é gravado, não deduzido.** A alternativa — a tela olhar
`transacao_id` e o estado do título para adivinhar o que aconteceu — **erra no
único caso que importa**: um crédito `'titulo_removido'` e um crédito
`'sem_titulo'` ficam **indistinguíveis** meses depois, e são fatos opostos (num
deles o Volt apagou o título; no outro ele já não existia). **É a mesma
indistinção que `faturada_em` existe para impedir do outro lado** (`0058`, §4.2).

⚠️ **`valor > 0`, e não `>= 0`** — crédito de zero é ruído no histórico.

```sql
comment on table public.fatura_creditos is
  'Nota de credito sobre UM TITULO de uma fatura (10.5 + N4). FATURADA NAO SE CANCELA, SE CREDITA -- o void (cancelar_fatura) so alcanca fatura sem NENHUM titulo recebido e sem credito nenhum. NAO HA REGUA DE CALENDARIO (N2): o void nao olha o mes da emissao. `numero` por fatura, PK composta: NADA APONTA PARA UM CREDITO.';
comment on column public.fatura_creditos.titulo_id is
  'O titulo (transacoes) contra o qual este credito incide (N4). Com um titulo por vencimento, creditar a fatura inteira nao e uma frase completa -- e a RPC RECUSA adivinhar: p_titulo nulo so vale quando a fatura tem um titulo so. NASCE nulo apenas no efeito sem_titulo; vira nulo depois em dois casos, e o segundo e a propria RPC: alguem apagou o lancamento a mao (divida 190), ou o efeito foi titulo_removido, que apaga a transacao na mesma transacao. QUEM GUARDA A TRILHA SAO titulo_vencimento/titulo_setor_id/titulo_valor_antes, nunca esta coluna.';
comment on column public.fatura_creditos.titulo_vencimento is
  'SNAPSHOT do vencimento do titulo creditado -- metade da identidade do titulo (8.4), e a metade que sobrevive ao apagamento. Nulo SO no efeito sem_titulo, e fatura_creditos_titulo_gravado prende isso.';
comment on column public.fatura_creditos.titulo_setor_id is
  'SNAPSHOT do setor do titulo creditado -- a outra metade da identidade (8.4), e o setor cuja alcada a guarda 8 de 9.3 exigiu. Nulo e estado legitimo (avulso, contrato sem setor), por isso ele NAO entra em fatura_creditos_titulo_gravado. Sem FK de proposito: set null apagaria a trilha.';
comment on column public.fatura_creditos.titulo_valor_antes is
  'SNAPSHOT do saldo que o titulo tinha imediatamente ANTES deste credito. E o que torna a reconciliacao possivel depois de o titulo deixar de existir: com ele, valor e efeito, a linha conta a historia inteira sem depender de nenhuma FK.';
comment on column public.fatura_creditos.efeito is
  'O que aconteceu no caixa, GRAVADO e nao deduzido: titulo_reduzido (o pendente diminuiu) | titulo_removido (o pendente zerou e a linha sumiu) | devolucao_criada (o dinheiro JA TINHA ENTRADO: nasceu uma saida pendente) | sem_titulo (a fatura ja estava sem transacao). Deduzir isto na leitura confunde titulo_removido com sem_titulo, que sao fatos opostos.';
```

### 5.5 Bloco D — as FKs e os índices

> ### 🔴 A ORDEM DENTRO DESTE BLOCO É PARTE DO DESENHO
>
> **Os dois índices únicos de `faturas` vêm ANTES do `do $$` das FKs**, e não
> depois. `faturas` tem PK **simples** (`id`), logo `fk_item_fatura` e
> `fk_credito_fatura`, que referenciam `public.faturas (espaco_id, id)`, **só
> têm alvo depois de `uq_faturas_espaco_id` existir**. Escritos na ordem
> inversa, o primeiro `alter table ... add constraint` aborta com **`42830`**
> (*there is no unique constraint matching given keys for referenced table
> "faturas"*) e, **sendo a migration uma transação só, a `0060` inteira morre**
> — o mesmo `42830` que §5.1 e a asserção 12 nomeiam, agora vindo de dentro
> desta fase em vez de da anterior.
>
> ⚠️ **`fk_parcela_substituida_por_fatura` (§5.6) depende do MESMO índice** — e
> ela está no Bloco E, que roda depois deste. Com os dois índices aqui em cima,
> as três FKs compostas para `faturas` ficam cobertas de uma vez.

**Primeiro os dois índices únicos de `faturas`** — eles são pré-requisito de
constraint, não otimização:

```sql
-- 1. A NUMERACAO DAS FATURAS, por espaco. Molde de uq_pedidos_numero.
create unique index if not exists uq_faturas_numero
  on public.faturas (espaco_id, numero);

--  2. O ALVO DAS FKs COMPOSTAS PARA `faturas`: fk_item_fatura e
-- fk_credito_fatura (logo abaixo) e fk_parcela_substituida_por_fatura (5.6).
-- ELE VEM ANTES DO BLOCO `do $$` -- a PK de faturas e SIMPLES, e sem este
-- indice aquelas tres FKs abortam a migration inteira com 42830.
create unique index if not exists uq_faturas_espaco_id
  on public.faturas (espaco_id, id);
```

**Só então as constraints:**

```sql
do $$
begin
  --  AS COMPOSTAS para contratos/clientes/faturas -- molde literal de
  -- fk_cobranca_contrato (0058). Sem a composta, contrato_id seria um uuid
  -- solto e a tabela aceitaria linha apontando para contrato de OUTRO ESPACO.
  if not exists (select 1 from pg_constraint where conname = 'fk_fatura_cliente') then
    alter table public.faturas add constraint fk_fatura_cliente
      foreign key (espaco_id, cliente_id) references public.clientes (espaco_id, id)
      on delete cascade;
  end if;
  --  A ORIGEM (5.2). `on delete SET NULL`, e NAO restrict: trilha nao e linha
  -- de documento, e travar a exclusao de um contrato por causa dela seria
  -- inventar um impedimento que o dado nao sustenta. Quem trava a exclusao do
  -- contrato faturado e fk_item_contrato, logo abaixo -- essa sim guarda uma
  -- LINHA de documento emitido.
  if not exists (select 1 from pg_constraint where conname = 'fk_fatura_contrato_origem') then
    alter table public.faturas add constraint fk_fatura_contrato_origem
      foreign key (espaco_id, emitida_do_contrato_id) references public.contratos (espaco_id, id)
      on delete set null (emitida_do_contrato_id);
  end if;
  --  O CONTRATO DESCEU PARA O ITEM (N5), e com ele a FK. `on delete
  -- RESTRICT`, e nao mais `cascade`: em `faturas` o cascade apagava a fatura
  -- inteira junto com o contrato, o que ja era discutivel; num ITEM ele
  -- apagaria UMA LINHA de um documento emitido e deixaria `faturas.total`
  -- mentindo, sem erro nenhum. Contrato faturado NAO SE APAGA -- mesmo
  -- veredito e mesmo motivo de fk_item_cobranca, logo abaixo. Divida 209.
  --  `contrato_id` NULO nao e barrado: FK composta com MATCH SIMPLE (o
  -- default) nao exige nada quando uma das colunas e nula -- e o item avulso
  -- entra por ai, de propósito.
  if not exists (select 1 from pg_constraint where conname = 'fk_item_contrato') then
    alter table public.fatura_itens add constraint fk_item_contrato
      foreign key (espaco_id, contrato_id) references public.contratos (espaco_id, id)
      on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_item_setor') then
    alter table public.fatura_itens add constraint fk_item_setor
      foreign key (espaco_id, setor_id) references public.setores (espaco_id, id)
      on delete set null (setor_id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_item_fatura') then
    alter table public.fatura_itens add constraint fk_item_fatura
      foreign key (espaco_id, fatura_id) references public.faturas (espaco_id, id)
      on delete cascade;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_credito_fatura') then
    alter table public.fatura_creditos add constraint fk_credito_fatura
      foreign key (espaco_id, fatura_id) references public.faturas (espaco_id, id)
      on delete cascade;
  end if;

  --  A FK QUE A 0058 PAGOU ADIANTADO, e o alvo dela e
  -- uq_contrato_cobrancas_espaco_id (0058:242-245), que nasceu SEM LEITOR.
  -- `on delete restrict` -- e NAO cascade nem set null: uma cobranca faturada
  -- NAO SE APAGA (nada no sistema a apaga hoje; se algum dia apagar, tem de
  -- bater na FK em vez de deixar item de fatura apontando para o vazio).
  --  A REDE CONTRA O ARRAY REPETIDO (guarda 10, quinta perna, 8.2): a MESMA
  -- cobranca NAO entra DUAS VEZES na MESMA fatura. Sem ela, um p_cobrancas com
  -- uuid repetido gera dois itens, o total soma duas vezes e o titulo a receber
  -- cobra em dobro -- o defeito que esta fase existe para nao cometer.
  --  E o par e (fatura_id, cobranca_id) e NAO (espaco_id, cobranca_id): a
  -- mesma cobranca PODE aparecer em duas faturas quando a primeira foi ANULADA
  -- (o void descarimba `faturada_em` e NAO apaga os itens -- 9.2). Unicidade
  -- por espaco proibiria o refaturamento legitimo.
  --  `cobranca_id` NULO nao colide: no Postgres, nulos nao se repetem para
  -- efeito de unique -- itens avulsos entram a vontade.
  if not exists (select 1 from pg_constraint where conname = 'uq_fatura_itens_cobranca') then
    alter table public.fatura_itens add constraint uq_fatura_itens_cobranca
      unique (fatura_id, cobranca_id);
  end if;

  if not exists (select 1 from pg_constraint where conname = 'fk_item_cobranca') then
    alter table public.fatura_itens add constraint fk_item_cobranca
      foreign key (espaco_id, cobranca_id)
      references public.contrato_cobrancas (espaco_id, id)
      on delete restrict;
  end if;

  --  AS DE auth.users, todas `set null` e SEM composta (auth.users nao tem
  -- espaco_id -- 0054:221-224). `not null` em qualquer uma QUEBRARIA
  -- auth.admin.deleteUser.
  if not exists (select 1 from pg_constraint where conname = 'fk_fatura_emitida_por') then
    alter table public.faturas add constraint fk_fatura_emitida_por
      foreign key (emitida_por) references auth.users (id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_fatura_cancelada_por') then
    alter table public.faturas add constraint fk_fatura_cancelada_por
      foreign key (cancelada_por) references auth.users (id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_credito_emitido_por') then
    alter table public.fatura_creditos add constraint fk_credito_emitido_por
      foreign key (emitido_por) references auth.users (id) on delete set null;
  end if;
end $$;
```

🔴 **`fk_item_cobranca` é composta e o alvo é
`uq_contrato_cobrancas_espaco_id`.** Se aquele índice não existir no banco, esta
instrução **aborta a migration inteira com `42830`** — e é por isso que o
**Bloco 0, o pré-voo** (§5.11-A), o confere **antes de qualquer DDL**, com
mensagem própria: um `42830` cru não diz a ninguém que o problema é um índice da
fase anterior. ⚠️ **A asserção 12 do Bloco K confere o mesmo par no FIM, e a
duplicação é deliberada** — o pré-voo é quem **fala antes**; a asserção 12 é
quem prova que nada os derrubou no meio do caminho. **Uma verificação que só
mora no Bloco K chega tarde: numa transação só, o que aborta no Bloco D leva o
Bloco K junto.**

🔴 **`on delete restrict` nesta FK, e desde N5 são DUAS as `restrict` do bloco**
— esta e `fk_item_contrato`. As outras duas opções são piores nas duas:
`cascade` faria apagar uma cobrança (ou um contrato) apagar um **item de fatura
emitida** — o documento perderia uma linha e o `total` passaria a mentir;
`set null` transformaria o item em avulso **em silêncio**, e a fatura passaria a
dizer que cobrou um evento que nunca existiu. ⚠️ **A diferença que N5 introduz
é de ALCANCE:** `fk_item_contrato` põe um **restrict novo sobre `contratos`**, uma
tabela em uso hoje — apagar contrato faturado passa a **falhar**. **É
comportamento novo em tela existente, e está na dívida 209.**

> ### 🔴 O CÓDIGO DESSA FALHA É DOIS, e ele DEPENDE DA VERSÃO — medido em 07/09
>
> **Produção é PostgreSQL 17.6 e o PGlite é 18.3**, e o `RESTRICT` **mudou de
> código entre as duas**:
>
> | Onde | Código | Mensagem |
> |---|---|---|
> | **PG 17.6 — produção** | **`23503`** (`foreign_key_violation`) | *"violates foreign key constraint"* |
> | **PG 18.3 — PGlite, onde a suíte roda** | 🔴 **`23001`** (`restrict_violation`) | *"violates **RESTRICT setting** of foreign key constraint"* |
>
> **Sondado à mão em 07/09** com `on delete restrict` num par de tabelas de
> brinquedo no PGlite deste repositório: `23001` no `restrict`, `23503` no
> `no action` da tabela ao lado — **a mesma sonda devolve `23503` nos dois em
> PG 17**. ⚠️ **É a família exata do `pgcrypto` do `CLAUDE.md`: verde no PGlite,
> outro código em produção** — só que aqui invertido, porque quem tem o código
> novo é o **teste**.
>
> 🔴 **Logo `traduzirErroDeContrato` tem de tratar os DOIS códigos**, e não um.
> Preso a um só, ele deixa escapar a mensagem técnica **em produção hoje** (se
> escolher `23001`) ou **no dia do upgrade do Supabase para o PG 18** (se
> escolher `23503`) — e o segundo caso é pior, porque ninguém liga o sintoma ao
> upgrade. **Está na lista de fecho (§11.5) e na dívida 209.**

⚠️ **`faturas` NÃO ganha unicidade em `(espaco_id, id)`** — e sim: **ganha**, no
índice 2 **do bloco acima**, porque `fatura_itens`, `fatura_creditos` e
`pedido_parcelas.substituida_por_fatura_id` apontam para ela **por FK composta**
(§5.6). Sem ele, aquelas três FKs são o `42830` de novo — **e é por isso que ele
foi escrito antes do `do $$`, e não aqui embaixo**.

🔴 **`uq_fatura_itens_cobranca` é a REDE do array repetido**, e a **porta** é a
quinta perna da guarda 10 (§8.2). **As duas existem, e nenhuma substitui a
outra:** a guarda dá mensagem em português a quem chamou; a constraint é o que
sobra quando alguém escrever um segundo caminho de escrita. **Constraint é rede,
não porta** — a mesma frase de §8.2, agora do lado do dinheiro contado duas
vezes.

**Os índices restantes:**

```sql
-- 3.  A LISTA DE FATURAS DO CLIENTE (N5). A ancora e o cliente, nao o
--    contrato.
create index if not exists idx_faturas_cliente
  on public.faturas (espaco_id, cliente_id, emitida_em desc);

-- 3b.  AS FATURAS DE UM CONTRATO (secao 6 da ficha) SAIRAM DE `faturas` E
--    VIERAM PARA O ITEM (N5): a pergunta agora e "quais itens sao deste
--    contrato?", e a fatura vem por join. PARCIAL no lado que interessa --
--    item avulso nao pertence a ficha de contrato nenhuma.
create index if not exists idx_fatura_itens_contrato
  on public.fatura_itens (espaco_id, contrato_id)
  where contrato_id is not null;

-- 3c.  A OUTRA METADE DA SECAO 6 DA FICHA: as faturas EMITIDAS DAQUELA FICHA
--    (5.2), que e como a fatura SO DE AVULSOS volta a aparecer nela. PARCIAL:
--    fatura da aba (porta B) tem a coluna nula e nao pertence a ficha nenhuma.
create index if not exists idx_faturas_contrato_origem
  on public.faturas (espaco_id, emitida_do_contrato_id)
  where emitida_do_contrato_id is not null;

-- 4.  A ORDENACAO E A LISTA de faturas, e SO ISSO. PARCIAL de proposito --
--    fatura cancelada nunca entra numa apuracao.
--  ATENCAO -- ELE NAO E O FILTRO DA ABA (10.2). O bloco 3 daquela tela
-- filtra por TITULO, pelo indice 10 abaixo: com N4 uma fatura tem N
-- vencimentos, e filtrar por `primeiro_vencimento` esconderia o titulo de
-- novembro de uma fatura cujo primeiro vencimento e outubro.
create index if not exists idx_faturas_primeiro_vencimento
  on public.faturas (espaco_id, primeiro_vencimento)
  where status = 'emitida';

-- 5.  O `set null` de transacoes, do lado do ITEM (N4). Sem ele, cada
--    `delete` em transacoes varre `fatura_itens` inteira. Mesmo raciocinio de
--    0054:340-344.
create index if not exists idx_fatura_itens_transacao
  on public.fatura_itens (transacao_id);

-- 6. OS ITENS DE UMA FATURA. Serve tambem a perna de setor da policy de
--    `faturas` (5.8), que pergunta "esta fatura tem item no meu setor?".
create index if not exists idx_fatura_itens_fatura
  on public.fatura_itens (espaco_id, fatura_id);

-- 7.  "ESTA COBRANCA JA ESTA EM ALGUMA FATURA?" -- a guarda 10 de
--    emitir_fatura (8.2, a perna "ja esta faturada") e o descarimbo do void
--    (9.2). PARCIAL no lado raro.
create index if not exists idx_fatura_itens_cobranca
  on public.fatura_itens (espaco_id, cobranca_id)
  where cobranca_id is not null;

-- 8. O `set null` de transacoes, do lado dos creditos (mesmo motivo do 5).
--    SAO DUAS COLUNAS e portanto DOIS indices: a devolucao e o titulo alvo.
create index if not exists idx_fatura_creditos_transacao
  on public.fatura_creditos (transacao_id);

-- 9.  O TITULO ALVO (N4). Alem do `set null`, e a consulta do saldo POR
--    TITULO -- a guarda 9 de emitir_credito_de_fatura (9.3) roda em toda
--    emissao de credito.
create index if not exists idx_fatura_creditos_titulo
  on public.fatura_creditos (titulo_id)
  where titulo_id is not null;

-- 10.  O FILTRO DE PERIODO DA ABA (10.2, bloco 3), e ele e POR TITULO.
--    A apuracao do periodo pergunta "o que VENCE no intervalo", e com N4 quem
--    tem vencimento e o ITEM, nunca a fatura. A consulta parte daqui e traz a
--    fatura por join, exatamente como a secao 6 da ficha faz pelo 3b.
create index if not exists idx_fatura_itens_vencimento
  on public.fatura_itens (espaco_id, vencimento);
```

⚠️ **Não há índice para `emitida_por`, `cancelada_por` e `emitido_por`** — as
três FKs `set null` para `auth.users`. São colunas de trilha, ninguém consulta
por elas, e o único varrimento que a ausência custa é o de
`auth.admin.deleteUser`, que é raro e não está em caminho de tela. **É o mesmo
silêncio da `0057` e da `0058`, e está escrito para não parecer omissão.**

⚠️ **Em `fatura_creditos` os únicos índices além da PK são os DOIS de
transação** (8 e 9): a leitura *"os créditos desta fatura"* a PK
`(espaco_id, fatura_id, numero)` já serve pelo prefixo, e a leitura *"os créditos
DESTE TÍTULO"* — que N4 criou e a guarda 9 de §9.3 roda a cada crédito — é o
índice 9.
🔴 **E as três colunas de trilha de §5.4 (`titulo_vencimento`, `titulo_setor_id`,
`titulo_valor_antes`) NÃO ganham índice**, e a ausência é decisão: elas são lidas
**junto com a linha do crédito**, sempre pela mesma fatura que a PK já serve —
tanto na ficha quanto na pura de estado do título (§10.4). ⚠️ **O saldo por
título continua saindo do índice 9**, que é o caminho quente; a trilha é
histórico, e histórico se lê por fatura.

### 5.6 🔴 Bloco E — a coluna nova em `pedido_parcelas`, e o sexto estado do recebível

**A D3 apaga transações de parcelas de pedido** (§8.5). Sem mais nada, a parcela
fica com `transacao_id` nulo — e `PedidosDoEspaco.tsx:55-57` já tem rótulo para
isso: **"recebível removido"**, cujo texto documentado diz *"alguém apagou o
lançamento pela tela de Lançamentos"*.

🔴 **Esse rótulo passaria a MENTIR.** Ninguém apagou nada pela tela: o Volt
substituiu o recebível do pedido pelo da fatura, deliberadamente, e a pessoa que
abrir o pedido três meses depois vai procurar um culpado que não existe.

```sql
alter table public.pedido_parcelas
  add column if not exists substituida_por_fatura_id uuid;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'fk_parcela_substituida_por_fatura') then
    alter table public.pedido_parcelas
      add constraint fk_parcela_substituida_por_fatura
      foreign key (espaco_id, substituida_por_fatura_id)
      references public.faturas (espaco_id, id)
      on delete set null (substituida_por_fatura_id);
  end if;
end $$;

create index if not exists idx_pedido_parcelas_substituida
  on public.pedido_parcelas (espaco_id, substituida_por_fatura_id)
  where substituida_por_fatura_id is not null;

comment on column public.pedido_parcelas.substituida_por_fatura_id is
  'Preenchida por emitir_fatura quando a PRIMEIRA fatura do contrato de origem substituiu esta parcela (D3): a transacao pendente foi apagada e o recebivel passou a ser o da fatura. NULA e o caso normal. SEM ELA, a tela leria transacao_id nulo como recebivel removido A MAO, que e outro fato -- e o unico jeito de distinguir os dois.';
```

🔴 **Ela é NULÁVEL e continua sem `not null`, e a asserção 10 do Bloco K
(§5.11) prova isso.** Um executor que a fizesse `not null` derrubaria a
migration na hora (a tabela tem linhas em produção), e um que a fizesse
`not null` com `default` quebraria toda parcela existente com um fato falso.

⚠️ **`pedido_parcelas` é SELADA** (`0054:43-49`) — nenhuma policy de escrita.
Acrescentar coluna **não** muda isso, e a asserção 8 confere que continua assim.

🔴 **E a coluna só é verdade por causa da ORDEM de escrita da D3** (§8.5): o
`update` que a preenche vem **antes** do `delete` das transações. Invertidos, o
`on delete set null` da FK de `0054:308` zera `transacao_id` primeiro, o `update`
acha zero linhas, **`substituida_por_fatura_id` fica nula para sempre** — e o
sexto estado de §10.6 **nunca dispara**, deixando a tela dizer *"recebível
removido"* exatamente como se esta coluna não existisse. ⚠️ **A coluna, o sexto
estado e aquela ordem são uma entrega só: duas delas sem a terceira não valem
nada**, e é o caso 6 do teste (§11.2) que prende as três juntas.

**E a tela ganha o SEXTO estado do recebível** (§10.6), na posição certa: a
pergunta *"foi substituída por fatura?"* vai **antes** de *"o `transacao_id` é
nulo?"*, exatamente como *"o pedido está cancelado?"* já vai
(`PedidosDoEspaco.tsx:51-58`, e o `if` em `:636-641`). 🔴 **Depois, ela nunca
dispara** — os dois casos têm
`transacao_id` nulo, e o primeiro `if` vence.

### 5.7 Blocos F0, F, G, H e H2 — as TRÊS auxiliares e as QUATRO RPCs

| Bloco | Função | Retorno | `EXECUTE` | Desenho |
|---|---|---|---|---|
| F0 | 🔴 **`posso_no_setor(p_espaco uuid, p_setor uuid, p_verbo public.permissao_cargo)`** — `security invoker` | `boolean` | `authenticated` | §5.10 |
| F0 | 🔴 **`fatura_emitida_por_mim(p_espaco uuid, p_fatura uuid)`** — `security definer`, `stable` | `boolean` | `authenticated` | §5.8 |
| F0 | 🔴 **`montar_linhas_de_fatura(p_cliente uuid, p_cobrancas uuid[], p_itens_avulsos jsonb, p_vencimento date)`** — `security definer` | 🔴 **`table(...)` com as ONZE colunas de §8.3-A** — uma linha por item da fatura | 🔴 **NINGUÉM** | §8.3-A |
| F | `emitir_fatura(p_cliente uuid, p_conta uuid, p_cobrancas uuid[], p_itens_avulsos jsonb, p_vencimento date, p_observacao text, 🔴 **p_contrato_origem uuid**)` | 🔴 **`jsonb`** | `authenticated` | §8 |
| G | `cancelar_fatura(p_fatura uuid, p_motivo text)` | `integer` — quantas cobranças voltaram ao plano | `authenticated` | §9.2 |
| H | `emitir_credito_de_fatura(p_fatura uuid, 🔴 **p_titulo uuid**, p_valor numeric, p_motivo text)` | 🔴 **`jsonb`** | `authenticated` | §9.3 |
| H2 | 🔴 **`previa_de_fatura(p_cliente uuid, p_cobrancas uuid[], p_itens_avulsos jsonb, p_vencimento date)`** (N6) | 🔴 **`jsonb`** | `authenticated` | §8.6 |

🔴 **`montar_linhas_de_fatura` é a garantia de N6, e ela é estrutural, não uma
promessa de prosa.** A prévia **não reimplementa** guarda nenhuma nem conta
nenhuma: as duas RPCs chamam **a mesma função**, que faz as guardas **e** monta
as linhas. `emitir_fatura` grava o que ela devolveu; `previa_de_fatura` apenas
agrega e formata. ⚠️ **É a resposta literal ao defeito que esta spec já recusa em
§10.4** (*"a regra em dois idiomas"*), agora dentro do próprio banco — e sem ela
a prévia seria uma segunda implementação do pro rata, que é exatamente o que a
dívida 103 cobra. **Ela não recebe `EXECUTE` de ninguém**, como
`contrato_congelado` (`0057:1343`): quem a chamasse direto pularia a numeração, a
gravação e a D3.

🔴 **`montar_linhas_de_fatura` devolve `table(...)`, e NÃO `setof record`.** Um
`setof record` obriga **cada chamador** a repetir a lista de colunas e tipos no
`from f(...) as t(...)`, e duas listas que divergirem produzem `42804` no melhor
caso e **colunas trocadas de posição** no pior — dinheiro no campo errado, sem
erro nenhum. **As onze colunas estão escritas em §8.3-A**, e são exatamente as de
`fatura_itens` menos as que só a emissão conhece (`id`, `fatura_id`,
`transacao_id`, `criado_em`).

🔴 **`fatura_emitida_por_mim` existe por UM motivo, e ele é a recursão de RLS
(§5.8).** Ela responde *"eu emiti esta fatura?"* — um booleano — **sem que a
policy de `fatura_itens` precise consultar `faturas`**, que é o que fecharia o
ciclo. ⚠️ **Ela é `security definer` e por isso NÃO passa pela policy de
`faturas`**; é o molde das auxiliares que este repo já usa dentro de policy
(`espacos_meus()`, `meus_setores()`, `espacos_escopo_tudo()`). 🔴 **O que ela
devolve não é dado de ninguém:** quem pergunta já sabe se emitiu — ela não expõe
valor, cliente, total nem existência de fatura alheia (uma fatura de outro
usuário e uma fatura inexistente dão a **mesma** resposta, `false`).

🔴 **`jsonb` é o primeiro retorno composto deste repositório, e ele é uma
decisão, não um descuido.** Todas as RPCs anteriores devolvem `integer` porque
tinham **um** fato a devolver. `emitir_fatura` tem **cinco**, e os cinco nascem
na mesma transação: o número da fatura, **quantos títulos nasceram** (N4),
quantas parcelas do pedido foram neutralizadas (D3), quantas **ficaram** de pé, e
se houve pro rata.

**As alternativas, e por que perdem:**

- **devolver só o número e a tela reler `pedido_parcelas`** — é um segundo
  round-trip cuja resposta **pode ter mudado** entre as duas chamadas, e é
  exatamente o defeito que B16 da `0058` nomeia: *"não pode haver prévia que
  seja a própria RPC de efeito"*, aqui pelo avesso — o **fato** não pode ser
  reconstruído por consulta posterior;
- **três RPCs** — três transações onde o domínio exige uma;
- **`out` parameters** — mudam a forma da chamada no PostgREST e não são mais
  legíveis que um objeto.

**A forma exata do retorno de `emitir_fatura`:**

```json
{ "numero": 47, "titulos": 3, "parcelas_neutralizadas": 3, "parcelas_mantidas": 1, "pro_rata": true }
```

⚠️ **As cinco chaves existem SEMPRE**, inclusive com zero e `false`. Chave
ausente obriga o cliente a um `??` e transforma *"não houve"* em *"não sei"*.
🔴 **E a regra "a chave existe sempre" NÃO quer dizer "o valor é sempre um
número":** ela proíbe a chave sumir, não obriga a inventar um valor onde o fato
não existe. **O único lugar onde as duas coisas se separam é
`saldo_do_titulo`** no efeito `'sem_titulo'` de `emitir_credito_de_fatura`:
chave **presente**, valor **`null`** — e o porquê está em §9.3. ⚠️ **Nas cinco
chaves acima isso nunca acontece:** zero e `false` ali são fatos aferidos, não
ausências.
🔴 **`titulos` é de N4 e não é enfeite:** é ele que faz o aviso poder dizer
*"Fatura 47 emitida — 3 títulos a receber"* em vez de *"um lançamento"*, que é o
que a tela dizia quando o título era um só. **Sem ele, o operador que emitir uma
fatura de três competências vai a Lançamentos procurar UMA linha e encontrar
três — e não vai saber se é defeito.**
🔴 **E a asserção 13 do Bloco K prova que os TRÊS retornos compostos são
`jsonb`** (`emitir_fatura`, `emitir_credito_de_fatura` e `previa_de_fatura`),
pelo mesmo motivo que a `0058` provava `integer` em `encerrar_contrato`: é a
única prova de que a função no banco é a desta fase.

### 5.8 🔴 Bloco I — RLS, e ela é RESTRITA POR SETOR (N3)

> 🔴 **Esta seção inteira mudou.** A versão anterior deixava as três tabelas
> legíveis por **todo membro do espaço**, com o argumento de *"coerência com as
> fases anteriores"*. **O dono derrubou o argumento:** dado financeiro de cliente
> é acesso controlado, e **coerência com um defeito não é coerência** — a
> dívida 157 é o defeito, e alargá-la em três tabelas novas era o caminho barato.

**O predicado NÃO é novo, e é isso que importa.** Ele é o de
`transacoes_select` (`0032:286-296`), **as mesmas quatro pernas, as mesmas três
funções** — `espacos_escopo_tudo()`, `meus_setores()`, `espacos_sem_setor()` —
mais a autoria. ⚠️ **Nenhuma sexta cópia divergente:** o que muda de tabela para
tabela é **de onde sai o `setor_id`**, nunca a forma das pernas.

```sql
alter table public.faturas         enable row level security;
alter table public.fatura_itens    enable row level security;
alter table public.fatura_creditos enable row level security;

-- UMA policy por tabela, e as tres sao de SELECT. NENHUMA de escrita, de
-- proposito: so as RPCs escrevem. A CONTAGEM E A PROTECAO REAL -- molde de
-- contrato_cobrancas (0058:974-977).

--  `faturas` NAO TEM setor_id (N5): o setor mora nos itens. Logo a perna de
-- setor pergunta "esta fatura tem ALGUM item no meu setor?" -- quem alcanca
-- uma linha alcanca o documento, porque o total e a soma de todas e esconder
-- metade de uma fatura seria pior que mostra-la inteira.
drop policy if exists faturas_select on public.faturas;
create policy faturas_select on public.faturas
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or emitida_por = (select auth.uid())
      or exists (select 1 from public.fatura_itens i
                  where i.espaco_id = faturas.espaco_id
                    and i.fatura_id = faturas.id
                    and i.setor_id in (select public.meus_setores()))
      or ( espaco_id in (select public.espacos_sem_setor())
           and not exists (select 1 from public.fatura_itens i
                            where i.espaco_id = faturas.espaco_id
                              and i.fatura_id = faturas.id
                              and i.setor_id is not null) )
    )
  );

--  O ITEM TEM setor_id PROPRIO, entao aqui e o predicado LITERAL de
-- transacoes_select, so trocando `criado_por` por `emitida_por` -- que mora na
-- FATURA, e nao aqui.
--  E POR ISSO A QUARTA PERNA E UMA FUNCAO, E NAO UM `exists`: qualquer
-- referencia a `public.faturas` DENTRO desta policy fecha o ciclo
-- faturas <-> fatura_itens e derruba TODA leitura das duas com 42P17. Ver o
-- aviso de recursao abaixo -- ele nao e teoria, foi o defeito desta secao.
drop policy if exists fatura_itens_select on public.fatura_itens;
create policy fatura_itens_select on public.fatura_itens
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or setor_id in (select public.meus_setores())
      or (setor_id is null and espaco_id in (select public.espacos_sem_setor()))
      or public.fatura_emitida_por_mim(fatura_itens.espaco_id, fatura_itens.fatura_id)
    )
  );

--  A AUXILIAR QUE QUEBRA O CICLO. ELA NAO MORA NESTE BLOCO -- ela e do
-- BLOCO F0 (5.7), que roda ANTES do Bloco I. O corpo esta repetido aqui so
-- para se ler junto da policy que a usa.
--  A ORDEM E OBRIGATORIA: `create policy` resolve o nome da funcao no ato, e
-- uma policy escrita antes da funcao aborta com 42883 -- e, sendo a migration
-- uma transacao so, leva a 0060 inteira junto.
--  `security definer`: ela le `faturas` COM A RLS DAQUELA TABELA DESLIGADA,
-- entao a policy de `faturas` nao e reavaliada e a cadeia termina AQUI, de
-- verdade. Ela devolve BOOLEANO e nada mais: uma fatura de outro usuario e uma
-- fatura inexistente dao a MESMA resposta.
create or replace function public.fatura_emitida_por_mim(p_espaco uuid, p_fatura uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.faturas f
                  where f.espaco_id   = p_espaco
                    and f.id          = p_fatura
                    and f.emitida_por = (select auth.uid()));
$$;

--  O CREDITO NAO TEM SETOR NENHUM e nunca vai ter: ele e um ato sobre a
-- fatura. Logo ele DELEGA -- quem enxerga a fatura enxerga os creditos dela.
drop policy if exists fatura_creditos_select on public.fatura_creditos;
create policy fatura_creditos_select on public.fatura_creditos
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and exists (select 1 from public.faturas f
                 where f.espaco_id = fatura_creditos.espaco_id
                   and f.id        = fatura_creditos.fatura_id)
  );
```

> ### 🔴 A ARMADILHA DA RECURSÃO — e a versão anterior desta seção CAIU NELA
>
> **A policy de uma tabela referenciada dentro de outra policy É APLICADA** — é o
> que produz o `infinite recursion detected in policy for relation` (`42P17`) que
> qualquer projeto Supabase já viu.
>
> 🔴 **A versão anterior desta seção escrevia o aviso e cometia o defeito na
> mesma página.** Ela evitou a perna óbvia (`exists (select 1 from faturas ...)`
> para o vínculo, a de `pedido_itens_select`, `0054:982-991`) — **e abriu OUTRA
> perna para o MESMO destino**, o `exists` em `faturas` por `emitida_por`,
> jurando que *"é um campo, não uma delegação"*. **Para o Postgres não existe
> essa distinção:** ele avalia a policy de `faturas` de qualquer jeito, o ciclo
> `faturas ⇄ fatura_itens` fecha, e **toda leitura de faturamento morre em
> runtime** — nada disso aparece na compilação da migration. ⚠️ **A lição é a
> régua, e ela substitui a prosa: NÃO É "que pergunta" — é SE `fatura_itens_select`
> NOMEIA `public.faturas`. Se nomear, está errado, qualquer que seja a coluna.**
>
> **A cadeia real, depois do conserto:**
>
> | Policy | O que ela consulta | Termina porque |
> |---|---|---|
> | `fatura_creditos_select` | `faturas` | delega para a de baixo |
> | `faturas_select` | `fatura_itens` (a perna de setor de N5 — **é o preço de N5**, e ele fica) | delega para a de baixo |
> | `fatura_itens_select` | 🔴 **NENHUMA tabela desta fase** — só `espacos_meus()`, `espacos_escopo_tudo()`, `meus_setores()`, `espacos_sem_setor()` e **`fatura_emitida_por_mim()`** | 🔴 **são as MESMAS funções de `transacoes_select` (`0032:286-296`) mais uma**, e **nenhuma delas volta a `faturas` sob RLS**: a nova é `security definer` e as outras quatro já eram o molde que este repo usa dentro de policy |
>
> 🔴 **Quem quiser "melhorar" a quarta perna trocando a função por um `exists`
> derruba a fase inteira**, e o sintoma é `42P17` na primeira leitura de um
> usuário que não seja de escopo `tudo`. **A defesa não é este parágrafo: é a
> asserção 16 do Bloco K** (§5.11), que lê a policy em `pg_policy` e **aborta a
> migration** se o texto dela nomear `faturas` — e o caso 10 (§11.2), que prova o
> mesmo em runtime. ⚠️ **A prosa já estava escrita e não pegou o defeito; a
> asserção é a que pega.**
> 🔴 **E `pedido_itens_select` continua NÃO sendo molde aqui:** lá o pai não
> pergunta nada ao filho. **Aqui pergunta — é o preço de N5 —, e por isso o filho
> não pode perguntar nada ao pai por consulta.**

🔴 **As três continuam SELADAS, e aqui isso é mais forte que na `0058`.** Lá, uma
linha editável à mão seria mentira sobre *quanto se deve*. Aqui é mentira sobre
**quanto foi cobrado**: um `update faturas set total = 0` numa fatura já enviada
ao cliente é a diferença entre o documento e o registro, sem trilha nenhuma. **E
`status` editável à mão dispensaria as guardas do void** (§9.2) — bastaria
escrever `'cancelada'`.

**O que N3 custa, e é assumido:**

| O custo | Por que é aceito |
|---|---|
| A fatura **só de avulsos** (todos os itens sem setor) é invisível a quem não é o emissor nem tem escopo `tudo` | É **exatamente** o que já acontece com uma `transacao` de setor nulo. **Dívida 205** |
| A policy de `faturas` faz um `exists` **por linha**, e não um InitPlan | É o mesmo formato de `pedido_itens_select`, servido por `idx_fatura_itens_fatura`. ⚠️ **A proibição de forma correlacionada de `0032:216-224` é sobre FUNÇÃO que recebe coluna da linha**, não sobre `exists` — e a dívida 151 explica a diferença |
| Um funcionário de escopo `setor` **deixa de ver** o faturamento dos outros setores | 🔴 **É a decisão.** Não é regressão de tela: a fase é nova |

### 5.9 Bloco J — grants

```sql
--  REGIME DESDE A 0055: TABELA NOVA NASCE SO COM `select`. Divida 130.
grant select on public.faturas         to authenticated;
grant select on public.fatura_itens    to authenticated;
grant select on public.fatura_creditos to authenticated;

-- CINTO E SUSPENSORIO nas SELADAS: no-op hoje, e e por isso que ficam. Se
-- alguem reaplicar a 0016 ou o bloco de grants do schema.sql, sao eles a
-- diferenca entre a tabela selada e a repeticao do defeito de pedido_parcelas.
revoke insert, update, delete on public.faturas         from authenticated;
revoke insert, update, delete on public.fatura_itens    from authenticated;
revoke insert, update, delete on public.fatura_creditos from authenticated;
revoke all on public.faturas         from anon;
revoke all on public.fatura_itens    from anon;
revoke all on public.fatura_creditos from anon;

-- AS FUNCOES. `revoke` ANTES do `grant`, assinatura COMPLETA em cada linha.
revoke all on function public.posso_no_setor(uuid, uuid, public.permissao_cargo)          from public, anon, authenticated;
revoke all on function public.fatura_emitida_por_mim(uuid, uuid)                          from public, anon, authenticated;
revoke all on function public.montar_linhas_de_fatura(uuid, uuid[], jsonb, date)          from public, anon, authenticated;
revoke all on function public.emitir_fatura(uuid, uuid, uuid[], jsonb, date, text, uuid)  from public, anon, authenticated;
revoke all on function public.cancelar_fatura(uuid, text)                                 from public, anon, authenticated;
revoke all on function public.emitir_credito_de_fatura(uuid, uuid, numeric, text)         from public, anon, authenticated;
revoke all on function public.previa_de_fatura(uuid, uuid[], jsonb, date)                 from public, anon, authenticated;

grant execute on function public.posso_no_setor(uuid, uuid, public.permissao_cargo)       to authenticated;
--  A AUXILIAR DA POLICY PRECISA DE EXECUTE PARA `authenticated`: a policy roda
-- COMO O USUARIO, e sem o grant toda leitura de fatura_itens morre em 42501.
grant execute on function public.fatura_emitida_por_mim(uuid, uuid)                       to authenticated;
grant execute on function public.emitir_fatura(uuid, uuid, uuid[], jsonb, date, text, uuid) to authenticated;
grant execute on function public.cancelar_fatura(uuid, text)                              to authenticated;
grant execute on function public.emitir_credito_de_fatura(uuid, uuid, numeric, text)      to authenticated;
grant execute on function public.previa_de_fatura(uuid, uuid[], jsonb, date)              to authenticated;

--  `montar_linhas_de_fatura` NAO GANHA `grant` NENHUM, e a ausencia e a
-- decisao: molde literal de contrato_congelado (0057:1343). Ela e `security
-- definer` e monta linhas de fatura de QUALQUER contrato do cliente -- as
-- guardas dela protegem, mas chama-la direto pularia a numeracao, a gravacao
-- e a D3. A assercao 7 do Bloco K prova que ela continua sem EXECUTE para
-- ninguem, e ela e a SEGUNDA funcao do repo nessa condicao.
```

🔴 **Sem estas linhas a fase nasce aberta**: toda função nasce com `EXECUTE` para
`PUBLIC`, e não há `alter default privileges` neste repo que desligue isso — foi
o que aconteceu com a `0055` em produção em 04/09.

⚠️ **A assinatura de `emitir_fatura` tem SETE tipos** — 🔴 **o sétimo,
`p_contrato_origem uuid`, é de §5.2 e ele entrou no FIM** —, **um deles
`uuid[]`.** Uma
lista errada **não falha**: ela cria uma **sobrecarga** e deixa a função original
aberta ao `PUBLIC`. **A asserção 7 pega; a leitura humana, não.**
🔴 **E N1/N4 acrescentaram duas armadilhas novas exatamente aí:**
`posso_no_setor` recebe **`public.permissao_cargo`** — escrever `text` na linha
do `revoke` cria a sobrecarga silenciosa —, e
`emitir_credito_de_fatura` **ganhou um `uuid` no meio** (`p_titulo`): a
assinatura `(uuid, numeric, text)` da versão anterior **ainda compila**, e
revogar por ela deixa a função nova aberta ao `PUBLIC`.
🔴 **E a terceira é `emitir_fatura`:** a assinatura de SEIS
(`uuid, uuid, uuid[], jsonb, date, text`) — sem o `p_contrato_origem` — **também
ainda compila**, e revogar por ela deixa a de sete aberta ao `PUBLIC`. **As três
são o mesmo defeito, e a asserção 7 é a única que enxerga qualquer uma.**

🔴 **E é o bloco de grants que decide a asserção do teste (armadilha 3):** como
ele **revoga `insert`, `update` e `delete`** de `authenticated` nas três tabelas,
o Postgres recusa **antes** de olhar policy — logo `42501` é o esperado **nos
três verbos**, e `affectedRows === 0` seria a asserção **errada**. Medido em
06/09 sondando `contrato_assinaturas`. ⚠️ **A regra genérica do `CLAUDE.md` — RLS
filtra e não levanta — continua valendo onde o papel TEM o privilégio; aqui ele
não tem.**

### 5.10 🔴 DOIS verbos novos (N1) — `faturar` e `creditar_fatura`

**A decisão do dono, e ela inverte a da versão anterior:**

| Verbo | O que ele governa | Quem o exige |
|---|---|---|
| **`faturar`** | 🔴 **emitir fatura** — e a **prévia** (N6), que lê os mesmos valores | `emitir_fatura`, `previa_de_fatura` |
| **`creditar_fatura`** | 🔴 **anular (void) e emitir nota de crédito** | `cancelar_fatura`, `emitir_credito_de_fatura` |

🔴 **Por que DOIS, e não um: porque o mercado separa.** Quem emite cobrança não
pode ser o único a **dar baixa e conceder abatimento**; quem concede crédito ao
cliente não pode ser quem **registra o pagamento**. É segregação de funções —
controle interno básico do ciclo de receita, e a razão de a **dívida 191**
deixar de existir.

⚠️ **A prévia fica com `faturar`, e não sem verbo nenhum.** Ela é `security
definer` e devolve **valor de contrato**: uma prévia aberta a quem não pode
faturar é o mesmo vazamento pela porta de trás — e por isso ela roda **as mesmas
guardas**, inclusive a de alçada por setor (§8.6).

**A alçada é a auxiliar `posso_no_setor(p_espaco, p_setor, p_verbo)`**, molde de
`posso_gerir_contrato` (`0057:529-547`) com o verbo como parâmetro: as mesmas
funções, `security invoker`.
🔴 **É generalização, não a sexta cópia divergente** — `posso_gerir_contrato`
continua existindo, intocada, e as fases anteriores continuam chamando-a.

> ### 🔴 A TERCEIRA PERNA — `p_setor` NULO, e ela é a divergência do molde
>
> **`posso_gerir_contrato` responde FALSO quando o setor é nulo e o usuário tem
> setor** (`0057:542-546`). ⚠️ **Copiar isso aqui, literalmente, bloquearia o
> operador de escopo setorial de emitir QUALQUER item avulso** — todo avulso
> nasce com `setor_id` nulo (§5.3, §6.4) — **e qualquer fatura de contrato sem
> setor**, que é exatamente o que o caso 2 (b) de §11.2 exige que ele consiga.
> **Item sem setor não é item de OUTRO setor: ele não é de setor nenhum.**
>
> 🔴 **A régua, e ela é de domínio:** o centro de resultado é **opcional** — uma
> linha sem centro não pertence a um centro alheio, ela está **sem classificar**.
> Recusá-la transformaria a ausência de uma classificação em uma **proibição**,
> e a multa avulsa e o contrato sem setor ficariam **infaturáveis por todos**
> menos o escopo `tudo` — um penhasco de permissão criado por um nulo, que é a
> doutrina do nulo aparecendo na alçada.
>
> ```
> posso_no_setor(p_espaco, p_setor, p_verbo):
>   1. o vinculo esta ativo no espaco E o cargo tem p_verbo?  -- senao FALSO
>   2. p_setor IS NULL                                        -- entao VERDADEIRO
>   3. senao: as duas pernas de posso_gerir_contrato (escopo `tudo`,
>      ou p_setor entre meus_setores())
> ```
>
> ⚠️ **A perna 1 é o que impede isto de ser um buraco:** quem **não tem o verbo**
> continua recusado, com nulo e sem nulo. **O nulo dispensa a prova de SETOR,
> nunca a prova de VERBO.**
> 🔴 **E ela NÃO afrouxa a leitura (N3):** a fatura só de avulsos continua
> invisível a quem não a emitiu (dívida 205, §5.8). **Poder emitir e poder ver
> são perguntas diferentes, e só a primeira muda aqui.**
> 🔴 **A prova é o caso 3 (b) de §11.2**, na âncora nova: o operador de escopo
> setorial **emite** a fatura só de avulsos e a do contrato sem setor, **e
> continua recusado** no item de um setor que não é o dele.

⚠️ **`gerir_contratos` deixa de ser a alçada de Faturamento.** Quem gere
contratos e **não** tem `faturar` passa a **ler** o faturamento (dentro do
recorte de setor de N3) e a não emitir nada. **É a mudança de comportamento mais
visível de N1**, e é ela que a negativa do caso 3 (§11.2) prende.

### 5.10-B 🔴 A concessão aos cargos nível 1 — o Bloco J2, e por que ele existe

> 🔴 **O `editar_alheio` ficou inalcançável por OMISSÃO, não por
> impossibilidade.** A fase que o criou terminou verde e **ninguém escreveu o
> `update`**. Esta fase escreve.

```sql
--  BLOCO J2 -- A CONCESSAO. So pode viver na 0060: usar o valor do enum na
-- transacao que o criou e 55P04 (5.0).
--  RETROATIVO, e SO retroativo: espaco NOVO ja nasce com o Admin cobrindo o
-- enum inteiro, porque criar_espaco_empresa usa
-- `enum_range(null::public.permissao_cargo)` (0054:1140-1167). Quem nao recebe
-- nada sozinho sao os cargos nivel 1 que JA EXISTEM em producao.
--  `nivel = 1 and protegido` e o recorte, e ele e o mesmo da 0050: e o cargo
-- Admin, o mais forte (0044 -- MENOR = MAIS FORTE), o que a 0050 criou e
-- marcou. NAO alcanca cargo de cliente promovido a nivel 1 sem a marca --
-- conceder verbo de dinheiro a cargo que o cliente montou seria escalar
-- privilegio em silencio, que e o I3 que a 0050 documenta.
--  `||` com de-duplicacao pelo `not (permissoes @> ...)`: idempotente, e
-- reaplicar a migration nao duplica valor no array.
update public.cargos
   set permissoes = permissoes
                 || array['faturar','creditar_fatura']::public.permissao_cargo[]
 where nivel = 1
   and protegido
   and not (permissoes @> array['faturar','creditar_fatura']::public.permissao_cargo[]);
```

⚠️ **O que este bloco NÃO alcança, e está escrito para ninguém supor que
alcança:** cargos de nível 2 em diante — o gerente, o financeiro, o vendedor.
**Eles continuam dependendo de o dono marcar o checkbox na tela de cargos.**
🔴 **A diferença para o `editar_alheio` é que agora existe alguém que TEM os
verbos desde o primeiro dia** (o Admin), então a capacidade **nunca fica
inacessível** — o sintoma *"o botão sumiu para todo mundo"* não pode acontecer.
**O resíduo é a dívida 208.**

🔴 **E a prova é a asserção 14 do Bloco K:** *nenhum cargo `nivel = 1` e
`protegido` sem os dois verbos*. ⚠️ **Ela é FAIL-CLOSED e, num banco vazio,
verdadeira por vacuidade** — no PGlite não existe cargo nenhum quando a
migration roda. **Logo ela não é a prova sozinha**, e as outras duas estão
escritas onde valem: o **caso 3** do teste (um espaço criado depois **tem** os
dois verbos, provando o `enum_range`) e o **passo 4 de §11.6** (a foto de antes e
depois em produção, onde os cargos existem). **Dizer que a asserção 14 prova a
concessão seria o verde falso desta fase.**

⚠️ **E três arquivos do cliente passam a ter de mudar, ao contrário do que a
versão anterior prometia:** `VERBOS_DO_ADMIN_HOJE`
(`app/tests/migration-0050.spec.ts:86`, que compara a lista com `enum_range` e
**fica vermelho no dia em que o enum cresce** — é o guardião funcionando), os
checkboxes da tela de cargos e `permissoes.spec.ts`. **§10.1 e §11.3 foram
corrigidas.**

### 5.11-A 🔴 Bloco 0 — o pré-voo, e ele roda ANTES do Bloco A

**O problema que ele existe para resolver, e ele é de ORDEM, não de conteúdo:**
o Bloco K é o último bloco do arquivo, e **a migration é uma transação só**.
Toda instrução que aborta antes dele — e o Bloco D é a primeira candidata —
derruba a transação inteira **sem que uma única asserção tenha rodado**. Prometer
que *"a asserção 12 fala antes"* era literalmente impossível: ela fala **depois
de tudo**, e num banco sem o índice da `0058` ninguém jamais a ouviria.

**O que ele afere, e são as duas coisas que o Bloco D consome da fase anterior:**

| # | O que | Mensagem própria |
|---|---|---|
| 0.1 | `uq_contrato_cobrancas_espaco_id` **existe** em `pg_indexes` | *"o indice uq_contrato_cobrancas_espaco_id da 0058 nao existe neste banco; fk_item_cobranca abortaria com 42830"* |
| 0.2 | `contrato_cobrancas.faturada_em` **existe** em `information_schema.columns` | *"a coluna contrato_cobrancas.faturada_em da 0058 nao existe neste banco; emitir_fatura nao teria o que carimbar"* |

```sql
--  BLOCO 0 -- PRE-VOO. RODA ANTES DE QUALQUER DDL DESTA MIGRATION.
-- Nao afere o que ESTA migration fez (isso e o Bloco K): afere os DOIS
-- PRESENTES DA 0058 que o Bloco D consome. Sem ele, um banco sem o indice
-- morre no Bloco D com um 42830 CRU, que nao diz a ninguem que o problema e
-- de uma fase anterior -- e o Bloco K, sendo o ultimo, nunca chega a rodar.
do $$
declare
  c_sem_indice constant text := '...';   -- 0.1
  c_sem_coluna constant text := '...';   -- 0.2
begin
  if not exists (select 1 from pg_catalog.pg_indexes
                  where schemaname = 'public'
                    and indexname  = 'uq_contrato_cobrancas_espaco_id') then
    raise exception '%', c_sem_indice using errcode = '55000';
  end if;
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public'
                    and table_name   = 'contrato_cobrancas'
                    and column_name  = 'faturada_em') then
    raise exception '%', c_sem_coluna using errcode = '55000';
  end if;
end $$;
```

⚠️ **O pré-voo NÃO substitui a asserção 12**, e a duplicação é escolhida: o
pré-voo diz *"este banco não está pronto para receber a `0060`"* **antes de
escrever qualquer coisa**; a asserção 12 diz *"nada do que a `0060` fez derrubou
os dois presentes"* **depois de escrever tudo**. São perguntas diferentes no
mesmo par de objetos.

🔴 **E ele NÃO é uma guarda de RPC nem uma asserção do Bloco K** — não entra na
contagem de doze guardas de `emitir_fatura` (§8.2) nem na das dezessete asserções
(§5.11). É um bloco próprio, com nome próprio, na lista de blocos de §5.0.

⚠️ **Na passada vermelha ele é o ÚNICO bloco que nasce COMPLETO**, e é seguro
que seja: ele não afere nada que esta fase constrói.

### 5.11 Bloco K — auto-verificação

Molde de `0058` §5.9. **Aplicar migration não é prova** de que ela fez efeito — a
`0018` respondeu `COMMIT ok` e não mudou nada (`CLAUDE.md`).

**São DEZESSETE asserções** (eram treze; N1 trouxe a 14 e a mudança da 5, 6 e 7,
N4/N5 trouxeram a 15, e 🔴 **a auditoria de 07/09 trouxe a 16** — a que enxerga a
recursão de RLS de §5.8 — 🔴 **e a 17**, a que enxerga a trava na prévia):

| # | O que ela afere | Por que ela existe |
|---|---|---|
| 1 | as **três** tabelas novas existem e têm `relrowsecurity` ligado | sem RLS, o `grant select` expõe tudo a todo `authenticated` |
| 2 | **cada uma** tem **exatamente 1** policy, e ela é de `select` (soma **3**) | 🔴 **a contagem É a proteção**, não o grant |
| 3 | `contrato_cobrancas` continua com **exatamente 1** policy | 🔴 âncora de que esta migration **não mexeu na `0058`** — o `drop policy if exists ... ; create policy` do Bloco I está a duas linhas de distância |
| 4 | `contratos` continua com **exatamente 4** policies | a mesma âncora, uma fase atrás |
| 5 | 🔴 **`permissao_cargo` tem TREZE valores**, e `'faturar'` e `'creditar_fatura'` estão entre eles | 🔴 **inverteu de sentido com N1**: antes provava que ninguém acrescentou verbo "de carona"; agora prova que a `0059` **rodou antes** — sem ela, todo `posso_no_setor('faturar')` da `0060` morre em `22P02` e a fase inteira cai. ⚠️ **Quem reaplicar a `0055` isolada num banco com esta fase encontra o mesmo choque de contagem que a `0056` documenta** (`0056:26-34`): não é defeito, é o preço da asserção exata |
| 6 | as funções existem: as **nove** da `0058` **mais as sete** = **DEZESSEIS** | 🔴 **a conta é `9 + 7`** (🔴 **TRÊS** auxiliares — `posso_no_setor`, `fatura_emitida_por_mim` e `montar_linhas_de_fatura` — **mais quatro RPCs**), e um `count(*)` menor **aborta a própria migration**, que é o que a `0055` fez em produção. **A mensagem tem de dizer o número achado** |
| 7 | privilégios das funções: as **catorze** chamáveis (as oito da `0058` mais `posso_no_setor`, 🔴 **`fatura_emitida_por_mim`** e as quatro RPCs) com `EXECUTE` para `authenticated` e **zero** linhas para `PUBLIC`/`anon`; 🔴 **`contrato_congelado` E `montar_linhas_de_fatura` continuam sem `EXECUTE` para ninguém** | pega o `grant` esquecido e a **sobrecarga** por assinatura errada (§5.9). 🔴 **A perna de `fatura_emitida_por_mim` tem as DUAS metades e nenhuma é opcional:** sem `EXECUTE` para `authenticated`, a policy de `fatura_itens` morre em `42501` na primeira leitura; com `EXECUTE` para `PUBLIC`, ela nasce aberta. ⚠️ **A perna de `montar_linhas_de_fatura` é nova e é a que mais custa se faltar:** ela é `security definer`, monta linhas de qualquer contrato do cliente e nasceria com `EXECUTE` para `PUBLIC` como toda função |
| 8 | privilégios das tabelas, **com as duas pernas**: **âncora positiva** — `authenticated` tem `select` nas três novas **e continua tendo** `insert` em `contratos` e `select` em `pedido_parcelas`; **perna negativa** — `authenticated` **não** tem `insert`/`update`/`delete` em nenhuma das três **nem em `pedido_parcelas`** (o `alter table` de §5.6 não pode ter reaberto nada), e `anon` **não** tem `select` em nenhuma | 🔴 é ela que sustenta a armadilha 3 (§5.9): **é o grant que decide se a asserção do teste espera `42501` ou zero linhas** |
| 9 | as **oito** constraints nomeadas existem, **pelo nome**, em `pg_constraint`: `faturas_total_positivo`, 🔴 **`faturas_status_conhecido`**, `fatura_itens_pro_rata_coerente`, 🔴 **`fatura_itens_cobranca_tem_contrato`** (N5), 🔴 **`uq_fatura_itens_cobranca`**, `fatura_creditos_valor_positivo`, 🔴 **`fatura_creditos_titulo_coerente`** (N4) e 🔴 **`fatura_creditos_titulo_gravado`** (a trilha do título creditado, §5.4) | ⚠️ sem ela, um `create table if not exists` sobre uma tabela **pré-existente de dev** — o modo normal de reaplicar este arquivo — deixa a tabela **antiga** de pé e a migration passa verde sobre um schema errado. 🔴 **Com N4/N5 isso deixou de ser hipótese:** quem já tinha rodado a versão anterior desta spec tem `faturas` com `contrato_id` e `transacao_id`, e a asserção **15** é a que enxerga isso |
| 10 | 🔴 `pedido_parcelas.substituida_por_fatura_id` **existe e é `is_nullable = 'YES'`**, lida em `information_schema.columns` | **é a única prova de que o `alter table` de §5.6 rodou** — e de que ninguém a fez `not null`, o que derrubaria a migration numa tabela com linhas em produção |
| 11 | o default privileges continua como a `0055` deixou, lido em `pg_default_acl` e ⚠️ **mirando `defaclrole = 'postgres'::regrole`** | 🔴 **sem o filtro por papel a asserção passa no PGlite e ABORTA em produção**, onde existem **dois** default ACL de tabela em `public`. **Não "simplifique" este filtro** |
| 12 | 🔴 `uq_contrato_cobrancas_espaco_id` **existe** (em `pg_indexes`) **e** `contrato_cobrancas.faturada_em` **existe** | são os **dois presentes da `0058` que esta fase é a primeira a usar**, aferidos aqui **no fim** — *"nada do que a `0060` fez os derrubou"*. ⚠️ **Quem fala ANTES do `42830` é o Bloco 0, o pré-voo (§5.11-A)**, e não esta asserção: numa transação só, o que aborta no Bloco D leva o Bloco K junto e esta linha nunca roda |
| 13 | `pg_get_function_result` é **`jsonb`** nas **três**: `emitir_fatura`, `emitir_credito_de_fatura` e 🔴 **`previa_de_fatura`** | 🔴 **a prova de que os retornos compostos de §5.7 foram escritos** — um executor que "simplificasse" para `integer` deixaria toda a composição de aviso da tela sem os números, **e todo o resto desta migration passaria verde**. ⚠️ **Na prévia é pior:** um retorno escalar ali significa que ela devolve só o total, e a metade que existe para N6 — o pro rata item a item e as parcelas da D3 — **não foi escrita** |
| 14 | 🔴 **nenhum cargo `nivel = 1` e `protegido` sem `faturar` E `creditar_fatura`** (N1) | é a prova do Bloco J2. ⚠️ **Fail-closed e VACUAMENTE VERDADEIRA num banco sem cargos**, que é o caso do PGlite — por isso ela **não é a prova sozinha**: o caso 3 do teste e o passo 4 de §11.6 são as outras duas (§5.10-B) |
| 15 | 🔴 **`faturas` NÃO tem as colunas `contrato_id`, `setor_id`, `transacao_id` nem `vencimento`**, e **tem** `cliente_id`, `primeiro_vencimento` e 🔴 **`emitida_do_contrato_id`** (§5.2); **`fatura_itens` TEM `contrato_id`, `setor_id`, `vencimento` e `transacao_id`**; 🔴 **e `fatura_creditos` TEM `titulo_vencimento`, `titulo_setor_id` e `titulo_valor_antes`** (§5.4) — tudo lido em `information_schema.columns` | 🔴 **é a única asserção que enxerga um banco de dev com o schema da versão ANTERIOR desta spec.** `create table if not exists` não recria nada, e **todas as outras dezesseis passam verdes** sobre uma `faturas` com `contrato_id` — enquanto `emitir_fatura` grava numa coluna que não existe mais e a fase morre em `42703` na primeira emissão. ⚠️ **A perna de `emitida_do_contrato_id` é a mesma armadilha um degrau adiante:** quem já rodou a versão de 06/09 tem a tabela **sem** ela, e a seção 6 da ficha volta a perder a fatura só de avulsos |
| 🔴 **16** | 🔴 **NENHUMA policy de `fatura_itens` NOMEIA `public.faturas` nem `public.fatura_creditos`** — lida em `pg_policy` com `pg_get_expr(polqual, polrelid)` e ⚠️ **regex de PALAVRA INTEIRA** (`~ '\mfaturas\M'`), **nunca `like '%fatura%'`: `fatura_id` e `fatura_emitida_por_mim` estão no predicado e dariam falso positivo**, deixando a asserção vermelha sobre a policy CERTA. **Mais a âncora positiva na mesma asserção: o predicado NOMEIA `fatura_emitida_por_mim`** | 🔴 **é a asserção que a versão de 06/09 não tinha, e é por isso que a recursão passou.** `fatura_itens` é o **fim** da cadeia de §5.8: `fatura_creditos → faturas → fatura_itens → (nada)`. Qualquer referência de volta fecha o ciclo e produz `42P17` em **runtime**, onde nenhum `create policy` reclama — a migration aplica **verde** e toda leitura de faturamento morre depois. ⚠️ **A prosa da armadilha já existia em §5.8 e não impediu o defeito; esta linha aborta a migration.** 🔴 **A âncora positiva não é enfeite:** sem ela, apagar a quarta perna inteira (e com ela a visibilidade de quem emitiu) também passaria verde |
| 🔴 **17** | 🔴 **O corpo de `montar_linhas_de_fatura` NÃO contém `for update`**, lido em `pg_get_functiondef(...)::text` com regex de palavra inteira e **insensível a maiúsculas** (`!~* '\mfor\s+update\M'`); **mais a âncora positiva na mesma asserção: o corpo de `emitir_fatura` CONTÉM `for update`** | 🔴 **é a prova de que a prévia não trava a linha do cliente** (§8.6) e de que a emissão trava (passo 0, §8.3). Sem ela, devolver o `for update` para dentro da guarda 2 compartilhada — que é onde ele estava até 07/09 — passa **verde em toda a suíte**: nenhum teste de PGlite enxerga contenção, porque ele roda numa conexão só e um lock que ninguém disputa nunca espera. **O sintoma só aparece em produção, com dois operadores na mesma tela.** 🔴 **A âncora positiva não é enfeite:** sem ela, apagar o passo 0 e ficar **sem trava nenhuma** também passaria verde, e aí duas emissões simultâneas do mesmo cliente correriam lado a lado |

> ### 🔴 A regra da passada vermelha, e ela vale para ESTE bloco
>
> `docs/HARNESS.md:165-181`. **A migration roda como UMA transação**: uma
> asserção que falha dá `raise exception` → **rollback de tudo**. Nenhuma tabela
> é criada, o helper que monta o banco de teste estoura, e **todos** os casos
> ficam vermelhos pelo mesmo motivo — apagando exatamente o sinal que a passada
> vermelha existe para colher.
>
> **Na passada incompleta, o Bloco K afere SÓ o que existe naquele momento**, e
> é completado no passe seguinte, junto com as guardas. *"O bloco vai reclamar
> nesta passada"* **não** é instrução aceitável: reclamar, para ele, é derrubar a
> migration inteira. ⚠️ **Este defeito já apareceu duas vezes, em fases
> diferentes (04 e 05/09)**; na segunda, só a auditoria externa pegou.

### 5.12 O rollback — `0060_down.sql`, e o `0059_down.sql` que NÃO desfaz nada

Molde de `0058_down.sql`. **Ele não é uma migration**, e a ordem importa:

```
1. drop function public.previa_de_fatura(uuid, uuid[], jsonb, date);
2. drop function public.emitir_credito_de_fatura(uuid, uuid, numeric, text);
3. drop function public.cancelar_fatura(uuid, text);
4. drop function public.emitir_fatura(uuid, uuid, uuid[], jsonb, date, text, uuid);
5. drop function public.montar_linhas_de_fatura(uuid, uuid[], jsonb, date);
6. drop function public.posso_no_setor(uuid, uuid, public.permissao_cargo);
7. alter table public.pedido_parcelas drop column if exists substituida_por_fatura_id;
8. drop table public.fatura_creditos;
9. drop table public.fatura_itens;      -- FK restrict para contrato_cobrancas e contratos
10. drop table public.faturas;
--  A AUXILIAR DA POLICY VEM DEPOIS DAS TABELAS, e a ordem e obrigatoria:
-- fatura_itens_select DEPENDE dela (5.8), e o Postgres recusa o `drop
-- function` enquanto a policy existir. Derrubada a tabela, a policy vai junto.
11. drop function public.fatura_emitida_por_mim(uuid, uuid);
--  E o `update` do Bloco J2 NAO SE DESFAZ AQUI: tirar os verbos do cargo
-- nivel 1 exigiria saber quem os tinha ANTES, e ninguem guardou. O arquivo
-- diz isso no cabecalho.
```

🔴 **`0059_down.sql` existe e não desfaz nada, e o arquivo tem de dizer por
quê:** **o Postgres não remove valor de enum.** Não há `alter type ... drop
value`; a única saída seria recriar o tipo, e ele é referenciado por
`cargos.permissoes` e por toda policy do repo. **Um rollback desta fase deixa
`faturar` e `creditar_fatura` no enum para sempre** — inertes, sem função que os
leia. ⚠️ **Reaplicar a `0060` depois disso funciona**, porque a `0059` é
`add value if not exists`.

🔴 **O passo 7 — o `drop column` de `pedido_parcelas` — vem ANTES dos
`drop table`** (⚠️ **a versão anterior desta seção o chamava de "passo 4", e a
numeração do script nunca casou com a prosa**) — a coluna tem FK para `faturas`,
e derrubar a tabela primeiro bate na constraint. ⚠️ **E o passo 7 destrói dado**:
a informação de que uma parcela foi substituída por fatura **não volta**. Um
rollback desta fase é irreversível deste lado, e o arquivo diz isso no cabeçalho.

⚠️ **`0057_down.sql` e `0058_down.sql` ficam DESATUALIZADOS** no instante em que
esta fase aplicar: os dois derrubam tabelas que agora têm FK vinda de cá
(`fatura_itens` → `contrato_cobrancas` e → `contratos`). **Ou a `0060`
os atualiza, ou eles passam a mentir** — a escolha desta spec é **atualizar os
dois**, acrescentando os três `drop table` desta fase no topo de cada um, com um
comentário dizendo por quê. **Rollback não é migration**, então isso não toca em
nada aplicado em produção.

---

## 6. `10.1` identificação do evento e `10.2` apuração do período

### 6.1 🔴 O que dispara uma fatura: nada, sozinho

**Faturar é ATO MANUAL DO GESTOR, sempre.** Não há emissão automática, não há
job noturno, não há "no dia 1 de cada mês".

**Por quê, e não é preferência:** este sistema **não tem agendador**. É a mesma
ausência que já produziu as dívidas 145, 146, 167 e 180 — a última delas
literalmente sobre um aditivo com vigência futura que tem efeito **hoje** porque
não há quem o acorde depois. Fingir automação com um gatilho de leitura seria a
quinta cópia do mesmo defeito, agora emitindo documento.

⚠️ **O custo aceito:** ninguém é lembrado de faturar. Quem esquece, esquece — a
única defesa é a aba de apuração (§6.3), que mostra o que está vencido e não
faturado **assim que alguém abre**. **Dívida 192.**

### 6.2 As duas portas de emissão, e o que cada uma resolve

| Porta | Microprocesso | Onde | O que o gestor faz |
|---|---|---|---|
| **A ficha do contrato**, seção 6 | `10.1` | `FichaDoContrato.tsx`, seção nova | Vê o plano com as cobranças **faturáveis** marcadas, seleciona **zero ou mais**, acrescenta avulsos e emite — 🔴 **zero cobranças é a fatura só de avulsos** (§6.4, §10.3). ⚠️ **A fatura que sai daí é do CLIENTE do contrato** (N5): ela pode ser aberta ali e sair com um item só. 🔴 **E ela grava `faturas.emitida_do_contrato_id`** (§5.2) — é por isso que a fatura só de avulsos **volta a aparecer nesta ficha** (§10.3) |
| **A aba Faturamento** | `10.2` | `/empresa/faturamento` (§10.2) | Vê **todas** as cobranças faturáveis do espaço num intervalo de vencimento, 🔴 **agrupadas por CLIENTE** (N5), e emite **uma fatura por cliente** — consolidando os contratos dele |

🔴 **A aba não é conveniência: `10.2` é "apuração do PERÍODO", e período
atravessa contratos.** Uma tela que só faturasse um contrato por vez faria o
gestor abrir trinta fichas no dia 1º. **É por isso que esta fase paga uma aba
nova**, com o custo de nav que §10.1 detalha.

🔴 **E com N5 o agrupamento mudou de eixo, o que muda a tela e o número de
faturas.** Antes: um cliente com três contratos gerava **três** faturas no mesmo
dia. Agora: **uma**, com os itens dos três. ⚠️ **O agrupamento por cliente NÃO é
uma soma cega:** o grupo mostra as cobranças **por contrato** dentro dele, com o
setor de cada uma, porque é o setor que decide se o gestor pode emitir (§8.2,
guarda 4). **Um grupo em que qualquer setor esteja fora do alcance vem com o
botão de emitir desabilitado e o motivo escrito** — não com os itens
silenciosamente escondidos, que faria o total do grupo mentir.

### 6.3 A consulta de `10.2`, e ela não custa índice nenhum

```
contrato_cobrancas
  where espaco_id = <o espaco>
    and cancelada_em is null
    and faturada_em  is null
    and vencimento between <de> and <ate>
  order by vencimento
```

🔴 **`idx_contrato_cobrancas_vencimento` (`0058:250-256`) serve esta consulta
por inteiro** — ele é `(espaco_id, vencimento)` **parcial em `cancelada_em is
null`**, e nasceu com o rótulo *"a leitura de Faturamento (`10.2`)"*. **Esta
fase é a primeira leitora, e não cria índice nenhum para isto.**

⚠️ **`faturada_em is null` fica fora do índice e é filtrada depois**: no
intervalo de um mês, o número de cobranças é da ordem de dezenas, e um segundo
predicado no `where` parcial custaria mais manutenção do que a filtragem evita.
**É o mesmo raciocínio de `0058:269-272`** — o índice que **não** se cria porque
a leitura não o paga —, **do lado de cá.**

### 6.4 🔴 O evento avulso (`10.1`) — o que não está no plano

Nem tudo que se cobra estava previsto: **multa, hora extra, implantação, taxa de
setup, reembolso de despesa**. O plano da `0058` não os tem e não deveria tê-los
— ele é a régua da recorrência.

**A forma:** `fatura_itens` com `cobranca_id` **nulo**, `contrato_id` **nulo**,
`setor_id` **nulo**, `descricao` livre e obrigatória, `valor` do gestor e
🔴 **`vencimento` próprio** (N4) — o do elemento do jsonb, ou `p_vencimento` se
ele omitir. Entram por `p_itens_avulsos jsonb`:

```json
[{ "descricao": "Multa contratual", "valor": 500.00, "vencimento": "2026-10-10" }]
```

⚠️ **`vencimento` é a chave NOVA do payload**, e é ela que decide em qual título
o avulso cai. **Omitir é legítimo** (cai no `p_vencimento`); **escrever lixo
não** — é a sexta mensagem da guarda 9 (§8.2).

🔴 **Uma fatura pode ser SÓ de avulsos** (zero cobranças) — é o caso da multa
isolada. E **pode misturar** os dois, que é o caso do mês com hora extra.

⚠️ **E a porta dela é a ficha do contrato** (§10.3): o botão *"Emitir fatura"*
**não** exige cobrança faturável, senão a multa isolada — que costuma chegar
quando o plano já foi todo faturado — não teria por onde sair. **O banco permite,
a tela abre: as duas metades concordam.**

⚠️ **O teto é 20 itens avulsos por fatura** (guarda 9, §8.2). Não é limite de
domínio: é limite de **payload** e de erro de digitação em massa. **Dívida 193.**

⚠️ **O avulso NÃO carimba nada** — ele não tem cobrança para carimbar, não entra
na apuração de §6.3 e não impede nada. **É a linha mais simples do sistema, e é
por isso que ela é a mais fácil de usar errado**: nada impede o gestor de digitar
à mão uma mensalidade que o plano já tem. **Dívida 194**, e a defesa é a tela
(§10.4) mostrar as cobranças faturáveis **ao lado** do campo de avulso.

---

## 7. `10.3` Reajuste e pro rata

### 7.1 🔴 Reajuste — DECISÃO FECHADA DA FASE ANTERIOR, não se reabre

**A fatura usa o valor em vigor derivado dos aditivos ativos.** Concretamente:
**`contratos.valor_periodo`**, que `registrar_aditivo_de_contrato` (`0058`,
bloco D) **já mantém** — reajuste e alteração de valor escrevem nela no ato.

🔴 **Esta fase NÃO calcula reajuste, NÃO lê `contrato_aditivos.percentual` e NÃO
soma percentuais.** É a decisão B14/D4 da fase anterior (*"o reajuste é
calculado no servidor, e o cliente não duplica a regra"*), e **não é para
"consertar"**.

**Quem usa `valor_periodo`, e quem não usa:**

| Origem do item | Valor de partida | Por quê |
|---|---|---|
| item **de cobrança** (`cobranca_id` não nulo) | 🔴 **`contrato_cobrancas.valor`** — o **snapshot** | B1: o plano é o combinado no ato da geração. **A fatura cobra o plano, não o contrato de hoje** |
| item **avulso** | **`contratos.valor_periodo`** apenas como **sugestão na tela**; o valor gravado é o que o gestor digitou | o avulso não é mensalidade |
| **base do pro rata** | 🔴 **`contrato_cobrancas.valor` da própria cobrança** | proporcionalizar o valor de hoje sobre uma competência planejada com outro valor produziria um terceiro número, que não é nem um nem outro |

🔴 **A divergência entre o plano e o valor em vigor é REAL e é a dívida 171**
(*o aditivo não regenera o plano*). Quando ela existir — `contrato_cobrancas.valor
<> contratos.valor_periodo` —, **o diálogo de emissão AVISA e não conserta**:

> *"Esta cobrança foi planejada por R$ 5.000,00 e o valor em vigor do contrato é
> R$ 5.500,00. A fatura sairá com R$ 5.000,00. Para cobrar o valor novo, gere o
> plano de novo antes de faturar."*

⚠️ **A frase manda para a remediação que já existe** (regerar plano, `0058`
§7.5), e **não** oferece um campo de correção — um campo ali reescreveria o
combinado na hora da cobrança, que é a porta que `contrato_cobrancas` ser
**selada** existe para fechar.

### 7.2 🔴 Pro rata — a regra, em uma linha e sem ambiguidade

**Dias corridos sobre os dias reais do PERÍODO DA COBRANÇA.**

> 🔴 **A conta é POR ITEM, e cada item olha o SEU PRÓPRIO contrato (N5).** Onde
> se lê `contrato` abaixo, leia **o contrato do item** — `fatura_itens.contrato_id`
> —, nunca *"o contrato da fatura"*, que não existe mais. **A conta já estava
> escrita assim** (ela sempre partiu de `cobranca.valor` e da periodicidade
> daquele contrato); o que N5 muda é que **duas linhas da mesma fatura podem ter
> periodicidades, vigências e datas de fim diferentes** — uma mensal e uma
> trimestral, uma vigente e uma encerrada. ⚠️ **Logo `passo`, `dias_base` e
> `dias` são variáveis DO LAÇO de §8.3 passo 2, e não valores calculados uma vez
> antes dele.** Quem os içar para fora do laço "porque é o mesmo contrato" cobra
> a periodicidade de um item em cima do outro.

```
--  O PERIODO DA COBRANCA, e ele NEM SEMPRE E UM MES (ver abaixo).
passo        = case contrato.periodicidade
                 when 'mensal' then 1 when 'trimestral' then 3
                 when 'semestral' then 6 when 'anual' then 12
                 when 'unica' then 1 end               -- meses
inicio_per   = competencia                             -- sempre dia 1 (B2 da 0058)
fim_per      = (competencia + passo * interval '1 month' - interval '1 day')::date
dias_base    = (fim_per - inicio_per) + 1              -- 28..31, 89..92, 181..184, 365/366

inicio_efet  = greatest(inicio_per, contrato.data_inicio, contrato.vigente_desde)
fim_efet     = least(fim_per, contrato.data_fim, contrato.encerrado_em)
dias         = (fim_efet - inicio_efet) + 1            -- INCLUSIVO nas duas pontas
valor        = round(cobranca.valor * dias / dias_base, 2)
```

🔴 **As três datas entram SOLTAS no `least`, e NÃO há `coalesce` nenhum ali — pôr
um de volta é defeito de dinheiro, não estilo.** `least` e `greatest` no Postgres
**ignoram nulo** (ao contrário dos operadores de comparação, onde `null` contamina
tudo): `least(a, null)` devolve `a`. É exatamente o que se quer — **data ausente
não encurta nem estica período**. E `fim_per`/`inicio_per` **nunca** são nulos,
logo nenhuma das duas expressões pode devolver `NULL` inteira.

⚠️ **O `coalesce(encerrado_em, data_fim, fim_per)` que esteve aqui COBRAVA A
MAIS, e a conta está escrita para ninguém o restaurar.** `coalesce` devolve o
**primeiro não-nulo** e **descarta `data_fim`** sempre que `encerrado_em` estiver
preenchido — que é o caso normal, porque encerrar é ato manual e costuma ser
registrado **depois** do fim pactuado. Contrato que termina em **15/06** e é
encerrado no sistema em **01/07** dava `least('2026-06-30','2026-07-01')` =
**30/06** e cobrava a competência **inteira** — 30 dias no lugar de 15, com meio
mês cobrado **depois do fim do contrato**. Com as três soltas vence a **MENOR das
que existem**, que é o fato: o contrato acabou no primeiro dos dois, qualquer que
tenha sido.

⚠️ **`inicio_efet` NÃO tem o defeito espelhado** — ele já entra com as três datas
soltas no `greatest`, pelo mesmo motivo: `vigente_desde` nulo não deve empurrar o
início para frente. **Os dois lados obedecem à mesma doutrina do nulo, e nenhum
dos dois recebe `coalesce`.**

🔴 **E o histórico, porque ele é a lição:** esta fórmula **nasceu no conserto do
achado 6 da primeira auditoria** e trouxe o defeito junto. **Conserto em documento
longo produz defeito na vizinhança** — quem consertar qualquer linha desta seção
relê as duas ao lado antes de fechar.

🔴 **`dias_base` é o do PERÍODO, e não o do mês da competência — e isso é o
conserto de um defeito de dinheiro, não estilo.** `contrato_cobrancas` aceita
`periodicidade in ('unica','mensal','trimestral','semestral','anual')`
(`0057:154`), e `gerar_plano_de_cobranca` anda a competência de **1, 3, 6 ou 12
meses** por linha (`0058:599-605`). ⚠️ **Numa cobrança trimestral, uma linha vale
TRÊS meses de serviço**: com `dias_base` de um mês só, um contrato encerrado no
meio do trimestre cobraria o valor **trimestral** proporcionalizado sobre 30
dias — **até três vezes o devido**, com o `fim_efet` truncado no fim do primeiro
mês por cima. **A régua tem de medir o mesmo período que o valor da cobrança
cobre.**

⚠️ **`'unica'` usa passo 1 por convenção**, e é inofensivo: `gerar_plano_de_cobranca`
recusa gerar plano para periodicidade `'unica'` (`0058:556`), logo **não existe
`contrato_cobrancas` com ela** — a perna está ali para o `case` não devolver
`null` e propagar `NULL` pela conta inteira, que é a lição literal de
`0058:606-614`.

🔴 **E os dias são REAIS, não 30.** A convenção comercial "mês de 30 dias" existe
e foi **descartada**: ela faz um contrato encerrado em 31/01 cobrar 31/30 =
**103%** do mês. Dias reais do período nunca passam de 100%.

🔴 **Inclusivo nas duas pontas** (`+ 1`). Um contrato que vigora **só no dia 15**
cobra **um** dia, não zero. Sem o `+ 1`, o caso de um dia vira gratuito e ninguém
descobre — é o `<` × `<=` que B4 da `0058` matou, na mesma família.

⚠️ **`round(..., 2)` em `numeric`, nunca `float8`.** O Postgres tem aritmética
exata; o cliente é que precisa de centavos inteiros (`Math.round(v * 100)`,
§10.4). **Um `::float8` no meio desta conta é a única forma de esta fase
divergir de si mesma em um centavo.**

🔴 **E quando `dias <= 0`, NÃO há fatura — a conta nem chega a ser usada.** É o
caso do **aditivo de prazo que encurtou o contrato para antes da competência**
(dívida 171): `fim_efet < inicio_efet`, e a subtração dá zero ou negativo. ⚠️ **O
item NÃO é gravado com `dias` zerado, nem "arredondado para 1"** — a competência
inteira ficou fora da vigência, e faturá-la seria cobrar serviço que ninguém
prestou. **Quem barra é a sexta perna da guarda 10 (§8.2), com `22023` e frase
própria**; a constraint `fatura_itens_pro_rata_faixa` (§5.3) é a **rede**, e uma
`23514` crua na tela seria a porta fazendo o trabalho da rede.

⚠️ **Quando `dias = dias_base`, NÃO há pro rata** — `pro_rata_dias` fica **nulo**
e `valor = valor_integral`. Gravar `30/30` seria dizer que houve
proporcionalidade onde não houve, e a tela exibiria um selo para todo mundo.

### 7.3 🔴 O que acontece com a cobrança já gerada pelo plano

**Nada. Ela é carimbada `faturada_em` e NUNCA é reescrita.**

Este é o ponto em que a fase mais poderia errar, e a resposta vem de duas
decisões que já existem:

1. **`contrato_cobrancas` é SELADA** (`0058`, §5.7) — nem a aplicação escreve
   nela fora das RPCs daquela fase, e nenhuma RPC desta fase muda `valor`;
2. **B1: o valor da cobrança é SNAPSHOT** — *"um plano que muda sozinho não é
   plano"*.

**Logo, numa competência proporcional, a fatura cobra MENOS que a cobrança
previa, e as duas linhas continuam existindo com números diferentes.** A
diferença **não some e não vira mistério**: ela vive em
`fatura_itens.valor_integral` **menos** `fatura_itens.valor`, com
`pro_rata_dias/pro_rata_dias_base` dizendo por quê — e a ficha mostra
*"proporcional: 12 de 30 dias"*.

🔴 **O saldo NÃO vira crédito automático, NÃO vira outra cobrança e NÃO é
"perdido".** Ele nunca foi devido: o serviço não foi prestado naqueles dias. **Um
crédito automático aqui inventaria um documento fiscal para uma diferença que não
é devolução** — e é exatamente a confusão que §9 existe para não fazer.

### 7.4 Quando o pro rata dispara — e ele é automático

**Automático, calculado no servidor**, sempre que a competência do item estiver
**parcialmente coberta** pela vigência: `data_inicio`/`vigente_desde` no meio do
mês, ou `data_fim`/`encerrado_em` no meio do mês.

🔴 **Não há interruptor na tela.** Duplicar a regra num campo de UI é o que B14
proíbe, e um pro rata opcional produziria duas faturas diferentes para o mesmo
mês dependendo de quem clicou.

🔴 **E HÁ prévia do valor proporcional antes de gravar — é N6, e ela resolve a
dívida 195.** `previa_de_fatura` (§8.6) devolve o pro rata **item a item, com os
dias e a base**, calculado pela **mesma função** que a emissão usa. **O custo que
a versão anterior aceitava — *"o gestor vê o valor cheio no diálogo e o
proporcional depois"* — deixou de ser aceito**, e o motivo é o mesmo que vale
para a D3: **conta de dinheiro não se confirma às cegas**.

⚠️ **O que a prévia NÃO é: um interruptor.** Ela mostra; ela não deixa escolher
outro valor. O pro rata continua automático e continua sem campo de UI — é B14, e
N6 não o reabre. ⚠️ **E ela não reserva nada** (dívida 207): entre a prévia e a
emissão alguém pode faturar a mesma cobrança, e quem fecha essa janela é a guarda
10 mais o `get diagnostics` do passo 6 (§8.3), com `40001`.

---

## 8. `10.4` Emissão da fatura — `emitir_fatura`

### 8.1 Assinatura

```sql
create or replace function public.emitir_fatura(
  p_cliente uuid, p_conta uuid, p_cobrancas uuid[], p_itens_avulsos jsonb,
  p_vencimento date, p_observacao text, p_contrato_origem uuid)
returns jsonb  --  {numero, titulos, parcelas_neutralizadas, parcelas_mantidas, pro_rata}
language plpgsql
security definer
set search_path = ''
as $$ ... $$;
```

🔴 **O primeiro parâmetro é `p_cliente`, e não `p_contrato` (N5).** A fatura é do
cliente; os contratos vêm **das cobranças**, uma por item. ⚠️ **A troca é
silenciosa no PostgREST se alguém errar o nome da chave no `rpc()`** — o
parâmetro some, entra `null`, e a guarda 2 recusa com `P0002` dizendo *"cliente
não encontrado"* em vez de *"você chamou errado"*. **É a única forma de esta
mudança aparecer em runtime, e ela aparece cedo.**

🔴 **`p_conta` é obrigatório e não tem default**, porque `contratos` **não tem
`conta_id`** — só `pedidos` tem (`0054`). O título a receber precisa de conta, e
adivinhá-la ("a primeira conta do espaço") é o defeito que `0054:686-692`
descreve para `setor_id` e recusa pelo mesmo motivo. ⚠️ **A tela lembra a última
conta usada; o banco exige sempre.** **Dívida 196:** um `contratos.conta_id`
resolveria isso e é uma migration futura.
🔴 **E com N4 `p_conta` vale para TODOS os títulos da fatura**: uma conta por
emissão, não uma por vencimento. **Títulos de vencimentos diferentes na mesma
conta é o comportamento certo** — é a conta em que o cliente paga —, e um
`p_contas uuid[]` seria parâmetro que ninguém pediu.

🔴 **`p_contrato_origem` é o SÉTIMO parâmetro, e ele é NULÁVEL — o nulo é a porta
B.** Ele grava `faturas.emitida_do_contrato_id` (§5.2) e **não decide mais
nada**: nem alçada, nem pro rata, nem D3, que continuam saindo do
`fatura_itens.contrato_id` de cada linha (N5). ⚠️ **A aba Faturamento (§10.2)
manda `null`; a ficha do contrato (§10.3) manda o contrato dela.** 🔴 **Sem ele,
a fatura só de avulsos emitida na ficha não tem como voltar a ela** — era a
promessa quebrada de §6.4/§10.3, e o conserto é este.
⚠️ **Ele é validado pela guarda 12** (§8.2): trilha que aponta para o contrato de
outro cliente é trilha que mente, e a spec inteira recusa isso.

🔴 **`p_vencimento` continua obrigatório, e MUDOU DE PAPEL (N4).** Ele não é mais
*"o vencimento da fatura"*: é o **vencimento dos itens que não têm um**, isto é,
dos avulsos que omitirem a chave. **Item de cobrança nunca o usa** — ele traz o
vencimento do plano. ⚠️ **Quem "simplificar" fazendo todos os itens usarem
`p_vencimento` volta a ter um título só e apaga N4 sem erro nenhum**, e é o caso
9 do teste que enxerga isso.

### 8.2 As guardas, na ordem exata

| # | Guarda | Erro | Onde ela vive |
|---|---|---|---|
| 1 | `auth.uid()` nulo | `28000` | compartilhada |
| 2 | 🔴 **a linha do CLIENTE** (N5) existe e é do espaço — 🔴 **leitura pura, SEM `for update`** | `P0002` | compartilhada |
| 3 | vínculo **ativo** no espaço da linha | `42501` | compartilhada |
| 4 | 🔴 **`posso_no_setor(v_espaco, s, 'faturar')` para CADA setor distinto dos itens** (N1 + N5) — inclusive o **nulo** dos avulsos, que §5.10 resolve na terceira perna | `42501`, **com o setor nomeado** | compartilhada |
| 5 | 🔴 **CADA contrato envolvido** tem de estar `'vigente'` E ter vigorado (`v_ja_vigorou`), OU estar `'encerrado'` | `42501` | compartilhada |
| **6** | `p_conta` **nula**, ou de outro espaço, ou inexistente | `22023` | 🔴 **SÓ `emitir_fatura`** |
| 7 | `p_vencimento` **nula** | `22023` | compartilhada |
| 8 | **nenhuma linha**: `p_cobrancas` nulo/vazio **e** `p_itens_avulsos` nulo/vazio | `22023` | compartilhada |
| 9 | ⚠️ **quando `p_itens_avulsos` NÃO é nulo**: **não é array** · elemento sem `descricao` não-vazia · elemento com `valor` **nulo ou não numérico** · elemento com `valor` **negativo** · 🔴 **elemento com `vencimento` presente que NÃO é data** (N4) · **mais de 20** elementos | `22023`, **uma mensagem por caso** (**seis**) | compartilhada |
| 10 | 🔴 **`p_cobrancas` tem UUID REPETIDO** (`array_length(p_cobrancas, 1) <> (select count(distinct x) from unnest(p_cobrancas) x)`) · e, por cobrança: **não existe** · 🔴 **é de um contrato que NÃO é de `p_cliente`** (N5) · está **cancelada** · 🔴 **já está faturada** · 🔴 **a competência ficou INTEIRAMENTE FORA da vigência** (`dias <= 0` pela conta de §7.2) | `22023`, **uma mensagem por caso** (**seis**) | compartilhada |
| 11 | o **total** calculado é `<= 0` | `22023` | compartilhada |
| **12** | 🔴 **`p_contrato_origem` não nulo que NÃO é contrato de `p_cliente`** (ou é de outro espaço, ou não existe) | `22023`, mensagem própria | 🔴 **SÓ `emitir_fatura`** |

> ### 🔴 DOZE guardas em `emitir_fatura`, DEZ na prévia — e a divisão é de domínio
>
> ⚠️ **A versão de 06/09 mandava as ONZE para `montar_linhas_de_fatura`, e isso
> NÃO COMPILA:** a guarda 6 valida **`p_conta`**, e nem
> `montar_linhas_de_fatura` nem `previa_de_fatura` recebem esse parâmetro —
> `42703` na compilação da função, e a migration inteira aborta. **Estava escrito
> em três seções.**
>
> 🔴 **O conserto NÃO é dar `p_conta` à prévia**, e a razão é do negócio:
> **`p_conta` é a conta bancária do TÍTULO**, e a prévia **não cria título
> nenhum** — ela diz quais títulos *nasceriam* e em que datas (§8.6). Passar uma
> conta a uma função que não a usa é parâmetro inerte, e parâmetro inerte é o
> próximo a ser usado errado (é a mesma frase que §10.4 usa para tirar o `hoje`
> de `podeAnularFatura`). **A guarda 6 simplesmente NÃO pertence ao conjunto
> compartilhado — nunca pertenceu.** O mesmo vale para a **12**: a origem é
> trilha do documento **gravado**, e a prévia não grava documento.
>
> | Função | Guardas | Mensagens de `22023` |
> |---|---|---|
> | 🔴 **`montar_linhas_de_fatura`** — o conjunto **compartilhado** | **DEZ**: 1–5, 7–11 | **QUINZE** |
> | 🔴 **`previa_de_fatura`** | **as mesmas DEZ**, e nenhuma a mais | **QUINZE** |
> | 🔴 **`emitir_fatura`** | **DOZE**: as dez compartilhadas **mais a 6 e a 12**, que são dela | **DEZOITO** |
>
> ⚠️ **Nenhuma das dez compartilhadas é repetida em `emitir_fatura`:** repetir
> seria a regra em dois lugares, que é o defeito que N6 existe para não cometer.
> **A 6 e a 12 não são repetição — elas não existem do outro lado.**
> 🔴 **A NUMERAÇÃO DESTA TABELA É DE LEITURA, e a 6 e a 12 não rodam na posição
> do número:** `emitir_fatura` chama a auxiliar (que roda as dez, na ordem
> escrita), e **só depois** avalia a 6 e a 12 — **antes de numerar, de inserir e
> de tocar em qualquer coisa**. ⚠️ **`v_espaco` sai das próprias linhas
> devolvidas** (elas carregam `espaco_id`, §8.3-A): a 6 e a 12 não reabrem a
> guarda 2 para descobrir o espaço, e por isso elas não leem o cliente de novo.

> ### 🔴 A TRAVA saiu da guarda 2 — quem grava trava, quem só lê não
>
> ⚠️ **A versão anterior punha `for update` DENTRO da guarda 2, e a guarda 2 é
> compartilhada** — logo a prévia travava a linha do cliente. **A prévia é
> disparada pela interface a cada abertura do diálogo de emissão e a cada
> mudança da seleção** (§8.6, §10.5): um lock pessimista ali enfileiraria toda
> emissão concorrente daquele cliente, todo recálculo de outro operador e **até
> a edição cadastral do cliente**, enquanto §8.6 promete em letra que ela *"não
> trava linha nenhuma"*.
> **Duas seções diziam coisas opostas sobre o mesmo `select`.**
>
> 🔴 **O conserto é de domínio, e é a régua da 6 e da 12 outra vez: a trava
> pertence a quem ESCREVE.** A prévia **não grava nada**, então não tem o que
> proteger de escrita concorrente; `emitir_fatura` grava, e precisa.
>
> | O que | Onde vive |
> |---|---|
> | 🔴 **a verificação de EXISTÊNCIA do cliente** (`P0002`) e o `espaco_id` que sai dela | **guarda 2, compartilhada** — a prévia continua recusando cliente inexistente, e é dessa linha que sai o espaço da guarda 3 |
> | 🔴 **o `for update` sobre aquela mesma linha** | **SÓ `emitir_fatura`**, no **passo 0** de §8.3, **antes** de chamar a auxiliar |
>
> ⚠️ **Sai a TRAVA, fica a CHECAGEM** — quem "simplificar" tirando a guarda 2
> inteira da prévia deixa `previa_de_fatura` sem saber o espaço e a guarda 3 sem
> âncora, e um cliente inexistente passaria a devolver prévia vazia em vez de
> `P0002`. 🔴 **E o passo 0 NÃO é guarda nova:** ele não valida nada e não tem
> mensagem própria — as contagens continuam **DEZ / DEZ / DOZE** e
> **QUINZE / QUINZE / DEZOITO**. A prova de que ninguém devolveu o `for update`
> para o lado compartilhado é a **asserção 17** do Bloco K (§5.11).

> ### 🔴 A guarda 4 é a alçada de N5, e a ORDEM dela tem um porém honesto
>
> **Ela só pode ser avaliada depois que as linhas existem**, porque é a linha que
> conhece o setor. ⚠️ **Logo ela roda DEPOIS da montagem — e antes de qualquer
> `return` e de qualquer `insert`.** Nada é devolvido, nada é gravado e nada
> vaza antes dela: a montagem acontece **dentro** da função, em memória.
> **É a mesma ordem nas duas RPCs, porque é a mesma função.**
>
> **A mensagem nomeia o setor:** *"esta fatura tem itens do setor «Serviços», que
> está fora do seu alcance — peça a quem responde por ele, ou emita duas
> faturas."* 🔴 **E a recusa é INTEIRA:** não existe emitir os itens que dão e
> descartar os outros. Descartar em silêncio produziria uma fatura que cobra
> menos do que a tela mostrou.

🔴 **A guarda 5 é o quinto consumidor de `v_ja_vigorou`** (§2.1) — **e agora ela
roda uma vez por contrato distinto dos itens** (N5). A lista de status é
**deliberadamente curta**:

- **`'vigente'` sem ter vigorado** (`vigente_desde` no futuro) → **recusa**.
  Faturar antes de o contrato valer é cobrar por serviço que ainda não começou —
  é o mesmo fundamento de B10 que a `0058` já estendeu para o aditivo;
- **`'encerrado'`** → **aceita**, e isso não é frouxidão: o encerramento cancela
  as cobranças **futuras** e **preserva as vencidas** (§4.1 da `0058`), e são
  exatamente essas que ainda precisam virar fatura;
- 🔴 **`'cancelado'`** → **recusa**. Contrato que nunca vigorou não prestou
  serviço, *"logo nada é devido"* — é a norma de reconhecimento de receita que a
  pesquisa de 06/09 trouxe, e faturar aqui a desfaria;
- **`'rascunho'`, `'em_analise'`, `'aprovado'`** → **recusa**. O combinado ainda
  muda.

⚠️ **E a recusa da guarda 5 também é INTEIRA, pelo mesmo motivo da 4:** uma
fatura com cobranças de dois contratos, um vigente e um cancelado, **não sai pela
metade**. A mensagem nomeia o contrato, e o gestor tira aquela cobrança da
seleção.

⚠️ **A guarda 6, 7, 8 e 11 têm perna `is null` EXPLÍCITA E PRIMEIRA**, com
`22023`. **Guarda escrita como comparação não barra NULL** — `null <= 0` é
`NULL`, e `if NULL then` não entra no ramo. **Constraint é rede, não porta.**

🔴 **A guarda 9 é a EXCEÇÃO, e ela é deliberada: em `p_itens_avulsos`, NULO É
DADO.** Ele significa *"esta fatura não tem avulsos"*, que é o caso **comum** —
faturar só cobranças do plano. Uma perna `is null → 22023` ali recusaria a
emissão normal do dia a dia. **Quem barra o nulo é a guarda 8, e só quando as
DUAS listas estão vazias.** ⚠️ **Logo a guarda 9 abre com `if p_itens_avulsos is
not null then ... end if`** — a doutrina do nulo continua valendo, e é ela que
manda distinguir *"ausência de dado"* de *"dado que é a ausência"*. **O mesmo
vale para `p_cobrancas` na guarda 10:** nulo/vazio ali é *"fatura só de
avulsos"*, também barrado só pela 8.

🔴 **A primeira perna da guarda 10 é a UNICIDADE DO ARRAY, e ela vem antes das
outras quatro.** `p_cobrancas` com o mesmo UUID duas vezes produziria **dois
itens para a mesma cobrança**: o total somaria o valor duas vezes, o título a
receber cobraria em dobro, e **as outras quatro pernas passariam verdes** — cada
ocorrência, olhada isoladamente, existe, é do contrato, está viva e não está
faturada. ⚠️ **É dinheiro contado duas vezes pela porta da frente**, irmão exato
do defeito que a guarda de *"já faturada"* fecha do lado de fora. **A rede é
`uq_fatura_itens_cobranca` (§5.5); esta perna é a porta.**

🔴 **A guarda 10 é a fronteira de `faturada_em` sendo cobrada pela primeira
vez.** A spec da `0058` escreveu, em §4.2, que *"faturar sobre cobrança
cancelada é o defeito que aquela fase tem de barrar"* — **esta guarda é o
barramento**, e ela tem **seis** mensagens porque são seis fatos diferentes
para quem lê o erro. ⚠️ **A de "já faturada" e a do UUID repetido são as duas que
impedem a cobrança dupla pela porta da frente** — uma contra a mesma competência
em duas faturas, a outra contra a mesma competência duas vezes na mesma fatura —,
e as duas são `22023` e não sucesso silencioso: cobrar a mesma competência duas
vezes é o pior defeito possível desta fase.

🔴 **A SEXTA perna da guarda 10 é a COMPETÊNCIA EXPIRADA, e ela é a porta da
dívida 171.** Um **aditivo de prazo** pode encurtar o contrato para **antes** da
competência de uma cobrança que o plano já gerou — o plano **não** se regenera
sozinho (`0058`, §7.5), então a linha continua lá, viva e não cancelada. Nesse
caso a conta de §7.2 dá `fim_efet < inicio_efet` e portanto **`dias <= 0`**.
⚠️ **Sem esta perna, o `insert` do item morre em `23514` cru**, na constraint
`fatura_itens_pro_rata_faixa` (`pro_rata_dias > 0`, §5.3), **sem uma palavra em
português** para quem clicou. 🔴 **Constraint é rede, não porta** — a mesma frase
que §5.5 já escreveu do lado do dinheiro contado duas vezes. **A guarda calcula
`dias` pela conta de §7.2 antes de montar as linhas e recusa com `22023` e frase
própria**, no molde da mensagem do reajuste (§7.1): *"esta cobrança é de uma
competência que ficou fora da vigência do contrato — o prazo foi encurtado por
aditivo. Cancele a cobrança em vez de faturá-la."*
⚠️ **`dias = 0` e `dias < 0` dividem o mesmo `if` e a mesma mensagem**, logo
**uma** negativa: o fato é o mesmo — a competência não tem um único dia de
serviço prestado. **Isso NÃO cria guarda nova: a guarda 10 continua sendo uma.**

🔴 **E ela NÃO recalcula nada: ela é avaliada DENTRO da montagem das linhas**
(§8.3, passo 2), sobre o **mesmo `dias`** que o item usaria, **antes de qualquer
`insert`** — e por isso ainda é guarda, e não conferência. ⚠️ **Um segundo
cálculo de `dias` em outro lugar da função é o defeito que o passo 2 já proíbe
por escrito** (*"é o mesmo cálculo, feito uma vez e reusado, nunca dois cálculos
que possam divergir"*): as cinco pernas anteriores da guarda 10 são consultas e
rodam na posição da tabela acima; **esta é a única que espera a conta**, e o
`raise` derruba a transação do mesmo jeito, sem fatura nascida.

🔴 **A régua das negativas do teste, e ela é a mesma da `0058`: uma negativa por
`if` com mensagem própria.** Pernas que dividem `if` e mensagem dividem uma
negativa; pernas com mensagem própria têm negativa própria. **São 18 negativas**
(§11.2, caso 4) — **doze guardas, DEZOITO mensagens de `22023`**, e a conta
fecha assim: guarda 6 → **duas** · 7 → **uma** · 8 → **uma** · 9 → **seis** (a
sexta é o `vencimento` inválido do avulso, N4) · 10 → **seis** · 11 → **uma** ·
🔴 **12 → uma** (a origem que não é do cliente).
⚠️ **Eram dezesseis antes de N4 e dezessete antes da guarda 12**; quem encontrar
"dezesseis" ou "dezessete" **falando de MENSAGENS de `22023`** achou um resto
não propagado. 🔴 **A régua é essa e não "o número solto":** esta spec tem
outras contagens que caem nesses mesmos números **e estão certas** — as
**DEZESSEIS** funções da asserção 6 e as **DEZESSETE** asserções do Bloco K
(§5.11). **Confira o substantivo antes de "consertar" o número.**
🔴 **E a prévia tem QUINZE, não dezoito** — ela não tem as guardas 6 e 12, que
somam três mensagens. **Quem escrever as dezoito negativas contra a prévia
encontra três que nunca disparam.**
⚠️ **As guardas 4 e 5 levantam `42501`, não `22023`, e por isso não entram nesta
soma** — mas **têm negativa própria** no caso 3, e a de setor é a que prova N5.
⚠️ **A guarda 9 de `cancelar_fatura` (§9.2) tem duas pernas que DIVIDEM mensagem
e por isso contam como UMA negativa** — e, de todo modo, é de outra RPC e não
entra nesta soma.

### 8.3-A 🔴 `montar_linhas_de_fatura` — a função que as DUAS RPCs chamam (N6)

**Ela é a fase inteira menos a escrita**, e é ela que torna a prévia impossível
de divergir da emissão:

| O que ela faz | Detalhe |
|---|---|
| **As DEZ guardas compartilhadas** de §8.2 (1–5 e 7–11), na ordem | inclusive a 4 e a 5, **depois** da montagem e **antes** de devolver. 🔴 **A 6 e a 12 NÃO estão aqui** — elas são de `emitir_fatura` (§8.2): a 6 valida a conta do título, que a prévia não cria, e a 12 valida a trilha do documento, que a prévia não grava. 🔴 **E a guarda 2 aqui é `select` PURO, sem `for update`** — a trava da linha do cliente é o passo 0 de `emitir_fatura` (§8.3), fora desta função, porque quem grava trava e quem só lê não |
| **Monta uma linha por item**, em memória | por cobrança: `contrato_id`, `setor_id` e `competencia` da cobrança, `vencimento` da cobrança, `valor_integral = cobranca.valor`, `valor` com o pro rata de §7.2, `pro_rata_dias`/`pro_rata_dias_base`. Por avulso: contrato, setor, competência e pro rata **nulos**, `vencimento` do payload ou `p_vencimento`, `valor_integral = valor` |
| 🔴 **Devolve `table(...)` com ONZE colunas** | uma linha por item — nada agregado, nada formatado |

🔴 **AS ONZE COLUNAS, ESCRITAS — porque a versão de 06/09 omitia DUAS delas e o
`insert` do passo 4 não teria como rodar:**

```sql
returns table (
  espaco_id          uuid,     --  DAQUI SAI v_espaco para as guardas 6 e 12
  cobranca_id        uuid,     -- 🔴 NULO no avulso, e o nulo E DADO (5.3)
  contrato_id        uuid,     --  nulo no avulso
  setor_id           uuid,     --  nulo no avulso e no contrato sem setor
  competencia        date,     --  nula no avulso
  vencimento         date,     --  NUNCA nula (N4)
  descricao          text,     -- 🔴 `not null` em fatura_itens: sem ela o
                               --    insert do passo 4 morre em 23502
  valor              numeric(14,2),
  valor_integral     numeric(14,2),
  pro_rata_dias      integer,
  pro_rata_dias_base integer
)
```

⚠️ **São exatamente as colunas de `fatura_itens` (§5.3) menos as quatro que só a
emissão conhece** — `id`, `fatura_id`, `transacao_id` e `criado_em` —, **e essa é
a régua**: o passo 4 de §8.3 insere **da estrutura**, coluna por coluna, sem
recalcular nada. 🔴 **Faltando `cobranca_id`, todo item de plano vira item
avulso em silêncio** (perde o vínculo com `contrato_cobrancas`, escapa de
`uq_fatura_itens_cobranca` e a mesma competência pode ser faturada de novo);
**faltando `descricao`, o `insert` morre em `23502`.** **As duas faltavam.**

🔴 **De onde sai a `descricao`, e ela não é opcional em nenhum dos dois lados:**

| Origem | `descricao` |
|---|---|
| item de **cobrança** | montada aqui, **ASCII puro** (§5.0): `'Competencia ' \|\| to_char(competencia, 'MM/YYYY') \|\| ' - Contrato #' \|\| contrato.numero`. ⚠️ **`contrato_cobrancas` não tem coluna de descrição** — não há de onde copiar, e deixar em branco bateria no `check (length(btrim(descricao)) > 0)` |
| item **avulso** | a `descricao` do próprio elemento do `jsonb`, que a **guarda 9** já exige não-vazia |

🔴 **Ela NÃO numera, NÃO grava, NÃO carimba `faturada_em` e NÃO roda a D3.**
Tudo isso é de `emitir_fatura`, e é exatamente por isso que a prévia pode chamar
a mesma função sem escrever nada. ⚠️ **Um executor que "aproveitasse" para
carimbar aqui transformaria a prévia numa emissão** — e o sintoma seria uma
cobrança que some da lista de faturáveis só de o gestor abrir o diálogo.

### 8.3 O efeito, na ordem

0. 🔴 **TRAVAR a linha do cliente** —
   `perform 1 from public.clientes where id = p_cliente for update;`, e **só
   aqui**. ⚠️ **`perform`, e não `select`**: em plpgsql um `select` sem `into`
   não compila (`42601`), e é o erro que quem copiar a linha de dentro de uma
   guarda vai encontrar. ⚠️ **Ela não é guarda e não levanta nada**: cliente
   inexistente simplesmente não trava linha alguma, e quem recusa com `P0002` é
   a guarda 2, no passo 1. **A trava vem ANTES da montagem** para que as guardas
   10 e 11 leiam sob ela; ⚠️ **a prévia não tem este passo** (§8.6);
1. 🔴 **chamar `montar_linhas_de_fatura`** — as **dez guardas compartilhadas** e
   todas as linhas saem daqui, `v_espaco` sai do `espaco_id` das linhas e
   `v_total` é a soma dos `valor` devolvidos. **É o mesmo cálculo
   da guarda 11 e da prévia, feito uma vez**, nunca dois que possam divergir;
1-B. 🔴 **as guardas 6 e 12** (§8.2) — `p_conta` e `p_contrato_origem`, **as duas
   de `emitir_fatura` e de mais ninguém**, avaliadas contra o `v_espaco` do passo
   1. ⚠️ **Nada foi gravado ainda**, e é por isso que elas cabem aqui: a
   montagem aconteceu **em memória**, dentro da auxiliar;
2. **numerar** — `coalesce(max(numero), 0) + 1` **por espaço**, sob
   `uq_faturas_numero`; colisão devolve `23505` e **o app retenta** (molde de
   `contratos.numero`);
3. **inserir `faturas`** 🔴 **já com `total = v_total`** (**nunca com `0`
   provisório**: `faturas_total_positivo` é `check`, e `check` **não é
   postergável** no Postgres — o `insert` com zero morre em `23514` e nenhuma
   fatura nasce, §5.2), `cliente_id = p_cliente`, 🔴 **`primeiro_vencimento` = o
   MENOR `vencimento` das linhas** (N4), `emitida_por = v_uid` e 🔴
   **`emitida_do_contrato_id = p_contrato_origem`** (§5.2 — trilha, e só);
4. **inserir os itens de cobrança**, um por linha devolvida no passo 1 —
   🔴 **da estrutura, coluna por coluna, com as ONZE de §8.3-A**, não
   recalculando o pro rata e **não deixando `cobranca_id` nem `descricao` para
   trás**;
5. **inserir os itens avulsos**, pelo mesmo caminho;
6. 🔴 **carimbar `faturada_em = now()`** nas cobranças —
   `update ... where id = any(p_cobrancas) and faturada_em is null`, e
   **`get diagnostics` conferindo que o número bate com o esperado**; se não
   bater, `raise` com `40001` (alguém faturou entre a guarda 10 e aqui);
7. 🔴 **CONFERIR o total contra o que ficou GRAVADO** —
   `select coalesce(sum(valor), 0) from public.fatura_itens where fatura_id =
   v_fatura`; se **divergir** de `faturas.total`, `raise` com `55000` e mensagem
   própria (*"a soma dos itens gravados diverge do total da fatura"*), o que
   derruba a transação inteira. ⚠️ **É conferência, não guarda**: não entra na
   contagem de guardas nem na das mensagens de `22023` (§8.2);
8. 🔴 **criar UM TÍTULO POR `(vencimento, setor_id)`** e apontar os itens de
   cada grupo para o seu (§8.4);
9. **a D3, por contrato** (§8.5);
10. **devolver o `jsonb`** de §5.7.

⚠️ **O passo 1 mudou de dono, e a numeração dos passos mudou com ele.** Onde
outras seções disserem *"o passo 2 monta as linhas"*, leia **passo 1**: a
montagem saiu de dentro de `emitir_fatura` e virou `montar_linhas_de_fatura`.
⚠️ **E o passo 1-B tem letra em vez de número de propósito:** ele é o único que
não existe do lado da prévia, e renumerar de 1 a 11 faria toda citação de
*"passo 6"* e *"passo 7"* desta spec apontar para o passo errado.
⚠️ **O passo 0 começa em ZERO pelo mesmo motivo**, e há um segundo: **ele não é
guarda** — numerá-lo como 1 empurraria tudo e ainda sugeriria que a contagem de
guardas de §8.2 subiu, que é justamente o que não aconteceu. 🔴 **O 0 e o 1-B
são os DOIS passos que a prévia não tem**, e é essa a lista inteira.

🔴 **Por que somar antes e conferir depois, em vez de gravar zero e atualizar.**
O motivo original de *"a soma que vale é a que está gravada"* continua de pé — e
o passo 7 é quem o cumpre. O que **não** pode existir é o instante com `total =
0`: ele é impossível sob `check (total > 0)`, e `check` não aceita `DEFERRABLE`
(só FK e unicidade aceitam). ⚠️ **As duas alternativas eram trocar o `check` para
`>= 0` — desfazendo a defesa escrita em §5.2 — ou não ter fatura nenhuma.**

⚠️ **O passo 6 é a razão de a guarda 10 não bastar sozinha.** A guarda lê; o
`update` escreve; entre os dois há uma janela, e o pooler é session mode com
outras sessões vivas. **`get diagnostics` fecha a janela por conferência**, e o
`40001` diz ao cliente que é para tentar de novo — não que os dados estavam
errados.

### 8.4 🔴 D2 + N4 — os títulos a receber, um por vencimento

> ### 🔴 A COLISÃO ENTRE N4 E N5, resolvida aqui e em nenhum outro lugar
>
> **N4 manda: um título por VENCIMENTO.** **N5 manda: a fatura pode ter itens de
> setores diferentes.** Juntas, elas produzem um título que agruparia dois
> setores — e **`transacoes.setor_id` é o eixo da DRE**: um título de dois
> setores **não tem setor definível** e nasceria com `setor_id` nulo, caindo
> **fora da DRE de todos**, em silêncio. **É exatamente o defeito que o
> `update ... set setor_id = null` deste bloco existe para impedir**, entrando
> pela porta da frente.
>
> 🔴 **A régua é `(vencimento, setor_id)`, e ela é MAIS granular que N4, nunca
> menos.** Um título por vencimento continua verdadeiro em toda fatura de um
> setor só — que é o caso comum. **Onde os setores divergem, o vencimento se
> divide em dois títulos, cada um com o seu setor.** ⚠️ **A alternativa
> descartada era o setor nulo no título misto**, e ela é indefensável: o dinheiro
> existe, a DRE não o vê e ninguém descobre.

```sql
--  UM TITULO POR (vencimento, setor_id). O laco anda os GRUPOS das linhas
-- montadas no passo 1, nunca as linhas uma a uma: duas competencias com o
-- mesmo vencimento e o mesmo setor sao UM titulo, e e isso que faz a baixa
-- ser por vencimento e nao por linha.
for g in
  select vencimento, setor_id, sum(valor) as valor
    from v_linhas
   group by vencimento, setor_id
   order by vencimento
loop
  insert into public.transacoes
    (espaco_id, conta_id, valor, tipo, descricao, data, efetivada, setor_id, criado_por)
  values (
    v_espaco, p_conta, g.valor,
    'entrada'::public.tipo_transacao,
    --  O VENCIMENTO VAI NA DESCRICAO, e nao e enfeite: uma fatura de tres
    -- meses gera tres linhas na tela de Lancamentos, e sem a data elas
    -- ficam identicas. ASCII puro (5.0); `to_char` para nao depender de
    -- locale.
    'Fatura #' || v_numero || coalesce(' - ' || v_cliente, '')
      || ' (venc. ' || to_char(g.vencimento, 'DD/MM/YYYY') || ')',
    g.vencimento,
    false,                     --  PENDENTE. E o que a torna conta a receber.
    g.setor_id,                --  EXPLICITO -- D5 de 0054
    v_uid
  )
  returning id into v_tx;

  --  ATENCAO -- NAO E REDUNDANTE, E A OMISSAO E SILENCIOSA.
  -- Com o setor do grupo NULO o curto-circuito de `trg_preencher_setor`
  -- (0031:123-125) NAO acontece e 0031:143-146 grava o setor de `auth.uid()`
  -- -- que aqui e O EMISSOR. Sem estas duas linhas, todo titulo de item sem
  -- setor (contrato sem setor, ou item AVULSO) cai na DRE do setor pessoal de
  -- quem emitiu, sem excecao e sem aviso. Molde LITERAL da guarda 9a de
  -- aprovar_pedido (0054:667-694), INCLUSIVE o `if`: incondicional, este
  -- update apagaria o setor explicito quando ele existe.
  --  E COM N4 ELE RODA DENTRO DO LACO: um `if` unico, fora, olharia um setor
  -- so e deixaria os outros titulos com o setor do emissor.
  if g.setor_id is null then
    update public.transacoes set setor_id = null where id = v_tx;
  end if;

  --  OS ITENS DAQUELE GRUPO APONTAM PARA O TITULO. `is not distinct from`
  -- no setor porque ele pode ser NULO nos dois lados, e `=` nao casa nulo --
  -- com `=`, todo item de avulso ficaria com transacao_id NULO e a fatura
  -- nasceria "sem titulo no caixa" sem erro nenhum.
  update public.fatura_itens
     set transacao_id = v_tx
   where fatura_id  = v_fatura
     and vencimento = g.vencimento
     and setor_id is not distinct from g.setor_id;
end loop;
```

⚠️ **`faturas` NÃO recebe `update` nenhum aqui** — não há mais
`faturas.transacao_id` (§5.2). Quem carrega o vínculo é o item.

**Molde literal de `aprovar_pedido` (`0054:637-665`)**, com as três coisas que
aquele bloco ensinou:

1. 🔴 **`efetivada = false`** — é isto, e só isto, que faz a linha ser **conta a
   receber** e aparecer na **Agenda**, na **Fita de Caixa** e no **Painel**
   **sem construir nada novo nessas telas**. É a metade do valor desta fase;
2. 🔴 **`setor_id` EXPLÍCITO**, vindo de `fatura_itens.setor_id` (N5). O gatilho
   `trg_preencher_setor` respeita valor não nulo (`0031:123-125`) — mas **com
   o setor do grupo NULO o curto-circuito não acontece** e `0031:143-146`
   grava o setor de `auth.uid()`, **que aqui é o emissor**. ⚠️ **Logo o
   `update ... set setor_id = null` da guarda 9a de `aprovar_pedido`
   (`0054:667-694`) é OBRIGATÓRIO aqui também**, e pelo mesmo motivo: sem ele a
   receita cai na DRE do setor errado, **em silêncio**. **É a linha mais fácil de
   omitir desta fase**, porque ela parece redundante — 🔴 **e por isso ela está
   ESCRITA NO SNIPPET acima**, e não só nesta prosa: quem implementa copia o
   bloco SQL, não o parágrafo. ⚠️ **E ela vai sob `if g.setor_id is null then`**
   — o setor do **agrupamento** do título, dentro do laço. 🔴 **Não existe
   `v_contrato` aqui**: com N5 a fatura é do cliente e os contratos estão
   desagregados nas linhas dos itens, então qualquer `v_contrato.setor_id`
   copiado da `0054` morre em `42703` na compilação da migration. O `if` é sobre
   `g.setor_id` pelo mesmo motivo de negócio que na `0054` era sobre o contrato:
   é o setor **daquele título** que decide. Incondicional, o `update` apagaria o
   snapshot explícito do setor sempre que ele existisse — trocando um defeito
   por outro.
   **As duas pernas têm asserção: a 4a e a 4b do caso 2 (§11.2);**
3. **`criado_por = v_uid`**, e a autoria é imutável depois (`trg_autoria_imutavel`,
   `0032:509-512`).

🔴 **UM TÍTULO POR VENCIMENTO (N4), e é isso que dá BAIXA PARCIAL.** Uma fatura
de três meses em atraso gera **três** títulos, e o cliente que pagar um mês tem
**um** deles efetivado — os outros dois continuam a receber, com os valores
certos. **A versão anterior gerava um título só e proibia isso** (dívida 197,
resolvida): *"quem quiser baixa parcial emite três faturas"* era resumo de
implementação, não desenho de mercado. **Uma fatura, N duplicatas, é o padrão de
ERP.**

⚠️ **O custo aceito, e ele é de tela:** a lista de Lançamentos ganha **N** linhas
por fatura em vez de uma. **É por isso que a descrição carrega o vencimento** —
sem ele, três linhas idênticas de R$ 5.000 no mesmo dia parecem defeito de
emissão duplicada, e alguém apagaria duas.

⚠️ **E o que N4 NÃO dá:** baixa parcial **dentro** de um vencimento. Um cliente
que pague metade de um título continua sem forma de registrar isso — o título é
efetivado inteiro ou não é. **Dívida 197 fica aberta só nessa metade**, e a
saída de mercado para ela é `12.x` (régua de cobrança), não esta fase.

### 8.5 🔴 D3 — a primeira fatura cancela as parcelas não efetivadas do pedido

**O problema, e ele é a dívida 173 por inteiro:** um contrato nascido de pedido
(`contratos.pedido_id` não nulo) já tem, em `transacoes`, **uma entrada pendente
por parcela**, criada por `aprovar_pedido`. Se a primeira fatura do contrato
nascer sem mexer nelas, **o mesmo dinheiro está lançado duas vezes**.

🔴 **A `0058` só AVISAVA. Esta fase RESOLVE.**

🔴 **Com N5 a D3 é POR CONTRATO DOS ITENS, e não mais "o contrato da fatura".**
Uma fatura que consolida três contratos do mesmo cliente pode neutralizar
parcelas de **três pedidos diferentes** — ou de nenhum, ou de um só. **O laço
anda os `contrato_id` DISTINTOS e não nulos dos itens**, e para cada um pergunta
as duas coisas de sempre.

**Quando dispara, para cada contrato `c` dos itens:** `c.pedido_id is not null`
**e** esta é a **primeira** fatura **daquele contrato**:

```sql
--  "PRIMEIRA FATURA DESTE CONTRATO" agora se pergunta pelo ITEM (N5), porque
-- `faturas.contrato_id` nao existe mais. E o `<> v_fatura` e OBRIGATORIO: os
-- itens desta fatura ja estao gravados quando a D3 roda (passo 9 vem depois
-- do 4), e sem ele TODA fatura seria "nao primeira" e a D3 nunca rodaria --
-- a dupla contagem voltaria inteira, sem erro nenhum.
v_primeira := not exists (
  select 1 from public.fatura_itens i
   where i.espaco_id   = v_espaco
     and i.contrato_id = c.id
     and i.fatura_id  <> v_fatura);
```

⚠️ **Fatura ANULADA continua contando como "primeira já houve"** — é o mesmo
comportamento de antes, e o mesmo custo: a D3 dispara uma vez só, e se a primeira
fatura for anulada a segunda não a refaz. **Risco 1 de §12, e ele não mudou.**

**A operação, atômica, no molde de `cancelar_pedido` (`0054:834-869`):**

```
PARA CADA CONTRATO DISTINTO DOS ITENS (N5), com pedido_id e primeira fatura:
PRIMEIRA VARREDURA -- SO LE. Nada e apagado enquanto houver duvida.
  para cada pedido_parcelas do pedido de origem com transacao_id nao nulo:
    le a transacao;
    se nao encontrou (orfa)             -> ignora
    se t.efetivada                      ->  MANTEM. conta em v_mantidas.
    se t.valor <> pp.valor
       ou t.data  <> pp.vencimento      ->  MANTEM. conta em v_mantidas.
    senao                               -> entra em v_ids
SO ENTAO escreve --  E A ORDEM E O UPDATE PRIMEIRO, O DELETE DEPOIS:
  update public.pedido_parcelas
     set transacao_id = null,
         substituida_por_fatura_id = v_fatura
   where pedido_id = c.pedido_id
     and transacao_id = any (v_ids);
  get diagnostics v_n = row_count;
  v_neutralizadas := v_neutralizadas + v_n;   --  ACUMULA entre contratos

  delete from public.transacoes where id = any (v_ids);
```

⚠️ **`v_neutralizadas` e `v_mantidas` ACUMULAM ao longo do laço de contratos** e
são zerados **antes** dele, não dentro. Zerar dentro faz o retorno contar só o
último contrato — **e o número parece plausível**, que é o pior tipo de erro
desta fase.

🔴 **A ORDEM É `update` E DEPOIS `delete`, E INVERTÊ-LA APAGA A D3 EM SILÊNCIO.**
`pedido_parcelas.transacao_id` é FK **`on delete set null`** (`0054:308`). Com o
`delete` primeiro, o Postgres **já zerou `transacao_id`** quando o `update`
chega: o `where transacao_id = any (v_ids)` acha **zero linhas**,
`substituida_por_fatura_id` fica **nula em todas as parcelas**, e **nenhum erro é
levantado** — a RPC devolve sucesso, `parcelas_neutralizadas` viria do `delete` e
pareceria certo, e o rastro entre o pedido e a fatura **não existe**. ⚠️ **O
sintoma só aparece em Vendas, meses depois, como *"recebível removido"*** — o
rótulo que §5.6 e §10.6 existem para nunca mais mentir.

⚠️ **E `v_neutralizadas` passa a vir do `update`, não do `delete`** — e é o número
certo: **a unidade contada é a PARCELA**, que é o que o retorno chama de
`parcelas_neutralizadas` e o que o aviso da tela diz. Os dois números coincidem
hoje (uma transação por parcela), e **contar o que se quer nomear é o que
sobrevive ao dia em que deixarem de coincidir**.

🔴 **O `delete` continua sendo o último ato do bloco**, e é ele que desfaz a
dupla contagem: enquanto aquelas linhas existirem em `transacoes`, o mesmo
dinheiro está previsto duas vezes.

🔴 **AS JÁ EFETIVADAS FICAM INTACTAS, SEMPRE.** Dinheiro que entrou não se
desfaz — é a decisão do dono, é a metade "já foi pago" da tabela de mercado que a
pesquisa de 06/09 trouxe, e **não tem exceção nesta fase**. A parcela recebida
continua no caixa, com o valor recebido, e a fatura nova é **cobrança adicional**
de quem já pagou uma parte.

🔴 **E o desvio deliberado do molde: `emitir_fatura` NÃO É FAIL-CLOSED aqui.**
`cancelar_pedido` **recusa** o cancelamento quando acha uma parcela recebida ou
alterada à mão (`55000`). Esta fase **não recusa a fatura por isso** — ela
**mantém a parcela, conta, e devolve o número**.

**Por quê:** recusar transformaria *"uma parcela do pedido foi recebida"* em
**bloqueio permanente de faturamento do contrato**. O contrato é recorrente: ele
tem de ser faturado todo mês, para sempre, e a parcela recebida é um fato do
passado que nunca vai mudar. ⚠️ **Fail-closed é certo quando a ação é reversível
e rara (cancelar um pedido) e errado quando ela é obrigatória e mensal.**

**A consequência, que vai para a tela e não para o silêncio:** o retorno traz
`parcelas_mantidas`, e o aviso diz, em metade própria:

> *"Fatura 47 emitida — 3 parcelas do pedido de origem foram substituídas.
> ⚠️ 1 parcela continua ativa (recebida ou alterada à mão): confira em Vendas."*

⚠️ **A segunda metade só aparece quando o número é maior que zero**, e a primeira
só quando `parcelas_neutralizadas > 0`. 🔴 **As duas metades são independentes, e
o número nunca decide a palavra** — é a lição literal do toast de
`useEncerrarContrato` (`0058`, §9.4), onde a versão anterior apagava a distinção
encerrado × cancelado ao ver um zero.

🔴 **A D3 é de MÃO ÚNICA: cancelar a fatura NÃO ressuscita as parcelas**
(§9.2). Apagar transação é irreversível, e recriá-la exigiria inventar conta,
data e setor. **Dívida 198**, e a tela do void diz isso **antes** de confirmar.

⚠️ **E ela dispara UMA VEZ POR CONTRATO, na primeira fatura daquele contrato**
(N5). Faturas seguintes não olham aquele pedido — `v_primeira` é falso para ele,
e o bloco é pulado **para ele**. 🔴 **Numa fatura consolidada isso significa que
a D3 pode rodar para um contrato e não rodar para o outro, na MESMA emissão** —
e o retorno traz a soma. **Um contrato cujo pedido ganhe parcelas novas depois (o
que nada faz hoje) ficaria com dupla contagem outra vez** — dívida 199.

🔴 **E é por isso que N6 existe.** Com N5, *"quantas parcelas esta emissão vai
apagar?"* deixou de ter resposta óbvia mesmo para quem conhece o sistema: são
parcelas de **pedidos diferentes**, escolhidas por uma regra que roda por
contrato. **A prévia (§8.6) diz quantas e QUAIS, antes de confirmar** — e a D3 é
irreversível (dívida 198).

### 8.6 🔴 N6 — `previa_de_fatura`, a quarta RPC, e ela só lê

```sql
create or replace function public.previa_de_fatura(
  p_cliente uuid, p_cobrancas uuid[], p_itens_avulsos jsonb, p_vencimento date)
returns jsonb
language plpgsql
security definer          --  E POR ISSO ELA TEM AS MESMAS GUARDAS
set search_path = ''
as $$ ... $$;
```

**Por que ela existe, e não é conforto:** a **D3 é irreversível e de mão única**
(dívida 198) — ela apaga transações de parcelas de pedido, e anular a fatura
**não as ressuscita**. Antes de N6, o gestor descobria quantas tinham sido
apagadas **no aviso, depois de emitir** (dívida 201). 🔴 **Operação de dinheiro
sem volta não se confirma às cegas.** E o pro rata tinha o mesmo problema pela
outra porta (dívida 195): o valor cheio no diálogo, o proporcional só depois.

**O retorno, e as três metades:**

```json
{
  "total": 12500.00,
  "itens": [
    { "descricao": "Mensalidade 09/2026", "contrato_numero": 12, "setor": "Servicos",
      "competencia": "2026-09-01", "vencimento": "2026-10-10",
      "valor": 2500.00, "valor_integral": 5000.00,
      "pro_rata_dias": 15, "pro_rata_dias_base": 30 }
  ],
  "titulos": [ { "vencimento": "2026-10-10", "setor": "Servicos", "valor": 2500.00 } ],
  "parcelas_a_substituir": 3,
  "parcelas": [
    { "pedido_numero": 8, "parcela_numero": 2, "vencimento": "2026-10-05", "valor": 1500.00 }
  ]
}
```

| Metade | O que ela responde | Qual dívida ela paga |
|---|---|---|
| `total` + `itens` com `pro_rata_dias`/`pro_rata_dias_base` | *"quanto vai sair, e por que esta linha saiu menor"* | **195** |
| `titulos` | 🔴 *"quantos lançamentos vão nascer no caixa, e em que datas"* — a pergunta que **N4 criou** | (nova) |
| `parcelas_a_substituir` + `parcelas` | 🔴 *"o que a D3 vai apagar, nominalmente"* | **201**, e é a metade que **não pode faltar** |

🔴 **Como a garantia de "nunca uma segunda implementação" é dada, e ela é
estrutural:** as três primeiras metades saem **inteiras** de
`montar_linhas_de_fatura` (§8.3-A) — a mesma função que `emitir_fatura` chama, com
as mesmas **dez guardas compartilhadas** e a mesma conta de pro rata.
⚠️ **DEZ, e não onze:** as guardas **6** (`p_conta`) e **12**
(`p_contrato_origem`) são de `emitir_fatura`, e **não porque foi mais fácil** —
a prévia **não cria título** e **não grava documento**, então não há conta
bancária nem trilha de origem a validar (§8.2). **A quarta é a PRIMEIRA
VARREDURA da D3** (§8.5), a que *"só lê"*, rodada sem a escrita que vem depois.
⚠️ **Ela também é uma função só, e é o mesmo laço por contrato** — se a prévia
tivesse a sua própria varredura, ela diria *"3 parcelas"* e a emissão apagaria
duas, e ninguém saberia qual das duas mentiu.

🔴 **`security definer` + leitura de valor = as MESMAS guardas, e a de alçada
principalmente.** Uma prévia que devolvesse o valor de um contrato fora do
alcance do chamador é **vazamento igual** ao de uma listagem — pior, porque
ninguém procura vazamento numa tela que "não faz nada". ⚠️ **A guarda 4 usa o
verbo `faturar`** (§5.10): quem não pode emitir não pode espiar.

⚠️ **O que ela NÃO faz, escrito para ninguém "otimizar":** não numera, não grava,
não carimba `faturada_em`, **não reserva nada** e não trava linha nenhuma. Entre
a prévia e a emissão o mundo muda, e quem fecha essa janela é a guarda 10 mais o
`get diagnostics` do passo 6 (§8.3), com `40001`. **Dívida 207.**

🔴 **"Não trava linha nenhuma" é literal, e é por isso que a trava mora fora da
guarda 2.** A prévia roda **a cada abertura do diálogo de emissão e a cada
mudança da seleção** (§10.5 — ela é `useMutation`, e é a seleção que o usuário
está montando que a dispara) — se ela tomasse `for update` na linha do cliente,
um diálogo aberto e esquecido na tela de um operador seguraria a emissão de
todos os outros e a própria edição cadastral daquele cliente. **O `for update` é o passo
0 de `emitir_fatura`** (§8.3), e a guarda 2 compartilhada continua fazendo aqui
a metade que é legítima: **conferir que o cliente existe** e devolver o espaço
dele. ⚠️ **Guarda 2 sem trava não é guarda 2 enfraquecida** — a prévia recusa
cliente inexistente com `P0002` exatamente como antes.

---

## 9. `10.5` Créditos e estornos

### 9.1 🔴 A distinção que o mercado faz, e a régua que a torna verificável

A pesquisa de 06/09, registrada em §4.1 da spec da `0058`, deu a tabela:

| Momento | O que se faz | Por quê |
|---|---|---|
| Nada foi pago ainda | **anula** (void) | não houve movimento de dinheiro a desfazer |
| Já foi pago | **nota de crédito** + devolução | apagar destruiria a trilha do que entrou |

E a regra que atravessa as duas: **nunca apagar o documento** — nem anulado, nem
creditado.

🔴 **"Faturada não se cancela, se credita" precisa de uma régua que o banco
possa conferir**, senão vira estilo. **A régua desta fase, e são TRÊS condições
CUMULATIVAS para o void — todas FATOS, nenhuma calendário:**

| # | Condição para `cancelar_fatura` | Se falhar |
|---|---|---|
| 1 | `status = 'emitida'` | `42501` — segunda chamada é **erro**, não noop |
| 2 | 🔴 **NENHUM título foi recebido** (N4) — todo `fatura_itens.transacao_id` distinto ou é nulo, ou aponta para transação com `efetivada = false` | `55000`: *"esta fatura já teve título recebido; emita uma nota de crédito"* |
| 3 | **nenhum crédito emitido** sobre ela | `55000`: *"esta fatura já tem nota de crédito; não se anula o que já foi creditado"* |

> ### 🔴 N2 — a QUARTA condição CAIU, e o motivo é de mercado
>
> A versão anterior exigia que **a fatura fosse do mês corrente**
> (`date_trunc('month', emitida_em) = date_trunc('month', current_date)`). **Sai.**
>
> **Por quê, e são três razões independentes:**
>
> 1. 🔴 **O prazo de mercado é contado EM DIAS DESDE A EMISSÃO** — 5 a 30,
>    conforme o município —, **nunca por mês fechado**. A régua de mês fazia quem
>    emitiu no dia 30 perder o void **no dia seguinte**, e quem emitiu no dia 1º
>    ter trinta dias. **É incoerente com o que ela dizia estar traduzindo;**
> 2. 🔴 **O Volt não emite documento fiscal** (dívida 202): ele emite o
>    **documento de cobrança**. **Nenhum prazo municipal o vincula**, então a
>    régua importava uma restrição de um documento que esta fase não produz;
> 3. 🔴 **E o risco que ela dizia cobrir já estava coberto — por construção.** O
>    void só alcança fatura **sem nenhum título recebido** (condição 2): os
>    títulos que ele apaga são todos `efetivada = false`, isto é **previsão não
>    realizada**. 🔴 **Previsão pendente não está em mês fechado nenhum** — ela
>    não entrou em resultado, não entrou em DRE fechada e não entrou em conciliação.
>    **A condição 2 é a defesa real; a 4 era uma régua por cima dela.**
>
> ⚠️ **O que se perde, e é aceito:** uma fatura de dois anos atrás, nunca
> recebida e nunca creditada, agora **pode ser anulada**. É o caso da cobrança
> que o cliente nunca pagou e que ninguém quer mais cobrar — e anulá-la é o
> **certo**: ela descarimba as competências, que voltam ao plano, e o título
> fantasma some da previsão. ⚠️ **E `cancelamento_motivo` é obrigatório
> (guarda 8): a trilha continua inteira.**
>
> 🔴 **A régua de tempo que resta é a do PRODUTO, não do banco:** a tela do void
> mostra há quantos dias a fatura foi emitida, e avisa quando passa de 30. **Ela
> avisa; não impede.**

### 9.2 `cancelar_fatura` — o void

```sql
create or replace function public.cancelar_fatura(p_fatura uuid, p_motivo text)
returns integer          --  QUANTAS COBRANCAS VOLTARAM AO PLANO
language plpgsql security definer set search_path = '' as $$ ... $$;
```

**São NOVE guardas** (eram dez; N2 tirou a do calendário):

**Guardas 1–3:** as comuns (`28000`, `P0002` na linha da fatura com `for
update`, vínculo ativo).
**Guarda 4:** 🔴 **`posso_no_setor(v_espaco, s, 'creditar_fatura')` para CADA
setor distinto dos itens** (N1 + N5) → `42501`. ⚠️ **É `creditar_fatura`, e não
`faturar`: anular é desfazer cobrança, e é disso que a segregação trata.**
🔴 **E AQUI a alçada é sobre TODOS os setores, ao contrário da nota de crédito**
(§9.3, 🔴 **guarda 8** — ela não é a 4 de lá, porque a alçada do crédito só pode
correr **depois** de o título estar resolvido): **o void desfaz o documento
INTEIRO** — apaga **todos** os títulos e descarimba **todas** as cobranças, de
todos os setores. Quem alcança um setor só não pode apagar o título do outro.
⚠️ **A diferença entre as duas guardas de alçada é o ALCANCE DO ATO, não uma
inconsistência a "unificar por simetria": o void mexe em tudo; o crédito mexe em
UM título** — 🔴 **e a exceção do `'sem_titulo'` é o crédito voltando a exigir
todos os setores exatamente quando não há título para restringir o alcance.**
**Guardas 5–7:** as três condições de §9.1.
**Guarda 8:** `p_motivo` nulo ou só espaços → `22023`. **Anulação sem motivo não
é documento.**
**Guarda 9:** 🔴 **algum título foi alterado à mão** — por título:
`valor <> a soma dos itens daquele título` ou `data <> o vencimento daquele
título` → `55000`, com a frase de `cancelar_pedido`: *"o título desta fatura foi
alterado à mão no caixa; ajuste-o antes de anular"*.

🔴 **A guarda 9 mudou de conta com N4, e a conta antiga passaria a mentir.**
`valor <> faturas.total` só valia quando o título era **um**. Com N títulos, o
total da fatura é a soma de todos, e comparar cada título contra ele acusaria
adulteração em **toda** fatura de mais de um vencimento. ⚠️ **A comparação certa
é POR TÍTULO, contra a soma dos itens que apontam para ele** — e o `where` é o
mesmo do `update` de §8.4.

⚠️ **A comparação continua honesta aqui por causa da condição 3** (nenhum crédito
emitido): sem créditos, o pendente de cada título **é** a soma dos itens dele.
🔴 **`emitir_credito_de_fatura` NÃO pode copiar esta expressão** — lá existem
créditos por definição, e a comparação certa desconta os créditos **daquele
título** (§9.3, guarda 10). **A frase é a mesma; a conta, não.**

**O efeito, na ordem:**

1. 🔴 **apagar TODOS os títulos** (N4) — `delete from public.transacoes where id
   in (select distinct i.transacao_id from public.fatura_itens i where
   i.fatura_id = p_fatura and i.transacao_id is not null)`, e os
   `fatura_itens.transacao_id` ficam nulos pelo `set null` da FK. ⚠️ **Todos
   são pendentes por construção — é a condição 2**, e é isso que faz o passo ser
   seguro. 🔴 **Apagar, e não contra-lançar**, e a justificativa é literal de
   `0054:725-732`: `transacoes` é o caixa **gerencial**, não um livro-razão; duas
   linhas de R$ 15.000 que se anulam inflam receita bruta em toda análise. **A
   linha que se apaga é uma PREVISÃO NÃO REALIZADA;**
2. 🔴 **descarimbar `faturada_em`** das cobranças dos itens desta fatura —
   `update contrato_cobrancas set faturada_em = null where id in (select
   cobranca_id from fatura_itens where fatura_id = ... and cobranca_id is not
   null)`. **A fatura anulada não existiu: as cobranças voltam ao plano e podem
   ser faturadas de novo.** ⚠️ **Sem este passo, anular uma fatura tornaria as
   competências dela impossíveis de cobrar para sempre** — o defeito mais caro
   que o void poderia ter;
3. **marcar** `status = 'cancelada'`, `cancelada_em/por`, `cancelamento_motivo`;
4. **devolver** quantas cobranças voltaram (`get diagnostics` do passo 2).

🔴 **Os itens NÃO são apagados.** A fatura anulada continua legível, com as
linhas que tinha — *"nunca apagar"* é a regra que atravessa a tabela de §9.1.

🔴 **E as parcelas do pedido neutralizadas pela D3 NÃO voltam** (§8.5). O void
desfaz a fatura, **não** o passado. A tela diz isso **antes** de confirmar:
*"⚠️ As parcelas do pedido de origem substituídas por esta fatura não voltam."*
⚠️ **Com N5 a frase precisa do plural certo:** uma fatura consolidada pode ter
substituído parcelas de **vários** pedidos, e a tela nomeia quais — ela lê
`pedido_parcelas` por `substituida_por_fatura_id`, que é o índice
`idx_pedido_parcelas_substituida` (§5.6) sendo usado pela segunda vez.

### 9.3 `emitir_credito_de_fatura` — a nota de crédito

```sql
create or replace function public.emitir_credito_de_fatura(
  p_fatura uuid, p_titulo uuid, p_valor numeric, p_motivo text)
returns jsonb            --  {numero, efeito, saldo_do_titulo, saldo_da_fatura}
                         -- 🔴 saldo_do_titulo e NULL no efeito 'sem_titulo' --
                         --    a chave existe, o valor nao. Nunca 0.00 ali (9.3).
language plpgsql security definer set search_path = '' as $$ ... $$;
```

**São DEZ guardas** (eram nove; N4 trouxe a do título) — e 🔴 **a ORDEM mudou na
auditoria de 07/09**, ainda que a contagem não:

> ### 🔴 A ALÇADA VEM DEPOIS DO ALVO — a doutrina do nulo aplicada à ORDEM
>
> ⚠️ **A versão anterior numerava a alçada como guarda 4 e a resolução de
> `p_titulo` como guarda 7**, e nessa ordem a primeira é inexecutável: ela
> pergunta *"o emissor alcança o setor **do título escolhido**?"* — e o título
> escolhido **ainda não estava escolhido**. Com `p_titulo` **nulo** numa fatura
> de três títulos, ou apontando para título de **outra** fatura, `s` era nulo ou
> de fatura alheia, e a chamada saía com `42501` — *"você não tem permissão"* —
> onde esta spec promete `22023` — *"esta fatura tem N títulos; escolha contra
> qual o crédito incide"*. **O operador levava uma acusação de alçada por um erro
> de digitação.**
>
> 🔴 **A regra é: resolver o alvo antes de perguntar quem pode tocá-lo** — e
> **erro de argumento vem antes de erro de permissão** sempre que a permissão
> depender do argumento. ⚠️ **`emitir_fatura` já faz exatamente isso** e o diz
> com todas as letras em §8.2 (*"a guarda 4 só pode ser avaliada depois que as
> linhas existem, porque é a linha que conhece o setor"*): lá o alvo é o
> conjunto de linhas montado pela auxiliar; **aqui é o título escolhido**. **É a
> mesma ordem, pela mesma razão, na segunda RPC.**
>
> ⚠️ **O que a renumeração NÃO muda:** a régua da alçada continua sendo a do
> **título** e não a da fatura (o quadro abaixo), e as guardas **7** e **10**
> **mantêm o número** — as citações delas espalhadas pela spec continuam
> apontando certo. **Mudaram de número cinco:** `status` (5 → **4**), `p_valor`
> (6 → **5**), `p_motivo` (9 → **6**), **a alçada (4 → 8)** e o teto (8 → **9**).

**Guardas 1–3:** as comuns.
**Guarda 4:** `status = 'emitida'` → senão `42501`. **Não se credita fatura
anulada** — não há o que reduzir. ⚠️ **Ela é a primeira das específicas porque
não depende de nada resolvido**: é o estado do documento que as guardas 1–3 já
carregaram.
**Guarda 5:** `p_valor` **nulo** → `22023`; `<= 0` → `22023` (mensagem própria).
**Guarda 6:** `p_motivo` nulo ou só espaços → `22023`.
**Guarda 7:** 🔴 **`p_titulo`** (N4) — **nulo numa fatura com MAIS DE UM título**
→ `22023`: *"esta fatura tem N títulos; escolha contra qual o crédito incide"* ·
**não é título desta fatura** → `22023` (mensagem própria). ⚠️ **Nulo numa
fatura de um título só é LEGÍTIMO** — é o caso comum, e a RPC o resolve sozinha.
🔴 **E nulo numa fatura com ZERO títulos também é LEGÍTIMO**, e é a única porta
do efeito `'sem_titulo'`: *"mais de um"* é falso quando não há nenhum, e um
`p_titulo` **não nulo** ali cai na segunda perna, que já tem mensagem.
🔴 **É esta guarda que produz `v_titulo`** — o título resolvido, com o seu
`vencimento` e o seu `setor_id` —, **e as guardas 8, 9 e 10 são todas leitoras
dele**: a 8 pergunta pelo setor dele, a 9 calcula o saldo dele e a 10 compara o
valor dele. ⚠️ **Quem a mover para depois de qualquer uma das três
reintroduz o defeito de 07/09 inteiro.**
**Guarda 8:** 🔴 **`posso_no_setor(v_espaco, s, 'creditar_fatura')` — e `s` é o
setor DO TÍTULO RESOLVIDO PELA GUARDA 7, não o conjunto dos setores da fatura**
(N1 + N4 + N5) → `42501`.

> ### 🔴 A ALÇADA DO CRÉDITO É DO TÍTULO, e a do void é da fatura inteira
>
> ⚠️ **A versão de 06/09 exigia alçada sobre TODOS os setores dos itens**, copiada
> do void — e isso **quebra a gestão descentralizada que N5 criou**: numa fatura
> consolidada com itens do setor A e do setor B, o gestor do setor A **não
> conseguiria creditar o título do PRÓPRIO setor**, que é o único que ele pode
> tocar.
>
> 🔴 **A régua é o alcance do ato, e ela é a mesma nos dois lados:**
> **`cancelar_fatura` apaga TODOS os títulos** → precisa de **todos** os setores;
> **`emitir_credito_de_fatura` mexe em UM título** (§9.3, a tabela de efeitos diz
> isso com todas as letras: *"os outros títulos da mesma fatura não são tocados
> por este crédito"*) → precisa **daquele** setor. **Exigir mais é exigir alçada
> sobre dinheiro que o ato não alcança.**
>
> 🔴 **A exceção é o efeito `'sem_titulo'`, e ela é uma REGRA PRÓPRIA, não uma
> dispensa:** sem título não há setor de onde partir, e aí a exigência **volta a
> ser sobre TODOS os setores dos itens da fatura** — inclusive os itens **sem
> setor**, que qualquer escopo alcança (§5.10, terceira perna). O crédito reduz
> o saldo da **fatura**, que é de todos eles. **Fail-closed onde o alvo não
> existe.** ⚠️ **Um setor fora do alcance basta para recusar**, exatamente como
> na guarda 4 do void.
>
> 🔴 **É a única regra de alçada desta fase que nasceu sem prova, e agora tem
> uma:** a asserção do `'sem_titulo'` no caso 8 (§11.2), **com as duas âncoras**.
> ⚠️ **Sem ela, uma implementação que simplesmente PULASSE a guarda 8 quando não
> há título passa em todo o resto do caso** — e o operador de um setor credita o
> saldo de uma fatura que é de dois.

**Guarda 9:** `p_valor` **maior que o TETO** → `22023`, com o teto na mensagem.
🔴 **E o teto tem DUAS formas, uma por estado da fatura:**

| Estado | Teto | Mensagem |
|---|---|---|
| a fatura **tem** título (o escolhido, ou o único) | **o saldo daquele TÍTULO** — soma dos itens dele menos os créditos com aquele `titulo_id` | *"o crédito não pode passar do saldo deste título, que é R$ X"* |
| 🔴 **a fatura NÃO tem título nenhum** — todos os `fatura_itens.transacao_id` nulos | **o saldo da FATURA** — `total` menos **todos** os créditos dela | *"esta fatura não tem título no caixa; o crédito não pode passar do saldo dela, que é R$ X"* |

> ### 🔴 Sem a segunda forma, o efeito `'sem_titulo'` é INALCANÇÁVEL
>
> ⚠️ **A versão de 06/09 media sempre contra *"o saldo do título escolhido"*.**
> Numa fatura sem título nenhum esse saldo é **zero**, e **todo** crédito
> positivo era recusado pelo teto — o efeito `'sem_titulo'` estava previsto
> na tabela de efeitos, no `check` da coluna `efeito` (§5.4), na constraint
> `fatura_creditos_titulo_coerente` e numa asserção do caso 8, **e nenhuma
> chamada podia chegar até ele**.
>
> 🔴 **A escolha entre "o efeito não existe" e "as guardas estão erradas" é pelo
> domínio, e não é apertada:** o título é do **caixa gerencial** e pode ser
> apagado à mão pela tela de Lançamentos (**dívida 190**); a **fatura** continua
> existindo, continua sendo o documento e continua tendo saldo a creditar. **O
> cliente que negocia um abatimento sobre uma fatura cujo lançamento alguém
> apagou tem direito à nota de crédito** — ela é o documento, não o lançamento.
> **Recusá-la deixaria a única saída ser anular e reemitir a fatura, que é
> falsear o histórico.**
> ⚠️ **E o teto é do saldo da FATURA de propósito** — sem ele, uma fatura sem
> título aceitaria crédito acima do que foi cobrado. **A porta continua fechada
> do lado do dinheiro.**

**Guarda 10:** o título existe, não está efetivado e **foi alterado à mão** →
`55000` (**mesma frase do void, NÃO a mesma expressão** — ver abaixo).

> ### 🔴 N4 obriga a escolher o título, e a RPC RECUSA distribuir sozinha
>
> Com um título por vencimento, *"creditar a fatura"* deixou de ser uma frase
> completa: uma fatura de três vencimentos tem **três saldos**. **As três saídas
> possíveis, e por que só uma serve:**
>
> | Saída | Veredito |
> |---|---|
> | **Distribuir o crédito entre os títulos** (proporcional, ou do mais antigo para o mais novo) | 🔴 **Recusada.** É a RPC **decidindo dinheiro pelo operador** — e as duas regras plausíveis dão resultados diferentes, sem que ninguém tenha escolhido. Pior: um crédito distribuído produz **N efeitos diferentes** (um título reduzido, outro removido), e `fatura_creditos.efeito` é **um** valor |
> | **Creditar sempre a fatura inteira** | 🔴 **Recusada.** Volta a proibir o abatimento parcial, que é a razão de N4 existir |
> | 🔴 **Exigir o título** | **É esta.** `p_titulo` é obrigatório onde há ambiguidade e dispensável onde não há |
>
> ⚠️ **Quem quiser creditar dois títulos emite DUAS notas de crédito** — o que é
> o certo: são dois abatimentos, com dois números e dois motivos. **Dívida 206.**

🔴 **A expressão da guarda 10 é `transacoes.valor <> saldo_do_TÍTULO_antes_deste_crédito`,
e NUNCA `<> faturas.total`.** O saldo do título é **a soma dos itens que apontam
para ele** menos **os créditos já emitidos contra ele**
(`fatura_creditos` com aquele `titulo_id`) — a mesma conta da guarda 9. A perna
da data compara com **o vencimento daquele título**, não com um vencimento da
fatura, que não existe mais (§5.2).

⚠️ **Copiar a expressão do void torna o SEGUNDO crédito impossível, e o erro
acusa uma edição que ninguém fez.** Um crédito parcial de R$ 300 sobre um título
de R$ 1.000 **reduz `transacoes.valor` para 700** — é a segunda linha da tabela
de efeitos, logo abaixo. A partir daí `valor <> total` é **verdade permanente e
legítima**, e um segundo crédito legítimo morreria em `55000` dizendo *"o título
desta fatura foi alterado à mão no caixa"* sobre um valor que **a própria RPC
escreveu**.

🔴 **E N4 acrescentou uma SEGUNDA forma de errar a mesma guarda:** comparar o
título contra `faturas.total` numa fatura de três títulos acusa adulteração em
**todos os três, sempre, desde a emissão** — a fase pararia de creditar
completamente. **A conta é sempre por título.**

🔴 **A razão de a expressão do void poder ser mais simples é uma condição que só
ele tem:** `cancelar_fatura` exige **nenhum crédito emitido** (§9.1, condição 3),
logo lá o saldo de cada título **é** a soma dos itens dele, sempre. **Aqui não é,
e é justamente por isso que a nota de crédito existe.** ⚠️ **Quem "unificar por
simetria" as duas expressões quebra a de cá.**

🔴 **O efeito no dinheiro — as quatro pernas, e é aqui que a distinção do
mercado vira código:**

⚠️ **A tabela abaixo lê "o título" como o TÍTULO ESCOLHIDO** (`p_titulo`, ou o
único da fatura), nunca a fatura inteira. **Os outros títulos da mesma fatura não
são tocados por este crédito.**

| Estado do título | O que a RPC faz | `efeito` gravado |
|---|---|---|
| o título escolhido **não existe** — todos os `fatura_itens.transacao_id` da fatura são nulos (dívida 190) | nada no caixa | `'sem_titulo'` |
| existe, **`efetivada = false`**, e o crédito **é menor** que o valor pendente | 🔴 **reduz** `transacoes.valor` pelo crédito | `'titulo_reduzido'` |
| existe, **`efetivada = false`**, e o crédito **zera** o pendente | 🔴 **apaga a `transacao`** (previsão não realizada) | `'titulo_removido'` |
| existe, 🔴 **`efetivada = true`** (o dinheiro **entrou**) | 🔴 **cria uma `transacao` de SAÍDA, `efetivada = false`**, no valor do crédito, gravada em `fatura_creditos.transacao_id` | `'devolucao_criada'` |

🔴 **A primeira linha só é alcançável por causa das guardas 7 e 9 corrigidas
acima** — `p_titulo` nulo é legítimo na fatura de zero títulos, e o teto ali é o
saldo da **fatura**. ⚠️ **Quem "endurecer" qualquer uma das duas de volta apaga
esta linha da tabela sem apagar o valor `'sem_titulo'` do `check` de §5.4**, e a
fase volta a ter um efeito documentado que nenhuma chamada produz.

> ### 🔴 A ORDEM DE ESCRITA, e ela não é detalhe de implementação
>
> **Em toda perna, o `insert` em `fatura_creditos` vem ANTES de tocar o caixa**,
> e as três colunas de trilha (§5.4) são preenchidas **do título como ele está
> agora**: `titulo_vencimento` e `titulo_setor_id` do título resolvido pela
> guarda 7, `titulo_valor_antes` = **o saldo que a guarda 9 acabou de calcular**.
>
> 🔴 **Na perna `'titulo_removido'` a ordem é obrigatória por duas razões
> diferentes, e nenhuma delas é gosto:**
> **(1)** invertida, o `insert` apontaria `titulo_id` para uma `transacao` já
> apagada e morreria em **`23503`**;
> **(2)** feita na ordem certa, o `delete` dispara o `on delete set null` e
> **zera o `titulo_id` da linha recém-gravada** — o crédito continua sabendo
> **qual** título zerou porque o snapshot já está lá. ⚠️ **Este `titulo_id` nulo
> é ESPERADO e é o estado final da linha**, e é o que a asserção da trilha no
> caso 8 (§11.2) prova.
>
> ⚠️ **Na perna `'devolucao_criada'` a saída nasce depois do crédito também**,
> porque `fatura_creditos.transacao_id` é a coluna que a aponta — é `insert` e
> depois `update`, ou o `id` da saída obtido por `returning` antes do `insert` do
> crédito. **Qualquer das duas serve; o que não serve é gravar o crédito por
> último e perder o vínculo por uma FK que já disparou.**

#### 🔴 A `transacao` de saída da `'devolucao_criada'` — os cinco campos, escritos

**Sem isto, cada implementador inventa a sua** — e duas devoluções da mesma
empresa sairiam em contas e datas diferentes. **Não há parâmetro novo na
assinatura:** todos os cinco campos saem do que a fatura já tem.

| Campo | Valor | Por quê |
|---|---|---|
| `conta_id` | 🔴 **a `conta_id` da própria `transacao` de ENTRADA** que está sendo creditada | o dinheiro entrou naquela conta; devolver por outra faria o saldo das duas mentir. **É a única perna em que a devolução tem fonte, e é por isso que ela só existe quando o título existe** |
| `data` | 🔴 **`current_date`** — e **não** o vencimento do título creditado | a devolução é uma obrigação que **nasce hoje**, não uma promessa antiga. Datá-la no vencimento a jogaria no passado, onde ela apareceria como conta a pagar **já vencida** no instante em que nasce |
| `descricao` | `'Devolucao - Fatura #' \|\| v_numero \|\| coalesce(' - ' \|\| v_cliente, '')` | molde literal da entrada (§8.4), com o verbo trocado. ⚠️ **ASCII puro** (§5.0) |
| `tipo` / `efetivada` | `'saida'::public.tipo_transacao`, `efetivada = false` | é **conta a pagar**: aparece nas contas a pagar e some quando alguém a pagar |
| `criado_por` | `v_uid` | trilha, imutável depois (`trg_autoria_imutavel`) |
| `setor_id` | 🔴 **o `setor_id` do TÍTULO creditado, EXPLÍCITO** (N5 — a fatura não tem setor) — mais o `update ... set setor_id = null` quando ele for nulo | idêntico a §8.4, e **pelo mesmo motivo**. ⚠️ **A devolução tem de cair no setor que recebeu a receita**, e é o título que sabe qual é |

🔴 **A compensação de `setor_id` nulo é OBRIGATÓRIA aqui também, e o erro custa
mais que na entrada.** `trg_preencher_setor` respeita valor não nulo
(`0031:123-125`), mas **com o setor do título nulo o curto-circuito não
acontece** e `0031:143-146` grava o setor de `auth.uid()` — **que aqui é quem
emitiu o crédito**. ⚠️ **O efeito é uma DESPESA lançada no setor do emissor**: a
DRE dele ganha uma devolução que não é dele, e a do setor certo não a vê. **É o
risco 2 de §12 pela segunda porta**, e a linha é igualmente fácil de omitir por
parecer redundante.

🔴 **A quarta linha é a decisão inteira, e ela é o inverso do void.** Quando o
dinheiro entrou, **a entrada NÃO é tocada** — nem apagada, nem reduzida. O que
nasce é a **devolução a pagar**: uma saída pendente, que aparece nas contas a
pagar e some quando for paga. **Dinheiro que entrou não se desfaz; ele volta por
outra linha.**

⚠️ **E é por isso que o contra-lançamento — proibido em `cancelar_pedido`
(`0054:725-732`) — é o CERTO aqui, e a diferença não é de gosto:** lá a linha
apagada era uma **previsão não realizada**; aqui a receita **foi reconhecida** e
o dinheiro **entrou**. Apagar seria destruir a trilha do que entrou, que é
exatamente o que a tabela de §9.1 proíbe. 🔴 **Quem "unificar por simetria" as
duas regras quebra uma das duas** — está escrito dentro da função, e não só
aqui.

**O retorno:** `{numero, efeito, saldo_do_titulo, saldo_da_fatura}` — 🔴 **os
DOIS saldos, e a chave `saldo` sozinha não existe mais** (N4). `saldo_do_titulo`
é o que sobra **naquele** título depois deste crédito; `saldo_da_fatura` é
`total` menos **todos** os créditos. ⚠️ **Uma chave só obrigaria a tela a
adivinhar de qual saldo ela está falando**, e as duas frases são diferentes: *"o
título de outubro ficou em R$ 700"* não é *"a fatura ainda tem R$ 4.700 a
creditar"*.

> ### 🔴 `saldo_do_titulo` é `null` no `'sem_titulo'`, e NÃO `0.00`
>
> **A chave é obrigatória em todos os quatro efeitos** (§5.7 proíbe chave
> ausente), **mas o valor dela não é o mesmo nos quatro**, e a régua é de
> domínio: 🔴 **`saldo_do_titulo` responde *"quanto AQUELE título ainda é a
> receber depois deste crédito"*** — e a pergunta **não tem resposta numérica
> quando título nenhum existe**.
>
> | `efeito` | `saldo_do_titulo` | Por quê |
> |---|---|---|
> | `'titulo_reduzido'` | o **novo** `transacoes.valor`, ainda pendente | é o que sobrou a receber |
> | `'titulo_removido'` | 🔴 **`0.00`** | o pendente **chegou a zero**, e foi isso que apagou a linha. **Zero aqui é fato, não ausência** |
> | `'devolucao_criada'` | o `transacoes.valor` do título, **inalterado** | o título foi **recebido** e o crédito não o toca (§9.1): quem carrega o valor deste crédito é a devolução |
> | `'sem_titulo'` | 🔴 **`null`** (JSON `null`, a chave **presente**) | não há título. **Não há saldo** |
>
> 🔴 **`0.00` no `'sem_titulo'` seria uma MENTIRA de tela**, e da pior espécie:
> o aviso diria *"o saldo do título caiu para R$ 0,00"* sobre um título que
> **nunca esteve no caixa** — indistinguível, para quem lê, do
> `'titulo_removido'`, que é o fato oposto. **É a mesma confusão que §5.4 gasta
> uma coluna inteira (`efeito`) para não deixar acontecer**, reintroduzida pela
> porta do retorno.
>
> ⚠️ **E isso muda a ASSINATURA em TypeScript, não só o SQL:**
> `saldo_do_titulo: number | null` em `types/database.ts` e em
> `services/faturamento.ts` (§10.5). **Tipar como `number` com strict ligado faz
> a tela tratar `null` como número** e imprimir `R$ 0,00` ou `R$ NaN`, que é
> exatamente o defeito voltando pela porta do front. 🔴 **`saldo_da_fatura`
> continua `number` puro nos quatro** — a fatura sempre existe.
> **A prova é a asserção do `'sem_titulo'` no caso 8** (§11.2).

A tela compõe o aviso a partir de `efeito`:

| `efeito` | Aviso |
|---|---|
| `'titulo_reduzido'` | *"Crédito 1 emitido — o título que vence em DD/MM caiu para R$ X."* |
| `'titulo_removido'` | *"Crédito 1 emitido — o título que vence em DD/MM foi removido do caixa."* ⚠️ **e, se a fatura tiver outros títulos, a segunda metade:** *"os demais títulos desta fatura continuam a receber."* |
| `'devolucao_criada'` | *"Crédito 1 emitido — a fatura já tinha sido recebida: uma **devolução de R$ X** entrou nas contas a pagar."* |
| `'sem_titulo'` | *"Crédito 1 emitido — esta fatura não tinha título no caixa; nada mudou nas contas."* |

⚠️ **Crédito NÃO descarimba `faturada_em`.** A competência **foi** faturada; o
que mudou foi quanto se deve. Descarimbar permitiria faturar o mesmo mês de novo
— dupla cobrança pela porta dos fundos.

---

## 10. UI

### 10.1 🔴 Uma aba nova — e o que ela custa, exatamente

**`Faturamento` entra ao FIM do grupo `operacao`**, logo depois de "Contratos"
(`app/src/features/empresa/itensDeNavegacao.ts:82`), pelo mesmo motivo escrito
ali para os 10º, 11º e 12º itens: **ao fim do grupo, e não intercalado**, para
que **nenhum item existente mude de posição**.

🔴 **A contagem de nav sobe de 11/12 para 12/13**, e as asserções existem:

| Onde | O que muda |
|---|---|
| `app/tests/visual-empresa/nav-por-permissao.spec.ts:65` (título) e `:71` | **11 → 12** (sem `gerir_pessoas`) |
| `app/tests/visual-empresa/nav-por-permissao.spec.ts:96` (título) e `:104` | **12 → 13** (com `gerir_pessoas`) |
| `itensDeNavegacao.ts` (docblock) | o parágrafo do **13º item**, no molde dos anteriores |

⚠️ **O plano tem de fazer um `grep` por essas contagens em toda a suíte antes de
mudar duas linhas** — `nav-gaveta.spec.ts` e `empresa-shell.spec.ts` também
tocam a nav, e uma contagem esquecida é vermelho no fecho, não na tarefa.

🔴 **A aba nasce FUNCIONAL — sem `emDesenvolvimento`.** Ela tem apuração,
seleção, **prévia** e emissão desde o primeiro dia.

🔴 **E a tela de CARGOS ganha dois checkboxes (N1), ao contrário do que esta
seção prometia.** `faturar` e `creditar_fatura` entram na lista de verbos com
rótulo em linguagem de gente — *"Emitir faturas"* e *"Anular faturas e emitir
notas de crédito"* — e **`permissoes.spec.ts` e `VERBOS_DO_ADMIN_HOJE`
(`app/tests/migration-0050.spec.ts:86`) mudam junto** (§5.10-B). ⚠️ **Este é o
item da lista de fecho (§11.5) que o compilador não denuncia de jeito nenhum:**
o verbo existe no banco, o Admin o tem, e a tela simplesmente **não o oferece a
mais ninguém** — o sintoma é *"não consigo dar permissão de faturar ao meu
financeiro"*, meses depois.

### 10.2 A aba `/empresa/faturamento` — `10.2`

**Uma tela, três blocos, e nenhum deles é um dashboard:**

1. **O filtro de período** — dois campos de data (`de`, `até`), com padrão
   *"vencimento até o fim deste mês"*. 🔴 **Datas montadas por `split` da string
   ISO, nunca `new Date(iso)`** — em UTC-3 o `new Date` desloca um dia, e a
   competência de janeiro vira dezembro;
2. 🔴 **A lista, agrupada por CLIENTE** (N5) — por grupo: o cliente, e **dentro
   dele as cobranças faturáveis quebradas por contrato**, cada uma com
   competência, vencimento, **setor** e valor; o **total do grupo**; e um botão
   **"Emitir fatura"**. Seleção por checkbox, com o grupo inteiro
   pré-selecionado. ⚠️ **O setor aparece na linha porque é ele que decide a
   alçada** (§8.2, guarda 4): um grupo com um setor fora do alcance vem com o
   botão **desabilitado e o motivo escrito**, nunca com as linhas escondidas —
   esconder faria o total do grupo mentir;
3. **O bloco de faturas do período** — 🔴 **as faturas com AO MENOS UM TÍTULO
   VENCÍVEL no intervalo**, com status, total e 🔴 **o estado de CADA TÍTULO**
   (N4), nunca um estado só para a fatura.

> ### 🔴 O EIXO DOS TRÊS BLOCOS É O VENCIMENTO, e nenhum deles lê `emitida_em`
>
> ⚠️ **A versão de 06/09 dizia *"o que já foi emitido no intervalo"*, e dois
> implementadores liam duas coisas** — um filtrava por `faturas.emitida_em`,
> outro por `faturas.primeiro_vencimento` (que é o que o índice 4 de §5.5
> sugeria). **As duas leituras estão erradas, e cada uma perde um caso real:**
>
> | Leitura | O que ela perde |
> |---|---|
> | `emitida_em` no intervalo | a fatura **emitida em setembro** com título vencendo em **outubro** some da apuração de outubro — justamente o mês em que o dinheiro é esperado |
> | `primeiro_vencimento` no intervalo | 🔴 **com N4 a fatura tem N vencimentos:** a de outubro/novembro/dezembro aparece **só na apuração de outubro**, e os títulos de novembro e dezembro somem dos meses deles |
>
> 🔴 **A régua, e ela é de domínio: `10.2` é *apuração do PERÍODO*, e período se
> mede pelo que VENCE nele.** O bloco 2 já lê `contrato_cobrancas.vencimento`
> (§6.3) e o filtro se chama *"vencimento até o fim deste mês"*: **os três blocos
> leem o mesmo eixo**, e a apuração fecha.
>
> **Concretamente:** a consulta parte de `fatura_itens` — `espaco_id`,
> `vencimento between de and ate`, **pelo índice 10 de §5.5** —, agrupa por
> `(fatura_id, vencimento, setor_id)` (a régua de título de §8.4) e traz a fatura
> por join, descartando `status = 'cancelada'`. ⚠️ **A fatura aparece UMA VEZ,
> com os títulos DAQUELE intervalo destacados** — os demais títulos dela ficam
> visíveis ao abrir, e não somem: esconder metade de um documento é o defeito que
> §5.8 já recusa do lado da leitura.
> ⚠️ **`idx_faturas_primeiro_vencimento` (índice 4) NÃO serve este filtro** e não
> foi escrito para ele: ele é da ordenação e da lista.

⚠️ **Estado vazio honesto:** *"Nenhuma cobrança a faturar neste período."* — e
**não** *"nada encontrado"*, que confunde filtro vazio com base vazia.

🔴 **A lista degrada por `ehTabelaAusente`** (`PGRST202`/`42883`), como as
outras. ⚠️ **Mas o embed novo NÃO degrada:** `PGRST200` **não** está entre os
códigos que `ehTabelaAusente` trata — ver §10.7.

### 10.3 A seção 6 da ficha do contrato

**A `0058` acrescentou a seção 5** (plano de cobrança + aditivos). **Esta fase
acrescenta a 6, e NÃO renumera as cinco.**

🔴 **O que ela mostra, e a leitura mudou de eixo com N5:** as faturas que
**contêm ao menos um item deste contrato** — não mais *"as faturas do
contrato"*, porque `faturas.contrato_id` não existe. A consulta parte de
`fatura_itens` por `contrato_id` (índice 3b de §5.5) e traz a fatura por join.
⚠️ **E a coluna de valor mostra DUAS coisas:** o total da fatura **e** quanto
dela é deste contrato. **Mostrar só o total faria uma fatura consolidada parecer
uma cobrança gigante de um contrato pequeno.**

> ### 🔴 MAIS a UNIÃO com as faturas EMITIDAS DESTA FICHA — sem ela a promessa quebra
>
> ⚠️ **A leitura por item, sozinha, perde exatamente a fatura que esta seção
> promete.** O operador clica *"Emitir fatura"* aqui para cobrar **uma multa
> isolada** (o caso que §6.4 nomeia e que o botão existe para atender, mais
> abaixo nesta seção): todos os itens são **avulsos**, todos com `contrato_id`
> **nulo** — e a fatura recém-emitida **não aparece na tela em que foi gerada**.
> **Emitiu e sumiu.**
>
> 🔴 **A consulta é a UNIÃO de duas pernas, e nenhuma cobre a outra:**
>
> | Perna | Índice | O que ela traz |
> |---|---|---|
> | `fatura_itens.contrato_id = <este contrato>` | **3b** | as faturas que **cobram** este contrato — inclusive as emitidas **da aba** (porta B), que é o caso comum do dia 1º |
> | 🔴 `faturas.emitida_do_contrato_id = <este contrato>` | **3c** | as faturas **emitidas desta ficha**, inclusive as **só de avulsos** (§5.2) |
>
> ⚠️ **A união é por `faturas.id`** — uma fatura emitida daqui **e** com itens
> daqui aparece **uma vez**, não duas.
> 🔴 **E a coluna *"quanto desta fatura é deste contrato"* continua sendo a soma
> dos ITENS deste contrato**, que numa fatura só de avulsos é **zero** — e o
> rótulo ali é *"nenhum item de plano — emitida desta ficha"*, e **não** um
> `R$ 0,00` seco, que pareceria defeito. **A união muda quais faturas aparecem;
> ela não muda a conta.**

Por fatura: número, data de emissão, total, **status**, os **títulos** e os
créditos.

🔴 **Os estados são POR TÍTULO (N4), e são CINCO** — eram quatro até a auditoria
de 07/09, **e o quinto existe para o aviso do quarto não mentir**:

| Estado | Quando | Tom |
|---|---|---|
| *"a receber — vence em DD/MM"* | a transação daquele título existe, `efetivada = false` | neutro |
| *"recebido"* | `efetivada = true` | positivo |
| 🔴 *"creditado — a nota de crédito N zerou este título"* | existe em `fatura_creditos` uma linha com `efeito = 'titulo_removido'` e `(titulo_vencimento, titulo_setor_id)` **iguais aos deste título** (§5.4) | recolhido |
| 🔴 *"título a receber removido do caixa — o valor não aparece em nenhuma previsão"* | `transacao_id` nulo nos itens daquele vencimento, numa fatura **`'emitida'`**, 🔴 **e NENHUM crédito `'titulo_removido'` apontando para ele** | ⚠️ **aviso** (§5.1) |
| *"anulada"* | `status = 'cancelada'` | recolhido |

🔴 **A ORDEM DAS PERGUNTAS É PARTE DO ESTADO, e é a mesma lição de §10.6:**
*"a fatura está anulada?"* → *"existe crédito que removeu este título?"* →
*"o `transacao_id` é nulo?"*. **Depois do terceiro `if`, a pergunta do crédito
nunca dispara** — os dois casos têm `transacao_id` nulo, o de cima vence, e a
nota de crédito é lida como *"alguém apagou o lançamento à mão"*.

> ### 🔴 SEM O QUINTO ESTADO, A TELA GRITA FALHA PARA UMA OPERAÇÃO REGULAR
>
> ⚠️ **O aviso do quarto estado dizia *"o valor não aparece em nenhuma
> previsão"* para QUALQUER título sem transação numa fatura emitida** — e o
> efeito `'titulo_removido'` de uma nota de crédito **apaga a transação de
> propósito** (§9.3). **O operador que acabou de emitir um crédito integral,
> pela porta da própria ficha, veria a tela acusar dinheiro sumido do caixa
> pelo ato que ele mesmo acabou de fazer** — e o próximo leitor abriria um
> chamado sobre uma operação correta.
>
> 🔴 **É o mesmo defeito que esta fase já consertou uma vez, em Vendas:** o
> rótulo *"recebível removido"* passaria a mentir sobre a substituição da D3, e
> o conserto foi **gravar o fato** — a coluna `substituida_por_fatura_id`
> (§5.6). **Aqui é a mesma cura pela mesma razão: a distinção vem de DADO
> GRAVADO — a linha de `fatura_creditos` com o seu `efeito` e o seu snapshot do
> título —, nunca de adivinhação sobre um `transacao_id` nulo.**
>
> ⚠️ **E é por isso que o quinto estado depende do conserto de §5.4:** depois do
> `delete`, `fatura_creditos.titulo_id` é **nulo**, e um `join` por ele não acha
> nada. **Quem casa o crédito com o título é o par `(titulo_vencimento,
> titulo_setor_id)`** — o mesmo par que identifica um título em §8.4. **Sem as
> colunas de trilha, este estado é impossível de calcular.**
>
> 🔴 **O quarto estado continua existindo, e continua sendo aviso:** ele é a
> dívida 190 — o lançamento apagado à mão pela tela de Lançamentos —, e **essa
> continua sendo uma anomalia que merece alarme.** ⚠️ **O que mudou é que ele
> deixou de acusar a nota de crédito.**

🔴 **NÃO existe um estado agregado da fatura, e a ausência é decisão.** Uma
fatura de três títulos pode ter um recebido, um pendente e um removido do caixa;
qualquer palavra única ali seria falsa para dois terços do dinheiro. **A ficha
lista os títulos, um por linha, com o vencimento na frente.**

🔴 **O quarto NÃO reusa o rótulo *"recebível removido"* de
`PedidosDoEspaco.tsx`**, e o motivo está em §5.1: lá é estado benigno, aqui é
dinheiro que sumiu da previsão.

**Os botões, e cada linha da tabela carrega o próprio estado** — 🔴 **nunca
dependendo da linha de cima**, que é a lição da segunda auditoria da `0058`:

| Botão | Só aparece se |
|---|---|
| **"Emitir fatura"** (na seção 5, sobre as cobranças) | 🔴 **`podeFaturar`** (verbo `faturar`, N1) **e** contrato em curso **ou** `'encerrado'` — 🔴 **e NADA MAIS** |
| **"Anular fatura"** | 🔴 **`podeCreditarFatura`** (verbo `creditar_fatura`, N1) **e** `status = 'emitida'` **e** 🔴 **NENHUM título recebido** (N4) **e** sem créditos — ⚠️ **e NÃO mais "fatura do mês corrente"** (N2) |
| **"Emitir nota de crédito"** | 🔴 **`podeCreditarFatura`** **e** `status = 'emitida'` **e** saldo creditável > 0 |

🔴 **Os dois verbos separam os botões, e é a segregação de N1 aparecendo na
tela:** quem tem `faturar` e não tem `creditar_fatura` vê *"Emitir fatura"* e
**não vê** os outros dois. ⚠️ **`podeGerir` (de `gerir_contratos`) não gateia
mais nenhum destes três** — quem ficar com ele nos botões deixa a segregação
inteira só no banco, e o sintoma é um botão que sempre recusa.

🔴 **"Emitir fatura" NÃO exige cobrança faturável, e a exigência que estava aqui
contradizia §6.4.** Uma fatura pode ser **só de avulsos** — multa isolada, taxa de
setup, ressarcimento —, o banco a aceita (a guarda 8 barra só quando as **DUAS**
listas estão vazias, §8.2) e §6.4 a nomeia como caso de uso. Preso a *"há ao menos
uma cobrança faturável"*, o botão sumiria **exatamente** do contrato que mais
precisa dele: o encerrado, com o plano todo faturado e uma multa a cobrar. **A
régua do botão é ALÇADA e STATUS; o que entra na fatura é assunto do diálogo.**

⚠️ **Sem cobrança faturável o diálogo abre assim mesmo**, com a lista vazia e o
campo de avulso pronto, e o estado vazio dela diz *"Nenhuma cobrança a faturar —
esta fatura sairá só com os itens avulsos que você lançar."* **Emitir com as duas
listas vazias é recusado pelo banco** (guarda 8, `22023`, traduzido por
`traduzirErroDeFatura`): a tela **não repete a guarda**, ela só não esconde a
porta.

⚠️ **Nenhum botão de enviar ao cliente** (§1.1). **Nem desabilitado.**

### 10.4 As puras — `app/src/lib/faturamento.ts` (arquivo novo)

| Função | O que faz |
|---|---|
| `totalDosItens(itens)` | soma em **centavos inteiros** (`Math.round(v * 100)`), devolvendo reais. `null`/`[]` → **0** |
| `saldoCreditavelDaFatura(fatura, creditos)` | `total - soma dos créditos`, em centavos. Nunca negativo |
| 🔴 `titulosDaFatura(itens)` (N4) | agrupa os itens por **`(vencimento, setor_id)`** e soma — a **mesma régua de §8.4**, e é a pura que a ficha e o diálogo de crédito usam para listar os títulos. ⚠️ **Agrupar só por vencimento aqui faz a tela mostrar UM título onde o banco criou DOIS**, e o crédito passa a apontar para o título errado. 🔴 **O `TituloDaFatura` que ela devolve CARREGA `transacao_id` e `transacao: { efetivada } \| null`**, propagados do grupo: §8.4 carimba **o mesmo `transacao_id`** em todos os itens de um grupo, e a fonte na tela é o embed `transacao:transacoes(efetivada)` de `listarItensDaFatura` (§10.5, **para-um → OBJETO**). **O título É o recebível; separar o estado dele do título é o que obriga a tela a inventar conversão.** ⚠️ **Itens do mesmo grupo com `transacao_id` DIFERENTES devolvem o título com os dois campos NULOS** — dado incoerente vira o estado de aviso, nunca um palpite pelo primeiro item |
| 🔴 `saldoDoTitulo(titulo, creditos)` (N4) | soma dos itens daquele título **menos os créditos cujo par `(titulo_vencimento, titulo_setor_id)` é o deste título** — 🔴 **na TELA a chave é o snapshot, NUNCA o `titulo_id`** (§5.4): o efeito `'titulo_removido'` apaga a transação e o `on delete set null` **zera o ponteiro**, então uma conta por `titulo_id` deixa de abater exatamente o crédito que a tela existe para explicar. ⚠️ **É a MESMA conta da guarda 9 de §9.3, com a chave do outro contexto** — *"o ponteiro serve ao cálculo, o snapshot serve ao histórico"*: **dentro da RPC o `titulo_id` vale, porque ali o título ainda existe; na tela ele já pode estar nulo.** ⚠️ **Numa fatura SEM título nenhum quem manda é `saldoCreditavelDaFatura`**, que é a segunda forma do teto da guarda 9 (§9.3): as duas puras são as duas linhas daquela tabela, e usar a errada faz o diálogo oferecer zero onde o banco aceita |
| `cobrancasFaturaveis(cobrancas, ate)` | as **não canceladas**, **não faturadas**, com `vencimento <= ate`. `null`/`[]` → `[]` |
| 🔴 `estadoDoTituloDaFatura(fatura, titulo, creditos)` | os **cinco** estados de §10.3, como união de strings — 🔴 **por título**, e **na ordem de perguntas de lá**. ⚠️ **O terceiro parâmetro (`creditos`) é obrigatório e é o conserto do alarme falso:** sem os créditos da fatura, a função não tem como distinguir *"a nota de crédito zerou este título"* de *"alguém apagou o lançamento à mão"*, e chama a primeira de falha grave. 🔴 **O casamento é pelo par `(titulo_vencimento, titulo_setor_id)` do crédito**, nunca por `titulo_id` — que a própria RPC zera ao apagar a transação (§5.4). 🔴 **A transação NÃO é parâmetro à parte: ela viaja dentro do `titulo`** (`titulo.transacao`), porque um recebível sem o próprio estado de recebimento é meio objeto — e um parâmetro que repete um campo do argumento ao lado é o mesmo defeito do `hoje` inerte, com dois chamadores e duas verdades. ⚠️ **`'titulo_reduzido'` NÃO produz estado novo:** o título continua existindo, com valor menor, e continua *"a receber"* |
| `rotuloDeStatusDeFatura(status)` | o texto; **valor desconhecido devolve o próprio valor**, nunca string vazia — molde de `rotuloDeSituacao` (`lib/contratos.ts:330`) |
| `podeAnularFatura(fatura, titulos, creditos)` | 🔴 **as TRÊS condições de §9.1** (N2 tirou a quarta), para gatear o botão. 🔴 **`titulos` é `readonly TituloDaFatura[]` — o retorno de `titulosDaFatura`, sem transformação nenhuma**, e é dali que sai *"nenhum título recebido"* (`titulo.transacao?.efetivada`). ⚠️ **O parâmetro `hoje` SAIU** — sem régua de calendário ele não tem o que fazer ali, e um parâmetro inerte é o próximo a ser usado errado |

🔴 **NÃO existe uma pura de pro rata.** A conta é do servidor (§7.4), e uma cópia
dela no cliente seria a regra em dois idiomas — o que B14 proíbe e a dívida 103
já cobra. ⚠️ **A verificação disso é um `grep` no fecho**, não um teste: um
`grep` por `pro_rata`/`proRata` em `app/src/` que **não** ache nenhuma divisão
por dias. **Não se escreve teste para provar que uma função não existe.**

⚠️ **`podeAnularFatura` DUPLICA as guardas 5–7 do banco** (eram 5–8 antes de N2),
e a duplicação é consciente — é a mesma classe de `podeAditarContrato` (`0058`, §9.3). **Quem
decide é o banco**; a pura só evita oferecer um botão que a RPC vai recusar.
**Dívida 200.**

### 10.5 Serviços, hooks e tipos

- **`services/faturamento.ts`** (novo): `listarFaturasDoContrato` (🔴 **as DUAS
  pernas de §10.3 — por `fatura_itens.contrato_id` (N5) UNIDAS às de
  `faturas.emitida_do_contrato_id`, deduplicadas por `faturas.id`**; ⚠️ **uma
  perna só perde a fatura que ESTA ficha emitiu só de avulsos**),
  `listarFaturasDoCliente`,
  `listarFaturasDoPeriodo` (🔴 **filtra por `fatura_itens.vencimento`, NUNCA por
  `emitida_em` nem por `primeiro_vencimento`** — §10.2),
  `listarItensDaFatura` — 🔴 **com o embed `transacao:transacoes(efetivada)`,
  relação *para-um*, que volta como OBJETO.** É a **única** fonte do estado de
  recebimento do título (`titulosDaFatura` o propaga para o `TituloDaFatura`,
  §10.4), e sem ela a ficha não sabe o que já entrou.
  ⚠️ **A `Relationships` de `fatura_itens` em `types/database.ts` tem de
  declarar a FK `fatura_itens_transacao_id_fkey`** — sem ela o embed não resolve
  no tipo e a saída vira `GenericStringError`, **e o conserto é no arquivo de
  tipos, nunca um `as` no serviço**;
  `listarCreditosDaFatura`,
  `previaDeFatura`, `emitirFatura`, `cancelarFatura`, `emitirCreditoDeFatura`.
  🔴 **`select` com colunas nomeadas, nunca `*`** — `*` faria trafegar coluna
  que a tela não mostra;
  ⚠️ **E `listarCreditosDaFatura` nomeia as TRÊS colunas de trilha**
  (`titulo_vencimento`, `titulo_setor_id`, `titulo_valor_antes`, §5.4): é delas
  que o quinto estado do título sai (§10.3). 🔴 **Esquecê-las não levanta erro
  nenhum** — o crédito chega sem elas, o casamento por `(vencimento, setor)`
  nunca acha nada, e a ficha volta a acusar *"removido do caixa"* em cima de uma
  nota de crédito. **É a mesma família do embed lido com `?.[0]`: passa em toda
  a suíte de rede mockada e só aparece na tela;**
- 🔴 **As QUATRO RPCs consomem o retorno.** `previaDeFatura`, `emitirFatura` e
  `emitirCreditoDeFatura` devolvem **objetos**, não números: o corpo faz
  `const { data, error } = await supabase.rpc(...)` e **retorna o `data`
  tipado**. ⚠️ **O TypeScript não reclama de quem ignora um retorno** — foi
  exatamente esse o defeito que a `0058` §9.4 pegou em `encerrarContrato`, e ele
  volta aqui em triplo;
- **Hooks:** `useFaturasDoContrato(contratoId)`, `useFaturasDoCliente(clienteId)`,
  `useFaturasDoPeriodo(de, ate)`, `useCobrancasFaturaveis(de, ate)`, e as
  mutações, **sem update otimista** (mostrar "fatura emitida" e reverter depois
  que o banco recusou por alçada seria mentir sobre autorização).
  🔴 **A prévia é `useMutation`, e NÃO `useQuery`.** Ela é `security definer`,
  tem guardas que levantam `42501` e depende de uma seleção que o usuário está
  montando: como query ela dispararia a cada clique de checkbox, encheria o cache
  de resultados que o próximo clique invalida e transformaria uma recusa de
  alçada em erro de tela sem ninguém ter pedido nada;
- 🔴 **`onSuccess` de `emitirFatura` invalida CINCO chaves:** faturas do
  contrato, **faturas do cliente** (N5), **cobranças** (`faturada_em` mudou),
  **contratos** (o selo *"sem plano"* e os totais) e 🔴 **pedidos** (a D3 apagou
  transações e escreveu `substituida_por_fatura_id`). **Esquecer a última deixa a
  tela de Vendas mostrando recebíveis que não existem mais**;
- **`onSuccess` de `cancelarFatura`** invalida as mesmas cinco **menos**
  pedidos (a D3 não volta, §9.2);
- **`traduzirErroDeFatura`** — novo, no molde de `traduzirErroDeContrato`
  (`lib/services/contratos.ts:606`, mapa em `:550`), com o mapa `TEXTOS_22023`
  cuja chave é o **`message` cru e exato** que a RPC levanta. 🔴 **Uma chave por
  MENSAGEM, não por guarda:** `emitir_fatura` tem **12 guardas** e 🔴 **18
  mensagens** de `22023` (a guarda 10 tem **seis** — a sexta é a da competência
  fora da vigência, §8.2 —; a 9, **seis** — a sexta é o `vencimento` inválido do
  avulso, N4 —; a 6, duas; a 7, a 8, a 11 e 🔴 **a 12**, uma cada).
  ⚠️ **A prévia tem QUINZE das dezoito** — ela não tem as guardas 6 e 12 —, e o
  mapa é o mesmo arquivo: **as três chaves a mais nunca disparam por lá, e isso
  não é defeito**;
  **Toda mensagem sem chave cai no genérico
  sem erro nenhum que denuncie a falta.** Mais as **duas** mensagens novas de
  `p_titulo` em `emitir_credito_de_fatura` (§9.3, guarda 7) e as de `55000` das
  outras RPCs, que têm o próprio ramo. 🔴 **E as de `42501` das guardas 4 e 5
  ganham ramo próprio também**, porque a de setor **nomeia o setor** e o texto
  genérico *"você não tem permissão"* esconderia justamente o que o gestor
  precisa saber para agir;
- **`app/src/types/database.ts`** ganha as três tabelas, a coluna nova em
  `pedido_parcelas` e as **quatro** RPCs. ⚠️ **Escrito à mão** — dívidas
  93/110/153 se repetindo, registradas e não consertadas.
  🔴 **E o retorno de `emitir_credito_de_fatura` é `saldo_do_titulo: number |
  null`**, com o `| null` obrigatório (§9.3, efeito `'sem_titulo'`).
  ⚠️ **`saldo_da_fatura` é `number` puro** — a fatura sempre existe. **Tipar o
  primeiro como `number` faz a tela imprimir `R$ 0,00` ou `R$ NaN` sobre um
  título que nunca esteve no caixa**, e o `strict` não reclama porque a mentira
  está no tipo escrito à mão, não no código que o usa.
  🔴 **E ganha o `Relationships` de `pedido_parcelas` → `faturas`**, sem o qual o
  embed `fatura_substituta:faturas(numero)` de §10.6 **não resolve no tipo** e a
  saída vira `GenericStringError` — é literalmente o defeito de 03/09 que a sonda
  de compilação do `docs/HARNESS.md:106-133` existe para pegar (`Relationships: []`
  impedindo o join e o `as unknown as` virando o contorno). **O conserto é no
  arquivo de tipos, nunca um `as` no serviço.**
  🔴 **É uma TERCEIRA entrada em `pedido_parcelas.Relationships`**
  (`types/database.ts:762-777`), molde literal das duas que já estão lá:
  `foreignKeyName: 'fk_parcela_substituida_por_fatura'`,
  `columns: ['espaco_id', 'substituida_por_fatura_id']`,
  `referencedRelation: 'faturas'`, `referencedColumns: ['espaco_id', 'id']` — e
  ⚠️ **`isOneToOne: false`**, como as outras duas.
  🔴 **`isOneToOne` NÃO é o que decide objeto × array, e confundir isso é o
  caminho de volta para o defeito de §10.6.** `pedido_parcelas_transacao_id_fkey`
  está declarada com `isOneToOne: false` e `transacao:transacoes(...)` sai
  **objeto** (`PedidosDoEspaco.tsx:638`); `fk_pedido_cliente` idem, e
  `cliente:clientes(nome)` sai objeto. **Quem decide é o lado onde as `columns`
  moram:** declaradas **na tabela que consulta**, o embed é **objeto**; o array
  aparece no caminho **reverso**, quando a FK mora na outra tabela — que é o caso
  de `projeto:pedido_projetos(...)`. **É a mesma regra de §10.6, agora no idioma
  do arquivo de tipos.**

### 10.6 O sexto estado do recebível, em Vendas

`PedidosDoEspaco.tsx:51-58` documenta **cinco** estados. Passam a ser **seis**:

> `recebível cancelado` · 🔴 **`substituído pela fatura #N`** · `pendente` ·
> `recebido` · `recebível removido` · `lançamento fora do seu alcance`

🔴 **A posição é obrigatória: a pergunta *"foi substituída por fatura?"* vem
ANTES de *"o `transacao_id` é nulo?"***, exatamente como *"o pedido está
cancelado?"* já vem. **Depois, ela nunca dispara** — os dois casos têm
`transacao_id` nulo e o primeiro `if` vence, e o recebível substituído seria
lido como *"alguém apagou o lançamento à mão"*.

⚠️ **E a posição na tela não basta: este estado depende de a D3 ter PREENCHIDO a
coluna** (§8.5, o `update` antes do `delete`). **São dois `if` em dois idiomas e
uma ordem de escrita no banco, e a promessa quebra se qualquer um dos três
faltar.** 🔴 **O que prova o lado do banco é o caso 6 do teste** (*"as duas
neutralizadas ficam com `transacao_id` nulo **E** `substituida_por_fatura_id` = a
fatura"*); o lado da tela **não tem prova automática** e vive no **passo 3 do
roteiro manual** (§15), que manda parar a fase se as parcelas não aparecerem como
*"substituído pela fatura #N"*.

🔴 **De onde sai o `#N`, porque a coluna só guarda UUID.**
`pedido_parcelas.substituida_por_fatura_id` é um **id**, e o rótulo promete o
**número**. Logo o `COLUNAS` de `app/src/lib/services/pedidos.ts` ganha o embed
**dentro de `parcelas`**:

```
parcelas:pedido_parcelas(*, transacao:transacoes(id, efetivada, data, valor),
                         fatura_substituta:faturas(numero))
```

🔴 **A relação chega como OBJETO, e o rótulo lê
`parcela.fatura_substituta?.numero` — sem `[0]`.**

> 🔴 **O que decide é a DIREÇÃO da FK, não a existência de chave composta.**
> Relação **reversa** (pai → filhos) vira **array**; relação **para um**
> (filho → pai) vira **objeto**.

`pedido_parcelas.substituida_por_fatura_id → faturas` é **para um** — filho
apontando para o pai —, exatamente como `pedido_parcelas.transacao_id →
transacoes`. ⚠️ **E a prova está no MESMO literal `COLUNAS` de
`app/src/lib/services/pedidos.ts:148`, em produção hoje:**

| Embed | Direção da FK | Como o código já lê |
|---|---|---|
| `transacao:transacoes(...)` | **para um** (filho → pai) | `parcela.transacao.efetivada` (`PedidosDoEspaco.tsx:638`) — **OBJETO** |
| `cliente:clientes(nome)` | **para um** | `p.cliente?.nome` (`PedidosDoEspaco.tsx:370`) — **OBJETO** |
| `projeto:pedido_projetos(...)` | **reversa** (pai → filhos) | `p.projeto?.[0]` (`PedidosDoEspaco.tsx:404`) — **ARRAY** |

🔴 **`projeto:pedido_projetos(...)` é a direção CONTRÁRIA e NÃO serve de
precedente aqui.** Uma versão anterior desta seção o citou como molde e mandava
ler `?.[0]?.numero`: aquilo daria **`undefined` para sempre**, e o rótulo cairia
no fallback genérico **eternamente**, com a tela nunca mostrando o `#N` que o
passo 3 do roteiro manual (§15) exige para a fase ser aceita. **Quem "consertar"
de volta para `[0]` reintroduz exatamente esse defeito** — os precedentes válidos
são `transacao:transacoes(...)` e `cliente:clientes(nome)`, as duas linhas
*para um* da tabela acima.

⚠️ **O `?.` continua obrigatório mesmo com objeto**: o embed é **nulo** quando
`substituida_por_fatura_id` é nula, que é o caso de toda parcela não substituída.
🔴 **E sem número não se imprime `#`:** o fallback é *"substituído por uma
fatura"*, **nunca** `#undefined` — a coluna preenchida já prova o fato, o número
só o nomeia.

⚠️ **Quem torna o embed descobrível é a FK composta
`fk_parcela_substituida_por_fatura` (§5.6)**, e composta serve: `cliente:clientes(nome)`,
no mesmo `COLUNAS`, sai de uma FK `(espaco_id, cliente_id)` (`0054:185`) —
🔴 **e volta OBJETO**, o que fecha a questão: **ser composta não muda a forma do
retorno, só a direção muda.**
⚠️ **`COLUNAS` continua um literal ÚNICO, sem concatenação** — o motivo está no
docblock daquele arquivo (o parse da query em tempo de compilação).

🔴 **E o embed põe a lista de Vendas na dependência da tabela `faturas`:**
`PGRST200` derruba a lista **inteira** e `ehTabelaAusente` **não** o trata.
**Migration primeiro, deploy depois** (§10.7) — sem isso, o passo 3 do roteiro
manual encontra a tela de Vendas vazia em vez do rótulo novo.

⚠️ **O docblock daquele arquivo tem de ser atualizado junto** — ele é a
documentação daqueles estados, e um docblock que diz "cinco" quando são seis é a
mesma mentira de §2.1.

> ### 🔴 E a nota de crédito NÃO cria um sétimo estado aqui — conferido em 07/09
>
> **A pergunta é obrigatória**, porque o quinto estado do título (§10.3) nasceu
> exatamente do alarme falso que a nota de crédito criava do outro lado. **A
> resposta é não, e ela é estrutural:** o que `'titulo_removido'` apaga é uma
> `transacao` **de título de fatura**, nascida em §8.4 e apontada por
> `fatura_itens.transacao_id`. **A transação de uma parcela de pedido nunca é
> um título de fatura** — quem a apaga é a **D3**, e só ela (§8.5), que grava
> `substituida_por_fatura_id` no mesmo passo.
> ⚠️ **As duas listas não se cruzam**, e por isso *"recebível removido"* em
> Vendas continua significando só o que sempre significou. 🔴 **O que os dois
> consertos têm em comum é a regra, não o estado: rótulo que acusa anomalia
> precisa de dado gravado que prove que houve anomalia.**

### 10.7 🔴 Migration primeiro, deploy depois

**Se a consulta de alguma lista existente ganhar embed novo, a ordem é dura:**
`PGRST200` (relação inexistente no schema cache) **NÃO** está entre os códigos
que `ehTabelaAusente` trata (`app/src/lib/tabelaAusente.ts:27-36`), que reconhece
`PGRST202`/`42883`. **Com o deploy antes da migration, a lista inteira sumiria**
em vez de degradar.

⚠️ **Nesta fase o risco é concreto e tem TRÊS endereços:** a lista de contratos e
a ficha ganham embed de `faturas`, e a tela de **Vendas** passa a ler
`substituida_por_fatura_id` 🔴 **mais o embed `fatura_substituta:faturas(numero)`
no `COLUNAS` de `pedidos.ts`** (§10.6) — que é o que transforma o UUID no `#N` do
rótulo. **Migration primeiro, deploy depois — e o `RETOMAR-AQUI.md` diz isso na
linha da fase.**

🔴 **A de Vendas é a mais cara das três**, e é a que não estava escrita aqui: as
outras duas são telas da própria fase, que ainda não existem para o usuário; a de
Vendas é uma **lista em produção, em uso hoje**, e com o deploy na frente da
migration ela some inteira em vez de degradar.

---

## 11. Verificação e aplicação

Política vigente (`CLAUDE.md`, `docs/HARNESS.md`, memória
`feedback-testes-de-fumaca-volt`): **unit nas puras + um teste de migração
enxuto + UM smoke de browser por fase.** Nada de simular ponteiro, arrasto ou
hover.

⚠️ **Regra dura em todo `expect` negativo: âncora positiva na mesma prova.**
"Foi recusado" só vale acompanhado de "e quem devia conseguir, conseguiu".

🔴 **NENHUMA DATA FIXA.** Esta fase é sobre competência e vencimento:
`current_date`, `date_trunc('month', current_date)`,
`date_trunc('month', current_date) - interval '2 months'`;
`page.clock.setFixedTime` no smoke. ⚠️ **Vale para as fixtures**, e o docblock do
arquivo diz isso na primeira linha.
⚠️ **N2 tirou a razão MAIS forte desta regra e ela continua valendo por si.** O
void não olha mais o mês da emissão, então o teste não precisa mais fabricar
*"fatura do mês passado"* para a condição 4 — **mas continua precisando de datas
relativas** para o pro rata, para o vencimento dos títulos e para a competência.
🔴 **E a fatura emitida há dois meses passou a ser uma ÂNCORA POSITIVA em vez de
uma negativa:** ela **anula**, e é assim que o caso 7 prova que a régua de
calendário saiu.
🔴 **E a regra da `0058` continua: toda asserção de competência compara o MÊS**,
nunca a data completa — comparar com `'2026-11-01'` é data fixa por outra porta.

### 11.1 Unit das puras — `app/tests/faturamento.spec.ts` (novo)

- **`totalDosItens`**: três de 1.000 → **3.000**; 🔴 **valores com centavo** —
  3 × 416,67 → **1.250,01** e não `1250.0099...` (a prova do centavo inteiro);
  `[]` → **0**; `null` → **0**;
- **`saldoCreditavelDaFatura`**: fatura de 1.000 sem crédito → **1.000**; com
  crédito de 300 → **700**; com créditos somando o total → **0**; 🔴 **nunca
  negativo** (com um crédito maior que o total, que o banco recusa mas a tela
  pode ver por dado velho) → **0**;
- 🔴 **`titulosDaFatura`** (N4): itens de **dois vencimentos** → **dois**
  títulos, com as somas certas; itens do **mesmo vencimento e mesmo setor** →
  **um**; 🔴 **itens do mesmo vencimento e SETORES DIFERENTES → DOIS** (a
  asserção que prende a régua `(vencimento, setor)` de §8.4 do lado da tela — sem
  ela, um agrupamento só por vencimento passa nas outras duas); **e o par de
  setor nulo**: dois itens avulsos do mesmo vencimento → **um** título (o
  agrupamento casa nulo com nulo, como o `is not distinct from` do banco);
  🔴 **Mais a prova de que o PAR É CHAVE — a asserção que o casamento por
  snapshot depende de ser verdadeira:** em toda saída, `(vencimento, setor_id)`
  não se repete entre títulos (`new Set` dos pares tem o mesmo tamanho da
  lista). **É verdade por construção** (§8.4 monta um título por grupo do
  `group by`, e esta pura usa a mesma régua), **e a asserção é o que impede uma
  reescrita do agrupamento de quebrá-la em silêncio.**
  🔴 **E a PROPAGAÇÃO do recebível:** itens do mesmo grupo com o mesmo
  `transacao_id` → o título sai com `transacao_id` e `transacao` preenchidos;
  ⚠️ **itens do mesmo grupo com `transacao_id` DIFERENTES → o título sai com os
  dois NULOS**, e nunca com o primeiro escolhido em silêncio;
- 🔴 **`saldoDoTitulo`** (N4): título de 1.000 sem crédito → **1.000**; com um
  crédito de 300 **daquele título** → **700**; ⚠️ **e a asserção que separa os
  títulos: um crédito de 300 de OUTRO título não muda este** → **1.000**. **Sem
  ela, uma conta que somasse todos os créditos da fatura passa nas duas
  primeiras** e mostra saldo a menos em toda fatura de mais de um título.
  🔴 **E o par que prende a CHAVE DO CONTEXTO DE TELA — o snapshot, e não o
  ponteiro (§5.4):** **(a)** um crédito com `titulo_id` **NULO** cujo par
  `(titulo_vencimento, titulo_setor_id)` é o deste título → **ABATE** (é o
  crédito `'titulo_removido'` depois do `on delete set null`, e uma conta por
  `titulo_id` deixa de abatê-lo exatamente aí); **(b)** um crédito com
  `titulo_id` apontando para **este** título mas com o par de **outro** →
  **NÃO abate**. ⚠️ **Nenhuma das duas metades vale sozinha**, e juntas são a
  única prova de que a tela casa por snapshot enquanto a RPC casa por
  `titulo_id`;
- **`cobrancasFaturaveis`**: a cancelada **não** entra; 🔴 **a faturada não
  entra**; a de vencimento **posterior** ao `ate` não entra; **e a âncora** — a
  viva, não faturada, vencendo antes, **entra**; `null`/`[]` → `[]`;
- **`estadoDoTituloDaFatura`**: os **cinco** estados, um por prova, 🔴 **e o par
  que separa `'removido'` de `'anulada'`** — o mesmo `titulo.transacao_id` nulo
  com `status` diferente dá respostas diferentes. 🔴 **Mais a prova de N4: na MESMA
  fatura, um título recebido e outro pendente dão estados DIFERENTES** — sem
  ela, uma função que olhasse a fatura em vez do título passa em todas as
  anteriores, porque todas têm um título só.
  🔴 **E o PAR QUE CONSERTA O ALARME FALSO, que é a prova nova de 07/09:** duas
  chamadas com **exatamente o mesmo título e o mesmo `titulo.transacao_id`
  nulo**, numa
  fatura **`'emitida'`**, mudando **só** a lista de créditos — **(a)** sem
  crédito nenhum → o estado de **aviso** (*"removido do caixa"*); **(b)** com um
  crédito de `efeito = 'titulo_removido'` cujo `(titulo_vencimento,
  titulo_setor_id)` é o daquele título → 🔴 **`'creditado'`**. ⚠️ **As duas
  metades são obrigatórias e nenhuma vale sozinha:** só a (b) passaria numa
  função que devolvesse *"creditado"* para todo título sem transação, e só a (a)
  é o estado antigo. 🔴 **Mais as DUAS pernas que impedem o casamento
  preguiçoso**, na mesma fatura de **dois** títulos: um crédito
  `'titulo_removido'` do título de **outro vencimento** **não** credita este (ele
  continua em aviso), e um crédito de `efeito = 'titulo_reduzido'` sobre **este**
  título **não** o torna `'creditado'` — ele continua **a receber**.
  ⚠️ **Sem essas duas, uma função que só perguntasse *"esta fatura tem algum
  crédito?"* passa nas duas primeiras** e some com o aviso da dívida 190 em toda
  fatura que tenha qualquer nota de crédito;
- **`rotuloDeStatusDeFatura`**: os dois valores → o texto; valor desconhecido →
  **o próprio valor**, nunca string vazia;
- **`podeAnularFatura`** (🔴 **os `titulos` das cinco provas são montados
  chamando `titulosDaFatura`, nunca escritos à mão — é assim que o teste
  enxerga uma divergência de forma entre as duas puras**): 🔴 **cinco provas, e
  a quarta INVERTEU com N2** —
  fatura não recebida e sem crédito → `true`; a **mesma** com **um dos títulos**
  recebido → `false` (🔴 **N4: basta um**, e a prova usa uma fatura de **dois**
  títulos com só o primeiro efetivado — com um título só, uma função que olhasse
  *"algum"* e outra que olhasse *"todos"* dariam a mesma resposta); a **mesma**
  com um crédito → `false`; 🔴 **a mesma emitida há DOIS MESES → `true`** (N2: a
  régua de calendário saiu, e esta prova é a que fica vermelha se alguém a
  restaurar); `status = 'cancelada'` → `false`.

⚠️ **Verificação de ausência, no fecho e não como teste:** o `grep` por
`pro_rata`/`proRata` de §10.4.

### 11.2 Migração em PGlite — `app/tests/migration-0060.spec.ts`

Molde de `migration-0058.spec.ts`, com `bancoComMigrationsReais()` (sem `ate` —
o disco inteiro), `criarUsuario`, `comoUsuario`, `erroDe`. **Cenário base
reusado das fases anteriores**, mais uma fábrica que leva um contrato até
`'vigente'` **com plano gerado** — o pré-requisito de quase todo caso daqui —,
uma que cria um contrato **vindo de pedido aprovado** (para a D3) e 🔴 **uma que
dá ao MESMO cliente dois contratos em SETORES diferentes** (para N5).

🔴 **DEZ casos, e o teto é este.** Eram oito; N6 trouxe o caso 9 (a prévia) e N3
trouxe o caso 10 (a leitura por setor). ⚠️ **Nenhum dos dois cabia num caso
existente**: a prévia é uma RPC que ninguém tinha, e a leitura por setor é a
única coisa desta fase que se prova **sem escrever nada**.

1. 🔴 **As três tabelas existem, são SELADAS e legíveis.** `select` funciona para
   os três atores (**âncora positiva**); 🔴 **`insert`, `update` E `delete`
   diretos em cada uma → `42501`** — as três são **seladas** (o bloco de grants
   revoga os três verbos), e por isso `42501` é o certo **também no `update` e no
   `delete`**, onde a regra genérica do `CLAUDE.md` diria zero linhas. ⚠️ **É a
   exceção medida em 06/09**, e é o **grant** que decide qual das duas vale.
   **Mais uma âncora:** `select` em `pedido_parcelas` continua funcionando e
   `insert` nela continua dando `42501` (o `alter table` de §5.6 não reabriu
   nada).
2. 🔴 **`emitir_fatura` — o caminho feliz e as SEIS asserções que o definem.**
   O gestor 🔴 **com `faturar`** (N1) emite sobre **duas** cobranças **de
   vencimentos diferentes**: o retorno é um **objeto** com `numero = 1`; a fatura
   tem `total` = soma das duas e 🔴 **`primeiro_vencimento` = o MENOR dos dois**
   (N4 — nem o `p_vencimento`, nem o maior); **as duas cobranças ficam com
   `faturada_em` NÃO NULA**. Segunda emissão sobre outra cobrança → `numero = 2`
   (numeração **por espaço**). 🔴 **E a terceira asserção é a ponte (D2 + N4):
   nascem DUAS `transacoes` de `tipo = 'entrada'`, `efetivada = false`, cada uma
   com o `valor` do seu item e a `data` do SEU vencimento; `retorno.titulos = 2`;
   e os dois `fatura_itens.transacao_id` apontam cada um para o seu.**
   ⚠️ **A metade "dois" é a prova inteira de N4, e ela só existe porque os
   vencimentos diferem:** com duas cobranças do mesmo vencimento, uma
   implementação que gerasse um título só passaria verde. 🔴 **Logo o caso tem
   uma TERCEIRA emissão, de duas cobranças do MESMO vencimento e do mesmo setor,
   que devolve `titulos = 1`** — o par é o que prende a régua nos dois sentidos.
   ⚠️ **Mais a invariante de espaço:
   `transacoes.espaco_id = fatura_itens.espaco_id`** — a prova que substitui a FK
   composta impossível (§5.1), molde do caso 3 de `migration-0054.spec.ts`.
   🔴 **E a QUARTA asserção, que é a única defesa automática do risco 2 (§12): o
   `setor_id` da `transacao`.** Duas pernas, no mesmo caso:
   **(a)** contrato **COM setor** → `transacoes.setor_id = contratos.setor_id`
   (a âncora positiva: o snapshot foi propagado);
   **(b)** 🔴 **contrato SEM setor** (`contratos.setor_id` nulo), emitido por um
   usuário **cujo perfil TEM setor** e cujo setor é **diferente** → a `transacao`
   nasce com **`setor_id` NULO**, e não com o setor do emissor.
   ⚠️ **A perna (b) é a prova inteira, e ela só existe se o emissor tiver setor
   próprio**: sem essa diferença entre os dois, `trg_preencher_setor` gravaria
   nulo de qualquer jeito e a asserção passaria verde **com o
   `update ... set setor_id = null` da guarda 9a (§8.4) AUSENTE** — que é
   exatamente o defeito que ela existe para pegar. **É a mesma família do teste
   verde falso: expect negativo sem âncora.**
   🔴 **E a QUINTA asserção, nova com N4/N5: a fatura com DOIS SETORES no MESMO
   vencimento gera DOIS títulos**, um por setor, cada um com o seu `setor_id` e a
   soma dos seus itens. ⚠️ **Sem ela, um agrupamento só por vencimento passa em
   (a) e em (b)** — as duas têm um setor só — **e produz um título de dois
   setores que nasce com o setor de um deles**, jogando metade da receita na DRE
   errada, ou com nulo, jogando tudo fora da DRE.
   🔴 **E a SEXTA, que é o caminho que N5 desbloqueou e que a versão de 06/09
   deixou SEM PROVA NENHUMA: a fatura SÓ DE AVULSOS, para um cliente SEM
   CONTRATO NENHUM** (§6.4, e é a dívida 203 marcada como resolvida).
   `p_cobrancas` **nulo**, `p_itens_avulsos` com **dois** elementos de
   **vencimentos diferentes**, e as asserções, todas na mesma prova:
   a fatura **nasce**, com `total` = a soma dos dois e `primeiro_vencimento` = o
   **menor**; os dois itens têm 🔴 **`cobranca_id`, `contrato_id`, `competencia`
   e `setor_id` NULOS e `descricao` = a do payload** (⚠️ **a metade da
   `descricao` é a que pega a projeção incompleta de §8.3-A**: sem ela na
   estrutura devolvida, o `insert` morre em `23502` e o caso todo fica vermelho
   sem dizer por quê); nascem **DOIS títulos**, os dois com `setor_id` **NULO**;
   e 🔴 **`parcelas_neutralizadas = 0`** — não há contrato, logo a D3 não tem
   por onde rodar.
   🔴 **E as DUAS pernas do avulso que faltavam, e são as que provam que o pro
   rata NÃO encostou nele** (§8.3-A, §5.3): **`pro_rata_dias` e
   `pro_rata_dias_base` NULOS nos dois itens**, e 🔴 **`valor_integral = valor`,
   com o valor do payload em cada um** — ⚠️ **`valor_integral` é `not null` em
   TODO item** (§5.3), logo a pergunta nunca é *"veio?"*, é *"veio o QUÊ?"*.
   **A âncora positiva está na mesma asserção e não é opcional:** o par
   `(valor, valor_integral)` é comparado ao **valor do payload**, item a item,
   com os **dois elementos de valores DIFERENTES** — sem isso, uma
   implementação que gravasse `valor_integral = valor` copiando **o valor
   errado** (o do primeiro elemento nos dois, por exemplo) satisfaz a igualdade
   e passa verde. 🔴 **Sem estas duas pernas, `montar_linhas_de_fatura` pode
   aplicar a conta de pro rata de §7.2 ao avulso** — que não tem competência
   nem vigência, logo `dias` sai de uma subtração de nulos e o `valor` vai a
   nulo ou a zero — **ou gravar `valor_integral` zerado**, e este caso, o único
   dedicado ao avulso, **não acusa nem um nem outro**.
   ⚠️ **A segunda âncora, e ela é de alçada: quem emite é um operador de escopo
   SETORIAL** (§5.10, terceira perna) — sem ela, uma `posso_no_setor` que copiasse
   `posso_gerir_contrato` literalmente recusaria **toda** fatura de avulso com
   `42501` e ninguém saberia, porque nenhum outro caso emite avulso sem setor.
3. 🔴 **A alçada e o estado.** Negativas: 🔴 **quem tem `gerir_contratos` e NÃO
   tem `faturar`** → `42501`, **zero faturas** (N1 — é este cenário e não
   "vendedor sem verbo nenhum": **com o outro, uma implementação que tivesse
   deixado a alçada em `gerir_contratos` passaria verde**, e essa é exatamente a
   troca que N1 fez); contrato **`'aprovado'`** → `42501`;
   🔴 **contrato `'vigente'` com `vigente_desde` no FUTURO → `42501`** (a guarda
   5, o quinto consumidor de `v_ja_vigorou`); 🔴 **contrato `'cancelado'` →
   `42501`**; **e a âncora do outro lado: contrato `'encerrado'` com uma cobrança
   vencida viva → EMITE** (sem ela, uma guarda escrita como `status = 'vigente'`
   passa em todas as negativas e mata o caso de uso real).
   🔴 **E as TRÊS de N1 e N5, que são o coração desta rodada:**
   **(a)** o **verbo separado**: quem tem `faturar` e **não** tem
   `creditar_fatura` **emite** e, sobre a fatura que acabou de emitir,
   `cancelar_fatura` e `emitir_credito_de_fatura` devolvem **`42501`** — com a
   âncora do outro lado, quem tem `creditar_fatura` **anula**. ⚠️ **Sem o par, um
   executor que desse os dois atos ao mesmo verbo passa em tudo, e a segregação
   de funções — que é a razão inteira de N1 — não existe;**
   **(b)** 🔴 **a ALÇADA MULTI-SETOR (N5): fatura com itens de DOIS setores,
   emissor que alcança só UM → `42501`, zero faturas** — e **a mensagem nomeia o
   setor**. ⚠️ **Mais as DUAS âncoras, e as duas são obrigatórias:** o mesmo
   emissor emitindo **só os itens do setor que ele alcança** → **passa**; e um
   emissor de escopo `tudo` emitindo **os dois setores juntos** → **passa**. **Sem
   a primeira âncora, uma RPC que recusasse toda fatura multi-contrato passaria
   na negativa; sem a segunda, uma que recusasse toda fatura multi-setor
   também.**
   🔴 **E a TERCEIRA âncora de (b), que é a do NULO** (§5.10, terceira perna de
   `posso_no_setor`): o **mesmo emissor de escopo setorial** emite **(i)** uma
   fatura de um **contrato SEM setor** e **(ii)** uma fatura com **item avulso**
   (`setor_id` nulo por construção) → **as duas PASSAM**. ⚠️ **Com a negativa
   ao lado, na mesma prova: o item do setor que ele NÃO alcança continua
   dando `42501`** — é o par que separa *"item sem setor"* de *"item de outro
   setor"*. 🔴 **Sem estas duas âncoras, uma `posso_no_setor` copiada literalmente
   de `posso_gerir_contrato` (`0057:542-546`) passa em TODAS as negativas deste
   caso** e deixa o operador setorial sem conseguir faturar avulso nenhum — o
   sintoma é *"o botão existe e sempre recusa"*, meses depois;
   **(c)** 🔴 **a concessão de N1: um espaço criado por `criar_espaco_empresa`
   DEPOIS da migration tem o cargo Admin com `faturar` e `creditar_fatura`** —
   é a prova do `enum_range` (`0054:1140-1167`) e a segunda das três de §5.10-B.
   ⚠️ **Ela NÃO prova o retroativo do Bloco J2** (no PGlite não há cargo
   pré-existente): esse é o passo 4 de §11.6, em produção, com foto de antes.
4. 🔴 **As guardas de argumento — DEZOITO negativas, uma por `if` com mensagem
   própria**, todas com `erroDe(...)` comparando **`22023`** e todas seguidas de
   **`count(*) = 0` em `faturas`**: `p_conta` nula · `p_conta` de outro espaço ·
   `p_vencimento` nula · **nenhuma linha** (cobranças e avulsos vazios) ·
   `p_itens_avulsos` **não é array** · avulso com `descricao` só de espaços ·
   avulso com `valor` nulo · avulso com `valor` negativo · 🔴 **avulso com
   `vencimento` que não é data** (N4) · **21 avulsos** (o
   teto) · 🔴 **`p_cobrancas` com o MESMO UUID DUAS VEZES** · cobrança
   **inexistente** · 🔴 **cobrança de um contrato de OUTRO CLIENTE** (N5 — era
   "de outro contrato", que deixou de ser erro) · cobrança **cancelada** ·
   🔴 **cobrança JÁ FATURADA** · 🔴 **cobrança com a COMPETÊNCIA FORA DA
   VIGÊNCIA** · **total zero** · 🔴 **`p_contrato_origem` que é contrato de
   OUTRO CLIENTE** (guarda 12, §8.2) — ⚠️ **com a âncora do outro lado, e ela é a
   que importa: `p_contrato_origem` NULO PASSA** (é a porta B, a aba), **e o
   contrato do próprio cliente também passa, gravando
   `faturas.emitida_do_contrato_id`**. **Sem as duas âncoras, uma guarda escrita
   como `p_contrato_origem is not null` recusaria a emissão pela aba, que é o
   caminho do dia 1º.**
   🔴 **A da competência fora da vigência é a que prova a sexta perna da guarda
   10 (§8.2), e ela tem cenário próprio:** contrato mensal vigente desde janeiro,
   plano gerado até dezembro, **aditivo de prazo** que traz a `data_fim` para
   **antes** da competência de uma cobrança **não cancelada** que sobrou; faturar
   **só ela** → `22023`, **e o `message` NÃO é o da constraint**. ⚠️ **A asserção
   é dupla, e as duas metades são obrigatórias:** o código é `22023` **e não**
   `23514` — se a implementação deixar a constraint fazer o trabalho, o teste que
   só comparasse *"deu erro"* passaria verde com a guarda inteira ausente, que é a
   forma exata do verde falso desta família. **Mais a âncora:** a mesma cobrança
   com a `data_fim` original **emite**, com pro rata quando for o caso.
   🔴 **As duas mais importantes da lista são as duas da cobrança dupla**: a de
   *"já faturada"* é a fronteira que a `0058` pagou adiantado sendo cobrada, e a
   do **UUID repetido** é a mesma competência cobrada duas vezes **dentro da
   mesma fatura**. **Nenhuma das duas levanta erro se omitida** — a primeira
   produz uma segunda fatura para a mesma competência, a segunda produz uma
   fatura com o total **dobrado** e um título a receber em dobro. ⚠️ **A do UUID
   repetido leva asserção de VALOR, e não só de código:** com o array repetido a
   RPC recusa, e **na âncora — o mesmo par de cobranças sem repetição — o
   `faturas.total` é a soma de DUAS linhas, não de quatro**.
   ⚠️ **A âncora positiva das dezoito é o caso 2** — sem ela, uma RPC que
   recusasse **tudo** passaria nas dezoito.
   🔴 **É `erroDe(...)` comparando o código, nunca `toBeTruthy()`:** sem as
   guardas, as chamadas falham do mesmo jeito — a de conta com `23503`, as de
   nulo com `23502` —, e um teste escrito como *"deu erro"* **passa verde com as
   guardas todas ausentes**.
   🔴 **E MAIS DUAS ASSERÇÕES, que são as únicas que provam a ORDEM de §8.2** —
   as dezoito acima violam **uma guarda por chamada** e por isso **não veem
   ordem nenhuma**: uma implementação que trocasse a checagem de argumento pela
   de alçada passa **100% verde** e devolve `42501` onde esta spec promete
   `22023`. **O molde é uma chamada que viola DUAS guardas ao mesmo tempo, com a
   asserção sobre QUAL código sai, e cada uma leva a sua âncora:**
   **(A)** operador **sem `faturar`** no setor dos itens **e** `p_cobrancas` com
   **UUID repetido** → 🔴 **`22023`** (a guarda 10 roda **dentro da montagem**, e
   a 4 só depois dela, porque é a montagem que revela o setor); **âncora:** a
   mesma chamada **sem** a repetição → **`42501`**.
   **(B)** operador **sem `faturar`** **e** `p_conta` **nula** → 🔴 **`42501`**
   (a guarda 6 é do passo **1-B**, depois da auxiliar inteira); **âncora:** o
   operador **com** o verbo e `p_conta` nula → **`22023`**.
   🔴 **A regra que as duas escrevem — e a terceira, no caso 8, a completa:**
   ***erro de ARGUMENTO vem antes de erro de PERMISSÃO sempre que a permissão
   DEPENDER do argumento.*** ⚠️ **A asserção é sobre o CÓDIGO, nunca sobre o
   texto da mensagem:** redação muda, código é contrato.
5. 🔴 **O pro rata (`10.3`) — e as SEIS asserções.** Contrato **mensal** com
   `data_fim` no **dia 15** da competência do item: o item sai com
   `pro_rata_dias = 15` e `pro_rata_dias_base` = os dias reais daquele mês;
   `valor` = `round(valor * 15 / base, 2)`; 🔴 **`valor_integral` = o valor da
   cobrança, INTACTO**; 🔴 **e `contrato_cobrancas.valor` daquela cobrança
   continua o ORIGINAL** — a asserção que prova §7.3, e sem ela um executor que
   "ajustasse" o plano passaria em todas as outras. **Mais a âncora:** numa
   competência **inteira**, `pro_rata_dias` é **nulo** e `valor =
   valor_integral`.
   🔴 **E a quinta, que é a do dinheiro: um contrato TRIMESTRAL.** Cobrança
   trimestral encerrada no meio do **primeiro** mês do trimestre →
   `pro_rata_dias_base` é o número de dias dos **TRÊS** meses (89 a 92), **não os
   do mês da competência**, e `valor` é o trimestral proporcionalizado sobre essa
   base. ⚠️ **Sem ela, uma conta escrita sobre "os dias do mês" passa em todas as
   outras quatro** — todas são mensais — **e cobra até o triplo do devido de todo
   cliente trimestral, semestral e anual** (§7.2). **É a única asserção deste
   caso que enxerga a periodicidade.**
   🔴 **E a SEXTA: `data_fim` no dia 15 e `encerrado_em` no MÊS SEGUINTE, os
   dois preenchidos.** Contrato mensal que acabou no dia 15 e que só foi encerrado
   no sistema no dia 1º do mês seguinte — que é o normal, porque encerrar é ato
   manual: `pro_rata_dias` = **15**, e não os dias inteiros da competência.
   ⚠️ **É a única asserção deste caso em que as DUAS datas de fim existem ao mesmo
   tempo**, e sem ela um `coalesce(encerrado_em, data_fim, ...)` — que foi o que
   esteve escrito em §7.2 — **passa nas outras cinco** (em todas elas só uma das
   duas está preenchida) **e cobra a competência inteira de todo contrato
   encerrado com atraso**, meio mês depois do fim do contrato.
6. 🔴 **A D3 — a decisão do dono, e as cinco asserções.** Contrato vindo de
   pedido com **quatro** parcelas: **uma efetivada**, **uma alterada à mão**,
   **duas pendentes intactas**. Emitir a **primeira** fatura:
   `parcelas_neutralizadas = 2`; `parcelas_mantidas = 2`; 🔴 **a parcela
   EFETIVADA continua com transação, e a transação continua `efetivada = true`
   com o mesmo valor** — a asserção que carrega a ordem *"dinheiro que entrou não
   se desfaz"*; **as duas neutralizadas ficam com `transacao_id` nulo E
   `substituida_por_fatura_id` = a fatura**. ⚠️ **A metade
   `substituida_por_fatura_id` é a que pega a ORDEM invertida de §8.5** —
   `delete` antes do `update` deixa a coluna **nula** e **não levanta erro**, e
   todas as outras asserções deste caso passam verdes. **As duas metades vão na
   mesma asserção, e nenhuma delas sozinha vale;** 🔴 **e a SEGUNDA fatura do mesmo
   contrato devolve `parcelas_neutralizadas = 0`** (dispara uma vez só, §8.5).
   ⚠️ **Sem a última, uma implementação que rodasse a D3 em toda fatura passaria
   nas quatro primeiras** e apagaria recebíveis a cada mês.
   🔴 **E a SEXTA, nova com N5 — a D3 POR CONTRATO.** Uma fatura consolidada com
   itens de **dois** contratos do mesmo cliente, **os dois vindos de pedido**,
   sendo esta a primeira fatura de **um** deles e a segunda do outro:
   `parcelas_neutralizadas` conta **só as do primeiro**, e as parcelas do segundo
   pedido **continuam intactas**. ⚠️ **Sem ela, duas implementações erradas
   passam nas cinco anteriores**: a que decide `v_primeira` uma vez para a fatura
   (e apaga parcelas de um contrato já faturado antes) e a que zera o contador
   dentro do laço (e reporta só o último). **É a asserção mais barata de não
   escrever e a que enxerga a colisão de N5 com a D3.**
7. 🔴 **`cancelar_fatura` — o void e o descarimbo.** Fatura de **dois títulos**,
   nenhum recebido, sem crédito: a RPC devolve **o número de cobranças
   descarimbadas**; 🔴 **as cobranças voltam com `faturada_em` NULA e podem ser
   faturadas de novo** (a segunda emissão sobre a mesma cobrança **passa** — a
   âncora que prova o descarimbo); 🔴 **as DUAS `transacoes` não existem mais e
   os DOIS `fatura_itens.transacao_id` ficaram nulos** (N4 — com um título só, um
   `delete` que apagasse "o primeiro" passaria verde);
   `status = 'cancelada'` **e os itens continuam lá** (`count(*)` inalterado).
   As negativas, **todas com âncora**: segunda chamada → `42501`; 🔴 **fatura com
   UM dos dois títulos recebido → `55000`** (N4: basta um, §9.1 condição 2, com
   a asserção de estado ao lado: **o outro título continua existindo**, porque
   uma RPC que apagasse antes de levantar passaria só no código); fatura **com
   crédito** → `55000`; `p_motivo` vazio → `22023`.
   🔴 **E a da ALÇADA, que é o par do caso 8:** numa fatura de **dois setores**,
   o gestor que alcança **só o setor A** é **recusado com `42501` ao ANULAR** —
   porque o void apaga **todos** os títulos, de todos os setores (§9.2, guarda
   4). ⚠️ **Com a âncora: um emissor de escopo `tudo` anula a MESMA fatura.**
   🔴 **É este par, lido junto com o do caso 8** — onde o mesmo gestor **credita**
   o título do setor A —, **que prova que a guarda 4 do void e a guarda 8 do
   crédito são diferentes de propósito, e não uma inconsistência a "unificar".**
   🔴 **E a que INVERTEU com N2, e é a prova de que a régua de calendário saiu:
   a fatura emitida há DOIS MESES, não recebida e sem crédito, ANULA** — e as
   cobranças dela voltam ao plano. ⚠️ **Antes esta mesma chamada tinha de dar
   `55000`.** **Uma implementação que mantivesse a condição 4 falha aqui e em
   nenhum outro lugar.**
   🔴 **E as DUAS da guarda 9 — o título ALTERADO À MÃO no caixa, `55000`, uma
   asserção por perna** (era a guarda 10; N2 tirou uma da frente). ⚠️ **E o
   `update` que simula a adulteração vai num título de uma fatura de DOIS**, para
   exercer a comparação POR TÍTULO de §9.2: uma guarda que comparasse contra
   `faturas.total` acusaria adulteração nos dois **desde a emissão** e nunca
   deixaria anular nada. Antes da chamada, um `update` direto em `transacoes`
   sobre **um** dos títulos daquela fatura, simulando o financeiro que o ajustou pela tela de
   Lançamentos: **(a)** `valor = valor + 10` → `55000`; **(b)** `data = data + 1`
   → `55000`. ⚠️ **A perna da DATA é a que ninguém escreve**, e sem ela uma guarda
   que só compare valor passa nas duas provas de código. 🔴 **E cada uma leva a
   asserção de ESTADO ao lado do código: a fatura continua `'emitida'`, a
   `transacao` continua existindo com o valor adulterado, e as cobranças continuam
   com `faturada_em` NÃO nula** — uma RPC que levantasse `55000` **depois** de
   apagar a transação e descarimbar passaria só no código. ⚠️ **A âncora é a mesma
   fatura com o título INTACTO, que anula** — obrigatória, porque **sem a guarda
   10 escrita estas duas chamadas não levantam nada**: o void roda feliz sobre um
   título editado, e um teste que só afirmasse *"recusou"* ficaria verde com a
   guarda inteira ausente. ⚠️ **As duas pernas dividem a MESMA mensagem**, logo
   elas **não** mexem na contagem de dezoito negativas de §8.2, que é de
   `emitir_fatura`.
   🔴 **E a asserção que prova a mão única da D3: as parcelas neutralizadas
   continuam com `transacao_id` nulo depois do void.**
8. 🔴 **`emitir_credito_de_fatura` — as quatro pernas do efeito, uma asserção
   cada; mais a TRILHA do título creditado (§5.4), a ALÇADA — a do título e a do
   `'sem_titulo'` — e as negativas.**
   - título pendente, crédito **parcial** → `efeito = 'titulo_reduzido'` e
     🔴 **`transacoes.valor` caiu exatamente pelo crédito**;
   - título pendente, crédito **total** → `efeito = 'titulo_removido'`, a
     `transacao` **não existe mais**, os `fatura_itens.transacao_id` **daquele
     título** ficaram nulos — 🔴 **e os itens do OUTRO título da mesma fatura
     continuam apontando para o dele** (N4). ⚠️ **Sem esta segunda metade, uma
     RPC que apagasse todos os títulos da fatura passa** e destrói dinheiro que
     ninguém creditou;
   - 🔴 **A TRILHA DEPOIS DO APAGAMENTO, e ela é a asserção nova de 07/09**
     (§5.4): **na MESMA linha de crédito da perna acima**, `titulo_id` está
     **NULO** — o `on delete set null` disparou dentro da própria RPC — **e
     `titulo_vencimento`, `titulo_setor_id` e `titulo_valor_antes` continuam
     nomeando o título que ela zerou**, com o vencimento e o setor daquele
     título e `titulo_valor_antes` = o saldo dele antes do crédito.
     ⚠️ **A âncora positiva é o crédito PARCIAL da primeira perna: lá o título
     não foi apagado, logo `titulo_id` continua NÃO nulo, e as três colunas
     dizem o mesmo que ele** — o par é o que separa *"o ponteiro caiu porque a
     RPC apagou o título"* de *"o ponteiro nunca foi gravado"*.
     🔴 **Sem esta prova, uma implementação que não gravasse as três colunas
     passa em todas as outras pernas** e a nota de crédito mais consequente da
     fase — a que zerou um título — vira um abatimento **sem alvo** no
     histórico, indistinguível de um `'sem_titulo'` a não ser pelo `efeito`;
   - 🔴 **título RECEBIDO** (`efetivada = true`) → `efeito = 'devolucao_criada'`,
     🔴 **a entrada continua intacta, com o mesmo valor e ainda efetivada**, e
     **nasce UMA `transacao` de `tipo = 'saida'`, `efetivada = false`**, apontada
     por `fatura_creditos.transacao_id`. ⚠️ **É a decisão de §9.3 inteira em uma
     asserção**, e o par com a perna de cima é a prova — uma implementação que
     apagasse a entrada passa na primeira e falha aqui. 🔴 **Mais os campos da
     saída, que a spec fixa e ninguém adivinha** (§9.3): `conta_id` **igual ao da
     entrada**, `data = current_date` (**não** o vencimento da fatura) e
     `setor_id` 🔴 **do TÍTULO creditado** (N5 — a fatura não tem setor) — com a
     **perna do setor nulo**, no mesmo molde da quarta asserção do caso 2: título
     **sem setor**, creditado por usuário **com setor**, e a saída nasce com
     `setor_id` **NULO**. ⚠️ **E a asserção que N5 obriga: numa fatura de dois
     setores, a devolução nasce com o setor do título ESCOLHIDO**, não com o do
     primeiro item da fatura;
   - 🔴 **O SEGUNDO crédito parcial sobre o MESMO título pendente — e ele é o par
     que prova a guarda 10 (§9.3).** Sobre um título de 1.000 já reduzido a 700
     por um crédito de 300, um segundo crédito de 200 **PASSA**, devolve
     `efeito = 'titulo_reduzido'`, `saldo_do_titulo = 500`, e `transacoes.valor`
     cai para **500**. ⚠️ **Sem esta asserção, uma guarda 10 que compare
     `transacoes.valor <> faturas.total` — a expressão do void — passa em todas
     as outras provas deste caso e recusa o segundo crédito em produção com
     `55000`, acusando edição manual que a própria RPC fez.** **É a asserção mais
     barata de esquecer e a única que enxerga aquele defeito;**
   - `transacao_id` nulo em **todos** os itens → `p_titulo` **nulo** →
     `efeito = 'sem_titulo'`, **nada muda em `transacoes`**,
     🔴 **e `fatura_creditos.titulo_id` NASCE nulo** — o único efeito em que
     isso é legítimo **no nascimento**, e é o que
     `fatura_creditos_titulo_coerente` (§5.4) prende. ⚠️ **Mais a outra metade,
     que é o par da asserção de trilha acima: `titulo_vencimento`,
     `titulo_setor_id` e `titulo_valor_antes` também são NULOS aqui** — é o único efeito em que
     `fatura_creditos_titulo_gravado` permite isso, e sem esta metade uma
     implementação que preenchesse a trilha com lixo (o primeiro vencimento da
     fatura, por exemplo) passaria despercebida;
     🔴 **E a terceira metade, no RETORNO: `saldo_do_titulo` é `null`**, com a
     chave **presente** no `jsonb` (`'saldo_do_titulo' in retorno` verdadeiro e
     `retorno.saldo_do_titulo === null`) — ⚠️ **as duas pernas, porque `null` e
     chave ausente viram o mesmo `undefined` em JavaScript** e a asserção que só
     olha o valor passa verde sobre a chave que sumiu, que é o que §5.7 proíbe.
     **Mais a âncora positiva: `saldo_da_fatura` vem NÚMERO** (o `total` menos
     este crédito) na mesma chamada — sem ela, um retorno todo nulo passaria. 🔴
     **Sem esta asserção, a implementação que devolve `0.00` aqui passa verde** e
     a tela dirá *"o saldo do título caiu para R$ 0,00"* sobre um título que
     nunca existiu (§9.3);
   - 🔴 **A ALÇADA DO `'sem_titulo'`, e ela é a regra própria de §9.3 (guarda 8)
     que a versão de 06/09 deixou SEM PROVA NENHUMA.** Numa fatura **sem título
     nenhum** com itens de **DOIS setores**, o gestor que alcança **só o setor
     A** → **`42501`**, **com a asserção de estado ao lado: `fatura_creditos`
     continua sem linha nenhuma**. ⚠️ **E as DUAS âncoras, as duas
     obrigatórias:** o emissor de escopo `tudo` emite **o mesmo crédito** sobre
     **a mesma fatura** e recebe `efeito = 'sem_titulo'`; e o **mesmo gestor
     setorial** credita, sem título, uma fatura cujos itens são **todos do setor
     dele** — e **passa**.
     🔴 **Sem a negativa, uma implementação que simplesmente PULE a alçada
     quando não há título passa em tudo** — e o operador de um setor abate o
     saldo de uma fatura consolidada que é de dois. **Sem a primeira âncora, uma
     que recusasse todo crédito sem título passaria na negativa; sem a segunda,
     uma que exigisse escopo `tudo` para o `'sem_titulo'` também** — e o efeito
     voltaria a ser inalcançável para quem opera por setor, que é a maioria.
     ⚠️ **É o mesmo par do caso 3 (b), na porta do crédito:** a régua é
     *"todos os setores dos itens"*, e **item sem setor não é item fora do
     alcance** (§5.10, terceira perna);
   - 🔴 **E a NEGATIVA que prova a segunda forma do teto da guarda 9 (§9.3), sem
     a qual esta perna inteira é inalcançável:** na **mesma** fatura sem título,
     um crédito **maior que o saldo da FATURA** → `22023`, **e um crédito dentro
     dele PASSA**. ⚠️ **É o par que separa *"não há título, logo o teto é a
     fatura"* de *"não há título, logo o teto é zero"** — e a segunda leitura,
     que era a da versão de 06/09, **recusa todo crédito positivo** e torna o
     valor `'sem_titulo'` do `check` de §5.4 impossível de gravar. **Sem a
     negativa, uma implementação que devolvesse o teto zero passa na asserção de
     cima só quando o crédito é zero — que a guarda 5 já recusa;**
   - 🔴 **AS DUAS DE `p_titulo` (N4, guarda 7), e são o par que prova que a RPC
     não adivinha:** numa fatura de **dois** títulos, `p_titulo` **nulo** →
     `22023` (*"escolha contra qual"*), e um `p_titulo` que é título **de outra
     fatura** → `22023` com mensagem própria. ⚠️ **As duas âncoras:** numa fatura
     de **um** título, `p_titulo` nulo **PASSA** (é o caso comum, e sem esta
     âncora uma RPC que exigisse sempre o título passaria nas duas negativas e
     quebraria a emissão do dia a dia); e na fatura de dois, `p_titulo` correto
     **PASSA e reduz SÓ aquele**;
   - 🔴 **AS DUAS DA GUARDA 10 — o título alterado à mão, `55000`, uma por perna.**
     Sobre uma fatura de 1.000 **sem crédito nenhum**, um `update` direto em
     `transacoes` antes da chamada: **(a)** `valor = 950` → um crédito de 100
     morre em `55000`; **(b)** `data = vencimento + 1` → o mesmo `55000`. 🔴 **Com
     a asserção de estado ao lado: `transacoes.valor` continua 950 e
     `fatura_creditos` continua sem linha nenhuma** — sem ela, uma RPC que
     levantasse depois de já ter reduzido o título passaria no código e teria
     mexido no dinheiro. ⚠️ **A perna da DATA é a esquecida**, e a de valor sem
     ela deixa metade da guarda por escrever. 🔴 **A âncora do outro lado é o
     SEGUNDO crédito parcial de cima**, que **passa** com `transacoes.valor` = 700
     contra um `total` de 1.000: as duas provas juntas são o que separa *"o título
     não bate com o SALDO"* (adulteração) de *"o título não bate com o TOTAL"* (a
     própria RPC trabalhando) — a distinção inteira de §9.3. ⚠️ **Sem estas duas,
     uma implementação SEM a guarda 10 passa nas quatro pernas do efeito e em
     todas as outras negativas deste caso**, e títulos ajustados à mão são
     corrompidos em silêncio;
   - as negativas: `p_valor` nulo → `22023`; `p_valor = 0` → `22023`;
     🔴 **`p_valor` maior que o saldo DO TÍTULO → `22023`** (N4), com a âncora do
     outro lado — **o crédito exatamente igual ao saldo do título PASSA**.
     ⚠️ **E a asserção que separa os dois saldos: numa fatura de dois títulos de
     1.000 cada, um crédito de 1.500 contra UM deles é RECUSADO** — mesmo cabendo
     no total da fatura. **Sem ela, uma guarda que comparasse com
     `faturas.total` passa em todas as outras;** `p_motivo` vazio → `22023`;
     fatura `'cancelada'` → `42501`; 🔴 **e a de N1: quem tem `faturar` e não tem
     `creditar_fatura` → `42501`**;
   - 🔴 **A ALÇADA DO CRÉDITO É DO TÍTULO, e este par é a prova** (§9.3, guarda
     **8**): numa fatura com itens de **dois setores**, o gestor que alcança **só
     o setor A** 🔴 **CREDITA o título do setor A** — e é **recusado com `42501`**
     no título do setor B, **com a asserção de estado ao lado: nada em
     `fatura_creditos` e `transacoes.valor` daquele título inalterado**.
     ⚠️ **A metade que PASSA é a que importa**: uma guarda de alçada copiada do void —
     que exige **todos** os setores da fatura, como a versão de 06/09 escrevia —
     **passa na negativa e reprova na âncora**, e o sintoma em produção é o
     gestor setorial sem conseguir creditar o próprio setor numa fatura
     consolidada. 🔴 **E a âncora do void ao lado, no caso 7: lá o MESMO gestor
     que alcança só o setor A é recusado ao ANULAR a fatura de dois setores** —
     o par de casos é o que prova que a diferença entre a guarda 4 do void e a
     guarda 8 do crédito é deliberada;
   - 🔴 **e a numeração: o segundo crédito da mesma fatura é `numero = 2`, e o
     primeiro crédito de OUTRA fatura é `numero = 1`** — o par que prova que o
     número é **por fatura** (sem ele, um `max` global passa);
   - 🔴 **A ASSERÇÃO DE ORDEM (C), e ela é a única prova de que a reordenação de
     07/09 não volta atrás:** o gestor que **não alcança o setor do título**
     (guarda **8**, `42501`) chama com **`p_titulo` NULO** numa fatura de **três**
     títulos (guarda **7**, `22023`) → 🔴 **sai `22023`**, porque a guarda 7
     **resolve o alvo** e as guardas 8, 9 e 10 são todas leitoras dele.
     **Âncora:** o **mesmo** chamador com `p_titulo` preenchido e válido →
     **`42501`**. ⚠️ **Sem este par, a ordem antiga — que devolvia *"você não tem
     permissão"* onde a resposta certa é *"escolha contra qual título"* — passa
     verde em todas as outras asserções deste caso.** **É o molde (A) e (B) do
     caso 4, aplicado à RPC de crédito.**
9. 🔴 **`previa_de_fatura` (N6) — e o caso inteiro é sobre ela CONCORDAR com a
   emissão.**
   - 🔴 **A asserção que define o caso: a prévia, e depois a emissão sobre
     EXATAMENTE a mesma seleção, na mesma prova — e o que a prévia disse é
     comparado com o que a emissão GRAVOU.** Três metades, todas obrigatórias:
     **(i)** `previa.total` = **`faturas.total`** da fatura que nasceu;
     **(ii)** `previa.itens`, **item a item**, = as linhas de `fatura_itens`
     daquela fatura em `valor`, `valor_integral`, `pro_rata_dias`,
     `pro_rata_dias_base`, `competencia` e `vencimento` — **mesma contagem e
     mesmos valores**, comparadas ordenadas por `(vencimento, descricao)` para
     não depender da ordem de retorno;
     **(iii)** `previa.titulos`, **título a título**, = as `transacoes` de
     entrada que a emissão criou: o `vencimento` da prévia contra a `data` da
     transação, o `valor` contra o `valor`, e o `setor` — que na prévia é
     **nome** — contra `setores.nome` do `setor_id` da transação, 🔴 **com a
     perna do NULO: título sem setor na prévia é `setor` nulo e `setor_id` nulo
     na transação** (§8.4). **E a contagem bate com `retorno.titulos`**, que é a
     chave escalar que a emissão devolve.
     ⚠️ **A comparação é entre a prévia e o ESTADO GRAVADO, e nunca contra
     números escritos à mão no teste.** **Contra literais, as duas podem estar
     erradas juntas e o teste fica verde; contra o gravado, uma segunda
     implementação do pro rata aparece na hora**, que é a única coisa que N6
     pode quebrar em silêncio.

     > 🔴 **Por que contra o GRAVADO, e não contra o retorno da emissão.** O
     > retorno de `emitir_fatura` é **selado em cinco chaves escalares**
     > (§5.7) — `numero`, `titulos`, `parcelas_neutralizadas`,
     > `parcelas_mantidas`, `pro_rata` —, **sem `total`, sem itens e sem lista
     > de títulos**: uma comparação escrita contra `retorno.total` lê `undefined`
     > e ou trava a suíte, ou passa verde comparando nada com nada.
     > ⚠️ **A saída NÃO é inchar o retorno**, e o motivo é de domínio, não de
     > esforço: **o que a emissão promete ao operador é o aviso** (*"Fatura 47
     > emitida — 3 títulos a receber"*), e **o que ela promete ao cliente é o
     > documento** — que é o que ficou **gravado**. 🔴 **Um retorno que ecoasse os
     > números calculados poderia concordar com a prévia e mesmo assim divergir
     > do que foi escrito** — é justamente a divergência que o **passo 7** de
     > §8.3 existe para pegar (*"conferir o total contra o que ficou gravado"*).
     > **Comparar contra o gravado é a prova mais forte, e é a única que fecha as
     > duas perguntas de uma vez: *"a prévia mentiu?"* e *"a emissão gravou o que
     > calculou?"***
     > 🔴 **E a defesa de §5.7 continua de pé sem uma linha de exceção:** as
     > **cinco chaves existem SEMPRE**, e nenhuma chave nova entra — **chave
     > ausente continua sendo o que transforma *"não houve"* em *"não sei"***;

   - 🔴 **E a metade escalar, que é a que o retorno REALMENTE responde:**
     `retorno.titulos` = **a contagem de `previa.titulos`**, e `retorno.pro_rata`
     é **`true` se e só se algum item da prévia tem `pro_rata_dias` não nulo**.
     ⚠️ **Sem este par, as duas chaves que a tela usa para compor o aviso podem
     mentir sem que nada fique vermelho** — e o operador que emitiu três títulos
     lê *"1 título a receber"*;
   - 🔴 **`parcelas_a_substituir` da prévia = `parcelas_neutralizadas` do retorno
     da emissão**, no cenário do caso 6, **e a lista `parcelas` nomeia as mesmas
     parcelas que ficaram com `substituida_por_fatura_id` preenchida.** ⚠️ **É a
     metade que paga a dívida 201**, e sem ela a prévia pode dizer "3" e a
     emissão apagar 2;
   - 🔴 **A PROVA DE QUE ELA NÃO ESCREVE, e são quatro contagens antes e depois:**
     `faturas`, `fatura_itens`, `transacoes` e as cobranças com `faturada_em`
     **não nula** ficam **inalteradas** depois de chamar a prévia. ⚠️ **Sem esta
     asserção, uma prévia que carimbasse `faturada_em` passa em todas as outras**
     — e o sintoma em produção seria uma cobrança que some da lista de faturáveis
     só de o gestor abrir o diálogo.
     ⚠️ **E a quinta coisa que a prévia não faz — TRAVAR — NÃO se prova aqui, e
     é deliberado:** o PGlite roda numa conexão só, um `for update` que ninguém
     disputa **nunca espera**, e um teste escrito para isso ficaria verde com a
     trava presente. 🔴 **Quem prova é a asserção 17 do Bloco K** (§5.11), que
     lê o corpo da função. **Não invente aqui um teste de contenção que o
     runner não tem como observar;**
   - **as negativas, e são as mesmas guardas:** cobrança **já faturada** →
     `22023`; **nenhuma linha** → `22023`; 🔴 **quem não tem `faturar` →
     `42501`**; 🔴 **e a de alçada multi-setor: emissor que alcança um dos dois
     setores → `42501`, sem devolver valor nenhum** — ⚠️ **esta é a que impede a
     prévia de virar porta de vazamento**, e ela não tem substituto: a RPC é
     `security definer` e leria os dois contratos sem reclamar.
   ⚠️ **A âncora positiva de todas elas é a primeira asserção deste caso.**
10. 🔴 **A leitura por SETOR (N3) — e este é o único caso que não escreve nada.**
    Cenário: um espaço com **dois setores**, uma fatura com itens **só do setor
    A**, e três atores — o **dono** (escopo `tudo`), um funcionário de escopo
    `setor` **no setor A** e um de escopo `setor` **no setor B**.
    - **âncoras positivas:** o dono **vê** a fatura, os itens e os créditos; o do
      **setor A vê os três** também;
    - 🔴 **a negativa que é a decisão inteira: o do setor B NÃO vê a fatura, NÃO
      vê os itens e NÃO vê os créditos** — `count(*) = 0` nas três, e **não
      `42501`**: é `select`, e RLS **filtra** (`CLAUDE.md`);
    - 🔴 **a perna da AUTORIA: uma fatura emitida PELO funcionário do setor B, com
      itens do setor A, É VISÍVEL PARA ELE** (`emitida_por`). ⚠️ **Sem ela, a
      quarta perna do predicado de §5.8 pode estar ausente e todas as outras
      asserções passam** — e quem emitiu perde de vista o que emitiu;
    - 🔴 **a fatura SÓ DE AVULSOS (itens sem setor): o do setor A NÃO a vê, e o
      emissor vê** — é a dívida 205 escrita como asserção, para que ela seja um
      fato conhecido e não uma descoberta;
    - 🔴 **e a prova, EM RUNTIME, de que a cadeia de policies NÃO RECURSA**: as
      leituras acima **retornam**, em vez de levantar `42P17`
      (`infinite recursion detected in policy for relation`). ⚠️ **E ela tem de
      ser feita pelo ator de escopo SETORIAL, nunca só pelo dono:** quem tem
      escopo `tudo` sai pela **primeira** perna do predicado e **nunca chega** às
      pernas que recursam — uma prova feita só com o dono fica **verde sobre o
      ciclo fechado**. 🔴 **A leitura de `fatura_itens` pelo funcionário do setor
      B na fatura que ELE emitiu é a que exercita a quarta perna**, que é a que
      consultava `faturas`.
      **É a armadilha de §5.8, e ela não falha em código nenhum — falha em
      runtime, na primeira leitura.** ⚠️ **A metade estática é a asserção 16 do
      Bloco K** (§5.11), que **aborta a migration** se alguém reintroduzir a
      referência: **as duas metades existem porque a prosa sozinha já falhou uma
      vez, em 06/09.**

⚠️ **Os casos 2 a 9 DEVEM nascer vermelhos**  — e o **10 também**, que é de
leitura mas depende das policies de N3 — — asserção antes da guarda existir
(regra 1 do `docs/HARNESS.md:144`), com o vermelho pré-conserto **colado
literalmente** no relatório. 🔴 **E o Bloco K na passada vermelha afere só o que
existe** (§5.11) — senão o rollback da transação deixa **todos** os casos
vermelhos pelo mesmo motivo e apaga o sinal.

**O que este arquivo NÃO prova, de propósito** (dívida 69, corte do dono em
03/09, mantido): isolamento entre espaços, cascade de `espacos`, o
`0060_down.sql`, e o `alter default privileges` — `pg_default_acl` depende dos
papéis do Supabase e não sobrevive ao PGlite. **Escrito no docblock**, para
ninguém supor cobertura que não existe.

### 11.3 O que **não** ganha teste, e por quê

- **A ordem dos gatilhos.** As três tabelas novas **não têm gatilho nenhum**;
- 🔴 **`permissoes.spec.ts` MUDA, e esta linha era o oposto disso.** N1 traz dois
  verbos: aquele arquivo e `VERBOS_DO_ADMIN_HOJE`
  (`app/tests/migration-0050.spec.ts:86`) **têm de crescer**, e o segundo **fica
  vermelho sozinho** quando o enum cresce — é o guardião da `0050` funcionando
  como foi desenhado (`0054:1155-1162`). ⚠️ **Não é teste novo desta fase: é
  atualização obrigatória de teste existente**, e está na lista de §11.5;
- **A conta do pro rata no cliente.** Ela não existe (§10.4) — 🔴 **e N6 não a
  cria**: a prévia é do **servidor**, e a tela só exibe o que ela devolveu;
- 🔴 **O gate dos verbos nos botões da seção 6 e da aba.** Decisão
  consciente: os predicados de verbo já têm unit, o lado do banco tem as
  negativas do caso 3, e o que sobra é a **composição em JSX** — que só um
  segundo smoke alcançaria. **A política é UM smoke por fase.** ⚠️ **A defesa é a
  forma** (cada linha da tabela de §10.3 carrega o próprio estado) **e o roteiro
  manual**;
- 🔴 **Os quatro avisos de `efeito`** (§9.3). São quatro composições de string; o
  banco prova os quatro `efeito` no caso 8, e a tela não tem prova. ⚠️ **É a
  lacuna mais cara desta lista**, porque a de `'devolucao_criada'` é a única que
  o operador precisa **entender** para não emitir a devolução duas vezes. **A
  defesa é o passo 5 do roteiro manual;**
- 🔴 **A leitura do embed `fatura_substituta` na tela de Vendas** (§10.6). O
  banco prova o dado (caso 6: `substituida_por_fatura_id` preenchida), mas
  **nenhum teste prova que a tela imprime o `#N`**: o smoke desta fase é da aba
  Faturamento, e o de Vendas é de outra fase e não conhece a coluna nova. ⚠️ **Um
  `?.[0]?.numero` no lugar de `?.numero` passa em TODA a suíte** e só aparece no
  **passo 3 do roteiro manual** (§15), que é condição de parada. **É a segunda
  lacuna mais cara desta lista**, e a defesa é a regra escrita em §10.6;
- 🔴 **A TELA da prévia** (N6). O banco prova a RPC inteira no caso 9 — os
  números, a concordância com a emissão e o fato de ela não escrever —, mas
  **nenhum teste prova que o diálogo mostra as parcelas antes de confirmar**. O
  smoke desta fase abre a aba e não emite nada (§11.4). ⚠️ **Uma prévia que a
  tela chama e não exibe passa em toda a suíte** e devolve a fase ao estado da
  dívida 201 sem que nada fique vermelho. **A defesa é o passo 3 do roteiro
  manual, que agora exige ver o número ANTES de confirmar.**

### 11.4 UM smoke de browser — `app/tests/visual-empresa/faturamento.spec.ts`

**Arquivo novo** (a aba é nova). Rede mockada no molde de `contratos.spec.ts`,
com `**/rest/v1/faturas*`, `**/rest/v1/fatura_itens*`,
`**/rest/v1/contrato_cobrancas*` e `page.clock.setFixedTime` **obrigatório** (o
período padrão é função do relógio). ⚠️ **A condição do void deixou de ser** —
N2 tirou a régua de calendário —, **e o relógio continua obrigatório pelo
período.**

**Um clique só, e ele não é de mutação:** abrir a aba Faturamento. As asserções:

1. a aba aparece na nav e a tela abre **com o período padrão preenchido**;
2. 🔴 **a lista agrupa por CLIENTE** (N5), e o **total do grupo** é a soma **das
   faturáveis** — com uma cobrança **já faturada** no mock que **não aparece**
   (as duas metades na mesma asserção: é a fronteira de `faturada_em` na tela).
   ⚠️ **E o mock traz um cliente com DOIS contratos**, senão *"agrupa por
   cliente"* e *"agrupa por contrato"* renderizam igual e a asserção não decide
   nada;
3. o bloco de faturas do período mostra **status** e 🔴 **UM ESTADO POR TÍTULO**
   (N4) — o mock traz uma fatura de **dois** títulos com estados diferentes, e a
   asserção exige **as duas linhas** —, com uma fatura **anulada** visível e
   marcada;
4. 🔴 **nenhum botão de "Enviar ao cliente" em lugar nenhum da tela** (§1.1) —
   `toHaveCount(0)`, **com âncora positiva na mesma prova**: o botão *"Emitir
   fatura"* **existe**.

⚠️ **A asserção 4 é a única prova automática de D1/D4**, e sem a âncora ela
passaria verde numa tela que não renderizou nada.

### 11.5 Portão de fecho, que não se corta

`npm run lint` (zero avisos `jsx-a11y`), `npm run build`, e as três suítes **em
série, uma por vez** — **nunca `npm test`**. Ler a linha `N failed` e **nunca** o
exit code de um `| tail`.

⚠️ **`visual-empresa` leva ~10 minutos e estoura a janela de 600s do harness**
(`docs/HARNESS.md:146-163`): **o subagente roda por ARQUIVO**; **a suíte inteira
é do orquestrador**, no fecho.

🔴 **A lista de atualizações obrigatórias — e esta fase, ao contrário da `0058`,
tem uma lista LONGA. Confira que está completa:**

| O quê | Onde |
|---|---|
| 🔴 **A nav ganha o 13º item** e **VINTE E UMA asserções de contagem em NOVE arquivos** sobem — ⚠️ **esta lista já esteve curta DUAS vezes; a tabela completa é a do plano da fase, seção *"Por que esta ordem"*** | `itensDeNavegacao.ts:82`, `nav-por-permissao.spec.ts:65,71,96,104` **e mais oito arquivos**, `paleta.spec.ts` (que afere também a **paleta de comandos** e **posições**) e `topbar-durante-resolucao-nav.spec.ts:98` inclusive |
| 🔴 **O `grep` de contagens é DOIS, e o segundo é obrigatório** — o do seletor não enxerga localizador guardado em variável, e foi assim que a lista nasceu curta | `grep -rn "nav-empresa" app/tests --include=*.spec.ts \| grep -i count` **e** `grep -rn "toHaveCount(1[0-3])" app/tests --include=*.spec.ts` |
| A rota `/empresa/faturamento` e o `paths.empresaFaturamento` | roteador e `paths` |
| 🔴 **O sexto estado do recebível, o docblock que diz "cinco" e o embed do `#N`** | `PedidosDoEspaco.tsx:51-58`, o `if` da ordem em `:636-641` e o `COLUNAS` de `services/pedidos.ts` (§10.6) |
| A seção **6** da ficha do contrato — **sem renumerar as cinco**, e 🔴 **com as DUAS pernas da leitura** (itens do contrato ∪ `emitida_do_contrato_id`, §10.3) | `FichaDoContrato.tsx` |
| 🔴 **`traduzirErroDeContrato` passa a tratar `23001` ALÉM de `23503`** — o `RESTRICT` de `fk_item_contrato` levanta códigos diferentes em PG 17.6 (produção) e PG 18.3 (PGlite), §5.5 | `lib/services/contratos.ts:606` |
| `0057_down.sql` e `0058_down.sql` ganham os três `drop table` no topo | `supabase/migrations/rollback/` |
| `database.ts` ganha 3 tabelas + 1 coluna + 🔴 **4 RPCs** | `app/src/types/` |
| 🔴 **`docs/MAPA-DE-PROCESSOS.md`: `10.6` marcado como NÃO COBERTO** | linha 73 |
| 🔴 **N1 — os dois verbos na tela de cargos, em `VERBOS_DO_ADMIN_HOJE` e em `permissoes.spec.ts`** | tela de cargos, `app/tests/migration-0050.spec.ts:86`, `permissoes.spec.ts` |
| 🔴 **N1 — a ORDEM de aplicação: `0059` (enum) ANTES da `0060`, em transações separadas** | `supabase/migrations/`, e §11.6 |

⚠️ **Três destas o compilador não denuncia:** o docblock que diz "cinco", a
ordem do `if` de §10.6 e 🔴 **os dois checkboxes da tela de cargos** — o verbo
existe, o Admin o tem, e ninguém mais consegue recebê-lo. **A quarta que ele não
denuncia é o `10.6` do mapa**, e ela é a única entrega textual de uma decisão do
dono.

Mais a **sonda de compilação** do `docs/HARNESS.md:106-133`: listar todo
`as unknown as` e todo `as X` sobre resultado de consulta nos arquivos da fase,
removê-los, rodar `npx tsc -b` de dentro de `app/`, colar o que gritou e
restaurar, **com âncora positiva na mesma rodada**. 🔴 **Alvo garantido aqui: os
TRÊS retornos `jsonb`** — o PostgREST os entrega como `unknown`, e um `as` mal
posto ali esconde exatamente a mudança que a asserção 13 existe para provar.
⚠️ **O da prévia é o mais perigoso dos três**, porque o retorno dela é aninhado
(`itens[]`, `titulos[]`, `parcelas[]`): um `as` no topo apaga o erro de **todas**
as chaves de dentro de uma vez.

### 11.6 Aplicação em produção

**A migration NÃO vai a produção com a fase.** Aplicar exige autorização
explícita do dono **na hora, naquela conversa** (dívidas 70/77).

Quando ele autorizar:

1. **Ensaio a seco primeiro** — imprimir a lista de instruções que o aplicador
   separou e conferir **uma a uma** contra o arquivo (a `0019` descartou em
   silêncio 10 comandos precedidos de comentário);
2. 🔴 **DUAS transações, nesta ordem, e NUNCA na mesma** (N1, §5.0): primeiro a
   `0059` — **duas instruções, só os `alter type`** —, e **só depois** a `0060`,
   **instrução por instrução**, conferindo `rowCount`, dentro de `BEGIN/COMMIT`.
   ⚠️ **Juntá-las é `55P04` e a fase inteira aborta**; e **conferir entre as
   duas** que `permissao_cargo` já tem treze valores é o que separa *"a `0059`
   rodou"* de *"o `COMMIT` respondeu ok"*, que a `0018` ensinou não serem a mesma
   coisa. **Nunca o arquivo inteiro numa query só;**
3. 🔴 **A janela de risco desta fase é o `alter table pedido_parcelas`** (§5.6).
   É `add column` **nulável, sem default** — o Postgres não reescreve a tabela e
   o lock é de metadados, mas ele **espera** as transações em curso. Aplicar
   **fora do expediente é instrução, não preferência**;
4. **Prova por comportamento, não por log:** reler o banco — as três tabelas com
   `relrowsecurity`, **uma** policy em cada, as 🔴 **dezesseis** funções, 🔴 **catorze**
   com `EXECUTE` só para `authenticated`, `contrato_congelado` **e
   `montar_linhas_de_fatura`** sem `EXECUTE` para ninguém — e, 🔴 **as TRÊS
   provas que só esta fase tem**:

   ```sql
   select column_name, is_nullable from information_schema.columns
    where table_schema = 'public' and table_name = 'pedido_parcelas'
      and column_name = 'substituida_por_fatura_id';
   -- espera-se: uma linha, is_nullable = YES

   select p.proname, pg_catalog.pg_get_function_result(p.oid) from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('emitir_fatura','emitir_credito_de_fatura','previa_de_fatura');
   -- espera-se: jsonb nas TRES

   --  A TERCEIRA PROVA, e ela e a de N1: a concessao do Bloco J2 (5.10-B).
   -- E A UNICA QUE SO PRODUCAO PODE DAR -- no PGlite nao ha cargo nenhum
   -- quando a migration roda, e a assercao 14 passa por vacuidade.
   select id, nome, nivel, permissoes from public.cargos
    where nivel = 1 and protegido;
   -- espera-se: TODOS com 'faturar' E 'creditar_fatura' no array
   ```

   🔴 **Com a foto de ANTES nas três** — a coluna **não existe**, as funções
   **não existem**, e 🔴 **os cargos nível 1 NÃO têm os dois verbos** —, senão
   "existe" não prova nada. **É a disciplina do `void` → `integer` da fase
   anterior**, e na terceira ela é o **único** lugar em que o retroativo de N1
   pode ser provado;
5. **Pelo PostgREST:** um `select` em `faturas` que devolve lista vazia, e um
   `rpc('emitir_fatura')` como usuário **sem `faturar`** que devolve `42501`;
6. **A prova de que as três tabelas são seladas:**

   ```sql
   select grantee, privilege_type from information_schema.table_privileges
    where table_schema = 'public'
      and table_name in ('faturas','fatura_itens','fatura_creditos')
      and grantee in ('authenticated','anon');
   ```

   **Espera-se:** `authenticated` com **`SELECT` e mais nada**; `anon` **não
   aparece**;
7. **Arquivo em ASCII puro**, pooler `aws-1-sa-east-1`, credenciais pelo
   `tail -1` do arquivo (o primeiro `sbp_` é o revogado).

---

## 12. Riscos, em ordem de dano

1. 🔴 **A dupla contagem resolvida pela metade.** A D3 (§8.5) apaga as parcelas
   pendentes **na primeira fatura de cada contrato** (N5) e nunca mais. Se ela
   **não** rodar — porque
   `pedido_id` era nulo, porque a primeira fatura foi anulada e a segunda não
   dispara, ou porque o executor a pôs no lugar errado do fluxo —, o Volt passa a
   contar o mesmo dinheiro duas vezes **e ninguém vê**, porque as duas linhas
   são plausíveis. **Defesa:** o caso 6 do teste, com as **seis** asserções e o
   par *primeira × segunda fatura*, o **caso 9** (a prévia diz o número **antes**)
   e o passo 3 do roteiro manual.
   🔴 **E N5 abriu uma porta nova neste mesmo risco:** numa fatura consolidada, a
   D3 tem de decidir **por contrato**. Uma implementação que decidisse uma vez
   para a fatura ou apaga parcelas de um contrato já faturado antes, ou não apaga
   nenhuma. **Defesa:** a sexta asserção do caso 6.
   🔴 **E a variante silenciosa deste mesmo risco é a ORDEM das duas escritas**
   (§8.5): `delete` antes do `update` faz o `on delete set null` de `0054:308`
   zerar `transacao_id` primeiro, o `update` casar **zero linhas** e
   `substituida_por_fatura_id` ficar nula **sem erro nenhum** — a dupla contagem
   fica resolvida no caixa e **o rastro dela some**, levando junto o sexto estado
   de §10.6. **Defesa:** a asserção de `substituida_por_fatura_id` no caso 6, que
   é a única que a enxerga.
   🔴 **A terceira porta é a dupla contagem DENTRO da mesma fatura**: um
   `p_cobrancas` com UUID repetido cobra a mesma competência duas vezes.
   **Defesa:** a quinta perna da guarda 10 (§8.2), a constraint
   `uq_fatura_itens_cobranca` (§5.5) e a negativa correspondente do caso 4.
2. 🔴 **A `transacao` com `setor_id` errado.** Se o `update ... set setor_id =
   null` da guarda 9a (§8.4) for omitido — e ele **parece redundante** —, todo
   título de item **sem setor** (contrato sem setor, ou **avulso**) cai na DRE do
   **setor do emissor**, em silêncio. 🔴 **E N4 acrescentou uma segunda forma de
   errar exatamente isto: pôr o `if` FORA do laço dos títulos** — ele olharia um
   setor só e deixaria os outros títulos com o setor do emissor. **É o defeito que `0054:667-694` documenta em vinte linhas porque
   ele custou caro**, e ele volta inteiro aqui. **Defesa:** a leitura daquele
   bloco e a **quarta asserção do caso 2** (§11.2), com as **duas pernas** —
   contrato **com** setor (âncora) e 🔴 **contrato SEM setor emitido por usuário
   com setor DIFERENTE**, que é a única forma de o teste enxergar a omissão —
   🔴 **mais a quinta asserção do caso 2** (dois setores no mesmo vencimento),
   que é a que enxerga o `if` içado para fora do laço.
3. 🔴 **O descarimbo esquecido no void.** Se `cancelar_fatura` não devolver
   `faturada_em` a nulo (§9.2, passo 2), as competências da fatura anulada ficam
   **impossíveis de cobrar para sempre** — e nada acusa: a tela simplesmente não
   as oferece mais. **Defesa:** a âncora do caso 7 (a segunda emissão sobre a
   mesma cobrança **passa**), que é a única prova que o descarimbo tem.
4. 🔴 **Confundir void com crédito.** As duas regras de §9 são opostas em uma
   coisa (uma apaga, a outra nunca apaga) e parecidas em tudo o mais. **Um
   "simplificador" as unifica**, e o resultado é ou um estorno que apaga receita
   recebida, ou uma anulação que deixa título vivo. **Defesa:** o par de
   asserções do caso 8 (título pendente × título recebido) e o comentário
   **dentro** das duas funções.
5. 🔴 **`fk_item_cobranca` abortando a migration com `42830`** num banco onde
   `uq_contrato_cobrancas_espaco_id` não exista. **Defesa:** o **Bloco 0, o
   pré-voo** (§5.11-A), que roda **antes de qualquer DDL** e fala com nome. ⚠️
   **A asserção 12 do Bloco K NÃO serve para isto** — ela é a última coisa do
   arquivo, e numa transação só o `42830` do Bloco D a leva junto. **Foi por
   isso que o pré-voo passou a existir.**
   🔴 **E o gêmeo interno deste risco:** `fk_item_fatura` e `fk_credito_fatura`
   apontam para `faturas (espaco_id, id)`, cuja PK é **simples**. Escritos antes
   de `uq_faturas_espaco_id`, dão o **mesmo `42830`** — agora por defeito desta
   fase, e não da anterior. **Defesa:** a ordem escrita e justificada em §5.5, os
   dois índices únicos **antes** do `do $$`.
6. 🔴 **A PRÉVIA DIVERGIR DA EMISSÃO** (N6). Uma prévia que dissesse um total,
   um pro rata ou um número de parcelas **diferente do que a emissão faz** é pior
   que prévia nenhuma: ela é consultada justamente para confirmar uma operação
   sem volta. **Defesa estrutural:** as duas RPCs chamam
   `montar_linhas_de_fatura` (§8.3-A) e a **mesma** primeira varredura da D3 —
   não há segunda implementação para divergir. **Defesa de teste:** a primeira
   asserção do caso 9, que compara a prévia com **o que a emissão GRAVOU** —
   `faturas.total`, as linhas de `fatura_itens` e as `transacoes` dos títulos —,
   nunca contra literais. 🔴 **E é contra o gravado de propósito:** o retorno de
   `emitir_fatura` é selado em cinco chaves escalares (§5.7) e **não tem total,
   nem itens, nem lista de títulos** para comparar; **e mesmo que tivesse, ele
   diria o que a RPC calculou, não o que ela escreveu** — que é a mesma
   divergência que o passo 7 de §8.3 existe para pegar.
7. 🔴 **A PRÉVIA VAZAR VALOR** (N6). Ela é `security definer` e devolve valor de
   contrato: **sem a guarda de alçada, ela lê contratos fora do alcance de quem
   chamou** — vazamento igual ao de uma listagem, numa tela em que ninguém
   procura vazamento porque *"ela não faz nada"*. **Defesa:** as guardas
   compartilhadas e a negativa multi-setor do caso 9.
8. 🔴 **A RECURSÃO DE POLICY** (N3). Acrescentar a `fatura_itens_select` a perna
   `exists (... from faturas ...)` — a que `pedido_itens_select` usa e que parece
   a coisa certa a copiar — fecha o ciclo com `faturas_select` e **derruba toda
   leitura das duas tabelas em runtime**. **Defesa:** o aviso dentro de §5.8 e a
   última asserção do caso 10, que é a única que a executa.
9. **A ausência de agendador** (§6.1, dívida 192). Ninguém é lembrado de faturar.
   **Defesa:** a aba, que mostra o vencido assim que alguém abre.
10. 🔴 **O contrário do risco antigo: alguém RESTAURAR a leitura aberta** (§5.8).
    A versão anterior desta spec deixava as três tabelas legíveis por todo membro
    do espaço, e o texto que justificava isso era persuasivo. **N3 derrubou.**
    **Defesa:** o caso 10, cuja negativa fica vermelha no instante em que a
    policy voltar a ser `espaco_id in (espacos_meus())`.
11. **`supabase/schema.sql` continua desatualizado** (reflete até a `0025`) e a
    lacuna cresce com mais três tabelas. PARTE 7 do roadmap; não bloqueia.

---

## 13. Dívidas que esta fase registra — **187 a 209**

A fase Contratos 2 usou **170–186** (mais a `186-A`). Entram em seção nova
*"Da fase Faturamento — a fatura e o título a receber (06/09)"*.

| # | Resumo |
|---|---|
| 187 | 🔴 **`10.6` (envio ao cliente) NÃO é coberto** — decisão do dono (D1/D4). Enviar de verdade exige provedor de e-mail, domínio verificado (SPF/DKIM/DMARC) e fila de reenvio, mais um agendador que este sistema não tem. **A fatura existe e ninguém a envia:** quem manda é a pessoa, pelo canal que já usa. Registrado também em `docs/MAPA-DE-PROCESSOS.md` |
| 188 | 🔴 **O comentário de `v_ja_vigorou` na `0058` diz "QUATRO consumidores" e são CINCO** — `emitir_fatura` é o quinto, numa terceira função. A `0058` está aplicada e é **imutável**; o único conserto possível é o comentário de `emitir_fatura` dizer onde está a mentira (§2.1) |
| ~~189~~ | ✅ **RESOLVIDA por N5.** A fatura é do cliente e agrupa contratos dele; `faturas.contrato_id` não existe (desceu para o item). A alçada virou *"o emissor alcança TODOS os setores dos itens"* (§8.2, guarda 4), o pro rata é por item e a D3 é por contrato. **Fica registrada como resolvida, não some**: o argumento que a sustentava ("a alçada não seria definível") reaparece em toda revisão |
| 190 | 🔴 **Título apagado à mão não tem como religar** — se alguém apagar o lançamento pela tela de Lançamentos, aquele **título** da fatura fica sem conta a receber (`fatura_itens.transacao_id` nulo), e a única saída é anular a fatura e emitir de novo. ⚠️ **Com N2 isso ficou MENOS grave** (o void não depende mais do mês) e **com N4 mais parcial** (só o título afetado). A tela avisa por título (§10.3); a RPC de religação é uma quinta que ninguém pediu |
| ~~191~~ | ✅ **RESOLVIDA por N1.** São dois verbos — `faturar` e `creditar_fatura` —, e a `0060` **concede os dois ao cargo nível 1** (§5.10-B). 🔴 **O argumento que a sustentava era falso e isso fica escrito:** o `editar_alheio` ficou inalcançável por **omissão**, não por impossibilidade. O par de migrations, esse era real, e foi pago |
| 192 | **Não há emissão automática nem lembrete** (§6.1): não existe agendador neste sistema (dívidas 145/146/167/180 pela quinta porta). Quem esquece de faturar, esquece; a defesa é a aba mostrar o vencido ao abrir |
| 193 | **Teto de 20 itens avulsos por fatura** (§6.4). Não é limite de domínio: é payload e erro de digitação em massa |
| 194 | 🔴 **Nada impede um item avulso de duplicar uma mensalidade que o plano já tem** (§6.4). O avulso não carimba nada e não entra na apuração. A defesa é a tela mostrar as cobranças faturáveis **ao lado** do campo de avulso |
| ~~195~~ | ✅ **RESOLVIDA por N6.** `previa_de_fatura` devolve o pro rata **item a item, com dias e base**, antes de emitir — e **sem duplicar a regra**, porque é a **mesma** `montar_linhas_de_fatura` que a emissão usa (§8.3-A). **O medo que sustentava a dívida — "a regra em dois idiomas" — era legítimo, e a saída foi uma função só, não um segundo cálculo** |
| 196 | **`contratos` não tem `conta_id`** (§8.1): `emitir_fatura` exige `p_conta` a cada emissão, e a tela lembra a última usada. Uma coluna em `contratos` resolveria, e é migration futura |
| 197 | 🔴 **RESOLVIDA PELA METADE por N4** (§8.4). Uma fatura agrupando três vencimentos gera **três** títulos, e cada um baixa sozinho — **a baixa parcial POR VENCIMENTO existe**. ⚠️ **O que continua sem existir é a baixa parcial DENTRO de um título**: quem pagar metade de um vencimento não tem como registrar. **A saída de mercado para essa metade é `12.x` (régua de cobrança), não esta fase** |
| 198 | 🔴 **A D3 é de MÃO ÚNICA** (§8.5, §9.2): anular a fatura **não ressuscita** as parcelas do pedido que ela substituiu. Apagar transação é irreversível e recriá-la exigiria inventar conta, data e setor. A tela do void diz isso antes de confirmar |
| 199 | **A D3 dispara UMA VEZ, na primeira fatura** (§8.5). Um pedido que ganhasse parcelas novas depois — o que nada faz hoje — voltaria a duplicar |
| 200 | **`podeAnularFatura` duplica as guardas 5–7 do banco** (§10.4, eram 5–8 antes de N2), como `podeAditarContrato` já duplica a guarda 5 da `0058`. Quem decide é o banco; a pura só evita oferecer botão que a RPC recusa. Mesma classe da dívida 103 |
| ~~201~~ | ✅ **RESOLVIDA por N6.** A prévia devolve `parcelas_a_substituir` **e a lista nominal** antes de confirmar. **Não repete nada em JavaScript:** é a **mesma primeira varredura** da D3 (§8.5), rodada sem a escrita que vem depois. ⚠️ **A tela ainda não tem prova automática de que EXIBE o número** — §11.3, e o passo 3 do roteiro manual é a condição de parada |
| 202 | 🔴 **Fatura não gera NFS-e** — `11.4` é do setor Fiscal e não desta fase. O Volt emite o **documento de cobrança**, não o **documento fiscal**, e nada no sistema diz isso ao operador hoje além do rótulo "fatura" |
| ~~203~~ | ✅ **RESOLVIDA por N5.** A âncora é `cliente_id`: **fatura só de itens avulsos, para um cliente sem contrato nenhum, é caso previsto** (§6.4). ⚠️ **O que ela deixa como resíduo é a dívida 205:** essa fatura nasce com todos os itens **sem setor** |
| 204 | 🔴 **A régua de cobrança (`12.2`) e a inadimplência (`12.6`) continuam sem dono.** A fatura vencida e não recebida **não dispara nada**: nem lembrete, nem juros, nem multa. É o próximo buraco visível depois desta fase |
| **205** | 🔴 **A fatura só de avulsos é INVISÍVEL para quem não a emitiu** (N3 + N5, §5.8). Item avulso não tem contrato, logo não tem setor; a fatura toda de avulsos não tem nenhuma perna de setor, e só escopo `tudo` e o emissor a alcançam. **É o mesmo comportamento de uma `transacao` de setor nulo**, e a saída para quem quiser o avulso dentro de um setor é lançá-lo como item de um contrato |
| **206** | **O crédito não distribui entre títulos** (N4, §9.3): `p_titulo` é obrigatório onde há mais de um. Distribuir sozinho seria a RPC decidindo dinheiro pelo operador — e um crédito distribuído teria **N efeitos** onde `fatura_creditos.efeito` guarda **um**. Quem quiser creditar dois títulos emite **duas** notas |
| **207** | 🔴 **A prévia não reserva nada** (N6, §8.6). Entre a prévia e a emissão alguém pode faturar a mesma cobrança, e o número de parcelas da D3 pode mudar. Quem fecha a janela é a guarda 10 mais o `get diagnostics` do passo 6 (§8.3), com `40001` — **o gestor vê "tente de novo", não um dado errado** |
| **208** | 🔴 **Os dois verbos novos só chegam sozinhos ao cargo nível 1** (N1, §5.10-B). Cargo de nível 2 em diante — o gerente, o financeiro — **depende de o dono marcar o checkbox**. ⚠️ **É o resíduo do `editar_alheio`, reduzido e não eliminado:** a diferença é que agora **alguém tem os verbos desde o primeiro dia**, então a capacidade nunca fica inacessível |
| **209** | **Contrato faturado não se apaga** (N5, §5.5): `fk_item_contrato` é `on delete restrict`, e apagar um contrato com item de fatura passa a falhar. 🔴 **Com DOIS códigos, e a diferença é de versão** (medido 07/09): `23503` em produção (PG 17.6) e `23001` no PGlite (PG 18.3), que é onde a suíte roda. **`traduzirErroDeContrato` trata os dois** — preso a um, escapa mensagem técnica hoje ou no dia do upgrade. **É comportamento novo numa tela existente**, e é o certo — as outras duas opções apagam uma linha de um documento emitido ou a transformam em avulso em silêncio |

---

## 14. Assumido, revisar — o que o dono **não** decidiu

> Cada bloco é uma pergunta que teria ido a `AskUserQuestion`. Reverter antes da
> implementação é barato; o custo depois está anotado.
>
> ⚠️ **As decisões do dono NÃO estão aqui** — nem as quatro D1–D4 (§1.0), nem as
> seis N1–N6 (§1.2). **E a decisão de que a fatura usa o valor em vigor mantido
> pelos aditivos (§7.1) também não**: ela é da fase anterior e não se reabre.
>
> 🔴 **QUATRO ITENS SAÍRAM DESTA LISTA em 06/09, e é por isso que ela encolheu:**
> *"sem verbo próprio"* (virou **N1**), *"uma fatura só agrupa o mesmo contrato"*
> (virou **N5**), *"o void só no mês corrente"* (virou **N2**) e *"as três
> tabelas são legíveis por todo membro"* (virou **N3**). ⚠️ **Nenhum deles volta
> a ser pergunta.** Os itens que restam foram **renumerados** — quem procurar
> "§14 item 4" numa nota antiga está procurando o void, que não mora mais aqui.

**1. 🔴 O pro rata é dias corridos sobre os dias REAIS do PERÍODO da
cobrança?** (§7.2)
· Assumido: **sim**, e **inclusivo nas duas pontas**.
· 🔴 **"Período" e não "mês":** a cobrança pode ser mensal, trimestral,
semestral ou anual (`0057:154`, `0058:599-605`), e **uma linha trimestral vale
três meses de serviço**. A base tem de medir o mesmo intervalo que o valor da
linha cobre.
· Descartado: **os dias do mês da competência** — proporcionaliza o valor
trimestral sobre 30 dias e cobra **até o triplo** de quem não é mensal;
**mês comercial de 30 dias** — faz um contrato encerrado em 31/01 cobrar
**103%**; e **exclusivo na ponta final**, que faz um contrato de um dia
cobrar zero.
· ⚠️ Custo: fevereiro tem dia mais caro que janeiro. É aritmeticamente correto e
contraintuitivo para quem olha só o valor do dia.
· Custo de reverter: **baixo** — uma linha da conta e o caso 5 do teste.

**2. 🔴 Nota de crédito sobre fatura RECEBIDA cria uma SAÍDA pendente?** (§9.3)
· Assumido: **sim** — a entrada fica intacta e nasce a devolução a pagar.
· Por quê: é a metade *"já foi pago"* da tabela de mercado que a pesquisa de
06/09 trouxe, e é a mesma ordem que a D3 dá (*"dinheiro que entrou não se
desfaz"*).
· Descartado: **reduzir a entrada já efetivada** (reescreveria o caixa do mês
passado) e **não lançar nada** (a devolução não apareceria nas contas a pagar e
alguém pagaria duas vezes, ou nenhuma).
· ⚠️ Custo: o contra-lançamento que `cancelar_pedido` **proíbe** aparece aqui
como certo. **Quem unificar as duas regras por simetria quebra uma das duas.**
· Custo de reverter: **médio** — a perna do `efeito` e o caso 8 do teste.

**3. 🔴 O título agrupa por `(vencimento, SETOR)`, e não só por vencimento?**
(§8.4) — 🔴 **é a colisão de N4 com N5, e a resposta é desta spec**
· Assumido: **sim** — numa fatura de um setor só (o caso comum) isso é
literalmente *"um título por vencimento"*, e onde os setores divergem o
vencimento vira dois títulos.
· Por quê: `transacoes.setor_id` é o eixo da DRE. Um título que somasse dois
setores **não tem setor definível** e nasceria nulo — **fora da DRE de todos, em
silêncio**, que é exatamente o defeito que §8.4 existe para impedir.
· Descartado: **título misto com o setor do primeiro item** (metade da receita na
DRE errada) e **título misto com setor nulo** (toda a receita fora dela).
· ⚠️ Custo: uma fatura consolidada de dois setores no mesmo vencimento produz
**dois lançamentos com a mesma data** na tela de Lançamentos. **A descrição
carrega o vencimento, mas não o setor** — dois títulos do mesmo dia ficam
distinguíveis só pelo valor e pela coluna de setor.
· Custo de reverter: **médio** — o `group by` de §8.4, a quinta asserção do caso
2 e a pura `titulosDaFatura`.

**4. 🔴 O crédito EXIGE escolher o título, em vez de distribuir?** (§9.3)
· Assumido: **exige** — `p_titulo` obrigatório onde há mais de um título, e
dispensável onde há um só.
· Por quê: distribuir é a RPC decidindo dinheiro pelo operador, e as duas regras
plausíveis (proporcional × do mais antigo para o mais novo) dão resultados
diferentes. Pior: um crédito distribuído produz **N efeitos** onde
`fatura_creditos.efeito` guarda **um**.
· ⚠️ Custo: creditar uma fatura inteira de três títulos são **três** notas de
crédito, com três números. **Dívida 206.**
· Custo de reverter: **médio** — a guarda 7, a coluna `titulo_id` e o caso 8.

**5. 🔴 `faturas.primeiro_vencimento` é materializado, em vez de a fatura não ter
data de vencimento nenhuma?** (§5.2)
· Assumido: **materializado**, como o `total`, e nomeado para não mentir.
· Por quê: a lista e a ordenação precisam de **uma** data por fatura, e derivá-la
a cada consulta é a mesma armadilha do total recalculado (duas telas discordando).
· Descartado: **manter o nome `vencimento`** — com N4 ele mentiria sobre qual dos
N — e **não ter coluna nenhuma**, que obriga toda listagem a um join com
agregação.
· ⚠️ Custo: é a **segunda** coluna materializada da tabela, e ela tem o mesmo
dever de conferência do total (§8.3, passo 7).
· Custo de reverter: **baixo** — a coluna, o índice 4 e a ordenação da lista.

**6. 🔴 As duas RPCs de escrita e a prévia devolvem `jsonb`, e não `integer`?** (§5.7)
· Assumido: **sim**, e é o **primeiro retorno composto deste repositório**.
· Por quê: `emitir_fatura` tem **cinco** fatos que nascem na mesma transação, e
reconstruí-los por consulta posterior daria uma resposta que **pode ter mudado**.
**A prévia não teria sequer como devolver o que devolve sem isso.**
· Descartado: três RPCs (três transações onde o domínio exige uma) e
`out` parameters (mudam a forma da chamada sem ganhar legibilidade).
· ⚠️ Custo: um padrão novo no repo, e um `as` mal posto no cliente esconde a
mudança do compilador — **pior na prévia, cujo retorno é aninhado**.
· Custo de reverter: **baixo hoje** (nada aponta para o retorno), **alto depois**
— a prévia deixa de existir com ele.

**7. 🔴 `pedido_parcelas` ganha coluna, em vez de a tela reusar o rótulo
existente?** (§5.6)
· Assumido: **ganha** — `substituida_por_fatura_id`, nulável, com FK composta.
· Por quê: sem ela, *"substituída por fatura"* e *"alguém apagou o lançamento à
mão"* ficam **indistinguíveis**, e o rótulo documentado passa a mentir.
· ⚠️ Custo: esta fase **altera uma tabela da fase de Vendas**, aplicada em
produção, e o `add column` tem janela de lock (§11.6, passo 3).
· Custo de reverter: **baixo hoje** (a coluna some), **alto depois** — o dado de
quais parcelas foram substituídas **não volta** (§5.12).

**8. O `efeito` do crédito é GRAVADO, e não deduzido?** (§5.4)
· Assumido: **gravado**, em coluna com `check`.
· Por quê: deduzir confunde `'titulo_removido'` com `'sem_titulo'`, que são fatos
opostos, e a confusão só aparece meses depois.
· Custo de reverter: **baixo em SQL, alto em consequência** — a coluna some e a
distinção com ela.

**9. Não existe `faturas.valor_creditado` nem status `'creditada'`?** (§5.2)
· Assumido: **não existem** — o saldo é calculado na leitura.
· Por quê: estado derivado sem quem o reconcilie é a armadilha de `metas.status`,
que este repo já pagou uma vez.
· ⚠️ Custo: toda tela que mostra saldo carrega os créditos junto — **e com N4 ela
carrega os itens também**, para saber o saldo de cada título.
· Custo de reverter: **médio** — uma coluna e um gatilho que passaria a existir.

**10. 🔴 `fk_item_contrato` é `on delete restrict`, e não `cascade`?** (§5.5)
· Assumido: **restrict** — contrato faturado não se apaga.
· Por quê: `cascade` apagaria **uma linha de um documento emitido** e deixaria
`faturas.total` mentindo; `set null` a transformaria em avulso em silêncio.
· ⚠️ Custo: **comportamento novo numa tela em produção** — apagar contrato passa
a poder falhar, 🔴 **com `23503` em produção (PG 17.6) e `23001` no PGlite
(PG 18.3)**, medido em 07/09 (§5.5). **`traduzirErroDeContrato` trata os dois.
Dívida 209.**
· Custo de reverter: **baixo** — uma palavra na constraint. ⚠️ **E a reversão é
errada:** as duas alternativas corrompem documento.

---

## 15. Fecho

Portão verde (§11.5), `RETOMAR-AQUI.md`, `docs/PENDENTE-DO-DONO.md`,
`docs/MAPA-DE-PROCESSOS.md` (o `10.6` como não coberto) e a memória da temporada
atualizados, as dívidas **187–209** registradas (§13) — 🔴 **com as SEIS
resolvidas marcadas como tais: 189, 191, 195, 201, 203 e a metade de 197** —, e a
divergência de plano (se houver) numa seção própria do relatório (regra 4 do
`docs/HARNESS.md:184`). **Push e aplicação em produção só com o dono mandando.**

🔴 **E `docs/PENDENTE-DO-DONO.md` ganha um item que não é de revisão, é de
OPERAÇÃO:** *"dar `faturar` e/ou `creditar_fatura` aos cargos que não são o
Admin"* (N1, dívida 208). **O Admin recebe os dois pela migration; mais ninguém.**
⚠️ **É o mesmo tipo de item do `editar_alheio` pendente hoje** — e a diferença é
que este nasce com dono, prazo e uma tela onde ser feito.

E, antes de qualquer implementação: **a §14, uma pergunta por vez** — começando
pela **3** (o título agrupado por vencimento *e setor*) e pela **4** (o crédito
que exige escolher o título), que são as duas que a colisão entre N4 e N5
produziu e as que mais mudam o produto. A **6** é a mais barata de reverter hoje
e a que mais muda o código depois.
⚠️ **As quatro perguntas que ele JÁ respondeu não voltam** (§14, cabeçalho).

⚠️ **E o que esta fase NÃO emenda:** `11.4` (NFS-e), `12.2` (régua de cobrança) e
`12.6` (inadimplência) são fases próprias, e a fatura vencida **não dispara nada
hoje** (dívida 204). `10.6` fica fora por decisão do dono (§1.1).

### Roteiro manual do dono — 8 passos, um por decisão que a fase toma

> 🔴 **Eram 6. N1 trouxe o passo 7 (a segregação de verbos) e N3 o passo 8 (a
> leitura por setor)** — as duas coisas que **nenhum teste automático desta fase
> vê na TELA**, e as duas que, se estiverem erradas, são vazamento ou capacidade
> perdida.

> 🔴 **Condição de parada geral:** qualquer dado que apareça para quem não
> deveria ver **para a fase**. Não é bug de tela, é vazamento.

1. **Confira a régua ANTES de faturar** (`10.2`). Abra a aba **Faturamento** com
   o período padrão. As cobranças listadas são as **não canceladas e não
   faturadas** que vencem no intervalo. 🔴 **Se aparecer uma cobrança de um
   contrato CANCELADO, pare a fase** — a `0058` cancela o plano do contrato que
   nunca vigorou, e ela não deveria estar ali.
2. **Emita uma fatura de duas competências** (`10.4`, D2 + N4). Selecione
   **duas** cobranças **de vencimentos diferentes** e emita. 🔴 **Vá a
   Lançamentos e confira que nasceram DOIS lançamentos de entrada, PENDENTES,
   cada um no valor da sua competência e na data do SEU vencimento** — e que a
   descrição de cada um traz a data, senão eles ficam indistinguíveis.
   **Se nascer um só, com a soma, PARE A FASE** — é N4 não implementado, e sem
   ela não há baixa parcial. Confira também que eles aparecem na **Agenda** e na
   **Fita de Caixa** sem você ter configurado nada. 🔴 **E volte à aba: as duas
   cobranças sumiram da lista de faturáveis.** Se continuarem lá, pare —
   `faturada_em` não foi carimbada, e a próxima emissão as cobra de novo.
   🔴 **Depois marque UM dos dois como recebido e olhe a ficha da fatura:** ela
   tem de mostrar **um título recebido e outro a receber**, lado a lado. **Se ela
   disser uma coisa só para a fatura inteira, pare** — é o estado agregado que
   §10.3 proíbe, e ele mente sobre metade do dinheiro.
3. 🔴 **A dupla contagem (D3).** Pegue um contrato que **veio de pedido** e cujo
   pedido tenha parcelas **pendentes** em Lançamentos. Monte a emissão e
   🔴 **PARE ANTES DE CONFIRMAR: a prévia (N6) tem de dizer quantas parcelas
   serão substituídas E QUAIS, com número do pedido e valor.** **Se ela não
   disser, PARE A FASE** — a D3 é irreversível (dívida 198), e confirmar sem ver
   isso é exatamente o que N6 existe para acabar. 🔴 **Confira também que a
   prévia mostra o total e o pro rata linha a linha, e ANOTE o total.**
   Só então emita: **o aviso tem de repetir o mesmo número de parcelas
   substituídas, e o total tem de bater com o que você anotou.** **Se
   divergirem, PARE** — prévia que não bate com emissão é pior que prévia
   nenhuma. Vá a **Vendas**, abra aquele pedido: 🔴 **as parcelas pendentes têm
   de aparecer como "substituído pela fatura #N"**, e 🔴 **qualquer parcela JÁ
   RECEBIDA tem de continuar recebida, com o mesmo valor**. **Se uma parcela
   recebida sumir ou mudar de valor, PARE A FASE** — dinheiro que entrou não se
   desfaz, e é a ordem explícita do dono.
4. **O pro rata (`10.3`).** Fature a competência de um contrato que **acaba no
   meio do mês**. 🔴 **A linha tem de sair proporcional, com "N de M dias"
   visível.** Depois abra a **seção 5** (o plano) daquele contrato: 🔴 **o valor
   da cobrança no plano tem de continuar o CHEIO, inalterado.** **Se o plano
   mudar, pare a fase** — um plano que muda sozinho não é plano, e é a decisão
   B1 da fase anterior sendo desfeita.
5. 🔴 **Void × nota de crédito (`10.5`) — o passo mais importante deste
   roteiro.**
   **(a)** Numa fatura **não recebida**, clique em **Anular**: **TODOS** os
   lançamentos pendentes dela **somem do caixa**, e 🔴 **as cobranças voltam a
   aparecer na aba de Faturamento**. **Se não voltarem, PARE A FASE** — aquelas
   competências ficariam impossíveis de cobrar para sempre. ⚠️ **Se sobrar um
   lançamento pendente daquela fatura, pare também** — é N4 pela metade no void.
   **(b)** 🔴 **A prova de N2, e ela é NOVA: pegue a fatura mais ANTIGA que você
   tiver, de outro mês, não recebida e sem crédito, e anule.** **Ela tem de
   anular.** **Se vier *"esta fatura é de competência fechada"*, PARE** — é a
   régua de calendário que o dono mandou tirar, e ela está de volta.
   **(c)** Numa fatura **já recebida** (marque o lançamento como recebido antes),
   tente **Anular**: 🔴 **o botão não pode nem aparecer**; se aparecer e você
   clicar, tem de vir a frase *"esta fatura já teve título recebido; emita uma
   nota de crédito"*. **Se ela anular, PARE A FASE** — receita recebida
   desaparecendo do caixa é o pior defeito possível aqui.
   **(d)** Nessa mesma fatura recebida, emita uma **nota de crédito**: 🔴 **a
   entrada recebida continua lá, intacta**, e **nasce uma SAÍDA pendente** no
   valor do crédito. **Se a entrada mudar de valor ou sumir, PARE.**
   **(e)** 🔴 **A prova de N4 no crédito: numa fatura de DOIS títulos, o diálogo
   tem de PERGUNTAR contra qual título o crédito incide.** Escolha um e emita:
   **só aquele título muda de valor; o outro fica intacto.** **Se ele não
   perguntar, ou se os dois mudarem, PARE** — é a RPC decidindo dinheiro por
   você, e §9.3 recusa isso por escrito.
   **(f)** 🔴 **O alarme falso, e é a prova nova de 07/09.** Numa fatura **não
   recebida**, emita uma nota de crédito **pelo valor cheio de um título** — o
   lançamento daquele título **some do caixa**, de propósito. **Volte à ficha:
   aquele título tem de aparecer como *"creditado — a nota de crédito N zerou
   este título"*.** 🔴 **Se ele aparecer como *"título a receber removido do
   caixa — o valor não aparece em nenhuma previsão"*, PARE A FASE** — a tela
   está acusando falha grave numa operação regular que você acabou de fazer, e é
   o mesmo defeito que §10.6 consertou em Vendas com a coluna de substituição.
   ⚠️ **A âncora do outro lado, na mesma passada:** apague **à mão**, pela tela
   de **Lançamentos**, o título de **outra** fatura — **esse** tem de mostrar o
   aviso, com o tom de aviso. **Se os dois disserem a mesma coisa, pare
   também** — um rótulo que serve para os dois casos não distingue nenhum.
6. **`10.6` não existe, e é para ser assim** (D1/D4). Percorra a aba, a ficha e o
   diálogo de emissão: 🔴 **não pode haver nenhum botão de enviar ao cliente —
   nem desabilitado, nem com "em breve".** **Se houver, pare**: é uma promessa de
   data que ninguém fez, e a decisão do dono foi deixar `10.6` **fora**, com o
   motivo escrito no mapa de processos.
7. 🔴 **A segregação de funções (N1) — e este passo é sobre o que você tem de
   FAZER, não só conferir.** Abra a tela de **cargos**: 🔴 **os dois verbos novos
   têm de estar lá, com nome de gente** — *"Emitir faturas"* e *"Anular faturas e
   emitir notas de crédito"*. **Se não estiverem, PARE** — o verbo existe no
   banco, só o Admin o tem, e ninguém mais consegue recebê-lo (dívida 208).
   Depois: dê a um cargo **só `faturar`**, entre com alguém daquele cargo e
   confira que ele 🔴 **emite fatura e NÃO vê os botões de anular e creditar**.
   **Se ele conseguir anular, PARE** — quem emite cobrança não pode ser quem dá
   baixa e concede abatimento, e essa separação é a razão inteira de N1.
8. 🔴 **A leitura por setor (N3) — e a condição de parada geral se aplica
   inteira aqui.** Com um funcionário de escopo **`setor`**, entre na aba
   **Faturamento** e na **ficha de um contrato de OUTRO setor**: 🔴 **ele não
   pode ver fatura, item nem crédito daquele setor.** **Se vir, PARE A FASE — é
   vazamento**, e é exatamente o que N3 mandou fechar. ⚠️ **E a âncora do outro
   lado, que é obrigatória: ele TEM de ver as do PRÓPRIO setor, e as que ELE
   MESMO emitiu.** **Se a tela dele estiver vazia, pare também** — uma policy
   que não deixa ninguém ver nada "passa" na primeira metade deste passo.
