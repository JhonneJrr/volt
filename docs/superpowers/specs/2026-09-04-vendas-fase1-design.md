# Vendas — pedido com itens, desconto por alçada e parcelas a receber (fase 1)

**Data:** 2026-09-04 · **Setor do mapa:** `5` Vendas (pedido e comissão),
`docs/MAPA-DE-PROCESSOS.md:59-60` · **Microprocessos:** `5.1` emissão do pedido ·
`5.3` aprovação de desconto · `5.4` condição comercial e prazo ·
**Caminho:** arquitetural (duas migrations, três tabelas, uma função
`security definer` que escreve em `transacoes`, aba nova) · **Base:** as cinco
decisões do dono de 04/09 (§2) sobre a fase 1 de Comercial já entregue
(`supabase/migrations/0052_comercial.sql`, aplicada em produção — dívida 77,
`docs/ROADMAP-EMPRESA.md:696`).

> ## ⚠️ O que esta fase tem de diferente de todas as anteriores
>
> Ela é a **primeira fase de setor que ESCREVE em `transacoes`**. As specs de
> Projetos e Comercial declararam em maiúsculas *"`transacoes` NÃO é tocada"*
> (`docs/superpowers/specs/2026-09-03-comercial-fase1-design.md:917`). Aqui a
> decisão 4 do dono manda o contrário, e a tabela está **em produção com dado
> real**.
>
> E é a primeira a **acrescentar um verbo ao enum `permissao_cargo`** desde a
> `0042`. Duas brechas de permissão já escaparam neste repo por eixo esquecido
> (§5.4). Esta spec é escrita partindo do princípio de que a terceira escapa se
> ninguém escrever o eixo por extenso.
>
> Nada foi implementado. Nenhum teste rodou, nenhuma migration aplicada.
> Esta spec **não** é o plano — o plano vem depois, em
> `docs/superpowers/plans/`.

---

## 1. Por que

O setor **5 — Vendas (pedido e comissão)** não tem nenhuma cobertura hoje.
Medido: `supabase/migrations/` vai de `0001` a `0052` e nenhuma menciona pedido,
item de pedido, desconto, parcela ou comissão; `app/src/lib/services/` tem 24
arquivos (`clientes.ts` e `oportunidades.ts` entraram em 03/09) e nenhum é de
venda.

A ordem de ataque fixada em 03/09 (`docs/ROADMAP-EMPRESA.md:1607 (§5.1)`) é o
**fluxo do dinheiro de um cliente novo**: Comercial(4) → **Vendas(5)** →
Contratos(6) → Faturamento(10). Comercial foi entregue; esta é a etapa 2.

**A lacuna concreta que ela fecha.** Hoje uma oportunidade `ganho` é um fato
morto: `oportunidades.valor_estimado` é um número numa tabela que **nada** lê
depois. A spec do Comercial registrou isso por escrito e explicou por que parou
ali — *"nada automático mantém a fase 1 sem nenhuma escrita fora das suas
próprias duas tabelas"* (`2026-09-03-comercial-fase1-design.md:915-917`). O
resultado é que o funil não vira caixa: quem ganha um negócio de R$ 30.000 em
duas parcelas continua digitando as duas parcelas à mão em Lançamentos, sem
nenhum vínculo com o negócio que as originou.

**Saída principal do setor, segundo o mapa: "pedido de venda"**
(`docs/MAPA-DE-PROCESSOS.md:59`). Ao fim da interação o usuário tem: um pedido
numerado, com itens, com o desconto concedido e **quem o aprovou**, e as contas a
receber correspondentes já lançadas como pendentes, com as datas certas.

## 2. As cinco decisões do dono (04/09) — **fechadas, não re-litigar**

Diferente da fase Comercial, cujas decisões todas foram tomadas **sem** o dono
(§13 daquela spec), as **quatro primeiras** vieram dele, hoje, com o risco na
mão. A **D5** entrou depois, respondendo à pergunta que a §13 tinha aberto como
*"a primeira a levar ao dono"*: ele levantou a consequência (um gerente de outro
setor não veria a venda que ele mesmo puxou), mandou resolvê-la e **autorizou
escolher a opção completa**. Por isso a D5 é a única marcada **assumida na
ausência do dono, revisar na volta** — o *desenho* é meu; a ordem de resolver e o
aval para a opção completa são dele.

| # | Decisão | Consequência que a spec carrega |
|---|---|---|
| **D1** | **Escopo da fase 1: pedido de venda com itens e desconto.** Cobre `5.1` emissão do pedido, `5.3` aprovação de desconto e `5.4` condição comercial e prazo. **Ficam para a fase 2:** `5.2` conferência da política, `5.5` cadastro definitivo do cliente, `5.6` apuração de comissão e `5.7` handoff para operações | `5.2` fora é o que permite o verbo binário de §5.3: sem política cadastrada, não há teto percentual para o banco comparar. `5.5` fora mantém `clientes` provisório (dívida 79) |
| **D2** | **O pedido nasce de uma oportunidade GANHA do Comercial.** É a costura entre os dois setores | `pedidos.oportunidade_id` é `NOT NULL` (§4.3) e a UI entra pelo botão na linha da oportunidade `ganho` (§7.2). Consequência dura: **não há pedido avulso** nesta fase |
| **D3** | **Aprovação de desconto vai por VERBO NOVO na hierarquia de cargos** (`aprovar_desconto`), **não** pela regra "só o dono" | O dono escolheu ciente de que é mais fiel à matriz de alçadas (`3.1` do mapa) e **mais arriscado**. É a decisão que governa §5 inteira, e a que a auditoria externa deve atacar primeiro |
| **D4** | **Pedido aprovado gera conta a receber, UMA TRANSAÇÃO POR PARCELA**, conforme a condição comercial. 30 e 60 dias → duas transações pendentes com as datas certas | Escreve em `transacoes`, em produção com dado real. Governa §4.5 (a função `security definer`), §6 (o rateio de centavos) e §5.6 (a reversibilidade) |
| **D5** ⚠️ *assumida na ausência do dono, revisar na volta* | **O pedido ganha uma COLUNA PRÓPRIA de setor (`pedidos.setor_id`), escolhida por quem cria o rascunho, com o setor do autor como sugestão. As transações geradas na aprovação recebem ESSE setor.** Não é o setor do aprovador, não é nulo por padrão | O dono autorizou escolher **a opção completa**, e esta é ela: o negócio diz a que setor pertence, e quem clica em "Aprovar" deixa de mover a receita de lugar. 🔴 **Vem com uma TRAVA obrigatória**: o `WITH CHECK` de `pedidos_insert`/`pedidos_update` exige escopo `tudo` **ou** o setor do próprio autor — sem ela, um membro de escopo `proprios` empurraria receita para dentro de qualquer setor **pela porta do pedido** (§4.6). Governa §4.3 (a coluna), §4.5 (razão 2 e guarda 9), §4.6 (a trava), §7.4 (o campo) e §8.2 (caso 3) |

### 2.1 O que estas cinco decisões **não** decidiram

Tudo o mais nesta spec é meu, e está marcado **assumido, revisar** no ponto e
reunido em §13. As três de maior consequência, para ele não descobrir lendo
código:

1. **Quem escreve um pedido em rascunho.** Comercial e Projetos decidiram
   "escrever é só do dono" (`0052:196-199`). Aqui isso **não pode valer**, e o
   motivo é mecânico, não estético: se só o dono escreve, o dono já pode tudo, e
   o verbo `aprovar_desconto` da D3 nasce **inalcançável** — um checkbox que
   nunca muda o resultado de nada. Assumo: **rascunho é de qualquer membro
   ativo**, aprovação é que tem alçada (§5.2).
2. **O desconto é percentual**, não valor absoluto (§4.3).
3. **Onde Vendas mora:** aba nova, a 11ª (§7.1).

## 3. Onde Comercial termina e Vendas começa

A pergunta que o brief manda responder, respondida contra o mapa e contra o
código que existe.

| Fato | Evidência |
|---|---|
| Comercial termina em **"proposta aprovada"** | `docs/MAPA-DE-PROCESSOS.md:57` (saída do setor 4) |
| Vendas começa em **"pedido de venda"** | `docs/MAPA-DE-PROCESSOS.md:59` (saída do setor 5) |
| No código, o fim do Comercial é o estágio `ganho` | `supabase/migrations/0052_comercial.sql:53-54`; `app/src/lib/comercial.ts:22` |
| E `ganho` hoje não dispara nada | `app/src/lib/services/oportunidades.ts` só faz CRUD; nenhum consumidor de `estagio = 'ganho'` fora da própria tela |

**A fronteira, escrita como regra:** o Comercial responde *"vamos fechar?"*; o
Vendas responde *"fechado o quê, por quanto, em quantas vezes, e quem autorizou o
desconto"*. Por isso `valor_estimado` da oportunidade **não** é copiado para o
pedido: ele é uma estimativa de funil, e o valor do pedido nasce **dos itens**
(§4.4). A oportunidade fica como **origem** (`oportunidade_id`), não como fonte
do número.

⚠️ **A dívida 95 encosta aqui** (`docs/ROADMAP-EMPRESA.md:731`): a data de
fechamento da oportunidade nunca aparece em tela nenhuma. Esta fase **não a
conserta** — mas a tela de pedidos passa a mostrar a data do pedido, que é a
informação que o dono buscava. Registrado, não consertado (regra 6 do
`docs/HARNESS.md:149`).

## 4. Schema — **duas** migrations, e a ordem importa

A mais alta hoje é `supabase/migrations/0052_comercial.sql`. Esta fase escreve
**`0053`** e **`0054`**, nesta ordem, e **não pode ser uma só**.

### 4.0 Por que duas, e não uma — o `55P04`

`aprovar_desconto` é `alter type public.permissao_cargo add value`, num enum
**existente** (criado em `0030_setores_e_cargos.sql:46-49`, hoje com nove
valores). O Postgres recusa **usar** um valor de enum na mesma transação em que
ele foi acrescentado (`55P04`, *unsafe use of new value of enum type*), e o
cabeçalho da `0042_verbos_de_gestao.sql:4-10` diz isso literalmente:

> *"Como as policies que consomem estes dois verbos vivem nas migrations 0043 e
> 0045, os `alter type` tem de ficar sozinhos, numa migration anterior. Nao
> acrescente NADA a este arquivo."*

Logo:

- **`0053_verbo_aprovar_desconto.sql`** — **uma instrução**, nada mais:
  `alter type public.permissao_cargo add value if not exists 'aprovar_desconto';`
  Cabeçalho copiando o da `0042`, inclusive o aviso de não acrescentar nada.
- **`0054_vendas.sql`** — enum de status, três tabelas, RLS, gatilhos, a função
  de aprovação e a de cancelamento. **É a única que pode mencionar o verbo.**

⚠️ **O rollback da `0053` é honesto sobre não conseguir desfazer.** `alter type
... drop value` não existe no Postgres — é exatamente o que
`rollback/0042_down.sql` já registra (`docs/ROADMAP-EMPRESA.md:961`). O arquivo
`rollback/0053_down.sql` existe pela convenção do diretório e diz isso em texto.

**Ambos os arquivos em ASCII puro**, sem acento nem nos `comment on` — a defesa
contra a armadilha da `0018` (`CLAUDE.md`). Há texto acentuado a gravar nesta
fase (as mensagens de erro das funções, §4.5), e ele vai em escape Unicode
(`U&'...'`), no molde da `0039`.

### 4.1 Contraste do dinheiro: `numeric` no banco, centavos inteiros no TS

