# Comercial — carteira de clientes e funil de oportunidades (fase 1)

**Data:** 2026-09-03 · **Setor do mapa:** `4` Comercial (CRM e prospecção),
`docs/MAPA-DE-PROCESSOS.md:57-58` · **Microprocessos:** `4.1` captação de leads ·
`4.2` qualificação · `4.5` (só o **valor** da proposta) · `4.7` registro de ganho
ou perda · **Caminho:** arquitetural (duas tabelas + migration nova, aba nova,
duas sub-abas) · **Base:** exploração de 03/09 em
`.superpowers/brainstorm/2026-09-03-comercial-exploracao.md` (660 linhas) +
`/conselho` de 03/09 (Crítico Metodológico + Advogado do Diabo + Sintetizador).

> ## ⚠️ O DONO ESTAVA AUSENTE ao longo desta spec
>
> **Toda decisão de produto aqui está `assumida, revisar na volta do dono`.**
> Nenhuma passou por `AskUserQuestion`. A §13 as reúne em formato de entrevista,
> uma por vez, com a alternativa que foi descartada — é por lá que ele deve
> entrar. Onde a exploração e o conselho divergiram, **o conselho prevalece**, e
> está marcado no texto.
>
> Nada foi implementado. Nenhum teste rodou, nenhuma rede, nenhum Supabase
> tocado. Esta spec **não** é o plano — o plano vem depois, em
> `docs/superpowers/plans/`.

---

## 1. Por que

O setor **4 — Comercial (CRM e prospecção)** não tem **nenhuma** cobertura hoje.
Medido, não presumido: um grep case-insensitive por
`clientes|contatos|oportunidad|leads|propostas_comerciais|negocia` em
`supabase/` inteiro devolve **um** match, e é prosa num README
(`supabase/functions/criar-funcionario/README.md:247`). As migrations vão de
`0001` a `0051` e nenhuma menciona cliente, lead, oportunidade, pipeline,
estágio ou proposta comercial. `app/src/lib/services/` tem 22 arquivos; nenhum é
comercial.

A decisão de 03/09 (`docs/ROADMAP-EMPRESA.md:1607-1643`) fixou a ordem de ataque
como **o fluxo do dinheiro de um cliente novo**: Comercial(4) → Vendas(5) →
Contratos(6) → Faturamento(10). Esta fase é o item 1 dessa ordem.

E há uma segunda razão, mais concreta que a cobertura do mapa: **hoje o banco não
tem nenhuma noção de contraparte.** `transacoes` tem `descricao`,
`categoria_id`, `setor_id`, `criado_por`, `origem`/`origem_metadata` — nada que
diga **com quem** a empresa transacionou. Foi exatamente por essa falta que a
régua de cobrança e a inadimplência (`12.2`/`12.6`) foram adiadas; o roadmap
nomeia o que falta com estas palavras: *"contraparte, histórico de tratativa,
disparo automático"* (`docs/ROADMAP-EMPRESA.md:1590-1593`).

**Saída principal do setor, segundo o mapa: "proposta aprovada"**
(`docs/MAPA-DE-PROCESSOS.md:57`). Ao fim da interação o usuário tem na mão: a
lista de negócios em aberto, quanto vale cada um, quando fecha, quem responde
por ele, e quais foram **aprovados** (estágio `ganho`, com valor e data de
fechamento). É "proposta aprovada" no nível de detalhe que uma empresa pequena
registra hoje numa planilha.

## 2. Decisões do `/conselho` de 03/09 — **não re-litigar**

Estas vieram do `/conselho` com evidência medida e **prevalecem sobre a
exploração** onde as duas divergem. Continuam sendo decisões tomadas **sem o
dono** (§13), mas não devem ser reabertas dentro desta fase.

| # | Decisão do conselho | O que ela corrige |
|---|---|---|
| C1 | **Abordagem A**: tabela `clientes` + tabela `oportunidades` com `cliente_id NOT NULL` e FK composta `(espaco_id, cliente_id) → clientes (espaco_id, id)`, `on delete restrict`, na **forma de lista** (molde `0031:97-111`). Migration **`0052`** | A "terceira via" (`cliente_id` nullable, para evitar backfill) foi **REJEITADA**: seria dívida permanente de `null` em toda consulta para evitar um backfill de **zero linhas** — a tabela nasce vazia |
| C2 | **`on delete restrict` devolve `23001` (`restrict_violation`), NÃO `23503`** — medido em PGlite pelo Advogado do Diabo | A exploração (Q12) e a `0049:25` afirmam `23503`. `23503` é `foreign_key_violation` (o que um `NO ACTION` postergado dá); `RESTRICT` imediato é `23001`. O teste asserta **`23001`** |
| C3 | **Nome de cliente NÃO é único.** `uq_clientes_nome_por_espaco` vira índice **comum** sobre `lower(nome)`, para busca. Colisão vira **aviso** na UI, nunca bloqueio | Inverte a Q3 da exploração. Duas "Padaria Central" reais existem; um `unique` transformaria um fato do mundo em erro sem conserto pelo produto |
| C4 | **A coluna `documento` (CPF/CNPJ) FICA DE FORA da fase 1** | Sob RLS lê-todos-do-espaço, o CPF de um cliente **pessoa física** ficaria legível por todo membro. É a regra dura do `CLAUDE.md` — *"RLS é por LINHA, não por coluna"* —, a mesma que obrigou a RPC `security definer` `membros_do_espaco` para não vazar CPF junto com o nome. Vira dívida (§12), com o mascaramento e o `unique` parcial por documento, na fase 2 |
| C5 | **Cliente da fase 1 é cadastro PROVISÓRIO** (`5.5` do mapa admite isso: o cadastro *definitivo* é dele) | `endereco`/`municipio`, que `10.4` (emissão da fatura) e `11.4` (emissão da NFS-e) vão exigir, chegam por `ALTER TABLE` + retrabalho de tela. Escrito no cabeçalho da `0052` e registrado como dívida |
| C6 | **Escopo explícito, não surpresa:** ajustar as **13 asserções** de contagem de itens de nav que uma 10ª aba quebra (§8.4) | Achado 3 da exploração. Sem virar tarefa nomeada, a fase entrega a suíte vermelha |

### 2.1 Mantido de pé pelo conselho — também não reabrir

| Decisão | Onde está o porquê |
|---|---|
| **Transversal, sem `setor_id`** | Consistência com Projetos (`docs/superpowers/specs/2026-09-03-projetos-fase1-design.md` §2). O funil comercial **é** a informação estratégica agregada; recortá-lo por setor o esconderia de quem precisa vê-lo. Consequência assumida em §5 |
| **`responsavel_id` é metadado, sem policy** | Molde literal de `metas.responsavel_id` (`0038:129-143`), com a decisão escrita a marcador vermelho em `0038:61-71`: *"`responsavel_id` NAO entra em policy nenhuma […] ISSO E MODELO DE NEGOCIO"* |
| **Enum `estagio_oportunidade` com 5 valores, criado na MESMA migration** | `create type` novo + uso na mesma transação é **permitido** — a `0030` cria `escopo_cargo` em `:41` e usa em `:80`, mesmo arquivo. O `55P04` (`0042:4-10`) é só sobre `alter type ... add value` em enum **existente** |
| **`motivo_perda` é texto livre** | Motivos reais variam por ramo; um enum errado força o usuário a escolher a opção menos falsa — dado pior que nenhum. Mesmo espírito do "sem preset nosso" da `0030:6-9` |
| **Nada automático no "ganho"** | §10. E o motivo do brief estava errado — §2.2 |
| **Escrita só do dono, sem verbo novo** | §5 |
| **`criarHooksCrud({ avisos })` para as duas entidades** | §7.3 |
| **Histórico de estágio é fase 2**, com `uq_oportunidades_espaco_id` já criado agora como alvo de FK | §10, e o precedente literal `0030:71-72` (índice de `setores` criado para a `0031` usar) |
| **RLS espelhando `0030`/`0051`** | Lê todo membro, escreve só o dono. §5 |

### 2.2 A correção de leitura que muda o argumento (não a decisão)

A dívida **19** foi lida errado no brief desta fase — *"nada grava
`efetivada: false`"*. **É falso hoje**, e o próprio roadmap já registra isso:
`docs/ROADMAP-EMPRESA.md:1769-1778` diz que a linha rápida de Lançamentos ganhou
o campo `pendente` na Fase 4 e é *"o primeiro caminho de criação capaz de gravar
`efetivada: false`"*; o que continua aberto são **três caminhos do lado Pessoal**
(`CompartilharPage.tsx:178`, `useCarteiraData.ts:91`, `useConsultor.ts:295`).

Quem ainda repete a leitura vencida é `docs/MAPA-DE-PROCESSOS.md:112-114`
(*"a Dívida 19 prova que […] nada grava `efetivada: false`"*) — vira dívida
numerada (§12), porque o mapa está fora do recorte desta fase.

