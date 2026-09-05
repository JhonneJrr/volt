# Contratos — geração, aprovação, assinatura, vigência, aditivos, cobrança e encerramento

**Data:** 2026-09-05 · **Setor do mapa:** `6` Contratos (vigência e SLA),
`docs/MAPA-DE-PROCESSOS.md:61-62` · **Microprocessos:** os **sete** — `6.1`
geração · `6.2` análise e aprovação · `6.3` assinatura eletrônica · `6.4`
vigência e SLA · `6.5` reajuste e aditivos · `6.6` plano de cobrança · `6.7`
encerramento e rescisão · **Caminho:** arquitetural (**duas** migrations —
`0056` com o `alter type` sozinho e `0057` com o resto —, **quatro** tabelas
novas, **um** enum novo, **seis** RPCs `security definer`, **um** gatilho
`BEFORE UPDATE` em `contratos`, **uma** função auxiliar de alçada, **uma** aba
nova no Volt Empresa e **um** verbo novo em `permissao_cargo`) · **Base:** as
quatro decisões do dono de 04/09 (§2), sobre a fase 2 de Vendas já entregue e
**aplicada em produção** (`supabase/migrations/0055_vendas_fase2.sql`, dívidas
120–140, `docs/ROADMAP-EMPRESA.md:2536-2573`).

> ## ⚠️ As três coisas que fazem esta fase diferente de todas as anteriores
>
> **1. Ela acrescenta um VERBO ao enum, e isso custa DUAS migrations.** A
> `0053` existe inteira por esse motivo e diz por quê no cabeçalho
> (`0053:4-11`): o Postgres recusa **usar** um valor de enum na mesma transação
> em que ele foi acrescentado (`55P04`). A `0056` tem **só** o `alter type`; a
> `0057` tem todo o resto. Isto não é preferência — é o erro estourando no meio
> da aplicação em produção, no pior momento possível.
>
> **2. Ela é a primeira fase a nascer DEPOIS da correção do privilégio padrão.**
> A `0055` (Bloco 0, `0055:78-109`) tirou `insert`, `update` e `delete` do
> `alter default privileges`. **Toda tabela desta fase destinada à escrita pelo
> cliente TEM de declarar o grant explicitamente**, ou falha em **tempo de
> execução** com `42501` — não na aplicação da migration. É a dívida 130
> (`docs/ROADMAP-EMPRESA.md:2563`) sendo cobrada pela primeira vez, e §4.11
> existe para isso.
>
> **3. Ela abre o SEGUNDO setor da cadeia de valor a partir do zero**, e o
> próximo da fila (`10` Faturamento) vai **ler daqui**. A cadeia é
> `pedido → contrato → fatura`, e as duas pontas já existem de um lado só: o
> pedido está pronto (`0054`), a fatura não existe. §9 é onde essa junta é
> desenhada — e onde está o risco de **contar o mesmo dinheiro duas vezes**.
>
> **Nada foi implementado.** Nenhum teste rodou, nenhuma migration escrita.
> Esta spec **não** é o plano — o plano vem depois, em
> `docs/superpowers/plans/`.

**Mapa das seções** (a numeração segue a da fase anterior, para quem lê as duas
lado a lado): §1 por quê · §2 as quatro decisões · §3 o que já existe · §4
schema · §5 `6.1` · §6 `6.2` e `6.3` · §7 `6.4` e `6.5` · §8 `6.6` e a cadeia
até Faturamento · §9 `6.7` e o histórico · §10 UI · §11 verificação e aplicação
· §12 riscos · §13 dívidas · §14 assumido-revisar · §15 fecho e roteiro manual.

---

## 1. Por que

O setor **6 — Contratos** está **zerado**. O retrato de cobertura de 04/09
(`docs/MAPA-DE-PROCESSOS.md:115`) o lista entre os seis setores sem uma linha de
código, e a ordem da fila do dono (03/09, `:119-120`) o põe **em primeiro**:
*Contratos → Faturamento → Fiscal → Suporte → Renovação e CS*.

Um `grep` por `contrato` em `supabase/` inteiro devolve **duas** ocorrências, e
as duas são prosa: o `2.4` *"rentabilidade por contrato"* citado como **proxy
declarado** na tabela de abas (`docs/MAPA-DE-PROCESSOS.md:33`) e o comentário da
`0052` sobre cadastro. **Não existe entidade contrato neste banco.**

| O que falta hoje | Consequência medida |
|---|---|
| **`6.1` geração** | Um pedido aprovado vira **conta a receber** (`0054`), **comissão** (`0055`) e **projeto** (`0055`) — e **nada** que diga por quanto tempo aquilo vale. A venda tem número; o compromisso não tem |
| **`6.2` análise e aprovação** | Não há ponto de conferência entre "vendeu" e "assinou". A alçada de desconto (`aprovar_desconto`, `0053`) governa **o preço**; nada governa **a cláusula** |
| **`6.3` assinatura** | O documento assinado vive no e-mail de alguém. Não há registro de **quem** assinou, **quando** e **por qual via** |
| **`6.4` vigência e SLA** | Ninguém sabe qual contrato vence em 60 dias. O `9.3` do mapa (*alerta D-90 do vencimento*) não tem de onde ler, e o `8.2` (SLA do chamado) também não |
| **`6.5` reajuste e aditivos** | Reajuste anual é retrabalho manual, e a alteração de valor **não deixa rastro** |
| **`6.6` plano de cobrança** | 🔴 **É a lacuna que trava a fila inteira.** `10.1` (identificação do evento de faturamento) e `10.2` (apuração do período) precisam de uma **régua**: o que cobrar, de quem, quando. Sem contrato recorrente, Faturamento só sabe faturar o que já virou parcela de pedido |
| **`6.7` encerramento e rescisão** | Não há como dizer que um compromisso acabou — nem por que |

**A lacuna concreta que ela fecha.** Hoje, vendido um serviço de R$ 5.000/mês
por 12 meses, o Volt sabe **quatro** coisas: que houve um pedido, quanto de
comissão ele gerou, que projeto nasceu dele e quais parcelas foram lançadas. Não
sabe **até quando** o serviço é devido, **o que acontece em janeiro** (o
reajuste), **quanto ainda falta cobrar** nem **o que sobrevive** se o cliente
sair. Ao fim desta fase, sabe as quatro — e o setor 10 tem de onde ler.

**E uma quinta coisa, que não é microprocesso:** a `0057` é a **primeira
migration a viver sob o regime do Bloco 0 da `0055`**. Se ela esquecer um
`grant`, a tela salva e o usuário leva `42501` — sem nenhum erro na aplicação da
migration. §4.11 é a resposta, e a asserção do Bloco L é a prova.

---

## 2. As quatro decisões do dono (04/09) — **fechadas, não re-litigar**

| # | Decisão | Consequência que a spec carrega |
|---|---|---|
| **D1** | **O contrato nasce dos DOIS caminhos.** Do **pedido aprovado** (herdando cliente, valores e condição, como o handoff de projeto da fase anterior) **E avulso** (cliente escolhido, valores digitados) | 🔴 **Dobra as regras de validação, e o dono sabe disso.** O caminho do pedido é uma **RPC `security definer`** (`criar_contrato_do_pedido`) que garante coerência lendo a linha travada; o caminho avulso é um **insert sob RLS**, onde a mesma coerência tem de vir de `check`, FK composta, policy e **grant de coluna** — quatro mecanismos em vez de um bloco de guardas. §5 inteira |
| **D2** | **O setor 6 INTEIRO**, os sete microprocessos | Quatro tabelas (§4.3–§4.7), seis RPCs (§4.9) e uma aba nova. **Não** há fase 2 de Contratos no horizonte: o que ficar de fora fica como dívida nomeada, não como "próxima fase" |
| **D3** | **Encerramento vira HISTÓRICO e nunca some** — e **não** em aba separada: a lista nasce filtrada em "em andamento", com **seletor** para ver encerrados. Um lugar só, dois recortes. Carrega **motivo** (vencimento, rescisão, distrato), **data** e **obrigações que sobrevivem** | Fundamento pesquisado e aceito pelo dono: a prescrição geral do Código Civil é de **10 anos** (art. 205) e a prática de guarda é **vigência + 10 anos**; a literatura de CLM insiste que obrigações (confidencialidade, garantia, não-aliciamento) **sobrevivem ao contrato**. Governa: `status = 'encerrado'` é estado, **nunca** `delete`; o recorte é `?situacao=` na URL, no molde de `?aba=` (§10.2); e `obrigacoes_sobreviventes` é **texto livre**, porque cláusula não cabe em enum |
| **D4** | **Verbo novo no cargo: `gerir_contratos`** | 🔴 **Obriga DUAS migrations** (`55P04`, `0053:4-11`). A `0056` tem **só** o `alter type`; a `0057`, o resto. E cobra o preço documentado da `0050`: **o Admin protegido precisa do verbo nos dois lugares** — o backfill dos que existem e a função que cria os novos (§4.1). Mais **três** asserções de contagem no frontend e **uma** lista no teste de migração (§11.5) |

### 2.1 O que estas quatro decisões **não** decidiram

Tudo o mais nesta spec é meu, está marcado **assumido, revisar** no ponto e
reunido em §14. As cinco de maior consequência, para o dono não descobrir lendo
código:

1. **O contrato carrega SETOR** (`contratos.setor_id`), como o pedido (D5 da
   fase 1 de Vendas) e **ao contrário** de `projetos` e `oportunidades`, que são
   transversais por decisão dele em 03/09 (§4.3, §14 item 1). É a decisão de
   maior alcance: ela põe o eixo de setor em **seis** RPCs e **três** policies.
2. **`gerir_contratos` cria E aprova** — não há segregação entre quem redige e
   quem aprova (§6.1, §14 item 2). Um segundo verbo custaria **outro** par de
   migrations.
3. **`contratos.valor_periodo` é o valor de CADA cobrança**, não o total do
   contrato (§4.3, §14 item 4). É a ambiguidade mais cara deste domínio, e ela
   se resolve no **nome da coluna**, não num comentário.
4. **O status é um ENUM**, contra a doutrina explícita da `0051:34-37`
   (*"SEM enum de status: a UI deriva 'encerrado' de `data_fim`"*) — §4.2 e §14
   item 3.
5. **O documento assinado exige um bucket novo no Storage** (`contratos`), que é
   **gate próprio do dono**, igual ao que o bucket `notas` foi em 25/08 (§6.5,
   §14 item 7, dívida 143).

---

## 3. O que já existe, é imutável, e como esta fase encaixa

Toda afirmação abaixo vem de arquivo aberto.

| Fato | Evidência | O que a fase de Contratos faz com ele |
|---|---|---|
| `pedidos` existe, com `numero`, `status`, `desconto_pct`, `condicao_dias` e `setor_id` | `0054:111-165` | **Lê**, nunca escreve — §5.2 |
| Pedido não-rascunho é **imutável**: `update` em linha `aprovado` devolve `42501` | `0054:365-388`, gatilho em `:424-427` | **Molde do gatilho desta fase** (§4.8) e a razão de o vínculo do contrato morar em `contratos.pedido_id`, e não numa coluna nova em `pedidos` |
| A GUC **local à transação** `vendas.motor` é o que distingue o motor do usuário | `0054:355-363`, `:695`, `:871` | **Copiada como `contratos.motor`** — mesmo idioma, nome próprio (§4.8) |
| `uq_pedidos_espaco_id` é alvo de FK composta | `0054:238-242` | **Alvo de `fk_contrato_pedido`** (§4.4) |
| `pedido_parcelas.valor` é o valor **materializado** de cada parcela | `0054:296-302` | **É a fonte do valor herdado** no caminho D1-A (§5.2) — a mesma fonte que a comissão (`0055`, §6.2 daquela spec) e a receita do projeto (`0055:477-482`) usam |
| `clientes` tem endereço, `tem_documento` e a tabela irmã do documento | `0055:618-800` | **Cliente do contrato é o mesmo cadastro** — FK composta para `uq_clientes_espaco_id` (`0052:96-97`); esta fase **não** toca em `clientes` |
| `projetos` existe e nasce do handoff do pedido | `0051`, `0055:370-510` | **Não é tocado.** Contrato e projeto são irmãos, não pai e filho — §5.4 |
| `abrir_projeto_do_pedido` é o molde de RPC de handoff, com **seis** guardas | `0055:378-507` | **Molde literal** das seis RPCs desta fase (§4.9) |
| O predicado de setor tem **quatro** cópias no repo | `0054:568-573`, `:826-831`, a trava do `WITH CHECK` de `pedidos`, `0055:459-464` | 🔴 Esta fase acrescentaria **nove**. §4.9.1 extrai **uma** função para as RPCs e explica por que as policies continuam copiando |
| Tabela nova nasce **só com `select`** desde a `0055` | `0055:98-99`, dívida 130 | **Todo grant desta fase é declaração explícita** (§4.11) |
| Em produção existem **DOIS** default ACL de tabela em `public` (`postgres` e `supabase_admin`); no PGlite, um | `0055:1094-1101` (o comentário que a correção `e7deb96` deixou) | **A asserção de catálogo desta fase mira `postgres`** — §4.12, asserção 9 |
| `alter table ... add constraint` **não** aceita `if not exists` no PG 17 | `0055:67-70` | **Toda** constraint desta fase vai em `do $$ ... if not exists (select 1 from pg_constraint) ...` (§4.4) |
| Toda função nasce com `EXECUTE` para `PUBLIC` | `0055:1017-1044` (o bloco que a fase anterior teve de escrever) | **As OITO funções desta fase** (seis RPCs + `posso_gerir_contrato` + o gatilho) levam `revoke`/`grant` explícitos, e a asserção derruba a migration se faltar (§4.11, §4.12) |
| `criar_espaco_empresa` monta o Admin com `enum_range`, não com lista literal | `0054:1167-1168` | 🔴 **O verbo novo entra sozinho nos espaços FUTUROS.** O que **não** entra sozinho é nos Admins que **já existem** — §4.1 |
| O enum `permissao_cargo` tem **dez** valores | `0030` + `0042` + `0053:24`; espelho em `app/src/lib/permissoes.ts:43-54` | **Passa a ter onze** (§4.1) |
| `ehTabelaAusente` já reconhece `PGRST202` e `42883` | `app/src/lib/tabelaAusente.ts:27-36` | **Reusada sem mudança** — as RPCs desta fase degradam por ela (§10.6) |
| A nav do Empresa tem **11** itens | `app/src/features/empresa/itensDeNavegacao.ts:71-83` | **Passa a ter 12**, e isso quebra **22 asserções de contagem em 9 arquivos**, mais um limite de laço e duas asserções de posição (§10.1) |

---

## 4. Schema — **duas** migrations: `0056_verbo_gerir_contratos.sql` e `0057_contratos.sql`

### 4.0 Por que DUAS, e por que a ordem não é negociável

A regra está escrita literalmente no cabeçalho da `0053` (`0053:4-11`) e repetida
no da `0042`:

> *"O Postgres NAO permite USAR um valor de enum na MESMA transacao em que ele
> foi acrescentado (erro 55P04, 'unsafe use of new value of enum type')."*

A `0057` **usa** `gerir_contratos` em três policies e em seis funções. Logo o
`alter type` tem de estar numa migration **anterior**, sozinho.

```sql
-- 0056_verbo_gerir_contratos.sql -- O ARQUIVO INTEIRO.
alter type public.permissao_cargo add value if not exists 'gerir_contratos';
```

⚠️ **Não acrescente NADA a esse arquivo** — nem o `update` do Admin, nem um
`comment`. Qualquer instrução que **mencione** o valor novo quebra a aplicação.
É a instrução literal de `0053:9-11`, e ela vale de novo palavra por palavra.

**O que a `0057` NÃO faz, e isto é a espinha dorsal do desenho:**

- **não** republica `aprovar_pedido`, `cancelar_pedido`,
  `abrir_projeto_do_pedido` nem `comissoes_do_espaco` — as quatro funções que
  escrevem ou leem dinheiro;
- **não** altera **nenhuma** linha de `pedidos`, `pedido_itens`,
  `pedido_parcelas`, `pedido_comissoes`, `pedido_projetos`, `clientes`,
  `projetos` ou `transacoes`. **Nem uma coluna, nem uma policy, nem um grant**;
- **não** insere, atualiza nem apaga nada em `transacoes` — logo o gatilho
  `trg_preencher_setor` (`0031:113-159`) **não é acionado por esta fase**, e a
  guarda 9a (`0054:665-690`) não tem irmã aqui. ⚠️ **Faturamento vai precisar
  dela** (§8.5, dívida 152);
- **não** mexe no `alter default privileges`: o Bloco 0 da `0055` já é o regime
  vigente, e esta fase apenas **obedece** a ele.

**O único ponto em que a `0057` toca em coisa antiga** é o `update` do cargo
Admin protegido (§4.1) — e ele é `where protegido`, exatamente como
`0054:1105-1109`, para nunca sobrescrever escolha de cargo do cliente.

**Arquivo em ASCII puro**, sem acento em lugar nenhum — inclusive nos
`comment on`. Cuidado herdado da `0018`. E:

⚠️ **`raise exception U&'...'` NÃO compila** (a gramática do `RAISE` exige
literal simples como formato; `42601`, medido no PGlite em 04/09). Todo texto
acentuado mora numa **constante `declare`** — `c_x constant text := U&'...'` — e
sai por `'%'`. Molde literal de `0055:385-392`.

### 4.1 O verbo novo — e os QUATRO lugares que ele obriga a tocar

O custo do verbo foi **declarado por escrito** pela `0050` e **cobrado** pela
`0053`. Está tudo em `0054:1078-1097`, e vale de novo:

| # | Lugar | O que muda | Evidência do precedente |
|---|---|---|---|
| 1 | **A `0056`** | `alter type ... add value if not exists 'gerir_contratos'` | `0053:24` |
| 2 | **O backfill na `0057`** | `update public.cargos set permissoes = permissoes \|\| 'gerir_contratos' where protegido and not (... = any (permissoes))` | `0054:1105-1109`, literal |
| 3 | **`criar_espaco_empresa`** | 🔴 **NADA.** A `0054` já trocou a lista literal por `enum_range(null::public.permissao_cargo)` (`0054:1167-1168`), e a razão está escrita lá: *"para conceder UM verbo, seria preciso REPUBLICAR ESTA FUNCAO DE 170 LINHAS byte a byte, em producao, de novo, a cada verbo novo, para sempre"*. **Esta fase é a primeira a colher esse investimento** | `0054:1140-1168` |
| 4 | **`app/src/lib/permissoes.ts`** | `PERMISSOES` ganha `'gerir_contratos'` no fim (a ordem é contrato de apresentação) e `ROTULO_PERMISSAO` ganha **"Criar e aprovar contratos"** — o rótulo descreve o que a pessoa **pode**, nunca o nome técnico (`permissoes.ts:67`) | `permissoes.ts:43-79` |

✅ **E o verbo cai sozinho no grupo certo da tela de cargo.** `CamposDeCargo.tsx:66`
monta o grupo *"Gestão e equipe"* por **descarte** (`PERMISSOES.filter(p => !PERMISSOES_DE_LANCAMENTO.includes(p))`),
então nenhum arquivo de UI precisa de mudança — só os rótulos.

🔴 **E o que QUEBRA, que é o outro lado da mesma moeda** (§11.5 detalha):

- `app/tests/migration-0050.spec.ts:78` — `VERBOS_DO_ADMIN_HOJE` tem de ganhar
  `'gerir_contratos'`. O comentário de `:74-76` **antecipa este dia por escrito**:
  *"Quem acrescentar o décimo primeiro verbo ao enum tem de vir aqui e à
  migration que o concede"*. O teste `os verbos do Admin cobrem o enum INTEIRO`
  (`:268`) fica vermelho até isso ser feito — **e é para isso que ele existe**;
- `app/tests/visual-empresa/criar-cargo-uma-etapa.spec.ts:173` e
  `app/tests/visual/hierarquia.spec.ts:122` — as **duas** contagens de checkbox
  (`toHaveCount(10)`) viram `11`;
- `app/tests/permissoes.spec.ts` — o teste *"todo verbo tem ponto de aplicação"*
  (`:246`) exige que `gerir_contratos` seja **consultado** em
  `supabase/migrations/`, `supabase/functions/` ou `app/src/lib/`. A `0057` o
  consulta em três policies e seis funções: **passa sem entrar em
  `MOTOR_PENDENTE`**, e `MOTOR_PENDENTE` continua **vazia**. Reabri-la aqui
  seria regressão de processo;
- ⚠️ **`0055:1058-1068` afirma que o enum tem DEZ valores.** Ela **não quebra**:
  o teste aplica as migrations **em ordem**, e quando a `0055` roda o enum ainda
  tem dez. **Mas reaplicar a `0055` sozinha num banco já com a `0056`
  derruba a transação** — é o preço de uma asserção de contagem exata, e ele
  vale a pena. Fica **escrito no cabeçalho da `0056`**, para quem for reaplicar
  não descobrir por exceção.

### 4.2 Bloco A — **um** enum novo, e três `check (x in (...))` que deliberadamente não são enums

```sql
-- CREATE TYPE novo + uso na MESMA transacao e PERMITIDO -- a 0052 cria
-- `estagio_oportunidade` em :53 e usa em :119, mesmo arquivo. O 55P04 e sobre
-- ALTER TYPE ADD VALUE em enum EXISTENTE (0052:40-43). Por isso o enum abaixo
-- fica na 0057 e so o VERBO foi para a 0056.
--
-- A ORDEM DOS VALORES E CONTRATO DE APRESENTACAO -- a UI ordena por ela e nao
-- guarda uma segunda lista (mesma advertencia de 0052:45-49). Acrescentar
-- valor NO MEIO depois exige `add value ... before`, e ai sim vale o 55P04.
do $$ begin
  create type public.status_contrato as enum
    ('rascunho', 'em_analise', 'aprovado', 'vigente', 'encerrado', 'cancelado');
exception when duplicate_object then null;
end $$;
```

**Por que `status` é ENUM aqui, e era proibido em `projetos`.** A `0051:34-37`
diz, com todas as letras: *"SEM enum de status: a UI deriva 'encerrado' de
`data_fim is not null and data_fim <= hoje`. Estado derivado nunca diverge do
dado; um enum exigiria gatilho de reconciliação, como `metas.status` já
exigiu"*. **Aquilo estava certo lá e está errado aqui**, e o motivo é uma
frase:

> 🔴 **Um contrato pode acabar ANTES da data de fim.** Rescisão em 10/09 num
> contrato com vigência até 12/2027 é um fato que **nenhuma data expressa**.
> Derivar "encerrado" das datas tornaria a rescisão **inexprimível**, e a D3 —
> que exige motivo, data e obrigações sobreviventes — **impossível de gravar**.

E o inverso também: um contrato **vencido** cuja renovação está em conversa não
está encerrado. §7.1 separa os dois — **"vencido" é derivado** (`data_fim <
hoje and status = 'vigente'`, mais a perna de `vigente_desde`) e **"encerrado"
é gravado**. É a mesma distinção
que a `0051` fez, só que aqui ela precisa **dos dois lados**, não de um só.

**Os três que NÃO viram enum**, com `check (x in (...))` no molde de
`cliente_documentos.tipo` (`0055:657`):

| Coluna | Valores | Por que não é enum |
|---|---|---|
| `contratos.motivo_encerramento` | `'vencimento'`, `'rescisao'`, `'distrato'` | Não há ordem de apresentação a contratar, e a lista **vai crescer** ("cessão", "falência"). `alter type add value` custa um par de migrations; `alter ... drop constraint` + `add constraint` custa **uma** |
| `contrato_assinaturas.parte` | `'empresa'`, `'cliente'` | Dois valores fixos. Um enum de dois valores é cerimônia |
| `contrato_assinaturas.via` | `'presencial'`, `'email'`, `'whatsapp'`, `'correios'`, `'outro'` | Idem, e `'outro'` já é a válvula |
| `contratos.periodicidade` | `'unica'`, `'mensal'`, `'trimestral'`, `'semestral'`, `'anual'` | ⚠️ **Este é o caso limite**: ele é lido por um `case` em plpgsql (§8.2). Fica em `text` + `check` pelo mesmo motivo dos outros, e o `case` tem `else raise` — sem `else`, um valor novo viraria **`null` silencioso** no cálculo do vencimento |

**Assumido, revisar (§14 item 5).**

### 4.3 Bloco B — `contratos`