Regra dura do `CLAUDE.md` (*"Somas de dinheiro vão em centavos inteiros
(`Math.round(v * 100)`), para bater com o `numeric` exato do Postgres"*), e é o
que o repo já faz em `app/src/lib/comercial.ts:65-74`.

| Coisa | Tipo | Por quê |
|---|---|---|
| `pedido_itens.valor_unitario` | `numeric(14,2)` | Mesmo tipo de `transacoes.valor` (`schema.sql:220`), `orcamentos.limite` (`:242`), `oportunidades.valor_estimado` (`0052:120`). Dinheiro nunca em float |
| `pedido_itens.quantidade` | `numeric(14,3)` | Serviço vendido em hora e fração ("1,5 h") é o caso comum de uma consultoria; inteiro obrigaria o usuário a mentir. **Três casas** e não duas para a quantidade não ser confundida com dinheiro na leitura |
| `pedidos.desconto_pct` | `numeric(5,2)`, `check (desconto_pct >= 0 and desconto_pct <= 100)` | Percentual, não valor — §4.3 |
| `pedido_parcelas.valor` | `numeric(14,2)` | O valor **materializado** de cada parcela, calculado no servidor. Não é derivado na leitura: o rateio de centavos (§6) tem resto, e recalcular a cada consulta é a receita para duas telas discordarem em um centavo |
| `pedido_parcelas.dias` | `integer`, `check (dias >= 0)` | "30/60" é `dias = 30` e `dias = 60`. `0` é à vista, e é legítimo |
| Toda soma no TypeScript | **inteiro em centavos** | `app/src/lib/vendas.ts` (§6). O `numeric(14,2)` do Postgres é exato; o `number` do JS não. `0,07 × 3` é o caso que quebra |

⚠️ **Em `numeric`, `NaN >= 0` é VERDADEIRO** — o check de faixa sozinho não
barra `NaN`. Toda coluna de dinheiro desta fase leva o par, no molde de
`0052:128-131` e `0051:51-52`:
`check (x <> 'NaN'::numeric)` além do `check (x >= 0)`.

### 4.2 Bloco A — o enum de status

```sql
-- CREATE TYPE novo + uso na MESMA transacao e PERMITIDO (0030 cria escopo_cargo
-- em :41 e usa em :80; 0052 faz o mesmo com estagio_oportunidade). O 55P04 e
-- sobre ALTER TYPE ADD VALUE em enum EXISTENTE -- ver a 0053.
do $$ begin
  create type public.status_pedido as enum ('rascunho', 'aprovado', 'cancelado');
exception when duplicate_object then null;
end $$;
```

Três valores, e cada um significa uma coisa mecânica, não decorativa:

- **`rascunho`** — editável, **nenhuma** transação existe.
- **`aprovado`** — congelado (§5.5), e as transações da §4.5 existem.
- **`cancelado`** — congelado, e as transações **pendentes** foram removidas
  (§5.6). Não é `delete` do pedido: o histórico de um pedido cancelado é
  informação (`5.2` conferência da política vive disso, na fase 2).

⚠️ **A ordem dos valores é contrato de apresentação** — mesma advertência que a
`0052:45-49` deixou para `estagio_oportunidade`, pelo mesmo motivo:
`rotuloDoStatus`/agrupamento na tela seguem esta ordem, e acrescentar valor no
meio depois exige `alter type ... add value ... before`, aí sim sob `55P04`.

### 4.3 Bloco B — `pedidos`

```sql
create table if not exists public.pedidos (
  id              uuid        primary key default gen_random_uuid(),
  espaco_id       uuid        not null references public.espacos (id) on delete cascade,
  cliente_id      uuid        not null,
  oportunidade_id uuid        not null,     -- D2: nao ha pedido avulso nesta fase
  conta_id        uuid        not null,     -- onde as parcelas caem (ver o porque abaixo)
  -- D5: A QUE SETOR ESTA VENDA PERTENCE. Escolhido por quem cria o rascunho, com
  -- o setor do autor como sugestao na tela. E DESTA coluna que a aprovacao
  -- carimba `transacoes.setor_id` (§4.5). NULLABLE: autor sem setor e ninguem
  -- escolheu e um estado legitimo -- ver a consequencia escrita na §4.5.
  -- ⚠️ A COLUNA SO E SEGURA COM A TRAVA DO WITH CHECK DA §4.6. Sem ela, quem tem
  -- escopo `proprios` empurra receita para dentro de qualquer setor pela porta
  -- do pedido, coisa que `transacoes_insert` (0032:309-312) nao deixa fazer
  -- pela porta do lancamento.
  setor_id        uuid,
  numero          integer,                  -- nulo em rascunho; carimbado na aprovacao
  status          public.status_pedido not null default 'rascunho',
  desconto_pct    numeric(5,2) not null default 0
                    check (desconto_pct >= 0 and desconto_pct <= 100)
                    check (desconto_pct <> 'NaN'::numeric),
  observacoes     text,
  -- CONDICAO COMERCIAL (5.4). Mora AQUI, no rascunho, porque `pedido_parcelas`
  -- so nasce na aprovacao (§4.6: a tabela nao tem policy de escrita). Sem esta
  -- coluna o rascunho nao tem onde guardar o "30/60", a tela nao tem de onde
  -- derivar a coluna Condicao, e `aprovar_pedido(p_pedido)` -- que recebe um
  -- unico argumento de proposito (§4.5, guarda 2) -- nao tem de onde ler os
  -- prazos. Ver a nota "A origem da condicao comercial", abaixo.
  condicao_dias   integer[]   not null default array[0]
                    check (cardinality(condicao_dias) between 1 and 12)
                    check (0 <= all (condicao_dias))
                    check (3650 >= all (condicao_dias))
                    check (array_position(condicao_dias, null) is null),
  criado_por      uuid                 default auth.uid(),   -- NULLABLE: ver a nota abaixo
  aprovado_por    uuid,
  aprovado_em     timestamptz,
  cancelado_em    timestamptz,
  criado_em       timestamptz not null default now()
);
```

**As FKs, todas compostas por espaço, na forma de lista de colunas (PG 15+) —
molde `0031:97-103`, com o porquê da forma em `0031:67-72`:**

| Constraint | Alvo | Ação | Por quê |
|---|---|---|---|
| `fk_pedido_cliente` | `clientes (espaco_id, id)` | `restrict` | Mesma decisão da `0052:158-164`: apagar um cliente não pode apagar o histórico de venda. O alvo `uq_clientes_espaco_id` já existe (`0052:96-97`) |
| `fk_pedido_oportunidade` | `oportunidades (espaco_id, id)` | `restrict` | O alvo `uq_oportunidades_espaco_id` **já foi criado pela `0052:181-182` exatamente para isto** — a `0052` o chamou de "alvo da fase 2", e é esta fase |
| `fk_pedido_conta` | `contas (espaco_id, id)` | `restrict` | ⚠️ **`restrict`, e não o `cascade` que `transacoes_conta_fkey` usa** (`schema.sql:231-232`). Apagar uma conta que tem pedido não pode sumir com o pedido |
| `fk_pedido_setor` | `setores (espaco_id, id)` | **`on delete set null (setor_id)`** | D5. Forma de lista, molde literal de `0031:97-103` — a mesma que `transacoes.setor_id` usa. Apagar um setor não pode apagar o pedido; a venda fica sem setor e a DRE volta a não recortá-la. Índice `(espaco_id, setor_id)` junto, para a manutenção do `set null` (mesmo raciocínio de `0031:105-111`) |
| `fk_pedido_criado_por` / `_aprovado_por` | `auth.users (id)` | `set null` no `aprovado_por`, e ver a nota abaixo no `criado_por` | Sem FK composta: `auth.users` não tem `espaco_id` para casar — mesmo padrão de `transacoes.criado_por` (`0023`) e `oportunidades.responsavel_id` (`0052:170-175`) |

⚠️ **`criado_por` é NULLABLE, com `on delete set null`** — igual a
`transacoes.criado_por` (`schema.sql:230`), e é por isso que o DDL acima **não**
traz `not null` na coluna. `not null` obrigaria `on delete restrict` na FK para
`auth.users`, e isso **quebraria o `auth.admin.deleteUser`**, que é a armadilha
inteira do Bloco B2 da `0032` (`0032:451-463`: apagar um usuário passou a estourar
`42501` para toda pessoa que já tinha lançado). O `default auth.uid()` fica; o
`not null` nunca entra. Escrever isso no cabeçalho da migration, porque a tentação
de pôr `not null` num campo de autoria é grande e o custo só aparece meses depois.

#### A origem da condição comercial — `pedidos.condicao_dias`

O usuário digita **"30/60"** no diálogo; `interpretarCondicao` (§6) transforma
isso em `[30, 60]` **antes** de qualquer coisa sair da tela, e é esse array que
vai para `pedidos.condicao_dias`. Um só lugar guarda a condição, e os três
consumidores leem dele:

| Quem | Lê de onde |
|---|---|
| A **prévia ao vivo** no diálogo (§7.4) | do que está no formulário, via `ratearParcelas` |
| A **coluna "Condição"** da lista (§7.3) | `condicao_dias` do próprio pedido — **inclusive no rascunho**, que não tem parcela nenhuma |
| `aprovar_pedido()` (§4.5, guarda 8) | `condicao_dias` da linha lida na guarda 2 |

**Por que array de dias, e não texto "30/60".** Texto obrigaria o plpgsql a
*parsear* string — uma terceira implementação da mesma regra, depois das duas que
a §8.4 já tem de prender por teste. O array é o dado já estruturado: o banco só
itera.

**O que valida o formato, em três camadas, e o que cada uma faz com o inválido:**

1. **`interpretarCondicao` na tela** — devolve `null` para negativo, texto,
   repetido ou vazio-com-lixo; a tela mostra erro inline e **nada é enviado**. É a
   única camada que o usuário vê.
2. **Os `check` da coluna** — 1 a 12 parcelas, cada dia entre 0 e 3650, sem
   `null` no array. Quem contorna a tela e escreve direto pelo PostgREST leva
   **`23514`** (`check_violation`), não uma linha aceita. Note o que os `check`
   **não** cobrem: repetição e ordem, que exigiriam subconsulta (proibida em
   `check`).
3. **`aprovar_pedido()`, guarda 8a** — antes de materializar, recusa
   `condicao_dias` com **dia repetido** e ordena o array ascendente para numerar
   as parcelas (`22023`, `invalid_parameter_value`, com frase própria). É a camada
   que fecha o que o `check` não alcança, e ela roda **onde o dinheiro nasce**.

⚠️ **`array_position(x, null) is null` é a forma de dizer "sem nulo dentro do
array" em `check`** — `0 <= all (array[null])` devolve `null`, e `check` com
resultado `null` **passa**. Mesmo gênero de armadilha do `NaN >= 0` da §4.1: o
predicado óbvio não barra o valor esquisito.

**Índices:**

```sql
-- Alvo de FK composta da fase 2 (comissao por pedido, 5.6). Custa uma linha
-- agora e poupa uma migration inteira depois -- precedente 0030:71-72, 0051:74-75,
-- 0052:181-182.
create unique index if not exists uq_pedidos_espaco_id on public.pedidos (espaco_id, id);

-- A numeracao e por espaco, e o nulo do rascunho nao pode colidir: unique
-- PARCIAL, so sobre linha numerada.
create unique index if not exists uq_pedidos_numero
  on public.pedidos (espaco_id, numero) where numero is not null;

-- Manutencao das FKs de restrict (mesmo raciocinio de 0031:105-111 e 0052:191-192):
-- sem eles, cada delete em clientes/oportunidades/contas varre `pedidos` inteira.
create index if not exists idx_pedidos_cliente       on public.pedidos (espaco_id, cliente_id);
create index if not exists idx_pedidos_oportunidade  on public.pedidos (espaco_id, oportunidade_id);
create index if not exists idx_pedidos_conta         on public.pedidos (espaco_id, conta_id);
-- A lista agrupa/filtra por status.
create index if not exists idx_pedidos_status        on public.pedidos (espaco_id, status);

-- UM pedido VIVO por oportunidade. Parcial em `status <> cancelado` de proposito:
-- cancelar libera a oportunidade para um pedido novo (§5.5), e o historico do
-- cancelado nao atrapalha. Colisao devolve 23505.
create unique index if not exists uq_pedidos_oportunidade_viva
  on public.pedidos (espaco_id, oportunidade_id)
  where status <> 'cancelado'::public.status_pedido;
```

**Quantos pedidos uma oportunidade ganha gera? Um vivo por vez.** O índice
parcial acima é a regra, e ela está no banco, não na tela: dois cliques
simultâneos em "Gerar pedido" (§7.2) devolvem `23505` para o segundo. A tela
esconde a ação quando já existe pedido não-cancelado da oportunidade — conveniência,
não segurança. Cancelar o pedido #7 libera a oportunidade para o pedido #8, que é
exatamente o caminho que a §5.5 manda usar no lugar de editar um aprovado.

**Três escolhas que precisam do porquê escrito:**

- **`conta_id` é `NOT NULL` e vive no pedido.** `transacoes.conta_id` é
  `not null` (`schema.sql:218`), então gerar parcela **exige** uma conta. As
  alternativas eram: escolher a conta no momento da aprovação (some do registro:
  quem reabrir o pedido não sabe para onde o dinheiro foi mandado) ou pegar a
  primeira conta do espaço — que é **exatamente o defeito que faz `Contas` estar
  marcada `emDesenvolvimento: true` hoje**
  (`app/src/features/empresa/itensDeNavegacao.ts:40-44`: *"`LinhaRapidaLancamento`
  sempre grava o lançamento na PRIMEIRA conta da lista"*). Repetir esse defeito
  numa fase que escreve N linhas de uma vez seria multiplicá-lo.
- **`numero` é nulo em rascunho.** Numerar na criação obrigaria a "consumir" um
  número por rascunho abandonado, e uma sequência de pedido com buraco é a
  primeira coisa que um contador pergunta. O carimbo acontece dentro da função de
  aprovação (§4.5), na mesma transação, sob o `unique` parcial — colisão
  concorrente devolve `23505` e o app retenta. **Assumido, revisar:** o dono não
  decidiu se a numeração é por espaço ou por ano.
- **`desconto_pct` percentual, e não `desconto_valor`.** A matriz de alçadas do
  mapa (`3.1`) fala em teto de desconto, e teto de desconto no mundo real é
  percentual ("até 10%"). Guardar valor absoluto tornaria a alçada da fase 2
  incomparável entre pedidos de tamanhos diferentes. **Assumido, revisar** — é
  reversível barato hoje (uma coluna, tabela vazia) e caro depois.
- **Sem `atualizado_em`** nas três tabelas — o gatilho `set_atualizado_em` é
  aplicado por **lista fixa** em `supabase/schema.sql:449` que não inclui tabelas
  novas; coluna sem gatilho é coluna que mente. Mesma escolha da `0051`
  (dívida 75) e da `0052` (dívida 84).

### 4.4 Bloco C — `pedido_itens` e `pedido_parcelas`

```sql
create table if not exists public.pedido_itens (
  id             uuid         primary key default gen_random_uuid(),
  espaco_id      uuid         not null references public.espacos (id) on delete cascade,
  pedido_id      uuid         not null,
  ordem          integer      not null default 0,
  descricao      text         not null,
  quantidade     numeric(14,3) not null default 1
                   check (quantidade > 0) check (quantidade <> 'NaN'::numeric),
  valor_unitario numeric(14,2) not null default 0
                   check (valor_unitario >= 0) check (valor_unitario <> 'NaN'::numeric),
  criado_em      timestamptz  not null default now(),
  constraint pedido_itens_descricao_nao_vazia check (length(btrim(descricao)) > 0)
);

create table if not exists public.pedido_parcelas (
  id           uuid         primary key default gen_random_uuid(),
  espaco_id    uuid         not null references public.espacos (id) on delete cascade,
  pedido_id    uuid         not null,
  numero       integer      not null check (numero >= 1),
  dias         integer      not null check (dias >= 0),
  vencimento   date         not null,
  valor        numeric(14,2) not null
                 check (valor >= 0) check (valor <> 'NaN'::numeric),
  -- FK SIMPLES para transacoes (id), NAO composta por espaco: `transacoes` nao
  -- tem unique cobrindo (espaco_id, id) e criar um la e proibido. Ver abaixo.
  transacao_id uuid references public.transacoes (id) on delete set null,
  criado_em    timestamptz  not null default now(),
  constraint uq_parcela_por_pedido unique (pedido_id, numero)
);
```

FKs compostas `(espaco_id, pedido_id) → pedidos (espaco_id, id)` com
**`on delete cascade`** nas duas: item e parcela **não existem** fora do pedido —
é a diferença entre elas e `oportunidades`, cuja `0052` recusou `cascade` porque
uma oportunidade é história independente do cliente. Índice
`(espaco_id, pedido_id)` em cada uma, para a manutenção do cascade e para a
leitura da tela.

#### O ponto de desenho mais consequente: **`transacoes` não ganha coluna nenhuma**

A ligação pedido↔transação mora em **`pedido_parcelas.transacao_id`**, com
**chave estrangeira SIMPLES** `transacao_id → transacoes (id)`
`on delete set null` — e **não** composta por espaço.

🔴 **Por que simples aqui, quando todas as outras FKs desta fase são compostas —
e a correção que este parágrafo registra.** A primeira versão desta spec mandava
`foreign key (espaco_id, transacao_id) → transacoes (espaco_id, id)`, na forma de
lista do molde `0031:97-103`. **Isso é impossível, e a migration abortaria na
primeira execução.** O Postgres exige que o alvo de uma FK de N colunas tenha
`unique`/`primary key` cobrindo **exatamente** essas N colunas; `transacoes` tem
**só** a primária simples `id` (`supabase/schema.sql:215-235`) e **um** índice
único, o de deduplicação, sobre `(espaco_id, dedupe_key)` — **nada** cobre
`(espaco_id, id)`. O erro seria `42830`, *there is no unique constraint matching
given keys for referenced table "transacoes"*, e ele viria antes de qualquer
linha da `0054` rodar.

**E a saída NÃO é criar `unique (espaco_id, id)` em `transacoes`.** Seria um
índice único novo na maior tabela do banco, em produção — exatamente a operação
que a razão 1 abaixo existe para evitar, e o contrário da premissa desta seção
inteira (*"`transacoes` não ganha coluna nenhuma"*). Entre a FK simples e
nenhuma FK, escolho **a FK simples**: ela ainda entrega as duas coisas que
importam de verdade — o `on delete set null` automático quando alguém apaga a
transação pela tela de Lançamentos (a borda de §5.6, que é o caminho real), e a
recusa de gravar um `transacao_id` que não existe.

**O que se perde, dito por extenso:** a garantia estrutural de que a parcela e a
transação vivem no **mesmo espaço**. Com a FK composta, o banco recusaria
`pedido_parcelas` do espaço A apontando para `transacoes` do espaço B; com a
simples, o banco aceita. **Três coisas fecham essa porta no lugar da FK, e as
três já são exigidas por esta spec:**

1. **`pedido_parcelas` não tem policy de escrita nenhuma** (§4.6): RLS ligada,
   deny-default, `grant select` e nada mais. **Nenhum usuário escreve
   `transacao_id`** — nem pela tela, nem pelo PostgREST.
2. **As duas únicas escritoras são `aprovar_pedido()` e `cancelar_pedido()`**, e
   a primeira **cria** a transação que grava, com `espaco_id` vindo da **linha do
   pedido já travada na guarda 2** (§4.5). Os dois lados nascem do mesmo
   `espaco_id`, na mesma transação, por construção — não há caminho no código
   desta fase que produza o par cruzado.
3. **Um caso de teste prende a invariante** (§8.2, caso 3): para toda parcela
   gravada, `transacoes.espaco_id = pedido_parcelas.espaco_id`. É a asserção que
   substitui a constraint, e ela é barata porque roda no caso que já existe.

**Índice na coluna que referencia:** `create index if not exists
idx_pedido_parcelas_transacao on public.pedido_parcelas (transacao_id);` — sem
ele, cada `delete` em `transacoes` varre `pedido_parcelas` inteira para aplicar o
`set null`. É o mesmo raciocínio de `0031:105-111`, do lado de cá.

**Dívida** (§12): a integridade de espaço desta ligação é garantida por policy +
função + teste, não por constraint. Se um dia `transacoes` ganhar
`unique (espaco_id, id)` por outro motivo, esta FK deve virar composta.

O caminho óbvio seria o inverso: `transacoes.pedido_id`, no molde do que a
dívida 71 planeja para `transacoes.projeto_id`
(`docs/ROADMAP-EMPRESA.md:678`). **Recusado, e o motivo é medido:**

1. **`transacoes` é a maior tabela do banco e está em produção.** Um `ALTER TABLE
   ... ADD COLUMN` + FK composta + índice ali é a operação que a própria `0049`
   evitou para `setores` (`0052:146-150` transcreve o raciocínio: *"trocar exigiria
   dropar e recriar constraint em `transacoes`, a maior tabela do banco"*).
2. **A direção que escolhi não toca policy nenhuma de `transacoes`.** Nenhuma das
   quatro policies da `0032:271-417` muda, nenhum `WITH CHECK` é reescrito,
   nenhum eixo de recorte é revisitado. Isso importa: as duas brechas de §5.4
   nasceram **exatamente** de reescrever policy dessa tabela.
3. **A cardinalidade é 1:1 e nasce do lado do pedido.** Quem cria a transação é a
   função de aprovação, que já tem a linha da parcela na mão.

**O custo dessa direção, dito por extenso:** perguntar "quais transações vieram
de pedido?" exige `join` por `pedido_parcelas`, e não um `where` direto em
`transacoes`. Para os volumes desta aplicação (empresa pequena) isso é
irrelevante; se um dia deixar de ser, `transacoes.pedido_id` continua possível —
`uq_pedidos_espaco_id` já nasce como alvo. **Registrado como dívida** (§12).

`on delete set null` e não `cascade`: se alguém apagar a transação
pela tela de Lançamentos, a **parcela continua existindo** com
`transacao_id = null` — e a tela mostra isso como "recebível removido à mão"
(§7.3). Apagar a parcela junto destruiria o registro de que o pedido tinha aquela
condição comercial.

### 4.5 Bloco D — a função de aprovação, e por que ela é `security definer`

```sql
create or replace function public.aprovar_pedido(p_pedido uuid)
returns integer                    -- o numero carimbado no pedido
language plpgsql
security definer
set search_path = ''
as $$ ... $$;
```

#### Por que `security definer` — quatro razões, nenhuma delas "é mais fácil"

1. **Atomicidade com carimbo de setor.** Inserir N transações e marcar o pedido
   aprovado precisa ser tudo-ou-nada. Isso, sozinho, não exigiria `definer`.
2. **O gatilho `trg_preencher_setor` é a razão real.**
   `preencher_setor_da_transacao()`
   (`supabase/migrations/0031_vinculo_e_setor_na_transacao.sql:113-159`, gatilho
   em `:156-159`) carimba `transacoes.setor_id` com o setor de **quem inseriu**,
   `BEFORE INSERT`, sempre que `new.setor_id is null`. É **o** argumento que a
   spec do Comercial usou para não gerar nada automaticamente
   (`2026-09-03-comercial-fase1-design.md:902-910`): a receita de um pedido
   aprovado por um vendedor entraria na DRE como receita do setor **Comercial**.
   A função resolve isso **carimbando `setor_id` explicitamente** — e o gatilho
   respeita, porque a primeira linha dele é `if new.setor_id is not null then
   return new; end if;` (`0031:123-125`).

   🔴 **Isso vale para o setor NÃO NULO, e SÓ para ele. Com `pedidos.setor_id`
   nulo, o gatilho anula a D5 inteira — e o desenho tem de dizer o que faz.**
   Lendo `0031:113-149` com o caso nulo na mão: o curto-circuito de `:124-126`
   **não** acontece, o espaço da empresa não é `pessoal`, e `:143-146` executa
   `select m.setor_id into new.setor_id from public.espaco_membros m where
   m.espaco_id = new.espaco_id and m.usuario_id = (select auth.uid())`. Dentro
   de `aprovar_pedido()` **quem insere é o aprovador** — então a transação
   nasceria **no setor de quem aprovou**, que é literalmente o que a D5 existe
   para impedir, e **sem ninguém perceber**: nenhuma exceção, nenhum aviso, uma
   receita na DRE do setor errado. O gatilho **não tem discriminador de motor**;
   ele não sabe distinguir esta função de um lançamento manual.

   **O conserto, e ele é explícito: a guarda 9a de §4.5 — um `update` de
   correção logo depois dos inserts, dentro da mesma transação.**

   ```sql
   -- Guarda 9a, imediatamente depois do insert das transacoes:
   if v_pedido.setor_id is null then
     update public.transacoes
        set setor_id = null
      where id = any (v_ids_das_transacoes);
   end if;
   ```

   **Por que funciona, provado por leitura do gatilho e dos vizinhos dele:**

   - `trg_preencher_setor` é **`before INSERT`** e nada mais
     (`0031:156-159`: `before insert on public.transacoes`). Um `update` **não o
     dispara**. Não há segunda cópia dele em `before update`.
   - O **único** gatilho de `before update` em `transacoes` é
     `trg_autoria_imutavel` (`0032:509-512`), e a função dele
     (`0032:484-497`) recusa **exclusivamente** troca de `criado_por`. Mexer em
     `setor_id` passa por ele sem tocar em nada.
   - A função é `security definer`: o `update` não passa por
     `transacoes_update`, então **nenhuma policy de `transacoes` é lida nem
     reescrita** — a promessa do parágrafo seguinte continua de pé.
   - O `where id = any (...)` usa **os ids que a própria função acabou de
     inserir**, guardados parcela a parcela (guarda 9). Nenhuma outra linha da
     tabela é alcançável por essa instrução.

   **As duas alternativas que recusei, e por quê.** (a) *Republicar
   `preencher_setor_da_transacao()` com um discriminador `vendas.motor`*: é
   mexer numa função de produção pela qual passa **todo lançamento manual do
   app**, para resolver um caso desta fase — um bug ali quebra o sistema
   inteiro, não só Vendas. (b) *Carimbar um setor sentinela e corrigir depois*:
   inventa um estado que não existe no domínio. O `update` de correção mexe **só
   nas linhas que esta função criou**, e é a menor superfície das três.

   ⚠️ **E ele é TESTÁVEL, o que a versão anterior não era:** o caso 3 de §8.2
   passa a exigir que **o aprovador da borda TENHA setor** — se o teste aprovar
   com um usuário sem setor, o gatilho produziria nulo sozinho e a prova ficaria
   vazia (verde falso do molde de 29/08).

   **O que se carimba está resolvido pela D5: `pedidos.setor_id`, a coluna do
   próprio pedido** (§4.3) — o setor que quem criou o rascunho escolheu, com o
   setor do autor como sugestão na tela. **Não** o setor de quem aprovou: assim
   quem clica em "Aprovar" **não move a receita de lugar**, e o mesmo negócio cai
   sempre no mesmo setor, independentemente de quem estava disponível para
   aprovar. A função lê o valor da **linha do pedido** já travada na guarda 2, e
   **não** vai buscar vínculo nenhum para isso.

   **Nenhuma policy de `transacoes` é tocada, e isso é deliberado.** As duas
   brechas históricas deste repo nasceram exatamente de reescrever policy dessa
   tabela, e estão registradas dentro da própria `0032`: o achado **C1**
   (`0032:274-284`, o `or setor_id is null` sem gate expondo pró-labore e folha a
   qualquer funcionário) e o achado **I1** (`0032:315-367`). A D5 se resolve
   inteiramente do lado de `pedidos`.

   ⚠️ **A borda do setor nulo, dita por extenso.** Se o autor não tem setor (o
   caso do **dono do espaço**, cujo vínculo nasce sem `setor_id`, `0029:338-339`)
   **e ninguém escolheu**, a transação nasce **sem setor** — e aí ela **some da
   visão de todo escopo `setor`** (`transacoes_select`, `0032:286-296`: nulo de
   autor sem setor só volta por `criado_por`). A função **não** levanta exceção
   por isso: é o mesmo estado que todo lançamento manual do dono já tem hoje.
   **É por essa borda que a tela sugere o setor do autor** (§7.4) — para que ela
   seja rara, e não o caminho comum. **Consequência aceita; dívida** (§12).

   **O que já vem de graça, e resolve metade do problema:** `pedidos_select` é
   **por espaço** e `pedido_parcelas` herda a visibilidade do pai (§4.6), então
   **todo membro ativo já vê o pedido e as parcelas com valor na aba de Vendas**,
   qualquer que seja o setor. O que o recorte de setor governa é **só a linha na
   DRE**.
3. **O `WITH CHECK` de `transacoes_insert` exige `criado_por = auth.uid()`**
   (`0032:308`) **e** o verbo `lancar` (`:307`). Um vendedor com alçada de
   desconto e sem `lancar` seria recusado ao aprovar o próprio pedido — a alçada
   de desconto e a de lançamento são coisas diferentes, e amarrá-las seria um
   acoplamento que ninguém pediu.
4. **A idempotência precisa ser verificada e a verificação precisa ser atômica.**

#### O risco dela, dito antes da defesa

**`security definer` roda como `postgres` e ignora RLS.** Se a validação de
vínculo falhar ou for esquecida, esta função **escreve na tabela mais sensível do
sistema em nome de qualquer um, em qualquer espaço**. É a categoria de código
mais perigosa deste repo, e o repo tem cinco funções assim (`0032`, `0035`,
`0036`, `0039`, `0041`, `0047`).

#### As guardas, na ordem exata (a ordem é parte do desenho)

Molde literal de `pode_outorgar_cargo` (`0039`) e das guardas da `0041`:

1. **Sessão ausente** (`auth.uid()` nulo) → **fail-closed**, exceção. Nunca
   `return null` silencioso.
2. **Ler a linha do pedido** com `for update` (trava contra dois cliques
   simultâneos). Se não existe → exceção `P0002` (`no_data_found`).
   ⚠️ **Todo `espaco_id` usado daqui em diante vem DA LINHA DO PEDIDO, nunca de
   parâmetro.** A função recebe **um único** argumento — o id do pedido — de
   propósito: parâmetro de espaço é a superfície por onde um chamador escolheria
   onde escrever.
3. **Vínculo do chamador no espaço do pedido existe e está `ativo`.** Um membro
   desligado (`0036`) não aprova nada, mesmo que o cargo dele ainda aponte para um
   cargo forte — é a guarda 2 da `0039`.
4. **Status é `rascunho`.** Aprovar um pedido aprovado é erro, não noop: silêncio
   aqui geraria parcelas duplicadas na segunda chamada.
5. **Há pelo menos um item.** Pedido sem item aprovaria um total zero.
6. **A ALÇADA (§5.2)** — a guarda que a D3 existe para criar.
6a. **A oportunidade está `ganho` E é do mesmo cliente do pedido.** Uma leitura
   só, em `oportunidades` pela FK composta `(espaco_id, oportunidade_id)`:
   `estagio = 'ganho'::public.estagio_oportunidade` e
   `o.cliente_id = v_pedido.cliente_id`. Falhou → `42501`, com a frase dizendo
   qual das duas. **Por que no banco e não só na tela:** a D2 é a costura entre
   os dois setores, e uma premissa que só a UI impõe é uma premissa que o
   PostgREST não tem — foi assim que a brecha 1 da §5.4 aconteceu (a RPC chamada
   direto, independente do que a UI filtra). Aqui o custo de fechar é **um
   `select`** na função que já está aberta; deixar aberto seria criar recebível
   de negócio não ganho, ou de um cliente que não é o do negócio.
7. **Recalcular o total DO LADO DO SERVIDOR**, a partir de `pedido_itens`, e
   ignorar qualquer número vindo do cliente. O cliente manda só o id do pedido;
   nada mais atravessa a fronteira.
8. **Materializar as parcelas** (rateio de centavos, §6 — a mesma regra, escrita
   duas vezes, é a §8.4), lendo `condicao_dias` **da linha do pedido** (§4.3).
   **8a**, antes do rateio: recusar dia repetido (`22023`) e ordenar o array
   ascendente — é a camada 3 da validação de formato (§4.3).
   ⚠️ **A data-base do vencimento é `current_date` NO INSTANTE DA APROVAÇÃO**, e
   **não** `pedidos.criado_em::date`. Duas razões, e a segunda é a que decide:
   (a) a parcela é uma **previsão de caixa**, e "30 dias" que um cliente entende
   conta do aceite, não do dia em que alguém começou a digitar um rascunho;
   (b) `criado_em` faria um rascunho de duas semanas nascer aprovado com a
   primeira parcela **vencida no passado** — dado errado em produção, no
   primeiro dia. O custo aceito: a prévia do diálogo (§7.4) é calculada com o
   **hoje do navegador**, então ela só bate com o banco se a aprovação for hoje.
   Por isso a prévia é rotulada **"se aprovar hoje"** (§7.4), e o teste da §8.4
   compara TS × plpgsql passando **a mesma `dataBase` explícita** aos dois.
9. **Inserir as transações** (`tipo = 'entrada'`, `efetivada = false`,
   `data = vencimento`, `conta_id` do pedido, **`setor_id` explícito =
   `pedidos.setor_id` (D5), nulo quando ninguém escolheu e o autor não tinha
   setor**,
   `descricao` = `'Pedido #N - parcela i/n'` com o nome do cliente,
   `criado_por = auth.uid()`), guardar cada `id` na parcela.
    **9a.** 🔴 **Se `pedidos.setor_id` é NULO, desfazer o gatilho:**
    `update public.transacoes set setor_id = null where id = any (<os ids que
    esta função acabou de inserir>)`. Sem isto, `trg_preencher_setor`
    (`0031:143-146`) gravou o setor **do aprovador** e a D5 foi anulada em
    silêncio — a prova por leitura do gatilho está na razão 2, acima.
10. **Carimbar** `numero`, `status = 'aprovado'`, `aprovado_por = auth.uid()`,
    `aprovado_em = now()`.

E as três instruções de privilégio, na mesma transação, **revoke antes do
grant** — a lição que a `0046` teve de existir para consertar
(`0047:52-56`):

```sql
revoke all    on function public.aprovar_pedido(uuid) from public;
revoke all    on function public.aprovar_pedido(uuid) from anon;
grant execute on function public.aprovar_pedido(uuid) to authenticated;
```

Mais a **auto-verificação no fim da migration**, no molde de `0047:150-196`: a
função existe, `PUBLIC`/`anon` **não** têm `EXECUTE`, `authenticated` tem, e as
policies esperadas estão em `pg_policies` na contagem certa.

⚠️ **`efetivada = false` é possível hoje** — a leitura vencida de que "nada grava
`efetivada: false`" foi corrigida em 03/09
(`2026-09-03-comercial-fase1-design.md:84-95`): a linha rápida de Lançamentos
grava desde a Fase 4. A dívida 85 registra que
`docs/MAPA-DE-PROCESSOS.md:112-114` ainda repete a leitura velha; continua fora
do recorte, continua não consertada aqui.

### 4.6 Bloco E — RLS das três tabelas

Ler: qualquer membro do espaço, como em todas as tabelas de setor
(`0052:218-221`). Escrever: **diferente** de Comercial, pelo motivo de §2.1.

```sql
alter table public.pedidos         enable row level security;
alter table public.pedido_itens    enable row level security;
alter table public.pedido_parcelas enable row level security;

-- LER: qualquer membro ativo do espaco.
create policy pedidos_select on public.pedidos
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));

-- CRIAR RASCUNHO: qualquer membro ativo, com autoria fixada, status travado E
-- SETOR TRAVADO.
-- `status = 'rascunho'` no WITH CHECK e o que impede alguem inserir um pedido
-- JA APROVADO, pulando aprovar_pedido() e toda a alcada junto.
--
-- 🔴 A ULTIMA PERNA E A TRAVA DA D5, E ELA NAO PODE FALTAR. Hoje ninguem
-- escolhe o setor de uma transacao: `transacoes_insert` (0032:309-312) so deixa
-- escopo `tudo` gravar setor diferente do proprio. Como `pedidos.setor_id` vira
-- `transacoes.setor_id` na aprovacao (§4.5), sem esta perna um membro de escopo
-- `proprios` passaria a empurrar receita para dentro de QUALQUER setor pela
-- porta do pedido -- exatamente o eixo que a policy de lancamento fecha. O
-- predicado abaixo e o MESMO de 0032:311, palavra por palavra.
create policy pedidos_insert on public.pedidos
  for insert to authenticated
  with check (
    espaco_id in (select public.espacos_meus())
    and criado_por = (select auth.uid())
    and status = 'rascunho'::public.status_pedido
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or setor_id is not distinct from (select public.meu_setor_no(espaco_id))
    )
  );

-- EDITAR: so o proprio rascunho, e ele CONTINUA rascunho depois.
-- O dono tem perna propria (ele edita rascunho de qualquer um).
create policy pedidos_update on public.pedidos
  for update to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and status = 'rascunho'::public.status_pedido
    and ( criado_por = (select auth.uid())
          or espaco_id in (select public.espacos_meus_como_dono()) )
  )
  with check (
    espaco_id in (select public.espacos_meus())
    and status = 'rascunho'::public.status_pedido
    and ( criado_por = (select auth.uid())
          or espaco_id in (select public.espacos_meus_como_dono()) )
    -- A MESMA trava de setor do insert, e pelo mesmo motivo: sem ela, editar o
    -- rascunho seria a porta lateral para mover a venda de setor.
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or setor_id is not distinct from (select public.meu_setor_no(espaco_id))
    )
  );

create policy pedidos_delete on public.pedidos
  for delete to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and status = 'rascunho'::public.status_pedido
    and ( criado_por = (select auth.uid())
          or espaco_id in (select public.espacos_meus_como_dono()) )
  );
```

**A transição `rascunho → aprovado` NÃO é alcançável por policy nenhuma** — o
`status` aparece nos dois lados (`USING` e `WITH CHECK`) preso a `'rascunho'`.
Quem muda status é `aprovar_pedido()`/`cancelar_pedido()`, e só. Isso é
deliberado e é a peça que fecha a §5.5.

**As duas filhas NÃO seguem o mesmo molde uma da outra, e a diferença é
deliberada:**

| Tabela | `select` | `insert` / `update` / `delete` |
|---|---|---|
| `pedido_itens` | delegado ao pai via `exists` | **as três existem**, delegadas ao pai, exigindo `status = 'rascunho'` |
| `pedido_parcelas` | delegado ao pai via `exists` | **nenhuma** — só as funções `security definer` escrevem |

A delegação ao pai via `exists` é a forma que a `0040` já usa para `aportes`
herdarem visibilidade de `metas` (`docs/ROADMAP-EMPRESA.md:961`). Para
`pedido_parcelas` ela vale **só para o `select`**.

**`pedido_itens` — as três de escrita, escritas por extenso.** O predicado é o
mesmo nas três (é a autorização do pedido-pai, e uma cópia por policy é como se
descobre, meses depois, que uma delas esqueceu um eixo — §5.4):

```sql
-- O MESMO predicado nas tres. Le-se: o item pertence a um pedido que EU poderia
-- editar agora -- meu espaco, ainda rascunho, e meu ou eu sou dono do espaco.
create policy pedido_itens_insert on public.pedido_itens
  for insert to authenticated
  with check (
    espaco_id in (select public.espacos_meus())
    and exists (
      select 1 from public.pedidos p
       where p.espaco_id = pedido_itens.espaco_id
         and p.id        = pedido_itens.pedido_id
         and p.status    = 'rascunho'::public.status_pedido
         and ( p.criado_por = (select auth.uid())
               or p.espaco_id in (select public.espacos_meus_como_dono()) )
    )
  );

create policy pedido_itens_update on public.pedido_itens
  for update to authenticated
  using        ( ... o mesmo predicado ... )
  with check   ( ... o mesmo predicado ... );

create policy pedido_itens_delete on public.pedido_itens
  for delete to authenticated
  using        ( ... o mesmo predicado ... );
```

⚠️ **Sem a perna `p.status = 'rascunho'` no `insert` e no `delete`, o pedido
aprovado deixa de ser imutável pela porta da filha:** acrescentar um item de
R$ 50.000 a um pedido já aprovado não muda as transações já geradas, mas faz a
tela mostrar um total que não corresponde ao dinheiro lançado — e a coluna
"quem aprovou" passa a mentir sobre o que foi aprovado. É a mesma família de
fabricação de precondição da §4.7, um nível abaixo.

⚠️ **`pedido_parcelas` NÃO tem policy de escrita para `authenticated` — nem
insert, nem update, nem delete.** Ela é escrita **só** pelas funções
`security definer`. Motivo: uma parcela editável à mão é a porta lateral para
mudar o valor de um recebível sem passar por alçada nenhuma. O `grant` da
tabela reflete isso: `grant select on public.pedido_parcelas to authenticated`
e nada mais. **Esta é a leitura que vale** — onde qualquer outro trecho sugerir
que a tabela tem policy de escrita "no mesmo molde", é este parágrafo que
governa, e é o caso 5 da §8.2 que prova.

**Bloco de grants, sempre DEPOIS de qualquer martelo** — regra do `CLAUDE.md`
(*"`revoke update on table` é desfeito pelo grant em massa da 0016"*), e o
molde literal de `0052:264-272`:

```sql
grant select, insert, update, delete on public.pedidos      to authenticated;
grant select, insert, update, delete on public.pedido_itens to authenticated;
grant select                          on public.pedido_parcelas to authenticated;
revoke all on public.pedidos         from anon;
revoke all on public.pedido_itens    from anon;
revoke all on public.pedido_parcelas from anon;
```

⚠️ **`grant select` sozinho em `pedido_parcelas` é frágil pelo motivo escrito no
`CLAUDE.md`:** uma reexecução da `0016` (`grant ... on all tables ... to
authenticated`) devolve `insert/update/delete` à tabela **sem erro nenhum**, e
aí só a **ausência de policy** protege. Como RLS está ligada e não há policy de
escrita, o deny-default segura — mas isso significa que a proteção real é a
**ausência de policy**, não o grant. Escrever isso no cabeçalho da migration.

### 4.7 Bloco F — os gatilhos de imutabilidade

Dois, e cada um fecha uma fabricação de precondição. A lição está escrita em
`0032:432-434`: *"nao basta perguntar 'existe forma cega deste verbo' -- tambem
'outro verbo consegue FABRICAR a precondicao que este verbo confere'"*.

1. **`trg_pedido_aprovado_e_imutavel`** (`before update on pedidos`): se
   `old.status <> 'rascunho'`, recusa qualquer alteração vinda do usuário, com
   `errcode = '42501'`. As policies já barram isso; o gatilho é a segunda
   camada, porque `aprovar_pedido()` roda como `definer` e **não** passa por
   policy — sem o gatilho, um bug futuro dentro de uma função `definer` mexeria
   num pedido aprovado sem nada reclamar.

   🔴 **O discriminador NÃO pode ser `pg_trigger_depth()`, e isto foi medido.**
   `0032:465-467` diz o que a função dele mede: *"1 no UPDATE que veio do
   usuario, 2 no que veio da integridade referencial"*. Lá o caminho legítimo é
   uma **ação referencial** — sempre aninhada, sempre profundidade 2. Aqui o
   caminho legítimo é `cancelar_pedido()`, uma **RPC chamada direto pelo
   PostgREST**: o `update pedidos set status = 'cancelado'` dela roda em
   profundidade **1**, sobre uma linha cujo `old.status` é `'aprovado'` — ou
   seja, **exatamente indistinguível** do usuário que o gatilho existe para
   barrar. Copiar o discriminador da `0032` aqui faria o gatilho abortar a
   própria função de cancelamento com `42501`, e o defeito só apareceria no
   passo 5 do roteiro manual (§14).

   **O discriminador é um sinalizador de transação, conjugado com a forma da
   transição** — as duas condições, pela mesma doutrina de `0032:471-483`
   (*"por que as DUAS condicoes, e nao so uma"*):

   ```sql
   -- Dentro de aprovar_pedido() e de cancelar_pedido(), imediatamente antes do
   -- update em `pedidos` e DEPOIS de todas as guardas:
   perform set_config('vendas.motor', 'on', true);   -- true = LOCAL a transacao

   -- E no gatilho:
   if old.status <> 'rascunho'::public.status_pedido
      and not (
            coalesce(current_setting('vendas.motor', true), '') = 'on'
        and old.status = 'aprovado'::public.status_pedido
        and new.status = 'cancelado'::public.status_pedido
      ) then
     raise exception U&'um pedido aprovado n\00E3o pode ser alterado'
       using errcode = '42501';
   end if;
   ```

   **Por que funciona, e por que as duas pernas.** (a) `set_config(..., true)`
   é **local à transação** e só existe dentro das duas funções desta fase; o
   PostgREST não dá ao cliente nenhum caminho para definir GUC arbitrária — ele
   expõe `select`/`insert`/`update`/`delete` e `rpc`, nunca SQL livre, e as
   GUCs que ele mesmo injeta vivem sob o prefixo `request.`. (b) Sozinha, a
   perna do sinalizador reabriria a classe inteira **para dentro** das próprias
   funções — um bug futuro em `aprovar_pedido()` que mexesse noutro pedido
   aprovado passaria batido. Por isso a segunda perna prende a **forma exata**
   da única transição legítima sobre linha não-rascunho:
   `aprovado → cancelado`, e nenhuma outra. `rascunho → aprovado` nem chega ao
   `if`, porque `old.status` é `'rascunho'`.
   **E não `current_user`, que é `postgres` nos dois casos porque a função é
   `security definer`** (`0032:468-469`).
2. **`trg_autoria_do_pedido_e_imutavel`** (`before update on pedidos`):
   `criado_por` não muda. Sem ele, quem consegue editar rascunho alheio (o dono)
   poderia reescrever a autoria — e `pedidos_update` confere alçada olhando
   `criado_por`. Mesma classe do roubo de autoria que sobreviveu a **três**
   versões da policy de `transacoes` (`docs/ROADMAP-EMPRESA.md:180`). A exceção
   da transição para nulo vinda de gatilho aninhado (`pg_trigger_depth() > 1`)
   vale igual: é a ação referencial do `on delete set null` da FK para
   `auth.users`, e sem ela `auth.admin.deleteUser` volta a estourar `42501`
   (`0032:451-463`).

## 5. O verbo novo `aprovar_desconto` — a seção que a fase inteira depende

### 5.1 O que ele é e o que ele **não** é

`aprovar_desconto` é o décimo valor de `public.permissao_cargo`. Ele governa
**uma** coisa: a aprovação de um pedido **cujo desconto é maior que zero**.

Ele **não** governa: criar pedido, editar rascunho, cancelar, ver, lançar,
apagar transação, mexer em cargo, nem qualquer outra coisa. Um verbo que governa
uma coisa é auditável; um que governa três é a origem das duas brechas de §5.4.

**Rótulo na tela** (`app/src/lib/permissoes.ts:63-74`, `ROTULO_PERMISSAO`, cujo
comentário manda descrever **o que a pessoa pode**, não o nome técnico):
**"Aprovar pedido com desconto"**. Grupo do editor de cargo: cai em
**"Gestão e equipe"** por descarte, porque `PERMISSOES_DE_LANCAMENTO` não o
inclui — e o docblock de `CamposDeCargo.tsx:46-53` diz que esse descarte é o
comportamento esperado, não um bug. **Assumido, revisar:** se o dono quiser um
terceiro grupo ("Vendas"), é uma linha em `GRUPOS_DE_PERMISSAO`
(`CamposDeCargo.tsx:64-66`) — e aí o teste de contagem de grupos muda também.

### 5.2 O que o banco checa, literalmente

Dentro de `aprovar_pedido()`, guarda 6, **depois** de o total ter sido recalculado
do servidor:

```sql
-- ALCADA. Desconto zero nao exige o VERBO -- `5.3` do mapa e "aprovacao de
-- DESCONTO", nao "aprovacao de pedido" -- mas exige AUTORIA: sem desconto,
-- quem aprova sem verbo nenhum e o proprio autor, e mais ninguem.
-- ESTE PREDICADO E LITERALMENTE O MESMO DA GUARDA 3a DE `cancelar_pedido`
-- (§5.6). Se um dos dois mudar, o outro muda junto -- e o caso 6 de §8.2
-- prova os dois com a mesma tabela de atores.
if not (
     v_espaco in (select public.espacos_meus_como_dono())
  or v_espaco in (select public.espacos_onde_posso('aprovar_desconto'::public.permissao_cargo))
  or ( v_pedido.desconto_pct = 0 and v_pedido.criado_por = (select auth.uid()) )
) then
  raise exception U&'voc\00EA n\00E3o tem al\00E7ada para aprovar este pedido'
    using errcode = '42501';
end if;

-- ALCANCE DE SETOR, a segunda perna, e ela e OBRIGATORIA. Sem ela, um gerente
-- com o verbo e escopo `setor` restrito ao setor A aprova um pedido do setor B
-- e gera receita LA DENTRO -- contornando exatamente o recorte que a trava do
-- WITH CHECK (§4.6) existe para impor na criacao. O predicado e o MESMO de
-- `pedidos_insert` e de `transacoes_insert` (0032:311), palavra por palavra.
if not (
     v_espaco in (select public.espacos_escopo_tudo())
  or v_pedido.setor_id is not distinct from (select public.meu_setor_no(v_espaco))
) then
  raise exception U&'este pedido \00E9 de outro setor'
    using errcode = '42501';
end if;
```

🔴 **A primeira perna mudou depois da auditoria de 04/09, e a mudança tem
consequência de produto.** A forma anterior era `if v_desconto_pct > 0 then ...`
— desconto zero dispensava a alçada **e não exigia autoria**, então **qualquer
membro aprovava pedido de terceiro sem desconto**. Como `cancelar_pedido` sempre
exigiu autoria no mesmo caso (§5.6), as duas funções **não eram simétricas**,
apesar de a §5.6 afirmar que eram. Escolhi **apertar a aprovação**, e não afrouxar
o cancelamento, pelas duas razões de sempre: a escolha *fail-closed* é a que erra
para o lado seguro, e aprovar **gera dinheiro** — é o lado que menos pode aceitar
um estranho. **A consequência aceita, escrita para o dono:** um membro comum
**não aprova mais o pedido sem desconto de um colega**; ou ele é o autor, ou
alguém com o verbo (ou o dono) aprova. **Dívida** (§12).

Quatro coisas na forma do predicado, e nenhuma é decorativa:

- **`espacos_onde_posso` já resolve o dono por dentro** (`0032:108-109`: o ramo
  `m.papel = 'dono'` curto-circuita). A perna explícita de dono é **redundante**
  e fica de propósito, como blindagem para quando `espacos_onde_posso` mudar — é
  a mesma doutrina do "`WITH CHECK` explícito é blindagem, não conserto"
  (`CLAUDE.md`).
- **`espacos_onde_posso` já exige `ativo`** (`0032:107`), então membro desligado
  não aprova. Não repetir a checagem aqui: duas fontes da mesma verdade divergem.
- **`v_espaco` vem da linha do pedido**, nunca de parâmetro (§4.5, guarda 2).
- **A exceção é `42501`**, o mesmo código que uma policy recusando devolve — a
  UI já traduz essa família (`mensagemDoBanco`,
  `app/src/lib/onboarding.ts:285-334`).

### 5.3 Por que o verbo é **binário**, sem teto percentual — e o risco disso

Um verbo binário significa: **quem tem `aprovar_desconto` aprova 90% de
desconto**. Isso é menos fiel à matriz de alçadas (`3.1`) do que um teto por
cargo (`cargos.desconto_maximo_pct`).

**Recusei o teto nesta fase, e o motivo é a §5.4.** Um teto seria um **quarto
eixo** na hierarquia de cargos — depois de verbo, nível e escopo. As duas brechas
já medidas neste repo nasceram **exatamente** de um eixo que existia e que uma
policy não olhava. Acrescentar um eixo na mesma fase que estreia um verbo, uma
função `definer` e a primeira escrita automática em `transacoes` é acumular
quatro riscos de primeira vez num commit só.

**A consequência aceita, escrita para o dono não descobrir depois:** na fase 1,
alçada é **sim/não**, e o controle fino é a tela mostrar **quem aprovou e com
quanto** (`aprovado_por`, `desconto_pct`) — controle **detectivo**, não
preventivo. O `5.2` (conferência da política) é o microprocesso que traz o teto,
e ele já está fora do escopo por D1. **Dívida** (§12).

### 5.4 As duas brechas que já escaparam, e como esta fase evita a terceira

Este é o precedente que o brief manda respeitar, e ele é literal.

**Brecha 1 — o gerente que roubava membro de outro setor.**
`definir_cargo_do_membro` (`0039`, **já aplicada em produção**) só checava
`pode_outorgar_cargo` sobre o **par novo** que estava sendo outorgado, e **nunca**
sobre o vínculo **atual** do alvo — ao contrário das duas irmãs no mesmo arquivo.
O cabeçalho da correção descreve o caminho inteiro
(`supabase/migrations/0041_fecha_lacuna_outorga_cargo.sql:5-22`): um gerente com
`gerir_pessoas` e escopo `setor` chamava a RPC **direto pelo PostgREST**
(`grant execute to authenticated`, independente do que a UI filtra) e realocava
qualquer membro não-dono **de outro setor** para dentro do próprio, com cargo
fraco — depois do que a autoridade dele passava a cobrir aquela pessoa de
verdade, abrindo caminho para desligar ou **remover (irreversível)** alguém que
antes estava fora do alcance.

**Brecha 2 — a policy que esqueceu o eixo de escopo.** A `0045` gateava
`cargos_insert/_update/_delete` por **três** eixos (verbo, nível estrito,
contenção de verbos) e **não dizia nada sobre `escopo`** — *"o eixo simplesmente
nao existia na tabela de suposicoes do spec"*
(`supabase/migrations/0047_escopo_na_hierarquia_de_cargos.sql:4-9`). Um gerente
de escopo `proprios` criava um cargo subordinado, trocava o rádio "O que ela vê"
para "toda a empresa", salvava — e quem ocupasse aquele cargo passava a ver
**toda transação da empresa**, dado que o gerente que editou nunca teve
(`0047:11-25`).

**As duas têm a mesma forma:** *a autorização olhou o objeto que estava sendo
escrito e não olhou o objeto de onde a autoridade vinha, ou olhou N-1 dos N
eixos.* As defesas desta fase, uma por uma:

| Vetor | Defesa nesta fase | Onde |
|---|---|---|
| Chamar a função direto pelo PostgREST, pulando a UI | A função é **a única** porta para `status = 'aprovado'`; as policies prendem `status` em `'rascunho'` nos dois lados | §4.6 |
| Escolher o espaço onde escrever | A função recebe **um** parâmetro (o id do pedido); todo `espaco_id` vem da linha lida | §4.5 guarda 2 |
| Aprovar em espaço onde não é membro / já desligado | Guarda de vínculo ativo, e `espacos_onde_posso` já filtra `ativo` (`0032:107`) | §4.5 guarda 3, §5.2 |
| Aprovar com desconto sem alçada | Guarda 6, **pelo banco** | §5.2 |
| **Fabricar a precondição:** aprovar com desconto 0 e depois aumentar o desconto | Pedido aprovado é **imutável** — policy + gatilho | §4.6, §4.7, §5.5 |
| **Fabricar a precondição:** inserir o pedido já com `status = 'aprovado'` | `WITH CHECK` de `pedidos_insert` exige `'rascunho'` | §4.6 |
| **Fabricar a precondição:** trocar `criado_por` para ganhar direito de editar rascunho alheio | Gatilho de autoria imutável | §4.7 |
| Escrever direto em `pedido_parcelas` para mudar valor de recebível | **Nenhuma policy de escrita**; RLS ligada = deny-default | §4.6 |
| Escalar o próprio verbo (dar-se `aprovar_desconto`) | Já barrado pela `0047`: `permissoes <@ verbos_do_meu_cargo` e `rank_escopo(escopo) <= rank_escopo(meu)`. **Quem tem `gerir_cargos` + `aprovar_desconto` pode conceder `aprovar_desconto` a um cargo subordinado** — isso é **delegação do que já se tem**, contenção e não escalada, e é o desenho declarado da `0047:37-42` | `0047:99-145` |

⚠️ **O item marcado em negrito na última linha é o que o dono precisa saber com
uma frase:** ao ligar `aprovar_desconto` num cargo que também tem `gerir_cargos`,
ele está ligando a capacidade de **espalhar** a alçada de desconto para baixo. É
como o sistema já funciona para todos os outros verbos; só nunca tinha havido um
verbo com consequência financeira direta. **Dívida** (§12).

### 5.5 O pedido que teve desconto aprovado e depois foi editado

A pergunta do brief, respondida como regra:

> **Um pedido aprovado é imutável. Editar exige cancelar e refazer.**

Não há "voltar para rascunho". Três razões:

1. **A reversão de status é a superfície onde a alçada é fabricada.** "Aprovo com
   0%, volto para rascunho, ponho 40%, aprovo de novo" — o segundo aprovar
   passaria pela guarda, então esse caminho específico está fechado; mas o custo
   de provar que **todos** os caminhos dessa família estão fechados cresce com
   cada transição a mais. Um grafo de estados sem ciclo é auditável por leitura.
2. **A transação já existe** e pode já ter sido baixada (§5.6). Um estado que
   "volta" enquanto o dinheiro dele já foi conciliado é duas verdades.
3. **É o que o mundo faz.** Pedido faturado não se edita: emite-se outro.

**O que a UI oferece no lugar:** no pedido aprovado, o botão é **"Cancelar
pedido"**, e no pedido cancelado, **"Duplicar em novo rascunho"** — que cria um
pedido novo, em rascunho, com os mesmos itens, ligado à mesma oportunidade, e
com **`desconto_pct` zerado** (o desconto é re-aprovado, nunca herdado). O
histórico fica: pedido #7 cancelado, pedido #8 aprovado. **Assumido, revisar** —
o dono não decidiu se quer o botão de duplicar na fase 1; sem ele a fase ainda
fecha, e o usuário redigita os itens.

## 5.6 A reversibilidade — o ponto que mais pode estragar dado real

**A regra proposta:**

> **Cancelar um pedido apaga as transações geradas por ele que ainda estão
> `efetivada = false` e que ninguém editou. Transação já efetivada — ou já
> alterada à mão — NÃO é apagada: o cancelamento é recusado com uma frase que diz
> exatamente qual parcela está no caminho.**

**A assinatura, fixada** (a versão anterior não a declarava, e dois
implementadores escolheriam retornos diferentes):

```sql
create or replace function public.cancelar_pedido(p_pedido uuid)
returns integer                    -- QUANTAS transacoes foram apagadas
language plpgsql
security definer
set search_path = ''
as $$ ... $$;
```

`returns integer`, e não `void`/`boolean`, pelo mesmo motivo que `aprovar_pedido`
devolve o número carimbado: o chamador precisa de **um fato conferível** de volta.
Aqui o fato é **quantas linhas sumiram do caixa** — é o que a UI mostra no aviso e
é o que o caso 6 de §8.2 compara. Zero é resposta legítima (pedido aprovado cujas
parcelas já tinham ficado órfãs, a borda desta mesma seção). `database.ts` e
`supabase.rpc('cancelar_pedido')` (§7.4) leem `number`.

`cancelar_pedido(p_pedido uuid)`, `security definer`, mesmas guardas 1–3 de
§4.5, **mais a guarda de status e a de alçada abaixo**, e depois:

#### Guarda 3z — o pedido tem de estar **aprovado**

```sql
if v_pedido.status <> 'aprovado'::public.status_pedido then
  raise exception U&'s\00F3 um pedido aprovado pode ser cancelado'
    using errcode = '42501';
end if;
```

**Ela faltava, e a ausência abria um caminho que o desenho proíbe:** sem esta
guarda, chamar a RPC sobre um **rascunho** marcaria o rascunho como `cancelado` —
e §4.2 diz que rascunho se **exclui** (`pedidos_delete`), não se cancela. O
estado resultante seria um pedido `cancelado` que nunca gerou dinheiro nenhum,
poluindo o histórico que `5.2` (fase 2) vai ler. Sobre um pedido **já
cancelado**, a mesma guarda torna a segunda chamada um erro em vez de um noop
silencioso — a mesma doutrina da guarda 4 de §4.5.

#### Quem pode cancelar — a guarda que faltava

🔴 **Sem esta guarda, `cancelar_pedido` é escalada de privilégio pela porta dos
fundos:** ela é `security definer`, ignora RLS, e as guardas 1–3 só checam
sessão, existência e vínculo ativo. Qualquer membro comum chamaria a RPC direto
pelo PostgREST e cancelaria um pedido aprovado pela gerência, **apagando as
transações geradas** — a mesma forma das duas brechas da §5.4 (*"a autorização
olhou o objeto que estava sendo escrito e não olhou o objeto de onde a autoridade
vinha"*).

> **A regra: cancelar exige a mesma alçada que aprovar aquele pedido exigiu.**
> Cancelamento é o inverso da aprovação, e uma inversa mais barata que a direta é
> um caminho para desfazer o que não se poderia ter feito.

Em plpgsql, guarda **3a**, depois do vínculo ativo e antes de qualquer leitura de
transação:

```sql
-- PERNA 1 -- A ALCADA. Predicado IDENTICO ao da guarda 6 de `aprovar_pedido`
-- (§5.2), palavra por palavra. E dessa identidade que a simetria desta secao
-- deixou de ser so uma afirmacao: as duas funcoes leem a MESMA condicao.
if not (
     v_espaco in (select public.espacos_meus_como_dono())
  or v_espaco in (select public.espacos_onde_posso('aprovar_desconto'::public.permissao_cargo))
  or ( v_pedido.desconto_pct = 0 and v_pedido.criado_por = (select auth.uid()) )
) then
  raise exception U&'voc\00EA n\00E3o tem al\00E7ada para cancelar este pedido'
    using errcode = '42501';
end if;

-- PERNA 2 -- O ALCANCE DE SETOR, e ela e a que FALTAVA. Tambem identica a de
-- `aprovar_pedido` e ao WITH CHECK de `pedidos_insert` (0032:311).
if not (
     v_espaco in (select public.espacos_escopo_tudo())
  or v_pedido.setor_id is not distinct from (select public.meu_setor_no(v_espaco))
) then
  raise exception U&'este pedido \00E9 de outro setor'
    using errcode = '42501';
end if;
```

🔴 **Por que a perna 2 não é zelo: sem ela, `cancelar_pedido` é a porta lateral
para apagar dinheiro de outro setor.** A função é `security definer` e **ignora
RLS**, e a perna da alçada não olha setor nenhum. Um gerente com
`aprovar_desconto` e escopo `setor` restrito ao setor A chamaria a RPC direto
pelo PostgREST sobre um pedido do **setor B** e o `delete` desta função apagaria
**transações do setor B** — contornando `transacoes_delete` (`0032`), que jamais
o deixaria apagar aquelas mesmas linhas pela tela de Lançamentos. É a forma
exata das duas brechas de §5.4: *a autorização olhou o objeto escrito e não olhou
o eixo de onde a autoridade vinha* — aqui, o eixo **escopo**, que é o mesmo que
a brecha 2 (`0047`) custou uma migration para fechar.

**A borda do pedido sem setor:** `null is not distinct from null` é verdadeiro,
então quem também não tem setor (tipicamente o autor) passa; quem tem setor X
não decide sobre pedido sem setor, e precisa de escopo `tudo`. É fail-closed e é
o **mesmo** comportamento da trava de criação (§4.6) — um eixo, uma regra, os
três lugares concordando.

As três pernas da alçada, e por que cada uma:

- **dono** — perna redundante de propósito, blindagem, exatamente como em §5.2.
- **`aprovar_desconto`** — quem tem a alçada de aprovar desconto tem a de
  desfazer qualquer pedido, com ou sem desconto. É o cargo que a D3 cria.
- **`desconto_pct = 0` e autor** — a simetria, e desde 04/09 ela é **real e não
  só afirmada**: um pedido sem desconto **pôde** ser aprovado pelo próprio autor
  sem verbo nenhum (§5.2, guarda 6, com a mesma exigência de autoria), então ele
  pode desfazer o próprio. O que ele **não** pode é tocar em pedido de terceiro,
  nem em pedido com desconto — inclusive um que ele mesmo criou e a gerência
  aprovou, porque aí a decisão que se está desfazendo é da gerência.

  ⚠️ **A auditoria de 04/09 mediu que a simetria era falsa.** A guarda 6 de
  §5.2 dispensava a alçada por `desconto_pct = 0` **sem exigir autoria**, e
  esta guarda exigia — resultado: quem podia aprovar o pedido sem desconto de um
  colega **não podia** cancelá-lo. A correção foi feita **do lado da aprovação**
  (§5.2), e agora o predicado é **o mesmo texto** nas duas funções. **Quem mexer
  em um tem de mexer no outro**, e o caso 6 de §8.2 falha se só um mudar.

⚠️ **Isto NÃO é um verbo novo.** Um `cancelar_pedido` no enum seria o quarto
risco de primeira vez da fase (§5.3); a alçada de cancelar é **derivada** da de
aprovar, e essa derivação está escrita aqui e provada nos dois sentidos pelo caso
6 da §8.2.

Depois da guarda:

1. Para cada parcela com `transacao_id` não nulo, ler a transação.
2. Se **alguma** estiver `efetivada = true` → **exceção**, nomeando a parcela
   (*"a parcela 1/2 já foi recebida; estorne-a antes de cancelar o pedido"*).
   Recusa **antes** de apagar qualquer uma — nunca cancelar pela metade.
3. Se alguma tiver `valor` ou `data` diferentes do que a parcela diz → **exceção**
   pelo mesmo motivo: alguém mexeu à mão, e a intenção dessa pessoa vence a
   automação.
4. Só então: `delete` das transações, `transacao_id = null` nas parcelas,
   `status = 'cancelado'`, `cancelado_em = now()` — e **`return` da quantidade de
   transações apagadas** (a assinatura fixada acima).

**Por que apagar, e não estornar com contra-lançamento.** Um contra-lançamento é
o certo em contabilidade (setor 13) e é o **errado** aqui: `transacoes` é a
tabela do **caixa gerencial** desta aplicação, não um livro-razão; duas linhas de
R$ 15.000 que se anulam apareceriam em toda análise de volume, na DRE
(`resultadoPorSetor` e amigos, `app/src/lib/agregacao.ts`) e na fita de caixa,
inflando receita bruta que nunca existiu. A linha que se apaga é uma **previsão
não realizada** (`efetivada = false`) — apagar previsão é o comportamento
correto, e é o que o usuário faria à mão.

**Por que a recusa é fail-closed e não "apaga o que dá".** Cancelamento parcial
deixa o pedido cancelado com metade do dinheiro ainda lançado — o pior estado
possível, porque parece resolvido. Este é o ponto onde a fase pode estragar dado
real, e a defesa é **não escrever quando há dúvida**.

⚠️ **A borda que fica aberta, dita por escrito:** alguém pode apagar a transação
diretamente pela tela de Lançamentos (tem `apagar_lancamento`, a policy permite).
Aí `pedido_parcelas.transacao_id` vira `null` pelo `on delete set null` (§4.4), e
o pedido aprovado passa a ter parcela sem recebível. **A tela mostra isso**
(§7.3) em vez de esconder — a única coisa pior que um dado inconsistente é um
dado inconsistente invisível. **Dívida** (§12).

## 6. As funções puras — `app/src/lib/vendas.ts`

Sem React, sem Supabase. Molde de `app/src/lib/comercial.ts` (91 linhas).

```ts
export const STATUS_PEDIDO = ['rascunho', 'aprovado', 'cancelado'] as const;
export type StatusPedido = (typeof STATUS_PEDIDO)[number];

/** Rótulo em português. Uma fonte só; a UI não guarda segunda lista. */
export function rotuloDoStatus(status: StatusPedido): string;

/** Só rascunho é editável. É a regra de §5.5, escrita uma vez. */
export function pedidoEditavel(status: StatusPedido): boolean;

/** Soma dos itens, em CENTAVOS inteiros. `quantidade` pode ter 3 casas. */
export function subtotalCent(
  itens: readonly { quantidade: number; valor_unitario: number }[],
): number;

/** Subtotal menos o desconto percentual, em centavos, arredondado UMA vez. */
export function totalCent(subtotalCent: number, descontoPct: number): number;

/**
 * O rateio: divide `totalCent` em `dias.length` parcelas, e devolve as datas.
 * INVARIANTE: a soma das parcelas é EXATAMENTE `totalCent` — o resto da divisão
 * vai na PRIMEIRA parcela (não na última: quem paga a entrada absorve o
 * centavo, e é a que o usuário confere primeiro).
 */
export function ratearParcelas(
  totalCent: number,
  dias: readonly number[],
  dataBase: string,          // 'AAAA-MM-DD' -- SEMPRE explicita, nunca `new Date()`
                             // por dentro: no banco e o `current_date` DA
                             // APROVACAO (§4.5, guarda 8); na previa da tela e o
                             // hoje do navegador, rotulado "se aprovar hoje"
): { numero: number; dias: number; vencimento: string; valorCent: number }[];

/** '30/60' → [30, 60]. '' → [0]. Recusa negativo, texto e repetido. */
export function interpretarCondicao(texto: string): number[] | null;
```

- **`ratearParcelas` é a função mais importante da fase.** Um total de R$ 100,00
  em três parcelas é 33,34 + 33,33 + 33,33 — e a soma **tem** de fechar em
  10000 centavos. Um erro de um centavo aqui vira uma transação errada no banco
  de produção, todo dia.
- **`interpretarCondicao` existe para o campo ser texto na tela** ("30/60", que é
  o vocabulário de `5.4` condição comercial e prazo) e virar dado estruturado
  antes de qualquer coisa. Devolve `null` em entrada inválida — a tela mostra
  erro inline, nada chega ao banco.
- **A regra do rateio está escrita DUAS VEZES:** aqui em TS (para a tela mostrar
  a prévia antes de aprovar) e em plpgsql dentro de `aprovar_pedido()` (porque o
  servidor não confia no cliente). **Isso é duplicação deliberada e perigosa** —
  §8.4 diz como ela é presa por teste.

## 7. UI

### 7.1 Onde Vendas mora — a 11ª aba

- **`app/src/features/empresa/itensDeNavegacao.ts:64-76`** — item novo **ao FIM do
  grupo `operacao`**, logo depois de `Comercial` (`:70`). Ao fim e não
  intercalado, pelo motivo que o próprio docblock registra (`:59-62`): nenhum item
  existente muda de posição. Ícone `ShoppingCart` do lucide. **Sem
  `emDesenvolvimento`**: a aba nasce funcional.
- **`app/src/routes/paths.ts`** — `empresaVendas: '/empresa/vendas'` (junto dos
  irmãos, molde de `empresaComercial` em `:101-106`) e
  `previewEmpresaVendas: '/__preview/empresa-vendas'` (molde de `:147-148`).
- **`app/src/features/empresa/lazy.ts`** — `VendasPage` com `lazy()` próprio,
  fora do barril estático.
- **`app/src/routes/router.tsx`** — rota real sob `RequerModoEmpresa` ao lado de
  `{ path: paths.empresaComercial, element: <ComercialPage /> }` (`:607`), e rota
  de preview no molde de `:522-541`, **com o `ContextoEspacoAtivo.Provider` e
  `espacoId: 'usuario-mock'`** — sem ele a página fica com `espacoId: null` e
  nunca consulta nada.

**Assumido, revisar (§13):** aba nova em vez de sub-aba dentro de Comercial. A
favor da aba: o mapa separa os setores, a nav já é uma aba por setor, e o
vocabulário dos rótulos vem do mapa (regra 4 do `CLAUDE.md`). Contra: **é a 11ª
aba**, e a barra lateral cresce.

### 7.2 A costura com Comercial — um botão, não um gatilho

Na linha de uma oportunidade de estágio `ganho`, em
`app/src/features/empresa/components/OportunidadesDoEspaco.tsx`, entra a ação
**"Gerar pedido"**, que navega para `/empresa/vendas?novo=<oportunidade_id>` e
abre o diálogo de pedido já com cliente e oportunidade preenchidos.

**Botão, e não gatilho de banco**, pelo mesmo raciocínio que a spec do Comercial
escreveu para "criar projeto a partir da oportunidade"
(`2026-09-03-comercial-fase1-design.md:879-882`): *"automático levanta: o que
acontece se o dono apaga o projeto? se a oportunidade volta de `ganho` para
`proposta`?"*. Aqui a pergunta é pior, porque o automático escreveria em
`transacoes`.

⚠️ **A oportunidade continua editável depois de gerar o pedido.** Ela pode voltar
de `ganho` para `proposta` com um pedido aprovado pendurado — o banco permite, e
`fk_pedido_oportunidade` só impede apagar, não impede mudar de estágio.
**Dívida** (§12); a alternativa (gatilho travando o estágio) reintroduz o
acoplamento que o botão existe para evitar.

### 7.3 `VendasPage` — sub-aba única na fase 1

Molde exato de `ComercialPage.tsx:31-56` (`ABAS` + `ehAbaId` + `?aba=` com
`{ replace: true }` + `role="tablist"` + painéis `role="tabpanel"` com só o ativo
montado), com **uma** aba: `Pedidos`. A estrutura entra agora, com uma aba só,
porque `5.6` comissão é a segunda, e reformar a página depois custa mais que
nascer com o mecanismo.

**Rótulo de rastreabilidade** (`RotuloDeMicroprocesso`,
`app/src/features/empresa/components/RotuloDeMicroprocesso.tsx:20`):
`codigo="5.1 · 5.3 · 5.4"` `texto="pedido de venda"`. ⚠️ A cor é
`text-text-muted` e **não muda**: `contraste-tokens.spec.ts` mede este componente
sobre `bg-base` exigindo 4,5:1 (`RotuloDeMicroprocesso.tsx:16-18`).

**`PedidosDoEspaco.tsx`** — casco reusado de `OportunidadesDoEspaco.tsx`:
`GlassCard padding="none"` + `overflow-x-auto`, `<table className="w-full
min-w-[720px]">` com `<caption className="sr-only">`, `<tfoot>` separado por
hairline.

| Coluna | Conteúdo |
|---|---|
| Nº | `numero`, ou **"rascunho"** quando nulo |
| Cliente | `nome` do cliente (join do PostgREST, molde de `oportunidades.ts:59`) |
| Itens | quantidade de itens |
| Total | `formatBRL(total)`, `font-dado`/`num`, à direita |
| Desconto | `desconto_pct`, e **quem aprovou** — a coluna que faz o controle detectivo de §5.3 existir. **O nome vem de `useMembros`**, ver abaixo |
| Condição | `condicao_dias.join('/')` → "30/60" — **do próprio pedido** (§4.3), e não das parcelas: rascunho não tem parcela, e a coluna precisa dizer alguma coisa antes da aprovação |
| Status | `rotuloDoStatus`, com **peso tipográfico e ordem, não cor** — dívida 53 (`docs/ROADMAP-EMPRESA.md:2306`) segue aberta: a paleta categórica de setor já colide com a semântica de dinheiro |

**Rodapé (`<tfoot>`):** *"N pedidos aprovados, R$ X"* — só os aprovados, porque
rascunho não é venda.

**De onde sai o nome de quem aprovou.** `aprovado_por` é um UUID, e **não há join
que o resolva**: a RLS de `perfis` é por linha e não deixa ler a linha do colega
(`CLAUDE.md`; `OportunidadesDoEspaco.tsx:47-48` registra o mesmo achado para o
responsável da oportunidade). O nome vem do **mesmo caminho que o Comercial já
usa**: a RPC `security definer` `membros_do_espaco`, pelo hook `useMembros`, e a
tela casa `aprovado_por` com o id do membro em memória. Sem cair para o UUID cru
quando o membro não está na lista (alguém que saiu da empresa): o rótulo vira
**"membro removido"**. Um hash em tela é pior que uma frase honesta.

**Na ficha do pedido, uma linha por parcela**, com o vencimento, o valor e o
estado do recebível — **cinco** estados, e cada um tem origem de dado escrita.
⚠️ **A ordem de avaliação é a da tabela, de cima para baixo**, e a primeira linha
existe por causa disso: num pedido **cancelado**, toda parcela tem
`transacao_id is null` (§5.6, passo 4), e sem uma regra própria a tela diria
**"recebível removido"** — anunciando um incidente para o estado normal de um
cancelamento:

| Estado | Como a tela sabe |
|---|---|
| **recebível cancelado** | o **pedido** está `cancelado` — vale para **todas** as parcelas dele, e é a **primeira** pergunta que a tela faz |
| **pendente** | `transacao.efetivada === false` |
| **recebido** | `transacao.efetivada === true` |
| **recebível removido** | `transacao_id is null` num pedido **aprovado** (a borda de §5.6) |
| **lançamento fora do seu alcance** | `transacao_id` não é nulo **e** o objeto aninhado veio `null` |

⚠️ **`efetivada` mora em `transacoes`, não em `pedido_parcelas`** — sem o embed,
a ficha não consegue distinguir "pendente" de "recebido", e a promessa acima é
vazia. `listarPedidos` (§7.4) traz o aninhado de terceiro nível
`parcelas:pedido_parcelas(*, transacao:transacoes(id, efetivada, data, valor))`.

⚠️ **E o estado "fora do seu alcance" existe porque o embed pode voltar `null`
legitimamente:**
`transacoes_select` (`0032:271-417`) recorta por escopo, então um funcionário de
escopo `proprios` **vê o pedido e não vê o lançamento dele**. Colapsar esse caso
em "recebível removido" seria a tela **inventando um incidente** para uma pessoa
que só não tem alcance. Os dois se distinguem por `transacao_id`, que a parcela
sempre entrega. Este e o "recebível removido" são os estados que a tela existe
para não esconder.

**Estados**, na disciplina de `ProjetosDoEspaco.tsx:122-145`: `isPending` →
skeleton `role="status" aria-live="polite"`; `isError` **com lista vazia** →
`role="alert"` com **duas frases distintas** (tabela ausente × rede); vazio →
frase. Refetch que falha **não** apaga uma lista já carregada.

**Gating por papel/verbo:** o botão "Aprovar" só aparece quando a pessoa pode —
`vinculo.permissoes` inclui `aprovar_desconto`, ou é dono, ou **o desconto é zero
E o pedido é dela** (`criado_por === usuário atual`) — e **enquanto o vínculo não
resolveu, ninguém recebe a ação**
(`const podeAprovar = !vinculoPending && ...`, molde `ProjetosDoEspaco.tsx:46-49`).
⚠️ **Isso é conveniência, não segurança.** Quem decide é o banco
(`app/src/lib/services/hierarquia.ts:9-15`: *"um `if` daqui duplicaria a regra num
lugar que o atacante controla"*). A prova disso é o teste de §8.2, não a tela.

### 7.4 Diálogos e dados

- **`AddPedidoDialog.tsx`** — molde de `AddOportunidadeDialog.tsx`: `Dialog` +
  `Input` + `InputMoeda` + `useId` no form + o `useEffect` que sincroniza ao abrir
  + objeto `Erros` inline. Campos: Cliente (travado quando vem da oportunidade),
  Conta de recebimento (`<select>`), Condição ("30/60", validada por
  `interpretarCondicao`, gravada em `condicao_dias` — §4.3), Desconto (%),
  **Setor da venda** (`<select>` dos setores do espaço, **pré-selecionado com o
  setor do próprio autor** — D5; é a sugestão que faz a borda do setor nulo ser
  rara, §4.5. Molde do seletor de setor que `AddLancamentoDialog` já usa. ⚠️ Quem
  **não** tem escopo `tudo` só consegue gravar o próprio setor: a policy recusa o
  resto (§4.6), então para essa pessoa o campo é **exibido travado**, não uma
  escolha que o banco vai negar depois), Observações, e a **lista de itens** (descrição, quantidade, valor unitário, com
  adicionar/remover linha).
  **Prévia ao vivo do rateio** abaixo dos itens — é o elemento memorável da fase:
  o usuário vê as duas parcelas com data e valor **antes** de aprovar.
  ⚠️ A prévia é rotulada **"se aprovar hoje"**: a data-base real é o
  `current_date` da aprovação (§4.5, guarda 8), e um rascunho aprovado semana que
  vem terá outras datas. Rotular é mais barato — e mais honesto — que fingir que
  a prévia é promessa.
- **Excluir e aprovar nunca são diretos no clique** — os dois abrem
  `ConfirmDialog` (molde `ProjetosDoEspaco.tsx:58-60,286-293`). Aprovar é
  irreversível na prática (gera dinheiro); merece a confirmação mais que apagar.
- **`app/src/lib/services/pedidos.ts`** — `Pedido`/`EntradaDePedido`,
  `listarPedidos(espacoId)` com `.order('criado_em', { ascending: false })` e
  `select` aninhado (`cliente:clientes(nome)`, `itens:pedido_itens(*)`,
  **`parcelas:pedido_parcelas(*, transacao:transacoes(id, efetivada, data, valor))`**
  — o terceiro nível é o que faz os cinco estados da ficha existirem, §7.3),
  `criarPedido`, `atualizarPedido` (spread condicional), `apagarPedido`,
  **`duplicarPedido`**, e **`aprovarPedido`/`cancelarPedido` via
  `supabase.rpc(...)`**. **Nenhuma checagem de permissão do lado do app.**
- 🔴 **Como os itens são persistidos — fixado, porque a versão anterior deixava
  em aberto e dois implementadores fariam duas coisas incompatíveis.**
  **Os itens NÃO viajam dentro de `EntradaDePedido`.** Eles têm chamada própria,
  no mesmo serviço, e as assinaturas são estas:

  ```ts
  export type EntradaDeItem = { descricao: string; quantidade: number;
                                valor_unitario: number; ordem: number };

  criarPedido(entrada: EntradaDePedido, itens: readonly EntradaDeItem[]): Promise<Pedido>
  atualizarPedido(id: string, alteracao: AlteracaoDePedido,
                  itens?: readonly EntradaDeItem[]): Promise<Pedido>
  ```

  - **`criarPedido`** insere a linha de `pedidos`, lê o `id` de volta e então
    insere os itens em **um** `insert` de lista, com `espaco_id` e `pedido_id`
    preenchidos por ele. **Não é atômico** — as policies de `pedido_itens`
    (§4.6) só autorizam item de rascunho do próprio autor, e o pedido tem de
    existir antes. Se o segundo insert falhar, sobra um rascunho sem item, que a
    tela mostra com "0 itens" e o usuário apaga. Mesma honestidade já escrita
    para `duplicarPedido`.
  - **`atualizarPedido` com `itens` OMITIDO não toca em item nenhum** — é o
    mesmo contrato do spread condicional dos campos: omitir não é zerar.
  - **`atualizarPedido` com `itens` PRESENTE substitui a lista inteira**:
    `delete` de todos os itens daquele pedido e `insert` da lista nova. Recusei
    o *diff* por id porque ele triplica o código do serviço para economizar duas
    instruções num rascunho de dez linhas, e porque o item não tem identidade
    para o usuário — a `ordem` é posicional.
  - **A porta única continua sendo `lib/`**: quem grava `pedido_itens` é este
    arquivo, e mais ninguém.
- **Como o diálogo envia** (§7.4, `AddPedidoDialog`): o formulário tem **um só**
  submit. Ele monta `EntradaDePedido` **e** o array de `EntradaDeItem` a partir
  do mesmo estado local e chama `useCriarPedido` (ou `useAtualizarPedido`)
  **uma vez**, passando os dois. **Não há mutação separada de item, nem botão
  "salvar item"** — adicionar e remover linha mexem em estado local até o
  submit. Os hooks de §7.4 recebem `{ entrada, itens }` num objeto só, porque
  `criarHooksCrud` passa **um** argumento à função do serviço.
- **`duplicarPedido(pedido)`** cumpre a promessa da §5.5, e é **do lado do
  cliente**, sem função nova no banco: lê o pedido e os itens que a lista já tem
  em memória, chama `criarPedido` com a mesma oportunidade, o mesmo cliente, a
  mesma conta, a mesma `condicao_dias` e **`desconto_pct = 0`**, depois insere os
  itens. As policies de §4.6 já autorizam exatamente isso — é um rascunho novo,
  do próprio autor. **Não é atômico:** se o insert dos itens falhar, sobra um
  rascunho vazio, que o usuário apaga. Trocar isso por uma função `security
  definer` seria uma sexta função dessas na fase mais perigosa do projeto, para
  economizar um estado que o usuário resolve com um clique.
- ⚠️ **`aprovarPedido` retenta UMA vez em `23505`.** A numeração é carimbada sob
  o `unique` parcial (§4.3) e duas aprovações simultâneas no mesmo espaço colidem;
  sem a retentativa, o segundo usuário vê um erro de restrição cru e clica de
  novo à mão. Uma retentativa, não um laço: se a segunda também colide, o erro
  sobe para a tela — laço de retentativa em cima de função que escreve dinheiro é
  como se transformam duas linhas em quatro. ⚠️ O `23505` de
  `uq_pedidos_oportunidade_viva` (§4.3) **não** se retenta: ali a colisão é
  legítima ("essa oportunidade já tem pedido"), e a mensagem é essa. Os dois se
  distinguem pelo nome da constraint em `error.details`.
- **Hooks com `criarHooksCrud(servico, { avisos })`**
  (`app/src/lib/hooks/crud.ts:97-165`) para o CRUD de rascunho.
  ⚠️ **Aprovar e cancelar NÃO passam por `criarHooksCrud`**: elas não são CRUD de
  uma linha e **não podem ter update otimista** — mostrar "aprovado" e reverter
  depois que o banco recusou por alçada seria mentir sobre autorização. São
  `useMutation` próprios, sem otimismo, invalidando `[...CHAVE_PEDIDOS, espacoId]`
  **e** a chave de transações no `onSuccess` (o saldo mudou).
- **`montarOtimista` próprio, não `baseOtimistaEspaco`** — o helper
  (`crud.ts:51-59`) preenche `atualizado_em`, que estas tabelas não têm (§4.3).
- **`CHAVE_PEDIDOS` local ao hook**, fora de `app/src/lib/query-keys.ts` — mesma
  decisão de `CHAVE_SETORES` (`useHierarquia.ts:32`) e das chaves de Comercial.
- **`app/src/types/database.ts`** ganha `pedidos`, `pedido_itens` e
  `pedido_parcelas` com `Row`/`Insert`/`Update`. ⚠️ **Escrito à mão**, como
  `LinhaOportunidade` — é a dívida 93 (`docs/ROADMAP-EMPRESA.md:721`) se
  repetindo com três tabelas a mais. Registrada de novo, não consertada.

## 8. Verificação

Política vigente (`CLAUDE.md`, `docs/HARNESS.md`, memória
`feedback-testes-de-fumaca-volt`): **unit nas puras + um teste de migração enxuto
+ UM smoke de browser por fase.** Nada de simular ponteiro, arrasto ou hover.

⚠️ **Regra dura em todo `expect` negativo: âncora positiva na mesma prova**
(cinco verdes falsos numa noite, 29/08). "Foi recusado" só vale acompanhado de
"e quem devia conseguir, conseguiu".

### 8.1 Unit das puras — `app/tests/vendas.spec.ts`

- **`subtotalCent`**: três itens com centavos que quebram em float
  (0,07 × 3) somam exato; quantidade fracionária (1,5 × R$ 200,00 = R$ 300,00).
- **`totalCent`**: 10% sobre R$ 333,33 arredonda **uma vez**; desconto 0 devolve
  o subtotal idêntico (âncora positiva); desconto 100 devolve 0.
- 🔴 **`ratearParcelas` — o invariante da fase:** para uma tabela de casos
  (R$ 100,00 em 3; R$ 0,01 em 2; R$ 1.234,57 em 7; R$ 30.000,00 em 2), a **soma
  das parcelas é exatamente o total** e o resto está na **primeira**. Mais: as
  datas batem com `dataBase + dias` (30 e 60 → duas datas certas, o caso literal
  da D4).
- **`interpretarCondicao`**: `'30/60'` → `[30, 60]`; `''` → `[0]`; `'-5'`,
  `'abc'`, `'30/30'` → `null` **e** `'30/60/90'` continua válido na mesma prova.
- **`pedidoEditavel`**: `rascunho` → `true`; `aprovado` e `cancelado` → `false`
  **e** `rascunho` continua `true` na mesma prova.
- **`rotuloDoStatus`**: os três devolvem rótulo não vazio e distinto.

### 8.2 Migração em PGlite — `app/tests/migration-0054.spec.ts`

Molde de `app/tests/migration-0052.spec.ts` (214 linhas), com
`bancoComMigrationsReais`, `criarUsuario`, `comoUsuario`, `erroDe` de
`app/tests/helpers/pglite-rls.ts`, tudo sob o papel `authenticated` — a policy é o
único lugar desta fase onde um erro **não** aparece na tela.

O cenário base precisa de um espaço com **dono, um vendedor com cargo SEM o
verbo, e um gerente com cargo COM o verbo** — é mais montagem que a `0052` pedia,
e é o preço de D3.

**Sete casos**, e o teto é este. ⚠️ Continuam **sete** depois da auditoria de
04/09: as correções entraram **dentro** dos casos que já existiam (1, 2, 3 e 6),
e nenhum caso novo foi aberto — o teto de teste desta fase não se mexe.

1. **Rascunho e leitura.** O vendedor cria pedido + itens; o dono e o gerente
   **leem**; o vendedor **não** edita o rascunho do gerente (`42501`) **e** edita
   o próprio na mesma prova.
   🔴 **Mais a trava de setor no UPDATE, que não tinha caso nenhum** (§4.6,
   `WITH CHECK` de `pedidos_update`): o **vendedor**, de escopo `setor`, faz
   `update pedidos set setor_id = <o outro setor>` no **próprio rascunho** →
   **`42501`** (ou zero linhas), **e** o mesmo `update` pondo de volta o setor
   **dele** passa, na mesma prova (âncora positiva). Sem este par, quem esquecer
   a perna de setor no `WITH CHECK` do update passa **inteiro verde** e a porta
   lateral de mover a venda de setor **por edição** fica aberta em produção — a
   trava do insert sozinha não a fecha.
2. 🔴 **A alçada, nos dois sentidos — o caso que D3 existe para provar.**
   Mesmo pedido, `desconto_pct = 10`:
   - o **vendedor** chama `aprovar_pedido` → **`42501`**, e o pedido continua
     `rascunho` **e zero linhas novas em `transacoes`** (a recusa não pode ter
     efeito colateral);
   - o **gerente com o verbo** chama a mesma função no mesmo pedido → **sucede**
     (âncora positiva), status `aprovado`, `aprovado_por` = ele;
   - o **vendedor** aprova um pedido com `desconto_pct = 0` **que ele mesmo
     criou** → **sucede** (a segunda âncora: o verbo governa desconto, não
     pedido);
   - 🔴 **e a autoria, que a auditoria de 04/09 acrescentou:** o **vendedor**
     tenta aprovar um pedido com `desconto_pct = 0` **do gerente** →
     **`42501`**, e o pedido continua `rascunho`. É a metade que faltava para a
     simetria com `cancelar_pedido` ser verdade (§5.2, §5.6); sem ela, quem
     afrouxar a guarda 6 de volta passa verde.
3. 🔴 **As parcelas, o caso literal da D4.** Pedido de R$ 30.000,00, condição
   30/60: exatamente **duas** linhas em `transacoes`, `tipo = 'entrada'`,
   `efetivada = false`, `conta_id` = a do pedido, `data` = base+30 e base+60, e a
   **soma dos valores = 30.000,00**. Mais o caso do resto: R$ 100,00 em 3 fecha em
   100,00. **E o `setor_id` das duas linhas é o de `pedidos.setor_id` (D5)** — a
   invariante provada **nos dois sentidos**, no mesmo caso, sem caso novo:
   - **positivo:** o **dono** (escopo `tudo`) grava um pedido com `setor_id`
     **diferente do dele**; a transação nasce **naquele** setor, e o **gerente
     daquele setor lê** a linha em `transacoes` (a prova de que o recorte
     funciona a favor, não só contra);
   - **negativo, e ele vai PELA API, não pela tela:** o **vendedor**, de escopo
     `setor`, tenta gravar um pedido com `setor_id` de **outro** setor direto
     pelo `insert` — **recusado pelo banco** (`42501`, a trava de §4.6); **e o
     mesmo insert com o setor DELE passa**, na mesma prova (âncora positiva);
   - 🔴 **a borda do setor nulo, e ela é a prova da guarda 9a** (§4.5): pedido
     do **dono** (que não tem setor) **sem setor escolhido**, aprovado **por um
     usuário QUE TEM setor** — as duas transações nascem com `setor_id`
     **nulo**. ⚠️ **O aprovador com setor não é detalhe, é a prova inteira:**
     aprovando com um usuário sem setor, `trg_preencher_setor` produziria nulo
     sozinho e o teste passaria mesmo sem a guarda 9a — verde falso do molde de
     29/08. Com aprovador **com** setor, quem esquecer a 9a vê a transação nascer
     **no setor do aprovador** e o caso fica vermelho. **E a âncora positiva na
     mesma prova:** o mesmo aprovador, num pedido **com** setor escolhido, gera
     transação **naquele** setor — não no dele.
   - 🔴 **a invariante de espaço que substitui a FK composta** (§4.4): para toda
     parcela gravada, `transacoes.espaco_id = pedido_parcelas.espaco_id`. É
     **uma** asserção dentro deste caso, e é o que segura a integridade que a
     chave estrangeira simples não segura.
4. 🔴 **Imutabilidade do aprovado.** `update pedidos set desconto_pct = 40 where
   status = 'aprovado'` → **0 linhas ou `42501`** — **e** o mesmo update num
   rascunho **sucede** (âncora). Idem para `criado_por`. Idem para o insert direto
   com `status = 'aprovado'`, que o `WITH CHECK` recusa **e** o mesmo insert com
   `'rascunho'` passa. **Mais o `delete` direto** — `delete from pedidos where
   status = 'aprovado'` → **0 linhas**, **e** o `delete` do rascunho do próprio
   autor **apaga 1** (âncora). Sem este par, uma `pedidos_delete` escrita sem a
   perna `status = 'rascunho'` passa verde e a exclusão de pedido aprovado fica
   aberta pela API. **E o `insert` direto em `pedido_itens` de pedido aprovado**
   → `42501`, **e** o mesmo insert no rascunho passa (a perna que a §4.6
   acrescentou).
5. 🔴 **Escrita direta em `pedido_parcelas` é recusada** para qualquer um dos três
   (`42501`) — **e** o `select` na mesma tabela funciona para os três (âncora: a
   tabela existe e é legível, o teste não está passando por engano).
6. 🔴 **Cancelamento — seis provas no mesmo caso.**
   - 🔴 **O alcance de setor** (perna 2 da guarda 3a, §5.6): o **gerente com o
     verbo**, de escopo `setor`, tenta cancelar um pedido **de outro setor** →
     **`42501`**, e as transações daquele setor **continuam todas lá**; **e o
     mesmo gerente cancela um pedido do setor DELE** → sucede, na mesma prova
     (âncora positiva). Sem este par, um gerente restrito ao setor A apaga o
     financeiro do setor B pela RPC, contornando `transacoes_delete`.
   - 🔴 **O status** (guarda 3z, §5.6): `cancelar_pedido` sobre um **rascunho**
     → **`42501`**, e o pedido **continua `rascunho`** (não vira `cancelado`);
     **e** o mesmo chamador cancela um pedido **aprovado** que ele pode → sucede
     (âncora). E a segunda chamada sobre o **já cancelado** → **`42501`**, não
     um noop silencioso.
   - **A alçada, nos dois sentidos** (a guarda 3a de §5.6): o **vendedor sem o
     verbo** chama `cancelar_pedido` no pedido de 10% que o gerente aprovou →
     **`42501`**, o status continua `aprovado` **e as duas transações continuam
     lá** (a recusa não pode ter efeito colateral); o **gerente com o verbo**
     cancela o **mesmo** pedido → **sucede** (âncora positiva); e o **vendedor**
     cancela um pedido **de desconto 0 que ele mesmo criou e aprovou** →
     **sucede** (segunda âncora: a alçada de cancelar é a de aprovar aquele
     pedido, §5.6).
   - **O caminho feliz:** com as duas parcelas pendentes, `cancelar_pedido` apaga
     as **duas** transações, o status vira `cancelado` — **e a função devolve
     `2`**, o inteiro da assinatura fixada em §5.6.
   - **A parcela já recebida:** num pedido com **uma parcela `efetivada = true`**,
     `cancelar_pedido` **levanta exceção** e **nenhuma** das transações some (a
     recusa é atômica, não parcial).
   - 🔴 **A transação editada à mão** — a prova que faltava para a regra 3 de
     §5.6 existir: num pedido aprovado, `update transacoes set valor = valor + 1`
     numa das duas (ainda `efetivada = false`), então `cancelar_pedido` →
     **exceção nomeando a parcela**, e **as duas transações continuam lá**. Sem
     este caso, quem esquecer de implementar a comparação de `valor`/`data` passa
     verde e a automação apaga silenciosamente o que uma pessoa tinha corrigido
     à mão.
7. 🔴 **A premissa D2, pelo banco** (guarda 6a de §4.5). Pedido montado sobre uma
   oportunidade de estágio `proposta` → `aprovar_pedido` devolve **`42501`** e
   **zero linhas novas em `transacoes`**; mover a oportunidade para `ganho` e
   chamar de novo → **sucede** (âncora positiva, a mesma linha). E, com a
   oportunidade `ganho`, um pedido cujo `cliente_id` aponta para **outro** cliente
   → **`42501`** também. Mais a **condição inválida**: `update pedidos set
   condicao_dias = array[30,30]` num rascunho passa pelo `check` e é a
   guarda 8a que recusa na aprovação (`22023`), **e** `array[30,60]` aprova
   (âncora); já `array[-5]` é recusado pelo próprio `check` (**`23514`**) — os
   dois códigos são diferentes de propósito, e o teste prende os dois.

⚠️ **Os casos 2, 4, 5, 6 e 7 DEVEM nascer vermelhos** — escrever a asserção antes da
guarda existir. É a regra 1 do `docs/HARNESS.md:144`: *"Teste escrito depois do
conserto não prova nada sobre o conserto"*, e o vermelho pré-guarda vai **colado
literalmente** no relatório da fase.

**O que este arquivo NÃO prova, de propósito** (dívida 69,
`docs/ROADMAP-EMPRESA.md:2418`, corte do dono em 03/09, mantido aqui):
isolamento entre espaços, cascade de `espacos` e os arquivos de rollback. Escrito
no docblock para ninguém supor cobertura que não existe — foi exatamente o erro
que o docblock da `migration-0051.spec.ts` cometeu.

### 8.3 O teste do enum de permissão — o que o verbo novo quebra

`app/tests/permissoes.spec.ts` lê `permissao_cargo` **direto das migrations**
(`:47-60`: a versão anterior comparava com uma lista hardcoded e só provava que a
lista batia consigo mesma). Com `aprovar_desconto`, três coisas acontecem, e as
três são esperadas:

1. **`PERMISSOES` em `app/src/lib/permissoes.ts:39-50` precisa do décimo valor**,
   ou o teste que compara enum×lista fica vermelho. **Isso é a rede funcionando.**
2. **`ROTULO_PERMISSAO` (`:63-74`) precisa da entrada** — `Record<Permissao,
   string>` não compila sem ela. TypeScript pega antes do teste.
3. **`todo verbo tem ponto de aplicacao — ou uma excecao declarada`**
   (`permissoes.spec.ts:246-257`) varre `supabase/migrations/`,
   `supabase/functions/` e `app/src/lib/` procurando o verbo. `aprovar_desconto` é
   citado dentro de `aprovar_pedido()` na `0054` → **passa sem entrar em
   `MOTOR_PENDENTE`**, que está hoje **vazia** (`:223-242`) e **deve continuar**.
   Reabri-la aqui seria regressão de processo.

### 8.4 A duplicação do rateio, presa por teste

A regra do rateio vive em dois lugares (§6). A defesa é **um caso de PGlite que
compara os dois**: o teste calcula `ratearParcelas` em TypeScript e confere
**valor a valor** contra as linhas que `aprovar_pedido()` gravou, para a mesma
tabela de casos da §8.1. Se as duas implementações divergirem em um centavo, o
teste fica vermelho.

Sem isso, a duplicação é exatamente o tipo de coisa que passa verde por meses e
aparece como "o sistema errou um centavo" numa conversa com contador.

### 8.5 UM smoke de browser — `app/tests/visual-empresa/vendas.spec.ts`

Rede mockada no molde de `metas-de-receita.spec.ts:67-80` (`page.clock.setFixedTime`
+ `page.route` por endpoint), acrescentando `**/rest/v1/pedidos*`,
`**/rest/v1/pedido_itens*` e `**/rest/v1/pedido_parcelas*`. `goto` em
`/__preview/empresa-vendas`. **Nenhum clique de aprovação** — aprovar chama RPC, e
a política de smoke não cobre erro nem mutação.

Asserções:

1. a aba monta e a tabela de pedidos aparece;
2. o pedido mockado aparece com o **número** e o **total** exatos;
3. as **duas parcelas** aparecem com as datas certas — a prova visual da D4;
4. o pedido `rascunho` mostra **"rascunho"** na coluna Nº e o aprovado mostra o
   número (âncora positiva do mesmo teste);
5. 🔴 **a costura com Comercial, que não tinha prova nenhuma** (§7.2): `goto` em
   `/__preview/empresa-vendas?novo=<id da oportunidade mockada>` e **o diálogo
   abre já preenchido**, com cliente e oportunidade **travados** — **e** o mesmo
   `goto` **sem** `?novo=` **não** abre diálogo nenhum (âncora positiva na mesma
   prova). É leitura de URL e render, **sem clique de mutação**: cabe na política
   de fumaça vigente e **não abre suíte nova**.

**E a outra ponta da costura vai para o smoke que já existe**, não para um
arquivo novo: `app/tests/visual-empresa/comercial.spec.ts` ganha **uma**
asserção — na linha de uma oportunidade `ganho`, a ação **"Gerar pedido"**
aparece e aponta para `/empresa/vendas?novo=<id>`; na linha de uma oportunidade
que **não** está em `ganho`, ela **não** aparece (âncora positiva na mesma
prova). Estender um smoke existente com uma asserção é o que a política permite;
um segundo arquivo de browser para a fase, não.

⚠️ **A dívida 87** (`docs/ROADMAP-EMPRESA.md:715`) registra que `__preview` nunca
casa `pathname.startsWith(item.para)`, então a topbar **não** é prova de nada aqui
— não repetir a asserção que a fase Comercial teve de mover.

### 8.6 O ajuste mecânico obrigatório — as asserções de contagem

Medido por grep, não presumido. **Uma 11ª aba e um 10º verbo quebram 17
asserções em 11 arquivos**, e isso é **tarefa nomeada do plano**, não surpresa no
fecho (é o item C6 que a fase Comercial aprendeu a escrever).

**Nav — 10 → 11** (e 9 → 10 onde a Hierarquia está fora):

| Arquivo | Linhas | Hoje |
|---|---|---|
| `app/tests/visual/empresa-shell.spec.ts` | `:46`, `:47` | `toHaveCount(10)` + `for (i < 10)` |
| `app/tests/visual-empresa/nav-retratil.spec.ts` | `:40`, `:61`, `:180`, `:252` | 4× `10` |
| `app/tests/visual-empresa/nav-gaveta.spec.ts` | `:164`, `:275` | 2× `10` |
| `app/tests/visual-empresa/nav-por-permissao.spec.ts` | `:71`, `:103` | `9` (sem Hierarquia) e `10` |
| `app/tests/visual-empresa/paleta.spec.ts` | `:183`, `:198`, `:220`, `:227` | `9`, `9`, `10`, `10` |
| `app/tests/visual-empresa/cadastro-pendente.spec.ts` | `:171`, `:281` | 2× `10` |
| `app/tests/visual-empresa/espaco-ativo-admin.spec.ts` | `:243`, `:265` | 2× `10` |
| `app/tests/visual-empresa/primeira-pessoa.spec.ts` | `:234`, `:251`, `:263` | 3× `10` |
| `app/tests/visual-empresa/topbar-durante-resolucao-nav.spec.ts` | `:98` | `10` |

⚠️ **O 9 e o 10 têm significados diferentes** e **não** se ajustam com
find-and-replace: `nav-por-permissao.spec.ts:71` e `paleta.spec.ts:183,198` medem
a nav **sem** Hierarquia (usuário sem `gerir_pessoas`) — esses viram **10**; os
demais viram **11**.

**Verbos — 9 → 10:**

| Arquivo | Linha | Hoje |
|---|---|---|
| `app/tests/visual/hierarquia.spec.ts` | `:117` (nome do teste: *"o editor lista os 9 verbos"*), `:122` | `toHaveCount(9)` |
| `app/tests/visual-empresa/criar-cargo-uma-etapa.spec.ts` | `:173` (comentário `:172`) | `toHaveCount(9)` |

Os **nomes de teste e comentários** também dizem "nove"/"9" e precisam mudar
junto — número que só vive na asserção mente na próxima leitura.

### 8.7 Portão de fecho, que não se corta

`npm run lint` (zero avisos `jsx-a11y`), `npm run build`, e as três suítes **em
série, uma por vez** — **nunca `npm test`**, que roda as três juntas: a contenção
pelo mesmo dev server produziu 174 e 128 falsas falhas em 27/08 e **uma** falha
sensível a tempo em 28/08 (`CLAUDE.md`). Ler a linha `N failed` da saída e
**nunca** o exit code de um `| tail` (que é o do `tail`, sempre 0).

Mais a **sonda de compilação** do `docs/HARNESS.md:106-133`: listar todo
`as unknown as` e todo `as X` sobre resultado de consulta nos arquivos da fase,
removê-los, rodar `npx tsc -b` de dentro de `app/`, colar o que gritou e
restaurar. Com **âncora positiva** na mesma rodada. Este passo tem alvo garantido
aqui: `pedidos.ts` faz `select` aninhado de **três** níveis, exatamente o formato
que produziu os três casts de `oportunidades.ts` em 03/09.

**Pré-existente, não contar como regressão:**
`visual-empresa/eixo-saida-entrada.spec.ts:155` cai em strict-mode violation por
dois links homônimos.

## 9. Aplicação em produção

**A `0053` e a `0054` NÃO vão a produção com a fase.** Aplicar exige autorização
explícita do dono **na hora, naquela conversa** — a regra que a dívida 70/77
deixou registrada (`docs/ROADMAP-EMPRESA.md:677,696`), e que vale mais aqui do
que valeu para `0051`/`0052`, porque estas duas mexem no motor de permissão e na
tabela de dinheiro.

Enquanto não estiverem aplicadas, o PostgREST responde `PGRST205` e a aba mostra
o cartão honesto — **"A área de Vendas ainda não foi publicada nesta empresa.
Fale com quem cuida do sistema."** — e esconde os botões. O mecanismo é
`ehTabelaAusente`, que a fase Comercial extraiu para
`app/src/lib/tabelaAusente.ts`.

Quando o dono autorizar, o rito não tem atalho:

1. **Ensaio a seco primeiro** — imprimir a lista de instruções que o aplicador
   separou e conferir **uma a uma** contra o arquivo. Foi assim que se pegou a
   `0019` descartando em silêncio todo comando precedido de comentário (14
   reportadas, 24 reais).
2. **`0053` PRIMEIRO, e em transação SEPARADA da `0054`.** Não é preferência: é o
   `55P04`. Aplicar as duas no mesmo `BEGIN` faz a `0054` falhar ao mencionar
   `aprovar_desconto`.
3. **Instrução por instrução**, conferindo `rowCount` de cada uma, dentro de
   `BEGIN/COMMIT` (o pooler 5432 é session mode). **Nunca o arquivo inteiro numa
   query só** — a `0018` respondeu COMMIT ok sem mudar nada.
4. **Prova por comportamento, não por log:** reler o banco (as três tabelas
   existem, `relrowsecurity` ligado, as policies contadas em `pg_policy`, o enum
   `permissao_cargo` com **dez** valores em `pg_enum`, as duas funções com
   `EXECUTE` só para `authenticated`) e, pelo PostgREST, um `select` que devolve
   lista e um `rpc('aprovar_pedido')` como não-autorizado que devolve `42501`.
5. Arquivos em **ASCII puro**, pooler `aws-1-sa-east-1`, credenciais pelo
   `tail -1` do arquivo de credenciais (o primeiro `sbp_` é o revogado).

⚠️ **`pgcrypto` vive em `extensions` na produção e em `public` no PGlite**
(`CLAUDE.md`): função com `set search_path = ''` que chame
`gen_random_bytes`/`gen_random_uuid` precisa schema-qualificar. As funções desta
fase **não** geram uuid por dentro (os defaults das tabelas fazem isso, e defaults
de coluna não sofrem do `search_path` da função) — mas se alguma passar a gerar,
é `extensions.`, não `public.`.

## 10. Fase 2 — registrada, não desenhada

1. **`5.6` apuração de comissão** — `pedido_comissoes` ou colunas no pedido;
   `uq_pedidos_espaco_id` já nasce como alvo de FK (§4.3).
2. **`5.2` conferência da política** — a tabela de política comercial (teto de
   desconto por cargo/produto) que transforma o verbo binário de §5.3 em alçada
   com número. É a dívida mais provável de o dono cobrar.
3. **`5.5` cadastro definitivo do cliente** — junto com `documento`, endereço e
   município (dívidas 78/79).
4. **`5.7` handoff para operações** — ligar pedido aprovado a `projetos` (setor 7,
   já entregue).
5. **`transacoes.pedido_id`**, se a consulta pelo lado da transação passar a
   importar (§4.4).
6. **Duplicar pedido cancelado**, se não entrar na fase 1 (§5.5).

## 11. Riscos, em ordem de dano

1. 🔴 **A função `security definer` escrevendo em `transacoes` de produção.** Um
   erro nas guardas 2–3 escreve dinheiro no espaço errado. É o maior risco que
   uma fase deste projeto já aceitou. Defesa: as guardas de §4.5 na ordem escrita,
   o parâmetro único, e os casos 2/3/6/7 do teste.
   🔴 **`cancelar_pedido` é a segunda função `definer`, e ela APAGA** — a guarda
   de alçada 3a (§5.6) é o que a separa de "qualquer membro apaga o financeiro de
   um pedido da gerência". Ela nasceu faltando; se sumir de novo num refactor, o
   caso 6 fica vermelho.
2. 🔴 **O verbo binário sem teto** (§5.3) — quem tem alçada aprova 100%. Controle
   detectivo (a coluna "quem aprovou") em vez de preventivo.
3. 🔴 **A duplicação da regra de rateio** entre TS e plpgsql (§6). Presa por §8.4;
   sem esse teste, é um centavo esperando meses.
4. **17 asserções de contagem** (§8.6) — o mais provável e o mais barato de
   evitar. Sem a tarefa nomeada, a fase entrega a suíte vermelha.
5. **Duas migrations, e a ordem entre elas é obrigatória** (§4.0, §9). Aplicar
   junto falha com `55P04` no meio da aplicação — no pior momento possível.
6. **A oportunidade continua editável depois de virar pedido** (§7.2).
7. **`supabase/schema.sql` continua desatualizado** (reflete até a `0025`) e a
   lacuna cresce com três tabelas. PARTE 7 do roadmap; não bloqueia.
8. **`gate-frontend-design.sh` não foi encontrado em 01/09** (dívida 7). Escrever
   `impeccable` no brief das tarefas de UI (`docs/HARNESS.md:338-355`); **não
   confiar no hook**.

## 12. Dívidas que esta fase registra

Entram em `docs/ROADMAP-EMPRESA.md` na numeração **100–116** (a última hoje é a
99, `:735`), em seção nova *"Da fase Vendas — pedido, desconto e parcelas
(04/09)"*. As três últimas nasceram da **auditoria externa de 04/09**.

| # | Resumo |
|---|---|
| 100 | As migrations `0053`/`0054` não estão aplicadas em produção; a ordem entre elas é obrigatória (`55P04`) |
| 101 | **`aprovar_desconto` é binário, sem teto percentual** — controle detectivo, não preventivo. O teto é `5.2`, fase 2 |
| 102 | **Quem tem `aprovar_desconto` + `gerir_cargos` pode delegar a alçada de desconto para baixo** — contenção da `0047`, não escalada, mas é o primeiro verbo com consequência financeira direta |
| 103 | **A regra de rateio de centavos existe em dois idiomas** (TS e plpgsql), presa só pelo teste de §8.4 |
| 104 | **`transacoes` não ganhou `pedido_id`**: consultar pelo lado da transação exige join por `pedido_parcelas` |
| 105 | **Parcela órfã**: apagar a transação pela tela de Lançamentos deixa `transacao_id` nulo num pedido aprovado. A tela mostra; nada conserta |
| 106 | **A oportunidade continua editável** depois de gerar pedido — pode voltar de `ganho` a `proposta` com pedido aprovado pendurado |
| 107 | **Pedido aprovado é imutável e não volta a rascunho** — editar exige cancelar e refazer (§5.5) |
| 108 | **Não há pedido avulso** (D2): todo pedido nasce de oportunidade ganha |
| 109 | **Sem `atualizado_em`** nas três tabelas novas (mesma razão das dívidas 75 e 84) |
| 110 | **Os tipos das três tabelas em `app/src/types/database.ts` são escritos à mão** — dívida 93 repetida com três tabelas a mais |
| 111 | **O gatilho de imutabilidade discrimina por GUC de transação (`vendas.motor`)**, e não por `pg_trigger_depth()` como a `0032` — porque `cancelar_pedido` é RPC direta e roda em profundidade 1 (§4.7). Toda função futura que precise mexer em pedido não-rascunho tem de conhecer e ligar o sinalizador |
| 112 | **A alçada de cancelar é derivada da de aprovar**, não um verbo próprio (§5.6, §13 item 9) — se o dono quiser separar "quem aprova" de "quem desfaz", é um 11º verbo |
| 113 | **O pedido carrega o próprio setor (D5), e a receita da DRE vem dele** — não de quem aprovou. A borda aceita: autor sem setor e ninguém escolhendo gera transação **sem setor**, que **some da visão de todo escopo `setor`** (a tela sugere o setor do autor justamente para isso ser raro). O pedido e as parcelas, esses, todo membro ativo já vê — o recorte de setor governa **só a linha na DRE** (§4.5, §4.6) |
| 114 | **A ligação `pedido_parcelas.transacao_id` é FK SIMPLES para `transacoes (id)`**, e não composta por espaço: `transacoes` não tem `unique (espaco_id, id)` e criar um lá está proibido (§4.4). A integridade de espaço é garantida por **ausência de policy de escrita + a função `definer` + o teste do caso 3**, não por constraint. Se um dia `transacoes` ganhar aquele índice por outro motivo, esta FK deve virar composta |
| 115 | **`aprovar_pedido` carimba o setor e, quando o pedido não tem setor, DESFAZ o gatilho de produção com um `update`** (guarda 9a, §4.5). `trg_preencher_setor` (`0031`) não tem discriminador de motor: sem a 9a ele grava o setor **do aprovador** e anula a D5 em silêncio. Toda função futura que insira em `transacoes` querendo setor nulo tem de conhecer isto |
| 116 | **Aprovar pedido sem desconto passou a exigir AUTORIA** (§5.2), para bater com `cancelar_pedido`: um membro comum **não aprova mais o pedido sem desconto de um colega**. As duas funções carregam o **mesmo predicado**, e ambas ganharam a perna de **alcance de setor** — sem ela, quem tem o verbo decidiria sobre pedido de outro setor |

## 13. Assumido, revisar — o que o dono **não** decidiu

> Cada bloco é uma pergunta que teria ido a `AskUserQuestion`. Reverter antes da
> implementação é barato; o custo depois está anotado.

**1. Qual `setor_id` as transações geradas recebem? — virou a **D5** da §2, e ela
é ⚠️ *assumida na ausência do dono, revisar na volta*.**
· Assumido: **o pedido tem coluna própria de setor**, escolhida por quem cria o
rascunho, com o setor do autor como sugestão; a transação herda **dela**.
· Descartados: **nulo** (o vendedor não veria na DRE o dinheiro que vendeu, e
ninguém suspeitaria do motivo), **o setor de quem aprovou** (trocar de aprovador
trocaria o setor do mesmo negócio, e um gerente de outro setor não veria a venda
que ele mesmo puxou) e **o setor do cliente**, que não existe como coluna.
· O dono levantou a consequência da opção "aprovador", mandou resolvê-la e
autorizou **a opção completa** — esta. O desenho (coluna + trava + sugestão) é
meu.
· A trava de §4.6 **não é opcional**: sem ela a coluna vira caminho para escopo
`proprios` empurrar receita para dentro de qualquer setor.
· Custo de reverter: **alto depois** — mudar exige `update` em `transacoes` de
produção. Hoje, com tabela vazia, é uma migration.

**2. Quem escreve um pedido em rascunho?**
· Assumido: **qualquer membro ativo do espaço**, com autoria fixada; editar só o
próprio (o dono edita qualquer um).
· Descartado: "só o dono", que é o que Comercial e Projetos fizeram.
· Por quê: com "só o dono", `aprovar_desconto` nasce inalcançável — o dono já pode
tudo. **A D3 exige esta abertura para fazer sentido.**
· Custo de reverter: uma migration de policies. Mas reverter esta **esvazia a D3**.

**3. O desconto é percentual ou valor absoluto?**
· Assumido: **percentual** (`numeric(5,2)`, 0–100).
· Por quê: a alçada de `3.1` do mapa é percentual, e valor absoluto é
incomparável entre pedidos de tamanhos diferentes.
· Custo de reverter: baixo hoje (tabela vazia), alto depois.

**4. Onde Vendas mora: aba nova (11ª) ou sub-aba dentro de Comercial?**
· Assumido: **aba nova**, fim do grupo `operacao`.
· Custo de reverter: baixo (é UI), mas mexe nas 17 asserções de §8.6.

**5. A numeração do pedido é contínua por espaço ou reinicia por ano?**
· Assumido: **contínua por espaço**, carimbada na aprovação.
· Custo de reverter: médio (o `unique` parcial muda de colunas).

**6. O botão "Duplicar em novo rascunho" entra na fase 1?**
· Assumido: **sim** (§5.5, §7.4) — sem ele, "editar um pedido aprovado" vira
redigitar tudo. É `duplicarPedido` no serviço, do lado do cliente, sem função
nova no banco.
· Cortar é a economia mais barata da fase, se ela ficar grande.

**7. O verbo ganha grupo próprio no editor de cargo?**
· Assumido: **não** — cai em "Gestão e equipe" por descarte
(`CamposDeCargo.tsx:64-66`).
· Um terceiro grupo "Vendas" é uma linha, mais o ajuste do teste de grupos.

**8. Uma oportunidade ganha gera quantos pedidos?**
· Assumido: **um vivo por vez** — `uq_pedidos_oportunidade_viva`, índice parcial
em `status <> 'cancelado'` (§4.3). Cancelar libera para um novo.
· Descartado: livre (recebível duplicado por clique duplo) e travar para sempre
(o cancelamento legítimo deixaria a oportunidade sem saída).
· Custo de reverter: baixo (um índice), nos dois sentidos.

**9. Quem pode cancelar um pedido aprovado?**
· Assumido: **a mesma alçada que aprovar aquele pedido exigiu** — dono, quem tem
`aprovar_desconto`, ou o autor quando o desconto é zero (§5.6) — **mais o
alcance de setor**: escopo `tudo`, ou o pedido é do setor de quem chama. As duas
pernas são **o mesmo texto** nas duas funções desde a auditoria de 04/09.
· ⚠️ **Consequência do "mesmo texto", e ela é de produto:** aprovar pedido **sem
desconto de um colega** deixou de ser possível para membro comum (dívida 116).
Era a assimetria que a auditoria pegou; consertei **apertando a aprovação**, que
é o lado que gera dinheiro. Reverter é trocar a perna de autoria de lugar — mas
aí a assimetria volta, e o cancelamento tem de afrouxar junto.
· Descartado: um verbo `cancelar_pedido` próprio (quarto risco de primeira vez na
fase, §5.3) e "qualquer membro" (é escalada de privilégio: cancelar apaga
transações).
· Custo de reverter: baixo — é uma guarda dentro da função.

**10. `criado_por` do pedido é nullable?**
· Assumido: **sim**, `on delete set null`, igual a `transacoes.criado_por`.
· Por quê: `not null` + `restrict` quebraria `auth.admin.deleteUser` — a
armadilha medida em `0032:451-463`. **Esta eu recomendo não reverter.**

## 14. Fecho

Portão verde (§8.7), `RETOMAR-AQUI.md` e a memória da temporada atualizados, as
dívidas 100–113 registradas (§12), a divergência de plano (se houver) numa seção
própria do relatório (regra 4 do `docs/HARNESS.md:147`). **Push e aplicação em
produção só com o dono mandando.**

### Roteiro manual do dono — 6 passos

1. **Vendas nasce da venda ganha.** Abrir Comercial → Oportunidades, achar uma
   `ganho`, clicar **"Gerar pedido"**. A aba Vendas abre com cliente e
   oportunidade já preenchidos.
2. **Montar o pedido.** Dois itens, uma conta de recebimento, condição **"30/60"**,
   desconto **0%**. Conferir a **prévia das parcelas** abaixo dos itens: duas
   linhas, com as datas de hoje+30 e hoje+60, somando o total exato.
3. **Aprovar sem desconto.** Confirmar. O pedido ganha número, vira "aprovado", e
   **duas linhas pendentes aparecem em Lançamentos**, nas datas certas.
4. 🔴 **A prova da alçada, pelo caminho que existe na tela.** ⚠️ **A versão
   anterior deste passo mandava "tentar aprovar e ser recusado", e isso é
   impossível de executar:** a tela **esconde** o botão "Aprovar" de quem não
   pode (§7.3), então não há o que clicar, e o dono ficaria parado procurando um
   botão que o desenho manda não existir. A recusa **pelo banco** (`42501`) é
   provada pelo caso 2 de §8.2, **pela API** — é lá que ela vive, e não na mão.
   O que se prova na tela é o **gating**, e assim:
   · Entrar com a conta de teste de funcionário (`Empresa Teste QA`, memória
   `project-volt-empresa-conta-teste`) e criar um pedido **dele** com **0% de
   desconto**: o botão **"Aprovar pedido" aparece**, e aprovar **funciona**
   (âncora positiva — sem ela, "o botão não apareceu" pode ser a tela quebrada).
   · No mesmo pedido de um colega — ou pondo **10% de desconto** num rascunho
   dele —, o botão **tem de sumir**.
   · Depois, com o dono (ou com um cargo que tenha "Aprovar pedido com
   desconto"), abrir o **mesmo** pedido de 10%: o botão **aparece** e a
   aprovação **passa**.
   **Se o funcionário sem o verbo vir o botão "Aprovar" num pedido de 10%, pare a
   fase.**
5. **Cancelar, e a alçada de cancelar.** Com a conta de funcionário **sem** o
   verbo, tentar cancelar o pedido de 10% que a gerência aprovou: tem de ser
   **recusado**, e as duas linhas continuam em Lançamentos. Depois, com quem tem
   a alçada, cancelar o mesmo pedido e conferir que as duas linhas pendentes
   **sumiram**.
6. **A recusa que protege dado.** Marcar uma parcela como recebida (efetivar a
   transação em Lançamentos) e então tentar cancelar o pedido. Tem de ser
   **recusado**, nomeando a parcela — e **nenhuma** das duas linhas pode sumir.

E, antes de qualquer implementação: **a §13**, uma pergunta por vez.