**Consequência para Comercial:** gerar um título a receber a partir de um "ganho"
é **tecnicamente viável hoje**. O argumento contra deixa de ser "é impossível" e
passa a ser o certo — §10.

## 3. Por que tabela própria — a contagem das quatro telas futuras

O conselho exigiu um "menor primeiro passo" antes de qualquer linha de spec:
**contar, em `docs/MAPA-DE-PROCESSOS.md`, quantas das quatro telas futuras
exigem CHAVE ESTÁVEL de cliente (FK, histórico, dedupe) e quantas se contentam
com RÓTULO (nome impresso)** — porque se todas se contentassem com rótulo, a
Abordagem A estaria invalidada e esta spec não deveria existir.

**Contagem: 4 de 4 exigem chave estável. 0 se contentam com rótulo.**

| Microprocesso | Onde | Chave ou rótulo | Evidência |
|---|---|---|---|
| `5.5` **cadastro definitivo do cliente** | `docs/MAPA-DE-PROCESSOS.md:60` | **CHAVE** | A palavra "definitivo" pressupõe um provisório que é **promovido**. Promover um rótulo de texto significa criar uma linha nova e deduplicar por string. Esta tela **é** o registro de cliente |
| `6.1` **geração do contrato** | `docs/MAPA-DE-PROCESSOS.md:62` | **CHAVE** | O contrato vive no tempo, e o setor 6 pendura nele `6.4` vigência e SLA, `6.5` reajuste e aditivos, `6.7` encerramento e rescisão — o **mesmo** contrato do **mesmo** cliente, atravessando eventos. Isso é histórico, e histórico precisa de chave. Um rótulo não responde "todos os contratos da Acme" |
| `10.4` **emissão da fatura** | `docs/MAPA-DE-PROCESSOS.md:73` | **CHAVE** | A saída principal do setor 10 é *"fatura e título a receber"* (`:72`), e o título a receber é o insumo de `12.2` régua de cobrança e `12.6` inadimplência — os dois processos adiados **exatamente por falta de contraparte** (`docs/ROADMAP-EMPRESA.md:1590-1593`). Cobrança é acumulada por cliente ao longo do tempo |
| `10.6` **envio ao cliente** | `docs/MAPA-DE-PROCESSOS.md:73` | **CHAVE** (o mais fraco dos quatro) | Enviar exige um **destino** (e-mail/telefone) resolvido a partir do registro — não se imprime um nome num campo de SMTP —, e "enviei a fatura X ao cliente Y em Z" é entrada de histórico que alimenta `12.6`. Ressalva honesta: este, **sozinho**, sobreviveria com um rótulo + uma cópia denormalizada do contato na fatura. Não sobrevive com o rótulo apenas |

**Veredito:** a contagem confirma a Abordagem A, e com folga — três das quatro
telas são inequívocas. O custo de criar `clientes` agora é uma tabela e uma FK;
o custo de criar depois é uma migration de **backfill texto→FK por casamento de
string** sobre linhas que o usuário já digitou, com acento, caixa e abreviação
divergentes — a categoria de migration mais cara e arriscada que este repo já
enfrentou (`0034_backfill_primeiro_setor.sql`; e a `0024`, que teve de
republicar `handle_new_user()` na mesma transação de um rename, `CLAUDE.md`).

**Oportunidade não tem esse efeito de rede** — ela é folha. Por isso pode ser
pobre (5 estágios, um valor, uma data, texto livre) sem custo futuro.