```sql
create table if not exists public.contratos (
  id                uuid        primary key default gen_random_uuid(),
  espaco_id         uuid        not null references public.espacos (id) on delete cascade,

  -- Nulo em rascunho; carimbado na APROVACAO (6.2), sob unique parcial.
  -- Mesmo raciocinio de `pedidos.numero` (0054:131-133): numerar na criacao
  -- obrigaria a "consumir" um numero por rascunho abandonado, e sequencia de
  -- contrato com buraco e a primeira coisa que um auditor pergunta.
  numero            integer,

  -- O CLIENTE E OBRIGATORIO NOS DOIS CAMINHOS (D1). FK composta -> clientes.
  cliente_id        uuid        not null,

  -- NULO = CONTRATO AVULSO (D1, caminho B). Nao-nulo = nasceu de um pedido
  -- aprovado (caminho A). NAO e "opcional": e a coluna que DISTINGUE os dois
  -- caminhos, e §5.3 depende dela para nao contar dinheiro duas vezes.
  pedido_id         uuid,

  -- O SETOR DO CONTRATO -- mesma doutrina da D5 de `pedidos` (0054:116-129).
  -- NULLABLE, porque autor sem setor (o caso do DONO, 0029:338-339) e estado
  -- legitimo. Assumido, revisar (§14 item 1).
  setor_id          uuid,

  titulo            text        not null,
  -- O OBJETO E TEXTO LIVRE, e nao uma lista de itens. Espelho deliberado de
  -- `pedido_itens.descricao` (0054:279), que tambem e texto livre: nao ha
  -- catalogo de produtos neste banco (divida 123). Divida 161.
  objeto            text,

  status            public.status_contrato not null default 'rascunho',

  -- ===================================================================
  -- 🔴 O NOME DESTA COLUNA E UMA DECISAO, NAO UM DETALHE.
  -- E o valor de CADA COBRANCA, nao o total do contrato. Para
  -- `periodicidade = 'unica'`, os dois coincidem. Para 'mensal', o total e
  -- `valor_periodo * numero de competencias` -- e essa conta mora na TELA,
  -- porque depende da vigencia, que muda com aditivo (§7.3).
  -- Chamar isto de `valor_total` seria a ambiguidade mais cara deste dominio:
  -- metade dos usuarios digitaria a mensalidade e metade o total do periodo,
  -- e nenhum erro apareceria ate a primeira cobranca sair errada.
  -- ===================================================================
  valor_periodo     numeric(14,2) not null default 0
                      check (valor_periodo >= 0)
                      check (valor_periodo <> 'NaN'::numeric),

  periodicidade     text        not null default 'unica'
                      check (periodicidade in ('unica','mensal','trimestral','semestral','anual')),
  -- TETO 28, E ISSO E DELIBERADO: dia 29, 30 e 31 NAO EXISTEM em todo mes, e
  -- um vencimento "dia 31" viraria 28/02 em fevereiro sem ninguem decidir.
  -- Limitar aqui e honesto; deixar passar e um bug que so aparece em fevereiro.
  -- A tela normaliza ANTES de enviar (`normalizarDiaDeVencimento`, §11.1) para
  -- o usuario nao levar 23514 na cara. Divida 147.
  dia_vencimento    integer     not null default 10
                      check (dia_vencimento between 1 and 28),

  -- === VIGENCIA E SLA (6.4) ==========================================
  data_inicio       date        not null default current_date,
  -- NULO = VIGENCIA INDETERMINADA, e e estado legitimo (contrato de suporte
  -- "ate que alguem cancele" e o caso comum de uma consultoria).
  data_fim          date,
  renovacao_automatica boolean  not null default false,
  -- Quantos dias antes do fim a lista acende o aviso (o D-90 do 9.3 do mapa).
  -- Coluna, e nao constante: 90 dias e o costume, mas contrato anual de
  -- fornecedor as vezes pede 120.
  aviso_dias        integer     not null default 90
                      check (aviso_dias between 0 and 365),
  -- SLA em horas. NULO = este contrato nao promete prazo de atendimento.
  -- Quem vai LER isto e o setor 8 (`8.2` classificacao e SLA) -- aqui ele so
  -- e registrado. Divida: nada mede o cumprimento (§7.2).
  sla_horas         integer     check (sla_horas > 0),

  -- === REAJUSTE (6.5) ================================================
  -- TEXTO LIVRE ('IPCA', 'IGP-M', 'sem reajuste'). Nao ha tabela de indices
  -- neste banco e nao ha de onde puxar serie historica -- inventar um enum
  -- daria a impressao de que o sistema CALCULA o reajuste, e ele nao calcula:
  -- quem digita o percentual e a pessoa (§7.3). Divida 160.
  indice_reajuste   text,

  -- === A TRILHA (6.2, 6.3, 6.7) ======================================
  -- Todas escritas SO por RPC -- nenhuma esta no grant de coluna (§4.11).
  parecer           text,
  analisado_por     uuid,
  analisado_em      timestamptz,
  aprovado_por      uuid,
  aprovado_em       timestamptz,
  vigente_desde     date,
  encerrado_por     uuid,
  encerrado_em      date,
  motivo_encerramento text
                      check (motivo_encerramento is null
                             or motivo_encerramento in ('vencimento','rescisao','distrato')),
  obrigacoes_sobreviventes text,

  criado_por        uuid        default auth.uid(),
  criado_em         timestamptz not null default now(),

  constraint contratos_titulo_nao_vazio check (length(btrim(titulo)) > 0),
  constraint contratos_periodo_coerente
    check (data_fim is null or data_fim >= data_inicio),

  -- 🔴 O CHECK QUE PRENDE A D3: desfecho tem motivo e data; quem ainda nao
  -- desfechou nao tem nenhum dos dois. Sem ele, um contrato desfechado com
  -- motivo nulo e um historico que nao responde "por que acabou" -- que e
  -- METADE do que a D3 pediu.
  --
  -- 🔴 SAO OS DOIS STATUS TERMINAIS, E NAO SO 'encerrado'. Ver o paragrafo
  -- abaixo: `encerrar_contrato` grava 'cancelado' com data e motivo tambem.
  constraint contratos_encerramento_coerente
    check ( (status in ('encerrado'::public.status_contrato,
                        'cancelado'::public.status_contrato))
            = (encerrado_em is not null and motivo_encerramento is not null) )
);
```

🔴 **Por que o `check` cita DOIS status, e a versão que citava só `'encerrado'`
estava errada.** A redação anterior era
`(status = 'encerrado') = (encerrado_em is not null and motivo_encerramento is not null)`,
e ela **matava todo cancelamento pré-vigência com `23514`**: `encerrar_contrato`
(§9.1) grava `status = 'cancelado'` **junto com** `encerrado_em` e
`motivo_encerramento` quando o contrato nunca vigorou — o lado esquerdo dava
`false`, o direito `true`, e a instrução morria. O caminho quebrado é o mais
comum dos dois: contrato que o cliente desistiu antes de assinar.

🔴 **E NÃO existe `check (encerrado_em >= data_inicio)`, deliberadamente.** A
tentação é óbvia — "a data do desfecho não pode ser anterior ao início" — e ela
**mataria o cancelamento pré-vigência pela segunda vez**, por outra porta:
`data_inicio` de um contrato que nunca vigorou está **no futuro**, e o
cancelamento é datado **hoje** (§9.1, guarda 7). O `check` daria `23514` em cima
do caminho que o `check` acima acabou de abrir. **A regra de data é do desfecho,
não da linha**, porque ela depende de *qual* desfecho é — e um `check` de tabela
não sabe distinguir encerramento de cancelamento sem repetir o predicado
`vigente_desde <= current_date`, que **não é imutável** e por isso é proibido
dentro de `check` (`current_date` é `stable`, não `immutable`). Quem guarda a
data é a RPC, em §9.1, e é o único lugar onde ela pode ser guardada.

⚠️ **Conserta-se a RESTRIÇÃO, nunca a função.** A distinção
`encerrado`/`cancelado` é **do domínio** (§9.1): um compromisso que nunca vigorou
não foi encerrado, e apagar essa diferença faria o relatório de rescisões mentir
sobre a saúde da carteira. Quem tinha de mudar era o `check`, que descrevia
*um* desfecho quando o desenho sempre teve **dois**.

⚠️ **Este `check` acopla `status` a duas colunas, e a `0052:104-107` avisa que
isso é perigoso** — lá, um `check` acoplando `estagio` a `data_fechamento`
devolveria `23514` na cara do usuário, *"porque o idioma de UPDATE parcial deste
repo grava CAMPO A CAMPO"*. **Aqui é seguro, e o motivo é mecânico:** os **dois**
status terminais só são alcançáveis **dentro de `encerrar_contrato`** (§9.1), que
grava as três colunas **na mesma instrução**. O cliente **não consegue** escrever
`'encerrado'` nem `'cancelado'` — nem pela policy (§4.10, cujo `WITH CHECK` só
admite `rascunho` e `em_analise`) nem pelo grant de coluna (§4.11). O update
parcial que quebraria o check **não existe como caminho**.

⚠️ **E é exatamente por isso que a versão anterior do check era um bug de
produção esperando:** o mecanismo que a torna segura — *só a RPC escreve status
terminal* — é o mesmo que garantia que **ninguém** descobriria o defeito antes de
o primeiro cliente desistir de um contrato não assinado.

⚠️ **Sem `atualizado_em`**, nas **quatro** tabelas novas. O gatilho
`set_atualizado_em` é aplicado por **lista fixa** em `supabase/schema.sql:449`,
que não inclui tabela nova; coluna sem gatilho é coluna que mente. Mesma escolha
da `0051`, `0052`, `0054` e `0055` (dívidas 75, 84, 109 — e agora 157).

### 4.4 Bloco C — as FKs e os índices de `contratos`

**Todas as constraints em bloco idempotente de catálogo**, no molde que a
`0055:67-70` fixou para a migration inteira — `alter table ... add constraint`
não aceita `if not exists` no PG 17, e reaplicar o arquivo em dev/teste é
rotina.

```sql
do $$
begin
  -- CLIENTE -- `restrict`, e nao cascade: apagar um cliente NAO pode apagar o
  -- historico contratual dele (mesma escolha de `fk_pedido_cliente`,
  -- 0054:184-190, e de `fk_oportunidade_cliente`, 0052:158-164).
  -- ATENCAO: o erro e `23001` (restrict_violation), NAO `23503` -- medido em
  -- PGlite em 03/09 e traduzido por `mensagemDoBanco` pelo NOME da constraint
  -- (0052:154-157). O nome abaixo entra naquela lista.
  if not exists (select 1 from pg_constraint where conname = 'fk_contrato_cliente') then
    alter table public.contratos
      add constraint fk_contrato_cliente
      foreign key (espaco_id, cliente_id) references public.clientes (espaco_id, id)
      on delete restrict;
  end if;

  -- PEDIDO -- `set null`, e nao cascade nem restrict. As tres razoes:
  --  (a) cascade apagaria o CONTRATO se o pedido sumisse -- e um contrato
  --      assinado nao depende da existencia do papel que o originou;
  --  (b) restrict impediria apagar um rascunho de pedido que ja gerou
  --      contrato (situacao que nao ocorre hoje, mas o custo de errar e alto);
  --  (c) `set null` degrada para "contrato avulso", que e um estado que a
  --      tabela JA SABE representar (D1, caminho B). A tela mostra
  --      "pedido removido" -- nunca um uuid orfao.
  -- ALVO: `uq_pedidos_espaco_id` (0054:242), que ja existe.
  if not exists (select 1 from pg_constraint where conname = 'fk_contrato_pedido') then
    alter table public.contratos
      add constraint fk_contrato_pedido
      foreign key (espaco_id, pedido_id) references public.pedidos (espaco_id, id)
      on delete set null (pedido_id);
  end if;

  -- SETOR -- forma identica a `fk_pedido_setor` (0054:210-217): apagar um setor
  -- nao pode apagar o contrato; ele fica sem setor e some da visao de escopo
  -- `setor`, exatamente como a D5 da fase 1 aceitou para o pedido.
  if not exists (select 1 from pg_constraint where conname = 'fk_contrato_setor') then
    alter table public.contratos
      add constraint fk_contrato_setor
      foreign key (espaco_id, setor_id) references public.setores (espaco_id, id)
      on delete set null (setor_id);
  end if;

  -- AS QUATRO PARA `auth.users`, todas `set null` e SEM composta (auth.users
  -- nao tem espaco_id para casar -- 0054:221-224). `not null` em qualquer uma
  -- QUEBRARIA `auth.admin.deleteUser` (a armadilha do Bloco B2 da 0032,
  -- 0032:451-463).
  -- 🔴 E ATENCAO: `set null` E UM UPDATE, e portanto passa pelo gatilho de
  -- congelamento (§4.8). As SEIS colunas zeradas por FK nesta tabela --
  -- pedido_id, setor_id e estas quatro -- estao nomeadas em `c_vinculos` la;
  -- FK `set null` nova sem entrada naquela lista faz `deleteUser` voltar a
  -- falhar com 42501. Divida 166.
  if not exists (select 1 from pg_constraint where conname = 'fk_contrato_criado_por') then
    alter table public.contratos add constraint fk_contrato_criado_por
      foreign key (criado_por) references auth.users (id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_contrato_analisado_por') then
    alter table public.contratos add constraint fk_contrato_analisado_por
      foreign key (analisado_por) references auth.users (id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_contrato_aprovado_por') then
    alter table public.contratos add constraint fk_contrato_aprovado_por
      foreign key (aprovado_por) references auth.users (id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_contrato_encerrado_por') then
    alter table public.contratos add constraint fk_contrato_encerrado_por
      foreign key (encerrado_por) references auth.users (id) on delete set null;
  end if;
end $$;
```

**Os índices, e cada um com o consumidor nomeado:**

```sql
-- 1. A NUMERACAO, por espaco, sobre linha numerada -- o nulo do rascunho nao
--    pode colidir. Molde literal de `uq_pedidos_numero` (0054:246-247).
--    Colisao concorrente devolve 23505 e o app RETENTA (§6.2).
create unique index if not exists uq_contratos_numero
  on public.contratos (espaco_id, numero) where numero is not null;

-- 2. 🔴 UM CONTRATO VIVO POR PEDIDO. Parcial em `status <> 'cancelado'` de
--    proposito, no molde de `uq_pedidos_oportunidade_viva` (0054:249-253):
--    cancelar libera o pedido para um contrato novo, e o cancelado nao
--    atrapalha. E o unico mecanismo que impede o clique duplo de §5.2 criar
--    dois contratos para a mesma venda -- a guarda da RPC e a PRIMEIRA linha
--    de defesa, esta e a ultima.
create unique index if not exists uq_contrato_por_pedido_vivo
  on public.contratos (espaco_id, pedido_id)
  where pedido_id is not null and status <> 'cancelado'::public.status_contrato;

-- 3. ALVO DE FK COMPOSTA -- e ele e USADO AGORA, pelas TRES tabelas filhas
--    desta mesma migration (assinaturas, aditivos, cobrancas). E tambem sera
--    o alvo de `faturas.contrato_id` na fase de Faturamento (§8.5).
create unique index if not exists uq_contratos_espaco_id
  on public.contratos (espaco_id, id);

-- 4. A LISTA. O recorte default e por SITUACAO (D3), e a coluna lider e o
--    espaco -- mesma forma de `idx_pedidos_status` (0054:267).
create index if not exists idx_contratos_status on public.contratos (espaco_id, status);

-- 5. O AVISO DE VENCIMENTO (6.4). Sem ele, cada abertura da aba varre a tabela
--    para achar quem vence nos proximos 90 dias.
create index if not exists idx_contratos_data_fim on public.contratos (espaco_id, data_fim);

-- 6, 7, 8. MANUTENCAO DAS FKs de restrict/set null -- mesmo raciocinio de
--    0031:105-111 e 0052:188-192: sem eles, cada delete em
--    clientes/pedidos/setores varre `contratos` inteira. NAO sao para policy.
create index if not exists idx_contratos_cliente on public.contratos (espaco_id, cliente_id);
create index if not exists idx_contratos_pedido  on public.contratos (espaco_id, pedido_id);
create index if not exists idx_contratos_setor   on public.contratos (espaco_id, setor_id);
```

### 4.5 Bloco D — `contrato_assinaturas` (`6.3`)

```sql
-- UMA LINHA POR PARTE. A PK (espaco_id, contrato_id, parte) e o que impede
-- duas assinaturas da mesma parte -- e o que faz a RPC ser IDEMPOTENTE por
-- construcao (§6.4). SELADA: nenhuma policy de escrita, molde literal de
-- `pedido_comissoes` (0055:866-875) e de `pedido_parcelas` (0054:1049-1062).
create table if not exists public.contrato_assinaturas (
  espaco_id       uuid        not null references public.espacos (id) on delete cascade,
  contrato_id     uuid        not null,
  parte           text        not null check (parte in ('empresa','cliente')),
  -- QUEM assinou, como texto. NAO e FK para auth.users: quem assina pelo
  -- CLIENTE nao tem conta neste sistema, e quem assina pela empresa e um
  -- representante legal, que pode nao ser o usuario que registrou.
  nome_signatario text        not null,
  -- POR QUAL VIA -- o "sem provedor" da D2 vive aqui (§6.4).
  via             text        not null
                    check (via in ('presencial','email','whatsapp','correios','outro')),
  -- QUANDO -- a data do ATO, digitada, e nao `now()`: um contrato assinado na
  -- semana passada e registrado hoje tem duas datas diferentes, e as duas sao
  -- fatos. `registrado_em` guarda a outra.
  assinado_em     timestamptz not null,
  -- O CAMINHO do objeto no bucket `contratos`, nunca uma URL (bucket privado,
  -- mesma doutrina de `transacoes.boleto_url`, services/anexos.ts:26-30).
  -- NULO enquanto o gate do Storage nao abrir -- divida 143.
  arquivo_path    text,
  observacao      text,
  -- QUEM REGISTROU no sistema -- ESTE sim e usuario, e e a trilha de auditoria.
  registrado_por  uuid,
  registrado_em   timestamptz not null default now(),
  primary key (espaco_id, contrato_id, parte),
  constraint contrato_assinaturas_nome_nao_vazio check (length(btrim(nome_signatario)) > 0)
);
```

FKs, no bloco idempotente: `fk_assinatura_contrato` composta para
`contratos (espaco_id, id)` **`on delete cascade`** — a assinatura não existe
fora do contrato, mesma escolha de `pedido_itens`/`pedido_parcelas`
(`0054:318-335`) — e `fk_assinatura_registrado_por` simples para `auth.users`
com `set null`.

### 4.6 Bloco E — `contrato_aditivos` (`6.5`)

```sql
-- O QUE MUDOU, QUANDO, E A PARTIR DE QUE DATA. Selada: so a RPC escreve.
-- SEM `on conflict`: dois aditivos iguais sao dois aditivos -- a vida real tem
-- dois reajustes de 5% em anos seguidos, e o unique seria uma mentira.
create table if not exists public.contrato_aditivos (
  id                uuid        primary key default gen_random_uuid(),
  espaco_id         uuid        not null references public.espacos (id) on delete cascade,
  contrato_id       uuid        not null,
  numero            integer     not null,     -- sequencial POR CONTRATO
  tipo              text        not null
                      check (tipo in ('reajuste','valor','prazo','escopo')),
  -- O ANTES E O DEPOIS, materializados. NAO derivar do historico: derivar
  -- exigiria reconstruir a linha do tempo a cada leitura, e um aditivo cujo
  -- "antes" muda depois nao e registro.
  valor_anterior    numeric(14,2) check (valor_anterior <> 'NaN'::numeric),
  valor_novo        numeric(14,2) check (valor_novo <> 'NaN'::numeric),
  -- numeric(7,2) E DELIBERADO, e nao o (5,2) da redacao anterior: ver a nota.
  -- A PRECISAO tem de ser MAIOR que o teto do check, senao o TIPO recusa antes
  -- de a REGRA opinar, e com um codigo que a tela nao sabe traduzir.
  percentual        numeric(7,2)
                      check (percentual is null or (percentual >= -100 and percentual <= 1000))
                      check (percentual <> 'NaN'::numeric),
  indice            text,
  data_fim_anterior date,
  data_fim_nova     date,
  -- A PARTIR DE QUANDO o novo valor vale. NAO e a data de assinatura do
  -- aditivo: reajuste assinado em 15/01 pode valer desde 01/01.
  vigencia_a_partir_de date     not null,
  observacao        text,
  criado_por        uuid,
  criado_em         timestamptz not null default now(),
  constraint uq_aditivo_numero_por_contrato unique (espaco_id, contrato_id, numero)
);
```

**FKs, no bloco idempotente** — e elas **faltavam** na redação anterior desta
seção, que declarava a tabela e parava aí:

```sql
do $$ begin
  -- COMPOSTA para `contratos (espaco_id, id)`, `on delete cascade` -- identica
  -- a `fk_assinatura_contrato` (§4.5).
  if not exists (select 1 from pg_constraint where conname = 'fk_aditivo_contrato') then
    alter table public.contrato_aditivos
      add constraint fk_aditivo_contrato
      foreign key (espaco_id, contrato_id) references public.contratos (espaco_id, id)
      on delete cascade;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_aditivo_criado_por') then
    alter table public.contrato_aditivos
      add constraint fk_aditivo_criado_por
      foreign key (criado_por) references auth.users (id) on delete set null;
  end if;
end $$;
```

🔴 **Por que a ausência era um defeito e não uma omissão inofensiva.** §4.4 diz
que `uq_contratos_espaco_id` *"é USADO AGORA, pelas TRÊS tabelas filhas"* — e
só `contrato_assinaturas` o usava. Sem a FK, `contrato_id` era um `uuid` solto:
a tabela aceitaria uma linha apontando para contrato **inexistente** ou **de
outro espaço**, e apagar a empresa deixaria... nada, porque o `cascade` de
`espacos` salva o caso extremo — mas apagar **um contrato** deixaria aditivos
órfãos que a ficha nunca mais mostraria e que nenhum `select` reconciliaria.
Hoje só a RPC escreve, o que torna a linha órfã improvável; **a FK é o que faz
disso impossível em vez de improvável**, que é a diferença que este repo cobra
em toda tabela filha desde a `0054:318-335`.

⚠️ **`percentual` aceita negativo (até `-100`)** — e isso não é descuido.
Redução de escopo com redução de preço é aditivo comum, e um `check (>= 0)`
copiado do resto do repo obrigaria o usuário a registrar a redução como tipo
`'valor'` com o percentual em branco — perdendo justamente a informação de
quanto caiu. O teto de `1000` existe para barrar o dedo escorregado (um `10000`
digitado onde ia `100`).

🔴 **Por que o tipo mudou de `numeric(5,2)` para `numeric(7,2)`, e por que a
redação anterior era um defeito e não uma folga.** `numeric(5,2)` guarda no
máximo **999,99** — e o `check` admitia `percentual <= 1000`. **O valor do teto
não cabia no tipo.** Quem digitasse exatamente `1000` levava **`22003`**
(*numeric field overflow*) **antes** de o `check` ser avaliado: o Postgres faz o
*cast* para o tipo da coluna primeiro e a constraint depois. Pior: **o dedo
escorregado que o teto existe para barrar era justamente o que nunca chegava
nele** — o `10000` do parágrafo acima estourava o tipo, e o usuário via um erro
de plataforma em vez da mensagem da regra. A barreira estava escrita numa porta
que ninguém alcançava.

**A escolha: alargar o tipo, não baixar o teto.** Baixar para `999,99` compraria
a coerência ao preço de um número que **não é uma decisão de domínio** —
ninguém escreve "reajuste de até 999,99%" numa política; `1000%` é um redondo que
uma pessoa reconhece como limite arbitrário, e limite arbitrário só serve se for
legível. `numeric(7,2)` (até **99.999,99**) faz o oposto: **todo valor que uma
pessoa consegue digitar por engano chega ao `check`**, e o que ela recebe é
`23514` — que §10.3 traduz para *"o percentual precisa estar entre -100 e
1000"*. **O tipo passa a ser armazenamento, e o `check` volta a ser a única
coisa que decide.** Custo: nada mensurável — `numeric` é de comprimento
variável, dois dígitos a mais não ocupam espaço fixo nenhum.

⚠️ **E foi conferido nas outras colunas numéricas desta spec:** `valor_periodo`
(§4.3), `valor_anterior`/`valor_novo` (aqui) e `contrato_cobrancas.valor` (§4.7)
são todas `numeric(14,2)`, e **nenhuma** tem `check` de teto — só `>= 0` e
`<> 'NaN'`. Sem teto não há como o teto não caber: a incoerência era **desta
coluna só**, porque ela é a única que tem um limite superior escrito.
⚠️ **Acima de 99.999,99 o `22003` volta** — e aí a defesa é a tela, que põe
`max` no campo do diálogo de reajuste. **Dívida 172**, e ela nomeia a regra geral
que sai daqui: *coluna com `check` de teto tem de ter precisão maior que o teto,
senão o tipo fala primeiro e fala errado.*

### 4.7 Bloco F — `contrato_cobrancas` (`6.6`)

```sql
-- O PLANO DE COBRANCA: uma linha por evento previsto. NAO E FATURA -- ver §8.5.
-- Selada: so `gerar_plano_de_cobranca` e `encerrar_contrato` escrevem.
create table if not exists public.contrato_cobrancas (
  id           uuid          primary key default gen_random_uuid(),
  espaco_id    uuid          not null references public.espacos (id) on delete cascade,
  contrato_id  uuid          not null,
  numero       integer       not null,      -- sequencial POR CONTRATO
  -- A COMPETENCIA e o MES a que a cobranca se refere (sempre dia 1); o
  -- VENCIMENTO e quando ela vence. Os dois, e nao um so: "mensalidade de
  -- setembro vencendo em 10/10" e o arranjo mais comum do mundo real, e
  -- guardar so o vencimento perde o periodo que a nota fiscal vai descrever
  -- (`11.4` exige competencia).
  competencia  date          not null,
  vencimento   date          not null,
  -- 🔴 SNAPSHOT, e nao referencia. E o `valor_periodo` do contrato NO INSTANTE
  -- DA GERACAO. Mesma doutrina de `pedido_comissoes.teto_pct_vigente`
  -- (0055, §5.3 daquela spec): sem o snapshot, um reajuste em janeiro
  -- REESCREVERIA o valor de toda cobranca ja planejada -- e um plano que muda
  -- sozinho nao e plano.
  valor        numeric(14,2) not null
                 check (valor >= 0) check (valor <> 'NaN'::numeric),
  -- ENCERRAMENTO NAO APAGA (D3): as cobrancas futuras sao MARCADAS. A linha
  -- continua provando que aquilo estava previsto e deixou de estar.
  cancelada_em timestamptz,
  criado_em    timestamptz   not null default now(),
  constraint uq_cobranca_numero_por_contrato unique (espaco_id, contrato_id, numero),
  -- A COMPETENCIA E UM ROTULO DE MES, e o dia 1 e como um mes se escreve numa
  -- coluna `date`. ATENCAO: e por isso que a guarda 7 de
  -- `gerar_plano_de_cobranca` compara com `date_trunc('month', data_inicio)` e
  -- NAO com `data_inicio` -- ver §8.2, a nota "as duas regras nao podem se
  -- excluir".
  constraint contrato_cobrancas_competencia_dia_1 check (extract(day from competencia) = 1)
);

-- A FK PARA O PAI -- composta, cascade, no mesmo molde das outras duas filhas.
-- Ela FALTAVA na redacao anterior desta secao: sem ela, `contrato_id` e um
-- uuid solto e a tabela aceita cobranca de contrato inexistente ou de outro
-- espaco. A regra do §4.4 ("as TRES filhas usam o alvo composto") so passou a
-- ser verdade com esta constraint e com `fk_aditivo_contrato` (§4.6).
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'fk_cobranca_contrato') then
    alter table public.contrato_cobrancas
      add constraint fk_cobranca_contrato
      foreign key (espaco_id, contrato_id) references public.contratos (espaco_id, id)
      on delete cascade;
  end if;
end $$;

-- ALVO DE FK COMPOSTA DA FASE DE FATURAMENTO (`faturas.cobranca_id`). NAO
-- serve a nada nesta fase -- entra agora porque custa uma linha e poupa uma
-- migration inteira depois. Precedente literal: 0030:71-72 (para a 0031),
-- 0051:74-75, 0052:181-182 e 0054:238-242 (para a fase 2 de Vendas, que a
-- USOU). Divida 152 registra que ele nasce sem uso.
create unique index if not exists uq_contrato_cobrancas_espaco_id
  on public.contrato_cobrancas (espaco_id, id);

-- A regua: "o que vence neste mes", em toda a empresa.
create index if not exists idx_contrato_cobrancas_vencimento
  on public.contrato_cobrancas (espaco_id, vencimento);
create index if not exists idx_contrato_cobrancas_contrato
  on public.contrato_cobrancas (espaco_id, contrato_id);
```

