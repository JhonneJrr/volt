# Vendas — política, cadastro definitivo, comissão e handoff (fase 2)

**Data:** 2026-09-04 · **Setor do mapa:** `5` Vendas (pedido e comissão),
`docs/MAPA-DE-PROCESSOS.md:59-60` · **Microprocessos:** `5.2` conferência da
política comercial · `5.5` cadastro definitivo do cliente · `5.6` apuração de
comissão · `5.7` handoff para operações · **Caminho:** arquitetural (uma
migration, **cinco** tabelas novas, **oito** colunas novas em `clientes`,
**três** gatilhos — um `AFTER UPDATE` em `pedidos` e dois em
`cliente_documentos` —, **cinco** funções `security definer`, duas sub-abas
novas e o diálogo de cliente reformulado) · **Base:** as cinco decisões do
dono de 04/09 (§2), sobre a fase 1 de Vendas já entregue e **aplicada em
produção** (`supabase/migrations/0054_vendas.sql`, dívida 100,
`docs/ROADMAP-EMPRESA.md:2514`).

> ## ⚠️ O que esta fase tem de diferente da fase 1
>
> A fase 1 escreveu do zero. **Esta fase escreve em volta de código que já está
> em produção e é imutável.** A `0053` e a `0054` foram aplicadas; nenhuma linha
> delas pode ser reescrita. Tudo o que esta fase acrescenta tem de **encaixar por
> fora**: gatilho novo em vez de função republicada, tabela nova em vez de coluna
> em tabela existente, predicado copiado em vez de predicado alterado.
>
> Isso não é conservadorismo: é a leitura direta do gatilho
> `trg_pedido_aprovado_e_imutavel` (`supabase/migrations/0054_vendas.sql:379-385`,
> gatilho em `:424-427`), que **recusa com `42501` qualquer `update` numa linha
> de pedido não-rascunho** fora da forma exata `aprovado → cancelado` com a GUC
> `vendas.motor` ligada. Um implementador que tentar guardar o vínculo do handoff
> em `pedidos.projeto_id` vai levar `42501` **e o erro estará certo** — §7.3.
>
> **Esta fase fecha o setor 5.** Nada foi implementado. Nenhum teste rodou,
> nenhuma migration escrita. Esta spec **não** é o plano — o plano vem depois,
> em `docs/superpowers/plans/`.

---

## 1. Por que

O setor **5 — Vendas** tem hoje **três** dos sete microprocessos cobertos
(`5.1`, `5.3`, `5.4`, pela fase 1). Os quatro que faltam são justamente os que
transformam um pedido num **fato de gestão**:

| O que falta hoje | Consequência medida |
|---|---|
| **`5.2` conferência da política** | O verbo `aprovar_desconto` é **binário**: quem o tem aprova 90%. Está escrito como dívida 101 (`docs/ROADMAP-EMPRESA.md:2515`) e a própria fase 1 chamou de *"a dívida mais provável de o dono cobrar"* (`2026-09-04-vendas-fase1-design.md:1864-1865`) |
| **`5.5` cadastro definitivo** | `clientes` é cadastro **provisório**: sem documento, sem endereço, sem município (`supabase/migrations/0052_comercial.sql:14-23`, dívidas 78 e 79, `docs/ROADMAP-EMPRESA.md:2456-2457`). `10.4` (fatura) e `11.4` (NFS-e) não têm de onde ler |
| **`5.6` apuração de comissão** | Um pedido aprovado gera dinheiro a receber e **nenhum registro de quanto o vendedor ganhou com ele**. O `uq_pedidos_espaco_id` (`0054:242`) foi criado na fase 1 **para ser o alvo da FK desta fase** e está sem uso |
| **`5.7` handoff para operações** | `projetos` existe desde a `0051` e **nada** liga uma venda a um projeto. Um pedido aprovado é o gatilho natural de uma OS (`7.1` do mapa), e hoje o usuário redigita |

**A lacuna concreta que ela fecha.** Hoje, aprovado o pedido #7 de R$ 30.000 em
30/60, o sistema sabe **duas** coisas: que existem duas contas a receber e quem
aprovou o desconto. Não sabe **quanto a empresa deve de comissão**, **quanto já
pode pagar**, **se aquele desconto passou do teto** nem **qual projeto nasceu
dali**. Ao fim desta fase, sabe as quatro.

**E uma quinta coisa, que não é microprocesso e entrou por ordem do dono em
04/09** (*"integra na fase 2 então, fica mais organizado"*): a **correção do
privilégio padrão** (§4.0.1). A auditoria daquele dia mostrou que
`pedido_parcelas` está em produção com `insert`, `update` e `delete` liberados
para `authenticated` — protegida só pela ausência de policy — e que a causa é um
`alter default privileges` da `0016` que faz **toda tabela nova nascer aberta à
escrita**. Ela entra aqui em vez de virar migration própria por um motivo que
não é organização: **esta fase cria duas tabelas seladas** (`pedido_comissoes`,
`pedido_projetos`), e sem a correção elas nasceriam com o mesmo defeito.

---

## 2. As cinco decisões do dono (04/09) — **fechadas, não re-litigar**

| # | Decisão | Consequência que a spec carrega |
|---|---|---|
| **D1** | **Os quatro microprocessos de uma vez.** Esta fase fecha o setor 5: `5.2`, `5.5`, `5.6` e `5.7` | Uma migration só (§4.0), duas sub-abas novas (§9.1), e **nenhum** verbo novo no enum — o que evita o par de migrations do `55P04` que a fase 1 pagou (§4.0) |
| **D2** | **A política comercial REGISTRA, mas não recusa.** Existe teto de desconto configurado; a tela **avisa** quando o desconto passa dele; o banco **NÃO bloqueia**. O verbo `aprovar_desconto` continua binário | Motivo do dono, por extenso: **menos risco de travar venda legítima**, e **não mexe na função de aprovação que já está em produção**. **Consequência aceita: o controle segue DETECTIVO, não preventivo** — quem tem o verbo continua aprovando 100% de desconto, e o que a fase entrega é o **registro** de que aquilo passou do teto, carimbado no instante da aprovação (§5). É esta decisão que torna possível **não republicar `aprovar_pedido`** (§4.0, §6.2) |
| **D3** | **Comissão devida na APROVAÇÃO, liberada conforme as parcelas são RECEBIDAS.** A tela dá os dois números: quanto a empresa já deve, e quanto já pode pagar | Espelha a lei brasileira: a comissão fica devida quando o negócio é ultimado, e o pagamento acompanha a ordem de recebimento na venda parcelada. **Ordem explícita do dono: não inventar gatilho novo em `transacoes`** — o quanto foi recebido é **derivado** do estado das parcelas que já existem (§6.4). Governa: `pedido_comissoes` materializa o **devido**; o **liberado** nunca é materializado |
| **D4** | **Percentual FIXO por pessoa, com padrão do espaço.** Cada vendedor tem o seu; quem não tem cai no padrão configurado uma vez para a empresa | Duas tabelas: `vendas_politica` (uma linha por espaço, o padrão) e `vendas_comissionados` (uma linha por pessoa). **Escalonamento por faixa fica registrado como fase futura** (dívida 126) |
| **D5** ⚠️ *assumida por mim na conversa, marcada para o dono revisar* | **A comissão incide sobre o valor do pedido DEPOIS do desconto** (o líquido), não sobre o bruto | Justificativa: a lei presume o valor **bruto**, e a prática aceita o **líquido desde que acordado**; no Volt o **próprio vendedor pode ter alçada de desconto** (`aprovar_desconto`, e um pedido sem desconto ele aprova sozinho — `0054:550-556`), então comissionar sobre o bruto faria o desconto **não custar nada a ele**. A escolha entre bruto e líquido vira **configuração do espaço numa fase futura**, e isso entra como **dívida 122** |

### 2.1 O que estas cinco decisões **não** decidiram

Tudo o mais nesta spec é meu, está marcado **assumido, revisar** no ponto e
reunido em §14. As quatro de maior consequência, para o dono não descobrir
lendo código:

1. **Quem é o comissionado de um pedido** — assumo `pedidos.criado_por` (quem
   emitiu), e não `oportunidades.responsavel_id` (§6.3).
2. **Onde o teto de desconto mora** — assumo **por espaço**, não por cargo
   (§5.2). Por cargo seria um **quarto eixo** na hierarquia, exatamente o que a
   fase 1 recusou (`2026-09-04-vendas-fase1-design.md:999-1004`).
3. **O recorte do documento do cliente** — assumo **tabela irmã com RLS
   própria**, não coluna em `clientes` (§8.2).
4. **Quem pode disparar o handoff** — assumo **a mesma alçada de aprovar**, o
   que é uma **mudança real de privilégio**: quem tem `aprovar_desconto` passa a
   criar `projetos`, coisa que a `0051` reservava ao dono (§7.4).

---

## 3. O que já existe, é imutável, e como esta fase encaixa

Toda afirmação abaixo vem de arquivo aberto.

| Fato | Evidência | O que a fase 2 faz com ele |
|---|---|---|
| `pedidos`/`pedido_itens`/`pedido_parcelas` existem, com RLS | `0054:113-165`, `:274-311`, `:901-903` | **Não altera nenhuma** |
| `aprovar_pedido(uuid)` insere N transações e carimba o pedido | `0054:452-704`; guarda 10 em `:692-701` | **Não republica** (§4.0) |
| `cancelar_pedido(uuid)` apaga as pendentes e carimba `cancelado` | `0054:735-878` | **Não republica** |
| Pedido não-rascunho é **imutável**, exceto `aprovado → cancelado` com a GUC `vendas.motor` | `0054:379-385` | **Decide o desenho do vínculo do handoff** (§7.3) |
| `pedido_parcelas.valor` é o valor **materializado** de cada parcela | `0054:298-302` | **É a base da comissão** — não recalculo o rateio (§6.2) |
| `pedido_parcelas` **não tem policy de escrita** | `0054:1049-1062`; aviso 4 do cabeçalho, `:43-49` | Molde copiado para `pedido_comissoes` (§4.10) |
| `pedido_parcelas.transacao_id` é FK **simples** | aviso 2 do cabeçalho, `0054:22-35` | Cuidado herdado 1 (§10) |
| `uq_pedidos_espaco_id` nasceu como **alvo de FK da fase 2** | `0054:238-242` | **Usado agora**, por `pedido_comissoes` e `pedido_projetos` |
| `uq_projetos_espaco_id` nasceu como alvo de FK da fase 2 de Projetos | `0051:68-75` | **Usado agora**, por `pedido_projetos` |
| `clientes` é cadastro provisório, escrita **só do dono** | `0052:14-23`, `:223-240` | `ALTER TABLE` de endereço; escrita continua do dono (§8.4) |
| `projetos` tem escrita **só do dono** | `0051:83-85`, `:108-125`; `services/projetos.ts:8-16` | **A RPC do handoff contorna isso** — e o risco vai escrito (§7.4) |
| `espaco_membros` **não tem policy de INSERT nem de UPDATE** | `0022_tenancy.sql:253-257` (só `select, delete`) | Por isso o percentual por pessoa **não pode** morar lá (§6.3) |
| O enum `permissao_cargo` tem **dez** valores | `0030:45-51` + `0042:24-25` + `0053:24`; espelho em `app/src/lib/permissoes.ts:43-54` | **Continua com dez** (§4.0) |

---

## 4. Schema — **uma** migration, `0055_vendas_fase2.sql`

### 4.0 Por que UMA, e quando seriam duas

A fase 1 precisou de duas (`0053` + `0054`) por um motivo só: `aprovar_desconto`
era `alter type ... add value` num enum **existente**, e o Postgres recusa usar
o valor novo na mesma transação (`55P04`) — o cabeçalho da `0042:4-10` diz isso
literalmente e manda o `alter type` ficar sozinho, numa migration anterior.

**Esta fase não acrescenta verbo nenhum.** Ela reusa `aprovar_desconto`,
palavra por palavra, nas duas funções novas (§6.5, §7.4). Logo: **uma
migration**.

⚠️ **Se alguém decidir criar um verbo (`gerir_vendas`, `pagar_comissao`), a
regra volta a valer: `0055` com o `alter type` sozinho e nada mais, `0056` com o
resto.** Cuidado herdado 5. Não é preferência — é `55P04` no meio da aplicação,
no pior momento possível.

**O que a `0055` NÃO faz, e isto é a espinha dorsal do desenho:**

- **não** republica `aprovar_pedido` nem `cancelar_pedido` (as duas funções mais
  perigosas do repo, `0054:431-434`);
- **não** republica `preencher_setor_da_transacao()` (cuidado herdado 2 — por
  ela passa todo lançamento manual do app, `0054:60-68`);
- **não** insere, atualiza nem apaga **nada** em `transacoes` — logo o gatilho
  `trg_preencher_setor` (`0031:113-159`) **não é acionado por esta fase**, e a
  guarda 9a (`0054:688-690`) não tem irmã aqui. ⚠️ **Se uma fase futura
  precisar lançar a comissão como despesa em `transacoes`, ela reabre esse
  problema inteiro** e tem de ler a guarda 9a antes (dívida 125);
- **não** toca policy nenhuma de `transacoes`, de `pedidos`, de
  `pedido_itens` nem de `pedido_parcelas`.

⚠️ **Uma exceção, e só uma:** a `0055` **revoga privilégio de escrita** em
`pedido_parcelas` (§4.0.1). Isso não é policy — é `grant`/`revoke`, o outro
eixo. A tabela continua sem policy de escrita nenhuma, exatamente como a `0054`
a deixou; o que muda é que agora a ausência de policy deixa de ser a **única**
linha de defesa.

### 4.0.1 Bloco 0 — a correção do privilégio padrão, e ela vem PRIMEIRO

Origem: a análise de 04/09, `docs/superpowers/analises/2026-09-04-privilegios-padrao-e-pedido-parcelas.md`,
que o dono mandou integrar nesta fase em vez de virar migration própria.

**O defeito, em uma frase:** a `0016:95-96` deixou armado um
`alter default privileges ... grant select, insert, update, delete on tables to
authenticated`, então **toda tabela criada depois nasce com escrita liberada** —
e a `0054:1071` escreveu `grant select on pedido_parcelas`, acreditando que um
grant fino subtraía o que o default já tinha concedido. Não subtrai. Hoje, em
produção, `authenticated` tem `insert`, `update` e `delete` em `pedido_parcelas`.
A tabela só não é escrita porque **não tem policy** — a proteção é de uma perna
só, e o `CLAUDE.md` já avisava que essa perna quebra sozinha.

**Por que isto importa AQUI e não numa migration separada:** esta fase cria duas
tabelas com a mesma intenção de `pedido_parcelas` — `pedido_comissoes` e
`pedido_projetos`, ambas escritas só por gatilho ou RPC (§4.10). Sem esta
correção, **as duas nasceriam com o mesmo defeito**, e a `0055` estaria
repetindo o erro da `0054` no mesmo dia em que ele foi descoberto.

**Por isso o bloco vem ANTES de qualquer `create table` da migration:**
`alter default privileges` só rege tabela criada **depois** dele. Colocado no
topo, as cinco tabelas novas nascem `select`-only e recebem escrita apenas onde
o Bloco J a concede de propósito.

```sql
-- === Bloco 0: privilegio padrao, ANTES de qualquer create table =============
-- Causa raiz: 0016:95-96 concedia DML completo a toda tabela futura.
-- A partir daqui, tabela nova nasce so com `select` para `authenticated`;
-- escrita pelo cliente passa a ser DECLARACAO EXPLICITA de cada migration.
alter default privileges for role postgres in schema public
  revoke insert, update, delete on tables from authenticated;

-- `anon` continua sem privilegio nenhum por default (reafirmacao, ja era assim).
alter default privileges for role postgres in schema public
  revoke all on tables from anon;

-- Correcao cirurgica do caso ja materializado (0054:1071 concedeu `select` mas
-- nao revogou o que o default tinha dado). `select` fica intacto -- o app le
-- parcelas de forma aninhada, e as duas RPCs que escrevem aqui sao
-- `security definer`, entao rodam como `postgres` e nao sentem este revoke.
revoke insert, update, delete on table public.pedido_parcelas from authenticated;
revoke all                   on table public.pedido_parcelas from anon;
```

**O que isto custa às próximas fases, escrito para ninguém descobrir por
`42501` em produção:** toda migration futura que criar tabela destinada à
escrita pelo cliente **tem de declarar** `grant select, insert, update, delete
on public.<tabela> to authenticated`. As migrations `0030:165`, `0051:133`,
`0052:269` e `0054:1069` **já fazem isso** — a mudança não inventa disciplina
nova, ela apenas para de perdoar quem esquecer. O risco fica registrado como
dívida (§13): uma tabela de escrita legítima criada sem o grant explícito falha
em tempo de execução, não na aplicação da migration.

**O que esta correção NÃO protege:** um `grant ... on all tables in schema
public to authenticated` futuro reabre `pedido_parcelas` e tudo mais, sem erro
nenhum — exatamente como reabriria a proteção de coluna de `perfis` (`0021`).
`alter default privileges` rege **o futuro**; não é escudo contra o martelo em
massa. A proibição do `CLAUDE.md` continua sendo a única defesa contra isso.

**Arquivo em ASCII puro**, sem acento em lugar nenhum — inclusive nos
`comment on`. Cuidado herdado 3, na forma exata em que a fase 1 o registrou:
`raise exception U&'...'` **não compila** (a gramática do `RAISE` exige literal
simples como formato; medido no PGlite em 04/09, `42601`) — **todo texto
acentuado mora numa constante e vai por `'%'`**, molde literal de
`0054:372-377`.

### 4.1 Contraste do dinheiro e dos percentuais