**Nota de posicionamento, uma linha, exigida pelo conselho:** esta fase constrói
ciente da **dívida 21** (*"integrar com o CRM/ERP que o cliente já tem, em vez de
construir os setores 4–9"*, `docs/ROADMAP-EMPRESA.md:2530-2536`), que a decisão
de 03/09 já superou para estes setores. Se a integração voltar,
`transacoes.origem`/`origem_metadata` continua sendo o gancho.

## 4. Schema — migration `0052_comercial.sql`

A mais alta hoje é `supabase/migrations/0051_projetos.sql`, então a nova é a
**`0052`**, com rollback em `supabase/migrations/rollback/0052_down.sql`
(convenção do diretório).

Molde bloco a bloco: `0030_setores_e_cargos.sql`, com os aprendizados da `0051`.
**Arquivo em ASCII puro** — sem acento nos comentários nem nos `comment on`. É a
defesa contra a armadilha da `0018` descrita no `CLAUDE.md`: acento em migration
vai como escape Unicode (`U&'...'`) ou não vai. **Nesta migration não há nenhum
texto acentuado a gravar** (não há seed, não há preset — doutrina da `0030:6-9`),
então nenhum `U&'...'` é necessário; se algum vier a ser acrescentado, é nessa
forma.

### 4.0 O cabeçalho, e o que ele precisa dizer por escrito

Três avisos vão **no cabeçalho do arquivo**, não em documento à parte — é onde
quem for aplicar a migration vai olhar:

1. **Cadastro PROVISÓRIO (C5):** `clientes` da fase 1 é o mínimo para o funil.
   `endereco`/`municipio`, que `10.4` e `11.4` vão exigir, chegam por
   `ALTER TABLE` + retrabalho de tela. Isto é escolha, não esquecimento.
2. **`documento` (CPF/CNPJ) ficou de fora de propósito (C4)**, e o porquê: RLS é
   por linha; CPF de cliente PF ficaria legível por todo membro do espaço.
3. **Funil transversal:** um funcionário de escopo `setor` vê **todas** as
   oportunidades da empresa, com valores. É desenho, não vazamento — §5.

### 4.1 Bloco A — o enum

```sql
-- CREATE TYPE novo + uso na MESMA transacao e PERMITIDO: a 0030 cria
-- `escopo_cargo` em :41 e usa em :80, mesmo arquivo. O 55P04 (ver o cabecalho
-- da 0042:4-10) e sobre ALTER TYPE ADD VALUE em enum EXISTENTE. Logo: UMA
-- migration, nao duas.
do $$ begin
  create type public.estagio_oportunidade as enum
    ('lead', 'qualificado', 'proposta', 'ganho', 'perdido');
exception when duplicate_object then null;
end $$;
```

Os cinco nomes saem literalmente do mapa (`docs/MAPA-DE-PROCESSOS.md:58`):
`4.1` lead, `4.2` qualificação, `4.5` proposta, `4.7` ganho/perda. É a
rastreabilidade que o diagrama existe para dar (`:8-11`).

⚠️ **A ordem dos valores do enum é contrato de apresentação.** `agruparPorEstagio`
(§6) ordena por ela, e a UI não guarda uma segunda lista. Acrescentar valor no
meio, depois, exigiria `alter type ... add value ... before` — e aí sim vale o
`55P04`, em migration própria.

### 4.2 Bloco B — `clientes`

```sql
create table if not exists public.clientes (
  id          uuid        primary key default gen_random_uuid(),
  espaco_id   uuid        not null references public.espacos (id) on delete cascade,
  nome        text        not null,
  email       text,
  telefone    text,
  observacoes text,        -- 4.3 diagnostico do cliente, em texto livre
  criado_em   timestamptz not null default now(),
  constraint clientes_nome_nao_vazio check (length(btrim(nome)) > 0)
);

-- NAO e unico (decisao do conselho, 03/09): duas "Padaria Central" reais
-- coexistem, e um unique transformaria um fato do mundo em erro sem conserto
-- pelo produto. `lower(nome)` porque quem consulta este indice e a BUSCA da
-- tela e o aviso de colisao -- os dois comparam sem caixa.
create index if not exists idx_clientes_nome_por_espaco
  on public.clientes (espaco_id, lower(nome));

-- ALVO REAL da FK composta do Bloco C (nao especulativo). Padrao de propriedade
-- da Fase 19; precedente literal 0030:71-72.
create unique index if not exists uq_clientes_espaco_id
  on public.clientes (espaco_id, id);
```

Cada escolha:

- **Sem `documento`** — C4. É a única coluna que a exploração previa (Q2) e o
  conselho removeu. `app/src/lib/documento.ts` continua onde está, puro e
  testado, esperando a fase 2.
- **Sem `atualizado_em`** — o gatilho `set_atualizado_em` é aplicado por uma
  **lista fixa** de tabelas em `supabase/schema.sql:449` que não inclui tabelas
  novas; uma coluna `atualizado_em` sem gatilho é uma coluna que **mente**. Mesma
  escolha de `setores`/`cargos` (`0030`) e `projetos` (`0051`, dívida 75).
- **`on delete cascade` no `espaco_id`** — apagar a empresa leva a carteira,
  como em `setores` (`0030:57`) e `projetos` (`0051:40`).
- **`observacoes text`** absorve `4.3` (diagnóstico do cliente). Um diagnóstico
  estruturado — questionário, score, dores mapeadas — é entidade própria com
  forma que ninguém sabe ainda; texto livre registra a maior parte do valor a
  uma fração do custo, e não fecha porta nenhuma.

### 4.3 Bloco C — `oportunidades`

```sql
create table if not exists public.oportunidades (
  id              uuid          primary key default gen_random_uuid(),
  espaco_id       uuid          not null references public.espacos (id) on delete cascade,
  cliente_id      uuid          not null,
  titulo          text          not null,
  estagio         public.estagio_oportunidade not null default 'lead',
  valor_estimado  numeric(14,2) not null default 0 check (valor_estimado >= 0),
  data_prevista   date,
  data_fechamento date,
  responsavel_id  uuid,          -- metadado, NAO entra em policy (molde 0038:61-71)
  observacoes     text,          -- 4.4 montagem da solucao / 4.6 negociacao
  motivo_perda    text,
  criado_em       timestamptz   not null default now(),
  constraint oportunidades_titulo_nao_vazio check (length(btrim(titulo)) > 0),
  -- Em numeric, `NaN >= 0` e VERDADEIRO: o check de faixa sozinho nao barra
  -- NaN. Mesma rede que a 0017 pos em `metas` (schema.sql:270, NOT VALID la
  -- porque veio sobre dado legado) e a 0051 em `projetos` (0051:51-52).
  constraint oportunidades_valor_nao_nan check (valor_estimado <> 'NaN'::numeric)
);

-- FK COMPOSTA, forma de lista de colunas (PG 15+) -- molde 0031:97-103, com o
-- porque da forma de lista em 0031:67-72.
-- `on delete restrict` E BARATO E ESPECIFICO AQUI, ao contrario do que a 0049
-- concluiu para `setores`: la as CINCO FKs de setor_id JA EXISTIAM com set
-- null (trocar exigiria dropar e recriar constraint em `transacoes`, a maior
-- tabela do banco) e o erro nao diria QUAL das cinco barrou. Aqui a FK NASCE
-- agora (nada a dropar, nada a lockar) e ha UMA tabela referenciando.
-- `cascade` esta fora de questao: apagar um cliente nao pode apagar o
-- historico de negocios ganhos com ele.
do $$ begin
  alter table public.oportunidades
    add constraint fk_oportunidade_cliente
    foreign key (espaco_id, cliente_id) references public.clientes (espaco_id, id)
    on delete restrict;
exception when duplicate_object then null;
end $$;

-- NUNCA cascade: apagar a conta do vendedor nao pode apagar o negocio da
-- empresa. Sem FK composta: `auth.users` nao tem `espaco_id` para casar --
-- mesmo padrao de `transacoes.criado_por` (0023) e `metas.responsavel_id`
-- (0038:131-136).
do $$ begin
  alter table public.oportunidades
    add constraint fk_oportunidade_responsavel
    foreign key (responsavel_id) references auth.users (id) on delete set null;
exception when duplicate_object then null;
end $$;

-- Alvo da FK COMPOSTA da fase 2 (`oportunidade_eventos.oportunidade_id` e,
-- eventualmente, `transacoes.oportunidade_id`). NAO serve a nada nesta fase --
-- entra agora porque custa uma linha e poupa uma migration inteira depois.
-- Precedente literal: 0030:71-72 (para a 0031) e 0051:74-75 (para a fase 2 de
-- Projetos).
create unique index if not exists uq_oportunidades_espaco_id
  on public.oportunidades (espaco_id, id);

-- A lista AGRUPA por estagio (spec 7.1).
create index if not exists idx_oportunidades_espaco_estagio
  on public.oportunidades (espaco_id, estagio);

-- Este indice serve a MANUTENCAO DA FK acima: sem ele, cada `delete from
-- clientes` varre `oportunidades` inteira para checar o RESTRICT. Mesmo
-- raciocinio de 0031:105-111 -- e, como la, NAO e para a policy.
create index if not exists idx_oportunidades_cliente
  on public.oportunidades (espaco_id, cliente_id);
```

Três escolhas que merecem o porquê escrito:

- **`titulo` NÃO é único.** Oportunidade é **evento no tempo** — "Renovação Acme"
  existe em 2026 e em 2027. Mesmo raciocínio, do outro lado, que a spec de
  Projetos usou para recusar unicidade em `projetos`
  (`docs/superpowers/specs/2026-09-03-projetos-fase1-design.md:39`).
- **`data_fechamento` existe, e não há `check` acoplando-a a `estagio`.** Sem a
  coluna, "ganhamos R$ X este mês" é impossível. E o `check` do tipo "não-nula se
  e só se ganho/perdido" seria armadilha: o idioma de UPDATE parcial deste repo é
  o spread condicional que grava **campo a campo**
  (`app/src/lib/services/projetos.ts`, função `payload()`), então um UPDATE que
  só move `estagio` para `'ganho'` violaria o check e devolveria `23514` na cara
  do usuário. **A UI preenche `data_fechamento = hojeBrasilISO()` quando o
  estágio vira ganho/perdido; o banco não policia a combinação.**
- **`valor_estimado not null default 0`** — o mesmo tipo de `orcamentos.limite`,
  `metas.valor_alvo` (`supabase/schema.sql:242,257`) e `projetos.valor_investido`
  (`0051:42`). Dinheiro nunca em float. O `default 0` deixa cadastrar o lead
  antes de saber o valor, como em `projetos`.

### 4.4 Bloco D — RLS · Bloco E — grants

Cópia estrutural de `0030:115-168` e `0051:101-135`, trocando o nome da tabela,
para **as duas** tabelas novas:

```sql
alter table public.clientes      enable row level security;
alter table public.oportunidades enable row level security;

-- LER: qualquer membro do espaco.
drop policy if exists clientes_select on public.clientes;
create policy clientes_select on public.clientes
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));

-- ESCREVER: so o dono.
drop policy if exists clientes_insert on public.clientes;
create policy clientes_insert on public.clientes
  for insert to authenticated
  with check (espaco_id in (select public.espacos_meus_como_dono()));

-- USING e WITH CHECK explicitos: o Postgres ja aplicaria o USING a linha nova
-- se o WITH CHECK fosse omitido -- escrever os dois e BLINDAGEM para quando o
-- USING mudar, nao conserto. Ver o CLAUDE.md.
drop policy if exists clientes_update on public.clientes;
create policy clientes_update on public.clientes
  for update to authenticated
  using      (espaco_id in (select public.espacos_meus_como_dono()))
  with check (espaco_id in (select public.espacos_meus_como_dono()));

drop policy if exists clientes_delete on public.clientes;
create policy clientes_delete on public.clientes
  for delete to authenticated
  using (espaco_id in (select public.espacos_meus_como_dono()));

-- ... as MESMAS quatro para `oportunidades`, mesmos predicados.

-- === Bloco E: grants, e eles vao DEPOIS de qualquer martelo ================
-- A 0016 fez `grant ... on all tables ... to authenticated`. Qualquer
-- reexecucao dela (ou do bloco de grants do schema.sql) desfaz revoke feito
-- antes. Regra do CLAUDE.md: grant fino sempre DEPOIS do martelo, no mesmo
-- bloco. Aqui nao ha revoke de coluna -- quem recorta e a RLS do Bloco D.
grant select, insert, update, delete on public.clientes      to authenticated;
grant select, insert, update, delete on public.oportunidades to authenticated;
revoke all on public.clientes      from anon;
revoke all on public.oportunidades from anon;
```

`espacos_meus()` e `espacos_meus_como_dono()` são as funções já publicadas em
`0022:181,197` e republicadas em `0032:55,68` — nenhuma função nova nesta
migration.

### 4.5 O rollback — `rollback/0052_down.sql`

`drop table if exists public.oportunidades;` **antes** de
`drop table if exists public.clientes;` (a FK obriga a ordem), depois
`drop type if exists public.estagio_oportunidade;`.

⚠️ **O arquivo existe por convenção do diretório, mas esta fase NÃO o prova por
teste.** O corte de casos do teste de migration foi ordem do dono em 03/09 e vale
igual aqui (§8.2); rollback, isolamento entre espaços e cascade de `espacos`
ficam na **dívida 69** (`docs/ROADMAP-EMPRESA.md:2398`), agora com duas tabelas a
mais. Escrito assim para ninguém supor cobertura que não existe — foi
exatamente o erro que o docblock da `migration-0051.spec.ts` cometeu e que a
revisão de 03/09 corrigiu.

## 5. RLS — o raciocínio, e por que não há verbo novo

**Ler: qualquer membro do espaço. Escrever: só o dono.** É literalmente o que a
`0030:108-114` decidiu para `setores`/`cargos` e o que a `0051:83-85` repetiu
para `projetos`, pelo mesmo motivo prático: a tela precisa listar para todo
mundo, mas o cadastro é do dono.

Por que **não** um verbo `gerir_comercial` no enum `permissao_cargo`:

1. **Custa duas migrations de verdade.** Aqui o `55P04` **se aplica** (ao
   contrário do enum de estágio, §4.1): `gerir_comercial` seria um
   `alter type ... add value` num enum **existente**, e o cabeçalho da
   `0042_verbos_de_gestao.sql:4-10` diz textualmente que esses `alter type` têm
   de ficar sozinhos numa migration anterior às policies que os consomem.
2. **`permissoes.spec.ts` reprovaria.** O teste *"todo verbo tem ponto de
   aplicacao — ou uma excecao declarada"* (`app/tests/permissoes.spec.ts:246-257`)
   varre o corpus procurando ponto de aplicação; verbo sem mecanismo cai em
   `INERTE_POR_DECISAO`/`MOTOR_PENDENTE` — e `MOTOR_PENDENTE` está **hoje
   vazia** (`:223-242`, quatro entradas removidas conforme os motores
   nasceram). Reabri-la para uma tela de cadastro é regressão de processo. A
   doutrina está na `0030:11-16`: *"checkbox que nao governa nada e promessa
   falsa"*.
3. **É reversível barato, e o inverso não é.** Abrir a escrita depois é UMA
   migration reescrevendo três policies (foi o que virou a dívida 73 em
   Projetos). Tirar um valor de um enum é o caro.

⚠️ **Risco assumido, e é MAIOR aqui que em Projetos.** Um projeto o dono cadastra
uma vez por trimestre; **uma oportunidade um vendedor mexe todo dia.** Se o Volt
for vendido a uma empresa com equipe comercial de verdade, "só o dono edita" é
inviável na semana 1. **É a decisão desta spec com maior chance de o dono
reverter** (§13, pergunta 6) — e o conserto continua sendo uma migration de três
policies.

Por que a **leitura é ampla**, e o que isso significa:

- **Consequência a assumir por escrito:** como o funil é transversal (sem
  `setor_id`), um funcionário de escopo `setor` — que só enxerga os
  *lançamentos* do setor dele — **vê todas as oportunidades da empresa, com
  valores**. É a dívida 72 (`docs/ROADMAP-EMPRESA.md:2410`) se repetindo, e é
  mais sensível aqui, porque valor de negócio em aberto é informação comercial.
- **Segue sendo desenho, não vazamento:** a linha inteira pode ser lida e não há
  dado pessoal nela. A regra dura *"RLS é por LINHA, não por coluna"* do
  `CLAUDE.md` — a que obrigou a RPC `membros_do_espaco` para não vazar CPF — **é
  exatamente por isso que `documento` ficou de fora** (C4): com CPF na tabela, a
  regra passaria a se aplicar e a leitura ampla viraria vazamento de dado
  pessoal. Sem ele, não.

`transacoes` **não é tocada**, então nenhum recorte de visibilidade existente
muda.

## 6. As funções puras — `app/src/lib/comercial.ts`

Sem React, sem Supabase — é o que torna o teste barato.

```ts
export const ESTAGIOS = ['lead', 'qualificado', 'proposta', 'ganho', 'perdido'] as const;
export type EstagioOportunidade = (typeof ESTAGIOS)[number];

/** Aberta = ainda no funil. Ganho e perdido saem do pipeline. */
export function oportunidadeAberta(estagio: EstagioOportunidade): boolean;

/** Rótulo em português para a tela. Uma fonte só; a UI não guarda segunda lista. */
export function rotuloDoEstagio(estagio: EstagioOportunidade): string;

/** Na ordem de ESTAGIOS, com os grupos VAZIOS incluídos (o funil mostra o buraco). */
export function agruparPorEstagio<T extends { estagio: EstagioOportunidade }>(
  oportunidades: readonly T[],
): { estagio: EstagioOportunidade; itens: T[]; totalCent: number }[];

/** Pipeline: soma e contagem SÓ das abertas. Em centavos inteiros. */
export function totalDoFunil(
  oportunidades: readonly { estagio: EstagioOportunidade; valor_estimado: number }[],
): { abertasCent: number; quantidadeAbertas: number };
```

- **Somas em centavos inteiros** (`Math.round(v * 100)`), regra dura do
  `CLAUDE.md`, mesmo padrão de `app/src/lib/agregacao.ts:17-19`. Float diverge
  com dado comum, e o `numeric` do Postgres é exato.
- **`agruparPorEstagio` devolve os grupos vazios.** Um funil sem "qualificado"
  nenhum é um fato que a tela precisa mostrar — some-lo esconderia o gargalo.
- **`ESTAGIOS` é a única lista de ordem.** A UI itera o resultado de
  `agruparPorEstagio`, não uma segunda constante.
- **`taxaDeConversao` NÃO entra nesta fase.** A exploração a propunha, mas nada
  na UI desta spec a exibe, e a métrica honesta ("taxa por etapa") depende do
  histórico de estágio, que é fase 2 (§10). Função pura sem consumidor é código
  que nasce sem prova de uso.

## 7. UI

### 7.0 Onde a aba nasce — a 10ª

- **`app/src/features/empresa/itensDeNavegacao.ts:60-69`** — item novo **ao FIM
  do grupo `operacao`**, depois de `Contas` (`:64`). Acrescentar ao fim, e não
  intercalar, não mexe na posição de nenhum item existente — e o docblock avisa
  que *"A ORDEM desta lista é contrato"* de duas superfícies (barra lateral e
  paleta `Ctrl+K`, `:51-53`). Ícone `Target` do lucide (funil/alvo). **Sem
  `emDesenvolvimento`** (`:47`): a aba nasce funcional.
- **`app/src/routes/paths.ts`** — `empresaComercial: '/empresa/comercial'` (junto
  dos irmãos em `:71-117`) e `previewEmpresaComercial:
  '/__preview/empresa-comercial'` (junto dos irmãos em `:125-168`), cada um com
  o comentário de uma linha que o arquivo usa em todos.
- **`app/src/features/empresa/lazy.ts`** — `ComercialPage` com `lazy()` próprio,
  **fora** do barril estático `features/empresa/index.ts`; o porquê completo está
  em `lazy.ts:3-9` (o barril reexporta de forma estática e traria o chunk inteiro,
  matando o code-splitting).
- **`app/src/routes/router.tsx`** — rota real na lista de filhos sob
  `RequerModoEmpresa`, ao lado de `{ path: paths.empresaContas, element:
  <ContasPage /> }` (`router.tsx:582`); rota de preview no molde de
  `previewEmpresaOrcamento` (`router.tsx:478-498`), **com o
  `ContextoEspacoAtivo.Provider` e `espacoId: 'usuario-mock'`** — sem ele a
  página fica com `espacoId: null` e nunca consulta nada (o comentário em
  `:478-481` diz isso).
- **`TopbarEmpresa`** deriva o título sozinho: ela ordena `itensParaNav` do `para`
  **mais longo** para o mais curto e faz `.find(startsWith)`
  (`app/src/features/empresa/components/TopbarEmpresa.tsx:70-72`), com fallback
  `'Empresa'` (`:78`). **Verificação obrigatória da fase:** `/empresa/comercial`
  tem de exibir "Comercial", **não** o fallback — ou seja, o item precisa estar
  em `itensParaNav` antes de a rota existir. Isso é asserção do smoke (§8.3), não
  confiança.

### 7.1 `ComercialPage` — duas sub-abas

Molde exato de `OrcamentoPage.tsx:35-113` (que por sua vez copiou
`PendenciasPage.tsx:103-116,427-453`) — **copiado, não inventado**:

- `ABAS` + guardião de tipo `ehAbaId` (`OrcamentoPage.tsx:35-45`);
- estado na URL via `?aba=` com `useSearchParams` e `{ replace: true }`
  (`:48-59`);
- `<div role="tablist" aria-label="Comercial">` com par
  `aria-selected`/`aria-controls`, `min-h-11`, sublinhado
  `border-b-2`/`border-accent-strong` na ativa (`:85-96`);
- painéis `role="tabpanel"` `aria-labelledby`, **só o ativo montado**;
- `PainelQueEntra` (`:127-150`) faz o fade/`translate-y-1` com
  `motion-reduce:transition-none`.

**Sub-abas: `Clientes` | `Oportunidades`, default `'oportunidades'`** — é o funil
que o dono abre todo dia; o cadastro é meio, não fim.

**Rótulos de rastreabilidade** (`RotuloDeMicroprocesso`,
`app/src/features/empresa/components/RotuloDeMicroprocesso.tsx:20`): `codigo="4.1"
texto="carteira de clientes"` no painel Clientes e `codigo="4.2 · 4.7"
texto="funil comercial"` no painel Oportunidades, com `4.3`/`4.4`/`4.5`/`4.6`
citados no docblock como **parcialmente** cobertos (texto livre e valor).
⚠️ A cor do rótulo é `text-text-muted` e **não muda**: `contraste-tokens.spec.ts`
mede este componente sobre `bg-base` exigindo 4,5:1
(`RotuloDeMicroprocesso.tsx:16-18`).

### 7.2 `OportunidadesDoEspaco.tsx` — tabela AGRUPADA por estágio

Casco reusado integralmente de `ProjetosDoEspaco.tsx:104-296`: `GlassCard
padding="none"` + `overflow-x-auto` (`:104`), `<table className="w-full
min-w-[720px] …">` com `<caption className="sr-only">` (`:147-150`), `<tfoot>`
separado por hairline (`:226`). A diferença é **um `<tbody>` por estágio**, na
ordem de `ESTAGIOS`, cada um precedido de uma linha de cabeçalho de grupo com o
rótulo e o subtotal do grupo.

| Coluna | Conteúdo |
|---|---|
| Título | o nome do negócio |
| Cliente | `nome` do cliente (join na consulta, §7.3) |
| Valor estimado | `formatBRL(valor_estimado)`, `font-dado`/`num`, alinhado à direita |
| Responsável | nome vindo da RPC `membros_do_espaco` (`app/src/lib/services/espacos.ts:24`) — é o único caminho, porque a RLS de `perfis` não deixa ler a linha do colega; **"—"** quando `null` |
| Prevista | `formatData(data_prevista)`; vazio quando `null` |

- **Rodapé consolidado (`<tfoot>`):** *"pipeline: R$ X em N oportunidades
  abertas"*, de `totalDoFunil` (§6). É a resposta de uma linha à pergunta que um
  funil existe para responder.
- **Sem cor categórica por estágio.** Dívida 53 (`docs/ROADMAP-EMPRESA.md:2286-2302`,
  aberta, o dono confirmou em 02/09 que fica): a paleta categórica de setor já
  colide com a semântica de dinheiro — *"Vendas" no índice 7 aparece VERMELHO*.
  Estágio ganha **peso tipográfico e ordem**, não cor. A única cor semântica é
  `text-positive`/`text-negative`, e só no total de ganho/perdido, que é dinheiro
  de verdade.
- **Não é kanban, e isso é política, não gosto.** A política de teste vigente é
  *"unit nas puras + UM smoke; nada de simular ponteiro, arrasto, hover"*. O repo
  tem `dnd-kit` (`ArrastarNaHierarquia.tsx`), mas arrastar é justamente o que não
  se prova. **Mudar de estágio é um `<select>` na linha** — um evento `change`,
  que o smoke alcança com um clique. Kanban fica registrado para a fase 2 (§10).
- **Estados, na disciplina de `ProjetosDoEspaco.tsx:122-145`:** `isPending` →
  skeleton `role="status" aria-live="polite"`; `isError` **com `lista.length ===
  0`** → `role="alert"` com **duas frases distintas** — a de tabela ausente e a
  de rede (§9); vazio → frase + (só para o dono) a explicação do que a tela faz.
  Um refetch que falha **não** apaga uma lista que já carregou
  (`ProjetosDoEspaco.tsx:126-130`). Nunca uma tabela pela metade com "—" que se
  lê como fato.
- **Comentário obrigatório no código:** a lista é simples de propósito (uma a
  duas dezenas de negócios); quando passar disso entram busca e paginação — não
  antes. Mesmo comentário que `ProjetosDoEspaco` carrega (dívida 74).

### 7.2b `ClientesDoEspaco.tsx` — a carteira

Mesmo casco, mais simples: nome, e-mail, telefone, nº de oportunidades abertas do
cliente (derivado da lista já carregada — sem consulta nova), e as ações do dono.
Rodapé: *"N clientes"*.

**O aviso de colisão de nome (C3), que é o elemento memorável desta fase:** ao
digitar o nome no diálogo, se `lower(nome)` bater com um cliente já existente, o
formulário mostra, **abaixo do campo e em tom de aviso, nunca de erro**: *"já
existe um cliente com esse nome — confira se não é o mesmo"*, com o nome do
existente ao lado. **O botão de salvar continua habilitado.** É a diferença
entre um sistema que ajuda e um que manda: duas "Padaria Central" reais
coexistem, e quem sabe qual é qual é quem está digitando. A comparação é local,
sobre a lista já carregada — nenhuma consulta nova, nenhuma corrida com o
servidor.

### 7.3 Dados — services e hooks

- **`app/src/lib/services/clientes.ts`** e
  **`app/src/lib/services/oportunidades.ts`**: `Cliente`/`EntradaDeCliente`,
  `Oportunidade`/`EntradaDeOportunidade`, `listar*(espacoId)` com
  `.order('criado_em', { ascending: false })`, `criar*`, `atualizar*` (UPDATE
  parcial pelo spread condicional: campo omitido não mexe na coluna) e `apagar*`.
  A consulta de oportunidades traz o nome do cliente pelo `select` aninhado do
  PostgREST (`cliente:clientes(nome)`), que a FK torna possível.
  **Nenhuma checagem de permissão do lado do app** — o princípio está escrito em
  `app/src/lib/services/hierarquia.ts:9-15`: quem decide é o banco; um `if` daqui
  duplicaria a regra num lugar que o atacante controla.
- **Hooks com `criarHooksCrud(servico, { avisos })`** (`app/src/lib/hooks/crud.ts:97-165`)
  para **as duas** entidades — é a forma que esse helper foi feito para servir, e
  elas ganham de graça o **update otimista com rollback** que `useProjetos` não
  tem: a linha aparece na hora, some se a policy recusar, e o toast explica
  (`crud.ts:110-121`). Os textos vêm declarados uma vez em `AvisosCrud`
  (`app/src/lib/hooks/avisosDeCrud.ts:11-39`).
- **`montarOtimista` próprio, não `baseOtimistaEspaco`.** O helper
  (`crud.ts:51-59`) preenche `criado_em` **e `atualizado_em`**, e nenhuma das duas
  tabelas tem `atualizado_em` (§4.2). São ~5 linhas por entidade: `id:
  crypto.randomUUID()`, `espaco_id` real (nunca placeholder — `crud.ts:43-46`
  explica), `criado_em: new Date().toISOString()`.
- **Chaves `CHAVE_CLIENTES` e `CHAVE_OPORTUNIDADES` locais aos hooks**, **fora**
  de `app/src/lib/query-keys.ts`: aquele arquivo é a fábrica das seis entidades
  financeiras re-chaveadas pela `0024`, e `CHAVE_SETORES`
  (`app/src/lib/hooks/useHierarquia.ts:32`) já vive fora dele. A lista consulta
  `[...CHAVE_X, espacoId]`; `criarHooksCrud` cancela e invalida o **prefixo**
  (`crud.ts:109,120`), o que cobre todos os espaços.

⚠️ **Correção a um ponto da exploração (Q13):** ela mandava `useApagarCliente`
invalidar **as duas** chaves, "mesmo motivo de `useApagarCargo`". **Não se
aplica aqui, e a diferença é o `restrict`.** `cargos` usa `on delete set null`
(`0031:73-79`), então apagar um cargo **muda silenciosamente** linhas de
`espaco_membros` — daí a segunda invalidação. Com `on delete restrict`, um delete
que **sucede** prova que não havia nenhuma oportunidade referenciando o cliente;
não há segunda lista para atualizar. `criarHooksCrud` puro basta, sem wrapper.
*(Borda conhecida: um cache local defasado pode exibir por instantes uma
oportunidade de um cliente que o servidor já não vê como referenciado. Corrige-se
sozinho na próxima invalidação; não vale um wrapper.)*

- **Gating por papel:** o botão "Novo cliente"/"Nova oportunidade" e as ações de
  linha só aparecem para o dono, e **enquanto o vínculo não resolveu, ninguém
  recebe a ação** — `const ehDono = !vinculoPending && vinculo?.papel === 'dono'`,
  exatamente `ProjetosDoEspaco.tsx:46-49`. Nunca oferecer o que a policy pode
  recusar.

### 7.4 Diálogos — `AddClienteDialog.tsx` e `AddOportunidadeDialog.tsx`

Arquivos novos em `app/src/features/empresa/components/`, no molde de
`AddProjetoDialog.tsx` (225 linhas): `Dialog` + `Input` + `InputMoeda` +
`BotaoDestrutivo` do `ConfirmDialog` + `useId` no form + o `useEffect` que
sincroniza campos ao abrir + o objeto `Erros` de validação inline. Modo edição
pré-preenchido. **Excluir nunca é direto no clique** — abre `ConfirmDialog`
(`ProjetosDoEspaco.tsx:58-60,286-293`). Sucesso avisa por toast (regra da fase
Avisos); erro fica inline.

Campos:

- **Cliente:** Nome (obrigatório, `trim` não vazio), E-mail, Telefone,
  Observações. Mais o aviso de colisão de §7.2b.
- **Oportunidade:** Título (obrigatório), **Cliente** (`<select>` da lista já
  carregada — obrigatório, porque `cliente_id` é `NOT NULL`), Estágio
  (`<select>` de `ESTAGIOS` com `rotuloDoEstagio`), Valor estimado
  (`InputMoeda` + `parseValorBRL`/`numeroParaMascara`, ≥ 0), Data prevista
  (`<input type="date">`), Responsável (`<select>` de `membros_do_espaco`,
  opcional), Motivo da perda (texto livre, **só aparece quando o estágio é
  `perdido`**), Observações.
- **Quando o estágio passa a `ganho` ou `perdido`, a UI grava
  `data_fechamento = hojeBrasilISO()`** (`app/src/lib/format.ts`) — o banco não
  policia isso (§4.3).

⚠️ **Colisão de identificador em TypeScript, medida:** `Proposta`,
`PropostaChat`, `PropostaArmazenada` e `TipoProposta` **já existem** e são do
Consultor IA (`app/src/features/consultor/propostas.ts:12-13`,
`app/src/features/consultor/types.ts`), com `TIPOS_PROPOSTA_CONHECIDOS`
exaustivo por construção via `satisfies Record<TipoProposta, true>`. **Nenhum
identificador desta fase pode reusar esses nomes.** O estágio chama-se `proposta`
**no enum do banco**; o tipo TS é `EstagioOportunidade`, e não existe tipo
`Proposta` nesta fase.

### 7.5 Tipagem

`app/src/types/database.ts` ganha `clientes` e `oportunidades` com
`Row`/`Insert`/`Update` cada, ao lado de `projetos` (`:211-216`), com o docblock
de uma linha que o arquivo usa (molde `:61-64`).

## 8. Testes — política vigente do projeto

Política: **unit nas puras + unit de migration em PGlite + UM smoke de browser.**
Nada de simular ponteiro, arrasto ou hover.

⚠️ **Regra dura em todo `expect` negativo: âncora positiva na mesma prova.**
(`C:\Users\felip\.claude\projects\C--Users-felip\memory\feedback_teste_verde_falso.md`
— cinco verdes falsos numa noite). "Não aparece" só vale acompanhado de "e o que
devia aparecer, apareceu".

### 8.1 Unit das puras — `app/tests/comercial.spec.ts`

- `oportunidadeAberta`: `lead`/`qualificado`/`proposta` → `true`; `ganho` e
  `perdido` → `false` **e** os três abertos continuam `true` na mesma prova.
- `totalDoFunil` **em centavos**: três oportunidades com centavos que quebram em
  float (ex.: 0,07 + 0,07 + 0,07) somam exato; uma `ganho` e uma `perdido` na
  mesma lista **não** entram na soma **e** `quantidadeAbertas` continua contando
  as abertas certas.
- `agruparPorEstagio`: um estágio sem nenhuma oportunidade **continua na lista,
  com `itens: []` e `totalCent: 0`** — **e** os grupos cheios mantêm a contagem e
  o subtotal certos (âncora positiva). Ordem igual à de `ESTAGIOS`.
- `rotuloDoEstagio`: os cinco valores devolvem rótulo não vazio e distinto.

### 8.2 Migration em PGlite — `app/tests/migration-0052.spec.ts`

Molde enxuto de `app/tests/migration-0051.spec.ts` (`bancoComMigrationsReais`,
`criarUsuario`, `comoUsuario`, `erroDe`, de `app/tests/helpers/pglite-rls.ts`),
tudo sob o papel `authenticated` — a policy é o único lugar desta fase onde um
erro não aparece na tela.

**Quatro casos**, três da política + o quarto por exigência do conselho:

1. **membro comum do mesmo espaço LÊ** o cliente e a oportunidade do dono
   (âncora positiva, molde `migration-0051.spec.ts:59`);
2. **dono cria, edita e apaga** os dois — ciclo completo de CRUD (molde `:75`),
   **apagando a oportunidade ANTES do cliente** (a ordem importa por causa do
   `restrict`; é o caso 4 que prova a ordem inversa), incluindo os `check`
   barrando lixo: título vazio → `23514`, `'NaN'::numeric` → `23514`;
3. **membro comum NÃO escreve** — `insert`/`update`/`delete` recusados
   (**`42501`**) **e o dono continua conseguindo na mesma prova** (molde `:109`);
4. 🔴 **`delete from clientes` com oportunidade viva devolve `23001`**
   (`restrict_violation`) — **e**, depois de apagada a oportunidade, o mesmo
   delete **sucede** (âncora positiva).

⚠️ **O caso 4 DEVE nascer vermelho.** Escrever a asserção **antes** de a FK
existir na `0052`: sem a constraint, o delete sucede e o teste falha. Só então
acrescentar a FK. É a única forma de provar que o `23001` vem da FK que esta fase
criou, e não de outra coisa. **E é `23001`, não `23503`** — `23503` é
`foreign_key_violation`; `RESTRICT` imediato levanta `restrict_violation`. A
`0049:25` afirma `23503` para `restrict`, e essa linha descreve o cenário dela
(FKs preexistentes), não este; medido em PGlite pelo conselho.

*Nota:* a dívida **69** (`docs/ROADMAP-EMPRESA.md:2398`) registra que `projetos`
ficou sem prova de isolamento entre espaços, cascade e rollback, por corte do
dono em 03/09. **Esta fase mantém o mesmo teto de casos** — não é hora de
reabrir um corte que o dono fez. Isolamento entre espaços, cascade de `espacos` e
o `0052_down.sql` ficam na mesma dívida, agora com duas tabelas a mais.

### 8.3 UM smoke de browser — `app/tests/visual-empresa/comercial.spec.ts`

Rede mockada no molde de `app/tests/visual-empresa/metas-de-receita.spec.ts:67-80`
(`page.clock.setFixedTime` + `page.route` por endpoint), acrescentando
`**/rest/v1/clientes*` e `**/rest/v1/oportunidades*`. `goto` em
`/__preview/empresa-comercial`, **um clique** para trocar de sub-aba.

Asserções:

1. a aba monta e a topbar diz **"Comercial"** (prova que `TopbarEmpresa` derivou
   o título da nav, sem cair no fallback `'Empresa'` — §7.0);
2. o cliente mockado aparece na sub-aba Clientes;
3. a oportunidade mockada aparece **sob o grupo do estágio dela**, e a de estágio
   `ganho` **não** está sob "Lead" (âncora positiva junto: ela está sob "Ganho");
4. o rodapé do pipeline soma **só as abertas**, no valor exato.

Sem formulário, sem arrasto, sem Painel.

### 8.4 Ajuste obrigatório: as 13 asserções de contagem da navegação

Uma 10ª aba quebra **13 asserções cravadas em 5 arquivos** — medido por grep, não
presumido. Trabalho mecânico (9→10 e 8→9), **tarefa própria do plano**, não
surpresa no fecho:

| Arquivo | Linhas | Hoje |
|---|---|---|
| `app/tests/visual/empresa-shell.spec.ts` | `:46` e o loop de `:47` | `toHaveCount(9)` + `for (i < 9)` — e o **nome do teste** (`:38`) diz "os nove itens" |
| `app/tests/visual-empresa/nav-retratil.spec.ts` | `:40`, `:61`, `:180`, `:252` | 4× `toHaveCount(9)` |
| `app/tests/visual-empresa/nav-gaveta.spec.ts` | `:164`, `:273` | 2× `toHaveCount(9)` |
| `app/tests/visual-empresa/nav-por-permissao.spec.ts` | `:71`, `:103` | `toHaveCount(8)` e `toHaveCount(9)` |
| `app/tests/visual-empresa/paleta.spec.ts` | `:182`, `:190`, `:212`, `:219` | 8, 8, 9, 9 |

⚠️ **O 8 e o 9 têm significados diferentes** e não se ajustam com um
find-and-replace: `nav-por-permissao.spec.ts:71` e `paleta.spec.ts:182,190` medem
a nav **sem** Hierarquia (usuário sem `gerir_pessoas`, `itensDeNavegacao.ts:70-72`)
— esses viram **9**; os demais medem **com** Hierarquia e viram **10**. O
comentário de `empresa-shell.spec.ts:43-45`, que narra a história do número,
ganha a linha do Comercial.

### 8.5 Refactor mínimo da fase — `ehTabelaAusente`

`ehTabelaAusente` (`PGRST205`/`PGRST204`/`42P01`) hoje mora em
`app/src/lib/projetos.ts:89-92`, mas é genérica e a aba Comercial precisa dela
pelo mesmo motivo (§9). **Extrair para `app/src/lib/tabelaAusente.ts` e
re-exportar de `lib/projetos.ts`**, para `app/tests/projetos.spec.ts` continuar
verde sem edição. ~10 linhas.

### 8.6 A tradução do erro — `mensagemDoBanco`

`mensagemDoBanco` (`app/src/lib/onboarding.ts:285-334`) é a fonte única de
tradução e passa a traduzir **`23001` e `23503`**:

> *"Este cliente tem oportunidades registradas — encerre-as antes de apagar."*

⚠️ **Com uma guarda que o conselho não especificou e a auto-revisão exigiu**, por
um fato medido: `mensagemDoBanco` é chamada de **sete** telas diferentes
(`OnboardingPage.tsx:182`, `CategoriasDoSetor.tsx:330`, `CriacaoInline.tsx:136`,
`DialogoCriarFuncionario.tsx:106,454`, `EditorDeCargo.tsx:164,173`,
`EstadosDaTela.tsx:23`, `ProjetosDoEspaco.tsx:84`), e `23503` **já é um código
que outras coisas produzem** — a FK composta da `0031` no vínculo de funcionário,
traduzida hoje na Edge Function (`app/tests/criar-funcionario.spec.ts:781-789`
mantém um tripwire sobre isso), e `espacos.ts:52`. Uma tradução cega de `23503`
faria a tela de cargos falar em "oportunidades".

**Portanto a condição é o código E o nome da constraint**, que o Postgres inclui
na mensagem (`… violates foreign key constraint "fk_oportunidade_cliente" …`) e
o PostgREST repassa:

```ts
if ((codigo === '23001' || codigo === '23503') && bruta.includes('fk_oportunidade_cliente')) {
  return 'Este cliente tem oportunidades registradas — encerre-as antes de apagar.';
}
```

(`bruta` já é lida em `onboarding.ts:320-323`; o bloco novo entra depois dela,
antes do `return bruta`.) Um teste unit cobre os dois códigos com o nome da
constraint (positivo) **e** um `23503` de outra constraint devolvendo a mensagem
crua (a âncora que prova que a guarda funciona).

### 8.7 Portão de fecho, que não se corta

`npm run lint` (zero avisos `jsx-a11y`), `npm run build`, e as três suítes **em
série, uma por vez** — **nunca `npm test`**, que roda as três juntas: a contenção
pelo mesmo dev server produziu 174 e 128 falsas falhas em 27/08 e **uma** falha
sensível a tempo em 28/08 (`CLAUDE.md`). Ler a linha `N failed` da saída e
**nunca** o exit code de um `| tail` (que é o do `tail`, sempre 0).

**Duas coisas a medir antes de assumir, não a herdar do roadmap:**

- **`--text-muted` do `.tema-empresa`:** o roadmap se contradiz — `:1061` diz
  consertado em 28/08, e as seções de dívida em `:2421` seguem com os valores
  velhos e a dívida aberta. Como todo eyebrow desta aba usa `text-text-muted`,
  **medir `index.css` antes**.
- **`visual-empresa/eixo-saida-entrada.spec.ts:155`** cai em strict-mode
  violation por dois links homônimos. **Pré-existente e já registrada**: não
  consertar dentro desta fase e **não contar como regressão** no fecho.

## 9. Degradação — a `0052` NÃO vai a produção nesta fase

**Mesma regra da `0051` (dívida 70, `docs/ROADMAP-EMPRESA.md:2408`): aplicar em
produção exige autorização explícita do dono na hora, naquela conversa.** Commit
e push não implicam aplicação. A ordem vigente é **não publicar**.

**A fila de migrations locais não aplicadas passa a DUAS: `0051` e `0052`.** Isso
é fato a registrar, não impedimento — o padrão de degradação já existe e se
reusa:

- Enquanto a tabela não existir em produção, o PostgREST responde `PGRST205`; a
  aba mostra o cartão **"A carteira de clientes ainda não foi publicada nesta
  empresa. Fale com quem cuida do sistema."** (molde literal de
  `ProjetosDoEspaco.tsx:131-135`, que distingue essa frase da de rede) e
  **esconde os botões de cadastro**. Feio, honesto, sem tela branca.