### 4.8 Bloco G — o gatilho de congelamento, e a GUC `contratos.motor`

```sql
create or replace function public.contrato_congelado()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_congelado constant text :=
    U&'um contrato que saiu do rascunho s\00F3 muda por a\00E7\00E3o do sistema';
  -- AS SEIS COLUNAS QUE UMA FK `on delete set null` ZERA (§4.4). Se esta lista
  -- divergir das FKs, apagar usuario/setor/pedido volta a falhar com 42501.
  c_vinculos constant text[] := array[
    'pedido_id','setor_id','criado_por','analisado_por','aprovado_por','encerrado_por'];
  v_so_apagou_vinculo boolean;
begin
  if old.status = 'rascunho'::public.status_contrato
     or coalesce(pg_catalog.current_setting('contratos.motor', true), '') = 'on' then
    return new;
  end if;

  -- 🔴 A SEGUNDA PERNA: o `set null` de uma FK E UM UPDATE, e ele chega aqui
  -- SEM a GUC -- ninguem "chamou" nada, foi o Postgres desfazendo um vinculo.
  -- Deixo passar UM caso e so um: a linha e identica em tudo, menos numa ou
  -- mais das seis colunas de vinculo, e cada uma que mudou virou NULA.
  v_so_apagou_vinculo :=
       (pg_catalog.to_jsonb(new) - c_vinculos) = (pg_catalog.to_jsonb(old) - c_vinculos)
   and (new.pedido_id     is null or new.pedido_id     is not distinct from old.pedido_id)
   and (new.setor_id      is null or new.setor_id      is not distinct from old.setor_id)
   and (new.criado_por    is null or new.criado_por    is not distinct from old.criado_por)
   and (new.analisado_por is null or new.analisado_por is not distinct from old.analisado_por)
   and (new.aprovado_por  is null or new.aprovado_por  is not distinct from old.aprovado_por)
   and (new.encerrado_por is null or new.encerrado_por is not distinct from old.encerrado_por);

  if v_so_apagou_vinculo then
    return new;
  end if;

  raise exception '%', c_congelado using errcode = '42501';
end $$;

drop trigger if exists trg_contrato_congelado on public.contratos;
create trigger trg_contrato_congelado
  before update on public.contratos
  for each row execute function public.contrato_congelado();
```

**As quatro diferenças em relação ao molde de `pedido_aprovado_e_imutavel`
(`0054:365-388`), e cada uma tem motivo:**

1. **A segunda perna do `and not (...)` não existe aqui.** Lá, a exceção é a
   forma **exata** `aprovado → cancelado` (`0054:381-384`), porque só existe
   **uma** transição legítima sobre linha não-rascunho. Aqui há **cinco**
   (analisar, devolver, assinar, aditar, encerrar), e escrever as cinco no
   gatilho seria manter **duas** cópias da máquina de estados — a das RPCs e a
   do gatilho — que divergem no primeiro dia. **A GUC sozinha é a perna**, e
   quem define o que é legítimo são as guardas de cada RPC.
   ⚠️ **O preço, dito por extenso:** um bug futuro dentro de uma RPC desta fase
   que mexesse **noutro** contrato passaria batido — exatamente a fraqueza que
   `0054:355-362` nomeia. Aceito, e o motivo é que a alternativa (cinco formas
   no gatilho) tem probabilidade **maior** de erro, não menor. Dívida.
2. **`current_setting(..., true)` com `coalesce`** e `<> 'on'`, não `= 'on'`
   invertido: a GUC ausente devolve `null`, e `null <> 'on'` é `null`, que num
   `if` **não** dispara. O `coalesce` para string vazia é o que torna o
   fail-closed real. Cópia literal de `0054:381`.
3. **`set_config('contratos.motor', 'on', true)`** — o `true` final é o que a
   torna **local à transação** (`0054:355-359`). Uma GUC de sessão ficaria
   ligada depois do `commit`, e o pooler em **session mode** (`CLAUDE.md`)
   reaproveita conexão: a próxima requisição de **outro usuário** herdaria o
   motor ligado. **Isto não é hipótese — é o modo de operação do pooler deste
   projeto.**
4. 🔴 **A exceção do `set null`, que a versão anterior deste gatilho NÃO tinha —
   e essa ausência era a armadilha do Bloco B2 da `0032` voltando por outra
   porta.** Lá (`0032:451-463`), um `not null` numa FK para `auth.users` fazia
   `auth.admin.deleteUser` falhar; aqui o `not null` não existe, mas o efeito é
   o mesmo por um caminho diferente: **`on delete set null` É UM UPDATE.** Três
   FKs desta fase são `set null` — `pedidos`, `setores` e as **quatro** para
   `auth.users` (§4.4). Com o gatilho recusando todo `update` em linha
   não-rascunho sem a GUC, **apagar um usuário, um setor ou um pedido passaria a
   devolver `42501`** sempre que existisse um contrato `aprovado`, `vigente`,
   `encerrado` ou `cancelado` apontando para ele — e ninguém liga GUC de motor
   ao deletar um usuário no painel do Supabase, porque **não há função nossa
   nesse caminho**.

   **A saída, e por que é esta.** Descartadas duas: (a) ligar a GUC — não há
   onde, o `delete` vem do GoTrue ou de um `delete` cru em `setores`; (b) trocar
   as FKs para `restrict` — transformaria "apagar um usuário" em erro
   permanente, que é **exatamente** o que a `0032` proibiu. Sobra reconhecer o
   `set null` **pela forma da linha**: se tudo, fora as seis colunas de vínculo,
   é idêntico, e cada uma que mudou virou **nula**, então o que passou por aqui
   foi o Postgres desfazendo um vínculo — não uma edição. O `to_jsonb(new) -
   c_vinculos` é o que torna isso uma comparação de **linha inteira**, e não uma
   lista de `if`s que envelhece com a próxima coluna.

   ⚠️ **O preço, dito por extenso:** uma função `definer` que quisesse burlar o
   congelamento conseguiria **zerar** um dos seis vínculos sem a GUC (nunca
   trocá-lo por outro valor, nunca mexer em valor, status ou data). É uma brecha
   de *apagar rastro de autoria*, não de *mudar compromisso* — e o mesmo
   `delete` de usuário que o gatilho tem de deixar passar já apagaria esse
   rastro de qualquer jeito. **Dívida 166**, que também registra o acoplamento:
   `c_vinculos` tem de listar **exatamente** as colunas com FK `set null`, e uma
   FK nova sem entrada na lista ressuscita o `42501`.

⚠️ **O gatilho é a SEGUNDA perna, não a primeira.** A primeira é a policy de
`update` (§4.10), que prende `status = 'rascunho'` no `USING`. As duas juntas
significam: cliente só edita rascunho; qualquer outra transição só existe dentro
de função `definer` que ligou a GUC.

### 4.9 Bloco H — as seis RPCs

Todas: `security definer`, `set search_path = ''`, **um único parâmetro de
identidade** — o `id` do contrato (ou do pedido), **nunca** um `espaco_id`.
A razão está em `0054:449-451` e vale palavra por palavra: **parâmetro de
espaço é a superfície por onde um chamador escolheria onde escrever.**

| RPC | Micro | Assinatura | O que devolve |
|---|---|---|---|
| `criar_contrato_do_pedido` | `6.1` | `(p_pedido uuid)` | `uuid` do contrato — novo **ou** o já existente (noop do clique duplo, §5.2) |
| `analisar_contrato` | `6.2` | `(p_contrato uuid, p_aprovado boolean, p_parecer text)` | `void` |
| `registrar_assinatura_de_contrato` | `6.3` | `(p_contrato uuid, p_parte text, p_nome text, p_via text, p_assinado_em timestamptz, p_arquivo text, p_observacao text)` | `text` — o status resultante do contrato (`'aprovado'` ou `'vigente'`), para a tela não precisar de um segundo `select` |
| `registrar_aditivo_de_contrato` | `6.5` | `(p_contrato uuid, p_tipo text, p_percentual numeric, p_valor_novo numeric, p_data_fim_nova date, p_vigencia date, p_indice text, p_observacao text)` | `uuid` do aditivo |
| `gerar_plano_de_cobranca` | `6.6` | `(p_contrato uuid, p_primeira_competencia date)` | `integer` — quantas cobranças foram geradas |
| `encerrar_contrato` | `6.7` | `(p_contrato uuid, p_motivo text, p_data date, p_obrigacoes text)` | `integer` — quantas cobranças futuras foram canceladas |

**As guardas comuns, na ordem exata** (molde literal de `0055:400-464`) — as
seis RPCs abrem **iguais**:

```
GUARDA 1 -- sessao ausente (`auth.uid()` nulo) -> 28000. Fail-closed.
GUARDA 2 -- a linha, com `for update`. Nao existe -> P0002.
           DAQUI EM DIANTE, TODO espaco_id VEM DESTA LINHA.
GUARDA 3 -- vinculo ATIVO no espaco da linha -> 42501.
GUARDA 4 -- ALCADA E SETOR, numa chamada so:
           if not public.posso_gerir_contrato(v_espaco, v_setor) then 42501.
GUARDA 5 -- O STATUS EXIGIDO POR ESTA RPC (a unica que difere entre elas).
```

**E a guarda 5 das seis, em um lugar só** — porque "o status exigido por esta
RPC" **não é uma especificação** enquanto o status não estiver escrito, e uma
delas (o aditivo) ficou sem ele até 04/09:

| RPC | Guarda 5 | Onde o porquê está |
|---|---|---|
| `criar_contrato_do_pedido` | `v_pedido.status <> 'aprovado'` → `42501` | §5.2 |
| `analisar_contrato` | `status <> 'em_analise'` → `42501` | §6.2 |
| `registrar_assinatura_de_contrato` | `status not in ('aprovado','vigente')` → `42501` | §6.4 |
| `registrar_aditivo_de_contrato` | `status <> 'vigente'` → `42501` | §7.2 |
| `gerar_plano_de_cobranca` | `status not in ('aprovado','vigente')` → `42501` | §8.2 |
| `encerrar_contrato` | `status in ('encerrado','cancelado')` → `42501` | §9.1 |

#### 4.9.1 A função auxiliar `posso_gerir_contrato` — e por que ela existe aqui e não nas policies

```sql
create or replace function public.posso_gerir_contrato(p_espaco uuid, p_setor uuid)
returns boolean
language sql
stable
security invoker          -- INVOKER: ela so agrega funcoes que o chamador ja
set search_path = ''      -- pode chamar; `definer` aqui seria privilegio sem
as $$                     -- necessidade nenhuma.
  select
    -- PERNA 1 -- alcada. A perna do dono e redundante (`espacos_onde_posso` ja
    -- curto-circuita para dono, 0032:108-109) e fica como blindagem, no molde
    -- de 0055:443-448.
    ( p_espaco in (select public.espacos_meus_como_dono())
      or p_espaco in (select public.espacos_onde_posso('gerir_contratos'::public.permissao_cargo)) )
    and
    -- PERNA 2 -- alcance de setor. `null is not distinct from null` e
    -- verdadeiro: quem tambem nao tem setor passa; quem tem setor X nao
    -- decide sobre contrato sem setor. Borda identica a 0055:457-458.
    ( p_espaco in (select public.espacos_escopo_tudo())
      or p_setor is not distinct from (select public.meu_setor_no(p_espaco)) );
$$;

revoke all    on function public.posso_gerir_contrato(uuid, uuid) from public, anon;
grant execute on function public.posso_gerir_contrato(uuid, uuid) to authenticated;
```

🔴 **Por que extrair, se a doutrina deste repo é copiar o predicado.** A
doutrina (`0055:11-14`: *"predicado COPIADO em vez de predicado alterado"*) é
sobre **não tocar em código que já está em produção** — e não sobre proibir uma
função nova. Esta fase teria **seis** cópias do mesmo predicado dentro das RPCs;
com a extração, tem **uma**. O comentário de `0055:454-456` já dizia
*"SE UM MUDAR, OS QUATRO MUDAM"* com quatro cópias; com dez, aquela frase deixa
de ser um aviso e passa a ser uma profecia.

🔴 **E por que as POLICIES continuam copiando, o que parece incoerente e não é.**
As policies deste repo usam `espaco_id in (select public.espacos_meus())` — a
forma **set-returning dentro de `in (select ...)`**, que o planejador avalia
**uma vez** por consulta (InitPlan) e não uma vez por linha. Uma função booleana
que recebe `(espaco_id, setor_id)` **da linha** é, por definição, avaliada **por
linha** — e cada avaliação dispara as quatro subconsultas de dentro dela. Numa
lista de 300 contratos, é a diferença entre quatro varreduras e mil e duzentas.
**A extração é certa onde a chamada é única (as RPCs) e errada onde ela é por
linha (as policies).** Dívida 156 registra a assimetria para quem for
"simplificar" depois.

#### 4.9.2 Privilégio das OITO funções

```sql
-- A DE GATILHO: ninguem executa como RPC. Gatilho nao precisa de grant, e
-- conceder EXECUTE numa funcao de gatilho `security definer` e abrir uma porta
-- que ninguem pediu.
revoke all on function public.contrato_congelado() from public, anon, authenticated;

-- AS SEIS QUE O CLIENTE CHAMA, MAIS A AUXILIAR: fecha tudo, abre so para
-- `authenticated`. A ORDEM IMPORTA -- `revoke` ANTES do `grant`. Molde literal
-- de 0055:1036-1039 e licao que a 0046 teve de existir para consertar
-- (0047:52-56).
-- ATENCAO: A ASSINATURA VAI COMPLETA em cada linha -- sem ela o comando falha
-- se houver sobrecarga, e falha silenciosa e o que este bloco evita.
revoke all on function public.criar_contrato_do_pedido(uuid)                    from public, anon, authenticated;
revoke all on function public.analisar_contrato(uuid, boolean, text)            from public, anon, authenticated;
revoke all on function public.registrar_assinatura_de_contrato(uuid, text, text, text, timestamptz, text, text) from public, anon, authenticated;
revoke all on function public.registrar_aditivo_de_contrato(uuid, text, numeric, numeric, date, date, text, text) from public, anon, authenticated;
revoke all on function public.gerar_plano_de_cobranca(uuid, date)               from public, anon, authenticated;
revoke all on function public.encerrar_contrato(uuid, text, date, text)         from public, anon, authenticated;
grant execute on function public.criar_contrato_do_pedido(uuid)                 to authenticated;
grant execute on function public.analisar_contrato(uuid, boolean, text)         to authenticated;
grant execute on function public.registrar_assinatura_de_contrato(uuid, text, text, text, timestamptz, text, text) to authenticated;
grant execute on function public.registrar_aditivo_de_contrato(uuid, text, numeric, numeric, date, date, text, text) to authenticated;
grant execute on function public.gerar_plano_de_cobranca(uuid, date)            to authenticated;
grant execute on function public.encerrar_contrato(uuid, text, date, text)      to authenticated;
```

🔴 **Sem estas linhas a migration ABORTA**, e não por hipótese: no Postgres
**toda função nasce com `EXECUTE` para `PUBLIC`** e não há `alter default
privileges` neste repo que desligue isso. A asserção 6 do Bloco L encontra o que
ela proíbe e derruba a transação — **foi exatamente o que aconteceu com a `0055`
em 04/09** (`0055:1017-1027`).

### 4.10 Bloco I — RLS

```sql
alter table public.contratos            enable row level security;
alter table public.contrato_assinaturas enable row level security;
alter table public.contrato_aditivos    enable row level security;
alter table public.contrato_cobrancas   enable row level security;
```

**1. `contratos` — ler todo mundo do espaço; escrever, só rascunho e só com
alçada.**

```sql
-- LER: por espaco, como `pedidos_select` (0054:905-908), `projetos_select`
-- (0051:104-106) e `clientes_select` (0052:218-221). O contrato NAO tem dado
-- pessoal na linha (o documento do cliente mora em `cliente_documentos`, com
-- RLS propria desde a 0055) -- entao a regra dura "RLS e por LINHA, nao por
-- coluna" nao obriga a recortar aqui.
-- CONSEQUENCIA ASSUMIDA POR ESCRITO, no molde de 0051:94-100: um funcionario
-- de escopo `setor` VE TODOS OS CONTRATOS DA EMPRESA, com valores. Divida 162.
create policy contratos_select on public.contratos
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));

-- INSERIR (D1, caminho AVULSO). TRES pernas, e nenhuma e decorativa:
create policy contratos_insert on public.contratos
  for insert to authenticated
  with check (
    -- (a) alcada
    ( espaco_id in (select public.espacos_meus_como_dono())
      or espaco_id in (select public.espacos_onde_posso('gerir_contratos'::public.permissao_cargo)) )
    -- (b) 🔴 A TRAVA DE SETOR NO `WITH CHECK`. Sem ela, quem tem escopo
    --     `proprios` empurra contrato para dentro de QUALQUER setor pela porta
    --     do cadastro -- e o texto de 0054:126-129 diz exatamente isso sobre
    --     `pedidos.setor_id`: "A COLUNA SO E SEGURA COM A TRAVA DO WITH CHECK".
    and ( espaco_id in (select public.espacos_escopo_tudo())
          or setor_id is not distinct from (select public.meu_setor_no(espaco_id)) )
    -- (c) nasce RASCUNHO, sempre. Sem esta perna, o caminho avulso criaria
    --     contrato ja 'vigente', pulando analise, aprovacao e assinatura --
    --     as tres etapas que a D2 mandou construir.
    and status = 'rascunho'::public.status_contrato
  );

-- ATUALIZAR: o `USING` ve a linha VELHA e o `WITH CHECK` ve a NOVA. E dessa
-- assimetria que sai a maquina de estados do lado do cliente:
--   USING  status = 'rascunho'                 -> so rascunho e editavel;
--   CHECK  status in ('rascunho','em_analise') -> a UNICA transicao que o
--          cliente faz e "enviar para analise" (§6.1).
-- De 'em_analise' em diante o cliente nao alcanca a linha por nenhuma via --
-- o `USING` recusa antes de o gatilho precisar falar.
create policy contratos_update on public.contratos
  for update to authenticated
  using (
    status = 'rascunho'::public.status_contrato
    and ( espaco_id in (select public.espacos_meus_como_dono())
          or espaco_id in (select public.espacos_onde_posso('gerir_contratos'::public.permissao_cargo)) )
    and ( espaco_id in (select public.espacos_escopo_tudo())
          or setor_id is not distinct from (select public.meu_setor_no(espaco_id)) )
  )
  with check (
    status in ('rascunho'::public.status_contrato, 'em_analise'::public.status_contrato)
    and ( espaco_id in (select public.espacos_meus_como_dono())
          or espaco_id in (select public.espacos_onde_posso('gerir_contratos'::public.permissao_cargo)) )
    and ( espaco_id in (select public.espacos_escopo_tudo())
          or setor_id is not distinct from (select public.meu_setor_no(espaco_id)) )
  );

-- APAGAR: so rascunho NUNCA ANALISADO, so com alcada, so no setor. Contrato
-- que passou da analise NAO SE APAGA -- ele se cancela (status), e isso e a D3
-- aplicada antes do encerramento: o historico comeca quando o compromisso
-- comeca.
create policy contratos_delete on public.contratos
  for delete to authenticated
  using (
    status = 'rascunho'::public.status_contrato
    -- 🔴 A PERNA QUE FALTAVA: rascunho DEVOLVIDO nao se apaga. Ver abaixo.
    and analisado_em is null
    and ( espaco_id in (select public.espacos_meus_como_dono())
          or espaco_id in (select public.espacos_onde_posso('gerir_contratos'::public.permissao_cargo)) )
    and ( espaco_id in (select public.espacos_escopo_tudo())
          or setor_id is not distinct from (select public.meu_setor_no(espaco_id)) )
  );
```

🔴 **Por que `analisado_em is null`, e por que a versão anterior — só
`status = 'rascunho'` — apagava o parecer da reprovação.** O ramo devolvido de
`analisar_contrato` (§6.2) grava **`status = 'rascunho'`** junto com `parecer`,
`analisado_por` e `analisado_em`. Sem esta perna, o autor que recebeu *"reprovado:
a cláusula de multa está acima da alçada"* **apagava a linha** e criava outra
igual, limpa — e a reprovação, que é o único registro de que alguém disse não,
sumia sem deixar rastro em lugar nenhum (a trilha mora **na própria linha**,
§4.3; não há tabela de histórico). É a D3 furada uma etapa antes do
encerramento: *o histórico começa quando alguém se pronuncia*, não quando o
contrato vigora.

**É `analisado_em`, e não `parecer is null`:** o parecer é texto e poderia vir
vazio de uma RPC futura; `analisado_em` é carimbado pela função em **todo**
desfecho da análise, positivo ou negativo. Um rascunho que nunca foi analisado
tem os três nulos e continua apagável — que é o caso comum, e o caso 3 de §11.2
o prova como âncora positiva.

⚠️ **O custo:** um rascunho devolvido **nunca mais some da lista** por vontade do
autor — o caminho para se livrar dele é `encerrar_contrato`, que o deixa
`'cancelado'` com motivo e data (§9.1) e o manda para o recorte "Encerrados".
Isso é mais ritual do que apagar, e é de propósito: *o que foi analisado vira
histórico*. A tela troca o botão **"Apagar"** por **"Cancelar contrato"** quando
`analisado_em` não é nulo — nunca um botão que devolve zero linhas afetadas.
🔴 **E o endereço dessa troca é §10.3, seção 5**, que a escreve linha a linha: a
promessa aqui ficou sem lugar na tela até 05/09, e um rascunho devolvido não
tinha por onde sair da lista. **Dívida 170.**

**2. As três filhas — ler todo mundo, escrever ninguém.**

```sql
-- UMA policy cada, e ela e de SELECT. NENHUMA de escrita, de proposito: so as
-- RPCs escrevem. E o molde LITERAL de `pedido_parcelas` (0054:1049-1062) e de
-- `pedido_comissoes`/`pedido_projetos` (0055:866-880), e A CONTAGEM E A
-- PROTECAO REAL -- e ela que a assercao 3 do Bloco L verifica.
create policy contrato_assinaturas_select on public.contrato_assinaturas
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));
create policy contrato_aditivos_select on public.contrato_aditivos
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));
create policy contrato_cobrancas_select on public.contrato_cobrancas
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));
```