Mesma regra da fase 1 (`CLAUDE.md`: *"Somas de dinheiro vão em centavos
inteiros"*), com uma diferença que precisa estar escrita:

| Coisa | Tipo | Por quê |
|---|---|---|
| `vendas_politica.desconto_teto_pct` | `numeric(5,2)` | Percentual, mesmo tipo e mesma faixa de `pedidos.desconto_pct` (`0054:140-142`) — os dois são comparados, e comparar tipos diferentes é como um centavo vira bug |
| `vendas_politica.comissao_pct_padrao` | `numeric(5,2)` | Idem |
| `vendas_comissionados.percentual` | `numeric(5,2)` | Idem |
| `pedido_comissoes.base` | `numeric(14,2)` | O valor do pedido **depois** do desconto (D5). Mesmo tipo de `transacoes.valor` (`schema.sql:220`) e de `pedido_parcelas.valor` (`0054:301`) |
| `pedido_comissoes.valor` | `numeric(14,2)` | `base × percentual / 100`, arredondado **uma vez** |
| `pedido_comissoes.teto_pct_vigente` | `numeric(5,2)` **nullable** | O **snapshot** do teto no instante da aprovação (§5.3). Nulo = não havia política cadastrada |
| **O "liberado"** | **não existe como coluna** | §6.4 — é derivado, e materializá-lo exigiria o gatilho em `transacoes` que a D3 proíbe |
| Toda soma no TypeScript | inteiro em centavos | Mas ⚠️ **a regra do rateio da comissão NÃO é reimplementada em TS** — §6.6 |

⚠️ **`NaN >= 0` é VERDADEIRO em `numeric`** — o check de faixa sozinho não barra
`NaN`. Toda coluna de dinheiro e de percentual desta fase leva **o par**, no
molde de `0054:140-142` e `0052:128-131`:
`check (x >= 0 and x <= 100)` **mais** `check (x <> 'NaN'::numeric)`.

### 4.2 Bloco A — `vendas_politica`: a política comercial do espaço

```sql
-- UMA LINHA POR ESPACO. A chave primaria E o espaco_id: nao existe "politica
-- numero 2" -- o que existiria numa fase futura e politica POR PRODUTO ou POR
-- CARGO, e ai a tabela e outra, com chave composta (ver a divida 123).
create table if not exists public.vendas_politica (
  espaco_id           uuid primary key
                        references public.espacos (id) on delete cascade,
  -- NULO E ESTADO LEGITIMO: "esta empresa nao definiu teto". A tela nao avisa
  -- nada, e `pedido_comissoes.acima_da_politica` nasce false. NAO cair para
  -- zero: teto zero significa "nenhum desconto e permitido", coisa MUITO
  -- diferente de "ninguem configurou".
  desconto_teto_pct   numeric(5,2)
                        check (desconto_teto_pct >= 0 and desconto_teto_pct <= 100)
                        check (desconto_teto_pct <> 'NaN'::numeric),
  -- D4: o padrao do espaco, usado por quem nao tem linha em
  -- `vendas_comissionados`. Nulo tambem e legitimo, e significa "sem comissao
  -- por padrao" -- a apuracao grava valor 0 e a linha existe do mesmo jeito.
  comissao_pct_padrao numeric(5,2)
                        check (comissao_pct_padrao >= 0 and comissao_pct_padrao <= 100)
                        check (comissao_pct_padrao <> 'NaN'::numeric),
  criado_em           timestamptz not null default now()
);
```

**Por que o teto mora no ESPAÇO e não no CARGO** — a decisão de §2.1 item 2,
com o porquê inteiro:

1. **Por cargo seria um quarto eixo na hierarquia**, depois de verbo, nível e
   escopo. A fase 1 recusou exatamente isso, com a razão escrita:
   *"As duas brechas já medidas neste repo nasceram exatamente de um eixo que
   existia e que uma policy não olhava"*
   (`2026-09-04-vendas-fase1-design.md:1000-1002`). A brecha 2 (`0047:4-9`) é
   literalmente *"o eixo simplesmente nao existia na tabela de suposicoes do
   spec"*.
2. **Por cargo obrigaria a reescrever as policies de `cargos`** (`0047:99-145`),
   que são o código mais delicado do motor de permissão, para uma coluna que
   **não autoriza nada** (D2: o banco não bloqueia). Reescrever policy de
   hierarquia para guardar um número informativo é o pior negócio possível.
3. **Por espaço é reversível barato:** virar "por cargo" depois é uma tabela
   nova com `(espaco_id, cargo_id)` e um `coalesce` de duas linhas na apuração.
   O contrário — tirar uma coluna de `cargos` — é caro.

**Assumido, revisar (§14 item 2).** Teto **por produto/serviço** não é sequer
possível hoje: `pedido_itens.descricao` é texto livre (`0054:279`), não há
catálogo de produtos. Dívida 123.

### 4.3 Bloco B — `vendas_comissionados`: o percentual por pessoa (D4)

```sql
create table if not exists public.vendas_comissionados (
  espaco_id  uuid          not null references public.espacos (id) on delete cascade,
  -- SEM FK COMPOSTA para espaco_membros: a PK de la e (espaco_id, usuario_id) e
  -- serviria, mas amarrar o percentual ao VINCULO faria o historico sumir
  -- quando alguem e removido do espaco (`on delete cascade` da PK). A FK vai
  -- para auth.users, com `on delete cascade` -- mesmo raciocinio de
  -- `oportunidades.responsavel_id` (0052:170-175) e de `transacoes.criado_por`
  -- (0023): auth.users nao tem espaco_id para casar numa composta.
  usuario_id uuid          not null references auth.users (id) on delete cascade,
  percentual numeric(5,2)  not null
               check (percentual >= 0 and percentual <= 100)
               check (percentual <> 'NaN'::numeric),
  criado_em  timestamptz   not null default now(),
  primary key (espaco_id, usuario_id)
);
```

**Por que NÃO uma coluna em `espaco_membros`** — e este é um fato de arquivo,
não preferência: `espaco_membros` **não tem policy de INSERT nem de UPDATE para
`authenticated`**. O grant é `grant select, delete on table public.espaco_membros
to authenticated` (`0022_tenancy.sql:253-257`), e o comentário logo acima diz
*"Sem INSERT/UPDATE: entrar e por convite (RPC), e mudar de papel nao existe
nesta fase"*. Guardar o percentual lá obrigaria **uma RPC `security definer`
nova só para escrever um número** — mais uma função dessas, na área mais
perigosa do repo, para economizar uma tabela de três colunas.

⚠️ **Uma linha aqui não implica vínculo ativo.** Alguém pode ter percentual
configurado e já ter sido desligado (`espaco_membros.ativo = false`, `0036`). A
apuração **não** checa vínculo: ela apura sobre `pedidos.criado_por`, e um
pedido que um ex-funcionário criou e a gerência aprovou **gera comissão devida**
— que é o comportamento correto no mundo (a comissão é do negócio ultimado, não
do crachá). **Assumido, revisar** (§14 item 4).

### 4.4 Bloco C — `pedido_comissoes`: a apuração, uma linha por aprovação

```sql
create table if not exists public.pedido_comissoes (
  id                uuid          primary key default gen_random_uuid(),
  espaco_id         uuid          not null references public.espacos (id) on delete cascade,
  -- UMA linha por pedido. O unique e o que faz o gatilho ser IDEMPOTENTE
  -- (`on conflict do nothing`, Bloco E).
  pedido_id         uuid          not null,
  -- NULLABLE, `on delete set null`, pelo MESMO motivo de `pedidos.criado_por`
  -- (aviso 3 do cabecalho da 0054, :37-41): `not null` obrigaria `restrict` na
  -- FK para auth.users e QUEBRARIA `auth.admin.deleteUser` -- a armadilha do
  -- Bloco B2 da 0032 (0032:451-463). A apuracao sobrevive a conta apagada; o
  -- valor continua sendo um fato da empresa.
  beneficiario_id   uuid,
  -- === O QUE FOI APURADO (D3: devido na aprovacao) =========================
  -- A BASE E A SOMA DAS PARCELAS JA MATERIALIZADAS -- ver o Bloco E e a §6.2.
  -- Isso e D5 (comissao sobre o LIQUIDO) sem reimplementar nada: o desconto ja
  -- foi aplicado pela guarda 7 de aprovar_pedido (0054:597-602) antes de o
  -- rateio gravar as parcelas.
  base              numeric(14,2) not null
                      check (base >= 0) check (base <> 'NaN'::numeric),
  percentual        numeric(5,2)  not null
                      check (percentual >= 0 and percentual <= 100)
                      check (percentual <> 'NaN'::numeric),
  valor             numeric(14,2) not null
                      check (valor >= 0) check (valor <> 'NaN'::numeric),
  -- === O REGISTRO DA POLITICA (5.2, D2) ====================================
  -- O SNAPSHOT do teto no instante da aprovacao. Nulo = nao havia politica.
  -- Sem o snapshot, mudar o teto amanha REESCREVERIA o julgamento de todo
  -- pedido ja aprovado -- e um registro que muda sozinho nao e registro.
  desconto_pct      numeric(5,2)  not null,
  teto_pct_vigente  numeric(5,2),
  acima_da_politica boolean       not null default false,
  -- Cancelamento NAO APAGA a linha: o historico de um pedido cancelado e
  -- informacao (mesma doutrina de 0054:102-105 para o proprio status).
  cancelada_em      timestamptz,
  criado_em         timestamptz   not null default now(),
  constraint uq_comissao_por_pedido unique (espaco_id, pedido_id)
);
```

**FK composta para o pedido, forma de lista (PG 15+), molde `0031:97-103`:**

```sql
-- IDEMPOTENTE, e nao e capricho: `alter table ... add constraint` NAO aceita
-- `if not exists` no PG 17, entao reaplicar o arquivo morreria com 42710
-- (duplicate_object) -- e reaplicar migration em dev e teste e rotina.
do $$
begin
  if not exists (select 1 from pg_constraint
                  where conname = 'fk_comissao_pedido') then
    alter table public.pedido_comissoes
      add constraint fk_comissao_pedido
      foreign key (espaco_id, pedido_id) references public.pedidos (espaco_id, id)
      on delete cascade;
  end if;

  -- A SEGUNDA FK, a que o comentario de `beneficiario_id` promete e que sem
  -- esta linha NAO EXISTIRIA. Sem ela a coluna e um uuid solto: apagar a conta
  -- pelo `auth.admin.deleteUser` NAO poe null aqui, e a tela de comissoes fica
  -- com um id fantasma em vez do "beneficiario removido" que a §6.3 promete.
  if not exists (select 1 from pg_constraint
                  where conname = 'fk_comissao_beneficiario') then
    alter table public.pedido_comissoes
      add constraint fk_comissao_beneficiario
      foreign key (beneficiario_id) references auth.users (id)
      on delete set null;
  end if;
end $$;
```

⚠️ **Este molde vale para TODA `add constraint` da `0055`** — inclusive a
`fk_cliente_documento_cliente` do Bloco H (§4.9). Uma versão anterior desta
spec anunciava idempotência no Bloco D e escrevia `alter table` cru nos blocos
C e H: a garantia estava no texto e não no SQL.

`cascade` e não `restrict`: a apuração **não existe** fora do pedido — mesma
escolha que `pedido_itens`/`pedido_parcelas` fizeram (`0054:318-335`). O alvo
`uq_pedidos_espaco_id` já existe (`0054:242`), criado na fase 1 **exatamente
para isto** (o comentário dela diz: *"Alvo de FK composta da fase 2 (comissao
por pedido)"*, `0054:239-240`).

**Índices:**

```sql
-- A tela de comissoes agrupa por pessoa.
create index if not exists idx_pedido_comissoes_beneficiario
  on public.pedido_comissoes (espaco_id, beneficiario_id);
-- Manutencao da FK composta (mesmo raciocinio de 0031:105-111): sem ele, cada
-- delete em `pedidos` varre esta tabela inteira. O unique (espaco_id,
-- pedido_id) ja serve a isso -- este comentario existe para o implementador
-- NAO criar um terceiro indice redundante.
```

⚠️ **Sem `atualizado_em`**, nas **cinco** tabelas novas. O gatilho
`set_atualizado_em` é aplicado por **lista fixa** em `supabase/schema.sql:449`,
que não inclui tabela nova; coluna sem gatilho é coluna que mente. Mesma escolha
da `0051`, da `0052` e da `0054` (dívidas 75, 84 e 109).

### 4.5 Bloco D — `pedido_projetos`: o vínculo do handoff

```sql
-- O VINCULO NAO MORA EM `pedidos`, E O MOTIVO E MECANICO -- ver a §7.3.
create table if not exists public.pedido_projetos (
  espaco_id  uuid        not null references public.espacos (id) on delete cascade,
  pedido_id  uuid        not null,
  projeto_id uuid        not null,
  criado_por uuid,                          -- NULLABLE + set null, pelo motivo de sempre
  criado_em  timestamptz not null default now(),
  primary key (espaco_id, pedido_id),       -- UM projeto por pedido
  constraint uq_projeto_de_um_pedido unique (espaco_id, projeto_id)  -- e vice-versa
);
```

As três FKs, com os alvos que **já existem** — e **o SQL, não só a tabela**. A
tabela acima descreve; o bloco abaixo é o que a migration executa. Sem ele, um
implementador que siga os blocos de código cria `pedido_projetos` **sem
integridade referencial nenhuma**:

| Constraint | Alvo | Alvo já existe em | Ação |
|---|---|---|---|
| `fk_pedido_projeto_pedido` | `pedidos (espaco_id, id)` | `0054:242` | `on delete cascade` |
| `fk_pedido_projeto_projeto` | `projetos (espaco_id, id)` | `0051:74-75` | `on delete cascade` |
| `fk_pedido_projeto_autor` | `auth.users (id)` | — | `on delete set null` |

```sql
-- Idempotente pelo molde do Bloco C: `if not exists` no catalogo, porque
-- `alter table ... add constraint` nao aceita `if not exists` no PG 17.
do $$
begin
  if not exists (select 1 from pg_constraint
                  where conname = 'fk_pedido_projeto_pedido') then
    alter table public.pedido_projetos
      add constraint fk_pedido_projeto_pedido
      foreign key (espaco_id, pedido_id)
      references public.pedidos (espaco_id, id) on delete cascade;
  end if;

  if not exists (select 1 from pg_constraint
                  where conname = 'fk_pedido_projeto_projeto') then
    alter table public.pedido_projetos
      add constraint fk_pedido_projeto_projeto
      foreign key (espaco_id, projeto_id)
      references public.projetos (espaco_id, id) on delete cascade;
  end if;

  if not exists (select 1 from pg_constraint
                  where conname = 'fk_pedido_projeto_autor') then
    alter table public.pedido_projetos
      add constraint fk_pedido_projeto_autor
      foreign key (criado_por)
      references auth.users (id) on delete set null;
  end if;
end $$;
```

**`cascade` nos dois lados, e a assimetria dita por extenso:** apagar o pedido
(coisa que só acontece em rascunho, e rascunho não tem projeto) ou apagar o
projeto **desfaz o vínculo, não o outro objeto**. O projeto continua existindo
se o pedido sumir; o pedido continua existindo se o projeto sumir. É a diferença
entre o vínculo e as coisas ligadas — e é por isso que ele é uma tabela e não
uma coluna.

**A dupla chave é o que impede os dois erros de cardinalidade:** `primary key
(espaco_id, pedido_id)` impede dois projetos para o mesmo pedido (o clique
duplo, §7.5); `unique (espaco_id, projeto_id)` impede dois pedidos apontando
para o mesmo projeto (o que aconteceria se alguém chamasse a RPC com o projeto
já ligado a outra venda).

### 4.6 Bloco E — o gatilho de apuração, e por que é gatilho e não função

```sql
create or replace function public.apurar_pedido_aprovado()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$ ... $$;

drop trigger if exists trg_pedido_apura on public.pedidos;
create trigger trg_pedido_apura
  after update on public.pedidos
  for each row
  when (old.status is distinct from new.status)
  execute function public.apurar_pedido_aprovado();
```

#### Por que um gatilho `AFTER UPDATE`, e não uma linha dentro de `aprovar_pedido`

Esta é **a decisão de arquitetura desta fase**, e ela tem três razões, na ordem
de peso:

1. **`aprovar_pedido` está em produção e escreve dinheiro.** Acrescentar a
   comissão dentro dela exigiria `create or replace` da função inteira — 250
   linhas copiadas byte a byte, na função que a própria `0054` chama de *"a
   categoria de codigo mais perigosa deste repo"* (`0054:431-434`). A lição da
   `0024`/`0028`/`0033`, transcrita em `0054:1111-1113`: *"`create or replace
   function` substitui o corpo INTEIRO -- nao existe 'alter function so uma
   clausula'"*. Um erro de transcrição ali quebra a aprovação de pedidos em
   produção, não a comissão.
2. **O gatilho cobre `cancelar_pedido` DE GRAÇA.** A mesma função trata as duas
   transições, porque as duas são `update pedidos set status = ...`. Pela via da
   republicação, seriam **duas** funções de produção reescritas.
3. **O `when (old.status is distinct from new.status)` é um filtro do
   planejador**, não um `if` no corpo: o gatilho **nem é chamado** em update que
   não mexe em status. E, hoje, **nenhum update de usuário muda status** — as
   policies prendem `status = 'rascunho'` nos dois lados (`0054:938-959`), e a
   transição só existe dentro das duas funções `definer`.

#### O corpo, na ordem exata

```
-- RAMO 1 -- APROVACAO: old = 'rascunho' e new = 'aprovado'.
--   1. base_cent := soma das parcelas JA GRAVADAS
--      (select coalesce(sum(round(valor * 100)), 0)::bigint
--         from public.pedido_parcelas where pedido_id = new.id)
--      >>> A BASE VEM DAQUI E NAO DE UM RECALCULO. Ver a §6.2 -- e o que
--          impede esta fase de repetir a divida 103.
--   2. percentual := coalesce(
--        (select vc.percentual from public.vendas_comissionados vc
--          where vc.espaco_id = new.espaco_id
--            and vc.usuario_id = new.criado_por),
--        (select vp.comissao_pct_padrao from public.vendas_politica vp
--          where vp.espaco_id = new.espaco_id),
--        0)                                        -- D4, nesta ordem
--   3. valor_cent := round(base_cent * percentual / 100)   -- UMA vez
--   4. teto := (select vp.desconto_teto_pct from public.vendas_politica vp
--                where vp.espaco_id = new.espaco_id)       -- pode ser NULO
--   5. acima := teto is not null and new.desconto_pct > teto   -- D2, §5.3
--   6. insert into public.pedido_comissoes (...) values (...)
--      on conflict (espaco_id, pedido_id) do nothing;
--
-- RAMO 2 -- CANCELAMENTO: new = 'cancelado'.
--   update public.pedido_comissoes set cancelada_em = now()
--    where espaco_id = new.espaco_id and pedido_id = new.id
--      and cancelada_em is null;
--   NAO APAGA. O historico de um pedido cancelado e informacao -- e a linha
--   cancelada e a unica prova de que houve uma comissao e ela foi desfeita.
--
-- QUALQUER OUTRA TRANSICAO: return new, sem tocar em nada.
return new;
```

**Cinco coisas que precisam do porquê escrito:**

- **`AFTER`, e não `BEFORE`.** As parcelas são inseridas **antes** do `update
  pedidos` dentro de `aprovar_pedido` (o laço de `0054:638-663` roda antes da
  guarda 10, `0054:692-701`). Num `BEFORE UPDATE`, elas já existiriam — mas o
  `AFTER` é o lugar semanticamente certo (a apuração é consequência do fato
  consumado) e não corre risco de ser reordenado por um gatilho `BEFORE` futuro.
- **`on conflict do nothing`, e não `do update`.** Uma segunda aprovação do
  mesmo pedido é impossível (guarda 4 de `aprovar_pedido`, `0054:518-522`), mas
  se um dia for possível, **reescrever a apuração seria pior que ignorá-la**: o
  valor devido é do instante da primeira aprovação.
- **`security definer`, apesar de o chamador já ser `postgres`.** As duas
  funções que disparam este gatilho são `definer` e rodam como `postgres`, então
  o `definer` daqui é **redundante hoje**. Fica pela mesma doutrina do `WITH
  CHECK` explícito (`CLAUDE.md`: *"blindagem para quando o `USING` mudar, não
  conserto"*): no dia em que uma policy permitir a transição por outra via, o
  gatilho continua conseguindo escrever. **O risco é baixo e mensurável:** ele
  só insere/atualiza linhas **derivadas da linha `NEW` que recebeu**, nunca lê
  parâmetro do chamador, e não alcança nenhuma outra tabela.
- **Nada de `raise` no caminho feliz, e nenhum `raise` acentuado.** Se houver
  texto de erro, ele vai em constante (`c_x constant text := U&'...'`) e sai por
  `'%'` — cuidado herdado 3, molde de `0054:372-377`.
- **O gatilho NÃO recusa nada.** Um erro aqui abortaria a aprovação inteira, que
  é a transação que gera dinheiro. A apuração é **subordinada**: sem política
  cadastrada, sem comissionado, sem percentual, ela grava `percentual = 0`,
  `valor = 0` e a linha existe. **Nenhum caminho deste gatilho pode impedir uma
  venda de ser aprovada** — é a leitura direta da D2 aplicada ao mecanismo.

### 4.7 Bloco F — `abrir_projeto_do_pedido`, a RPC do handoff

Assinatura, guardas e risco em §7.4. Aqui, só o que é schema:

```sql
create or replace function public.abrir_projeto_do_pedido(p_pedido uuid)
returns uuid                       -- o id do projeto (novo OU o ja existente)
language plpgsql
security definer
set search_path = ''
as $$ ... $$;

revoke all    on function public.abrir_projeto_do_pedido(uuid) from public;
revoke all    on function public.abrir_projeto_do_pedido(uuid) from anon;
grant execute on function public.abrir_projeto_do_pedido(uuid) to authenticated;
```

**As três instruções de privilégio, `revoke` ANTES do `grant`** — a lição que a
`0046` teve de existir para consertar, transcrita em `0047:52-56` e repetida em
`0054:709-711`. `create or replace` de função nova nasce com `EXECUTE` para
`PUBLIC`; sem o `revoke`, `anon` alcança.

### 4.8 Bloco G — `comissoes_do_espaco`, a RPC de leitura

```sql
create or replace function public.comissoes_do_espaco(p_espaco uuid)
returns table (
  pedido_id         uuid,
  numero            integer,
  cliente           text,
  beneficiario_id   uuid,
  base              numeric,
  percentual        numeric,
  valor             numeric,      -- o DEVIDO (D3)
  liberado          numeric,      -- o LIBERADO (D3) -- DERIVADO, nunca gravado
  acima_da_politica boolean,
  cancelada_em      timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$ ... $$;
```

Por que ela precisa de privilégio, e qual é o risco: §6.5. Mesmas três
instruções de privilégio do bloco anterior.

### 4.9 Bloco H — `clientes` ganha endereço, e `cliente_documentos` nasce

§8 inteira. Em schema:

```sql
-- ALTER TABLE ADD COLUMN em tabela PEQUENA e recem-nascida (0052, aplicada em
-- 03/09) -- nao e a operacao que a 0049 evitou para `transacoes`, que e a maior
-- tabela do banco (raciocinio transcrito em 0052:146-150).
alter table public.clientes add column if not exists logradouro  text;
alter table public.clientes add column if not exists numero      text;
alter table public.clientes add column if not exists complemento text;
alter table public.clientes add column if not exists bairro      text;
alter table public.clientes add column if not exists municipio   text;
alter table public.clientes add column if not exists uf          text;
alter table public.clientes add column if not exists cep         text;
```

Os dois `check` vão **separados** e **no mesmo molde idempotente dos blocos C e
D** — `if not exists (select 1 from pg_constraint where conname = ...)`, e
**não** `exception when duplicate_object`. ⚠️ **Os dois padrões funcionam; usar
os dois no mesmo arquivo não.** Uma versão anterior desta seção pedia o segundo
enquanto a §4.4 mandava o primeiro para *"TODA `add constraint` da `0055`"` —
duas doutrinas de idempotência na mesma migration é convite para a terceira.
Ambos **aceitam nulo** (cadastro incompleto é estado legítimo — `10.4` e `11.4`
é que vão exigir):

```sql
-- UF: duas maiusculas, ou nulo. `numero` e TEXTO e nao integer -- "s/n" e
-- "123-A" sao enderecos reais, e um integer obrigaria o usuario a mentir
-- (mesmo raciocinio que deu tres casas a pedido_itens.quantidade, 0054:268-271).
constraint clientes_uf_valida  check (uf is null or uf ~ '^[A-Z]{2}$')
constraint clientes_cep_valido check (cep is null or cep ~ '^[0-9]{8}$')
```

⚠️ **O CEP é gravado SEM máscara** (oito dígitos), pelo mesmo motivo que o CNPJ
do espaço é normalizado antes de gravar (`0054:1243-1247`): com máscara,
`"01310-100"` e `"01310100"` são dois CEPs diferentes para qualquer índice ou
comparação futura.

E a tabela irmã do documento, com o recorte de §8.2:

```sql
create table if not exists public.cliente_documentos (
  espaco_id  uuid        not null references public.espacos (id) on delete cascade,
  cliente_id uuid        not null,
  -- Normalizado: so alfanumerico, MAIUSCULO -- identico a
  -- `normalizarDocumento` do bundle (app/src/lib/documento.ts:18) e ao que
  -- `criar_espaco_empresa` faz com o CNPJ (0054:1247).
  documento  text        not null,
  tipo       text        not null check (tipo in ('cpf', 'cnpj')),
  criado_em  timestamptz not null default now(),
  primary key (espaco_id, cliente_id),
  constraint cliente_documentos_nao_vazio check (length(btrim(documento)) > 0)
);

-- FK composta -- alvo `uq_clientes_espaco_id`, que ja existe (0052:96-97).
-- Mesmo molde idempotente do Bloco C, pelo mesmo motivo (42710 na reaplicacao).
do $$
begin
  if not exists (select 1 from pg_constraint
                  where conname = 'fk_cliente_documento_cliente') then
    alter table public.cliente_documentos
      add constraint fk_cliente_documento_cliente
      foreign key (espaco_id, cliente_id) references public.clientes (espaco_id, id)
      on delete cascade;
  end if;
end $$;

-- Dois clientes com o mesmo CNPJ na mesma empresa e quase sempre duplicata.
-- UNIQUE de verdade, e nao parcial: aqui, diferente do NOME (0052:87-89, onde
-- duas "Padaria Central" reais coexistem), o documento E identidade.
create unique index if not exists uq_cliente_documento_por_espaco
  on public.cliente_documentos (espaco_id, documento);
```

**A validação do documento — a função e o gatilho que a §8.2 promete.** Sem
este bloco, `cliente_documentos` nasce aceitando CPF com dígito verificador
inválido, e a §8.2 vira texto sem efeito.

```sql
-- SECURITY DEFINER e obrigatorio aqui, e o motivo e concreto: `cpf_dv_valido`
-- e `cnpj_dv_valido` tem `revoke all ... from authenticated` (0021:357,
-- 0022:476). Um `check` que as chamasse seria avaliado com o privilegio de
-- QUEM ESCREVE e morreria com 42501. O gatilho roda como `postgres` e alcanca
-- as duas. E por isso que a validacao e gatilho, e nao constraint.
create or replace function public.cliente_documento_valido()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_msg_dv   constant text := 'Documento invalido: digito verificador nao confere';
  v_msg_tam  constant text := 'Documento invalido: tamanho incompativel com o tipo';
begin
  -- Normaliza ANTES de validar: so alfanumerico, maiusculo. Molde 0054:1247.
  new.documento := upper(regexp_replace(new.documento, '[^a-zA-Z0-9]', '', 'g'));

  if new.tipo = 'cpf' then
    if length(new.documento) <> 11 then
      raise exception '%', v_msg_tam using errcode = '22023';
    end if;
    if not public.cpf_dv_valido(new.documento) then
      raise exception '%', v_msg_dv using errcode = '22023';
    end if;
  else
    if length(new.documento) <> 14 then
      raise exception '%', v_msg_tam using errcode = '22023';
    end if;
    if not public.cnpj_dv_valido(new.documento) then
      raise exception '%', v_msg_dv using errcode = '22023';
    end if;
  end if;

  return new;
end $$;

create or replace trigger trg_cliente_documento_valido
  before insert or update on public.cliente_documentos
  for each row execute function public.cliente_documento_valido();
```

⚠️ **Texto acentuado NÃO entra em `raise exception`** — as duas mensagens moram
em constantes `declare` e vão por `'%'`. Cuidado herdado 3: `raise exception
U&'...'` **não compila** (`42601`, medido no PGlite em 04/09).

✅ **Premissa CONFERIDA em 04/09**, abrindo os dois arquivos:
`revoke all on function public.cpf_dv_valido(text) from public, anon,
authenticated` (`0021:357`) e a linha idêntica para
`cnpj_dv_valido(text)` (`0022:476`). As assinaturas são as supostas —
`(p_cpf text)` em `0021:306` e `(p_cnpj text)` em `0022:425`. **O gatilho
`security definer` é obrigatório, e não preferência.**

**A marca de existência — e por que ela não é enfeite.** A §9.5 promete que a
tela diga *"sem acesso a este dado"* e nunca *"sem documento cadastrado"* quando
a RLS recortou. **Isso é impossível de cumprir só com a tabela recortada:** para
quem não enxerga, a consulta volta vazia nos dois casos, e a tela teria de
adivinhar a permissão inspecionando o cargo no frontend — exatamente o que a
§9.5 proíbe na frase seguinte.

A resposta é uma coluna **na tabela que todo mundo já lê**:

```sql
-- Diz SE existe documento, nunca QUAL. Quem nao pode ver o documento pode
-- saber que ele existe -- e essa e a diferenca entre "sem acesso" e "sem
-- cadastro". `clientes` ja e legivel por todo membro do espaco (0052:218-221).
alter table public.clientes
  add column if not exists tem_documento boolean not null default false;

-- Mantida SO por gatilho. Uma coluna que o cliente pudesse escrever mentiria.
create or replace function public.cliente_documento_marca()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    update public.clientes set tem_documento = false
     where espaco_id = old.espaco_id and id = old.cliente_id;
    return old;
  end if;

  update public.clientes set tem_documento = true
   where espaco_id = new.espaco_id and id = new.cliente_id;
  return new;
end $$;

create or replace trigger trg_cliente_documento_marca
  after insert or delete on public.cliente_documentos
  for each row execute function public.cliente_documento_marca();

-- O grant fino, DEPOIS do martelo (cuidado herdado 4). NAO e
-- `revoke update (tem_documento)`: a 0052:269 concedeu `update` na TABELA
-- INTEIRA, e revogar uma coluna sob grant de tabela NAO TEM EFEITO no
-- Postgres. O caminho e o da 0021:215-218 -- derrubar o update amplo e
-- reconceder a LISTA das colunas que o cliente escreve.
revoke update on table public.clientes from authenticated;
revoke update on table public.clientes from anon;
grant update (nome, email, telefone, observacoes,
              logradouro, numero, complemento, bairro, municipio, uf, cep)
  on table public.clientes to authenticated;

-- E O INSERT PELO MESMO MOTIVO. Sem esta metade, `authenticated` continua
-- podendo mandar `tem_documento: true` no payload de criacao do cliente --
-- sem linha nenhuma em cliente_documentos -- e a tela passa a dizer "sem
-- acesso a este dado" sobre um documento que nao existe. A coluna so e
-- confiavel se as DUAS portas de escrita estiverem fechadas.
revoke insert on table public.clientes from authenticated;
revoke insert on table public.clientes from anon;
grant insert (espaco_id, nome, email, telefone, observacoes,
              logradouro, numero, complemento, bairro, municipio, uf, cep)
  on table public.clientes to authenticated;
```

⚠️ **`espaco_id` entra na lista do `insert` e NÃO na do `update`** — criar
cliente exige dizer em qual empresa (a policy `clientes_insert` valida qual),
mas **mover** um cliente de empresa depois não é operação que exista. É a mesma
assimetria que `0021:215-218` aplica a `perfis`. `id` e `criado_em` ficam de
fora das duas: têm `default`, e o cliente não os escolhe.

🔴 **As duas listas acima são a coisa mais fácil de errar desta migration, e o
erro é silencioso nos dois sentidos.** `update` tem **onze** colunas (as quatro
da `0052` — `nome`, `email`, `telefone`, `observacoes` — mais as sete de
endereço); `insert` tem **doze** (as mesmas, mais `espaco_id`). Ficam de fora
das duas: `id` e `criado_em` (têm `default`) e **`tem_documento`** (a marca).

- **Esquecer uma coluna de endereço** → o cadastro para de salvar aquele campo,
  com `42501`, e só aparece quando alguém tenta editar.
- **Incluir `tem_documento`** em qualquer uma das duas → a marca vira
  escrevível, e a distinção entre "sem acesso" e "sem cadastro" passa a poder
  mentir. ⚠️ **Fechar só o `update` não basta** — foi o erro de uma versão
  anterior deste bloco: o `insert` ficaria aberto, e criar cliente já é a
  operação em que se escolheria o valor.

⚠️ **E a fragilidade herdada, que a `0021` também tem:** um `grant ... on all
tables` futuro devolve o `update` de tabela cheia e desfaz este bloco **sem
erro nenhum**. O comentário da `0021:212-214` manda reaplicá-la se a `0016`
rodar de novo; **a `0055` entra na mesma lista**.

### 4.10 Bloco I — RLS de tudo que é novo

**Cinco** tabelas novas, e **três moldes diferentes**, cada um com um motivo.

```sql
alter table public.vendas_politica      enable row level security;
alter table public.vendas_comissionados enable row level security;
alter table public.pedido_comissoes     enable row level security;
alter table public.pedido_projetos      enable row level security;
alter table public.cliente_documentos   enable row level security;
```

**1. `vendas_politica` — ler todo mundo, escrever só o dono.** É o molde de
`clientes`/`oportunidades` (`0052:218-240`) e de `projetos` (`0051:103-125`): o
teto de desconto **precisa** ser legível por quem cria pedido, senão a tela não
tem como avisar (§5.4). Não há dado pessoal na linha.

```sql
create policy vendas_politica_select on public.vendas_politica
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));

create policy vendas_politica_insert on public.vendas_politica
  for insert to authenticated
  with check (espaco_id in (select public.espacos_meus_como_dono()));

-- USING e WITH CHECK explicitos: o Postgres ja aplicaria o USING a linha nova
-- se o WITH CHECK fosse omitido -- escrever os dois e BLINDAGEM, nao conserto
-- (CLAUDE.md). Molde literal de 0052:228-235.
create policy vendas_politica_update on public.vendas_politica
  for update to authenticated
  using      (espaco_id in (select public.espacos_meus_como_dono()))
  with check (espaco_id in (select public.espacos_meus_como_dono()));

create policy vendas_politica_delete on public.vendas_politica
  for delete to authenticated
  using (espaco_id in (select public.espacos_meus_como_dono()));
```

**2. `vendas_comissionados` e `pedido_comissoes` — o molde do dado
remuneratório.** Percentual e valor de comissão de um colega são a mesma
categoria de dado que fez a lista de membros virar RPC `security definer`
(`CLAUDE.md`: *"Liberar a linha de um colega em `perfis` exporia CPF e data de
nascimento junto"*). Aqui, porém, **RLS por linha resolve** — e é justamente por
isso que estas duas tabelas existem separadas de `pedidos`:

```sql
-- LER: a MINHA linha sempre; as dos outros so com escopo `tudo` (que ja
-- inclui o dono, 0032:129-130). O predicado do escopo e o MESMO que
-- `transacoes_select` usa para a perna larga -- um eixo, uma regra.
create policy vendas_comissionados_select on public.vendas_comissionados
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and ( usuario_id = (select auth.uid())
          or espaco_id in (select public.espacos_escopo_tudo()) )
  );

-- ESCREVER: so o dono. As tres policies, com o mesmo predicado.
create policy vendas_comissionados_insert on public.vendas_comissionados
  for insert to authenticated
  with check (espaco_id in (select public.espacos_meus_como_dono()));
create policy vendas_comissionados_update on public.vendas_comissionados
  for update to authenticated
  using      (espaco_id in (select public.espacos_meus_como_dono()))
  with check (espaco_id in (select public.espacos_meus_como_dono()));
create policy vendas_comissionados_delete on public.vendas_comissionados
  for delete to authenticated
  using (espaco_id in (select public.espacos_meus_como_dono()));

-- `pedido_comissoes`: UMA policy, e ela e de SELECT.
-- NENHUMA de escrita, de proposito -- so o gatilho do Bloco E escreve aqui.
-- E o molde LITERAL de `pedido_parcelas` (0054:1049-1062), pelo mesmo motivo:
-- uma comissao editavel a mao e a porta lateral para mudar quanto a empresa
-- deve, sem passar por aprovacao nenhuma.
create policy pedido_comissoes_select on public.pedido_comissoes
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and ( beneficiario_id = (select auth.uid())
          or espaco_id in (select public.espacos_escopo_tudo()) )
  );
```

**3. `pedido_projetos` — ler todo mundo, escrever ninguém.** O vínculo em si não
é sensível (todo membro já vê o pedido e já vê o projeto: `pedidos_select` é por
espaço, `0054:905-908`, e `projetos_select` também, `0051:103-106`). Escrita:
**nenhuma policy** — só a RPC do Bloco F.

```sql
create policy pedido_projetos_select on public.pedido_projetos
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));
```

**4. `cliente_documentos` — a única com leitura recortada.** §8.2:

```sql
-- LER: so quem ja ve TUDO da empresa (escopo `tudo`, que inclui o dono).
-- O `espacos_meus` e redundante -- `espacos_escopo_tudo` ja exige vinculo
-- ativo (0032:127-128) -- e fica como blindagem, mesma doutrina de sempre.
create policy cliente_documentos_select on public.cliente_documentos
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and espaco_id in (select public.espacos_escopo_tudo())
  );

-- ESCREVER: so o dono, as tres, no molde de `clientes` (0052:223-240).
create policy cliente_documentos_insert on public.cliente_documentos
  for insert to authenticated
  with check (espaco_id in (select public.espacos_meus_como_dono()));
create policy cliente_documentos_update on public.cliente_documentos
  for update to authenticated
  using      (espaco_id in (select public.espacos_meus_como_dono()))
  with check (espaco_id in (select public.espacos_meus_como_dono()));
create policy cliente_documentos_delete on public.cliente_documentos
  for delete to authenticated
  using (espaco_id in (select public.espacos_meus_como_dono()));
```

**Bloco J — grants, e eles vão DEPOIS de qualquer martelo.** Cuidado herdado 4,
na forma exata em que o `CLAUDE.md` e o aviso 4 da `0054` (`:43-49`) o
registram: **a proteção real de uma tabela sem escrita é a AUSÊNCIA DE POLICY,
não o grant** — uma reexecução da `0016` (`grant ... on all tables ... to
authenticated`) devolve `insert/update/delete` **sem erro nenhum**.

```sql
grant select, insert, update, delete on public.vendas_politica      to authenticated;
grant select, insert, update, delete on public.vendas_comissionados to authenticated;
grant select, insert, update, delete on public.cliente_documentos   to authenticated;
grant select                         on public.pedido_comissoes     to authenticated;
grant select                         on public.pedido_projetos      to authenticated;

-- CINTO E SUSPENSORIO nas duas tabelas seladas. O Bloco 0 (§4.0.1) ja fez elas
-- nascerem sem escrita, entao estes dois revokes sao NO-OP hoje -- e e
-- exatamente por isso que ficam: se alguem reordenar a migration e o Bloco 0
-- cair depois dos `create table`, ESTES revokes sao a diferenca entre a tabela
-- selada e uma repeticao literal do defeito de `pedido_parcelas`.
-- A assercao 7 do Bloco K prova o resultado nos dois casos.
revoke insert, update, delete on public.pedido_comissoes from authenticated;
revoke insert, update, delete on public.pedido_projetos  from authenticated;

revoke all on public.vendas_politica      from anon;
revoke all on public.vendas_comissionados from anon;
revoke all on public.pedido_comissoes     from anon;
revoke all on public.pedido_projetos      from anon;
revoke all on public.cliente_documentos   from anon;
```

🔴 **E OS GRANTS DAS FUNÇÕES, que sem estas linhas fazem a migration ABORTAR.**
No Postgres, **toda função nasce com `EXECUTE` para `PUBLIC`** — é o default, e
não há `alter default privileges` neste repo que o desligue. Então:

- as **três de gatilho** nasceriam executáveis por qualquer um como RPC, e a
  **asserção 4 do Bloco K derrubaria a própria migration** ao encontrar o que
  ela proíbe. Não é risco teórico: é o comportamento padrão do banco, todas as
  vezes;
- as **duas chamadas pelo cliente** nasceriam abertas a `anon` — e uma delas
  devolve dado remuneratório de qualquer espaço passado por parâmetro.

```sql
-- As TRES de gatilho: ninguem executa como RPC. Gatilho nao precisa de grant.
revoke all on function public.apurar_pedido_aprovado()   from public, anon, authenticated;
revoke all on function public.cliente_documento_valido() from public, anon, authenticated;
revoke all on function public.cliente_documento_marca()  from public, anon, authenticated;

-- As DUAS que o cliente chama: fecha tudo, abre so para `authenticated`.
-- Molde literal de 0054:1340-1356 -- e a ORDEM importa (revoke antes do grant).
revoke all on function public.abrir_projeto_do_pedido(uuid) from public, anon, authenticated;
revoke all on function public.comissoes_do_espaco(uuid)     from public, anon, authenticated;
grant execute on function public.abrir_projeto_do_pedido(uuid) to authenticated;
grant execute on function public.comissoes_do_espaco(uuid)     to authenticated;
```

⚠️ **A assinatura vai completa no `revoke`/`grant`** (`(uuid)`, `()`) — sem ela
o comando falha se houver sobrecarga, e falha silenciosa é o que este bloco
existe para evitar.

**Bloco K — auto-verificação no fim da migration**, molde de `0054:1322-1385` e
`0047:150-196`. Aplicar migration **não é prova** de que ela fez efeito — a
`0018` respondeu `COMMIT ok` e não mudou nada (`CLAUDE.md`). Verificar:

1. as **cinco** tabelas novas existem e têm `relrowsecurity` ligado;
2. `pedido_comissoes` tem **exatamente 1** policy, e ela é de `select` — é a
   mesma contagem que a `0054:1370-1375` usa para `pedido_parcelas`, e é **a
   proteção real**;
3. `pedido_projetos` tem **exatamente 1** policy, de `select`;
4. as **cinco** funções novas existem, e elas se dividem em dois grupos com
   regras **opostas** de privilégio:

   **As duas que o cliente CHAMA** — `abrir_projeto_do_pedido(uuid)` (§4.7) e
   🔴 **`comissoes_do_espaco(uuid)` (§4.8)** — têm `EXECUTE` para
   `authenticated` e **não** para `PUBLIC`/`anon`, molde literal de
   `0054:1340-1356`. ⚠️ **`comissoes_do_espaco` é a mais perigosa das duas** —
   é `security definer`, recebe o espaço por parâmetro e devolve **dado
   remuneratório** (§6.5, risco 2 da fase). Nascer sem `grant` deixa a aba
   Comissões quebrada; nascer aberta a `anon` expõe faturamento parcelado de
   qualquer empresa. **Uma versão anterior deste Bloco K esquecia esta função
   inteira**, e a asserção teria passado verde nos dois casos.

   **As três de gatilho** — `apurar_pedido_aprovado()`,
   `cliente_documento_valido()` e `cliente_documento_marca()` — são o caso
   oposto: `authenticated` **não** precisa de `EXECUTE` nelas (gatilho roda como
   dono da tabela, não como quem chamou), e conceder `EXECUTE` numa função de
   gatilho `security definer` é abrir uma porta que ninguém pediu. A asserção
   verifica **que elas não têm**;
5. os **três** gatilhos existem: `trg_pedido_apura` em `pedidos`, `after
   update`; `trg_cliente_documento_valido` em `cliente_documentos`, `before
   insert or update`; e `trg_cliente_documento_marca` na mesma tabela, `after
   insert or delete`. **E `clientes.tem_documento` não é escrevível por
   `authenticated`** — a marca que mente é pior que marca nenhuma;
6. o enum `permissao_cargo` continua com **dez** valores — a prova negativa de
   que esta fase não acrescentou verbo, com **âncora positiva** na mesma
   verificação: `aprovar_desconto` continua entre eles;
7. **os privilégios do Bloco 0**, com as duas pernas, por
   `has_table_privilege('authenticated', '<tabela>', '<verbo>')`:
   - **âncora positiva** — `authenticated` **tem** `select` em
     `pedido_parcelas`, `pedido_comissoes` e `pedido_projetos`. Sem esta perna,
     um `revoke all` acidental passaria verde e quebraria a leitura do app;
   - **perna negativa** — `authenticated` **não tem** `insert`, `update` nem
     `delete` em nenhuma das três, e `anon` não tem `select` em nenhuma delas.

   Cada divergência aborta a transação com o verbo e a tabela na mensagem —
   `raise exception` com `%`, nunca texto acentuado (cuidado herdado 3).

   ⚠️ **Esta é a asserção que a `0054` não tinha.** Se ela existisse lá, o
   defeito de `pedido_parcelas` teria abortado a migration em 04/09 em vez de
   ser descoberto por auditoria depois de já estar em produção.

8. o **default privileges** ficou como o Bloco 0 pediu, lido em
   `pg_default_acl` (`defaclnamespace` = `public`, `defaclobjtype` = `'r'`):
   o ACL de `authenticated` contém `r` (select) e **não** contém `a`/`w`/`d`
   (insert/update/delete). Sem isto, provaríamos o caso particular
   (`pedido_parcelas`) e deixaríamos a causa raiz sem prova nenhuma — que é
   precisamente o erro que esta fase está corrigindo.

---

## 5. A política comercial (`5.2`) — onde o teto mora e como a tela avisa

### 5.1 O que o microprocesso pede, e o que esta fase entrega

O mapa chama de *"conferência da política"* (`docs/MAPA-DE-PROCESSOS.md:60`). Em
`3.1` (matriz de alçadas) o vocabulário é teto de desconto. **O que esta fase
entrega, exatamente:** um número configurado por espaço, um aviso na tela quando
o pedido passa dele, e **o registro permanente** de que aquele pedido passou.

**O que ela NÃO entrega, por D2:** recusa. Nem `check` na coluna, nem guarda na
função, nem policy. **Isto é o dono decidindo, com o risco na mão.**

### 5.2 Onde o teto mora

**Por espaço** (`vendas_politica.desconto_teto_pct`, §4.2), e não por cargo. As
três razões estão em §4.2 e a de maior peso é a primeira: um teto por cargo
seria o **quarto eixo** da hierarquia, e as duas brechas históricas deste repo
nasceram de um eixo esquecido (`0041:5-22` e `0047:4-9`).

### 5.3 O que "registra" significa, mecanicamente

Três colunas de `pedido_comissoes`, gravadas pelo gatilho no instante da
aprovação (§4.6, ramo 1, passos 4 e 5):

| Coluna | Valor | Por quê |
|---|---|---|
| `desconto_pct` | cópia de `pedidos.desconto_pct` | O pedido é imutável depois de aprovado (`0054:379-385`), então a cópia nunca diverge — mas ela deixa a linha da apuração **legível sozinha**, sem join |
| `teto_pct_vigente` | o teto **naquele instante**, ou `null` | 🔴 **É o snapshot que faz o registro ser registro.** Sem ele, o dono baixa o teto de 15% para 5% amanhã e **todo pedido já aprovado passa a aparecer como violação** — um julgamento retroativo que ninguém fez |
| `acima_da_politica` | `teto is not null and desconto_pct > teto` | Booleano **materializado**, e não derivado na leitura, pelo mesmo motivo do snapshot: a comparação tem de ser a daquele dia |

⚠️ **`teto_pct_vigente is null` e `acima_da_politica = false` significam coisas
diferentes de "estava dentro":** o primeiro é *"não havia política"*, e a tela
diz isso ("sem política definida"), nunca "dentro do teto". Afirmar
conformidade onde não houve regra é a mentira mais fácil de um painel.

### 5.4 Como a tela avisa sem impedir

No `AddPedidoDialog` (fase 1), abaixo do campo Desconto:

- quando `desconto_pct > teto` → **aviso inline**, `role="status"`, texto
  *"Acima da política da empresa (teto de X%). Vai precisar de aprovação com
  alçada."* — e o **botão de salvar continua habilitado**;
- quando não há teto configurado → **nada** aparece;
- 🔴 **NA LISTA DE PEDIDOS, NADA.** O selo que uma versão anterior desta spec
  prometia **não existe**, e o motivo é estrutural, não de gosto.

  `acima_da_politica` mora em `pedido_comissoes` (§4.4), e essa tabela:
  **(a)** não tem linha para rascunho nenhum — a apuração nasce na aprovação;
  **(b)** tem RLS por beneficiário (§4.10, molde 2) — o vendedor **não** lê a
  linha do colega. Embutir `pedido_comissoes` no `select` de `listarPedidos`
  daria coluna vazia para metade das linhas por ausência e para a outra metade
  por recorte — e "vazio" seria indistinguível de "dentro do teto".

  A saída tentadora seria a tela comparar `desconto_pct > teto` na hora de
  desenhar a lista. **Isso é exatamente o risco 5**: mudar o teto amanhã
  repintaria o julgamento de toda venda já aprovada.

  **A separação que resolve, e ela é conceitual:** o aviso do diálogo é sobre
  **o presente** (este desconto, contra o teto de hoje) — comparação viva, e
  está certo que seja. O selo seria sobre **o passado** (aquele desconto,
  contra o teto daquele dia) — e o passado só existe onde o snapshot está.
  **Então o registro histórico aparece na aba Comissões** (§9.2), que é
  alimentada pela RPC, respeita o recorte e tem a coluna. Um dado por tela, cada
  um na tela onde ele é verdade.

  ⚠️ **Se o dono quiser o selo na lista de pedidos mesmo assim**, o caminho é
  uma coluna `acima_da_politica` em `pedidos` — o que exige o gatilho escrever
  em `pedidos` durante um `AFTER UPDATE` de `pedidos`, atravessando
  `trg_pedido_aprovado_e_imutavel` (`0054:379-385`). **Não é uma linha; é uma
  fase.** Dívida 136.

⚠️ **O molde deste aviso é o de colisão de nome de cliente**
(`AddClienteDialog.tsx`, `data-testid="cliente-colisao"`) — aviso que não
bloqueia, botão que continua habilitado. E a **dívida 97**
(`docs/ROADMAP-EMPRESA.md:2492`) registra que aquele nunca teve teste nenhum,
sendo *"o elemento memorável daquela fase"*. **Este tem** (§10.1 e §10.4): a
mesma armadilha não passa duas vezes.

⚠️ **A tela lê o teto de `vendas_politica`, que é legível por todo membro**
(§4.10, molde 1). Se a consulta falhar ou a tabela não existir ainda
(`PGRST205`, antes da aplicação), a tela **não avisa nada** — nunca avisa
"dentro do teto" por não saber. Fail-quiet aqui é correto: o aviso é
conveniência, e a D2 já disse que nada bloqueia.

---

## 6. A comissão (`5.6`)

### 6.1 A regra, em uma frase

> **Aprovado o pedido, a comissão fica DEVIDA sobre o valor líquido; ela é
> LIBERADA na proporção do que já foi recebido; cancelado o pedido, ela é
> marcada como cancelada e some dos dois números.**

### 6.2 Como se calcula — e por que a base NÃO é recalculada

🔴 **A base é a soma de `pedido_parcelas.valor` daquele pedido.** Não é
`sum(quantidade × valor_unitario) − desconto`, não é um recálculo, não é um
número vindo do cliente.

**Por quê, e esta é a decisão que evita repetir a dívida 103.** A regra de
"total do pedido depois do desconto" já existe **duas** vezes neste repo: em
TypeScript (`app/src/lib/vendas.ts:52-70`, `subtotalCent`/`totalCent`) e em
plpgsql (guarda 7 de `aprovar_pedido`, `0054:597-602`). A dívida 103
(`docs/ROADMAP-EMPRESA.md:2517`) registra essa duplicação como *"um centavo
esperando meses"*. **Uma terceira implementação seria a pior decisão desta
fase.**

E ela é desnecessária: no instante em que o gatilho roda, as parcelas **já estão
gravadas** (o laço de `0054:638-663` roda antes da guarda 10), e a soma delas é
**exatamente** o total que a guarda 7 calculou — o rateio de centavos tem
invariante de soma exata, provado pelo caso 3 do teste da fase 1. Somar as
parcelas é **ler o resultado**, não refazer a conta.

Efeito colateral desejado: **a base da comissão é sempre igual ao dinheiro que
de fato entrou em `transacoes`.** Se um dia divergirem, o bug está no rateio, e
o teste da fase 1 pega antes.

E é **D5 de graça**: como a guarda 7 já subtraiu o desconto antes do rateio, a
soma das parcelas **é** o líquido. Comissionar sobre o bruto exigiria refazer a
conta ao contrário — mais uma razão para a D5 ser a escolha barata, além da
razão de mérito escrita em §2.

### 6.3 Quem recebe

`beneficiario_id := pedidos.criado_por` — quem **emitiu** o pedido.

**Assumido, revisar (§14 item 1).** As alternativas e por que as recusei:

- **`oportunidades.responsavel_id`** (`0052:123`): é *"metadado de negocio"* que
  *"NAO entra em policy nenhuma"* (`0052:136-137`), pode apontar para qualquer
  usuário da instância (dívida 96, `docs/ROADMAP-EMPRESA.md:2491`) e não muda
  quando outra pessoa fecha a venda.
- **`aprovado_por`**: comissionaria o gerente, não o vendedor. Errado no mundo.
- **Rateio entre duas pessoas**: não há tela, não há dado, e o dono não pediu.
  Dívida 127.

⚠️ **`criado_por` é nullable** (`0054:160`, aviso 3 do cabeçalho `:37-41`):
apagada a conta do vendedor, o pedido fica sem autor. A apuração então grava
`beneficiario_id = null`, `percentual` do padrão do espaço e o valor — a linha
existe, e a tela a mostra como **"beneficiário removido"**, nunca com o UUID cru
(mesma escolha que a fase 1 fez para `aprovado_por`,
`2026-09-04-vendas-fase1-design.md:1386-1388`). Um hash em tela é pior que uma
frase honesta.

### 6.4 O "liberado" — derivado, nunca gravado (D3)

**A ordem do dono é explícita: não inventar gatilho novo em `transacoes`.** A
consequência mecânica é que **o liberado não pode ser materializado**: ele muda
no instante em que alguém marca uma transação como efetivada, e a única forma de
uma coluna acompanhar isso seria um gatilho ali.

Então ele é **calculado na leitura**, e a fonte é o estado das parcelas que já
existem — `pedido_parcelas` ⟶ `transacoes.efetivada`, pela FK simples
`transacao_id` (`0054:303-308`).

**A regra do rateio da comissão pelas parcelas** (uma implementação, no banco):

```
Para o pedido P, com comissão de valor V e base B, e parcelas p_1..p_n
(valores em reais, `pedido_parcelas.valor`):

  fatia_i = round(V * p_i / B, 2)              para i = 2..n
  fatia_1 = V - soma(fatia_2..fatia_n)         o resto vai na PRIMEIRA

  liberado(P) = soma das fatia_i cujas parcelas estão RECEBIDAS
                (transacao_id não nulo E transacao.efetivada = true)

  Com B = 0 (pedido de valor zero): liberado = 0, sem divisão.
```

**O resto na primeira parcela**, e não na última: é **a mesma doutrina** de
`ratearParcelas` (`app/src/lib/vendas.ts:79-111`: *"quem paga a entrada absorve
o centavo, e é a que o usuário confere primeiro"*) e da guarda 8 de
`aprovar_pedido` (`0054:620-625`). Três lugares, uma regra.

🔴 **E quando a apuração está cancelada, o `liberado` é calculado do mesmo
jeito.** A RPC **não** trata cancelamento: ela devolve `liberado` numérico
sempre, e `cancelada_em` ao lado. **Quem decide mostrar "—" é a tela** (§9.2).

O motivo de fixar isto por escrito: dois implementadores competentes leriam a
§9.2 de formas incompatíveis — um faria a RPC devolver `0`, outro `null`, um
terceiro deixaria para a tela. **`null` seria o pior dos três**: a coluna é
`numeric` na assinatura tabular (§4.8), e um nulo ali quebra o consumo tipado e
o mock do smoke. **A RPC nunca devolve nulo em `liberado`** — com base zero ou
sem parcela recebida, devolve `0.00`. O `coalesce` é obrigatório e a asserção
está no caso 4.

⚠️ **Invariante que o teste prende:** com **todas** as parcelas recebidas,
`liberado = valor` **exatamente**. É o análogo do invariante de soma do rateio
de parcelas, e é o que impede um centavo de sobrar ou faltar na conta que o dono
usa para pagar gente (§10.2, caso 3).

### 6.5 Por que a leitura precisa de uma função com privilégio — e qual é o risco

🔴 **Este é o ponto onde a fase 2 tem de escolher entre um número certo e uma
função `definer` a mais. Escolho a função, e escrevo o porquê inteiro.**

O problema, medido por leitura: `transacoes_select` (`0032:271-417`) **recorta
por escopo**. Um vendedor de escopo `proprios` **não vê** as transações do
próprio pedido — quem as criou foi o **aprovador** (`criado_por = v_uid` dentro
de `aprovar_pedido`, `0054:654`), e o setor delas é o do pedido, não o dele. A
fase 1 já registrou esse efeito como um dos cinco estados da ficha:
*"lançamento fora do seu alcance"*
(`2026-09-04-vendas-fase1-design.md:1404`, `PedidosDoEspaco.tsx:505-523`).

Consequência direta: **calculado no cliente, o "liberado" do próprio vendedor
seria sempre zero** — ele não enxerga o `efetivada` das parcelas dele. A tela
mentiria para exatamente a pessoa cujo dinheiro está em jogo.

**A saída é `comissoes_do_espaco(p_espaco uuid)`, `security definer`** (§4.8),
que faz a conta **no servidor**, onde o recorte não cega, e devolve **só** as
colunas da apuração.

**As guardas, na ordem** (molde de `aprovar_pedido`, `0054:494-573`, e de
`membros_do_espaco`, `0022_tenancy.sql:714-768`):

1. **Sessão ausente** (`auth.uid()` nulo) → exceção `28000`. Fail-closed, nunca
   `return` vazio silencioso.
2. **Vínculo ATIVO no espaço pedido** → senão `42501`. É o que impede a função
   de ser um leitor universal: `p_espaco` é parâmetro, e **o parâmetro só serve
   depois desta guarda**.
3. **O recorte das linhas, dentro da própria consulta**, com o **mesmo**
   predicado da policy de §4.10:
   `beneficiario_id = auth.uid() or p_espaco in (select espacos_escopo_tudo())`.
   Um eixo, uma regra, dois lugares concordando — e o caso 5 de §10.2 prova os
   dois com a mesma tabela de atores.

**O risco, dito antes da defesa.** `security definer` roda como `postgres` e
**ignora RLS**. Se a guarda 2 falhar ou for esquecida, esta função **lê o
faturamento parcelado de qualquer empresa da instância**. É a mesma categoria de
código que a `0054:431-434` chama de a mais perigosa do repo.

**Três coisas limitam o dano, e as três precisam continuar verdadeiras:**

- **Ela só LÊ.** Nenhum `insert`, `update` ou `delete` — ao contrário das duas
  funções da fase 1, uma das quais **apaga** transações.
- **Ela devolve um recorte estreito:** ids, número do pedido, nome do cliente,
  base, percentual, valor, liberado. **Não devolve** valor de transação,
  descrição, data, conta nem setor. Mesmo que a guarda caísse, o que vazaria é o
  agregado por pedido, não o extrato.
- **O parâmetro de espaço é a superfície perigosa**, e é a mesma que
  `membros_do_espaco(p_espaco)` já expõe desde a `0022` — com a mesma defesa (a
  guarda de vínculo). É precedente, não invenção. ⚠️ Note a diferença
  deliberada em relação a `aprovar_pedido`, que recebe **um id de pedido** de
  propósito (`0054:449-451`): lá o parâmetro **escolheria onde ESCREVER**; aqui
  ele escolhe onde ler, e a guarda 2 fecha.

### 6.6 O que fica em TypeScript — e o que deliberadamente NÃO fica

**Fica:** somar as linhas que a RPC devolveu (`devidaTotal`, `liberadaTotal`),
descartando as canceladas; e `acimaDaPolitica(descontoPct, tetoPct)`, uma
comparação de duas casas.

🔴 **NÃO fica: a regra do rateio da comissão.** Ela existe **uma única vez**,
dentro da RPC. A tela não recalcula fatia nenhuma — ela exibe `liberado` como o
servidor mandou.

**Isso é uma escolha contra o hábito desta base de código**, e o motivo é a
dívida 103: a fase 1 duplicou a regra do rateio de parcelas em dois idiomas
**porque a prévia ao vivo do diálogo precisava dela antes de existir servidor**
(`2026-09-04-vendas-fase1-design.md:1299-1302`). **Aqui não há prévia:** a
comissão só existe depois da aprovação. Sem a necessidade, não há a duplicação —
e não há segundo teste para prendê-la.

### 6.7 O que acontece quando um pedido é cancelado depois de a comissão existir

Ramo 2 do gatilho (§4.6): `cancelada_em = now()`. **A linha não é apagada.**

- **Nos dois números:** uma apuração com `cancelada_em` não nulo **não entra**
  nem no devido nem no liberado. A RPC devolve a linha (com `cancelada_em`
  preenchido) e a tela a mostra riscada, numa seção "canceladas" — o dono
  precisa ver que existiu, senão "por que caiu R$ 3.000 da minha comissão?" não
  tem resposta.
- **A borda impossível, e por que é impossível:** uma comissão **liberada** cujo
  pedido é cancelado depois. Não acontece, porque `cancelar_pedido` **recusa**
  quando alguma parcela está `efetivada` (`0054:851-854`) ou foi editada à mão
  (`:856-859`), e a recusa é **atômica** (`0054:732-734`).
- ⚠️ **A borda que SOBRA, dita por extenso:** a parcela **órfã** (dívida 105) —
  alguém apagou a transação pela tela de Lançamentos, `transacao_id` virou nulo
  pelo `on delete set null`, e o `continue` de `0054:847-849` deixa o
  cancelamento passar. Se aquela parcela **estava recebida** antes de ser
  apagada, houve comissão liberada sobre dinheiro que agora não existe. **Nada
  nesta fase conserta isso**, e a razão é que a fase 1 já aceitou a órfã como
  dívida. Dívida 128, e o roteiro manual do dono passa por ela (§15, passo 6).
- **Reaprovação:** o pedido cancelado não volta (`0054:896-900`); o caminho é
  "duplicar em novo rascunho", que gera **pedido novo** e, aprovado, **apuração
  nova**. O histórico fica com as duas — a cancelada e a viva.

---

## 7. O handoff para operações (`5.7`)

### 7.1 A ação

No pedido **aprovado**, um botão: **"Abrir projeto"**. Um clique, um
`ConfirmDialog` (a fase 1 já exige confirmação para aprovar e cancelar,
`2026-09-04-vendas-fase1-design.md:1454-1456`), e o projeto nasce preenchido.

🔴 **A rota `/empresa/projetos` NÃO EXISTE** — conferido em
`app/src/routes/paths.ts`, que não tem entrada nenhuma para projetos. A tela de
projetos é a **sub-aba** `?aba=projetos` **dentro do Orçamento**
(`OrcamentoPage.tsx:38, :112`), e não há item "Projetos" na navegação. O link
correto é **`/empresa/orcamento?aba=projetos`**, e escrever a rota inventada
daria 404 no único momento em que o usuário quer ver o resultado do handoff.

Depois de aberto, o botão vira um **link** para `/empresa/orcamento?aba=projetos` com o nome
do projeto — o vínculo existe e a tela mostra, em vez de oferecer de novo.

### 7.2 O que ele preenche

`projetos` tem sete colunas (`0051:38-55`), e cada uma recebe um valor com
razão:

| Coluna | Valor | Por quê |
|---|---|---|
| `nome` | `'Pedido #' \|\| numero \|\| ' - ' \|\| nome do cliente` | O número já é único por espaço (`uq_pedidos_numero`, `0054:246-247`) e o nome do cliente é o que o operador procura. `projetos.nome` **não é único** (`0051` não criou índice único de nome) — dois pedidos do mesmo cliente convivem |
| `receita_prevista` | **a soma das parcelas** do pedido | Mesma fonte da base da comissão (§6.2): é o dinheiro que de fato foi lançado. **Não** `oportunidades.valor_estimado`, que é estimativa de funil e a fase 1 recusou explicitamente como fonte (`2026-09-04-vendas-fase1-design.md:104-108`) |
| `valor_investido` | **`0`** | O custo do projeto **não existe** no momento do handoff — ele nasce da execução (`7.4` do mapa). Gravar qualquer outro número seria inventar. O default da coluna já é `0` (`0051:42`) e a ficha mostra "R$ 0,00" honestamente |
| `data_inicio` | `current_date` | O aceite é hoje. Mesma doutrina da data-base das parcelas (`0054:613-618`): a data que conta é a da decisão, não a do rascunho |
| `data_fim` | `null` | Prazo de entrega não está no pedido. O `check` de coerência (`0051:53-54`) aceita nulo |
| `espaco_id` | o do **pedido**, lido da linha travada | Nunca de parâmetro — §7.4, guarda 2 |
| `id`, `criado_em` | defaults | — |

⚠️ **O projeto nasce visível para todo o espaço** (`projetos_select` é por
espaço, `0051:103-106`) — inclusive com a receita prevista. É a dívida 72/82
outra vez, e continua sendo desenho: `projetos` é transversal por decisão do
dono em 03/09 (`0051:94-100`).

### 7.3 Como o vínculo é representado — e o `42501` que decide o desenho

🔴 **O vínculo é uma linha em `pedido_projetos` (§4.5), e NÃO uma coluna
`pedidos.projeto_id`. O motivo é mecânico e vale a pena escrever inteiro,
porque é a armadilha número 1 desta fase.**

Se alguém puser `projeto_id` em `pedidos`, a gravação seria
`update public.pedidos set projeto_id = ... where id = ...` **numa linha cujo
`status` é `'aprovado'`**. O gatilho `trg_pedido_aprovado_e_imutavel`
(`0054:365-388`, gatilho em `:424-427`) testa:

```sql
if old.status <> 'rascunho'::public.status_pedido
   and not (
         coalesce(pg_catalog.current_setting('vendas.motor', true), '') = 'on'
     and old.status = 'aprovado'::public.status_pedido
     and new.status = 'cancelado'::public.status_pedido
   ) then
  raise exception '%', c_congelado using errcode = '42501';
```

Nesse update, `old.status` é `'aprovado'` (≠ rascunho) e `new.status` continua
`'aprovado'` (≠ cancelado) — **a exceção estoura**. E o erro **está certo**: o
gatilho existe para isso.

**As duas saídas, e por que escolhi a segunda:**

- **(a) Republicar `pedido_aprovado_e_imutavel`** para admitir uma segunda forma
  legítima (por exemplo, `to_jsonb(new) - 'projeto_id' = to_jsonb(old) -
  'projeto_id'` com a GUC ligada). É tecnicamente possível e testável.
  **Recusada:** é reescrever, em produção, o gatilho que protege a imutabilidade
  do pedido — para guardar **um uuid**. A relação risco/benefício é a pior da
  fase, e a `0054` foi declarada imutável.
- **(b) Tabela de vínculo** (`pedido_projetos`): **nenhuma** linha de `pedidos`
  é tocada, o gatilho nem é acionado, os dois alvos de FK composta **já
  existem** (`0054:242` e `0051:74-75`), e a cardinalidade 1:1 fica **no banco**
  (PK + unique, §4.5), não numa convenção.

O custo de (b), dito por extenso: perguntar "qual o projeto deste pedido?" exige
um join, e a leitura da tela ganha um `select` aninhado
(`projeto:pedido_projetos(projeto:projetos(id, nome))`) no molde do aninhado de
três níveis que `services/pedidos.ts:17-25` já faz. Para os volumes desta
aplicação, irrelevante.

### 7.4 Quem pode disparar — e a mudança de privilégio que isso é

`abrir_projeto_do_pedido(p_pedido uuid) returns uuid`, `security definer`.

**Por que precisa de privilégio, sem rodeio:** `projetos_insert` exige
`espaco_id in (select public.espacos_meus_como_dono())` (`0051:108-111`). **Um
vendedor não cria projeto hoje.** Sem a função, o handoff só funcionaria para o
dono — e um handoff que só o dono dispara não é handoff, é mais uma tarefa do
dono.

**As guardas, na ordem exata** (molde literal de `0054:494-573`):

1. **Sessão ausente** → `28000`, fail-closed.
2. **Ler a linha do pedido com `for update`** → se não existe, `P0002`.
   ⚠️ **Todo `espaco_id` daqui em diante vem DA LINHA DO PEDIDO, nunca de
   parâmetro** — a função recebe **um único** argumento, pela razão escrita em
   `0054:449-451`: parâmetro de espaço é a superfície por onde um chamador
   escolheria onde escrever.
3. **Vínculo ATIVO** no espaço do pedido → `42501`. Membro desligado (`0036`)
   não abre nada.
4. **Status é `aprovado`** → senão `42501`. Rascunho não vira projeto (não há
   dinheiro nem número); cancelado, menos ainda.
5. **A ALÇADA — o predicado da fase 1 MENOS a terceira perna.** Duas pernas,
   não três:

   ```sql
   if not (
        v_espaco in (select public.espacos_meus_como_dono())
     or v_espaco in (select public.espacos_onde_posso('aprovar_desconto'::public.permissao_cargo))
   ) then
     raise exception '%', c_sem_alcada using errcode = '42501';
   end if;
   ```

   🔴 **A perna que NÃO vem, e por quê.** As duas funções da fase 1 têm uma
   terceira: `or (v_pedido.desconto_pct = 0 and v_pedido.criado_por = v_uid)`
   (`0054:550-556`, `:810-816`). Lá ela é certa — *"pedido sem desconto, o
   próprio autor aprova"* é o caso em que **não há desconto para alçar**.
   Copiada para cá, ela diria outra coisa: **qualquer vendedor, sem cargo
   nenhum, criaria linha em `projetos`** bastando que a venda dele tivesse 0%
   de desconto. Isso não é a expansão de privilégio que a §2.1 descreve e que a
   dívida 124 registra — aquela é *"quem tem `aprovar_desconto` passa a criar
   projeto"*, e um vendedor comum **não tem o verbo**.

   ⚠️ **É o mesmo erro de copiar predicado que a fase 1 cometeu em outro
   lugar**: o molde é literal só enquanto o que ele protege é o mesmo. Aqui não
   é — lá o eixo é *aprovar desconto*, aqui é *criar projeto*.

6. **O ALCANCE DE SETOR — a segunda perna, e ela é obrigatória**, idêntica a
   `0054:568-573` e `:826-831`:

   ```sql
   if not (
        v_espaco in (select public.espacos_escopo_tudo())
     or v_pedido.setor_id is not distinct from (select public.meu_setor_no(v_espaco))
   ) then
     raise exception '%', c_outro_setor using errcode = '42501';
   end if;
   ```

   Sem ela, um gerente com o verbo e escopo `setor` restrito ao setor A abre
   projeto de uma venda do setor B — contornando o eixo que a fase 1 fechou em
   **três** lugares. Agora são quatro, e o comentário da migration diz
   literalmente: **se um mudar, os quatro mudam**.

**A consequência de privilégio, escrita para o dono não descobrir depois:**
🔴 **quem tem `aprovar_desconto` passa a poder CRIAR uma linha em `projetos`**,
coisa que a `0051` reservava ao dono. Não é escalada acidental — é o preço do
handoff, e é limitado: a função cria **um** projeto, com nome e valores que
**ela** decide (§7.2), ligado a **um** pedido que a pessoa já podia aprovar.
Ela **não** dá `update` nem `delete` em `projetos`, que continuam do dono.
**Dívida 124.** ⚠️ Se o dono não quiser isso, a alternativa é cortar **a perna
2** da guarda 5 (só dono abre projeto) — uma linha, e o handoff volta a ser
tarefa dele. A perna 3 já não existe, pelo motivo escrito na guarda.

### 7.5 O clique duplo

**Guarda 7, e a resposta é o id existente, não uma exceção:**

```sql
select pp.projeto_id into v_projeto
  from public.pedido_projetos pp
 where pp.espaco_id = v_espaco and pp.pedido_id = p_pedido;
if found then
  return v_projeto;             -- NOOP deliberado. Ver o paragrafo abaixo.
end if;
```

⚠️ **Isto DIVERGE da doutrina da fase 1, e a divergência é deliberada.** Lá,
aprovar um pedido já aprovado é **erro, não noop** (`0054:518-522`), *"silêncio
aqui geraria parcelas duplicadas na segunda chamada"*. **Aqui o raciocínio se
inverte:** o dano do clique duplo seria **um segundo projeto**, e é exatamente
isso que o retorno do id existente impede. Não há efeito colateral a duplicar —
há um objeto a **não** duplicar. E a resposta certa para "abra o projeto deste
pedido" quando ele já está aberto é **o projeto**, não um erro.

**Três camadas fecham o clique duplo, e a ordem importa:**

1. o `for update` da guarda 2 **serializa** duas chamadas concorrentes;
2. a guarda 7 devolve o id existente na segunda;
3. se as duas passarem por alguma razão, a **PK `(espaco_id, pedido_id)`**
   devolve `23505` — o banco é a última palavra, como sempre.

A tela também esconde a ação quando o vínculo já existe (§7.1) — **conveniência,
não segurança**, exatamente como a fase 1 escreveu sobre o gating de aprovar
(`PedidosDoEspaco.tsx:59-62`).

---

## 8. O cadastro definitivo do cliente (`5.5`)

### 8.1 O que as dívidas 78 e 79 pediram

- **Dívida 79** (`docs/ROADMAP-EMPRESA.md:2457`): `endereco`/`municipio`, que
  `10.4` (fatura) e `11.4` (NFS-e) vão exigir. Explicitamente adiado, não
  esquecido (`0052:14-17`).
- **Dívida 78** (`:2456`): `documento` (CPF/CNPJ) ficou de fora **de propósito**.
  O motivo, transcrito de `0052:19-23`:

  > *"Sob RLS le-todos-do-espaco, o CPF de um cliente PESSOA FISICA ficaria
  > legivel por todo membro. RLS e por LINHA, nao por coluna -- a mesma regra
  > que obrigou a RPC `security definer` `membros_do_espaco` a nao vazar CPF
  > junto com o nome."*

### 8.2 O documento: por que agora pode — o recorte, não a permissão

🔴 **A resposta honesta não é "agora pode": é "agora o dado mora noutro lugar".**
A razão que tirou o documento da fase 1 continua **inteiramente válida** — RLS é
por linha, não por coluna, e `clientes_select` continua liberando a linha
inteira para todo membro (`0052:218-221`).

**O recorte que torna seguro: uma tabela irmã, `cliente_documentos`
(§4.9), com RLS própria** — leitura só para quem tem **escopo `tudo`** (que já
inclui o dono, `0032:129-130`), escrita só para o dono.

**Por que isso resolve de verdade, e não só de nome:**

1. **A unidade de recorte do Postgres é a linha.** Pondo o documento numa linha
   **separada**, o recorte por linha passa a ser exatamente o recorte que se
   queria. Não é contorno: é usar o mecanismo como ele é. É a **mesma jogada**
   que a `0021` fez com `tentativas_cpf` (tabela à parte, `revoke all` para
   `authenticated`, `0021:385-387`) e o mesmo problema que obrigou
   `membros_do_espaco` a existir.
2. **Não depende de `grant` de coluna.** A alternativa óbvia seria
   `grant select (colunas) on clientes` — e o `CLAUDE.md` diz por que ela é
   frágil: *"`revoke update on table` é desfeito pelo grant em massa da 0016"*,
   e a `0021:212` traz o aviso literal *"CUIDADO AO REAPLICAR A 0016 DEPOIS
   DESTA"*. Grant de coluna evapora sem erro; **ausência de policy não evapora**
   (cuidado herdado 4).
3. **O recorte escolhido é um eixo que já existe.** `espacos_escopo_tudo()`
   (`0032:116-131`) é literalmente *"espacos em que o chamador ve TODOS os
   lancamentos"*. Quem já vê o extrato inteiro da empresa ver o CPF do cliente é
   coerente; quem só vê o próprio setor, não. **Nenhum eixo novo** — e a fase 1
   nos ensinou o preço de um eixo novo (§4.2).

**O que este recorte NÃO faz, dito por extenso:**

- **Não mascara.** Quem lê a linha lê o documento inteiro. Mascarar na tela para
  quem já tem a linha é decoração — o dado chega ao navegador de qualquer jeito.
  O recorte real é a RLS.
- **Não trata `email`/`telefone`**, que continuam em `clientes` e legíveis por
  todo membro — **dívida 99** (`docs/ROADMAP-EMPRESA.md:2494`), que aponta
  exatamente essa incoerência. **Assumido, revisar (§14 item 5):** mover os dois
  para `cliente_documentos` (renomeando-a) seria coerente, mas quebra a tela de
  Comercial já entregue e sai do recorte dos quatro microprocessos.
- **Não valida por `check`.** Os validadores de dígito existem
  (`public.cpf_dv_valido`, `0021:306`; `public.cnpj_dv_valido`, `0022:425`) mas
  os dois têm `revoke all ... from authenticated` (`0021:357`, `0022:476`) — um
  `check` que os chame é avaliado com os privilégios de quem escreve e
  **falharia com `42501`** para todo usuário comum. A validação vai num **gatilho
  `before insert or update` `security definer`** (`cliente_documento_valido()`),
  que roda como `postgres` e alcança as duas funções. Ele normaliza (só
  alfanumérico, maiúsculo — molde de `0054:1247`) e recusa DV inválido com
  `22023`, no mesmo código que `criar_espaco_empresa` usa para CNPJ inválido
  (`0054:1249`). **A mensagem acentuada vai em constante** — cuidado herdado 3.

### 8.3 O endereço

Sete colunas em `clientes` (§4.9), todas nulas. **Ficam em `clientes` mesmo**, e
não na tabela irmã, porque:

- endereço de cobrança é **dado operacional** de quem emite fatura, e `10.4`
  vai lê-lo junto com o nome, numa consulta só;
- ele é do **cliente** (que é quase sempre PJ neste produto), não da pessoa;
- e o argumento da dívida 78 é sobre **documento de pessoa física**, que é o que
  identifica alguém — não sobre onde a empresa fica.

**Assumido, revisar (§14 item 6):** para um cliente pessoa física, o endereço
**é** dado pessoal, e este parágrafo aceita a mesma incoerência que a dívida 99
aponta. Corrigir é mover as sete colunas para a tabela recortada, e o custo é a
tela de Comercial.

⚠️ **O que falta para a NFS-e (`11.4`) mesmo depois desta fase:** o **código
IBGE do município** — a nota exige o código, não o nome. Dívida 129.

### 8.4 Quem preenche

**Continua sendo o dono** (`clientes_insert`/`_update` exigem
`espacos_meus_como_dono()`, `0052:223-235`), e esta fase **não abre isso**.

**Por quê:** abrir a escrita de `clientes` é a **dívida 81**
(`docs/ROADMAP-EMPRESA.md:2459`), que a própria `0052:211-214` chama de *"a
decisão com maior chance de o dono reverter"*. É uma decisão de produto, ela
vale para a tela inteira de Comercial (não só para o cadastro definitivo), e
tomá-la de carona aqui seria ampliar o escopo dos quatro microprocessos.

⚠️ **A consequência prática, para o dono decidir com o fato na mão:** o `5.5`
do mapa é *"cadastro definitivo do cliente"* e, do jeito que fica, **quem
completa o cadastro é o dono**, não o vendedor que fechou a venda. Se isso
inviabiliza o fluxo na prática, o conserto é a dívida 81 — uma migration de três
policies. **Dívida 121, e é a primeira pergunta que eu levaria ao dono.**

---

## 9. UI

### 9.1 Duas sub-abas novas em `VendasPage`

A estrutura de `?aba=` **já existe** e nasceu para isto:
`app/src/features/empresa/VendasPage.tsx:43` tem `const ABAS = [{ id: 'pedidos',
rotulo: 'Pedidos' }] as const;`, e o docblock em `:39` diz por quê — *"`5.6`
(comissão) é a segunda e reformar depois custa mais que já nascer com a
estrutura"*. Esta fase **usa** o mecanismo:

```ts
const ABAS = [
  { id: 'pedidos',   rotulo: 'Pedidos' },
  { id: 'comissoes', rotulo: 'Comissões' },
  { id: 'politica',  rotulo: 'Política' },
] as const;
```

`ehAbaId` (`:47-49`) passa a testar os três; o resto do mecanismo (`?aba=` com
`{ replace: true }`, `role="tablist"`, painéis `role="tabpanel"` com só o ativo
montado) **não muda**.

✅ **Nenhuma asserção de contagem quebra**, e isto foi conferido, não presumido:
a nav continua com **11** itens (`itensDeNavegacao.ts:76` já tem Vendas) e o
enum continua com **10** verbos (`permissoes.ts:43-54`). A fase 1 quebrou **17
asserções em 11 arquivos**; esta quebra **zero**. É a diferença entre acrescentar
um setor e acrescentar sub-abas dentro de um que já existe.

**Rótulos de rastreabilidade** (`RotuloDeMicroprocesso`, molde de
`PedidosDoEspaco.tsx:249`):

- aba Comissões → `codigo="5.6"` `texto="apuração de comissão"`;
- aba Política → `codigo="5.2"` `texto="conferência da política"`.

⚠️ A cor é `text-text-muted` e **não muda**: `contraste-tokens.spec.ts` mede
este componente sobre `bg-base` exigindo 4,5:1.

### 9.2 A aba Comissões — os dois números

**O elemento memorável da fase:** no topo, **dois** totais lado a lado, e a
diferença entre eles explicada em uma linha:

```
  DEVIDO           JÁ LIBERADO
  R$ 4.200,00      R$ 1.400,00
  o que a empresa deve por vendas aprovadas
  · liberado acompanha o que o cliente já pagou
```

Abaixo, a tabela — uma linha por apuração, agrupada por pessoa:

| Coluna | Conteúdo |
|---|---|
| Pessoa | nome de `useMembros` (RPC `membros_do_espaco`), **"beneficiário removido"** quando não casa — §6.3 |
| Pedido | `#numero` + cliente, link para a aba Pedidos |
| Base | `formatBRL(base)`, `font-dado`, à direita |
| % | `percentual` |
| Devido | `formatBRL(valor)` |
| Liberado | `formatBRL(liberado)`, com **"—" quando a apuração está cancelada** |
| Política | selo discreto quando `acima_da_politica` — §5.4 |

**Rodapé:** *"N apurações · devido R$ X · liberado R$ Y"*, contando **só as não
canceladas**; as canceladas vão numa seção própria, riscadas.

**Quem vê o quê:** a RPC já recorta (§6.5). Um vendedor comum abre a aba e vê
**as apurações dele**, com os dois números dele. O dono e quem tem escopo `tudo`
veem todas. **A tela não decide nada disso** — ela mostra o que voltou.

**Estados**, na disciplina de `ProjetosDoEspaco.tsx:122-145`: `isPending` →
skeleton `role="status" aria-live="polite"`; `isError` **com lista vazia** →
`role="alert"` com **duas frases distintas** (tabela ausente × rede); vazio →
frase. Refetch que falha **não** apaga uma lista já carregada.

### 9.3 A aba Política — só o dono edita

Um formulário de **dois campos** (teto de desconto %, comissão padrão %) e uma
tabela de **percentual por pessoa** (D4), com as pessoas vindas de `useMembros`.

- Para quem **não** é dono: os campos aparecem **em leitura**, com o valor. Não
  esconder — o vendedor precisa saber qual é o teto e qual é o percentual dele.
  ⚠️ Mas o percentual **dos outros** não aparece: a policy de §4.10 já não
  devolve aquelas linhas. **A tela não filtra nada** — ela mostra o que voltou.
- 🔴 **E a lista de linhas depende de QUEM olha — as duas regras não são a
  mesma:**
  - **para o dono:** a tabela itera sobre **`useMembros`**, e quem ainda não tem
    percentual aparece com o campo vazio. **Tem de ser assim** — iterar só sobre
    `vendas_comissionados` tornaria impossível atribuir o primeiro percentual a
    alguém, que é justamente a operação que essa tela existe para fazer;
  - **para os demais:** a tabela itera sobre **as linhas que voltaram**, e
    voltou no máximo uma (a dele). Iterar sobre `useMembros` aqui listaria os
    colegas com percentual em branco — sugerindo *"ninguém tem comissão"* onde
    a verdade é *"você não pode ver"*. É a mesma confusão que a marca de
    documento resolve na §9.5, e ela não pode voltar por outra porta.
- Salvar em cima da política do espaço é `upsert` por `espaco_id` (PK).
- 🔴 **Campo vazio vira `null`, NUNCA `0`.** O caminho natural em React é
  `Number(e.target.value)`, e `Number('')` é **`0`** — o que gravaria
  `desconto_teto_pct = 0.00`. Isso não é "sem teto": é **"nenhum desconto é
  permitido"**, e faria toda venda com 1% de desconto nascer carimbada como
  violação da política, retroativamente, para sempre. A §4.2 diz isso do lado do
  banco (*"NAO cair para zero"*); esta linha é a mesma regra do lado do
  formulário.

  A conversão é explícita e vale para os **dois** campos — e **`Number` sozinho
  não serve**: o teclado brasileiro digita `12,5`, e `Number('12,5')` é
  **`NaN`**, que o `check (percentual <> 'NaN'::numeric)` recusaria com `23514`
  (ou pior, gravaria se algum `check` faltasse). A vírgula vira ponto **antes**:

  ```
  const limpo = campo.trim().replace(',', '.');
  return limpo === '' ? null : Number(limpo);
  ```

  E `NaN` que sobrar (o usuário digitou `'abc'`) vira **`null`**, não zero —
  mesma doutrina do campo vazio.

  🔴 **E `null` significa coisas DIFERENTES nos dois lugares — não aplique a
  mesma conversão às cegas.** Os dois campos da política (`desconto_teto_pct` e
  `comissao_pct_padrao`) são **nulos permitidos** (§4.2): gravar `null` é a
  operação certa, e quer dizer "não configurado". Mas
  **`vendas_comissionados.percentual` é `not null`** (§4.3, `:304`) — mandar
  `null` ali devolve **`23502`**.

  | Campo | Limpar significa | O que o app faz |
  |---|---|---|
  | teto de desconto | "esta empresa não tem teto" | grava `null` |
  | comissão padrão | "não há padrão" | grava `null` |
  | **percentual de uma pessoa** | **"esta pessoa volta ao padrão"** | 🔴 **`apagarComissionado`** — apaga a LINHA |

  Apagar a linha é o que faz o `coalesce` do gatilho (§4.6) cair para o padrão
  do espaço. Gravar zero seria "esta pessoa não ganha comissão", que é outra
  coisa — e é a mesma armadilha do teto, num campo diferente. **É função pura, mora em
  `app/src/lib/vendas.ts` e é testada em `10.1`** — com os dois casos que
  importam: string vazia → `null`, e `'0'` → `0` (o dono que **quer** proibir
  desconto tem de conseguir).

### 9.4 O handoff na aba Pedidos

Na linha do pedido **aprovado**, ao lado de "Cancelar pedido"
(`PedidosDoEspaco.tsx:340`): **"Abrir projeto"**, com `ConfirmDialog`. Quando o
vínculo já existe, o lugar do botão mostra **"Projeto aberto: <nome>"**, como
link.

🔴 **Gating: NÃO é `podeAgirSobrePedido`.** Aquele existe e serve a aprovar e
cancelar, mas tem **três** pernas de alçada — dono, `aprovar_desconto`, **ou
desconto zero com autoria própria** (`PedidosDoEspaco.tsx:157-159`). A RPC do
handoff perdeu justamente a terceira (§7.4). Reusar o predicado inteiro
**mostraria o botão habilitado ao vendedor comum no pedido dele com 0% de
desconto**, e o clique voltaria `42501` — o exato defeito que o gating existe
para evitar, e que a fase 1 já pagou uma vez (achado C4 da revisão do branch,
citado no docblock daquela função).

**O que fazer:** um predicado irmão, `podeAbrirProjeto(p)`, no mesmo arquivo e
logo abaixo, com **duas** pernas de alçada (dono **ou** `aprovar_desconto`) e a
**mesma** perna de setor. O comentário dele diz, em uma linha, por que existe
separado — senão o próximo leitor "simplifica" os dois de volta num só.

⚠️ **Conveniência, não segurança** (`PedidosDoEspaco.tsx:59-62`): quem decide é
o banco. O gating errado não abre brecha; ele **mente para o usuário** sobre o
que ele pode fazer.

### 9.4.1 O cadastro definitivo na aba Clientes (`5.5`) — a tela que faltava

🔴 **Sem esta subseção o microprocesso `5.5` não é entregue.** A migration cria
sete colunas de endereço e a tabela do documento, e **nenhuma tela as mostra** —
o passo 6 do roteiro manual (§15) pede *"abrir o cliente e preencher documento,
município e UF"*, e não havia onde. Um plano escrito sobre a versão anterior
desta spec nasceria sem tarefa nenhuma de frontend para clientes.

**Onde mora:** `AddClienteDialog.tsx` (o diálogo que já cria e edita cliente) e
`ClientesDoEspaco.tsx` (a lista) — **na aba Comercial**, não em Vendas. O
cadastro é do cliente, e é lá que ele vive.

**O diálogo ganha duas seções, abaixo dos campos que já existem:**

1. **Endereço** — logradouro, número, complemento, bairro, município, UF, CEP.
   Tudo opcional (cadastro incompleto é estado legítimo, §4.9). **UF é um
   `select` das 27 unidades**, não campo livre: o `check` do banco exige duas
   maiúsculas, e digitar "sp" minúsculo devolveria `23514` — erro do banco por
   uma coisa que a tela sabia evitar. **CEP tem máscara na exibição e é gravado
   sem máscara** (§4.9); a normalização é função pura em `lib/documento.ts` ou
   `lib/vendas.ts`, testada em `10.1`.
2. **Documento** — um `select` de tipo (CPF/CNPJ) e o campo. Grava em
   `cliente_documentos`, **não** em `clientes` — tabela separada, RLS
   recortada (§8.2). A validação de dígito verificador **já existe no bundle**
   (`app/src/lib/documento.ts`) e roda **antes de enviar**, para o usuário ver o
   erro no campo em vez de receber `22023` do gatilho. ⚠️ **A validação da tela
   é conveniência; a do banco é a que vale** — as duas existem de propósito, e
   a do banco não sai.

**Os três estados do documento**, pela tabela de decisão da §9.5 — e a tela
**não** inspeciona cargo para escolher entre eles:

| Situação | O que aparece |
|---|---|
| `tem_documento = false` | campo vazio, editável pelo dono, rótulo "sem documento cadastrado" |
| `tem_documento = true` e a linha veio | o documento formatado |
| `tem_documento = true` e a linha **não** veio | **"sem acesso a este dado"**, campo desabilitado |

**O erro de duplicidade tem texto próprio.** O índice único
`uq_cliente_documento_por_espaco` (§4.9) devolve `23505` quando dois clientes
recebem o mesmo documento na mesma empresa — e a mensagem certa é **"já existe
um cliente com este documento nesta empresa"**, não o erro cru. É o mesmo
tratamento que a fase 1 deu ao `23505` de pedido por oportunidade.

**Na lista (`ClientesDoEspaco.tsx`):** uma coluna discreta indicando cadastro
completo — e o critério é `tem_documento` **e** município preenchido, que são
exatamente os dois campos que `10.4` (fatura) e `11.4` (NFS-e) vão exigir.
**Função pura, `cadastroEstaCompleto(cliente)`, testada em `10.1`** — sem ela a
regra nasce duplicada entre a lista e o diálogo.

⚠️ **Quem edita continua sendo só o dono** (§8.4, dívida 121). Isso não é
escolha desta subseção: é a policy da `0052`, e mudá-la é a dívida 81.

🔴 **Mas "para os demais, em leitura" NÃO acontece de graça — hoje eles não
abrem a ficha.** Conferido em `ClientesDoEspaco.tsx:153-163`: o nome do cliente
só vira botão quando `ehDono`; para os outros é texto puro. E o diálogo só é
montado sob `podeCadastrar || emEdicao` (`:189`). Sem mexer nisso, o passo 6 do
roteiro manual (§15) — *"entrar como funcionário e abrir o mesmo cliente"* — é
**impossível de executar**, e a promessa de leitura é letra morta.

**O que muda, e é pouco:** o nome vira botão para **todo membro**; o diálogo
monta para todo membro; e **`ehDono` passa a controlar os CAMPOS, não o
acesso** — para quem não é dono, os campos vêm `readOnly` e o botão de salvar
não existe. É o molde que a própria fase 1 usa na aba Política (§9.3): mesma
tela, dois modos.

⚠️ **Isso amplia o que o não-dono enxerga** — antes ele via nome, e-mail e
telefone na lista; agora vê também observações e endereço, na ficha. **Nenhum
deles é dado novo**: as sete colunas de endereço já são legíveis por
`clientes_select` (`0052:218-221`), que é por espaço. O **documento** continua
recortado, porque mora em outra tabela com outra RLS (§8.2) — e é exatamente
esse contraste que o passo 6 verifica. **Fica registrado como decisão assumida
(§14) e como dívida 138**, porque é mudança de superfície visível que o dono
não pediu explicitamente.

### 9.5 Serviços e hooks

- **`app/src/lib/services/comissoes.ts`** — `listarComissoes(espacoId)` via
  `supabase.rpc('comissoes_do_espaco', { p_espaco: espacoId })`;
  `lerPolitica`/`salvarPolitica`; `listarComissionados`/`salvarComissionado`/
  `apagarComissionado`. **Nenhuma checagem de permissão do lado do app** — molde
  do docblock de `services/projetos.ts:8-16`.
- **`services/pedidos.ts`** ganha `abrirProjetoDoPedido(pedidoId)` via
  `supabase.rpc(...)`, e o `select` de `listarPedidos` ganha **um** nível
  aninhado: `projeto:pedido_projetos(projeto:projetos(id, nome))`.

  🔴 **E isso volta como ARRAY, não como objeto.** A relação é reversa, a partir
  de chave composta `(espaco_id, pedido_id)` — o PostgREST serializa como lista,
  então o retorno é `projeto: [{ projeto: { id, nome } }]` ou `[]`, nunca
  `{ projeto: {...} } | null`. Quem tipar como objeto e escrever
  `pedido.projeto?.projeto?.nome` recebe `undefined` **em tempo de execução,
  com o TypeScript verde**, e o link para o projeto simplesmente nunca aparece
  na lista. **A interface `Pedido` declara array e o consumo é
  `pedido.projeto[0]?.projeto`** — ou um derivado nomeado que faça esse `[0]`
  num lugar só. A cardinalidade real é 1:1 (a PK garante), mas a **forma do
  JSON** é lista, e é a forma que o código enxerga.

  ⚠️ **A string do `select` é UMA literal só, sem concatenação com `+`** — o
  comentário de `services/pedidos.ts:118-120` explica: `'a' + 'b'` larga o tipo
  para `string` e o PostgREST-js perde o parse em tempo de compilação.
- **`services/clientes.ts`** ganha as sete colunas de endereço **e
  `tem_documento`** — 🔴 **oito**, não sete — em `COLUNAS` (`:54`) e em
  `Cliente` (`:25-34`). Sem `tem_documento` no `select`, o campo chega
  `undefined` no app e **as duas puras da §10.1 mentem em silêncio**:
  `cadastroEstaCompleto` diz "incompleto" para todo mundo, e
  `estadoDoDocumento` diz "sem documento cadastrado" **inclusive para quem só
  não tem acesso** — que é exatamente a confusão que a marca existe para
  desfazer. ⚠️ **`tem_documento` NÃO entra em `EntradaDeCliente` (`:40-45`)**:
  ela é lida, nunca escrita pelo app. As sete de endereço entram nas duas, com
  spread condicional; e `lerDocumento`/`salvarDocumento`/`apagarDocumento` para
  `cliente_documentos`. ⚠️ **Ler o documento de um cliente pode voltar vazio
  legitimamente** (a RLS recortou) — isso **não** é erro. Confundir os dois é a
  mesma família do estado "fora do seu alcance" da ficha de parcelas
  (`PedidosDoEspaco.tsx:505-523`).

  **E quem decide entre as duas frases é `clientes.tem_documento`** (§4.9), não
  o app inspecionando cargo. A regra é de três linhas e cabe numa função pura,
  testada em `10.1`:

  | `tem_documento` | linha em `cliente_documentos` | A tela diz |
  |---|---|---|
  | `false` | ausente | **"sem documento cadastrado"** |
  | `true` | presente | o documento, formatado |
  | `true` | ausente (a RLS recortou) | **"sem acesso a este dado"** |

  A quarta combinação — `false` com linha presente — **é impossível**: o gatilho
  `trg_cliente_documento_marca` mantém a marca, e `authenticated` não escreve
  nela. Se ela aparecer, é defeito do gatilho, e a função pura devolve "sem
  acesso" (o lado conservador: não afirmar ausência do que talvez exista).
- 🔴 **Hooks: `criarHooksCrud` NÃO serve para estas duas tabelas, e isso
  quebraria a compilação.** A assinatura é
  `criarHooksCrud<T extends ComId, ...>` com `interface ComId { id: string }`
  (`app/src/lib/hooks/crud.ts:6-8, 97`) — **exige chave primária de coluna
  única chamada `id`**. `vendas_politica` tem `espaco_id` como PK (§4.2) e
  `vendas_comissionados` tem `(espaco_id, usuario_id)` composta (§4.3).
  **Nenhuma das duas satisfaz `T extends ComId`**: o `tsc -b` do portão de
  fecho reprova antes de qualquer teste rodar, e em execução toda mutação
  falharia ao ler `item.id`.

  **O que fazer em vez disso:** `useMutation` próprio para as duas, com
  `queryClient.invalidateQueries` no `onSuccess` e os avisos por
  `avisarSucessoDe`/`avisarErroDe` (`app/src/lib/hooks/avisosDeCrud.ts`) — os
  mesmos avisos, sem o update otimista. **Perde-se o otimismo, e isso é aceito:**
  política e percentual são telas de configuração do dono, salvas uma vez e
  raramente; o otimismo existe para lista que se digita em sequência.

  ⚠️ **Não "resolver" isto acrescentando uma coluna `id`** às duas tabelas só
  para caber no helper: a PK por espaço é o que garante **uma** política por
  empresa, e a composta é o que garante **um** percentual por pessoa. Trocar
  regra de integridade do banco para agradar a um helper de frontend é a
  inversão exata que a doutrina deste repo evita.
- ⚠️ **Abrir projeto NÃO passa por `criarHooksCrud`** e **não pode ter update
  otimista**: mostrar "projeto aberto" e reverter depois que o banco recusou por
  alçada seria mentir sobre autorização — a mesma regra que a fase 1 aplicou a
  aprovar/cancelar. É `useMutation` próprio, invalidando a chave de pedidos
  **e** a de projetos no `onSuccess`.
- **`montarOtimista` próprio, não `baseOtimistaEspaco`** — o helper
  (`crud.ts:51-59`) preenche `atualizado_em`, que estas tabelas não têm (§4.4).
- **`app/src/types/database.ts`** ganha as cinco tabelas e as duas RPCs.
  ⚠️ **Escrito à mão** — dívida 93/110 se repetindo. Registrada de novo, não
  consertada.

---

## 10. Verificação

Política vigente (`CLAUDE.md`, `docs/HARNESS.md`, memória
`feedback-testes-de-fumaca-volt`): **unit nas puras + um teste de migração
enxuto + UM smoke de browser por fase.** Nada de simular ponteiro, arrasto ou
hover.

⚠️ **Regra dura em todo `expect` negativo: âncora positiva na mesma prova**
(cinco verdes falsos numa noite, 29/08). "Foi recusado" só vale acompanhado de
"e quem devia conseguir, conseguiu".

### 10.1 Unit das puras — `app/tests/vendas-fase2.spec.ts`

O que é **função pura** nesta fase é pouco, de propósito (§6.6):

- **`acimaDaPolitica(descontoPct, tetoPct)`**: `12 > 10` → `true`; `10 > 10` →
  `false` (a borda da igualdade, que decide se "até 10%" inclui 10 — **inclui**);
  `teto = null` → `false` **e** `12 > 10` continua `true` na mesma prova
  (âncora). ⚠️ **O caso `null` é o que impede a tela de dizer "dentro do teto"
  quando não há teto** (§5.3).
- **`somarComissoes(linhas)`**: devolve `{ devidoCent, liberadoCent }`,
  **descartando** as que têm `cancelada_em` — e uma linha cancelada **entre**
  duas válidas não muda a soma das duas (âncora positiva na mesma prova).
- **`rotuloDoBeneficiario(id, membros)`**: id que casa → nome; id que não casa →
  **"beneficiário removido"**; `null` → **"beneficiário removido"** — e o caso
  que casa continua devolvendo o nome na mesma prova.

- **`percentualDoCampo(texto)`** (§9.3), a pura que impede o pior defeito
  silencioso desta fase: `''` → **`null`**; `'  '` → `null`; `'0'` → **`0`**;
  `'12,5'` → **`12.5`** (a vírgula, que `Number` sozinho viraria `NaN`);
  `'abc'` → `null`. 🔴 **O par `''` → `null` contra `'0'` → `0` é a prova
  inteira**: sem ele, `Number('')` grava zero, e "ninguém configurou teto" vira
  "nenhum desconto é permitido" — carimbando toda venda futura como violação.
- **`estadoDoDocumento(temDocumento, linha)`** (§9.5), a pura que escolhe entre
  as três frases: `false` + ausente → `'sem-cadastro'`; `true` + presente →
  `'visivel'`; `true` + ausente → `'sem-acesso'`. E a quarta combinação,
  impossível pelo gatilho, → `'sem-acesso'` (o lado conservador: nunca afirmar
  ausência do que talvez exista).
- **`cadastroEstaCompleto(cliente)`** (§9.4.1): com documento e município →
  `true`; faltando qualquer um dos dois → `false`; **e** um cliente completo na
  mesma prova (âncora).
- **`normalizarCep(texto)`**: `'01310-100'` → `'01310100'`; `'01310100'` →
  inalterado; `''` → `null`. É a função que evita o `23514` que a §9.4.1
  descreve.
- **`ehTabelaAusente(erro)`** (§11), que **muda** nesta fase: os **cinco**
  códigos devolvem `true` — `PGRST205`, `PGRST204`, `42P01` (os que ela já
  tinha) e 🔴 **`PGRST202` e `42883`** (função ausente, os novos) — **e um erro
  de rede genérico devolve `false`** (âncora, sem a qual uma função que
  respondesse `true` sempre passaria). ⚠️ **Sem este caso, a §11 promete uma
  prova que não existe**, e a aba Comissões volta a dizer "a rede caiu" antes
  da migration.
- **`podeAbrirProjeto(vinculo, pedido)`** (§9.4) — ⚠️ **dois parâmetros, não três**: uma versão anterior desta linha pedia `usuarioId`, e ele **não tem uso** — a função só tem as duas pernas de alçada (dono **ou** `aprovar_desconto`) e nunca compara autoria; é exatamente a ausência da terceira perna que a distingue de `podeAgirSobrePedido`. Implementada assim em `lib/vendas.ts:275`. É a pura que separa
  o handoff de aprovar/cancelar: vendedor comum no **pedido dele com desconto
  0** → **`false`** (é a perna removida, e o par decisivo); o mesmo vendedor
  com `aprovar_desconto` → `true` (âncora); dono → `true`; gerente com o verbo
  em pedido de **outro setor** → `false`. 🔴 **O primeiro caso é o que impede a
  regressão**: `podeAgirSobrePedido` devolve `true` ali, e é dele que o
  predicado novo tem de divergir.

⚠️ **`ratearParcelas` de `lib/vendas.ts` NÃO ganha caso novo** e **não é
reusada** para comissão: a regra da comissão vive no banco (§6.6). Um teste que
sugerisse o contrário criaria a duplicação que esta fase existe para não ter.

### 10.2 Migração em PGlite — `app/tests/migration-0055.spec.ts`

Molde de `app/tests/migration-0054.spec.ts`, com `bancoComMigrationsReais`,
`criarUsuario`, `comoUsuario`, `erroDe` de `app/tests/helpers/pglite-rls.ts`,
tudo sob o papel `authenticated`.

O cenário base é o **mesmo** da fase 1 (dono, um vendedor sem o verbo, um
gerente com o verbo, dois setores) **mais** uma linha de `vendas_politica` e uma
de `vendas_comissionados` — reusar a montagem é o que mantém o teste enxuto.

**Nove casos, e o teto é este.**

1. 🔴 **A apuração nasce na aprovação, e a base é a soma das parcelas.**
   Pedido de R$ 30.000,00, condição 30/60, desconto 0, vendedor com 5%:
   aprovar → **uma** linha em `pedido_comissoes`, `base = 30000.00`,
   `percentual = 5`, `valor = 1500.00`, `beneficiario_id` = o vendedor.
   **E a âncora do rateio, no mesmo caso:** `base` é **exatamente**
   `sum(pedido_parcelas.valor)` daquele pedido — a asserção que prova que a base
   não foi recalculada (§6.2). Mais o caso do resto: R$ 100,00 em 3 parcelas,
   com 10%, dá `base = 100.00` e `valor = 10.00`.

   🔴 **E as DUAS outras pernas do `coalesce` do percentual** (§4.6), que sem
   isto nunca rodam em teste nenhum:
   - vendedor **sem** linha em `vendas_comissionados`, com
     `vendas_politica.comissao_pct_padrao = 3` → `percentual = 3`. É o caso do
     **recém-cadastrado**, que é o mais comum de todos na vida real;
   - vendedor sem linha **e** sem política no espaço → `percentual = 0` e
     `valor = 0.00`, **e a linha existe assim mesmo** (a apuração de valor zero
     é um fato; a ausência de linha seria um buraco no histórico).

   Sem estas duas, quebrar a hierarquia do `coalesce` — ou consultar
   `vendas_politica` errado — passa verde, e só o vendedor novo descobre.
2. 🔴 **D5, o líquido — e ela nasce vermelha.** Mesmo pedido com
   `desconto_pct = 10`: `base = 27000.00` e `valor = 1350.00`, **não**
   `30000.00`/`1500.00`. **E a âncora positiva na mesma prova:** o mesmo pedido
   com desconto 0 dá `base = 30000.00`. Sem esse par, quem implementar sobre o
   bruto passa verde.
3. 🔴 **O liberado, e o invariante da fase.** Com as duas parcelas pendentes,
   `comissoes_do_espaco` devolve `liberado = 0` **e** `valor = 1350.00`
   (âncora: o devido existe desde a aprovação — é a D3 inteira). Efetivar **a
   primeira** transação → `liberado` vira a fatia dela. Efetivar **a segunda**
   → **`liberado = valor`, exatamente** (§6.4). Mais o caso do centavo:
   R$ 100,00 em 3 parcelas com 10% → as três fatias **somam exatamente 10.00**,
   e o resto está na **primeira**.
4. 🔴 **Cancelar depois da comissão existir.** `cancelar_pedido` no pedido
   aprovado → a linha de `pedido_comissoes` **continua existindo** (não foi
   apagada) e ganha `cancelada_em` **não nulo**; **a RPC continua devolvendo a
   linha, com `cancelada_em` preenchido e `liberado` numérico — nunca nulo**
   (§6.4). ⚠️ **A RPC não soma nada**: a assinatura dela é tabular (§4.8), e
   quem descarta as canceladas do total é o TypeScript da tela (§6.6). Asserir
   "total" no retorno da RPC é asserir coisa que ela não devolve — e foi o que
   a redação anterior deste caso induzia. **E a recusa que protege:** com uma
   parcela `efetivada = true`, `cancelar_pedido` **levanta exceção**
   (`0054:851-854`), a comissão **continua sem `cancelada_em`** e as duas
   transações continuam lá.
5. 🔴 **O recorte, nos dois sentidos** — o par que a §6.5 e a §4.10 exigem:
   - **`select` direto em `pedido_comissoes`:** o vendedor vê **a linha dele** e
     **não vê** a do gerente (zero linhas); o **dono** vê **as duas** (âncora
     positiva na mesma prova, com a mesma tabela de atores);
   - **pela RPC:** o mesmo par, e **mais** a guarda 2 — o vendedor chama
     `comissoes_do_espaco` com o id de **outro espaço** → **`42501`**, e com o
     id do **próprio** → devolve linhas (âncora). Sem esse par, a função vira
     leitor universal e o teste não percebe;
   - **`insert` direto em `pedido_comissoes`** para qualquer um dos três →
     **`42501`** (nenhuma policy de escrita), **e** o `select` na mesma tabela
     funciona para os três (âncora: a tabela existe e é legível, o teste não
     está passando por engano). É o molde do caso 5 da fase 1;
   - **`cliente_documentos`:** o **dono** (escopo `tudo`) lê a linha; o
     **vendedor** de escopo `setor` **não** lê (zero linhas) **e** lê o
     `clientes` do mesmo cliente normalmente na mesma prova — a âncora que prova
     que o recorte é do documento, não do cliente. E o `insert` do vendedor →
     `42501`; o do dono → passa;
   - 🔴 **`vendas_politica` e `vendas_comissionados` — a escrita que ninguém
     estava provando.** O **vendedor comum** tenta `insert`, `update` **e**
     `delete` nas duas → **`42501` nos seis**, e o `select` dele **funciona**
     (âncora: ele tem de enxergar o teto, §9.3). O **dono** sucede nas seis
     (âncora positiva). Sem este bloco, um erro de sintaxe que deixasse a
     escrita aberta daria a qualquer vendedor o poder de **mudar a política
     comercial e o próprio percentual de comissão** — e nenhum teste falharia.
6. 🔴 **O handoff, e as quatro provas no mesmo caso.**
   - **O caminho feliz:** o gerente com o verbo chama
     `abrir_projeto_do_pedido` no pedido aprovado do setor dele → devolve um
     uuid, existe **uma** linha em `projetos` com `receita_prevista` = soma das
     parcelas e `valor_investido = 0`, e **uma** linha em `pedido_projetos`.
   - 🔴 **O clique duplo:** a **segunda** chamada devolve **o mesmo uuid** e
     **não** cria segunda linha em `projetos` (`count = 1`) — a prova de §7.5.
   - 🔴 **A alçada, e o caso que PROVA a perna removida.** O **vendedor sem o
     verbo** chama a RPC **no pedido dele, com desconto 0 e aprovado** →
     **`42501`**, e **zero** linhas em `projetos`. ⚠️ **É este cenário, e não
     outro:** se o implementador copiar o predicado de três pernas da fase 1
     (`0054:550-556`), a terceira perna — `desconto_pct = 0 and criado_por =
     uid` — casa **exatamente aqui** e a RPC passa. Testar com "pedido com
     desconto do gerente" deixaria essa perna sempre falsa e daria **verde
     falso** sobre a mudança de privilégio inteira (§7.4);
   - **e a recusa sem efeito colateral:** o mesmo vendedor no pedido **do
     gerente** → `42501`, zero linhas; o **gerente de escopo `setor`**
     chama num pedido de **outro setor** → **`42501`**, e o mesmo gerente
     **sucede** no pedido do setor dele (âncora positiva). Sem esse par, a quarta
     cópia do predicado nasce sem a perna de setor e ninguém percebe.
   - 🔴 **O status, e são TRÊS, não dois:** a RPC sobre um **rascunho** →
     **`42501`**, e o rascunho continua rascunho; sobre um **cancelado** →
     **`42501`** também; **e** sobre o aprovado → sucede (âncora). ⚠️ **O
     cancelado é o que pega o erro provável:** a guarda escrita como
     `if v_pedido.status = 'rascunho'` em vez de `<> 'aprovado'` passa nos
     outros dois e **deixa abrir projeto a partir de venda cancelada**.
   - 🔴 **A prova negativa que documenta a §7.3:** um `update pedidos set
     observacoes = 'x'` numa linha `aprovado` → **`42501`** pelo gatilho da
     `0054`, **e** o mesmo update num **rascunho** passa (âncora). É a asserção
     que deixa registrado, em teste, **por que** o vínculo não é coluna.

7. 🔴 **O privilégio do Bloco 0, provado por comportamento e não por catálogo.**
   O PGlite não tem os papéis do Supabase, então a prova aqui é a que o
   ambiente permite — e o **caso decisivo** é este:
   - crie a policy permissiva de propósito —
     `create policy furo on public.pedido_parcelas for all to authenticated
     using (true) with check (true)` — e então tente inserir uma parcela como
     `authenticated`. **Tem de continuar `42501`.** É a prova de que a defesa
     deixou de ser de uma perna só: com policy liberada, o `grant` segura.
   - **âncora positiva no mesmo caso:** o `select` das parcelas continua
     devolvendo linha, e `aprovar_pedido` (que é `security definer`) continua
     materializando as parcelas. Sem esta perna, um `revoke all` acidental
     passaria verde.
   - ⚠️ **Apague as duas linhas de `revoke` do Bloco 0 e este caso tem de ficar
     vermelho.** Se ficar verde sem elas, ele está provando a ausência de
     policy — que é exatamente a proteção de uma perna só que esta correção
     veio substituir.
   - **O que ele NÃO prova:** o `alter default privileges`. `pg_default_acl`
     depende dos papéis do Supabase e não sobrevive ao PGlite — a prova da
     causa raiz é a do §11, no catálogo de produção, e isso vai **escrito no
     docblock** para ninguém supor cobertura que não existe.

8. 🔴 **O snapshot da política — o caso que prova o risco 5, e que não existia.**
   É a única prova de que mudar o teto **não reescreve o passado**:
   - com `vendas_politica.desconto_teto_pct = 15`, aprovar um pedido com
     `desconto_pct = 20` → a linha de `pedido_comissoes` nasce com
     `teto_pct_vigente = 15` e `acima_da_politica = true`;
   - **âncora positiva no mesmo cenário:** aprovar outro pedido com
     `desconto_pct = 10` → `teto_pct_vigente = 15` e
     `acima_da_politica = false`. Sem ela, um gatilho que carimbasse `true`
     sempre passaria;
   - 🔴 **e então o teto MUDA:** `update vendas_politica set
     desconto_teto_pct = 25`. As duas linhas já gravadas continuam
     **idênticas** — `15`/`true` e `15`/`false`. **É a asserção inteira.** Se o
     flag for derivado na leitura em vez de lido da coluna, o primeiro pedido
     vira `false` aqui e o teste fica vermelho;
   - **o espaço sem política:** aprovar com qualquer desconto →
     `teto_pct_vigente` **nulo** e `acima_da_politica = false`. Nulo é "ninguém
     configurou", e ninguém configurou não é violação (§4.2).

9. 🔴 **As validações do cadastro definitivo**, que hoje só existem como
   `check` e gatilho sem prova nenhuma:
   - **UF:** `'SP'` passa; `'sp'` → **`23514`**; `'SPO'` → `23514`; nulo passa
     (cadastro incompleto é legítimo, §4.9);
   - **CEP:** `'01310100'` passa; `'01310-100'` → **`23514`** (é o caso que a
     tela tem de normalizar antes, §9.4.1); `'0131010'` → `23514`;
   - 🔴 **o dígito verificador:** um CPF com DV inválido → **`22023`** pelo
     gatilho, e **um CPF válido passa** (âncora — sem ela, um gatilho que
     recusasse tudo passaria verde). O mesmo par para CNPJ;
   - 🔴 **a normalização acontece:** inserir `'123.456.789-09'` (com máscara,
     DV válido) e ler de volta → **`'12345678909'`**, sem pontuação. O gatilho
     normaliza `new.documento` **antes** de validar (§4.9); se alguém trocar a
     ordem, o DV é calculado sobre a string com máscara e nada passa;
   - **a duplicidade:** dois clientes com o mesmo documento no mesmo espaço →
     **`23505`**; o **mesmo** documento em **outro** espaço → **passa** (âncora:
     o unique é por espaço, não global — errar isso impediria a mesma pessoa de
     ser cliente de duas empresas);
   - 🔴 **e a marca:** depois do `insert`, `clientes.tem_documento` é `true`;
     depois do `delete` da linha do documento, volta a `false`. **E o vendedor
     que não enxerga o documento enxerga a marca** — é ela que sustenta a
     distinção entre "sem acesso" e "sem cadastro" (§9.5), e sem esta asserção
     a promessa da tela fica sem lastro;
   - 🔴 **a marca é ESCRITA SÓ PELO GATILHO — e isso precisa da prova
     direta.** O dono tenta `update clientes set tem_documento = true` num
     cliente sem documento → **`42501`**; tenta `insert into clientes (..., 
     tem_documento) values (..., true)` → **`42501`**. **E as duas âncoras na
     mesma prova:** o mesmo dono **consegue** editar `nome` e `municipio`, e
     **consegue** criar cliente sem citar a coluna. Sem este par, a lista de
     onze/doze colunas do Bloco H pode estar errada nos dois sentidos e a suíte
     inteira passa verde — o gatilho continua marcando certo, e é só isso que os
     itens acima provam.

⚠️ **Os casos 2, 3, 4, 5, 6, 7, 8 e 9 DEVEM nascer vermelhos** — escrever a asserção
antes da guarda existir. Regra 1 do `docs/HARNESS.md:144`: *"Teste escrito
depois do conserto não prova nada sobre o conserto"*, e o vermelho pré-guarda
vai **colado literalmente** no relatório da fase.

⚠️ **O sinal de verde falso, aplicado ao caso 1:** apague o corpo do gatilho
`apurar_pedido_aprovado()` e o caso 1 **tem** de ficar vermelho. Se não ficar,
ele está provando outra coisa (`docs/HARNESS.md:177-178`).

**O que este arquivo NÃO prova, de propósito** (dívida 69, corte do dono em
03/09, mantido): isolamento entre espaços, cascade de `espacos` e os arquivos de
rollback. **Escrito no docblock** para ninguém supor cobertura que não existe —
foi exatamente o erro que o docblock da `migration-0051.spec.ts` cometeu.

### 10.3 O que **não** ganha teste, e por quê

- **A ordem dos gatilhos em `pedidos`.** Os três (`trg_autoria_do_pedido...`,
  `trg_pedido_aprovado...`, `trg_pedido_apura`) não interagem: os dois primeiros
  são `before` e só leem, o terceiro é `after` e escreve noutra tabela. Um teste
  de ordem provaria uma coincidência de nomes.
- **`permissoes.spec.ts`.** Nenhum verbo novo; o teste *"todo verbo tem ponto de
  aplicacao"* (`:246-257`) continua verde sem mudança, e `MOTOR_PENDENTE`
  continua **vazia** — reabri-la aqui seria regressão de processo.

### 10.4 UM smoke de browser — `app/tests/visual-empresa/vendas-comissoes.spec.ts`

Rede mockada no molde de `vendas.spec.ts` (`page.clock.setFixedTime` +
`page.route` por endpoint), acrescentando `**/rest/v1/vendas_politica*`,
`**/rest/v1/vendas_comissionados*` e `**/rest/v1/rpc/comissoes_do_espaco*`.
`goto` em `/__preview/empresa-vendas?aba=comissoes`. **Nenhum clique de
mutação** — abrir projeto chama RPC, e a política de smoke não cobre erro nem
mutação.

Asserções:

1. a aba Comissões monta e os **dois números** aparecem, com os valores exatos
   do mock — a prova visual da D3;
2. uma apuração **cancelada** aparece riscada **e não entra** no total (as duas
   coisas na mesma prova);
3. 🔴 **o selo de política — NA ABA COMISSÕES**, que é onde ele vive (§5.4).
   Uma apuração mockada com `acima_da_politica = true` mostra o selo; outra com
   `false` **não** mostra (âncora positiva na mesma prova). **Render puro a
   partir do mock, sem interação nenhuma.**

   ⚠️ **NÃO testar selo na lista de pedidos** — ele não existe, e a §5.4
   explica por quê. Uma versão anterior desta seção mandava testá-lo lá, e quem
   seguisse teria reintroduzido na tela o que a spec proíbe, só para o teste
   passar.

   ⚠️ **E NÃO testar o aviso do `AddPedidoDialog` aqui:** ele só aparece
   **depois de digitar** um desconto, e digitar é formulário — o que a política
   de fumaça desta casa proíbe. A **decisão** daquele aviso está provada pela
   pura `acimaDaPolitica` (§10.1, com a borda da igualdade e o teto nulo); o
   que fica sem teste automatizado é a **renderização** dele no diálogo, e isso
   vai **explícito na dívida 139** em vez de virar um teste que não pode
   existir. ⚠️ **A dívida 97** registra que na fase Comercial o aviso
   equivalente ficou **sem teste nenhum** — aqui a lógica tem, e a lacuna que
   resta está nomeada;
4. `?aba=politica` mostra os dois campos com os valores; `?aba=pedidos`
   continua mostrando a tabela de pedidos (âncora: as sub-abas novas não
   quebraram a antiga).

⚠️ **A dívida 87** registra que `__preview` nunca casa
`pathname.startsWith(item.para)`, então a topbar **não** é prova de nada aqui —
não repetir a asserção que a fase Comercial teve de mover.

### 10.5 Portão de fecho, que não se corta

`npm run lint` (zero avisos `jsx-a11y`), `npm run build`, e as três suítes **em
série, uma por vez** — **nunca `npm test`**, que roda as três juntas: a contenção
pelo mesmo dev server produziu 174 e 128 falsas falhas em 27/08 e **uma** falha
sensível a tempo em 28/08 (`CLAUDE.md`). Ler a linha `N failed` da saída e
**nunca** o exit code de um `| tail` (que é o do `tail`, sempre 0).

⚠️ **A dívida 118** (`docs/ROADMAP-EMPRESA.md:2532`) registra que
`visual-empresa` precisou de **cinco rodadas** para vir limpa no fecho da fase
1, com arquivos diferentes falhando a cada rodada e todos passando isolados.
**Orçar isso no plano** — é tempo de relógio, não regressão.

Mais a **sonda de compilação** do `docs/HARNESS.md:106-133`: listar todo
`as unknown as` e todo `as X` sobre resultado de consulta nos arquivos da fase,
removê-los, rodar `npx tsc -b` de dentro de `app/`, colar o que gritou e
restaurar, **com âncora positiva na mesma rodada**. Este passo tem alvo garantido
aqui: `comissoes.ts` consome **uma RPC com `returns table`**, e o `select` de
`pedidos.ts` ganha **um quarto nível** de aninhamento — os dois formatos que
produziram os três casts de `oportunidades.ts` em 03/09.

---

## 11. Aplicação em produção

**A `0055` NÃO vai a produção com a fase.** Aplicar exige autorização explícita
do dono **na hora, naquela conversa** — a regra que as dívidas 70/77 deixaram
registrada, e que vale aqui porque a migration **altera uma tabela que já tem
dado real** (`clientes`) e cria um gatilho **na tabela de pedidos**, por onde
passa a aprovação que gera dinheiro.

Enquanto não estiver aplicada, as duas abas novas mostram o cartão honesto —
**"Esta área ainda não foi publicada nesta empresa. Fale com quem cuida do
sistema."** — e escondem os botões. O mecanismo é `ehTabelaAusente`
(`app/src/lib/tabelaAusente.ts`).

🔴 **E ele NÃO cobre a aba Comissões como está hoje.** Conferido no arquivo:
`ehTabelaAusente` reconhece `PGRST205`, `PGRST204` e `42P01` — os três são
sobre **tabela ou coluna**. A aba Comissões não lê tabela: ela chama a **RPC**
`comissoes_do_espaco`, e função ausente devolve **`PGRST202`** (ou `42883` do
Postgres cru). Nenhum dos dois está na lista.

**Consequência exata, se ninguém mexer:** antes da `0055`, a aba Comissões
mostra *"a rede caiu, tente de novo"* — mandando o dono esperar por uma coisa
que nunca vai chegar sozinha. É **literalmente** o erro que o docblock do
`tabelaAusente.ts` diz existir para evitar.

**O conserto é acrescentar os dois códigos à função** — não criar uma segunda
função ao lado. O nome dela já é geral (`ehTabelaAusente` virou módulo próprio
justamente por não ser sobre projeto nenhum); **renomear para
`ehAreaNaoPublicada` é opcional e fica registrado como dívida 137**, porque
mexe em três telas que já a usam. **A alteração ganha caso em `10.1`**: os
cinco códigos devolvem `true`, e um erro de rede genérico devolve `false`
(âncora — sem ela, uma função que respondesse `true` sempre passaria).

Quando o dono autorizar, o rito não tem atalho:

1. **Ensaio a seco primeiro** — imprimir a lista de instruções que o aplicador
   separou e conferir **uma a uma** contra o arquivo. Foi assim que se pegou a
   `0019` descartando em silêncio todo comando precedido de comentário (14
   reportadas, 24 reais).
2. **Instrução por instrução**, conferindo `rowCount` de cada uma, dentro de
   `BEGIN/COMMIT` (o pooler 5432 é session mode). **Nunca o arquivo inteiro numa
   query só** — a `0018` respondeu `COMMIT ok` sem mudar nada.
3. ⚠️ **Uma transação só basta aqui** — não há `alter type ... add value`, logo
   não há `55P04`. Se alguém acrescentar verbo, volta a valer a regra das duas.
4. **Prova por comportamento, não por log:** reler o banco (as cinco tabelas,
   `relrowsecurity` ligado, as policies contadas em `pg_policy` — **uma** em
   `pedido_comissoes` e **uma** em `pedido_projetos`, o gatilho em `pg_trigger`,
   as duas funções com `EXECUTE` só para `authenticated`) e, pelo PostgREST, um
   `select` que devolve lista e um `rpc('abrir_projeto_do_pedido')` como
   não-autorizado que devolve `42501`.
5. 🔴 **A prova que só esta fase precisa:** aprovar **um** pedido de teste em
   produção depois de aplicar, e conferir que **nasceu uma linha em
   `pedido_comissoes`**. O gatilho é a peça que nenhum `select` de catálogo
   prova estar funcionando.
6. Arquivo em **ASCII puro**, pooler `aws-1-sa-east-1`, credenciais pelo
   `tail -1` do arquivo de credenciais (o primeiro `sbp_` é o revogado).
7. 🔴 **A prova do Bloco 0, e ela é ANTES e DEPOIS.** Esta é a única parte da
   migration que muda estado que **já existe** em produção, então o catálogo
   tem de ser lido nos dois momentos:

   ```sql
   -- rodar ANTES de aplicar (a foto do defeito) e DEPOIS (a foto do conserto)
   select grantee, privilege_type
     from information_schema.table_privileges
    where table_schema = 'public'
      and table_name in ('pedido_parcelas','pedido_comissoes','pedido_projetos')
    order by table_name, grantee, privilege_type;
   ```

   **Antes:** `pedido_parcelas` traz `authenticated` com `SELECT`, `INSERT`,
   `UPDATE` e `DELETE` — quatro linhas. **Depois:** traz **uma só**, `SELECT`,
   e as duas tabelas novas idem. Sem a foto de antes, um "depois" com uma linha
   não prova nada: seria igualmente compatível com a hipótese de que o defeito
   nunca existiu e o `revoke` não fez efeito. Mesma doutrina da `0018`.

   E o default, que é a causa raiz e não aparece na consulta acima:

   ```sql
   select defaclrole::regrole, defaclobjtype, defaclacl
     from pg_default_acl
    where defaclnamespace = 'public'::regnamespace;
   ```

   Depois de aplicar, a entrada de `authenticated` para `defaclobjtype = 'r'`
   tem de mostrar `r/postgres` — **`r` sozinho**, sem `a`, `w` nem `d`.

⚠️ **`pgcrypto` vive em `extensions` na produção e em `public` no PGlite**
(`CLAUDE.md`): as funções desta fase **não** geram uuid por dentro (os defaults
das tabelas fazem isso, e default de coluna não sofre do `search_path` da
função) — mas se alguma passar a gerar, é `extensions.`, não `public.`.

---

## 12. Riscos, em ordem de dano

1. 🔴 **O gatilho na tabela por onde passa a aprovação.** `trg_pedido_apura` é
   `after update on pedidos`. Um erro dentro dele **aborta a transação inteira
   de `aprovar_pedido`** — ou seja, **impede uma venda de ser aprovada em
   produção**. Defesa: ele não levanta exceção em caminho nenhum (§4.6), o
   `when (old.status is distinct from new.status)` o mantém fora de todo update
   que não seja de status, e o caso 1 de §10.2 o prova nos dois ramos.
2. 🔴 **`abrir_projeto_do_pedido` é `security definer` e CRIA linha em
   `projetos`, contornando a policy dono-only da `0051`.** É uma mudança real de
   privilégio (§7.4, dívida 124). Defesa: as seis guardas na ordem, o parâmetro
   único, e o caso 6 do teste.
3. 🔴 **`comissoes_do_espaco` é `security definer` e recebe um `espaco_id` de
   parâmetro** (§6.5). Se a guarda 2 sumir num refactor, ela lê o faturamento
   parcelado de qualquer empresa. Defesa: a guarda de vínculo, o retorno
   estreito, e o par negativo/positivo do caso 5.
4. **O documento do cliente numa tabela nova.** Se alguém "simplificar" depois,
   movendo a coluna para `clientes`, a dívida 78 volta **em silêncio** — o dado
   passa a ser legível por todo membro sem nenhum erro. Defesa: o caso 5 do
   teste e o comentário no cabeçalho da migration.
5. **O snapshot do teto** (§5.3): se alguém derivar `acima_da_politica` na
   leitura em vez de ler a coluna, mudar o teto reescreve o passado. Defesa: a
   coluna existe, **a aba Comissões lê dela** (§9.2), e o **caso 8** prova que
   mudar o teto não altera linha já gravada. ⚠️ **A lista de pedidos não mostra
   esse dado, de propósito** (§5.4): era exatamente ali que a derivação na
   leitura ia acontecer, porque a coluna não alcança aquela tela.
6. **`supabase/schema.sql` continua desatualizado** (reflete até a `0025`) e a
   lacuna cresce com cinco tabelas. PARTE 7 do roadmap; não bloqueia.
7. **`gate-frontend-design.sh` não foi encontrado em 01/09** (dívida 7).
   Escrever `impeccable` no brief das tarefas de UI
   (`docs/HARNESS.md:338-355`); **não confiar no hook**.

---

## 13. Dívidas que esta fase registra

Entram em `docs/ROADMAP-EMPRESA.md` na numeração **120–139** (a última hoje é a
119, `:2533`), em seção nova *"Da fase Vendas 2 — política, cadastro, comissão e
handoff (04/09)"*.

| # | Resumo |
|---|---|
| 120 | **A `0055` não está aplicada em produção.** Ela altera `clientes` (tabela com dado real) e cria um gatilho em `pedidos` — a prova de que o gatilho funciona é comportamental (§11, passo 5), não de catálogo |
| 121 | 🔴 **O "cadastro definitivo" (`5.5`) continua sendo escrita SÓ DO DONO** — o vendedor que fechou a venda não completa o cadastro do cliente. É a dívida 81 encostando; conserto é uma migration de três policies, e é decisão de produto (§8.4) |
| 122 | ⚠️ **A comissão incide sobre o LÍQUIDO (D5), e isso foi ASSUMIDO, não decidido pelo dono.** Bruto × líquido vira configuração do espaço numa fase futura — uma coluna em `vendas_politica` e um `case` na apuração |
| 123 | **O teto de desconto é por ESPAÇO, não por cargo nem por produto.** Por cargo seria um quarto eixo na hierarquia (§4.2); por produto é impossível hoje — `pedido_itens.descricao` é texto livre, não há catálogo |
| 124 | 🔴 **`abrir_projeto_do_pedido` deixa quem tem `aprovar_desconto` CRIAR projeto**, contornando a policy dono-only da `0051`. Limitado a um projeto por pedido, com nome e valores que a própria função decide; `update`/`delete` em `projetos` continuam do dono (§7.4) |
| 125 | **Esta fase não escreve em `transacoes`, e por isso não conhece a guarda 9a.** Uma fase futura que lance a comissão como despesa reabre o problema inteiro do `trg_preencher_setor` (`0031:113-159`) e tem de ler `0054:665-690` antes de escrever a primeira linha |
| 126 | **Percentual de comissão é FIXO por pessoa (D4)** — escalonamento por faixa de valor ou de meta é fase futura |
| 127 | **Um pedido tem UM comissionado** (`pedidos.criado_por`) — rateio entre duas pessoas não tem tela, não tem dado e não foi pedido (§6.3) |
| 128 | ⚠️ **A parcela órfã (dívida 105) alcança a comissão:** se a transação de uma parcela recebida for apagada pela tela de Lançamentos, o cancelamento do pedido passa (`0054:847-849`) e houve comissão liberada sobre dinheiro que já não existe. Nada nesta fase conserta (§6.7) |
| 129 | **Falta o código IBGE do município** para a NFS-e (`11.4`) — o endereço desta fase tem nome de município, e a nota exige o código (§8.3) |
| 130 | 🔴 **Toda migration futura passa a PRECISAR declarar o grant de escrita.** O Bloco 0 (§4.0.1) tirou `insert/update/delete` do privilégio padrão; uma tabela nova destinada à escrita pelo cliente que esqueça `grant select, insert, update, delete ... to authenticated` falha **em tempo de execução** com `42501`, não na aplicação da migration. Vale para os seis setores restantes; a defesa é a asserção 8 do Bloco K virar molde |
| 131 | ⚠️ **O `grant ... on all tables in schema public` continua sendo o martelo que reabre tudo.** O Bloco 0 rege só tabela **futura**; ele não protege `pedido_parcelas` nem `perfis` de um grant em massa. A única defesa continua sendo a proibição escrita no `CLAUDE.md` — nenhum código a impõe |
| 132 | **As tabelas anteriores à `0016` não foram auditadas linha a linha.** A análise de 04/09 confirmou que `pedido_parcelas` é a **única** tabela pós-`0016` com o defeito, e que das 11 tabelas originais só `perfis` tem restrição fina. As outras 10 nunca pretenderam restrição — mas isso foi lido da intenção das migrations, não medido no catálogo de produção |
| 133 | **`clientes.tem_documento` é uma coluna derivada mantida por gatilho** — o segundo dado do repo nessa categoria (o primeiro é `metas.status`, `0017`). Se a marca divergir da tabela, a tela mente. A defesa é o `revoke update (tem_documento)` e o caso 9; **não há reconciliação periódica**, e ela cai junto com qualquer `grant ... on all tables` |
| 134 | ⚠️ **A política comercial e o percentual de comissão perdem o update otimista** (§9.5, porque `criarHooksCrud` exige PK `id` e estas tabelas não têm). Salvar mostra o valor só depois da volta do servidor. Aceito para tela de configuração; **se incomodar, o conserto é generalizar `criarHooksCrud` para chave composta**, não pôr `id` nas tabelas |
| 135 | **A validação de documento existe em DOIS lugares** — `lib/documento.ts` no bundle (§9.4.1) e `cliente_documento_valido()` no banco (§4.9). É duplicação **deliberada** (uma é mensagem no campo, outra é a que vale), mas é duplicação: mudar a regra exige mexer nos dois |
| 136 | ⚠️ **A lista de pedidos NÃO mostra `acima_da_politica`** (§5.4): a coluna vive em `pedido_comissoes`, que não tem linha para rascunho e tem RLS por beneficiário. O registro histórico aparece só na aba Comissões. Levar o selo para a lista exige coluna em `pedidos` escrita por gatilho que atravessa `trg_pedido_aprovado_e_imutavel` — é uma fase, não uma linha |
| 137 | **`ehTabelaAusente` passou a reconhecer `PGRST202` e `42883`** (função ausente), além dos três de tabela/coluna. O nome ficou estreito para o que ela faz; renomear para `ehAreaNaoPublicada` mexe em três telas e não foi feito aqui |
| 138 | 🔴 **A ficha do cliente passa a abrir para TODO membro, em modo leitura** (§9.4.1) — hoje só o dono clica no nome (`ClientesDoEspaco.tsx:153-163`). Sem isso o passo 6 do roteiro manual é impossível. Amplia o que o não-dono vê (observações e endereço, já legíveis pela policy da `0052`), e **o dono não pediu isso explicitamente** |
| 139 | ⚠️ **O aviso de teto no `AddPedidoDialog` fica sem teste de RENDERIZAÇÃO** (§10.4): ele só aparece depois de digitar um desconto, e o teste de fumaça desta casa não preenche formulário. A **decisão** está provada pela pura `acimaDaPolitica`; a aparição do elemento na tela o dono valida à mão (passo 2 do roteiro). É a dívida 97 reduzida, não quitada |

---

## 14. Assumido, revisar — o que o dono **não** decidiu

> Cada bloco é uma pergunta que teria ido a `AskUserQuestion`. Reverter antes da
> implementação é barato; o custo depois está anotado.

**1. Quem é o comissionado de um pedido?**
· Assumido: **`pedidos.criado_por`** — quem emitiu.
· Descartados: `oportunidades.responsavel_id` (metadado que não entra em policy
nenhuma, `0052:136-137`, e que pode apontar para qualquer usuário da instância,
dívida 96) e `aprovado_por` (comissionaria o gerente).
· Custo de reverter: **baixo hoje** (uma linha no gatilho, tabela vazia),
**alto depois** — mudar exige reapurar linhas já gravadas.

**2. O teto de desconto é por espaço ou por cargo?**
· Assumido: **por espaço** (`vendas_politica`, §4.2).
· Por quê: por cargo é o **quarto eixo** da hierarquia, e as duas brechas
históricas deste repo nasceram de um eixo esquecido (`0041:5-22`, `0047:4-9`).
· Custo de reverter: **baixo** — uma tabela nova com `(espaco_id, cargo_id)` e
um `coalesce` de duas linhas na apuração. O contrário (tirar coluna de `cargos`)
é que seria caro.

**3. A comissão é sobre o bruto ou o líquido?** — é a **D5** da §2, e ela é
⚠️ *assumida por mim, marcada para o dono revisar*.
· Assumido: **líquido** (depois do desconto).
· Por quê, por extenso: a lei presume o **bruto**, e a prática aceita o
**líquido desde que acordado**. No Volt, o próprio vendedor pode aprovar o
pedido dele sem desconto (`0054:550-556`) e pode ter o verbo `aprovar_desconto`
— comissionar sobre o bruto faria o desconto **não custar nada a quem o
concede**.
· Descartado: bruto (incentivo invertido) e "configurável já nesta fase" (mais
uma coluna e mais um `case` numa fase que já tem quatro microprocessos).
· Custo de reverter: **baixo hoje**, e vira configuração numa fase futura
(dívida 122).

**4. Quem já saiu da empresa continua ganhando comissão do que vendeu?**
· Assumido: **sim** — a apuração não checa `espaco_membros.ativo`.
· Por quê: a comissão é do negócio ultimado, não do crachá; e um pedido que a
gerência aprovou **depois** do desligamento é dinheiro que entrou.
· Custo de reverter: baixo (uma perna no gatilho), mas **muda o valor devido** —
é decisão jurídica, não técnica.

**5. `email` e `telefone` continuam em `clientes`, legíveis por todo membro?**
· Assumido: **sim** — esta fase só recorta o `documento`.
· Por quê: mover os dois é a **dívida 99**, quebra a tela de Comercial já
entregue e sai do recorte dos quatro microprocessos.
· Custo de reverter: médio (migration + tela).

**6. O endereço fica em `clientes` (leitura ampla) ou na tabela recortada?**
· Assumido: **em `clientes`** — endereço é dado operacional de faturamento, o
cliente é quase sempre PJ, e `10.4`/`11.4` vão lê-lo junto com o nome.
· ⚠️ Para cliente **pessoa física**, endereço **é** dado pessoal, e esta escolha
carrega a mesma incoerência que a dívida 99 aponta.
· Custo de reverter: médio — mover sete colunas e a tela.

**7. O clique duplo no handoff devolve o projeto existente ou levanta erro?**
· Assumido: **devolve o id existente** (§7.5), divergindo da doutrina da fase 1
("aprovar um aprovado é erro, não noop").
· Por quê: lá o silêncio duplicaria **dinheiro**; aqui o erro é que criaria um
**segundo projeto**. Não há efeito colateral a duplicar.
· Custo de reverter: baixo (uma guarda).

**8. As duas abas novas, ou uma só?**
· Assumido: **duas** (Comissões e Política) — a política é do dono e a comissão é
de todos, com recortes diferentes; misturá-las numa aba faria metade da tela
sumir para o vendedor.
· Custo de reverter: baixo (é UI, e **nenhuma** asserção de contagem depende
disso — §9.1).

---

## 15. Fecho

Portão verde (§10.5), `RETOMAR-AQUI.md` e a memória da temporada atualizados, as
dívidas 120–129 registradas (§13), a divergência de plano (se houver) numa seção
própria do relatório (regra 4 do `docs/HARNESS.md:147`). **Push e aplicação em
produção só com o dono mandando.**

E, antes de qualquer implementação: **a §14, uma pergunta por vez** — começando
pela **1**, pela **3** (que é a D5) e pela **6** de §13/121, que é a que mais
muda o produto.

### Roteiro manual do dono — 6 passos

1. **Configurar a política.** Vendas → aba **Política**: teto de desconto **10%**,
   comissão padrão **5%**, e um percentual próprio de **8%** para a conta de
   funcionário (`Empresa Teste QA`, memória `project-volt-empresa-conta-teste`).
   Salvar.
2. **O aviso que não impede** (`5.2`, D2). Criar um pedido com **12%** de
   desconto: o aviso *"acima da política"* **aparece** e o botão de salvar
   **continua habilitado**. Baixar para **5%**: o aviso **some**. **Se o botão
   ficar desabilitado em algum momento, pare a fase** — a D2 diz que a política
   registra e não recusa.
3. **A comissão devida** (`5.6`, D3). Aprovar aquele pedido de 12% (com uma
   conta que tenha a alçada), condição **30/60**. Ir à aba **Comissões**: a
   apuração aparece com a base **já descontada** (D5 — confira: é o valor dos
   itens menos 12%, não o cheio), o percentual da pessoa, o **devido** preenchido
   e o **liberado em R$ 0,00**. O selo de política **acima do teto** aparece na
   linha.
4. **A comissão liberada.** Em Lançamentos, marcar **a primeira** parcela como
   recebida. Voltar a Comissões: o **devido não muda** e o **liberado sobe**.
   Marcar a segunda: **liberado = devido**, exatamente. **Se sobrar ou faltar um
   centavo, pare a fase.**
5. **O handoff** (`5.7`). No mesmo pedido aprovado, clicar **"Abrir projeto"** e
   confirmar. **Em Orçamento → sub-aba Projetos** (não há aba "Projetos" no
   menu lateral) aparece um projeto novo com o nome
   *"Pedido #N - <cliente>"*, receita prevista igual ao total do pedido e
   investido **R$ 0,00**. Voltar ao pedido: no lugar do botão está o **link para
   o projeto**. Clicar de novo não é possível — **e se for, e nascer um segundo
   projeto, pare a fase.**
6. **O cadastro definitivo e o recorte do documento** (`5.5`). Como **dono**,
   abrir o cliente e preencher documento, município e UF. Depois, entrar com a
   conta de **funcionário de escopo `setor`** e abrir o mesmo cliente: o
   endereço aparece, e o **documento não** — a tela diz *"sem acesso a este
   dado"*, e **não** "sem documento cadastrado". **Se o CPF aparecer para o
   funcionário, pare a fase**: é exatamente a dívida 78 voltando.