- O mecanismo é `ehTabelaAusente` (§8.5).

Quando o dono autorizar, o rito é o da spec de Projetos §8, sem atalho:

1. **Ensaio a seco primeiro** — imprimir a lista de instruções que o aplicador
   separou e conferir **uma a uma** contra o arquivo. Foi assim que se pegou a
   `0019` descartando em silêncio todo comando precedido de comentário (14
   reportadas, 24 reais) — teria criado a tabela sem RLS, com o log dizendo
   "sucesso".
2. **Instrução por instrução**, conferindo `rowCount` de cada uma, dentro de
   `BEGIN/COMMIT` (o pooler 5432 é session mode). **Nunca o arquivo inteiro numa
   query só** — a `0018` respondeu COMMIT ok sem mudar nada.
3. **Prova por comportamento depois, não por log:** reler o banco (as duas
   tabelas existem, `relrowsecurity` ligado, as **oito** policies em `pg_policy`,
   o enum com cinco valores em `pg_enum`) e, pelo PostgREST, um `select` que
   devolve lista e um `insert` como não-dono que devolve `42501`.
4. Arquivo em **ASCII puro** (§4), pooler `aws-1-sa-east-1`, credenciais pelo
   `tail -1` do arquivo de credenciais (o primeiro `sbp_` é o revogado).