⚠️ **Uma assinatura editável à mão seria a porta lateral para dizer que alguém
assinou o que não assinou** — é o mesmo raciocínio que selou `pedido_comissoes`
(*"uma comissão editável a mão é a porta lateral para mudar quanto a empresa
deve"*, `0055`), e num registro de assinatura **sem provedor** ele é ainda mais
forte: a integridade do registro é **tudo** o que temos (§6.4).

### 4.11 Bloco J — grants, e é aqui que a dívida 130 é cobrada pela primeira vez

```sql
-- ===================================================================
-- 🔴 REGIME NOVO (desde a 0055 Bloco 0, 0055:98-99): TABELA NOVA NASCE SO COM
-- `select`. Sem as declaracoes abaixo, a tela salva e o usuario leva 42501 --
-- e a MIGRATION APLICA SEM ERRO NENHUM. E a divida 130, cobrada pela primeira
-- vez nesta fase.
-- E vale a ordem de sempre: GRANT FINO DEPOIS DO MARTELO. Um
-- `grant ... on all tables in schema public` futuro desfaz o recorte de coluna
-- abaixo SEM ERRO (CLAUDE.md; divida 131 e, agora, 153).
-- ===================================================================

-- LEITURA das quatro.
grant select on public.contratos            to authenticated;
grant select on public.contrato_assinaturas to authenticated;
grant select on public.contrato_aditivos    to authenticated;
grant select on public.contrato_cobrancas   to authenticated;

-- 🔴 A ESCRITA DE `contratos` E POR COLUNA, e a lista e a coisa mais facil de
-- errar desta migration -- o erro e silencioso NOS DOIS SENTIDOS, exatamente
-- como as listas de `clientes` da 0055 (0055:789-800).
-- O caminho e o da 0021:215-218: derrubar o amplo e reconceder a LISTA.
revoke insert, update, delete on table public.contratos from authenticated;
revoke all                    on table public.contratos from anon;

-- INSERT -- QUINZE colunas. `espaco_id` ENTRA (criar exige dizer em qual
-- empresa, e a policy valida qual). `pedido_id` NAO ENTRA -- ver o bloco
-- vermelho logo abaixo: o vinculo nasce na RPC ou nao nasce, NOS DOIS VERBOS.
grant insert (espaco_id, cliente_id, setor_id, titulo, objeto,
              status, valor_periodo, periodicidade, dia_vencimento,
              data_inicio, data_fim, renovacao_automatica, aviso_dias,
              sla_horas, indice_reajuste)
  on table public.contratos to authenticated;

-- UPDATE -- QUATORZE. `espaco_id` SAI (mover contrato de empresa nao e
-- operacao que exista -- mesma assimetria de 0055:842-846 para `clientes`) e
-- `pedido_id` SAI pela mesma razao do insert.
grant update (cliente_id, setor_id, titulo, objeto, status, valor_periodo,
              periodicidade, dia_vencimento, data_inicio, data_fim,
              renovacao_automatica, aviso_dias, sla_horas, indice_reajuste)
  on table public.contratos to authenticated;

-- DELETE de tabela inteira (nao existe delete de coluna); quem recorta e a
-- policy, que so deixa apagar rascunho.
grant delete on table public.contratos to authenticated;

-- CINTO E SUSPENSORIO nas TRES seladas. O Bloco 0 da 0055 ja as faz nascerem
-- sem escrita, entao estes revokes sao NO-OP hoje -- e e por isso que ficam:
-- se alguem reaplicar a 0016 ou o bloco de grants do schema.sql, sao eles a
-- diferenca entre a tabela selada e uma repeticao do defeito de
-- `pedido_parcelas`. A assercao 8 do Bloco L prova o resultado nos dois casos.
revoke insert, update, delete on public.contrato_assinaturas from authenticated;
revoke insert, update, delete on public.contrato_aditivos    from authenticated;
revoke insert, update, delete on public.contrato_cobrancas   from authenticated;
revoke all on public.contrato_assinaturas from anon;
revoke all on public.contrato_aditivos    from anon;
revoke all on public.contrato_cobrancas   from anon;
```

🔴 **As QUINZE colunas que ficam de fora das duas listas, nomeadas uma a uma** —
porque incluir qualquer uma delas por engano transforma a trilha de auditoria
numa ficção que ninguém consegue distinguir de um registro verdadeiro:

`id` e `criado_em` (têm `default`) · `criado_por` (o `default auth.uid()` é
quem preenche; nomeá-la no insert seria forjar autoria) · **`pedido_id`** (o
vínculo com a venda; ver o bloco abaixo) · `numero` (carimbado na aprovação) ·
`parecer`, `analisado_por`, `analisado_em` (a RPC de análise) ·
`aprovado_por`, `aprovado_em` (idem) · `vigente_desde` (a RPC de assinatura) ·
`encerrado_por`, `encerrado_em`, `motivo_encerramento`,
`obrigacoes_sobreviventes` (a RPC de encerramento).

🔴 **`pedido_id` FORA DO INSERT — e a redação anterior, que o incluía, era um
buraco de autorização, não um detalhe de estilo.** Com ele na lista, quem tem
`gerir_contratos` criava, **por chamada direta ao PostgREST**, um contrato
avulso já vinculado a **um pedido qualquer**: cancelado, de outro setor, de
outro cliente, ou de um pedido que já tinha contrato — porque a policy
`contratos_insert` (§4.10) valida espaço, setor e `status = 'rascunho'`, e
**nada** naquelas três pernas olha para `pedido_id`. Todas as guardas de
`criar_contrato_do_pedido` (§5.2) — pedido `aprovado`, setor herdado **do
pedido**, valor somado das parcelas, noop do clique duplo — ficavam
**contornáveis por quem não usasse o botão**. E a própria migration já se
contradizia: o `grant update` **excluía** `pedido_id` dizendo *"o vínculo nasce
na RPC ou não nasce"*, o que só é verdade se ele estiver fora **dos dois**
verbos.

⚠️ **O que sobra de defesa depois do conserto, e por que basta:** a única porta
para `pedido_id` passa a ser `criar_contrato_do_pedido`, que é `security
definer` e lê o pedido da **linha travada**; o índice
`uq_contrato_por_pedido_vivo` (§4.4) continua sendo a última linha; e o caminho
avulso perde **exatamente nada** — ele nunca soube herdar valor, setor nem
título (§5.3). Um contrato avulso que "deveria" apontar para um pedido é um
contrato que deveria ter nascido pelo botão.

⚠️ **`status` ENTRA nas duas listas, e isso é deliberado** — é a única forma de
o cliente executar "enviar para análise" sem uma sétima RPC. Quem o contém é a
**policy**, não o grant: `WITH CHECK` só admite `rascunho` e `em_analise`, e o
`USING` do update só admite sair de `rascunho`. **Tirar `status` da lista
quebraria o envio para análise; deixar a policy frouxa deixaria o cliente
escrever `'vigente'` direto.** As duas coisas juntas são a defesa, e o caso 3 de
§11.2 prova as duas.

### 4.12 Bloco L — auto-verificação no fim da `0057`

Molde de `0055:955-1127`. Aplicar migration **não é prova** de que ela fez
efeito — a `0018` respondeu `COMMIT ok` e não mudou nada (`CLAUDE.md`).

1. as **quatro** tabelas novas existem e têm `relrowsecurity` ligado;
2. `contratos` tem **exatamente 4** policies (select, insert, update, delete);
3. as **três** filhas têm **exatamente 1** policy cada, e ela é de `select` —
   a contagem que a `0054:1370-1375` e a `0055:975-989` usam, e que **é a
   proteção real**;
4. o enum `status_contrato` tem **seis** valores, e `'encerrado'` está entre
   eles (**âncora positiva** na mesma verificação — sem ela, um enum que
   perdesse valores por um `create type` divergente passaria);
5. o enum `permissao_cargo` tem **onze** valores **e** `'gerir_contratos'` está
   entre eles. ⚠️ **É a asserção que prova que a `0056` rodou antes** — se
   alguém aplicar a `0057` sozinha, ela morre aqui, com a mensagem certa, em vez
   de morrer com `55P04` no meio;
6. as **OITO** funções novas existem, e os dois grupos têm regras **opostas**:
   as **sete** que se chamam — as **seis** RPCs **mais** `posso_gerir_contrato`
   — têm `EXECUTE` para `authenticated` e **não** para `PUBLIC`/`anon`; a de
   **gatilho** (`contrato_congelado`) **não tem EXECUTE para ninguém**.

   🔴 **São OITO, e a redação anterior dizia SETE — o que faria a migration
   abortar a si mesma.** A conta é `6 + 1 + 1`: seis RPCs (§4.9),
   `posso_gerir_contrato` (§4.9.1) e `contrato_congelado` (§4.8). Um
   `count(*) = 7` sobre `pg_proc` encontraria **oito** e derrubaria a
   transação — e não por hipótese: é **exatamente** o que a `0055` fez em
   produção em 04/09, uma asserção de contagem exata matando a própria
   migration que ela deveria proteger (`0055:1017-1027`). A asserção fica
   **exata** (contagem, não `>=`), porque é ela que pega função esquecida; o
   que muda é o número estar certo;
7. o gatilho `trg_contrato_congelado` existe em `contratos`, `before update`;
8. **os privilégios**, com as duas pernas, por
   `has_table_privilege` e `has_column_privilege`:
   - **âncora positiva** — `authenticated` **tem** `select` nas quatro tabelas,
     **tem** `insert` em `contratos.titulo` e **tem** `update` em
     `contratos.valor_periodo`. Sem esta perna, um `revoke` largo demais
     passaria verde e quebraria a aba inteira (é o mesmo par que `0055:1050-1056`
     teve de acrescentar);
   - **perna negativa** — `authenticated` **não** tem `insert` nem `update` em
     `contratos.numero`, `contratos.aprovado_por`,
     `contratos.motivo_encerramento` e **`contratos.pedido_id`** (esta é a que
     fecha o buraco de §4.11: sem ela, `pedido_id` volta ao `grant insert` no
     primeiro refactor e nada grita); **não** tem `insert`/`update`/`delete` em
     nenhuma das três filhas; e `anon` **não** tem `select` em nenhuma das
     quatro;
9. **o default privileges continua como a `0055` deixou**, lido em
   `pg_default_acl` — e ⚠️ **mirando o papel `postgres`**:

   ```sql
   select count(*) from pg_default_acl d
     cross join unnest(d.defaclacl) as acl
    where d.defaclnamespace = 'public'::regnamespace
      and d.defaclobjtype   = 'r'
      and d.defaclrole      = 'postgres'::regrole      -- 🔴 ESTA LINHA
      and acl::text like 'authenticated=%';
   ```

   🔴 **Sem o filtro por papel, a asserção passa no PGlite e ABORTA em
   produção.** Em produção existem **dois** default ACL de tabela em `public` —
   o do papel `postgres` (o nosso) e o do `supabase_admin` (da plataforma); no
   PGlite só existe o primeiro. Foi exatamente esse o defeito que derrubou a
   `0055` na primeira tentativa de aplicação, em 04/09, e que o commit `e7deb96`
   consertou (`0055:1094-1101`). **Esta fase copia a versão corrigida, não a
   original** — e este parágrafo existe para ninguém "simplificar" o filtro
   depois;
10. **a asserção que só esta fase tem:** **zero** cargos `protegido` sem
    `gerir_contratos` — molde literal de `0054:1376-1383`. Sem ela, o backfill
    de §4.1 pode não ter rodado e ninguém percebe até o primeiro Admin descobrir
    que não pode criar contrato.

Cada divergência aborta a transação com o verbo e a tabela na mensagem —
`raise exception` com `%`, **nunca** texto acentuado.

---

## 5. `6.1` A geração — os DOIS caminhos (D1)

### 5.1 O que o microprocesso pede

O mapa chama de *"geração"* (`docs/MAPA-DE-PROCESSOS.md:62`). O que esta fase
entrega: um contrato em **rascunho**, com cliente, objeto, valor, periodicidade
e vigência — nascido de um pedido aprovado **ou** do zero.

### 5.2 Caminho A — do pedido aprovado (`criar_contrato_do_pedido`)

**A ação:** no pedido **aprovado**, ao lado de "Abrir projeto"
(`PedidosDoEspaco.tsx`, a linha de ações da fase anterior): **"Gerar
contrato"**, com `ConfirmDialog`.

**O que ele herda, e de onde** — cada linha com a razão:

| Coluna do contrato | Valor | Por quê |
|---|---|---|
| `cliente_id` | `pedidos.cliente_id` | O contrato é com quem comprou |
| `setor_id` | `pedidos.setor_id` | 🔴 **Do PEDIDO, nunca de quem clicou.** É a D5 da fase 1 aplicada aqui: clicar em "Gerar contrato" não pode **mover** o compromisso de setor. Mesmo raciocínio de `0054:116-121` |
| `titulo` | `'Contrato do pedido #' \|\| numero \|\| ' - ' \|\| nome do cliente` | Molde literal do nome do projeto (`0055:495`), inclusive o `coalesce` para número nulo e para cliente sem nome |
| `valor_periodo` | **a soma de `pedido_parcelas.valor`** | Mesma fonte da base da comissão (`0055`) e da receita do projeto (`0055:477-482`): é o dinheiro **que de fato foi lançado**, já com o desconto aplicado pela guarda 7 de `aprovar_pedido` (`0054:597-602`). **Não** recalculo nada — seria a quarta implementação da mesma regra (dívida 103) |
| `periodicidade` | **`'unica'`** | O pedido tem `condicao_dias` (parcelamento), **não** periodicidade. Parcelar não é recorrer: "30/60" são duas cobranças de **uma** venda; "mensal" são doze vendas. §5.3 é a consequência inteira disso |
| `dia_vencimento` | o **dia** do vencimento da **primeira** parcela, **limitado a 28** | E quando a parcela vence dia 31, o contrato grava 28. ⚠️ Isso é uma **divergência silenciosa** entre o pedido e o contrato, e vai escrita na dívida 147 e na tela |
| `data_inicio` | `current_date` | O aceite é hoje. Mesma doutrina da data-base das parcelas (`0054:613-618`) |
| `data_fim` | `null` | Prazo não está no pedido. Quem preenche é quem edita o rascunho |
| `pedido_id` | o do pedido | O elo da cadeia (§8.5) |
| `status` | `'rascunho'` | 🔴 **A RPC NÃO aprova.** Ela gera o rascunho e para — `6.2` é um microprocesso **separado**, e pular a análise porque a venda foi aprovada seria confundir aprovar **preço** com aprovar **cláusula** |

**As guardas** são as cinco comuns (§4.9) com duas particularidades:

- **Guarda 2** lê `pedidos`, não `contratos` — e o `for update` na linha do
  pedido é o que **serializa dois cliques** (idêntico a `0055:407-413`);
- **Guarda 5 (status)**: `if v_pedido.status <> 'aprovado' then 42501`.
  ⚠️ **É `<> aprovado`, e NÃO `= rascunho`** — escrita da outra forma, a guarda
  passaria no cancelado e **deixaria gerar contrato a partir de venda
  cancelada**. É o mesmo erro que `0055:423-426` documenta, e o caso 5 de §11.2
  o prova com os três status;
- **Guarda 6 — o clique duplo, e é NOOP deliberado:**

  ```sql
  select c.id into v_contrato from public.contratos c
   where c.espaco_id = v_espaco and c.pedido_id = p_pedido
     and c.status <> 'cancelado'::public.status_contrato;
  if found then return v_contrato; end if;
  ```

  Mesma divergência da fase anterior, pelo mesmo motivo (`0055:466-469`): o dano
  do clique duplo aqui seria **um segundo contrato**, e a resposta certa para
  "gere o contrato deste pedido" quando ele já existe é **o contrato**. E, como
  lá, **três camadas fecham**: o `for update`, esta guarda, e o índice
  `uq_contrato_por_pedido_vivo` devolvendo `23505`.

**A alçada é `gerir_contratos`, não `aprovar_desconto`.** ⚠️ **Não copiar o
predicado da fase anterior**, apesar de o botão morar na mesma tela: quem aprova
desconto decide **preço**; quem gera contrato assume **compromisso**. São eixos
diferentes, e a `0055:432-441` já ensinou que *"o molde é literal só enquanto o
que ele protege é o mesmo"*. **Consequência prática:** um gerente com
`aprovar_desconto` e sem `gerir_contratos` **vê** o botão desabilitado (§10.4) e
levaria `42501` se o forçasse.

### 5.3 Caminho B — avulso, e por que ele dobra as regras (D1)

O caminho avulso é um **insert direto** sob RLS, vindo do diálogo de criação.
Tudo o que a RPC garantiria por guarda, aqui tem de vir de **outro mecanismo**:

| O que a RPC garante | Como o caminho avulso garante o mesmo |
|---|---|
| O espaço vem da linha travada | **Policy** `contratos_insert`, perna (a) — e `espaco_id` está no grant de insert justamente porque o cliente precisa dizer qual |
| O cliente é do mesmo espaço | **FK composta** `fk_contrato_cliente` (§4.4). Sem ela, um `cliente_id` de outra empresa entraria |
| O setor é alcançável | **Policy**, perna (b) — a trava do `WITH CHECK` |
| Nasce rascunho | **Policy**, perna (c) |
| `numero` nulo, trilha vazia | **Grant de coluna** (§4.11) — as quinze colunas fora da lista |
| **O contrato avulso NÃO se vincula a um pedido** | **Grant de coluna** — `pedido_id` está entre as quinze de fora. É o que impede o caminho avulso de fingir ser o caminho A sem passar por nenhuma das guardas dele (§4.11) |
| A autoria é de quem criou | `default auth.uid()` **mais** a ausência de `criado_por` no grant |
| Valores coerentes | Os **`check`** da tabela (§4.3) — `valor_periodo >= 0` e `<> 'NaN'`, `data_fim >= data_inicio`, `dia_vencimento between 1 and 28`, `periodicidade in (...)` |

🔴 **É por isso que a D1 "dobra as regras", e o dono escolheu assim sabendo.**
Não são duas implementações da mesma regra — são **duas linguagens** para a
mesma regra: guardas plpgsql de um lado, policy + FK + check + grant do outro.
A prova de que as duas concordam é o **caso 2 de §11.2**, que roda o mesmo
cenário pelos dois caminhos e compara a linha resultante coluna a coluna.

⚠️ **O que o caminho avulso NÃO tem, e é bom que não tenha:** ele não sabe somar
parcelas, não sabe herdar setor e não sabe montar título. Quem digita, digita. A
tentação de "unificar" fazendo a RPC aceitar `p_pedido null` foi recusada: uma
função `definer` com todos os campos por parâmetro é **exatamente** a superfície
que `0054:449-451` manda não construir.

### 5.4 O que o contrato NÃO é

- **Não é o projeto.** `projetos` (`0051`) é a ficha de investimento × retorno
  da execução; o contrato é o compromisso comercial. Um pedido aprovado pode
  gerar **os dois**, e eles **não se referenciam**. ⚠️ **Ligar contrato a
  projeto é tentador e fica de fora**: seria uma quinta tabela de vínculo para
  uma pergunta que ninguém fez ainda.
- **Não é a proposta.** `oportunidades` (`0052`) morre em `ganho`.
- **Não é a minuta.** Cláusula padrão, versão de texto e revisão jurídica são o
  setor **17**, que o dono pôs **fora de escopo** (`MAPA:116`). Dívida 164.

---

## 6. `6.2` Análise e aprovação · `6.3` Assinatura sem provedor

### 6.1 A máquina de estados, inteira, em sete linhas

```
rascunho  --(cliente, policy)-->  em_analise
em_analise --(analisar_contrato, p_aprovado = true)-->  aprovado   [+ numero]
em_analise --(analisar_contrato, p_aprovado = false)--> rascunho   [+ parecer]
aprovado  --(registrar_assinatura_de_contrato, 2 partes)--> vigente [+ vigente_desde]
qualquer um antes de 'vigente'      --(encerrar_contrato, motivo)--> cancelado
vigente com vigente_desde  > hoje   --(encerrar_contrato, motivo)--> cancelado
vigente com vigente_desde <= hoje   --(encerrar_contrato, motivo)--> encerrado
```

🔴 **Toda seta acima é uma RPC, exceto a primeira.** A primeira é a policy
(§4.10). Não há oitava transição, e o gatilho de §4.8 é o que garante isso.

🔴 **As três últimas linhas são a MESMA RPC com desfechos diferentes, e a linha
do meio é nova.** A redação anterior tinha seis linhas e mandava todo contrato
`'vigente'` para `'encerrado'` — ignorando que `status = 'vigente'` **não
significa "em vigor hoje"** (§6.4, dívida 169). Um contrato assinado para começar
no mês que vem já é `'vigente'`; desistir dele antes da largada é
**cancelamento**, e a versão anterior o registraria como contrato encerrado em
operação. **Quem decide é `vigente_desde`, não o `status`** — a regra inteira,
com o porquê e as guardas de data que ela arrasta, está em §9.1.

### 6.2 `analisar_contrato` — uma RPC para os dois desfechos

```sql
create or replace function public.analisar_contrato(
  p_contrato uuid, p_aprovado boolean, p_parecer text) returns void ...
```

**Por que UMA função e não duas** (`aprovar_contrato`/`devolver_contrato`): as
guardas são idênticas, o parecer é obrigatório nos dois casos, e duas funções
seriam duas cópias de cinco guardas para diferir em três linhas de `if`. E o
desfecho **negativo é tão registro quanto o positivo** — devolver sem parecer
seria o mesmo que não registrar.

**Guarda 5:** `if v_contrato.status <> 'em_analise' then 42501`. Aprovar direto
do rascunho **não existe**: a etapa de análise é o microprocesso.

🔴 **`set_config('contratos.motor', 'on', true)` vem ANTES do `if`, e não dentro
do ramo aprovado.** A redação anterior o punha como primeiro passo do ramo
aprovado, e o ramo **devolvido** ficava sem ele: devolver atualiza um contrato
que está em **`'em_analise'`** — não-rascunho — e o gatilho de §4.8 recusaria a
instrução com **`42501`**. Ou seja, **metade do microprocesso `6.2` não
funcionava**: aprovar passava, devolver morria. O ramo negativo é *tão registro
quanto o positivo* (é o que esta mesma seção diz para justificar uma função só),
e ligar o motor é condição dos **dois**.

⚠️ **E a regra geral que sai daqui, para as outras cinco RPCs:** o motor liga-se
**uma vez, no começo do efeito**, nunca por ramo. Toda RPC desta fase que
escreva em `contratos` sob qualquer condição liga a GUC antes de decidir **o
quê** vai escrever. Custa nada quando o ramo não escreve — a GUC é local à
transação (§4.8, item 3) e morre no `commit`.

**No ramo aprovado**, e nesta ordem:

1. `numero := coalesce(max(numero), 0) + 1` **por espaço**, e o `insert` corre
   sob `uq_contratos_numero`. ⚠️ **Colisão concorrente devolve `23505` e o app
   RETENTA** — molde e advertência literais de `pedidos.numero`
   (`0054:133-135`). O comentário da coluna diz isso, para o próximo leitor não
   "consertar" a corrida com um `lock table`;
2. `status = 'aprovado'`, `aprovado_por = auth.uid()`, `aprovado_em = now()`,
   `parecer = p_parecer`, `analisado_por`, `analisado_em`.

**No ramo devolvido:** `status = 'rascunho'`, `parecer`, `analisado_por/em` — e
**`numero` continua nulo**. Um contrato devolvido que já tivesse número deixaria
buraco na sequência, que é a primeira coisa que um auditor pergunta.

⚠️ **Não há segregação de funções**: quem tem `gerir_contratos` **redige e
aprova**. Assumido (§14 item 2), dívida 142. O conserto é um segundo verbo — e
um segundo verbo é **outro par de migrations**, pelo `55P04`. A tela mostra
*"redigido por X · aprovado por Y"* justamente para que a ausência do controle
seja **visível**, que é o que a fase 2 de Vendas fez com o teto de desconto
(controle detectivo, não preventivo).

### 6.3 O que "assinatura eletrônica" significa AQUI (D2)

🔴 **O dono NÃO contratou provedor de assinatura eletrônica, e esta fase não
inventa um.** Não há Clicksign, D4Sign, DocuSign, Autentique nem ICP-Brasil.
O que existe é **registro de assinatura**: quem, quando, por qual via, com o
documento anexado e a trilha de quem registrou.

**O que isso NÃO dá, dito antes de qualquer coisa** (é a dívida 144, e ela é a
mais importante desta fase):

- **não há prova de integridade** — nada garante que o PDF anexado é o mesmo que
  foi assinado, porque não há hash nem carimbo de tempo;
- **não há prova de autoria** — o nome do signatário é **texto digitado por
  quem registrou**;
- **não há prova de não-repúdio** — o cliente pode negar, e o sistema não tem o
  que opor;
- **não vale como assinatura eletrônica qualificada** para nada que a exija.

**O que ele dá, e é o que a empresa não tem hoje:** saber **quais** contratos
estão assinados, **por quem**, **desde quando**, e **onde está o papel** — que é
a diferença entre um contrato vigente e um e-mail perdido.

**O que mudaria quando o provedor de verdade chegar** (a fase própria, dívida
144), para o desenho de hoje não atrapalhar:

| Peça de hoje | O que acontece com ela |
|---|---|
| `contrato_assinaturas` | **Fica**, e ganha colunas: `provedor`, `documento_externo_id`, `hash`, `status_provedor` |
| `via` | Ganha o valor `'provedor'` — é um `check`, não enum: uma migration, sem `55P04` (§4.2) |
| `registrar_assinatura_de_contrato` | **Continua sendo a porta** — o webhook do provedor chamaria a mesma função por um caminho de serviço |
| `arquivo_path` | **Fica**: o provedor devolve um PDF, e ele vai para o mesmo bucket |
| A transição `aprovado → vigente` | **Não muda** — ela já é consequência de "as duas partes assinaram", venha isso de onde vier |

**É por isso que este desenho não é desperdício:** ele é a metade do problema
que **não** depende de provedor nenhum.

### 6.4 `registrar_assinatura_de_contrato` — a mecânica

**Guarda 5:** `if v_contrato.status not in ('aprovado','vigente') then 42501`.
Assinar rascunho não existe; assinar encerrado, menos ainda. `'vigente'` entra
porque a **segunda** parte assina depois de o status já ter mudado? **Não** — o
status só muda quando as duas existem. `'vigente'` entra para o caso de
**correção** (re-registrar a assinatura da mesma parte com a via certa), que o
`on conflict` abaixo resolve.

```
insert into public.contrato_assinaturas
  (espaco_id, contrato_id, parte, nome_signatario, via, assinado_em,
   arquivo_path, observacao, registrado_por)
values (...)
on conflict (espaco_id, contrato_id, parte) do update set
  nome_signatario = excluded.nome_signatario,
  via             = excluded.via,
  assinado_em     = excluded.assinado_em,
  arquivo_path    = coalesce(excluded.arquivo_path, contrato_assinaturas.arquivo_path),
  observacao      = excluded.observacao,
  registrado_por  = excluded.registrado_por,
  registrado_em   = now();
```

⚠️ **`do update` aqui, e `do nothing` na apuração de comissão da fase
anterior** — a divergência é deliberada. Lá, a segunda chamada tentaria
reescrever **um valor devido**, e o valor certo é o do primeiro instante. Aqui,
a segunda chamada é **a correção de um registro digitado à mão**, e recusá-la
deixaria o erro de digitação preso para sempre numa tabela sem policy de
`update`. **O `coalesce` do `arquivo_path` é a exceção dentro da exceção:** uma
correção que não reenvia o arquivo **não pode apagar** o arquivo que já estava
lá.

**Depois do insert, a transição:**

```
if (select count(*) from public.contrato_assinaturas
     where espaco_id = v_espaco and contrato_id = p_contrato) = 2
   and v_contrato.status = 'aprovado' then
  perform pg_catalog.set_config('contratos.motor', 'on', true);
  update public.contratos
     set status = 'vigente', vigente_desde = greatest(data_inicio, current_date)
   where id = p_contrato;
end if;
return (select status::text from public.contratos where id = p_contrato);
```

⚠️ **`greatest(data_inicio, current_date)`, e não `current_date` puro:** um
contrato com início em 01/10 assinado em 20/09 **passa a vigorar em 01/10**, não
em 20/09. Gravar a data de hoje faria a régua de cobrança começar um mês antes
do combinado — e ninguém perceberia até a primeira fatura.

🔴 **E é `vigente_desde` — não `status` — que responde "desde quando".** A
redação anterior prometia isso no comentário acima e **entregava o contrário na
tela**: `status` vira `'vigente'` no ato da segunda assinatura, e todo o recorte
de §7.1 (**"vencido"**, **"a vencer"**) e o filtro "em andamento" (§9.3) leem
`status`. O contrato assinado em 20/09 para começar em 01/10 aparecia como
**vigente hoje** — a promessa do comentário e o que o usuário via divergiam por
onze dias.

**A escolha: o estado derivado, e NÃO um valor novo no enum.** O enum ganharia
`'a_iniciar'` de graça (ele nasce nesta mesma migration, sem `55P04`), e ainda
assim a resposta é não: **quem faria a transição `a_iniciar → vigente` no dia
01/10?** Não há agendador neste projeto — nenhum cron, nenhuma Edge Function
periódica (§7.1) — e um contrato ficaria `'a_iniciar'` **para sempre**, até
alguém clicar em algo. Seria a mesma armadilha de `metas.status`
(`CLAUDE.md`): estado materializado sem quem o reconcilie. O derivado, ao
contrário, muda sozinho quando o calendário vira.

**Como fica, concretamente:**

- `status` continua `'vigente'` no ato da segunda assinatura, e `vigente_desde`
  guarda **quando** — as duas colunas dizem coisas diferentes, e é isso que se
  espera delas;
- `situacaoDoContrato` (§11.1) ganha **`'a_iniciar'`**, derivado de
  `status = 'vigente' and vigente_desde > hoje`, com o selo **"inicia em
  DD/MM"** na lista e na ficha;
- **"vencido"** e **"a vencer"** ganham a mesma perna (`vigente_desde <= hoje`),
  senão um contrato que ainda nem começou apareceria "a vencer";
- o recorte **"em andamento"** (§9.3) **não muda** — quem vai começar está em
  andamento, e é justamente o que precisa aparecer.

⚠️ **O custo, dito por extenso:** `status = 'vigente'` deixa de ser lido
literalmente. **Todo** consumidor — inclusive a fase de **Faturamento**, que vai
ler daqui (§8.5) — tem de olhar `vigente_desde` antes de tratar o contrato como
ativo hoje; um `where status = 'vigente'` cru numa fase futura fatura um
contrato que ainda não começou. Fica no `comment on column` de `vigente_desde` e
na **dívida 169**.

### 6.5 O documento assinado — e o gate do Storage

**Bucket `contratos`, privado**, com as três policies de `storage.objects` no
molde exato do bucket `notas` (aplicado em produção em 25/08, `ROADMAP:962`) —
caminho `<espaco_id>/<contrato_id>/<arquivo-sanitizado>`.

🔴 **Isto é um GATE DO DONO, separado da migration.** Bucket e policies de
Storage **não** vão no arquivo de migration deste repo (o `notas` também não
foi): é SQL aplicado à parte, com autorização explícita na conversa. **Dívida
143.**

**Enquanto o gate não abrir:** `arquivo_path` fica nulo, a ficha mostra
*"documento não anexado"* e o campo de upload **não aparece** — nunca um botão
que devolve erro. É a mesma disciplina de `ehTabelaAusente` aplicada ao Storage.

**A ordem das duas operações, e a compensação:** o upload acontece **antes** da
RPC (o cliente precisa do caminho para passar em `p_arquivo`). Se a RPC falhar,
o serviço **remove o objeto** — molde literal de `services/anexos.ts:57-69`,
inclusive o `.catch(() => {})` na limpeza, *"para não deixar um objeto órfão no
bucket, sem NENHUMA linha apontando para ele"*.

---

## 7. `6.4` Vigência e SLA · `6.5` Reajuste e aditivos

### 7.1 O que é gravado e o que é derivado

| Coisa | Onde vive | Por quê |
|---|---|---|
| Início, fim, renovação automática, dias de aviso, SLA | **colunas** (§4.3) | São o combinado |
| **"a iniciar"** | **derivado**: `status = 'vigente' and vigente_desde > hoje` | Contrato assinado hoje para começar em 01/10 **não** está em vigor hoje (§6.4). Um sétimo valor no enum exigiria alguém para virar a chave em 01/10 — e **não há agendador** |
| **"vencido"** | **derivado**: `status = 'vigente' and vigente_desde <= hoje and data_fim < hoje` | Vencer é consequência do calendário. Materializar exigiria um gatilho que ninguém dispara |
| **"a vencer"** | **derivado**: `status = 'vigente' and vigente_desde <= hoje and data_fim between hoje and hoje + aviso_dias` | O D-90 do `9.3` do mapa. A perna de `vigente_desde` impede que um contrato que ainda não começou apareça "a vencer" |
| **"encerrado"** | **coluna `status`** | §4.2 — rescisão é decisão, não data |

🔴 **Não há agendador neste projeto.** Nenhum cron, nenhuma Edge Function
periódica, nenhum `pg_cron`. **Consequência dita por extenso, para o dono não
esperar por algo que não vem:** o aviso D-90 aparece **quando alguém abre a
aba** e nada é enviado por e-mail; e **nada encerra contrato sozinho no
vencimento** — um contrato vencido fica `vigente` com o selo "vencido" até uma
pessoa encerrá-lo. **Dívidas 145 e 146.**

⚠️ **`renovacao_automatica` é um booleano que HOJE não renova nada.** Ele é
registro do combinado (e insumo do `9.4`, diagnóstico de renovação, que é setor
9). Um booleano que promete comportamento e não entrega é a mesma espécie de
mentira que `permissoes.spec.ts` existe para barrar — por isso ele aparece na
tela como **texto informativo na ficha**, nunca como uma ação. Dívida 163.

⚠️ **`sla_horas` é registrado e não medido.** Quem vai medir é o setor `8`
(`8.2` classificação e SLA), que não existe. Idem: informativo.

### 7.2 O reajuste (`6.5`) — e por que o cálculo mora só no banco

**Guarda 5 (a que difere entre as RPCs, §4.9):**
`if v_contrato.status <> 'vigente' then 42501`, com a mensagem *"só um contrato
vigente pode receber aditivo"*.

🔴 **Isto precisou ser DECIDIDO, e a redação anterior não decidia** — §4.9 dizia
"o status exigido por esta RPC" e esta seção nunca dizia qual. Três
implementações incompatíveis cabiam na omissão, e cada uma daria um sistema
diferente: (a) só `'vigente'`; (b) `'aprovado'` **e** `'vigente'`; (c) qualquer
status que não fosse `'encerrado'`/`'cancelado'` — que deixaria **aditar um
rascunho**, isto é, registrar "o valor mudou de X para Y" num compromisso que
ninguém assumiu ainda.

**É (a), e o motivo é o significado da palavra.** Aditivo é **alteração de
contrato em vigor**: ele existe para dizer que o combinado **mudou depois de
valer**. Enquanto o contrato é rascunho, mudar o valor é **editar** (a policy de
`update` permite, §4.10) e não aditar; enquanto está `em_analise` ou
`'aprovado'`, o texto ainda não vigora e "o valor anterior" que o aditivo
materializa (§4.6) seria um valor que **nunca cobrou nada**. Um aditivo assim
poluiria a numeração por contrato e o relatório de reajustes com alterações que
não são história.

⚠️ **O que isso custa, dito por extenso:** um contrato **`'aprovado'` e ainda não
assinado** com o valor errado fica **sem caminho de conserto** — o cliente não
alcança a linha (o `USING` da policy exige `rascunho`), nenhuma RPC volta de
`'aprovado'` para `'rascunho'`, e o aditivo agora o recusa. O único caminho é
`encerrar_contrato` (que o deixa `'cancelado'`, §9.1) e redigir outro —
🔴 **e esse caminho é um BOTÃO**, "Cancelar contrato", na seção 5 da ficha
(§10.3): sem ele a frase acima seria uma saída que só existe por `curl`. É
aceitável porque a janela é curta — entre aprovar e assinar — e porque a
alternativa (b) compraria esse conserto ao preço de aditivos sobre contratos que
nunca vigoraram. **Dívida 168**, e ela nomeia o conserto certo para uma fase
futura: uma transição `aprovado → rascunho` com parecer, e não um aditivo.

`registrar_aditivo_de_contrato` com `p_tipo = 'reajuste'`:

```
valor_anterior := v_contrato.valor_periodo
valor_novo     := coalesce(p_valor_novo,
                           round(v_contrato.valor_periodo * (1 + p_percentual / 100), 2))
```

🔴 **A TELA NÃO CALCULA ISSO.** O diálogo mostra *"valor atual R$ 5.000,00 ·
reajuste de 8% · o valor novo é calculado no servidor"* e só exibe o resultado
**depois** de gravar.

**Isso custa uma prévia, e é deliberado.** A dívida 103 (`ROADMAP:2517`) registra
que a regra de rateio existe em **dois idiomas** e chama isso de *"um centavo
esperando meses"*; a fase 2 de Vendas aceitou a duplicação **só porque a prévia
ao vivo do diálogo precisava dela antes de existir servidor**. Aqui **não há
prévia obrigatória**: o reajuste é uma operação rara, feita uma vez por ano, com
confirmação. **Sem a necessidade, não há a duplicação — e não há um segundo
teste para prendê-la.** Dívida 150 registra o custo de UX.

**O que o aditivo aplica no contrato**, sob a GUC:

| `tipo` | O que muda em `contratos` |
|---|---|
| `'reajuste'` | `valor_periodo` e, se vier, `indice_reajuste` |
| `'valor'` | `valor_periodo` |
| `'prazo'` | `data_fim` |
| `'escopo'` | 🔴 **NADA. Nem `objeto`.** O texto vive só em `contrato_aditivos.observacao` — ver a decisão abaixo |

🔴 **A decisão que a redação anterior não tomava, e o estrago que ela permitia.**
A linha dizia *"nada — só `objeto`, se `p_observacao` vier"*, e essas duas
metades se contradizem: ou muda nada, ou muda `objeto`. Três implementações
cabiam na frase — **substituir** `objeto` pela observação, **concatenar** a
observação ao fim de `objeto`, ou **não tocar** em `objeto` — e a primeira delas
**apaga o objeto legal do contrato assinado** e o troca por uma nota pontual do
tipo *"incluir o módulo de relatórios"*. Nada neste banco versiona `objeto`: não
há `atualizado_em` na tabela (§4.3, dívida 157), não há trilha de edição
(dívida 159) e o gatilho de §4.8 autoriza a escrita porque ela vem de dentro de
uma RPC. **O texto original não voltaria de lugar nenhum.**

**É a terceira: `objeto` fica INTACTO.** O motivo é o que a palavra "aditivo"
significa (o mesmo argumento da guarda 5, acima): o aditivo é um **documento que
soma** ao contrato, não uma correção do contrato. O objeto vigente hoje é *"o
objeto original mais os aditivos de escopo"* — e isso é uma **leitura**, não uma
coluna. Concatenar foi descartado pelo motivo oposto ao de substituir, e é o
descarte menos óbvio dos dois: `objeto` viraria um blocão crescente em que,
depois do terceiro aditivo, **ninguém separa mais** qual frase veio do contrato
e qual veio de qual aditivo — a informação de *quando* cada alteração entrou
(que é `vigencia_a_partir_de`, §4.6) ficaria fora do texto, e o registro deixaria
de responder a pergunta que um contrato de escopo alterado sempre gera: *"isso
já valia em março?"*.

**Onde o escopo de hoje aparece, então:** na ficha (§10.3, seção 1), que mostra
`objeto` **mais** a lista dos aditivos de `'escopo'` com data e observação, sob
o rótulo *"objeto original + N alterações de escopo"*. ⚠️ **O preço:** quem
consultar `contratos.objeto` direto no SQL lê o texto **original**, não o escopo
vigente — e nenhuma coluna guarda o vigente. **Dívida 174.**

⚠️ **E por isso `p_observacao` passa a ser OBRIGATÓRIA neste tipo** — guarda 6
de `registrar_aditivo_de_contrato`: `if p_tipo = 'escopo' and
coalesce(btrim(p_observacao), '') = '' then 22023`, com a mensagem *"um aditivo
de escopo precisa dizer o que mudou"*. Sem `objeto` para escrever e sem
observação, um aditivo de escopo seria uma linha que **não registra nada** —
consome um `numero` da sequência do contrato para não dizer coisa alguma.

**`numero` do aditivo:** `coalesce(max(numero), 0) + 1` **por contrato**, sob
`uq_aditivo_numero_por_contrato`. Mesma corrida e mesma resposta do número do
contrato (`23505`, o app retenta).

🔴 **O aditivo NÃO regenera o plano de cobrança**, e isto precisa estar escrito
nos dois lugares (aqui e na tela). Um reajuste em janeiro muda
`contratos.valor_periodo`; as cobranças **já geradas** guardam o **snapshot** do
valor antigo (§4.7) e **continuam iguais** — que é o comportamento certo para as
que já venceram e o **errado** para as futuras. **Quem resolve é a pessoa**,
rodando "Gerar plano" de novo (§8.3), e a tela avisa: *"há N cobranças futuras
com o valor anterior"*. **Dívida 149.** Automatizar é uma fase — e uma fase que
precisa decidir o que fazer com competência já faturada, coisa que só o setor 10
saberá responder.

---

## 8. `6.6` O plano de cobrança — e a cadeia `pedido → contrato → fatura`

### 8.1 O que o plano é, e o que ele não é

**É:** a lista do que **está previsto** cobrar — competência, vencimento e valor.
**Não é:** fatura, título a receber, nota fiscal nem lançamento em `transacoes`.

🔴 **Esta fase NÃO escreve uma linha em `transacoes`.** Quem transforma cobrança
prevista em conta a receber é o setor **10** (`10.4` emissão da fatura), que é a
**próxima fila**. Se esta fase lançasse em `transacoes`, ela: (a) duplicaria a
receita dos contratos vindos de pedido, cujas parcelas **já viraram** contas a
receber na aprovação (`0054`); (b) teria de conhecer a guarda 9a e o
`trg_preencher_setor` (dívida 125); e (c) tomaria do setor 10 a decisão que é
dele — quando o evento de faturamento acontece (`10.1`).

### 8.2 `gerar_plano_de_cobranca` — a regra, inteira

```
GUARDAS 1-4: as comuns (§4.9).
GUARDA 5 -- status in ('aprovado','vigente'). Rascunho nao tem plano.
GUARDA 6 -- periodicidade <> 'unica', senao 22023 com a mensagem
            "contrato de cobranca unica nao tem plano de recorrencia".
            🔴 E a guarda que impede a DUPLA CONTAGEM do §8.4.
GUARDA 7 -- p_primeira_competencia >= date_trunc('month', data_inicio)::date,
            senao 22023. 🔴 E `date_trunc`, NAO `data_inicio` puro -- ver a
            nota abaixo.
GUARDA 8 -- extract(day from p_primeira_competencia) = 1, senao 22023 com a
            mensagem "a competencia e um mes: use o dia 1". Sem ela, o dia
            errado so aparece como 23514 do check da tabela, no meio do laco,
            depois de a funcao ja ter cancelado o plano antigo (passo 1).

1. CANCELA o que sera refeito -- nunca apaga (D3):
     update contrato_cobrancas set cancelada_em = now()
      where contrato_id = p_contrato and cancelada_em is null
        and competencia >= p_primeira_competencia;
2. O PASSO, por periodicidade -- `case` COM `else raise`:
     mensal = 1 mes, trimestral = 3, semestral = 6, anual = 12.
     Sem o `else`, um valor novo no check viraria NULL silencioso e o laco
     nao terminaria nunca.
3. O FIM -- E UMA COMPETENCIA, e o criterio de parada e `<=` contra ela:
     v_fim := case when data_fim is not null
                   then date_trunc('month', data_fim)::date          -- o MES do fim
                   else (p_primeira_competencia + interval '11 months')::date
              end;
   ... while v_competencia <= v_fim and v_geradas < 120 loop
   🔴 ONZE meses, e nao doze -- a primeira competencia JA E a primeira das
   doze. Ver a nota abaixo.
4. O TETO: 120 linhas por geracao (dez anos de mensal). Alcancado o teto, o
   laco para e a funcao devolve 120 -- a tela diz ate que competencia foi.
   Divida 148.
5. Para cada competencia:
     competencia := date_trunc('month', <data corrente>)
     vencimento  := competencia + (dia_vencimento - 1) dias, no MES SEGUINTE
                    quando o combinado e "vencimento no mes seguinte"? NAO --
                    ver a decisao abaixo.
     valor       := v_contrato.valor_periodo        -- SNAPSHOT (§4.7)
     numero      := coalesce(max(numero),0) + 1     -- por contrato, continua
6. Devolve a contagem.
```

🔴 **A nota que o passo 3 exige: 12 ou 13 cobranças?** A redação anterior dizia
*"DOZE MESES a partir da primeira competência"* e **não dizia se a parada era
`<` ou `<=`** — e as duas leituras dão sistemas diferentes. `+ 12 months` a
partir de `01/01` é `01/01` do ano seguinte; com o `while v <= v_fim` que
qualquer implementador escreve primeiro, o laço emite **treze** linhas —
janeiro a janeiro. E o caso 8 de §11.2 afirma **doze**. **A spec continha as
duas respostas ao mesmo tempo**, e a divergência não daria erro nenhum: daria
uma décima terceira mensalidade cobrada de um contrato de um ano, descoberta
pelo cliente.

**O critério, sem ambiguidade possível:** `v_fim` é uma **competência** — dia 1
de um mês —, a comparação é **`<=`**, e o horizonte da vigência indeterminada é
**`+ 11 months`**, porque `p_primeira_competencia` **já é a primeira das doze**.
De `01/01`: `v_fim = 01/12`, o laço emite `01/01 … 01/12` = **12**. Com
`data_fim`, `v_fim = date_trunc('month', data_fim)` — `data_fim = 31/12` dá o
mesmo `01/12`, e as duas pernas convergem no mesmo número pelo mesmo caminho.

⚠️ **Os dois lados da comparação têm de ser a MESMA coisa, e é isso que fecha o
buraco:** competência contra competência, nunca competência contra `data_fim`.
Comparar `v_competencia <= data_fim` funciona por acidente quando o mês fecha
dia 31 e falha em fevereiro — `01/02 <= 28/02` passa, mas um contrato terminando
em `15/02` perderia a competência de fevereiro sem ninguém decidir isso.
`date_trunc` responde a pergunta certa: *"o mês do fim entra no plano?"* Sim,
sempre — a competência é o mês inteiro (§8.2, a mesma doutrina da guarda 7).

⚠️ **E vale para as quatro periodicidades**, sem caso especial: trimestral a
partir de `01/01` com `v_fim = 01/12` dá `01/01, 01/04, 01/07, 01/10` = **4**;
anual dá **1**. O horizonte é *um ano*, e quantas cobranças cabem num ano é a
periodicidade que responde.

🔴 **A nota que a guarda 7 exige: as duas regras não podiam se excluir, e na
redação anterior elas se excluíam.** A guarda dizia
`p_primeira_competencia >= data_inicio` e o `check` da tabela (§4.7) exige
`extract(day from competencia) = 1`. Num contrato que começa **dia 10**, o mês
de início ficava **sem competência possível**: o dia 1 daquele mês é *menor* que
`data_inicio` e a guarda o recusava; o dia 10 é maior e o `check` o recusava.
O resultado não era um erro visível — era **o primeiro mês de todo contrato que
não começa dia 1 sumindo do plano**, e a diferença só apareceria na conciliação
de Faturamento, meses depois.

**A escolha, e o que ela custa.** Compara-se com o **mês** de `data_inicio`
(`date_trunc`), porque `competencia` **é um rótulo de mês**, não a data do
serviço — a NFS-e do `11.4` descreve *"setembro"*, não *"10 a 30 de setembro"*.
Descartado: afrouxar o `check` para aceitar qualquer dia, o que faria a mesma
mensalidade ser gravada como `01/09` num contrato e `10/09` noutro e destruiria
todo agrupamento por competência — o `check` é o que torna a coluna comparável
entre contratos.

⚠️ **O preço, dito por extenso:** a **primeira** cobrança pode vencer **antes**
de `data_inicio` — contrato que começa em 20/09 com `dia_vencimento = 10` gera a
competência `01/09` vencendo em `10/09`, dez dias antes de o serviço existir.
Isso é **combinado legítimo** em parte dos contratos (mensalidade antecipada) e
erro de operação noutra parte, e o sistema não tem como distinguir. Por isso: o
diálogo de geração **propõe** `date_trunc('month', data_inicio)` como primeira
competência, mas **avisa** quando o vencimento resultante é anterior a
`data_inicio` — *"a primeira cobrança vence em 10/09, antes do início da
vigência"* — e deixa a pessoa escolher o mês seguinte com um clique.
**Dívida 167.**

**A decisão do vencimento, que precisa ser uma só:** `vencimento :=
competencia + (dia_vencimento - 1)`. Ou seja, **a mensalidade de setembro vence
em setembro**, no dia combinado. O arranjo "competência de setembro vencendo em
outubro" existe no mundo e **não** está nesta fase — ele exigiria uma coluna
`meses_de_defasagem` que ninguém pediu, e é adivinhação. Fica dito aqui e na
tela: *"vencimento no dia N do mês da competência"*.

⚠️ **`numero` das cobranças CONTINUA de onde parou** (não reinicia a cada
geração), e as canceladas **mantêm o seu**. É o que faz o histórico ser legível:
"a cobrança 7 foi cancelada e a 13 é a que a substituiu".

### 8.3 Idempotência e regeneração

Rodar duas vezes seguidas com a mesma `p_primeira_competencia`: a primeira gera
N, a segunda **cancela as N** e gera **N novas**. O resultado visível é o mesmo;
o histórico registra as duas rodadas. ⚠️ **Isso não é um noop** — e a tela diz,
antes de confirmar: *"isto vai substituir N cobranças previstas ainda não
faturadas"*, com o **N calculado na tela** por
`cobrancasAtingidasPor(cobrancas, p_primeira_competencia, 'regerar')` (§11.1) —
**nunca** chamando a RPC para contar, pelo mesmo motivo de §9.1: a chamada
*faria* o que a caixa está perguntando se pode fazer.

🔴 **E "ainda não faturadas" é uma promessa que esta fase NÃO consegue
cumprir**, porque `faturas` não existe: o cancelamento acerta **todas** as
futuras, faturadas ou não. **Quando o setor 10 chegar, a guarda tem de ganhar
uma perna** (`and not exists (select 1 from faturas where cobranca_id = ...)`).
**Dívida 152**, e ela está escrita no `comment on function` — é o tipo de coisa
que se descobre por prejuízo.

### 8.4 🔴 A dupla contagem — o risco central da cadeia

**O cenário, concreto:** um pedido de R$ 60.000 em 12 parcelas é aprovado.
`aprovar_pedido` cria **12 contas a receber** em `transacoes` (`0054`). Alguém
gera o contrato daquele pedido (§5.2) e, na ficha, **muda a periodicidade para
"mensal"** e gera o plano. Agora existem **12 recebíveis** e **12 cobranças
previstas** para o mesmo dinheiro. Quando Faturamento chegar, ele fatura as
doze — e a empresa cobra duas vezes.

**As três defesas, em ordem de força:**

1. **A guarda 6** recusa plano para `periodicidade = 'unica'`, que é como todo
   contrato vindo de pedido **nasce** (§5.2). Para cair no cenário acima, é
   preciso **mudar a periodicidade à mão**;
2. **A tela avisa, e o aviso é específico:** na ficha de um contrato com
   `pedido_id` não nulo, ao trocar a periodicidade para recorrente, aparece
   *"este contrato veio do pedido #N, que já gerou 12 contas a receber (a
   primeira em 10/10, a última em 10/09). Gerar plano de cobrança aqui pode
   cobrar o mesmo valor duas vezes."* — com os números lidos de
   `pedido_parcelas`, não inventados;

   🔴 **E o aviso repete no momento de GERAR O PLANO, não só ao trocar o
   campo.** Trocar a periodicidade é reversível e pode acontecer minutos (ou
   dias) antes; **gerar o plano é o ato que cria as cobranças**. Avisar só na
   troca deixa o caminho aberto para quem mudou o campo ontem, fechou a tela e
   voltou hoje — que é exatamente o operador distraído que a defesa 2 existe
   para pegar. **O aviso vive no `ConfirmDialog` da geração**, com os mesmos
   números de `pedido_parcelas`, e o botão continua habilitado (defesa 3).
   Conferido pelo orquestrador em 04/09 ao revisar o risco de dinheiro desta
   spec — a redação anterior prendia o aviso ao `onChange` do campo;
3. **O banco NÃO bloqueia.** E isso é escolha, na mesma doutrina da D2 da fase
   anterior (*a política registra, não recusa*): existe o caso legítimo — um
   pedido de implantação **mais** um contrato de manutenção mensal vendidos
   juntos — e bloquear travaria uma venda real para evitar um erro de operação.

**Dívida 151**, e ela é a primeira que eu levaria ao dono depois da 142.

### 8.5 A junta com Faturamento, deixada pronta

| O que Faturamento vai precisar | O que esta fase deixa |
|---|---|
| A qual contrato a fatura pertence | `uq_contratos_espaco_id` — **alvo de FK composta**, criado (§4.4) |
| A **qual cobrança** ela corresponde (o antídoto do faturamento em duplicidade) | `uq_contrato_cobrancas_espaco_id` — alvo criado, **sem uso hoje** (§4.7, dívida 152) |
| O que cobrar, de quem, quando, quanto | `contrato_cobrancas` + `contratos.cliente_id` |
| A competência para a NFS-e (`11.4`) | `contrato_cobrancas.competencia` |
| O endereço e o documento do cliente | `clientes` + `cliente_documentos`, entregues pela `0055` |
| ⚠️ O que **falta** | O **código IBGE do município** (dívida 129, ainda aberta) e a regra de retenção (`11.3`) |

---

## 9. `6.7` Encerramento — e o histórico que nunca some (D3)

### 9.1 `encerrar_contrato`

```sql
create or replace function public.encerrar_contrato(
  p_contrato uuid, p_motivo text, p_data date, p_obrigacoes text)
returns integer ...
```

**Guarda 5:** `if v_contrato.status in ('encerrado','cancelado') then 42501` —
com a mensagem *"este contrato já foi encerrado"*. ⚠️ **É `in (...)`, e não
`= 'encerrado'`**: escrita da outra forma, um contrato **cancelado** poderia ser
"encerrado" por cima, e o histórico ganharia um segundo desfecho para o mesmo
compromisso.

🔴 **Antes das guardas 6 e 7, UM predicado — e ele NÃO é o `status`.** Calculado
uma vez, logo depois da guarda 5, porque **as duas guardas seguintes e o efeito
dependem dele**:

```
v_ja_vigorou := (v_contrato.status = 'vigente'
                 and v_contrato.vigente_desde <= current_date)
```

⚠️ **É `vigente_desde`, e a dívida 169 é exatamente o motivo.** `status =
'vigente'` **não quer dizer "em vigor hoje"** (§6.4): um contrato assinado em
20/09 para começar em 01/10 fica `'vigente'` no ato da segunda assinatura, com
`vigente_desde` onze dias à frente. Ler só o `status` faria esse contrato — que
não cobrou nada, não prestou nada e não vigorou um dia — ser gravado como
**`'encerrado'`**, e o relatório de rescisões contaria como contrato perdido em
operação o que foi desistência antes da largada. `encerrar_contrato` é mais um
consumidor da advertência da 169, e é o primeiro a pagá-la por escrito.