**Ordem:** front e migration andam juntos, e ambos sob a ordem ativa de não
publicar.

## 10. Fase 2 — registrada, não desenhada

Nada aqui é desenho; nasce de brainstorm próprio quando o dono escolher.

1. **Histórico de estágio** — `oportunidade_eventos (oportunidade_id, estagio_de,
   estagio_para, em, por)`, append-only. É o que `4.6` (negociação) realmente
   pede e o que destrava "tempo médio por etapa" e "taxa de conversão por etapa".
   **O `uq_oportunidades_espaco_id` já nasce nesta migration como alvo** (§4.3).
   Ficou fora agora porque é uma terceira tabela, um terceiro conjunto de
   policies e **um trigger novo** — e este repo tem cicatriz de trigger
   (`trg_preencher_setor`, e a `0024` do corpo plpgsql que não acompanha
   `rename column`).
2. **"Criar projeto a partir desta oportunidade ganha"** — **um botão, não um
   gatilho.** Liga o setor 4 ao setor 7 já entregue: pré-preenche `projetos.nome`
   com o título e `projetos.receita_prevista` com o `valor_estimado`. Barato,
   alto valor de demo, zero risco de banco.
3. **`transacoes.cliente_id`** — a ponte para Faturamento (`10`) e para a régua
   de cobrança (`12.2`), hoje bloqueada por falta de contraparte. FK composta
   `(espaco_id, cliente_id) → clientes (espaco_id, id)` com
   `on delete set null (cliente_id)` na forma de lista (molde `0031:97-103`) — o
   `uq_clientes_espaco_id` já é o alvo.
4. **`documento` (CPF/CNPJ)** com validação por `app/src/lib/documento.ts`,
   **mais** a decisão de mascaramento e o `unique` parcial por documento. É a
   dívida que C4 abriu, e ela **não é só uma coluna**: é decidir se CPF de
   cliente PF pode ser lido por todo membro ou precisa de RPC, como `perfis`
   precisou.
5. **`endereco`/`municipio`** — o que `10.4` e `11.4` vão exigir (C5).
6. **Atividades / follow-up** (`4.6`), kanban com arrastar (`dnd-kit` já está no
   repo), estágios configuráveis por empresa (só se um cliente real reclamar dos
   cinco fixos), e `taxaDeConversao` (§6).

### 10.1 Por que "ganho" não gera nada automaticamente — com o motivo CERTO

- **Não é que gerar um lançamento pendente seja impossível.** A linha rápida de
  Lançamentos já grava `efetivada: false` desde a Fase 4 (§2.2).
- **O impedimento real é o gatilho `trg_preencher_setor`**
  (`supabase/migrations/0031_vinculo_e_setor_na_transacao.sql:115-159`, gatilho em
  `:156-159`): ele carimba `transacoes.setor_id` com o setor de **quem inseriu**,
  `BEFORE INSERT`, sempre. Uma oportunidade fechada por um vendedor geraria um
  título a receber carimbado no setor **Comercial** — e esse título entraria na
  DRE e no recorte por setor como receita de Comercial, não de onde ela pertence.
  Escrever automaticamente na tabela mais quente do banco, através de um gatilho
  que ninguém desta fase controla, é a definição de efeito colateral não
  desenhado.