**Guarda 6 — o motivo é obrigatório e fechado:**
`if p_motivo not in ('vencimento','rescisao','distrato') then 22023`.
**E uma segunda perna:** `if p_motivo = 'vencimento' and not v_ja_vigorou then
22023`, com a mensagem *"um contrato que nunca vigorou não pode encerrar por
vencimento"*. Um compromisso que não começou não tem prazo para vencer, e deixar
o motivo passar faria o relatório de encerramentos contar como "vencimento" o
que foi desistência — e é a mesma mentira de carteira que o parágrafo acima
descreve, entrando por outra coluna.

**Guarda 7 — a data, e ela tem DUAS pernas, porque as duas saídas medem coisas
diferentes:**

```
if v_ja_vigorou then
    -- ENCERRAMENTO: o piso e o inicio REAL da vigencia, nao `data_inicio`.
    if p_data < v_contrato.vigente_desde then 22023
    -- Pode ser FUTURA (encerramento programado e comum) e pode ser anterior a
    -- `data_fim` (e exatamente o que rescisao significa). Sem teto.
else
    -- CANCELAMENTO PRE-VIGENCIA: `data_inicio` aqui e PLANO, nao fato.
    if p_data < v_contrato.criado_em::date then 22023
    if p_data > current_date              then 22023
end if;
```

🔴 **Por que a redação anterior — `p_data` não pode ser anterior a `data_inicio`
— estava errada, e por que ela foi CRIADA pelo conserto anterior.** A rodada de
04/09 abriu o caminho do cancelamento pré-vigência (§4.3: o `check` passou a
citar os dois status terminais) e **deixou a guarda da data medindo o caminho
antigo**. Um contrato que nunca vigorou tem `data_inicio` **no futuro** por
construção — é redigido dia 05 para começar dia 01 do mês seguinte. O cliente
desiste dia 10, a tela chama `encerrar_contrato` com `p_data = hoje`, e a guarda
devolve **`22023`**. **É o caminho mais comum dos dois** — o cliente desistiu
antes de assinar —, e o `check` de §4.3 tinha acabado de ser consertado
justamente para ele passar. O conserto de uma restrição foi anulado por uma
guarda que ninguém releu.

⚠️ **E a saída errada, dita por extenso para ninguém a tomar:** gravar
`p_data = data_inicio` (a data futura) para satisfazer a guarda escreveria em
`encerrado_em` um dia em que **nada aconteceu**, e o histórico da D3 passaria a
mentir a data do único fato que ele existe para guardar. `encerrado_em` é
`date`, não tem gatilho e ninguém o corrige depois.

**Por que o piso de cada perna é o que é.** No encerramento, `vigente_desde` é o
dia em que o compromisso começou a correr — encerrar antes dele é encerrar algo
que não estava em curso. No cancelamento, o piso é `criado_em`: **não se desiste
do que ainda não existia**. E o **teto de hoje**, que só a segunda perna tem, é
deliberado: encerramento programado faz sentido (há vigência correndo para
parar numa data), **cancelamento programado não faz nenhum** — não há nada em
curso para interromper depois, e uma data futura em `encerrado_em` seria
exatamente a mentira do parágrafo acima. Quem combinou a desistência para a
semana que vem registra na semana que vem. **Dívida 173.**

**O efeito, em duas instruções sob a GUC:**

1. `status = 'encerrado'` **se `v_ja_vigorou`**; **`'cancelado'`** caso
   contrário. 🔴 **A distinção importa e é do domínio:** um compromisso
   que nunca vigorou não foi *encerrado* — ele foi *cancelado*, e chamar os dois
   pelo mesmo nome faria o relatório de rescisões mentir sobre a saúde da
   carteira. Mais `encerrado_em`, `motivo_encerramento`,
   `obrigacoes_sobreviventes`, `encerrado_por`;
2. o cancelamento das cobranças **futuras** (`vencimento > p_data`,
   `cancelada_em is null`) — **marcadas, nunca apagadas** (§4.7). A função
   devolve **quantas** foram, e o toast de sucesso mostra esse número.

⚠️ **E o número que a confirmação mostra ANTES do clique não vem daqui.** *"5
cobranças previstas serão canceladas"* é calculado na tela por
`cobrancasAtingidasPor` (§11.1), sobre a lista que a ficha já carregou. 🔴 **Não
existe RPC de prévia, e chamar `encerrar_contrato` para contar é o erro que esta
frase existe para impedir** — ela **encerra o contrato** e só depois devolve o
número: quem a usasse para preencher o diálogo teria encerrado o contrato antes
de o usuário confirmar. O retorno `integer` serve para **conferir depois**, não
para perguntar antes.

### 9.2 As obrigações que sobrevivem — por que texto livre

`obrigacoes_sobreviventes` é `text`, e a tela oferece **três sugestões
clicáveis** que preenchem o campo (confidencialidade, garantia,
não-aliciamento), sem restringi-lo.