- **Criar um projeto automaticamente** é tentador (`projetos.receita_prevista`
  casa com `valor_estimado`), mas automático levanta: o que acontece se o dono
  apaga o projeto? se a oportunidade volta de `ganho` para `proposta`? Duas
  linhas acopladas sem tabela de ligação são duas fontes da mesma verdade.
- **Nada automático mantém a fase 1 sem nenhuma escrita fora das suas próprias
  duas tabelas** — o mesmo princípio que fez a spec de Projetos declarar em
  maiúsculas *"`transacoes` NÃO é tocada"*.

## 11. Riscos

1. **As 13 asserções de contagem da nav** (§8.4). O mais provável e o mais barato
   de evitar. Sem a tarefa nomeada, a fase entrega a suíte vermelha.
2. **Fila de duas migrations não aplicadas** (`0051` + `0052`). Ambas as abas
   degradam com o cartão honesto; nenhuma tela branca (§9).
3. **Escrita só do dono** (§5) — o risco mais provável de ser **cobrado**, porque
   oportunidade se mexe todo dia. Reversível em uma migration de três policies.
4. **Funil visível a escopo `setor`** (§5) — dívida 72 repetida com dado mais
   sensível. Desenho declarado, não vazamento.
5. **Cadastro provisório de cliente** (C5) — `endereco`/`municipio` custarão
   `ALTER TABLE` + retrabalho de tela em Faturamento. Custo aceito de propósito;
   escrito no cabeçalho da migration para ninguém descobrir lendo código.
6. **Nome não único** (C3) — clientes duplicados vão existir, e esta fase **não
   entrega ferramenta de mesclar**. O aviso de §7.2b é prevenção, não conserto.
7. **`supabase/schema.sql` continua desatualizado** (reflete até a `0025`) e a
   lacuna cresce com mais duas tabelas. PARTE 7 do roadmap; não bloqueia.
8. **`gate-frontend-design.sh` não foi encontrado em 01/09** (dívida 7). Escrever
   `frontend-design` no brief das tarefas de UI; **não confiar no hook**.

## 12. Dívidas novas que esta fase registra

Entram em `docs/ROADMAP-EMPRESA.md` na numeração **77–85** (a última hoje é a
76), na seção nova *"Da fase Comercial — clientes e oportunidades (03/09)"*, mais
a nota de correção na dívida 19.

| # | Resumo |
|---|---|
| 77 | A `0052` não está aplicada em produção; a fila passa a **duas** |
| 78 | `documento` (CPF/CNPJ) fora da fase 1 — RLS por linha e CPF de cliente PF; junto, mascaramento e `unique` parcial |
| 79 | Cliente é cadastro **provisório**: `endereco`/`municipio` de `10.4`/`11.4` custarão `ALTER TABLE` + retrabalho |
| 80 | Nome não único: colisão é aviso, não bloqueio — e não há ferramenta de mesclar clientes |
| 81 | Escrita só do dono, sem `gerir_comercial` — o mais provável de ser cobrado |
| 82 | Funil transversal: escopo `setor` vê todas as oportunidades com valores (dívida 72 repetida, dado mais sensível) |
| 83 | Fase 2 do Comercial, o pacote inteiro (§10) |
| 84 | Sem `atualizado_em` nas duas tabelas novas (mesma razão da dívida 75) |
| 85 | `docs/MAPA-DE-PROCESSOS.md:112-114` ainda repete a leitura vencida da dívida 19 (*"nada grava `efetivada: false`"*) |

## 13. Decisões tomadas sem o dono — formato entrevista

> **Como usar esta seção.** Cada bloco é uma pergunta que teria ido a
> `AskUserQuestion` se ele estivesse presente. **Está tudo `assumido, revisar na
> volta do dono`.** Reverter qualquer uma antes da implementação é barato;
> depois, o custo está anotado em cada uma.

---

**1. Cliente é tabela própria, ou o nome do cliente é um campo de texto dentro da
oportunidade?**
· Assumido: **tabela própria** (conselho C1).
· Descartado: `cliente_nome text`, e também a "terceira via" de `cliente_id`
nullable.
· Por quê: a contagem de §3 — **4 de 4** telas futuras precisam de chave estável.
· Custo de reverter **depois** de implementar: alto (migration de backfill
texto→FK por casamento de string).

---

**2. `documento` (CPF/CNPJ) entra na fase 1?**
· Assumido: **não** (conselho C4).
· Descartado: `documento` opcional validado por `lib/documento.ts` (era a Q2 da
exploração).
· Por quê: RLS é por linha; CPF de cliente PF ficaria legível por todo membro —
a regra que obrigou a RPC `membros_do_espaco`.
· Custo de reverter: baixo hoje (uma coluna), **mas a pergunta junto é a difícil**
— quem pode ver CPF de cliente.

---

**3. Nome de cliente é único por espaço?**
· Assumido: **não**; colisão vira **aviso** na UI (conselho C3).
· Descartado: `unique (espaco_id, lower(nome))`, que era a recomendação da
exploração (Q3).
· Por quê: duas "Padaria Central" reais coexistem; `unique` viraria um fato do
mundo em erro sem conserto pelo produto.
· Custo de reverter: baixo (o índice já existe, só trocar para `unique` — mas
falharia se já houver duplicata).

---

**4. O que acontece ao apagar um cliente que tem oportunidades?**
· Assumido: **`on delete restrict`**, traduzido em `mensagemDoBanco`.
· Descartado: `cascade` (apagaria o histórico de negócios ganhos) e trigger
`security definer` no molde da `0049` (seria cargo cult: lá havia cinco FKs
preexistentes; aqui uma FK que nasce agora).
· Nuance a conferir com ele: **o erro é `23001`, não `23503`** — a `0049:25` diz
`23503` e descreve outro cenário.

---

**5. Ganho gera algo automaticamente?**
· Assumido: **nada automático**; o botão manual "criar projeto a partir desta
oportunidade" é o primeiro candidato da fase 2.
· Por quê: o gatilho `trg_preencher_setor` carimbaria o título a receber no setor
de quem inseriu, poluindo a DRE (§10.1). **Não é "impossível" — é "prematuro pelo
motivo certo".**

---

**6. Quem cria e edita: só o dono, ou um verbo `gerir_comercial`?**
· Assumido: **só o dono**. Lê qualquer membro.
· 🔴 **É a decisão desta spec com maior chance de ele reverter**, e a única que eu
esperaria ver revertida: um projeto se cadastra por trimestre; **uma oportunidade
um vendedor mexe todo dia**. Se houver equipe comercial de verdade, isto é
inviável na semana 1.
· Custo de reverter: **UMA migration reescrevendo três policies** — nenhum dado
migra. Se ele disser "abra para o cargo", a fase muda pouco.

---

**7. Onde a aba mora, e como o funil aparece?**
· Assumido: **aba nova "Comercial"** (10ª, fim do grupo `operacao`), sub-abas
**Clientes | Oportunidades**, default `oportunidades`; **tabela agrupada por
estágio**, não kanban.
· Descartado: sub-aba dentro de uma aba existente (não há onde caiba — Orçamento
acabou de encher com três sub-abas e é do grupo *análise*); e kanban, **por
política de teste**, não por gosto.
· Custo de reverter: baixo (é UI), mas mexe nas 13 asserções de §8.4.

---

**8. `data_fechamento` existe, e o banco policia a combinação com `estagio`?**
· Assumido: a coluna **existe** (sem ela, "ganhamos R$ X este mês" é impossível);
o banco **não** policia; a UI preenche.
· Por quê: o UPDATE parcial deste repo grava campo a campo, e um check acoplado
devolveria `23514` num update que só move o estágio.

---

**9. Duas decisões menores que a auto-revisão desta spec tomou, e que divergem da
exploração** *(marcadas para ele não descobrir lendo código)*:
· **`useApagarCliente` NÃO invalida a chave de oportunidades** — sob `restrict`,
um delete que sucede prova que não havia dependentes (§7.3). A exploração mandava
invalidar as duas.
· **A tradução de `23503` é guardada pelo nome da constraint** — `mensagemDoBanco`
serve sete telas e `23503` já é produzido por outras FKs (§8.6). Sem a guarda, a
tela de cargos falaria em "oportunidades".
· E um corte: **`taxaDeConversao` não entra** — nada na UI a exibe, e a métrica
honesta depende do histórico de estágio (fase 2).

## 14. Fecho

Portão verde (§8.7), `RETOMAR-AQUI.md` e a memória da temporada atualizados, as
dívidas 77–85 registradas (§12). **Push e aplicação em produção só com o dono
mandando** — a ordem vigente é não publicar, e há **duas** migrations locais na
fila.

No relatório final, um roteiro manual de 5 passos para ele: cadastrar um cliente,
tentar cadastrar outro com o mesmo nome e ver o **aviso** (não o bloqueio), criar
uma oportunidade e movê-la de estágio pelo `<select>`, conferir o rodapé do
pipeline mudando quando ela vira `ganho`, e tentar apagar o cliente com a
oportunidade viva para ver a frase do `23001`.

E, antes de qualquer coisa na volta dele: **a §13**.