**Por que não uma tabela de cláusulas, nem um enum:** as obrigações que
sobrevivem estão **na cláusula do contrato**, com prazo próprio ("sigilo por 5
anos após o término"), e reduzi-las a uma lista fixa perderia o prazo — que é
justamente a informação que alguém vai procurar em 2029. **A literatura de CLM é
unânime em que obrigações sobrevivem ao contrato**, e o valor prático de
registrar isso é: quando o contrato encerrado for aberto três anos depois, a
resposta está no mesmo lugar do motivo.

⚠️ **Ninguém é lembrado dessas obrigações** — não há agendador (§7.1). O campo é
memória, não alerta.

### 9.3 O histórico, e o recorte (D3)

**A lista nasce em "em andamento" e tem um seletor para "encerrados". Um lugar
só, dois recortes** — a decisão do dono, literal.

| Recorte | O que entra |
|---|---|
| **Em andamento** (padrão) | `status in ('rascunho','em_analise','aprovado','vigente')` |
| **Encerrados** | `status in ('encerrado','cancelado')` |
| **Todos** | tudo |

⚠️ **"Em andamento" inclui rascunho**, e isso é escolha: um rascunho parado há
duas semanas é justamente o que precisa aparecer. Assumido (§14 item 10).

**O que garante que nunca some**, mecanicamente, e não por promessa:

- **nenhum caminho da aplicação apaga contrato encerrado** — nem contrato que
  **alguém já analisou**: a policy de `delete` exige `status = 'rascunho'`
  **e `analisado_em is null`** (§4.10). A segunda perna é o que impede o autor
  de apagar a própria reprovação — 🔴 **e o que ela deixa sem saída, o botão
  "Cancelar contrato" resolve** (§10.3, seção 5): a linha vira `'cancelado'`,
  com motivo e data, e muda de recorte em vez de sumir. **Recortar não é
  apagar**, e é isso que faz a D3 se sustentar sem prender ninguém a uma lista
  que só cresce;
- **`fk_contrato_cliente` é `restrict`**: apagar um cliente com histórico
  contratual devolve `23001` — a tela traduz para *"este cliente tem contratos e
  não pode ser removido"*;
- **`fk_contrato_pedido` é `set null`**: apagar o pedido degrada o contrato para
  avulso, **nunca** o apaga;
- **o único `cascade` é o de `espacos`** — apagar a empresa leva tudo, como em
  toda tabela deste repo.

**Retenção:** vigência + **10 anos** é a prática, e o fundamento é a prescrição
geral do Código Civil (art. 205). **Nada neste sistema apaga por idade**, e nada
deveria: o custo de guardar uma linha por dez anos é irrelevante, e o custo de
não tê-la é uma discussão jurídica sem prova.

---

## 10. UI

### 10.1 A aba nova — e o preço exato dela

**Uma aba nova no `AppShellEmpresa`**, a **12ª**: `paths.empresaContratos =
'/empresa/contratos'` e `paths.previewEmpresaContratos =
'/__preview/empresa-contratos'`; item de nav no **fim do grupo `operacao`**,
depois de Vendas (`itensDeNavegacao.ts:76`), com rótulo **"Contratos"**.

🔴 **Por que aba própria e não sub-aba de Vendas.** Contrato é **setor 6**, não
5: ele nasce **sem** pedido em metade dos casos (D1), sobrevive à venda por anos
e é lido por Faturamento. Enfiá-lo como `?aba=contratos` dentro de Vendas faria
o caminho avulso — metade da D1 — morar dentro da tela do pedido.

⚠️ **E o preço é real, ao contrário da fase anterior** (que se gabava de quebrar
zero asserções): **22 asserções de contagem em 9 arquivos**, todas medidas uma a
uma:

| Arquivo | Linhas | De → para |
|---|---|---|
| `app/tests/visual-empresa/nav-retratil.spec.ts` | 40, 61, 180, 252 | 11 → **12** |
| `app/tests/visual-empresa/cadastro-pendente.spec.ts` | 171, 281 | 11 → **12** |
| `app/tests/visual-empresa/espaco-ativo-admin.spec.ts` | 243, 265 | 11 → **12** |
| `app/tests/visual-empresa/nav-gaveta.spec.ts` | 164, 275 | 11 → **12** |
| `app/tests/visual-empresa/primeira-pessoa.spec.ts` | 234, 251, 263 | 11 → **12** |
| `app/tests/visual-empresa/topbar-durante-resolucao-nav.spec.ts` | 98 | 11 → **12** |
| `app/tests/visual-empresa/nav-por-permissao.spec.ts` | 71, 103 | 10 → **11**, 11 → **12** |
| `app/tests/visual-empresa/paleta.spec.ts` | 185, 200, 222, 229 | 10 → **11**, 11 → **12** |
| `app/tests/visual/empresa-shell.spec.ts` | 47, 144 | 11 → **12** |

⚠️ **E um LIMITE DE LAÇO que nenhuma busca por `toHaveCount` acha:**
`empresa-shell.spec.ts:48` é `for (let i = 0; i < 11; i += 1)` — atualizar só a
contagem da linha 47 deixaria o **12º item sem asserção de visibilidade**, e o
teste continuaria verde. (A linha 144 usa `total` da própria contagem e o laço
dela não precisa de mudança.)

🔴 **E DUAS asserções de POSIÇÃO, que uma contagem atualizada não pega:**
`paleta.spec.ts:224` (`rotulosDaBarra[10] === 'Hierarquia'`) e `:232`
(`destinos.nth(10)`) viram **11**, porque Contratos entra **antes** de
Hierarquia. ⚠️ **`paleta.spec.ts:193` (`rotulosDaBarra[4] === 'Comercial'`) NÃO
muda** — Contratos entra depois de Vendas, no índice 6. **Conferido item a
item**, e não presumido: trocar o índice de Comercial "por simetria" deixaria o
teste verde sobre a coisa errada.

**Nada disso é regressão** — é uma contagem de contrato que existe justamente
para obrigar quem acrescenta aba a passar por aqui. Vai no plano como **tarefa
própria**, e o vermelho pré-conserto vai colado no relatório (regra 1 do
`docs/HARNESS.md:144`). **Dívida 155.**

### 10.2 `ContratosPage` — a lista, e o seletor da D3

Sem sub-abas. A página tem: um **seletor de situação** (`?situacao=andamento`
por padrão, `encerrados`, `todos`), a lista e o botão **"Novo contrato"**.

O mecanismo de `?situacao=` é o mesmo `useSearchParams` + `{ replace: true }` de
`?aba=` em `VendasPage.tsx:63-79` — **copiar aquele bloco, não inventar outro**,
e o `ehSituacao` valida os três valores como `ehAbaId` valida os três de lá.

**As colunas:**

| Coluna | Conteúdo |
|---|---|
| Nº | `#numero`, ou **"sem número"** em rascunho/análise — nunca vazio |
| Contrato | `titulo` + nome do cliente |
| Situação | selo do `status` **mais** os derivados: **"inicia em DD/MM"** (`vigente_desde` no futuro), **"vence em N dias"** (dentro de `aviso_dias`) e **"vencido"** (§7.1) |
| Vigência | `data_inicio` – `data_fim`, ou **"indeterminada"** |
| Valor | `formatBRL(valor_periodo)` + a periodicidade por extenso (*"/mês"*), `font-dado`, à direita |
| Setor | nome do setor, ou "sem setor" |

**Rótulo de rastreabilidade** (`RotuloDeMicroprocesso`, molde de
`PedidosDoEspaco.tsx:249`): `codigo="6.1"` `texto="geração de contrato"`, cor
`text-text-muted` — ⚠️ **e ela não muda**: `contraste-tokens.spec.ts` mede este
componente sobre `bg-base` exigindo 4,5:1.

**Estados**, na disciplina de `ProjetosDoEspaco.tsx:122-145`: `isPending` →
skeleton `role="status" aria-live="polite"`; `isError` **com lista vazia** →
`role="alert"` com **duas frases distintas** (área não publicada × rede); vazio
→ frase. Refetch que falha **não** apaga uma lista já carregada.

### 10.3 A ficha do contrato — cinco seções

Um diálogo (molde do que a fase anterior usa para a ficha de parcelas), com:

1. **Identificação e vigência** (`6.1`, `6.4`) — cliente, objeto, setor, datas,
   SLA, renovação automática, índice. Editável **só em rascunho**; nos demais
   status vem `readOnly`, no molde "mesma tela, dois modos" da aba Política
   (`0055`, §9.3 daquela spec).
   🔴 **E o `objeto` vem com os aditivos de escopo embaixo** (§7.2): o texto da
   coluna sob o rótulo *"objeto original"*, e, quando houver aditivos de
   `tipo = 'escopo'`, a lista deles com `vigencia_a_partir_de` e `observacao`,
   sob *"+ N alterações de escopo"*. **É aqui, e só aqui, que o escopo vigente
   existe** — nenhuma coluna o guarda, por decisão de §7.2.
2. **Análise e aprovação** (`6.2`) — quem redigiu, quem analisou, quando, o
   parecer. Em `em_analise`, os dois botões: **"Aprovar"** e **"Devolver"**,
   ambos exigindo parecer.
3. **Assinaturas** (`6.3`) — duas linhas fixas (empresa e cliente), cada uma
   *"assinada por X, em DD/MM, via e-mail"* ou **"não registrada"**; o anexo,
   quando o gate do Storage estiver aberto; e o botão **"Registrar
   assinatura"**.
4. **Plano de cobrança** (`6.6`) — a tabela das competências, com as canceladas
   **riscadas**, o **total previsto** (`totalPrevistoDoContrato`, §11.1) ou
   *"plano não gerado"* quando não há nenhuma, e o botão **"Gerar plano"**
   (desabilitado, com o motivo em texto, quando `periodicidade = 'unica'`).
5. **Desfecho** (`6.7`) — 🔴 **a seção existe em TODO status, e tem quatro
   caras.** A regra que decide qual é literalmente a de §9.1, para o botão nunca
   prometer o que a RPC recusa:

   **Quem decide é `desfechoDoContrato(contrato, hoje)`** (§11.1), pura e
   testada — não um `if` no JSX:

   | Estado da linha | O que a seção 5 mostra |
   |---|---|
   | `'vigente'` com `vigente_desde <= hoje` | botão **"Encerrar"** |
   | `'vigente'` com `vigente_desde` no futuro, `'aprovado'`, `'em_analise'`, e **rascunho com `analisado_em` não nulo** | botão **"Cancelar contrato"** |
   | rascunho **nunca analisado** (`analisado_em is null`) | **nada aqui** — quem se livra dele é o **"Apagar"** da seção 1, que a policy permite (§4.10) |
   | `'encerrado'` / `'cancelado'` | o **registro**, `readOnly` |

   **"Encerrar"** abre `ConfirmDialog` pedindo motivo (os três), data (**livre,
   pode ser futura** — encerramento programado, §9.1) e obrigações, e **mostra
   quantas cobranças futuras serão canceladas** antes do clique — o número sai
   de `cobrancasAtingidasPor` sobre a lista já carregada na seção 4, **nunca** de
   uma chamada à RPC (§9.1).

   **"Cancelar contrato"** chama **a mesma RPC**, com três diferenças que a
   guarda de §9.1 impõe e que a tela tem de espelhar para não gerar `22023` na
   cara do usuário: **(a)** a data vem **travada em hoje** (cancelamento
   programado não existe); **(b)** o motivo oferece **só `'rescisao'` e
   `'distrato'`** — `'vencimento'` some, porque o que não começou não vence
   (guarda 6); **(c)** o campo de obrigações continua lá, mas **vazio por
   padrão e sem as três sugestões** da §9.2 — contrato que não vigorou raramente
   deixa obrigação sobrevivente. O diálogo diz, em uma linha, o que vai
   acontecer: *"o contrato passa a 'cancelado' e some da lista de em andamento;
   ele continua no recorte 'Encerrados'"*.

   **O registro**, nos dois status terminais: motivo, data, quem, e as
   obrigações — que é o que a D3 existe para preservar. ⚠️ **O rótulo segue o
   status**: *"Encerrado em DD/MM"* × *"Cancelado em DD/MM"*. Escrever
   "encerrado" na ficha de um cancelado desfaria na tela a distinção que §9.1
   pagou uma guarda inteira para gravar no banco.

🔴 **Por que a redação anterior desta seção estava errada, e não apenas
incompleta.** Ela oferecia o botão **só em contrato `'vigente'`**, e duas outras
seções desta mesma spec prometiam o contrário: a §7.2 diz que a **única saída**
de um contrato `'aprovado'` com valor errado é `encerrar_contrato` (dívida 168),
e a §4.10 diz que a tela *"troca o botão 'Apagar' por 'Cancelar contrato' quando
`analisado_em` não é nulo"* (dívida 170). **Sem o botão, as duas promessas não
tinham endereço**: o contrato aprovado com o valor errado e o rascunho devolvido
ficavam presos na lista para sempre — visíveis, não editáveis, não apagáveis e
sem desfecho —, e a única saída documentada exigia um `curl` na RPC. A RPC já
aceitava os dois casos desde §9.1; **o que faltava era o único lugar por onde uma
pessoa a alcança.**

### 10.4 Gating — e o predicado que NÃO se reusa

🔴 **`podeGerirContrato(vinculo, contrato)` é função nova**, em
`app/src/lib/contratos.ts`, com **duas** pernas de alçada (dono **ou**
`gerir_contratos`) e a **mesma** perna de setor de `podeAbrirProjeto`
(`lib/vendas.ts:265-285`).

⚠️ **Não reusar `podeAgirSobrePedido` nem `podeAbrirProjeto`**: os dois olham
`aprovar_desconto`, que é **outro verbo**. Reusar mostraria o botão habilitado a
quem levaria `42501` — o defeito exato que a fase anterior já pagou uma vez (o
achado C4 citado em `PedidosDoEspaco.tsx:173`). O docblock da função nova diz,
em uma linha, por que ela existe separada — senão o próximo leitor "simplifica"
as três num predicado só.

⚠️ **Conveniência, não segurança** (`PedidosDoEspaco.tsx:59-62`): quem decide é
o banco. Gating errado não abre brecha; ele **mente para o usuário**.

### 10.5 Serviços e hooks

- **`app/src/lib/services/contratos.ts`** — `listarContratos(espacoId,
  situacao)`, `criarContrato`, `atualizarContrato`, `apagarContrato`
  (rascunho), e as seis RPCs por `supabase.rpc(...)`. **Nenhuma checagem de
  permissão do lado do app** — molde do docblock de `services/projetos.ts:8-16`.
- **`services/pedidos.ts`** ganha `criarContratoDoPedido(pedidoId)` e o `select`
  de `listarPedidos` ganha **um** nível aninhado para o contrato.
  🔴 **E ele volta como ARRAY, não como objeto** — a relação é reversa a partir
  de chave composta, e o PostgREST serializa como lista. Quem tipar como objeto
  recebe `undefined` **em tempo de execução, com o TypeScript verde**. É a
  armadilha literal que `0055` documentou para `pedido_projetos` (§9.5 daquela
  spec): **a interface declara array e o consumo é `[0]`**, num lugar só.
  ⚠️ **A string do `select` é UMA literal, sem concatenação com `+`**
  (`services/pedidos.ts:118-120`).
- 🔴 **`criarHooksCrud` SERVE aqui, ao contrário da fase anterior.**
  `contratos` tem PK `id` de coluna única, então satisfaz
  `T extends ComId` (`app/src/lib/hooks/crud.ts:6-8`) — o problema da `0055` era
  chave composta. **Mas `montarOtimista` é próprio, não `baseOtimistaEspaco`**:
  o helper (`crud.ts:51-59`) preenche `atualizado_em`, que esta tabela não tem
  (§4.3).
- ⚠️ **As seis RPCs NÃO passam por `criarHooksCrud` e não têm update
  otimista**: mostrar "aprovado" e reverter depois que o banco recusou por
  alçada seria mentir sobre autorização — mesma regra que a fase 1 de Vendas
  aplicou a aprovar/cancelar. São `useMutation` próprios, invalidando a chave de
  contratos **e** a de pedidos no `onSuccess` (a de pedidos porque o botão da
  outra tela muda de estado).
- **`app/src/types/database.ts`** ganha as quatro tabelas e as seis RPCs.
  ⚠️ **Escrito à mão** — dívidas 93/110/158 se repetindo. Registrada de novo,
  não consertada.

### 10.6 Antes de a migration ser aplicada

As telas degradam por **`ehTabelaAusente`**, que **já reconhece os cinco
códigos** (`tabelaAusente.ts:27-36`), inclusive `PGRST202`/`42883` de função
ausente — a fase anterior pagou esse conserto e esta apenas colhe. **Nenhuma
mudança é necessária ali**, e o caso do §11.1 é uma reafirmação, não uma
extensão.

O cartão honesto é o de sempre: *"Esta área ainda não foi publicada nesta
empresa. Fale com quem cuida do sistema."*, com os botões escondidos.

---

## 11. Verificação e aplicação em produção

Política vigente (`CLAUDE.md`, `docs/HARNESS.md`, memória
`feedback-testes-de-fumaca-volt`): **unit nas puras + um teste de migração
enxuto + UM smoke de browser por fase.** Nada de simular ponteiro, arrasto ou
hover.

⚠️ **Regra dura em todo `expect` negativo: âncora positiva na mesma prova**
(cinco verdes falsos numa noite, 29/08). "Foi recusado" só vale acompanhado de
"e quem devia conseguir, conseguiu".

### 11.1 Unit das puras — `app/tests/contratos.spec.ts`

- **`normalizarDiaDeVencimento(n)`**: `31` → **`28`**; `10` → `10` (âncora);
  `0` → `1`; `null` → `10` (o default). 🔴 **O par `31 → 28` contra `10 → 10` é
  a prova inteira** — sem ele, um clamp que devolvesse 28 sempre passaria.
- **`situacaoDoContrato(contrato, hoje)`**: `'vigente'` com `data_fim` daqui a
  200 dias → `'vigente'`; daqui a 30 (com `aviso_dias = 90`) → `'a_vencer'`;
  ontem → `'vencido'`; `status = 'encerrado'` com `data_fim` no futuro →
  **`'encerrado'`** (o gravado vence o derivado — é §4.2 inteira); `data_fim`
  nulo → `'vigente'`, **nunca** `'vencido'`.
  🔴 **E o par de `vigente_desde` (§6.4):** `'vigente'` com `vigente_desde`
  daqui a 11 dias → **`'a_iniciar'`**, e o **mesmo** contrato com
  `vigente_desde = hoje` → `'vigente'` (âncora). Mais a borda que o derivado
  existe para pegar: `vigente_desde` no futuro **e** `data_fim` dentro do
  `aviso_dias` → **`'a_iniciar'`**, nunca `'a_vencer'`.
- **`podeGerirContrato(vinculo, contrato)`** (§10.4): membro comum → `false`;
  o mesmo com `gerir_contratos` → `true` (âncora); dono → `true`; **quem tem
  `aprovar_desconto` e NÃO `gerir_contratos` → `false`** 🔴 (é o par que impede
  a regressão de reusar o predicado de Vendas); com o verbo, em contrato de
  **outro setor** → `false`.
- 🔴 **`desfechoDoContrato(contrato, hoje)`** — a tabela da seção 5 da ficha
  (§10.3) como função pura, devolvendo `'encerrar' | 'cancelar' | 'apagar' |
  'registro'`. **Ela existe porque a regra tem quatro ramos e é a MESMA de §9.1**
  — deixá-la solta no JSX é o convite para a tela e a RPC divergirem, que é o
  defeito que §10.4 chama de *"mentir para o usuário"*. Provas, uma por ramo
  **mais** as duas bordas que importam: `'vigente'` com `vigente_desde` ontem →
  `'encerrar'`; **o mesmo contrato com `vigente_desde` amanhã → `'cancelar'`**
  🔴 (o par que prende a dívida 169 na tela, espelho do que §11.2 caso 8 prende
  no banco); `'aprovado'` → `'cancelar'`; rascunho com `analisado_em` preenchido
  → `'cancelar'`; rascunho com `analisado_em` **nulo** → `'apagar'` (âncora: sem
  ela, um `return 'cancelar'` para todo rascunho passaria); `'encerrado'` e
  `'cancelado'` → `'registro'`.
- **`rotuloDePeriodicidade`** e **`rotuloDeMotivo`**: cada valor → o texto; um
  valor desconhecido → o **próprio valor**, nunca string vazia (a tela não
  esconde dado que não entendeu).
- **`totalPrevistoDoContrato(cobrancas)`**: soma **só** as não canceladas — e
  uma cancelada **entre** duas válidas não muda a soma das duas (âncora positiva
  na mesma prova). **Lista vazia → `0`**, e o teste diz isso explicitamente.

  🔴 **A assinatura perdeu `valorPeriodo`, e é esse o conserto.** Com os dois
  parâmetros, o retorno para lista vazia era **indefinido**: um implementador
  devolveria `valorPeriodo` (*"o contrato vale um período"*), outro devolveria
  `0` (*"nada previsto"*), e os dois passariam num teste que só olhasse listas
  cheias — com a tela mostrando **R$ 1.000,00 de total previsto** num contrato
  mensal de doze meses sem plano gerado, que é o número mais enganoso possível.
  Tirar o parâmetro **elimina a pergunta**: a função soma uma lista, e lista
  vazia soma zero. **Quem não tem plano não mostra total** — a ficha (§10.3,
  seção 4) escreve *"plano não gerado"* no lugar do valor, e é a tela, não a
  função pura, que decide isso.

- **`cobrancasAtingidasPor(cobrancas, corte, modo)`** — a prévia **do lado do
  cliente** que §9.1 e §8.3 prometem, sem nenhuma RPC: com `modo = 'encerrar'`
  conta as não canceladas com `vencimento > corte`; com `modo = 'regerar'`, as
  não canceladas com `competencia >= corte`. Provas: uma lista com três futuras,
  duas passadas e uma já cancelada → **3** no modo `'encerrar'`; a mesma lista
  com `corte` **depois** da última → **0** (âncora); e a já cancelada **nunca**
  entra em nenhum dos dois modos.

  🔴 **Por que uma função pura, e não uma RPC de prévia.** A tela promete *"5
  cobranças previstas serão canceladas"* **antes** do clique (§9.1, §10.3) e
  *"isto vai substituir N cobranças"* antes de regerar (§8.3), e a spec não
  dizia de onde vinha o N. Sem isto escrito, o caminho que um implementador
  acha primeiro é **chamar a própria RPC para contar** — e `encerrar_contrato`
  **encerra o contrato** e devolve o número depois do fato: a confirmação
  perguntaria sobre algo que já aconteceu. Não é preciso servidor nenhum para
  esta conta: `contrato_cobrancas` é legível pela policy de `select` (§4.10) e a
  ficha **já carregou a lista inteira** para desenhar a seção 4. A prévia é
  aritmética sobre dado que está na tela.

  ⚠️ **O preço:** a contagem da tela pode divergir da que o servidor aplica, se
  alguém gerar plano noutra aba entre a leitura e o clique. O número **volta**
  no retorno da RPC (`integer`, §4.9) e o toast de sucesso mostra o número
  **real** — *"6 cobranças canceladas"* —, que é o que fecha a diferença.
  **Dívida 171.**
- **`ehTabelaAusente`** — reafirmação: os cinco códigos → `true`, **e** um erro
  de rede genérico → `false` (âncora, sem a qual uma função que respondesse
  `true` sempre passaria).

### 11.2 Migração em PGlite — `app/tests/migration-0057.spec.ts`

Molde de `app/tests/migration-0055.spec.ts`, com `bancoComMigrationsReais`,
`criarUsuario`, `comoUsuario`, `erroDe` de `app/tests/helpers/pglite-rls.ts`,
tudo sob o papel `authenticated`. Cenário base **igual ao da fase anterior**
(dono, um vendedor sem verbo, um gerente com verbo, dois setores) **mais** um
gerente com `gerir_contratos` — reusar a montagem é o que mantém o teste enxuto.

**Oito casos, e o teto é este.**

1. 🔴 **O verbo existe e o Admin o tem.** `enum_range(permissao_cargo)` tem
   **onze** valores e `'gerir_contratos'` está entre eles; **zero** cargos
   `protegido` sem o verbo; **e a âncora positiva:** um cargo **não** protegido
   criado antes continua **sem** o verbo (o backfill é `where protegido` — sem
   esta perna, um `update` sem `where` passaria verde e sobrescreveria escolha
   de cargo do cliente, que é o I3 da `0050`).
2. 🔴 **Os dois caminhos da D1 dão a MESMA linha.** Pedido de R$ 30.000
   aprovado, 30/60 → `criar_contrato_do_pedido` devolve um uuid e a linha tem
   `valor_periodo = 30000.00` (= `sum(pedido_parcelas.valor)`, a asserção que
   prova que **não** houve recálculo), `periodicidade = 'unica'`,
   `setor_id` = o **do pedido**, `status = 'rascunho'`, `numero` **nulo**.
   **E o avulso:** um insert com os mesmos valores produz linha equivalente em
   todas as colunas menos `pedido_id` e `titulo`. **Sem este par, as duas
   linguagens da D1 divergem e ninguém percebe.**
3. 🔴 **A máquina de estados, pelo lado do cliente** (nasce vermelho):
   - `update contratos set status = 'em_analise'` num rascunho, com o verbo →
     **passa** (é a única transição do cliente);
   - `update ... set status = 'vigente'` num rascunho → **`42501`** (o
     `WITH CHECK`), e o status continua `'rascunho'`;
   - `update` qualquer coisa numa linha `em_analise` → **`42501`** (o `USING`);
   - `update contratos set numero = 7` num rascunho → **`42501`** (grant de
     coluna), **e** o mesmo usuário **consegue** editar `titulo` na mesma prova
     (âncora — sem ela, a lista de quatorze colunas pode estar errada nos dois
     sentidos e a suíte passa verde);
   - `insert` citando `aprovado_por` → **`42501`**; **e** o mesmo insert **sem**
     citá-la → **passa** (âncora);
   - 🔴 **`insert` citando `pedido_id` → `42501`** (grant de coluna, §4.11),
     **e** o mesmo insert sem citá-la → passa (âncora). ⚠️ **É a prova de que a
     porta lateral está fechada:** sem ela, quem tem `gerir_contratos` cria um
     avulso vinculado a pedido arbitrário e pula todas as guardas de
     `criar_contrato_do_pedido`;
   - `delete` de rascunho → passa; de contrato `vigente` → **zero linhas
     afetadas** (a policy recorta) **e** a linha continua lá;
   - 🔴 **`delete` de rascunho DEVOLVIDO** (o que voltou de
     `analisar_contrato(false)`, com `parecer` e `analisado_em` preenchidos) →
     **zero linhas afetadas**, e a linha — **com o parecer** — continua lá. O
     par que prende a perna nova da policy é este contra o `delete` de rascunho
     nunca analisado, que passa.
4. 🔴 **O gatilho de congelamento, e o sinal de verde falso.** Com a GUC
   desligada, um `update` numa linha `aprovado` **por dentro do banco** (fora de
   policy, como `postgres`) → **`42501`**; a mesma instrução **com**
   `set_config('contratos.motor','on',true)` → **passa** (âncora).
   ⚠️ **Apague o corpo do gatilho e este caso tem de ficar vermelho.**
   - 🔴 **E a exceção do `set null`, que é o outro lado do mesmo gatilho:**
     com um contrato **`vigente`** apontando para um pedido, um setor e um
     usuário, **e sem GUC nenhuma**, `delete from setores where id = ...`,
     `delete from pedidos where id = ...` e o `delete` da linha de `auth.users`
     **todos passam**, e a linha do contrato fica com as três colunas **nulas**,
     com valor, status e datas **intactos**. Contra eles, a âncora negativa na
     mesma prova: um `update contratos set setor_id = <outro setor>` sem GUC na
     mesma linha → **`42501`**. 🔴 **Sem este par, o gatilho volta a quebrar
     `auth.admin.deleteUser`** — a armadilha do Bloco B2 da `0032` por outra
     porta (§4.8, item 4).
5. 🔴 **`criar_contrato_do_pedido`, e as quatro provas no mesmo caso:**
   - **o status, e são TRÊS:** sobre um **rascunho** → `42501`; sobre um
     **cancelado** → `42501`; sobre o **aprovado** → sucede (âncora).
     ⚠️ **O cancelado é o que pega o erro provável** — a guarda escrita como
     `= 'rascunho'` em vez de `<> 'aprovado'` passa nos outros dois;
   - **o clique duplo:** a segunda chamada devolve **o mesmo uuid** e
     `count(*) from contratos = 1`;
   - **a alçada, e o caso que PROVA a divergência de verbo:** o gerente que tem
     **`aprovar_desconto` e não `gerir_contratos`** chama a RPC no pedido do
     setor dele → **`42501`**, zero contratos; o gerente com `gerir_contratos` →
     sucede (âncora). 🔴 **É este cenário, e não outro:** testar com "vendedor
     sem verbo nenhum" daria verde mesmo se o implementador copiasse o predicado
     de Vendas;
   - **o setor:** gerente com `gerir_contratos` e escopo `setor` chama num
     pedido de **outro setor** → `42501`, **e** sucede no do setor dele (âncora).
6. 🔴 **A numeração e a aprovação.** `analisar_contrato(c, true, 'ok')` num
   contrato `em_analise` → `status = 'aprovado'`, `numero = 1`, `aprovado_por` =
   o chamador; um segundo contrato aprovado → `numero = 2`; **um contrato
   DEVOLVIDO (`false`) volta a `'rascunho'` com `parecer` preenchido e `numero`
   NULO** — e o próximo aprovado ganha `numero = 3`? **Não: ganha `2`** se o
   devolvido nunca foi numerado. 🔴 **É esta a asserção:** a sequência **não**
   tem buraco. E aprovar um `rascunho` direto → `42501`.
   ⚠️ **A devolução tem de SUCEDER, e isso é asserção própria** — não um efeito
   colateral do caso: ela atualiza uma linha `em_analise`, que é **não-rascunho**,
   e sem `set_config('contratos.motor','on',true)` **antes do `if`** (§6.2) o
   gatilho a mata com `42501`. Um teste que só exercitasse o ramo aprovado
   passaria verde com metade do `6.2` quebrada.
7. 🔴 **Assinatura, vigência e o `greatest`.** Registrar a assinatura da
   `'empresa'` num contrato `aprovado` → status continua `'aprovado'`;
   registrar a do `'cliente'` → `'vigente'`, e `vigente_desde` = **`data_inicio`
   quando ela é futura** (âncora: com `data_inicio` no passado, é
   `current_date`). Re-registrar a `'empresa'` com outra via → **uma** linha
   (o `on conflict`), com a via nova **e o `arquivo_path` antigo preservado**
   quando o novo vem nulo. `insert` direto em `contrato_assinaturas` por
   qualquer um dos atores → **`42501`** (nenhuma policy de escrita), **e** o
   `select` funciona para os três (âncora: a tabela existe e é legível).
8. 🔴 **Plano de cobrança e encerramento, com o invariante da fase.**
   - `gerar_plano_de_cobranca` num contrato `'unica'` → **`22023`**, zero
     linhas; no mesmo contrato com `periodicidade = 'mensal'`, `data_inicio =
     01/01`, `data_fim = 31/12`, `dia_vencimento = 10`, `valor_periodo = 1000`
     → **12 linhas**, competências dia 1 de cada mês, vencimentos dia 10, e
     `sum(valor) = 12000.00` **exatamente**;
   - 🔴 **vigência indeterminada** (`data_fim` nulo, `p_primeira_competencia =
     01/01`) → **12 linhas**, e a asserção **não para na contagem**: a última
     competência é **`01/12`**, e **não existe linha com `competencia = 01/01`
     do ano seguinte**. ⚠️ **É esse par que pega o 13º** (§8.2): um `v_fim`
     escrito como `+ 12 months` com parada `<=` dá **treze** linhas, e um teste
     que só olhasse `count(*) = 12` ficaria vermelho sem dizer por quê —
     enquanto um que só olhasse "a primeira é 01/01" ficaria **verde com o bug
     dentro**. Contagem, borda superior e ausência do mês seguinte, na mesma
     prova;
   - **regenerar** com a mesma primeira competência → as 12 antigas com
     `cancelada_em` **não nulo** e 12 novas; `count(*) = 24` e
     `count(*) where cancelada_em is null = 12`. 🔴 **Nenhuma foi apagada** — é
     a D3 aplicada ao plano;
   - 🔴 **a competência do mês de início, que é a borda que as duas regras de
     §4.7/§8.2 quase tornaram impossível:** contrato com `data_inicio = 10/01`
     e plano gerado com `p_primeira_competencia = 01/01` → **sucede**, e a
     primeira linha tem `competencia = 01/01` (o mês do início **não** some do
     plano). Contra ela, as duas negativas: `p_primeira_competencia = 01/12`
     do ano anterior → **`22023`** (guarda 7), e `p_primeira_competencia =
     10/01` → **`22023`** (guarda 8, e **não** um `23514` vindo do meio do laço
     depois de o plano antigo já ter sido cancelado);
   - 🔴 **o SNAPSHOT:** depois de `registrar_aditivo_de_contrato` com
     `tipo = 'reajuste'` e `percentual = 10`, `contratos.valor_periodo` vira
     `1100.00` **e as 12 cobranças já geradas continuam `1000.00`**. **É a
     asserção inteira.** Se o valor for derivado na leitura em vez de lido da
     coluna, ela fica vermelha;
   - 🔴 **os OUTROS TRÊS tipos de aditivo, que a redação anterior deste caso
     deixava passar verdes sem prova nenhuma** — o `check` de §4.6 admite
     `'reajuste'`, `'valor'`, `'prazo'` e `'escopo'`, e a tabela de §7.2 dá
     efeitos **diferentes** a cada um; testar só o reajuste deixaria uma
     implementação que aplicasse `valor_periodo` nos quatro (ou em nenhum) sem
     ninguém para notar. Cada um com a sua âncora, sobre o mesmo contrato de
     `valor_periodo = 1100.00` e `data_fim = 31/12`:
     - **`'valor'`** com `p_valor_novo = 900.00` → `valor_periodo = 900.00`,
       `data_fim` **inalterada**, e a linha do aditivo com
       `valor_anterior = 1100.00`;
     - **`'prazo'`** com `p_data_fim_nova = 30/06 do ano seguinte` → `data_fim`
       muda, **`valor_periodo` continua `900.00`** (âncora: prazo não mexe em
       dinheiro), e o aditivo guarda `data_fim_anterior`;
     - **`'escopo'`** com `p_observacao` → **nem `valor_periodo` nem `data_fim`
       mudam**, e ainda assim **existe a linha do aditivo** com
       `numero = 4` (âncora positiva: registrar é o efeito dele, e o `numero`
       prova que a sequência por contrato não pulou);
       🔴 **e `contratos.objeto` continua EXATAMENTE o texto original** — a
       asserção compara a string inteira, não `is not null` (§7.2). ⚠️ **É a
       prova contra as duas implementações que a redação anterior permitia:**
       substituir o objeto pela observação e concatenar a observação ao objeto
       **passariam as outras três asserções deste item**, e a destruição do
       objeto legal só apareceria quando alguém fosse ler o contrato.
       Mais a negativa que fecha a guarda 6 nova (§7.2): o mesmo `'escopo'`
       **sem `p_observacao`** (nula ou só espaços) → **`22023`**, zero aditivos,
       e o `numero` do próximo aditivo **continua 5** (a sequência não consumiu
       número numa linha que não nasceu);
     - e a guarda 5 (§7.2) nos quatro: o mesmo `'valor'` sobre um contrato
       **`aprovado`** e não assinado → **`42501`**, zero aditivos;
   - **encerrar** em 30/06 → `status = 'encerrado'`, `encerrado_em`,
     `motivo_encerramento = 'rescisao'`, e as cobranças com vencimento **depois**
     de 30/06 marcadas — a função devolve **6**; as **anteriores continuam sem
     `cancelada_em`** (âncora: encerrar não apaga o passado);
   - 🔴 **encerrar um contrato `aprovado` que nunca vigorou, E COM
     `data_inicio` NO FUTURO** — que é a forma do caso real: redigido hoje para
     começar dia 1 do mês que vem, cliente desiste hoje. `p_data = current_date`
     (**anterior** a `data_inicio`) → `status = 'cancelado'`, não `'encerrado'`
     (§9.1), **e a instrução SUCEDE**, com `encerrado_em = hoje` e
     `motivo_encerramento` preenchidos. ⚠️ **A data futura em `data_inicio` é a
     metade da asserção, não cenário decorativo:** a redação anterior deste caso
     não a fixava, e com `data_inicio` no passado ele passaria verde **por cima
     da guarda 7 quebrada** — que exigia `p_data >= data_inicio` e matava com
     `22023` justamente o caminho mais comum. **Um teste que não escolhe a borda
     não prova a borda.** Este caso prende **duas** coisas de uma vez: o `check`
     `contratos_encerramento_coerente` (§4.3), que escrito só sobre
     `'encerrado'` mata isto com `23514`, e a guarda 7 (§9.1), que escrita sobre
     `data_inicio` mata com `22023`;
   - 🔴 **e a terceira porta do mesmo caminho: um contrato `'vigente'` com
     `vigente_desde` no FUTURO** (assinado em 20/09 para começar em 01/10),
     encerrado em 25/09 → **`'cancelado'`**, não `'encerrado'` (§9.1, §6.1). ⚠️
     **É a asserção que prende a dívida 169 dentro desta RPC:** quem lesse
     `status = 'vigente'` literalmente gravaria `'encerrado'` num contrato que
     não vigorou um único dia, e o relatório de rescisões contaria como perda de
     carteira o que foi desistência. Contra ela, a âncora: o **mesmo** contrato
     com `vigente_desde` no passado → **`'encerrado'`**;
   - **as duas negativas da guarda 7**, uma por perna: no contrato **vigente e
     em curso**, `p_data` **anterior a `vigente_desde`** → **`22023`**; no
     contrato que **nunca vigorou**, `p_data` **no futuro** → **`22023`** (não
     existe cancelamento programado, §9.1). E as duas âncoras positivas na mesma
     prova: data **futura** no vigente em curso → **passa** (encerramento
     programado), e `p_data = hoje` no que nunca vigorou → **passa**;
   - **a segunda perna da guarda 6:** `p_motivo = 'vencimento'` num contrato
     `'aprovado'` → **`22023`**, e o mesmo `'vencimento'` num contrato vigente e
     em curso → **passa** (âncora);
   - **encerrar duas vezes** → **`42501`** na segunda, e a primeira intacta;
   - 🔴 **as filhas não aceitam órfão** (§4.6, §4.7): por dentro do banco (como
     `postgres`, fora de policy), um `insert` em `contrato_aditivos` e outro em
     `contrato_cobrancas` com `contrato_id` inexistente → **`23503`** nos dois;
     e o mesmo `insert` com o `contrato_id` **real** → passa (âncora). ⚠️ **Sem
     este par, a ausência das duas FKs volta em silêncio no primeiro refactor**
     — era exatamente o estado da redação anterior, com §4.4 afirmando que as
     três filhas usavam o alvo composto e só uma usando.

⚠️ **Os casos 3, 4, 5, 6, 7 e 8 DEVEM nascer vermelhos** — asserção antes da
guarda existir. Regra 1 do `docs/HARNESS.md:144`; o vermelho pré-guarda vai
**colado literalmente** no relatório da fase.

**O que este arquivo NÃO prova, de propósito** (dívida 69, corte do dono em
03/09, mantido): isolamento entre espaços, cascade de `espacos`, os arquivos de
rollback, e **o `alter default privileges`** — `pg_default_acl` depende dos
papéis do Supabase e não sobrevive ao PGlite (§4.12, asserção 9). **Escrito no
docblock**, para ninguém supor cobertura que não existe.

### 11.3 O que **não** ganha teste, e por quê

- **A ordem dos gatilhos em `contratos`.** Há **um** só.
- **`permissoes.spec.ts`.** Ele já cobre o verbo novo sem mudança nenhuma: o
  teste *"todo verbo tem ponto de aplicação"* varre as pastas e acha
  `gerir_contratos` na `0057`. **`MOTOR_PENDENTE` continua vazia.**
- **O bucket do Storage.** Não há como testar policy de `storage.objects` em
  PGlite (o schema `storage` não existe lá). Fica no roteiro manual, passo 4.

### 11.4 UM smoke de browser — `app/tests/visual-empresa/contratos.spec.ts`

Rede mockada no molde de `vendas.spec.ts` (`page.clock.setFixedTime` +
`page.route` por endpoint), com `**/rest/v1/contratos*`,
`**/rest/v1/contrato_cobrancas*` e `**/rest/v1/contrato_assinaturas*`. `goto` em
`/__preview/empresa-contratos`. **Nenhum clique de mutação** — as ações são RPC,
e a política de fumaça desta casa não cobre mutação nem formulário.

Asserções:

1. a lista monta e mostra os contratos do mock, com número, cliente e valor;
2. 🔴 **o seletor da D3, que é o elemento memorável da fase:** o padrão mostra
   **só os em andamento** (o encerrado do mock **não** aparece); `?situacao=encerrados`
   mostra **o encerrado** e **não** os em andamento (âncora positiva na mesma
   prova). **Render puro a partir do mock e da URL, sem interação nenhuma**;
3. 🔴 **os selos derivados:** um contrato com `data_fim` dentro do `aviso_dias`
   mostra **"vence em N dias"**; outro, com `data_fim` folgado, **não** mostra
   (âncora). É o `6.4` inteiro provado sem agendador nenhum;
4. o item **Contratos** está na nav, nomeado — **e sem asserção de contagem
   aqui**: quantos itens a nav tem depende de `espacos_onde_posso('gerir_pessoas')`
   (11 sem Hierarquia, 12 com — `nav-por-permissao.spec.ts:71,103`), e repetir a
   contagem num arquivo que não controla aquela RPC é como se cria a 23ª
   asserção frágil de §10.1.
   ⚠️ **A dívida 87** registra que `__preview` nunca casa
   `pathname.startsWith(item.para)`, então a **topbar não é prova de nada aqui**
   — não repetir a asserção que a fase Comercial teve de mover.

### 11.5 Portão de fecho, que não se corta

`npm run lint` (zero avisos `jsx-a11y`), `npm run build`, e as três suítes **em
série, uma por vez** — **nunca `npm test`**, que roda as três juntas: a contenção
pelo mesmo dev server produziu 174 e 128 falsas falhas em 27/08 e **uma** falha
sensível a tempo em 28/08 (`CLAUDE.md`). Ler a linha `N failed` e **nunca** o
exit code de um `| tail`.

**E a lista de atualizações obrigatórias, que é maior que a de qualquer fase
anterior** — cada uma é um teste que **fica vermelho até ser feita**, e isso é o
sinal certo:

| O quê | Onde |
|---|---|
| `VERBOS_DO_ADMIN_HOJE` ganha `'gerir_contratos'` | `app/tests/migration-0050.spec.ts:78` |
| Checkboxes de verbo: 10 → **11** | `criar-cargo-uma-etapa.spec.ts:173`, `visual/hierarquia.spec.ts:122` |
| Contagens de nav, o limite de laço e os 2 índices | as 22 + 1 + 2 de §10.1 |
| `PERMISSOES` e `ROTULO_PERMISSAO` | `app/src/lib/permissoes.ts:43-79` |

⚠️ **A dívida 118** registra que `visual-empresa` precisou de **cinco rodadas**
para vir limpa no fecho da fase 1 de Vendas. **Orçar isso no plano** — é tempo de
relógio, não regressão.

Mais a **sonda de compilação** do `docs/HARNESS.md:106-133`: listar todo
`as unknown as` e todo `as X` sobre resultado de consulta nos arquivos da fase,
removê-los, rodar `npx tsc -b` de dentro de `app/`, colar o que gritou e
restaurar, **com âncora positiva na mesma rodada**. Alvo garantido aqui:
`contratos.ts` consome **seis RPCs** e o `select` de `pedidos.ts` ganha **mais
um nível** de aninhamento.

### 11.6 Aplicação em produção — e ela tem DUAS transações

**As migrations NÃO vão a produção com a fase.** Aplicar exige autorização
explícita do dono **na hora, naquela conversa** (dívidas 70/77).

Quando ele autorizar, o rito não tem atalho:

1. **Ensaio a seco primeiro** — imprimir a lista de instruções que o aplicador
   separou e conferir **uma a uma** contra o arquivo. Foi assim que se pegou a
   `0019` descartando em silêncio todo comando precedido de comentário (14
   reportadas, 24 reais).
2. 🔴 **DUAS transações, nesta ordem, e a segunda só depois de a primeira
   COMMITAR.** `0056` (uma instrução) e **depois** `0057`. Rodar as duas na
   mesma transação devolve **`55P04`** no meio da aplicação — é o motivo de a
   `0053` existir, e a `0057` só descobriria isso na primeira policy que cita o
   verbo.
3. **Instrução por instrução**, conferindo `rowCount` de cada uma, dentro de
   `BEGIN/COMMIT` (o pooler 5432 é session mode). **Nunca o arquivo inteiro numa
   query só** — a `0018` respondeu `COMMIT ok` sem mudar nada.
4. **Prova por comportamento, não por log:** reler o banco (as quatro tabelas,
   `relrowsecurity` ligado, as policies contadas em `pg_policy` — **quatro** em
   `contratos` e **uma** em cada filha —, o gatilho em `pg_trigger`, as **oito**
   funções: **sete** com `EXECUTE` só para `authenticated` e a de gatilho
   **sem `EXECUTE` para ninguém**) e, pelo PostgREST, um `select`
   que devolve lista e um `rpc('encerrar_contrato')` como não-autorizado que
   devolve `42501`.
5. 🔴 **As duas provas que só esta fase precisa:**
   - **o enum, antes e depois:** `select unnest(enum_range(null::public.permissao_cargo))`
     traz **dez** antes da `0056` e **onze** depois. Sem a foto de antes, "onze"
     não prova nada;
   - **o Admin de uma empresa REAL:** `select permissoes from public.cargos
     where protegido` — todas as linhas contêm `gerir_contratos`. É o backfill,
     e nenhum `select` de catálogo prova que ele rodou.
6. **A prova do grant de coluna**, que é o defeito mais provável desta fase:

   ```sql
   select grantee, privilege_type, column_name
     from information_schema.column_privileges
    where table_schema = 'public' and table_name = 'contratos'
      and grantee in ('authenticated','anon')
    order by privilege_type, column_name;
   ```

   **Espera-se:** `INSERT` em **15** colunas, `UPDATE` em **14**, e
   **`numero`, `aprovado_por`, `motivo_encerramento` e `pedido_id` em nenhuma
   das duas**. `anon` não aparece.
7. **Arquivos em ASCII puro**, pooler `aws-1-sa-east-1`, credenciais pelo
   `tail -1` do arquivo de credenciais (o primeiro `sbp_` é o revogado).
8. **O gate do Storage é SEPARADO** (§6.5) e pode ficar para depois — a fase
   funciona sem ele, com o campo de anexo escondido.

⚠️ **`pgcrypto` vive em `extensions` na produção e em `public` no PGlite**
(`CLAUDE.md`): as funções desta fase **não** geram uuid por dentro (os defaults
das tabelas fazem isso) — mas se alguma passar a gerar, é `extensions.`.

---

## 12. Riscos, em ordem de dano

1. 🔴 **A ordem das duas migrations.** Aplicar a `0057` sem a `0056`, ou as duas
   na mesma transação, devolve `55P04` **no meio da aplicação em produção**.
   Defesa: a asserção 5 do Bloco L (que morre com mensagem legível em vez de
   `55P04`), o cabeçalho dos dois arquivos, e o passo 2 de §11.6.
2. 🔴 **Seis RPCs `security definer`, e uma delas encerra compromisso.** Se uma
   guarda sumir num refactor, a função vira operação universal. Defesa: as cinco
   guardas comuns na **mesma ordem** nas seis, o **parâmetro único de
   identidade** (`0054:449-451`), a função de alçada extraída (§4.9.1) e os
   casos 5–8 do teste.
3. 🔴 **A dupla contagem `pedido → contrato → fatura`** (§8.4). Ninguém percebe
   até a fase de Faturamento — e aí o erro já está em produção com dado real.
   Defesa: a guarda de `periodicidade = 'unica'`, o aviso na tela com os números
   reais, e a dívida 151 levada ao dono **antes** de Faturamento começar.
4. 🔴 **O grant de coluna de `contratos`**, e ele falha **silenciosamente nos
   dois sentidos**: coluna esquecida na lista → o campo para de salvar com
   `42501`; coluna a mais → a trilha de auditoria vira ficção. Defesa: a
   asserção 8 do Bloco L (com as duas pernas), o caso 3 do teste e o passo 6 de
   §11.6. ⚠️ **E ele evapora com um `grant ... on all tables`** — dívida 153,
   irmã da 131, sem nenhuma defesa em código.
5. **O gatilho com uma perna só** (§4.8): a GUC sozinha autoriza qualquer
   alteração vinda de qualquer função `definer` desta fase. Um bug dentro de uma
   delas que mexesse noutro contrato passa. Defesa: as seis RPCs mexem **só** na
   linha que travaram com `for update`, e o caso 4 prova a fronteira.
   ⚠️ **E ele tem uma segunda saída, pequena e nomeada:** a exceção do
   `set null` (item 4 de §4.8), sem a qual apagar usuário, setor ou pedido
   devolveria `42501`. Ela deixa passar **zerar** um dos seis vínculos, nunca
   trocá-lo nem mexer em valor, status ou data. Dívida 166, e o caso 4 prova os
   dois lados.
6. **O registro de assinatura sem provedor** (§6.3) pode ser **lido como prova**
   por quem não leu esta spec. Defesa: a dívida 144, o texto **na própria tela**
   (*"registro interno — não substitui assinatura eletrônica qualificada"*) e o
   `comment on table`.
7. **`contratos` é legível por todo membro do espaço**, com valores (§4.10).
   É a dívida 72/82/162 de novo, e continua sendo desenho — mas aqui a linha traz
   `valor_periodo` de **todos** os clientes da empresa.
8. **`supabase/schema.sql` continua desatualizado** (reflete até a `0025`) e a
   lacuna cresce com quatro tabelas. PARTE 7 do roadmap; não bloqueia.
9. **`gate-frontend-design.sh` não foi encontrado em 01/09** (dívida 7).
   Escrever `impeccable` no brief das tarefas de UI (`docs/HARNESS.md:338-355`);
   **não confiar no hook**.

---

## 13. Dívidas que esta fase registra

Entram em `docs/ROADMAP-EMPRESA.md` na numeração **141–174** (a última hoje é a
140, `ROADMAP:2573`), em seção nova *"Da fase Contratos — o setor 6 inteiro
(05/09)"*. As **166–171** nasceram da revisão de 04/09 que consertou os doze
defeitos desta spec, e as **172–174** da **segunda** revisão, de 05/09 — cada uma
é o **preço** de um conserto, não um defeito remanescente.

⚠️ **E a 168 e a 170 mudaram de tamanho nessa segunda revisão** (não de número):
as duas prometiam uma saída — "Cancelar contrato" — que **não existia em tela
nenhuma** até §10.3 ganhar a seção 5 inteira. O que sobra nelas é o conserto
futuro, não o beco.

| # | Resumo |
|---|---|
| 141 | **As `0056`/`0057` não estão aplicadas em produção**, e **a ordem entre elas é obrigatória** (`55P04`). A prova de que o verbo entrou no Admin é comportamental (§11.6, passo 5), não de catálogo |
| 142 | 🔴 **`gerir_contratos` cria E aprova (`6.2`)** — não há segregação entre quem redige e quem aprova. O conserto é um segundo verbo, e um segundo verbo é **outro par de migrations**. É a primeira pergunta que eu levaria ao dono |
| 143 | 🔴 **O bucket `contratos` do Storage é gate próprio do dono** — bucket + 3 policies, molde do `notas` (aplicado em 25/08). Sem ele, `arquivo_path` fica nulo e o anexo do documento assinado **não existe** |
| 144 | 🔴 **Não há provedor de assinatura eletrônica (`6.3`)** — sem hash, sem carimbo de tempo, sem certificado, sem não-repúdio. O que existe é registro interno. A fase própria e **exatamente o que mudaria** estão em §6.3 |
| 145 | **Não há agendador:** o aviso D-90 (`6.4`) é derivado na leitura e **ninguém é notificado**. Nenhum e-mail, nenhum push |
| 146 | **Nada encerra contrato sozinho no vencimento** (`6.7`): "vencido" é selo derivado; encerrar é ato humano com motivo |
| 147 | **`dia_vencimento` é limitado a 28**, e um contrato vindo de pedido cuja primeira parcela vence dia 31 grava 28 — divergência silenciosa entre a parcela e a cobrança |
| 148 | **Teto de 120 cobranças por geração de plano** e horizonte de 12 meses para vigência indeterminada (§8.2). Contrato de 15 anos exige gerar duas vezes |
| 149 | 🔴 **O aditivo NÃO regenera o plano de cobrança** — reajustar muda `valor_periodo`, e as cobranças futuras já geradas guardam o valor antigo (o snapshot). Quem regenera é a pessoa, avisada pela tela |
| 150 | **O reajuste não tem prévia no cliente** — o valor novo só aparece depois de gravar. É o preço de **não** duplicar a regra num segundo idioma (dívida 103); custo de UX aceito e nomeado |
| 151 | 🔴 **Dupla contagem `pedido → contrato → fatura`** (§8.4): contrato vindo de pedido cujas parcelas já viraram contas a receber, com periodicidade trocada à mão, planeja de novo o mesmo dinheiro. O banco **não bloqueia**, por escolha |
| 152 | **`contrato_cobrancas` não é fatura, e `uq_contrato_cobrancas_espaco_id` nasce SEM USO** — alvo da FK de Faturamento. E a guarda de regeneração (§8.3) precisará da perna `not exists (... faturas ...)` que hoje não pode existir |
| 153 | 🔴 **Os grants de COLUNA de `contratos` evaporam com um `grant ... on all tables in schema public`**, sem erro nenhum — irmã da 131 e da advertência da `0021:212`. **Nenhum código impõe isso**; a defesa é a proibição escrita |
| 154 | **A dívida 119 foi cobrada de novo:** o verbo novo obrigou a mexer na lista do Admin (`migration-0050.spec.ts:78`) e nas duas contagens de checkbox. Continua sem fonte única |
| 155 | **22 asserções de contagem de nav em 9 arquivos, mais 1 limite de laço e 2 de posição** (§10.1) — o preço fixo de cada aba nova. Um helper `TOTAL_DE_ITENS_DA_NAV` resolveria; não foi feito aqui |
| 156 | **O predicado de alçada+setor foi EXTRAÍDO para as RPCs e CONTINUA COPIADO nas policies** (§4.9.1), por performance (`in (select ...)` é InitPlan; função por linha não é). A assimetria é deliberada e tem de sobreviver ao próximo "simplificador" |
| 157 | **Sem `atualizado_em`** nas quatro tabelas novas — mesma razão das dívidas 75, 84, 109 |
| 158 | **Os tipos das quatro tabelas e das seis RPCs em `database.ts` são escritos à mão** — dívidas 93/110 repetidas |
| 159 | **Editar rascunho não deixa rastro.** A trilha começa na análise: quem mudou o valor de um rascunho três vezes antes de enviar não aparece em lugar nenhum |
| 160 | **`indice_reajuste` é texto livre** — não há tabela de índices nem série histórica; o sistema **não calcula** reajuste, ele registra o percentual que a pessoa digitou |
| 161 | **Contrato não tem itens** — o objeto é texto livre, espelho de `pedido_itens.descricao` (dívida 123: não há catálogo de produtos neste banco) |
| 162 | **`contratos` é legível por todo membro do espaço, com valores** — transversal como `projetos` e `oportunidades`, mas com o valor de cada cliente à vista |
| 163 | **`renovacao_automatica` é um booleano que não renova nada** — registro do combinado, insumo do `9.4` (setor 9, fora desta fase) |
| 164 | **Não há versionamento de minuta nem cláusula padrão** (`17.1`) — o setor 17 (Jurídico) está **fora de escopo** por decisão do dono |
| 165 | **`supabase/schema.sql` continua desatualizado** e a lacuna cresce com quatro tabelas |
| 166 | 🔴 **O gatilho de congelamento tem uma exceção para o `set null` das FKs (§4.8, item 4)**, e ela é acoplada por lista: `c_vinculos` precisa nomear **exatamente** as colunas com FK `on delete set null`. FK nova sem entrada lá faz `auth.admin.deleteUser`, apagar setor e apagar pedido voltarem a falhar com `42501`. A brecha aceita em troca: uma função `definer` pode **zerar** um vínculo sem a GUC (nunca trocá-lo, nunca mexer em valor ou status) |
| 167 | **A primeira cobrança pode vencer antes de `data_inicio`** (§8.2): a competência é rótulo de mês, então um contrato que começa em 20/09 com vencimento dia 10 gera `01/09` vencendo em `10/09`. A tela avisa e deixa escolher o mês seguinte; o banco não distingue mensalidade antecipada de erro de operação |
| 168 | **Contrato `'aprovado'` e não assinado com valor errado não tem conserto** (§7.2): o cliente não alcança a linha, nenhuma RPC volta a `'rascunho'` e o aditivo exige `'vigente'`. **Não fica preso** — a ficha oferece "Cancelar contrato" (§10.3, seção 5) —, mas a saída é **cancelar e redigir outro**, perdendo o número e a trilha. O conserto certo é uma transição `aprovado → rascunho` com parecer, numa fase futura |
| 169 | 🔴 **`status = 'vigente'` não quer dizer "em vigor hoje"** (§6.4, §7.1): quem começa no futuro fica `'vigente'` com `vigente_desde` à frente, e "a iniciar" é **derivado** porque não há agendador para virar a chave. **Todo consumidor — Faturamento inclusive — tem de ler `vigente_desde`**; um `where status = 'vigente'` cru fatura contrato que ainda não começou |
| 170 | **Rascunho devolvido não se apaga** (§4.10): a policy de `delete` exige `analisado_em is null`, para o autor não apagar a própria reprovação. Livrar-se dele exige `encerrar_contrato` (vira `'cancelado'`), e a tela troca "Apagar" por "Cancelar contrato" — **e o endereço dessa troca é §10.3, seção 5**, escrita em 05/09. O que resta de dívida é o ritual: sair de um rascunho devolvido custa motivo e data, e o registro fica para sempre |
| 171 | **A prévia de "N cobranças serão canceladas" é calculada na tela** (§11.1, §9.1, §8.3), sobre a lista já carregada — **não há RPC de prévia**, e não pode haver uma que seja a própria RPC de efeito. O número pode divergir se alguém gerar plano noutra aba; o retorno da RPC mostra o número real depois |
| 172 | **Precisão de coluna × teto de `check`:** `contrato_aditivos.percentual` era `numeric(5,2)` com `check (<= 1000)` — o valor do teto **não cabia no tipo**, e `1000` (ou o `10000` do dedo escorregado) dava `22003` antes de a regra falar. Corrigido para `numeric(7,2)` (§4.6); **acima de 99.999,99 o `22003` volta**, e a única defesa é o `max` do campo no diálogo. A regra que fica: coluna com teto escrito precisa de precisão maior que o teto |
| 173 | **Não existe cancelamento programado** (§9.1, guarda 7): encerrar um contrato em curso aceita data futura, cancelar um que nunca vigorou **não** — o teto é hoje, porque uma data futura em `encerrado_em` seria a data de um fato que não aconteceu. Quem combinou a desistência para a semana que vem registra na semana que vem |
| 174 | **O "escopo vigente" não é coluna** (§7.2): o aditivo de `'escopo'` **não toca `contratos.objeto`**, para não destruir o objeto legal original com uma nota pontual. O escopo de hoje é `objeto` + os aditivos de escopo, montado **na ficha** (§10.3, seção 1); quem consultar `contratos.objeto` em SQL lê o texto original. Uma coluna `objeto_vigente` materializada seria a fase que decide como versionar texto — ninguém pediu |

---

## 14. Assumido, revisar — o que o dono **não** decidiu

> Cada bloco é uma pergunta que teria ido a `AskUserQuestion`. Reverter antes da
> implementação é barato; o custo depois está anotado.

**1. O contrato carrega SETOR?**
· Assumido: **sim** — `contratos.setor_id`, herdado do pedido ou escolhido no
avulso, com a perna de setor em seis RPCs e três policies.
· Por quê: sem ele, um gerente de escopo `setor` enxerga e **encerra** contrato
de outro setor — e a fase 1 de Vendas fechou esse eixo em quatro lugares
justamente porque *"as duas brechas já medidas neste repo nasceram de um eixo
que existia e que uma policy não olhava"*.
· Descartado: transversal, como `projetos` e `oportunidades` (`0051:94-100`,
`0052:25-28`), que é o precedente **mais recente** e vai na direção oposta.
· Custo de reverter: **médio hoje** (uma coluna, uma perna em nove lugares),
**alto depois** — tirar um eixo de policy é a operação que a `0047` provou ser
delicada.

**2. Quem aprova é quem redige?**
· Assumido: **sim** — `gerir_contratos` faz as duas coisas.
· Por quê: um segundo verbo custa **outro par de migrations** (`55P04`), e a
revelação de preferência do dono na fase anterior foi *"menos risco de travar
venda legítima"* (D2 daquela fase). O controle fica **detectivo**: a tela mostra
quem redigiu e quem aprovou, lado a lado.
· Custo de reverter: **médio** — o verbo novo é barato em SQL e caro em ritual
(duas migrations, três listas de teste, dois contadores de checkbox).

**3. `status` é enum, contra a doutrina da `0051`?**
· Assumido: **sim**, enum `status_contrato` de seis valores.
· Por quê, em uma frase: **rescisão é inexprimível por datas** (§4.2).
· Custo de reverter: **alto** — a máquina de estados inteira depende dele.

**4. `valor_periodo` é o valor de cada cobrança, não o total?**
· Assumido: **sim**, e o **nome da coluna** é a defesa.
· Descartado: `valor_total` com uma coluna `numero_de_parcelas` (duas fontes
para o mesmo número, e a terceira é a vigência) e `valor_total` com a
mensalidade derivada (divisão com resto, o problema do centavo de novo).
· Custo de reverter: **baixo hoje** (renomear coluna com a tabela vazia),
**alto depois** (dado real gravado sob duas interpretações).

**5. Um enum novo e quatro `check (x in (...))`?**
· Assumido: enum só para `status_contrato`; `periodicidade`, `motivo`, `parte` e
`via` em `text` + `check`.
· Por quê: acrescentar valor a um `check` é **uma** migration; a um enum, um
par. E as quatro listas vão crescer.
· Custo de reverter: baixo nos dois sentidos.

**6. A assinatura tem duas partes fixas (empresa e cliente)?**
· Assumido: **sim**, PK `(espaco_id, contrato_id, parte)`.
· Por quê: cobre o caso normal com integridade de graça (uma assinatura por
parte, correção por `on conflict`).
· ⚠️ **Não cobre**: testemunhas, interveniente-anuente, contrato com três
partes. Os três existem no mundo.
· Custo de reverter: **médio** — trocar a PK por `id` + unique parcial, e a RPC
ganha um parâmetro.

**7. O documento assinado exige bucket novo (gate do dono)?**
· Assumido: **sim**, bucket `contratos`, molde do `notas`.
· Descartado: reusar o bucket `notas` (as policies dele são por transação —
`<espaco>/<transacao>/`, `services/anexos.ts:41-52` — e um contrato não é
transação; reusar exigiria reescrever policy de Storage em produção, que é
justamente o que não se faz de carona).
· Custo de reverter: baixo (a coluna fica nula e a UI esconde o campo).

**8. Encerrar CANCELA as cobranças futuras em vez de apagá-las?**
· Assumido: **cancela** (`cancelada_em`), no molde de
`pedido_comissoes.cancelada_em`.
· Por quê: é a D3 aplicada ao plano — *"por que sumiram cinco cobranças?"*
precisa de resposta.
· Custo de reverter: baixo.

**9. O vencimento cai no MÊS da competência?**
· Assumido: **sim** — competência de setembro vence em setembro, no dia
combinado (§8.2).
· ⚠️ O arranjo "vence no mês seguinte" existe e **não** está nesta fase.
· Custo de reverter: **baixo hoje** (uma coluna `meses_de_defasagem` e um
`+ interval`), **médio depois** (planos já gerados com a outra regra).

**10. "Em andamento" inclui rascunho?**
· Assumido: **sim** — o recorte padrão é tudo que não é encerrado nem cancelado.
· Por quê: rascunho parado é o que precisa aparecer.
· Custo de reverter: baixo (é uma lista de status no serviço).

> As **três** abaixo entraram em 04/09, na revisão que consertou os doze
> defeitos desta spec. Elas não são desenho novo: são perguntas que a redação
> anterior **deixava em aberto**, e que um implementador responderia sozinho —
> cada uma de um jeito diferente do outro implementador.

**11. Aditivo só em contrato `'vigente'`?** (§7.2)
· Assumido: **sim** — guarda 5 é `status <> 'vigente'` → `42501`.
· Por quê: aditivo é alteração de contrato **em vigor**; antes disso, mudar o
valor é editar o rascunho, e o "valor anterior" que o aditivo materializa seria
um valor que nunca cobrou nada.
· Descartado: `('aprovado','vigente')`, que compraria o conserto do contrato
aprovado-e-errado ao preço de aditivos sobre contratos que nunca vigoraram; e
"qualquer um menos os terminais", que deixaria **aditar rascunho**.
· Custo de reverter: **baixo** — é um `in (...)` na guarda, e nenhum dado
gravado muda de significado. Dívida 168.

**12. "A iniciar" é derivado, e não um sétimo valor do enum?** (§6.4, §7.1)
· Assumido: **derivado** de `status = 'vigente' and vigente_desde > hoje`.
· Por quê, em uma frase: **não há agendador** para virar a chave no dia do
início, e estado materializado sem quem o reconcilie é a armadilha de
`metas.status`.
· Custo de reverter: **baixo hoje** (o enum nasce nesta migration; acrescentar
valor antes de aplicar não custa nada), **alto depois** (`alter type add value`
= outro par de migrations, `55P04`) — **e continuaria sem quem virasse a
chave**, que é a objeção de fundo. Dívida 169.

**13. A primeira competência pode ser o mês do início, mesmo começando dia 10?**
(§8.2)
· Assumido: **sim** — a guarda compara com `date_trunc('month', data_inicio)`.
· Por quê: competência é **rótulo de mês**; a alternativa fazia o mês de início
de todo contrato que não começa dia 1 sumir do plano.
· ⚠️ Custo: a primeira cobrança pode vencer antes do início da vigência, e o
banco não distingue isso de mensalidade antecipada — a tela avisa. Dívida 167.
· Custo de reverter: baixo (é a guarda e o texto do aviso).

> As **três** abaixo entraram em 05/09, na **segunda** revisão. Duas delas
> (14 e 16) são escolhas entre alternativas defensáveis; a 15 é a que mais
> mudaria a cara do dado, e é a que eu levaria primeiro.

**14. O teto de percentual do aditivo continua `1000`?** (§4.6)
· Assumido: **sim, e o TIPO é que alargou** — `numeric(7,2)`, para o `check` ser
o único a recusar.
· Por quê: `1000%` é um redondo que uma pessoa reconhece como limite arbitrário;
`999,99` (a alternativa, baixar o teto até caber em `numeric(5,2)`) não é
decisão de domínio nenhuma, é o maior número que coube.
· ⚠️ Custo: acima de 99.999,99 o `22003` cru volta, e a defesa passa a ser o
`max` do campo na tela. Dívida 172.
· Custo de reverter: **baixo hoje** (a coluna nasce nesta migration), **caro
depois** — `alter column type` em tabela com dado.

**15. O aditivo de escopo mexe em `contratos.objeto`?** (§7.2)
· Assumido: **não, o objeto fica intacto** — o texto vive só em
`contrato_aditivos.observacao`, e o escopo vigente é leitura da ficha.
· Por quê: substituir destruiria o objeto legal original (nada versiona essa
coluna), e concatenar faria um blocão em que, depois do terceiro aditivo,
ninguém separa mais o que veio de qual documento nem desde quando vale.
· ⚠️ Custo: **`contratos.objeto` lido em SQL é o texto original, não o vigente**
— e é a coluna que uma fase futura (Faturamento, Jurídico) pegaria primeiro.
Dívida 174.
· Custo de reverter: **médio** — reverter para "concatena" é uma linha na RPC,
mas só vale para os aditivos futuros; os já gravados não voltam para dentro do
`objeto` sem uma migration de dado.

**16. Vigência indeterminada gera 12 cobranças, não 13?** (§8.2)
· Assumido: **12** — `v_fim := primeira_competencia + 11 meses`, parada `<=`.
· Por quê: a primeira competência **já é a primeira das doze**, e "horizonte de
um ano" com treze mensalidades é uma frase que se contradiz. A redação anterior
dizia "doze meses a partir da primeira" e deixava o `<` × `<=` em aberto — as
duas leituras estavam na spec ao mesmo tempo, e a errada não daria erro nenhum:
daria uma 13ª mensalidade cobrada de um contrato de um ano.
· Custo de reverter: baixo (é o `interval` e a asserção do caso 8).

---

## 15. Fecho

Portão verde (§11.5), `RETOMAR-AQUI.md` e a memória da temporada atualizados, as
dívidas 141–174 registradas (§13), a divergência de plano (se houver) numa seção
própria do relatório (regra 4 do `docs/HARNESS.md:147`). **Push e aplicação em
produção só com o dono mandando.**

E, antes de qualquer implementação: **a §14, uma pergunta por vez** — começando
pela **2** (quem aprova é quem redige, dívida 142), pela **1** (o contrato
carrega setor) e pela **4** (o significado de `valor_periodo`), que são as três
que mais mudam o produto e as três mais caras de reverter depois.

### Roteiro manual do dono — 7 passos, um por microprocesso

1. **Gerar dos dois jeitos** (`6.1`, D1). Em **Vendas → Pedidos**, num pedido
   aprovado, clicar **"Gerar contrato"**: o rascunho nasce em **Contratos** com
   o cliente, o **valor já descontado** (confira: é o total das parcelas, não o
   cheio) e o **setor do pedido**. Depois, em Contratos, **"Novo contrato"** e
   criar um **avulso**, escolhendo o cliente e digitando os valores. **Os dois
   têm de aparecer na mesma lista, com a mesma cara.** Se o avulso pedir um
   pedido, pare a fase — a D1 diz que ele nasce sozinho.
2. **A análise que devolve** (`6.2`). No rascunho, **"Enviar para análise"**;
   depois **"Devolver"** com um parecer. O contrato **volta para rascunho**, o
   parecer aparece na ficha e **ele continua sem número**. Reenviar e
   **"Aprovar"**: agora ele ganha **o número 1**. **Se o devolvido tiver
   consumido um número, pare a fase** — sequência de contrato com buraco é a
   primeira coisa que um auditor pergunta.
3. **A assinatura, e o que ela não é** (`6.3`). Registrar a assinatura da
   **empresa** (nome, via "e-mail", data de ontem): o contrato continua
   **aprovado**. Registrar a do **cliente**: ele vira **vigente**. Confira que a
   ficha diz, em algum lugar visível, que **isto é registro interno e não
   substitui assinatura eletrônica qualificada** — se não disser, pare: é a
   dívida 144 virando promessa falsa.
4. **O anexo** (`6.3`, só se o gate do Storage estiver aberto). Anexar um PDF
   qualquer na assinatura do cliente e reabrir a ficha: o arquivo abre. **Se o
   gate não estiver aberto, o campo não pode nem aparecer** — botão que devolve
   erro é pior que botão ausente.
5. **A vigência e o aviso** (`6.4`). Pôr `data_fim` para daqui a **60 dias**
   (com aviso de 90): a lista mostra **"vence em 60 dias"**. Pôr para daqui a
   **300**: o aviso **some**. **Se o aviso aparecer nos dois casos, pare** — o
   selo não está olhando `aviso_dias`.
6. **O plano e o reajuste** (`6.6`, `6.5`). Trocar a periodicidade para
   **mensal**, valor **R$ 1.000**, vencimento dia **10**, vigência de 12 meses,
   e **"Gerar plano"**: aparecem **12 cobranças**, dia 10 de cada mês, somando
   **R$ 12.000,00**. Depois, registrar um **aditivo de reajuste de 10%**: o
   valor do contrato vira **R$ 1.100** e **as 12 cobranças continuam em
   R$ 1.000** — com o aviso na tela de que há cobranças futuras no valor
   anterior. **Se as cobranças mudarem sozinhas, pare a fase**: o snapshot é o
   que impede o passado de ser reescrito.
7. **O encerramento que não some** (`6.7`, D3). **"Encerrar"** com motivo
   **rescisão**, data de hoje e a obrigação *"confidencialidade por 5 anos"*.
   Confirmar — a caixa tem de dizer **quantas cobranças futuras serão
   canceladas** antes do clique. Depois: o contrato **sai da lista padrão**,
   aparece em **"Encerrados"** com motivo, data e as obrigações, e as cobranças
   futuras aparecem **riscadas, não sumidas**. **Se o contrato desaparecer da
   busca, ou se as cobranças forem apagadas, pare a fase** — é a D3 inteira
   sendo desfeita.
