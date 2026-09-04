-- supabase/migrations/0054_vendas.sql
-- ============================================================================
-- 0054 -- VENDAS (fase 1): pedido com itens, desconto sob alcada e parcelas a
-- receber.
--
-- Abre o setor 5 do mapa de processos. Microprocessos `5.1` pedido de venda,
-- `5.3` desconto sob alcada e `5.4` condicao/parcelamento. Spec:
-- docs/superpowers/specs/2026-09-04-vendas-fase1-design.md
--
-- ATENCAO -- ESTA E A PRIMEIRA MIGRATION QUE FAZ O SISTEMA ESCREVER SOZINHO EM
-- `transacoes` -- a tabela de dinheiro que esta em producao com dado real.
-- Duas funcoes `security definer` (que IGNORAM RLS) tocam nela: uma insere N
-- linhas, a outra APAGA. Leia as guardas antes de mexer em qualquer uma.
--
-- OITO AVISOS QUE PRECISAM ESTAR AQUI, e nao em documento a parte:
--
-- 1. DEPENDE DA 0053, QUE TEM DE TER RODADO ANTES, EM OUTRA TRANSACAO. O verbo
--    `aprovar_desconto` e usado aqui (funcao `aprovar_pedido`); usar um valor de
--    enum na MESMA transacao em que ele foi acrescentado e o erro 55P04. A 0053
--    existe so para isso, e o cabecalho dela diz para nao acrescentar nada.
--
-- 2. `pedido_parcelas.transacao_id` E FK SIMPLES, e nao composta por espaco.
--    Todas as outras FKs desta migration sao compostas `(espaco_id, x)`. Esta
--    NAO PODE SER: `transacoes` nao tem `unique`/`primary key` cobrindo
--    `(espaco_id, id)` -- so a primaria simples `id` e o unico parcial de
--    deduplicacao sobre `(espaco_id, origem_metadata->>'dedupe_key')`. A forma
--    composta abortaria esta migration inteira com 42830 ("there is no unique
--    constraint matching given keys"), antes de qualquer linha rodar.
--    ATENCAO -- E A SAIDA NAO E CRIAR `unique (espaco_id, id)` EM `transacoes`: indice
--    unico novo na maior tabela do banco, em producao, e exatamente a operacao
--    que esta fase existe para evitar. O que segura a integridade de espaco no
--    lugar da constraint: `pedido_parcelas` NAO TEM POLICY DE ESCRITA (aviso 4),
--    as duas unicas escritoras nascem os dois lados do MESMO `espaco_id` (o da
--    linha travada na guarda 2), e o caso 3 de app/tests/migration-0054.spec.ts
--    prende a invariante `transacoes.espaco_id = pedido_parcelas.espaco_id`.
--
-- 3. `criado_por` E NULLABLE, com `on delete set null`, DE PROPOSITO. A tentacao
--    de por `not null` num campo de autoria e grande e o custo so aparece meses
--    depois: `not null` obrigaria `on delete restrict` na FK para `auth.users`, e
--    isso QUEBRA `auth.admin.deleteUser` -- a armadilha inteira do Bloco B2 da
--    0032 (0032:451-463). O `default auth.uid()` fica; o `not null` nunca entra.
--
-- 4. `pedido_parcelas` NAO TEM POLICY DE ESCRITA -- nem insert, nem update, nem
--    delete. RLS ligada = deny-default. Uma parcela editavel a mao e a porta
--    lateral para mudar o valor de um recebivel sem passar por alcada nenhuma.
--    ATENCAO: o `grant select` sozinho e FRAGIL pelo motivo escrito no CLAUDE.md
--    -- uma reexecucao da 0016 (`grant ... on all tables ... to authenticated`)
--    devolve insert/update/delete a tabela SEM ERRO NENHUM. A protecao real e a
--    AUSENCIA DE POLICY, nao o grant.
--
-- 5. O GATILHO DE IMUTABILIDADE NAO USA `pg_trigger_depth()`. A 0032:465-467
--    usa, e la o caminho legitimo e uma acao referencial (sempre aninhada,
--    profundidade 2). Aqui o caminho legitimo e `cancelar_pedido()`, uma RPC
--    chamada DIRETO pelo PostgREST: o update dela roda em profundidade 1, sobre
--    uma linha cujo `old.status` e 'aprovado' -- indistinguivel do usuario que o
--    gatilho existe para barrar. Copiar o discriminador da 0032 aqui faria o
--    gatilho abortar a propria funcao de cancelamento. O discriminador e a GUC
--    LOCAL `vendas.motor` CONJUGADA com a forma exata da transicao.
--
-- 6. `preencher_setor_da_transacao()` NAO E REPUBLICADA. Por ela passa TODO
--    lancamento manual do app; um bug ali quebra o sistema inteiro, nao so
--    Vendas. O problema que ela cria nesta fase (com `pedidos.setor_id` nulo ela
--    grava o setor DO APROVADOR, anulando a D5 em silencio) e desfeito pela
--    GUARDA 9a de `aprovar_pedido`: um update de correcao nas linhas que a
--    propria funcao acabou de inserir. Funciona porque `trg_preencher_setor` e
--    `before INSERT` e nada mais (0031:156-159) -- um update NAO o dispara -- e
--    porque o unico `before update` de `transacoes` e `trg_autoria_imutavel`
--    (0032:509-512), que olha EXCLUSIVAMENTE `criado_por` (0032:484-497).
--
-- 7. NENHUMA POLICY DE `transacoes` E TOCADA. As duas brechas historicas deste
--    repo nasceram exatamente de reescrever policy dessa tabela: o achado C1
--    (0032:274-284) e o achado I1 (0032:315-367). A D5 se resolve inteiramente
--    do lado de `pedidos`.
--
-- 8. SEM `atualizado_em` nas tres tabelas: o gatilho `set_atualizado_em` e
--    aplicado por LISTA FIXA (schema.sql:449) que nao inclui tabela nova --
--    coluna sem gatilho e coluna que mente. Mesma escolha da 0051 e da 0052.
--
-- ARQUIVO EM ASCII PURO, sem acento em lugar nenhum -- inclusive nos
-- `comment on`. Ver a armadilha da 0018 no CLAUDE.md. HA texto acentuado a
-- gravar aqui (as mensagens de erro das funcoes) e ele vai em escape Unicode
-- `U&'...\00E7...'`, no molde da 0039.
--
-- PG 17.6 (Supabase). Idempotente (`if not exists` / `drop policy if exists` /
-- `create or replace`). Aplicar em producao instrucao por instrucao, dentro de
-- BEGIN/COMMIT, com ensaio a seco impresso -- ver as duas armadilhas da 0018 e
-- da 0019 no CLAUDE.md.
-- ============================================================================


-- === Bloco A: o enum de status ==============================================
-- CREATE TYPE novo + uso na MESMA transacao e PERMITIDO: a 0030 cria
-- `escopo_cargo` em :41 e usa em :80, mesmo arquivo; a 0052 faz o mesmo com
-- `estagio_oportunidade`. O 55P04 e sobre ALTER TYPE ADD VALUE em enum
-- EXISTENTE -- e por isso que o verbo `aprovar_desconto` teve de ir na 0053.
--
-- ATENCAO: A ORDEM DOS VALORES E CONTRATO DE APRESENTACAO. `STATUS_PEDIDO` de
-- app/src/lib/vendas.ts espelha esta ordem valor a valor. Acrescentar valor NO
-- MEIO depois exigiria `alter type ... add value ... before`, e ai sim vale o
-- 55P04, em migration propria.
--
-- Cada valor significa uma coisa mecanica, nao decorativa:
--  - rascunho  -- editavel, NENHUMA transacao existe;
--  - aprovado  -- congelado, e as transacoes do Bloco E existem;
--  - cancelado -- congelado, e as transacoes PENDENTES foram removidas.
do $$ begin
  create type public.status_pedido as enum ('rascunho', 'aprovado', 'cancelado');
exception when duplicate_object then null;
end $$;


-- === Bloco B: `pedidos` =====================================================
create table if not exists public.pedidos (
  id              uuid        primary key default gen_random_uuid(),
  espaco_id       uuid        not null references public.espacos (id) on delete cascade,
  cliente_id      uuid        not null,
  oportunidade_id uuid        not null,
  conta_id        uuid        not null,
  -- D5: A QUE SETOR ESTA VENDA PERTENCE. Escolhido por quem cria o rascunho,
  -- com o setor do autor como sugestao na tela. E DESTA coluna que a aprovacao
  -- carimba `transacoes.setor_id` -- NAO o setor de quem aprovou, para que
  -- clicar em "Aprovar" nao mova a receita de lugar.
  -- NULLABLE: autor sem setor (o caso do DONO, cujo vinculo nasce sem setor_id,
  -- 0029:338-339) e ninguem escolheu e um estado LEGITIMO. A consequencia
  -- assumida: a linha some da visao de todo escopo `setor`, e por isso a tela
  -- sugere o setor do autor -- para que a borda seja rara, nao o caminho comum.
  -- ATENCAO: A COLUNA SO E SEGURA COM A TRAVA DO WITH CHECK DO BLOCO G. Sem ela, quem
  -- tem escopo `proprios` empurra receita para dentro de QUALQUER setor pela
  -- porta do pedido, coisa que `transacoes_insert` (0032:309-312) nao deixa
  -- fazer pela porta do lancamento.
  setor_id        uuid,
  -- Nulo em rascunho; carimbado na aprovacao. Numerar na criacao obrigaria a
  -- "consumir" um numero por rascunho abandonado, e sequencia de pedido com
  -- buraco e a primeira coisa que um contador pergunta.
  numero          integer,
  status          public.status_pedido not null default 'rascunho',
  -- PERCENTUAL, e nao valor absoluto: teto de desconto no mundo real e
  -- percentual ("ate 10%"), e valor absoluto tornaria a alcada da fase 2
  -- incomparavel entre pedidos de tamanhos diferentes.
  desconto_pct    numeric(5,2) not null default 0
                    check (desconto_pct >= 0 and desconto_pct <= 100)
                    check (desconto_pct <> 'NaN'::numeric),
  observacoes     text,
  -- CONDICAO COMERCIAL (5.4). Mora AQUI, no rascunho, porque `pedido_parcelas`
  -- so nasce na aprovacao (o Bloco G nao lhe da policy de escrita). Sem esta
  -- coluna o rascunho nao teria onde guardar o "30/60" e `aprovar_pedido`, que
  -- recebe UM UNICO argumento de proposito, nao teria de onde ler os prazos.
  -- Array de dias e nao texto: texto obrigaria o plpgsql a parsear string, uma
  -- TERCEIRA implementacao da mesma regra.
  -- ATENCAO: `array_position(x, null) is null` e a forma de dizer "sem nulo dentro do
  -- array" em check: `0 <= all (array[null])` devolve NULL, e check com
  -- resultado NULL PASSA. Mesmo genero da armadilha do `NaN >= 0`.
  -- Os checks NAO cobrem repeticao nem ordem (exigiriam subconsulta, proibida
  -- em check): quem fecha isso e a guarda 8a de `aprovar_pedido`, com 22023.
  condicao_dias   integer[]   not null default array[0]
                    check (cardinality(condicao_dias) between 1 and 12)
                    check (0 <= all (condicao_dias))
                    check (3650 >= all (condicao_dias))
                    check (array_position(condicao_dias, null) is null),
  criado_por      uuid                 default auth.uid(),
  aprovado_por    uuid,
  aprovado_em     timestamptz,
  cancelado_em    timestamptz,
  criado_em       timestamptz not null default now()
);

comment on table public.pedidos is
  'Pedido de venda (setor 5 do mapa, microprocessos 5.1, 5.3 e 5.4). Nasce de uma oportunidade GANHA; aprovado, vira N contas a receber em transacoes.';
comment on column public.pedidos.setor_id is
  'D5: o setor da VENDA, escolhido por quem cria o rascunho. E daqui que aprovar_pedido carimba transacoes.setor_id -- nao do setor de quem aprovou. Nulo e estado legitimo.';
comment on column public.pedidos.numero is
  'Nulo em rascunho. Carimbado por aprovar_pedido, sob o unique parcial uq_pedidos_numero -- colisao concorrente devolve 23505 e o app retenta.';
comment on column public.pedidos.condicao_dias is
  'Dias de vencimento a partir da data da APROVACAO ("30/60" = {30,60}). 0 e a vista. Tres camadas validam: interpretarCondicao na tela, os checks aqui, e a guarda 8a de aprovar_pedido (dia repetido, 22023).';
comment on column public.pedidos.criado_por is
  'NULLABLE com on delete set null, igual a transacoes.criado_por. not null quebraria auth.admin.deleteUser -- ver o aviso 3 do cabecalho.';

-- === Bloco B1: as FKs de `pedidos` ==========================================
-- FORMA DE LISTA DE COLUNAS (PG 15+) -- molde 0031:97-103, com o porque da
-- forma em 0031:67-72. A FK composta e o que impede um pedido de apontar para
-- cliente/oportunidade/conta/setor de OUTRO espaco.
do $$ begin
  alter table public.pedidos
    add constraint fk_pedido_cliente
    foreign key (espaco_id, cliente_id) references public.clientes (espaco_id, id)
    on delete restrict;
exception when duplicate_object then null;
end $$;

-- O alvo `uq_oportunidades_espaco_id` foi criado pela 0052:181-182 EXATAMENTE
-- para isto -- a 0052 o chamou de "alvo da fase 2", e esta e a fase.
do $$ begin
  alter table public.pedidos
    add constraint fk_pedido_oportunidade
    foreign key (espaco_id, oportunidade_id) references public.oportunidades (espaco_id, id)
    on delete restrict;
exception when duplicate_object then null;
end $$;

-- ATENCAO: `restrict`, e NAO o `cascade` que `transacoes_conta_fkey` usa
-- (schema.sql:231-232). Apagar uma conta que tem pedido nao pode sumir com o
-- pedido.
do $$ begin
  alter table public.pedidos
    add constraint fk_pedido_conta
    foreign key (espaco_id, conta_id) references public.contas (espaco_id, id)
    on delete restrict;
exception when duplicate_object then null;
end $$;

-- D5. Mesma forma que `transacoes.setor_id` usa (0031:97-103): apagar um setor
-- nao pode apagar o pedido -- a venda fica sem setor e a DRE volta a nao
-- recorta-la.
do $$ begin
  alter table public.pedidos
    add constraint fk_pedido_setor
    foreign key (espaco_id, setor_id) references public.setores (espaco_id, id)
    on delete set null (setor_id);
exception when duplicate_object then null;
end $$;

-- Sem FK composta: `auth.users` nao tem `espaco_id` para casar -- mesmo padrao
-- de `transacoes.criado_por` (0023) e `oportunidades.responsavel_id` (0052).
do $$ begin
  alter table public.pedidos
    add constraint fk_pedido_criado_por
    foreign key (criado_por) references auth.users (id) on delete set null;
exception when duplicate_object then null;
end $$;

do $$ begin
  alter table public.pedidos
    add constraint fk_pedido_aprovado_por
    foreign key (aprovado_por) references auth.users (id) on delete set null;
exception when duplicate_object then null;
end $$;

-- === Bloco B2: os indices de `pedidos` ======================================
-- Alvo de FK composta da fase 2 (comissao por pedido). Custa uma linha agora e
-- poupa uma migration inteira depois -- precedente 0030:71-72, 0051:74-75,
-- 0052:181-182.
create unique index if not exists uq_pedidos_espaco_id on public.pedidos (espaco_id, id);

-- A numeracao e por espaco, e o nulo do rascunho nao pode colidir: unique
-- PARCIAL, so sobre linha numerada.
create unique index if not exists uq_pedidos_numero
  on public.pedidos (espaco_id, numero) where numero is not null;

-- UM pedido VIVO por oportunidade. Parcial em `status <> cancelado` de
-- proposito: cancelar libera a oportunidade para um pedido novo, e o historico
-- do cancelado nao atrapalha. Colisao devolve 23505.
create unique index if not exists uq_pedidos_oportunidade_viva
  on public.pedidos (espaco_id, oportunidade_id)
  where status <> 'cancelado'::public.status_pedido;

-- Manutencao das FKs de restrict/set null (mesmo raciocinio de 0031:105-111 e
-- 0052:191-192): sem eles, cada delete em clientes/oportunidades/contas/setores
-- varre `pedidos` inteira. NAO sao para a policy.
create index if not exists idx_pedidos_cliente      on public.pedidos (espaco_id, cliente_id);
create index if not exists idx_pedidos_oportunidade on public.pedidos (espaco_id, oportunidade_id);
create index if not exists idx_pedidos_conta        on public.pedidos (espaco_id, conta_id);
create index if not exists idx_pedidos_setor        on public.pedidos (espaco_id, setor_id);
-- A lista agrupa/filtra por status.
create index if not exists idx_pedidos_status       on public.pedidos (espaco_id, status);


-- === Bloco C: `pedido_itens` e `pedido_parcelas` ============================
-- `quantidade numeric(14,3)`: servico vendido em hora e fracao ("1,5 h") e o
-- caso comum de uma consultoria; inteiro obrigaria o usuario a mentir. TRES
-- casas, e nao duas, para a quantidade nao ser confundida com dinheiro na
-- leitura.
-- ATENCAO: Em numeric, `NaN >= 0` e VERDADEIRO -- o check de faixa sozinho nao barra
-- NaN. Toda coluna de dinheiro leva o PAR, no molde de 0052:128-131.
create table if not exists public.pedido_itens (
  id             uuid          primary key default gen_random_uuid(),
  espaco_id      uuid          not null references public.espacos (id) on delete cascade,
  pedido_id      uuid          not null,
  ordem          integer       not null default 0,
  descricao      text          not null,
  quantidade     numeric(14,3) not null default 1
                   check (quantidade > 0) check (quantidade <> 'NaN'::numeric),
  valor_unitario numeric(14,2) not null default 0
                   check (valor_unitario >= 0) check (valor_unitario <> 'NaN'::numeric),
  criado_em      timestamptz   not null default now(),
  constraint pedido_itens_descricao_nao_vazia check (length(btrim(descricao)) > 0)
);

comment on table public.pedido_itens is
  'Itens do pedido de venda. O total NUNCA vem do cliente: aprovar_pedido recalcula a partir daqui (guarda 7).';

create table if not exists public.pedido_parcelas (
  id           uuid          primary key default gen_random_uuid(),
  espaco_id    uuid          not null references public.espacos (id) on delete cascade,
  pedido_id    uuid          not null,
  numero       integer       not null check (numero >= 1),
  dias         integer       not null check (dias >= 0),
  vencimento   date          not null,
  -- O valor MATERIALIZADO, calculado no servidor. Nao e derivado na leitura: o
  -- rateio de centavos tem resto, e recalcular a cada consulta e a receita para
  -- duas telas discordarem em um centavo.
  valor        numeric(14,2) not null
                 check (valor >= 0) check (valor <> 'NaN'::numeric),
  -- ATENCAO -- FK SIMPLES para transacoes (id), NAO composta por espaco -- ver o aviso 2
  -- do cabecalho. `on delete set null` e nao cascade: se alguem apagar a
  -- transacao pela tela de Lancamentos, a PARCELA CONTINUA EXISTINDO com
  -- transacao_id nulo, e a tela mostra isso como "recebivel removido". Apagar a
  -- parcela junto destruiria o registro de que o pedido tinha aquela condicao.
  transacao_id uuid references public.transacoes (id) on delete set null,
  criado_em    timestamptz   not null default now(),
  constraint uq_parcela_por_pedido unique (pedido_id, numero)
);

comment on table public.pedido_parcelas is
  'Uma linha por parcela do pedido aprovado, com o recebivel correspondente em transacoes. SEM POLICY DE ESCRITA: so aprovar_pedido e cancelar_pedido escrevem aqui.';
comment on column public.pedido_parcelas.transacao_id is
  'FK SIMPLES para transacoes (id). A composta por espaco e IMPOSSIVEL (42830) e criar um unique novo em transacoes esta proibido -- ver o aviso 2 do cabecalho.';

-- Item e parcela NAO EXISTEM fora do pedido -- e a diferenca entre elas e
-- `oportunidades`, cuja 0052 recusou cascade porque uma oportunidade e historia
-- independente do cliente.
do $$ begin
  alter table public.pedido_itens
    add constraint fk_pedido_item_pedido
    foreign key (espaco_id, pedido_id) references public.pedidos (espaco_id, id)
    on delete cascade;
exception when duplicate_object then null;
end $$;

do $$ begin
  alter table public.pedido_parcelas
    add constraint fk_pedido_parcela_pedido
    foreign key (espaco_id, pedido_id) references public.pedidos (espaco_id, id)
    on delete cascade;
exception when duplicate_object then null;
end $$;

create index if not exists idx_pedido_itens_pedido    on public.pedido_itens (espaco_id, pedido_id);
create index if not exists idx_pedido_parcelas_pedido on public.pedido_parcelas (espaco_id, pedido_id);

-- Sem este indice, cada `delete` em `transacoes` varre `pedido_parcelas`
-- inteira para aplicar o SET NULL. Mesmo raciocinio de 0031:105-111, do lado
-- de ca.
create index if not exists idx_pedido_parcelas_transacao
  on public.pedido_parcelas (transacao_id);


-- === Bloco D: os gatilhos de imutabilidade ==================================
-- Cada um fecha uma fabricacao de precondicao. A licao esta escrita em
-- 0032:432-434: "nao basta perguntar 'existe forma cega deste verbo' -- tambem
-- 'outro verbo consegue FABRICAR a precondicao que este verbo confere'".
--
-- ATENCAO -- O DISCRIMINADOR AQUI NAO PODE SER `pg_trigger_depth()` -- ver o aviso 5 do
-- cabecalho. E a GUC LOCAL `vendas.motor` CONJUGADA com a forma da transicao, e
-- as DUAS pernas sao necessarias, pela mesma doutrina de 0032:471-483:
--  (a) `set_config(..., true)` e LOCAL A TRANSACAO e so existe dentro das duas
--      funcoes desta fase; o PostgREST nao da ao cliente caminho nenhum para
--      definir GUC arbitraria (ele expoe select/insert/update/delete e rpc,
--      nunca SQL livre, e as GUCs que ele injeta vivem sob o prefixo `request.`);
--  (b) sozinha, a perna do sinalizador reabriria a classe inteira PARA DENTRO
--      das proprias funcoes -- um bug futuro em aprovar_pedido() que mexesse
--      noutro pedido aprovado passaria batido. A segunda perna prende a forma
--      EXATA da unica transicao legitima sobre linha nao-rascunho.
-- E nao `current_user`, que e `postgres` nos dois casos porque a funcao e
-- `security definer` (0032:468-469).
create or replace function public.pedido_aprovado_e_imutavel()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- ATENCAO: `raise exception U&'...'` NAO COMPILA -- a gramatica do RAISE exige
  -- um literal simples como formato. Medido no PGlite em 04/09: o CREATE
  -- FUNCTION morre com 42601, "syntax error at or near U&'...'". Todo texto
  -- acentuado desta migration mora numa constante e vai por `'%'`, no molde
  -- literal da 0050:184-195.
  c_congelado constant text := U&'um pedido aprovado n\00E3o pode ser alterado';
begin
  if old.status <> 'rascunho'::public.status_pedido
     and not (
           coalesce(pg_catalog.current_setting('vendas.motor', true), '') = 'on'
       and old.status = 'aprovado'::public.status_pedido
       and new.status = 'cancelado'::public.status_pedido
     ) then
    raise exception '%', c_congelado using errcode = '42501';
  end if;
  return new;
end $$;

comment on function public.pedido_aprovado_e_imutavel() is
  'BEFORE UPDATE em pedidos: recusa qualquer alteracao de linha nao-rascunho. A UNICA excecao e a transicao aprovado -> cancelado vinda de cancelar_pedido, identificada pela GUC LOCAL vendas.motor. NAO usa pg_trigger_depth -- ver o aviso 5 do cabecalho da 0054.';

-- `criado_por` nao muda. Sem ele, quem consegue editar rascunho alheio (o dono)
-- poderia reescrever a autoria -- e `pedidos_update` confere alcada olhando
-- `criado_por`. Mesma classe do roubo de autoria que sobreviveu a TRES versoes
-- da policy de `transacoes`. A excecao da transicao para nulo vinda de gatilho
-- aninhado (pg_trigger_depth > 1) e a acao referencial do `on delete set null`
-- da FK para `auth.users`: sem ela, `auth.admin.deleteUser` volta a estourar
-- 42501 (0032:451-463).
create or replace function public.autoria_do_pedido_e_imutavel()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_autoria constant text := U&'a autoria de um pedido n\00E3o muda';
begin
  if new.criado_por is distinct from old.criado_por
     and not (new.criado_por is null and pg_catalog.pg_trigger_depth() > 1) then
    raise exception '%', c_autoria using errcode = '42501';
  end if;
  return new;
end $$;

comment on function public.autoria_do_pedido_e_imutavel() is
  'BEFORE UPDATE em pedidos: recusa troca de criado_por vinda do usuario. A unica excecao e a acao referencial da FK criado_por -> auth.users (ON DELETE SET NULL), no molde literal de autoria_e_imutavel (0032).';

drop trigger if exists trg_autoria_do_pedido_e_imutavel on public.pedidos;
create trigger trg_autoria_do_pedido_e_imutavel
  before update on public.pedidos
  for each row execute function public.autoria_do_pedido_e_imutavel();

drop trigger if exists trg_pedido_aprovado_e_imutavel on public.pedidos;
create trigger trg_pedido_aprovado_e_imutavel
  before update on public.pedidos
  for each row execute function public.pedido_aprovado_e_imutavel();


-- === Bloco E: `aprovar_pedido` ==============================================
-- ATENCAO -- `security definer` RODA COMO `postgres` E IGNORA RLS. Se a validacao de
-- vinculo falhar ou for esquecida, esta funcao escreve na tabela mais sensivel
-- do sistema em nome de qualquer um, em qualquer espaco. E a categoria de
-- codigo mais perigosa deste repo.
--
-- QUATRO razoes para ela ser `definer`, nenhuma delas "e mais facil":
--  1. atomicidade: inserir N transacoes e marcar o pedido aprovado tem de ser
--     tudo-ou-nada (isto sozinho nao exigiria definer);
--  2. `trg_preencher_setor` (0031) carimbaria o setor DE QUEM INSERIU -- ver o
--     aviso 6 do cabecalho e a guarda 9a;
--  3. o WITH CHECK de `transacoes_insert` exige o verbo `lancar` (0032:307): um
--     vendedor com alcada de desconto e sem `lancar` seria recusado ao aprovar o
--     proprio pedido, e amarrar as duas alcadas e acoplamento que ninguem pediu;
--  4. a idempotencia precisa ser verificada, e a verificacao precisa ser atomica.
--
-- A ORDEM DAS GUARDAS E PARTE DO DESENHO. Molde de `pode_outorgar_cargo` (0039)
-- e das guardas da 0041.
--
-- ATENCAO: PARAMETRO UNICO, DE PROPOSITO: todo `espaco_id` usado daqui em diante vem
-- DA LINHA DO PEDIDO, nunca de parametro. Parametro de espaco e a superficie por
-- onde um chamador escolheria onde escrever -- a forma exata da brecha 1 (0041).
create or replace function public.aprovar_pedido(p_pedido uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- Todo texto acentuado em CONSTANTE, e nunca no RAISE -- ver o comentario em
  -- `pedido_aprovado_e_imutavel`, acima.
  c_sem_sessao    constant text := U&'sess\00E3o ausente';
  c_sem_pedido    constant text := U&'pedido n\00E3o encontrado';
  c_sem_vinculo   constant text := U&'voc\00EA n\00E3o participa desta empresa';
  c_nao_rascunho  constant text := U&'s\00F3 um rascunho pode ser aprovado';
  c_sem_item      constant text := U&'o pedido n\00E3o tem nenhum item';
  c_sem_alcada    constant text :=
    U&'voc\00EA n\00E3o tem al\00E7ada para aprovar este pedido';
  c_outro_setor   constant text := U&'este pedido \00E9 de outro setor';
  c_nao_ganho     constant text :=
    U&'a oportunidade deste pedido ainda n\00E3o foi ganha';
  c_outro_cliente constant text :=
    U&'o cliente do pedido n\00E3o \00E9 o da oportunidade';
  c_dia_repetido  constant text :=
    U&'a condi\00E7\00E3o de pagamento tem dia repetido';

  v_uid        uuid;
  v_pedido     public.pedidos%rowtype;
  v_oport      record;
  v_espaco     uuid;
  v_itens      integer;
  v_total_cent bigint;
  v_dias       integer[];
  v_n          integer;
  v_base_cent  bigint;
  v_resto      bigint;
  v_valor_cent bigint;
  v_data_base  date;
  v_numero     integer;
  v_ids        uuid[] := '{}'::uuid[];
  v_tx         uuid;
  v_cliente    text;
  v_i          integer;
  v_venc       date;
begin
  -- GUARDA 1 -- sessao ausente: fail-closed, nunca `return null` silencioso.
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception '%', c_sem_sessao using errcode = '28000';
  end if;

  -- GUARDA 2 -- a linha do pedido, com `for update` (trava contra dois cliques
  -- simultaneos). Daqui em diante, TODO espaco_id vem desta linha.
  select * into v_pedido from public.pedidos where id = p_pedido for update;
  if not found then
    raise exception '%', c_sem_pedido using errcode = 'P0002';
  end if;
  v_espaco := v_pedido.espaco_id;

  -- GUARDA 3 -- vinculo ATIVO no espaco do pedido. Um membro desligado (0036)
  -- nao aprova nada, mesmo que o cargo dele ainda aponte para um cargo forte.
  if not exists (
    select 1 from public.espaco_membros m
     where m.espaco_id = v_espaco and m.usuario_id = v_uid and m.ativo
  ) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;

  -- GUARDA 4 -- status. Aprovar um pedido aprovado e ERRO, nao noop: silencio
  -- aqui geraria parcelas duplicadas na segunda chamada.
  if v_pedido.status <> 'rascunho'::public.status_pedido then
    raise exception '%', c_nao_rascunho using errcode = '42501';
  end if;

  -- GUARDA 5 -- ha pelo menos um item. Pedido sem item aprovaria um total zero.
  select count(*) into v_itens from public.pedido_itens i where i.pedido_id = p_pedido;
  if v_itens = 0 then
    raise exception '%', c_sem_item using errcode = '42501';
  end if;

  -- GUARDA 6, PERNA 1 -- A ALCADA. E a guarda que a D3 existe para criar.
  --
  -- ATENCAO -- NAO E `if v_pedido.desconto_pct > 0 then ...`. Essa forma -- que a
  -- primeira versao da spec trazia -- deixava QUALQUER MEMBRO aprovar pedido de
  -- TERCEIRO sem desconto, e quebrava a simetria com `cancelar_pedido`, que
  -- sempre exigiu autoria no mesmo caso. Desconto zero dispensa o VERBO (o `5.3`
  -- do mapa e "aprovacao de DESCONTO", nao "aprovacao de pedido"), mas NAO
  -- dispensa a AUTORIA: sem desconto, quem aprova sem verbo nenhum e o proprio
  -- autor, e mais ninguem. Apertar a aprovacao (e nao afrouxar o cancelamento) e
  -- a escolha fail-closed, e aprovar e o lado que GERA DINHEIRO.
  --
  -- ATENCAO: ESTE PREDICADO E LITERALMENTE O MESMO DA GUARDA 3a DE `cancelar_pedido`.
  -- Se um dos dois mudar, o outro muda junto -- e o caso 6 do teste prova os
  -- dois com a mesma tabela de atores.
  --
  -- A perna do dono e REDUNDANTE de proposito (`espacos_onde_posso` ja
  -- curto-circuita para dono, 0032:108-109): fica como blindagem para quando
  -- aquela funcao mudar, a mesma doutrina do "WITH CHECK explicito e blindagem,
  -- nao conserto". E `espacos_onde_posso` JA EXIGE `ativo` (0032:107) -- nao
  -- repetir a checagem aqui, porque duas fontes da mesma verdade divergem.
  if not (
       v_espaco in (select public.espacos_meus_como_dono())
    or v_espaco in (select public.espacos_onde_posso('aprovar_desconto'::public.permissao_cargo))
    or ( v_pedido.desconto_pct = 0 and v_pedido.criado_por = v_uid )
  ) then
    raise exception '%', c_sem_alcada using errcode = '42501';
  end if;

  -- GUARDA 6, PERNA 2 -- O ALCANCE DE SETOR, e ela e OBRIGATORIA.
  -- Sem ela, um gerente com o verbo e escopo `setor` restrito ao setor A aprova
  -- um pedido do setor B e GERA RECEITA LA DENTRO -- contornando exatamente o
  -- recorte que a trava do WITH CHECK (Bloco G) impoe na criacao. O predicado e
  -- o MESMO de `pedidos_insert` e de `transacoes_insert` (0032:311), palavra por
  -- palavra.
  -- A borda: `null is not distinct from null` e verdadeiro, entao quem tambem
  -- nao tem setor passa; quem tem setor X nao decide sobre pedido sem setor, e
  -- precisa de escopo `tudo`. Fail-closed, e o MESMO comportamento da trava de
  -- criacao -- um eixo, uma regra, os tres lugares concordando.
  if not (
       v_espaco in (select public.espacos_escopo_tudo())
    or v_pedido.setor_id is not distinct from (select public.meu_setor_no(v_espaco))
  ) then
    raise exception '%', c_outro_setor using errcode = '42501';
  end if;

  -- GUARDA 6a -- a premissa D2, PELO BANCO: a oportunidade esta `ganho` E e do
  -- MESMO cliente do pedido. Uma leitura so, pela FK composta.
  -- POR QUE NO BANCO E NAO SO NA TELA: uma premissa que so a UI impoe e uma
  -- premissa que o PostgREST nao tem -- foi assim que a brecha 1 aconteceu (a
  -- RPC chamada direto, independente do que a UI filtra). O custo de fechar e
  -- UM select na funcao que ja esta aberta; deixar aberto seria criar recebivel
  -- de negocio nao ganho, ou de um cliente que nao e o do negocio.
  select o.estagio, o.cliente_id into v_oport
    from public.oportunidades o
   where o.espaco_id = v_espaco and o.id = v_pedido.oportunidade_id;
  if not found or v_oport.estagio <> 'ganho'::public.estagio_oportunidade then
    raise exception '%', c_nao_ganho using errcode = '42501';
  end if;
  if v_oport.cliente_id <> v_pedido.cliente_id then
    raise exception '%', c_outro_cliente using errcode = '42501';
  end if;

  -- GUARDA 7 -- RECALCULAR O TOTAL DO LADO DO SERVIDOR, a partir de
  -- `pedido_itens`, ignorando qualquer numero vindo do cliente (que manda so o
  -- id do pedido). TUDO EM CENTAVOS INTEIROS, na mesma ordem de operacoes de
  -- `subtotalCent`/`totalCent` (app/src/lib/vendas.ts): cada item vira centavos
  -- ANTES de somar, e o desconto e arredondado UMA VEZ sobre o subtotal inteiro.
  select coalesce(sum(round(i.quantidade * i.valor_unitario * 100)), 0)::bigint
    into v_total_cent
    from public.pedido_itens i
   where i.pedido_id = p_pedido;
  v_total_cent := v_total_cent
                - round(v_total_cent::numeric * v_pedido.desconto_pct / 100)::bigint;

  -- GUARDA 8a -- dia repetido nao chega ao rateio, e o array entra ORDENADO
  -- (a parcela 1 e sempre o vencimento mais proximo). E a camada 3 da validacao
  -- de formato: o `check` da coluna nao alcanca repeticao nem ordem.
  v_dias := v_pedido.condicao_dias;
  if (select count(distinct d) from unnest(v_dias) as d) <> cardinality(v_dias) then
    raise exception '%', c_dia_repetido using errcode = '22023';
  end if;
  select array_agg(d order by d) into v_dias from unnest(v_dias) as d;

  -- GUARDA 8 -- materializar as parcelas. A DATA-BASE E `current_date` NO
  -- INSTANTE DA APROVACAO, e nao `pedidos.criado_em::date`: (a) a parcela e uma
  -- previsao de caixa, e "30 dias" conta do aceite; (b) `criado_em` faria um
  -- rascunho de duas semanas nascer aprovado com a primeira parcela VENCIDA NO
  -- PASSADO -- dado errado em producao, no primeiro dia.
  v_data_base := current_date;
  v_n         := cardinality(v_dias);
  -- Divisao inteira: os dois operandos sao nao-negativos, entao `/` trunca para
  -- baixo. O RESTO VAI NA PRIMEIRA PARCELA -- quem paga a entrada absorve o
  -- centavo, e e a que o usuario confere primeiro. Mesma regra de
  -- `ratearParcelas`, e o caso da secao 8.4 do teste compara as duas.
  v_base_cent := v_total_cent / v_n;
  v_resto     := v_total_cent - v_base_cent * v_n;

  -- O numero e por espaco, sob o unique parcial `uq_pedidos_numero`.
  select coalesce(max(p.numero), 0) + 1 into v_numero
    from public.pedidos p where p.espaco_id = v_espaco;

  select c.nome into v_cliente
    from public.clientes c
   where c.espaco_id = v_espaco and c.id = v_pedido.cliente_id;

  -- GUARDA 9 -- inserir as transacoes. `setor_id` EXPLICITO = pedidos.setor_id
  -- (D5): o gatilho `trg_preencher_setor` respeita, porque a primeira linha
  -- dele e `if new.setor_id is not null then return new` (0031:123-125).
  for v_i in 1..v_n loop
    v_valor_cent := v_base_cent + (case when v_i = 1 then v_resto else 0 end);
    v_venc       := v_data_base + v_dias[v_i];

    insert into public.transacoes
      (espaco_id, conta_id, valor, tipo, descricao, data, efetivada, setor_id, criado_por)
    values (
      v_espaco,
      v_pedido.conta_id,
      v_valor_cent::numeric / 100,
      'entrada'::public.tipo_transacao,
      'Pedido #' || v_numero || ' - parcela ' || v_i || '/' || v_n
        || coalesce(' - ' || v_cliente, ''),
      v_venc,
      false,
      v_pedido.setor_id,
      v_uid
    )
    returning id into v_tx;

    v_ids := v_ids || v_tx;

    insert into public.pedido_parcelas
      (espaco_id, pedido_id, numero, dias, vencimento, valor, transacao_id)
    values (v_espaco, p_pedido, v_i, v_dias[v_i], v_venc, v_valor_cent::numeric / 100, v_tx);
  end loop;

  -- ATENCAO -- GUARDA 9a -- DESFAZER O GATILHO QUANDO O PEDIDO NAO TEM SETOR.
  -- Com `pedidos.setor_id` NULO o curto-circuito de `preencher_setor_da_transacao`
  -- (0031:123-125) NAO acontece, o espaco da empresa nao e `pessoal`, e
  -- 0031:143-146 grava o setor de `auth.uid()` -- que DENTRO desta funcao e O
  -- APROVADOR. Sem este update, a D5 seria anulada EM SILENCIO: nenhuma
  -- excecao, nenhum aviso, uma receita na DRE do setor errado.
  --
  -- Por que funciona, provado por leitura do gatilho e dos vizinhos dele:
  --  - `trg_preencher_setor` e `before INSERT` e nada mais (0031:156-159) -- um
  --    UPDATE nao o dispara, e nao ha segunda copia dele em `before update`;
  --  - o UNICO `before update` de `transacoes` e `trg_autoria_imutavel`
  --    (0032:509-512), e a funcao dele (0032:484-497) recusa EXCLUSIVAMENTE
  --    troca de `criado_por` -- mexer em `setor_id` passa sem tocar em nada;
  --  - esta funcao e `security definer`, entao o update nao passa por
  --    `transacoes_update` e NENHUMA policy de `transacoes` e lida nem reescrita;
  --  - o `where id = any (...)` usa os ids que a PROPRIA funcao acabou de
  --    inserir -- nenhuma outra linha da tabela e alcancavel por esta instrucao.
  --
  -- E o nulo resultante e ESTADO LEGITIMO, sem excecao: e o mesmo que todo
  -- lancamento manual do dono ja tem hoje. NAO cair para "o primeiro setor do
  -- espaco" (0031:135-146). A consequencia -- a linha some da visao de todo
  -- escopo `setor` -- e aceita, e a tela sugere o setor do autor para que ela
  -- seja rara.
  if v_pedido.setor_id is null then
    update public.transacoes set setor_id = null where id = any (v_ids);
  end if;

  -- GUARDA 10 -- carimbar. A GUC nao e necessaria aqui (old.status e
  -- 'rascunho', o gatilho nem chega ao `if`), mas vai pelo mesmo motivo que o
  -- WITH CHECK explicito existe: blindagem para quando a transicao mudar.
  perform pg_catalog.set_config('vendas.motor', 'on', true);
  update public.pedidos
     set numero       = v_numero,
         status       = 'aprovado'::public.status_pedido,
         aprovado_por = v_uid,
         aprovado_em  = now()
   where id = p_pedido;

  return v_numero;
end $$;

comment on function public.aprovar_pedido(uuid) is
  'Aprova um pedido de venda: recalcula o total no servidor, materializa as parcelas em pedido_parcelas e cria UMA transacao de entrada pendente por parcela, com setor_id vindo de pedidos.setor_id (D5). Devolve o numero carimbado. security definer -- ler as guardas antes de mexer.';

revoke all    on function public.aprovar_pedido(uuid) from public;
revoke all    on function public.aprovar_pedido(uuid) from anon;
grant execute on function public.aprovar_pedido(uuid) to authenticated;


-- === Bloco F: `cancelar_pedido` =============================================
-- `returns integer` -- QUANTAS transacoes foram apagadas -- e nao void/boolean,
-- pelo mesmo motivo que aprovar_pedido devolve o numero carimbado: o chamador
-- precisa de um FATO CONFERIVEL de volta. Zero e resposta legitima (pedido cujas
-- parcelas ja tinham ficado orfas).
--
-- A REGRA: cancelar apaga as transacoes geradas que ainda estao
-- `efetivada = false` E que ninguem editou. Transacao ja efetivada -- ou ja
-- alterada a mao -- NAO e apagada: o cancelamento e recusado com uma frase que
-- diz exatamente qual parcela esta no caminho.
--
-- POR QUE APAGAR, E NAO ESTORNAR COM CONTRA-LANCAMENTO. Um contra-lancamento e
-- o certo em contabilidade (setor 13) e o ERRADO aqui: `transacoes` e o caixa
-- GERENCIAL desta aplicacao, nao um livro-razao; duas linhas de R$ 15.000 que se
-- anulam apareceriam em toda analise de volume, na DRE e na fita de caixa,
-- inflando receita bruta que nunca existiu. A linha que se apaga e uma PREVISAO
-- NAO REALIZADA -- apagar previsao e o comportamento correto.
--
-- POR QUE A RECUSA E FAIL-CLOSED E ATOMICA, e nao "apaga o que da". Cancelamento
-- parcial deixa o pedido cancelado com metade do dinheiro ainda lancado -- o
-- pior estado possivel, porque PARECE resolvido.
create or replace function public.cancelar_pedido(p_pedido uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- Todo texto acentuado em CONSTANTE, e nunca no RAISE -- ver o comentario em
  -- `pedido_aprovado_e_imutavel`, acima.
  c_sem_sessao   constant text := U&'sess\00E3o ausente';
  c_sem_pedido   constant text := U&'pedido n\00E3o encontrado';
  c_sem_vinculo  constant text := U&'voc\00EA n\00E3o participa desta empresa';
  c_nao_aprovado constant text :=
    U&'s\00F3 um pedido aprovado pode ser cancelado';
  c_sem_alcada   constant text :=
    U&'voc\00EA n\00E3o tem al\00E7ada para cancelar este pedido';
  c_outro_setor  constant text := U&'este pedido \00E9 de outro setor';
  c_recebida     constant text :=
    U&' j\00E1 foi recebida; estorne-a antes de cancelar o pedido';
  c_alterada     constant text :=
    U&' foi alterada \00E0 m\00E3o no caixa; ajuste-a antes de cancelar o pedido';

  v_uid      uuid;
  v_pedido   public.pedidos%rowtype;
  v_espaco   uuid;
  v_n        integer;
  v_parcela  record;
  v_tx       record;
  v_ids      uuid[] := '{}'::uuid[];
  v_msg      text;
  v_apagadas integer;
begin
  -- GUARDA 1 -- sessao ausente.
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception '%', c_sem_sessao using errcode = '28000';
  end if;

  -- GUARDA 2 -- a linha, com `for update`. Todo espaco_id vem DELA.
  select * into v_pedido from public.pedidos where id = p_pedido for update;
  if not found then
    raise exception '%', c_sem_pedido using errcode = 'P0002';
  end if;
  v_espaco := v_pedido.espaco_id;

  -- GUARDA 3 -- vinculo ATIVO.
  if not exists (
    select 1 from public.espaco_membros m
     where m.espaco_id = v_espaco and m.usuario_id = v_uid and m.ativo
  ) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;

  -- GUARDA 3z -- O PEDIDO TEM DE ESTAR APROVADO.
  -- Sem ela, chamar a RPC sobre um RASCUNHO o marcaria `cancelado` -- e rascunho
  -- se EXCLUI (`pedidos_delete`), nao se cancela. O estado resultante seria um
  -- pedido cancelado que nunca gerou dinheiro nenhum, poluindo o historico. E
  -- sobre um pedido JA CANCELADO, esta mesma guarda torna a segunda chamada um
  -- ERRO em vez de um noop silencioso -- a mesma doutrina da guarda 4 de
  -- `aprovar_pedido`.
  if v_pedido.status <> 'aprovado'::public.status_pedido then
    raise exception '%', c_nao_aprovado using errcode = '42501';
  end if;

  -- GUARDA 3a, PERNA 1 -- A ALCADA. PREDICADO IDENTICO ao da guarda 6 de
  -- `aprovar_pedido`, palavra por palavra. E dessa identidade que a simetria
  -- deixou de ser so uma afirmacao: as duas funcoes leem a MESMA condicao.
  --
  -- ATENCAO -- SEM ESTA GUARDA, `cancelar_pedido` E ESCALADA DE PRIVILEGIO PELA PORTA
  -- DOS FUNDOS: ela e `security definer`, ignora RLS, e as guardas 1-3 so checam
  -- sessao, existencia e vinculo ativo. Qualquer membro comum chamaria a RPC
  -- direto pelo PostgREST e cancelaria um pedido aprovado pela gerencia,
  -- APAGANDO AS TRANSACOES GERADAS. Cancelar e o inverso de aprovar, e uma
  -- inversa mais barata que a direta e um caminho para desfazer o que nao se
  -- poderia ter feito.
  if not (
       v_espaco in (select public.espacos_meus_como_dono())
    or v_espaco in (select public.espacos_onde_posso('aprovar_desconto'::public.permissao_cargo))
    or ( v_pedido.desconto_pct = 0 and v_pedido.criado_por = v_uid )
  ) then
    raise exception '%', c_sem_alcada using errcode = '42501';
  end if;

  -- GUARDA 3a, PERNA 2 -- O ALCANCE DE SETOR, e ela NAO E ZELO.
  -- Sem ela, um gerente com `aprovar_desconto` e escopo `setor` restrito ao
  -- setor A chama a RPC sobre um pedido do setor B e o `delete` desta funcao
  -- apaga TRANSACOES DO SETOR B -- contornando `transacoes_delete` (0032), que
  -- jamais o deixaria apagar aquelas mesmas linhas pela tela de Lancamentos. E a
  -- forma exata das duas brechas historicas: a autorizacao olhou o objeto
  -- escrito e nao olhou o eixo de onde a autoridade vinha -- aqui o ESCOPO, o
  -- mesmo eixo que a brecha 2 (0047) custou uma migration para fechar.
  if not (
       v_espaco in (select public.espacos_escopo_tudo())
    or v_pedido.setor_id is not distinct from (select public.meu_setor_no(v_espaco))
  ) then
    raise exception '%', c_outro_setor using errcode = '42501';
  end if;

  select count(*) into v_n from public.pedido_parcelas pp where pp.pedido_id = p_pedido;

  -- PRIMEIRA VARREDURA -- so LE. Nada e apagado enquanto houver duvida.
  for v_parcela in
    select pp.numero, pp.valor, pp.vencimento, pp.transacao_id
      from public.pedido_parcelas pp
     where pp.pedido_id = p_pedido and pp.transacao_id is not null
     order by pp.numero
  loop
    select t.id, t.valor, t.data, t.efetivada into v_tx
      from public.transacoes t where t.id = v_parcela.transacao_id;

    -- A parcela pode ter ficado orfa: alguem apagou a transacao pela tela de
    -- Lancamentos e a FK fez `set null`. Isso NAO impede o cancelamento.
    if not found then
      continue;
    end if;

    if v_tx.efetivada then
      v_msg := 'a parcela ' || v_parcela.numero || '/' || v_n || c_recebida;
      raise exception '%', v_msg using errcode = '55000';
    end if;

    if v_tx.valor <> v_parcela.valor or v_tx.data <> v_parcela.vencimento then
      v_msg := 'a parcela ' || v_parcela.numero || '/' || v_n || c_alterada;
      raise exception '%', v_msg using errcode = '55000';
    end if;

    v_ids := v_ids || v_tx.id;
  end loop;

  -- SO ENTAO escreve. O `set null` das parcelas ja viria da FK; o update
  -- explicito e blindagem para quando a acao referencial mudar.
  delete from public.transacoes where id = any (v_ids);
  get diagnostics v_apagadas = row_count;

  update public.pedido_parcelas set transacao_id = null where pedido_id = p_pedido;

  perform pg_catalog.set_config('vendas.motor', 'on', true);
  update public.pedidos
     set status       = 'cancelado'::public.status_pedido,
         cancelado_em = now()
   where id = p_pedido;

  return v_apagadas;
end $$;

comment on function public.cancelar_pedido(uuid) is
  'Cancela um pedido APROVADO e apaga as transacoes pendentes que ele gerou, devolvendo quantas sumiram. Recusa fail-closed e ATOMICA se alguma parcela ja foi recebida ou foi editada a mao. Exige a MESMA alcada e o MESMO alcance de setor que aprovar_pedido exigiu.';

revoke all    on function public.cancelar_pedido(uuid) from public;
revoke all    on function public.cancelar_pedido(uuid) from anon;
grant execute on function public.cancelar_pedido(uuid) to authenticated;


-- === Bloco G: RLS das tres tabelas ==========================================
-- LER: qualquer membro ativo do espaco, como em todas as tabelas de setor
-- (0052:218-221) -- todo mundo ja ve o pedido e as parcelas com valor na aba de
-- Vendas, qualquer que seja o setor. O que o recorte de setor governa e SO a
-- linha na DRE.
-- ESCREVER: diferente de Comercial. Aqui um vendedor precisa criar o proprio
-- pedido, entao a escrita nao e so do dono.
--
-- ATENCAO -- A TRANSICAO `rascunho -> aprovado` NAO E ALCANCAVEL POR POLICY NENHUMA: o
-- `status` aparece nos dois lados (USING e WITH CHECK) preso a 'rascunho'. Quem
-- muda status e aprovar_pedido()/cancelar_pedido(), e so. E deliberado, e e a
-- peca que fecha a regra "um pedido aprovado e imutavel; editar exige cancelar
-- e refazer".
alter table public.pedidos         enable row level security;
alter table public.pedido_itens    enable row level security;
alter table public.pedido_parcelas enable row level security;

drop policy if exists pedidos_select on public.pedidos;
create policy pedidos_select on public.pedidos
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));

-- CRIAR RASCUNHO: qualquer membro ativo, com autoria fixada, status travado E
-- SETOR TRAVADO.
-- `status = 'rascunho'` no WITH CHECK e o que impede alguem inserir um pedido JA
-- APROVADO, pulando aprovar_pedido() e toda a alcada junto.
drop policy if exists pedidos_insert on public.pedidos;
create policy pedidos_insert on public.pedidos
  for insert to authenticated
  with check (
    espaco_id in (select public.espacos_meus())
    and criado_por = (select auth.uid())
    and status = 'rascunho'::public.status_pedido
    -- ATENCAO -- A TRAVA DA D5, E ELA NAO PODE FALTAR. Hoje ninguem escolhe o setor de
    -- uma transacao: `transacoes_insert` (0032:309-312) so deixa escopo `tudo`
    -- gravar setor diferente do proprio. Como `pedidos.setor_id` vira
    -- `transacoes.setor_id` na aprovacao, sem esta perna um membro de escopo
    -- `proprios` passaria a empurrar receita para dentro de QUALQUER setor pela
    -- porta do pedido -- exatamente o eixo que a policy de lancamento fecha.
    -- O predicado abaixo e o MESMO de 0032:311, palavra por palavra.
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or setor_id is not distinct from (select public.meu_setor_no(espaco_id))
    )
  );

-- EDITAR: so o proprio rascunho, e ele CONTINUA rascunho depois. O dono tem
-- perna propria (ele edita rascunho de qualquer um).
-- USING e WITH CHECK explicitos: o Postgres ja aplicaria o USING a linha nova se
-- o WITH CHECK fosse omitido -- escrever os dois e BLINDAGEM, nao conserto.
drop policy if exists pedidos_update on public.pedidos;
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
    -- rascunho seria a PORTA LATERAL para mover a venda de setor. A trava do
    -- insert sozinha nao a fecha.
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or setor_id is not distinct from (select public.meu_setor_no(espaco_id))
    )
  );

drop policy if exists pedidos_delete on public.pedidos;
create policy pedidos_delete on public.pedidos
  for delete to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and status = 'rascunho'::public.status_pedido
    and ( criado_por = (select auth.uid())
          or espaco_id in (select public.espacos_meus_como_dono()) )
  );

-- `pedido_itens`: as QUATRO policies, delegadas ao pai por `exists` -- a forma
-- que a 0040 ja usa para `aportes` herdarem visibilidade de `metas`. O predicado
-- e o MESMO nas tres de escrita (uma copia por policy e como se descobre, meses
-- depois, que uma delas esqueceu um eixo).
--
-- ATENCAO: SEM A PERNA `p.status = 'rascunho'` NO INSERT E NO DELETE, o pedido aprovado
-- deixa de ser imutavel PELA PORTA DA FILHA: acrescentar um item de R$ 50.000 a
-- um pedido ja aprovado nao muda as transacoes ja geradas, mas faz a tela mostrar
-- um total que nao corresponde ao dinheiro lancado -- e a coluna "quem aprovou"
-- passa a mentir sobre o que foi aprovado.
drop policy if exists pedido_itens_select on public.pedido_itens;
create policy pedido_itens_select on public.pedido_itens
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and exists (
      select 1 from public.pedidos p
       where p.espaco_id = pedido_itens.espaco_id
         and p.id        = pedido_itens.pedido_id
    )
  );

drop policy if exists pedido_itens_insert on public.pedido_itens;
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

drop policy if exists pedido_itens_update on public.pedido_itens;
create policy pedido_itens_update on public.pedido_itens
  for update to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and exists (
      select 1 from public.pedidos p
       where p.espaco_id = pedido_itens.espaco_id
         and p.id        = pedido_itens.pedido_id
         and p.status    = 'rascunho'::public.status_pedido
         and ( p.criado_por = (select auth.uid())
               or p.espaco_id in (select public.espacos_meus_como_dono()) )
    )
  )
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

drop policy if exists pedido_itens_delete on public.pedido_itens;
create policy pedido_itens_delete on public.pedido_itens
  for delete to authenticated
  using (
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

-- ATENCAO -- `pedido_parcelas`: UMA policy, e ela e de SELECT. Nenhuma de escrita, de
-- proposito -- ver o aviso 4 do cabecalho. RLS ligada + deny-default e o que
-- protege; o grant do Bloco H nao.
drop policy if exists pedido_parcelas_select on public.pedido_parcelas;
create policy pedido_parcelas_select on public.pedido_parcelas
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and exists (
      select 1 from public.pedidos p
       where p.espaco_id = pedido_parcelas.espaco_id
         and p.id        = pedido_parcelas.pedido_id
    )
  );


-- === Bloco H: grants, e eles vao DEPOIS de qualquer martelo =================
-- A 0016 fez `grant ... on all tables ... to authenticated`. Qualquer reexecucao
-- dela (ou do bloco de grants do schema.sql) desfaz revoke feito antes. Regra do
-- CLAUDE.md: grant fino sempre DEPOIS do martelo, no mesmo bloco.
grant select, insert, update, delete on public.pedidos         to authenticated;
grant select, insert, update, delete on public.pedido_itens    to authenticated;
grant select                         on public.pedido_parcelas to authenticated;
revoke all on public.pedidos         from anon;
revoke all on public.pedido_itens    from anon;
revoke all on public.pedido_parcelas from anon;


-- === Bloco I: o cargo Admin ganha o DECIMO verbo ============================
-- O Admin protegido (0050) cobre o enum INTEIRO por desenho -- e o proprio nome
-- do teste que guarda isso: "os verbos do Admin cobrem o enum INTEIRO"
-- (app/tests/migration-0050.spec.ts). A 0050 escreve os verbos A MAO (o brief
-- exigia explicito), e o custo declarado disso e que um `alter type ... add
-- value` NAO entra sozinho no Admin: quem acrescenta verbo tem de vir aqui.
-- A 0053 acrescentou `aprovar_desconto`; esta e a migration que o concede.
--
-- SAO DOIS LUGARES, e os dois precisam da mudanca -- exatamente como a 0050
-- tinha dois (o Bloco C, para espaco NOVO, e o Bloco D, retroativo):
--  1. o BACKFILL abaixo, para os Admins que ja existem;
--  2. a REPUBLICACAO de `criar_espaco_empresa`, para os espacos que ainda vao
--     nascer -- `create or replace function` substitui o corpo INTEIRO, e a
--     lista de verbos e uma constante DENTRO dele (licao da 0024/0028/0033).
--     Nessa republicacao a constante deixa de ser lista literal e passa a ser
--     `enum_range` -- o porque, por extenso, esta no comentario dela.
--
-- ATENCAO: NENHUM VERBO E CITADO POR NOME NESTE BLOCO alem de
-- `aprovar_desconto`, e isso NAO e estilo. `permissoes.spec.ts` varre
-- `supabase/migrations/` procurando cada verbo fora de comentario; uma lista
-- literal aqui daria "ponto de aplicacao" de MENTIRA a `anexar_nota`, que esta
-- declarado como INERTE_POR_DECISAO, e o teste "a excecao declarada continua
-- sendo verdade" ficaria vermelho. E exatamente por isso que a 0050 esta na
-- lista DECLARACOES daquele arquivo (permissoes.spec.ts:143-154) -- e a 0054
-- NAO pode entrar la, porque ela e o ponto de aplicacao REAL de
-- `aprovar_desconto` (a funcao `aprovar_pedido`, Bloco E).
--
-- So o cargo PROTEGIDO e tocado. Cargo do cliente e escolha dele, e sobrescrever
-- escolha do cliente por migration e o que produziu o I3 (0050).
update public.cargos
   set permissoes = permissoes || 'aprovar_desconto'::public.permissao_cargo
 where protegido
   and not ('aprovar_desconto'::public.permissao_cargo = any (permissoes));

-- ATENCAO: `create or replace function` substitui o corpo INTEIRO -- nao existe
-- "alter function so uma clausula" (licao da 0024/0028/0033). O corpo abaixo foi
-- copiado byte a byte da versao EM VIGOR (v6, 0050 bloco C -- conferido com um
-- grep por "function public.criar_espaco_empresa" em supabase/migrations/*.sql:
-- nenhuma migration entre a 0050 e esta redefiniu a funcao). Muda SO UMA coisa:
-- a constante c_perms_admin, que deixa de ser uma lista literal de nove verbos
-- e passa a ser o enum inteiro (enum_range) -- ver o comentario dela abaixo.
create or replace function public.criar_espaco_empresa(
  p_nome text,
  p_cnpj text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_nao_auth constant text := U&'n\00E3o autenticado';
  c_ja_membro constant text :=
    U&'Voc\00EA j\00E1 administra ou participa de uma empresa no Volt. N\00E3o '
    || U&'\00E9 poss\00EDvel criar outro espa\00E7o de empresa pela mesma conta.';
  c_nome     constant text := U&'Informe o nome da empresa.';
  c_cnpj_obrigatorio constant text := 'Informe o CNPJ da empresa.';
  c_cnpj     constant text := U&'CNPJ inv\00E1lido.';
  c_colisao  constant text :=
    U&'Essa empresa j\00E1 est\00E1 cadastrada no Volt. Fale com quem '
    || U&'administra a conta para receber acesso.';
  c_limite_espacos constant text :=
    U&'Muitos espa\00E7os de empresa criados hoje. Tente novamente amanh\00E3.';

  -- O ENUM INTEIRO, e nao uma lista literal. NADA aqui vem de default: o
  -- default da tabela e `proprios` + 3 verbos, que para um Admin seria um cargo
  -- mentindo sobre o que e.
  --
  -- ATENCAO -- ESTA LINHA MUDOU NA 0054, E O PORQUE PRECISA ESTAR ESCRITO. A
  -- 0050 escrevia os nove verbos A MAO (0050:197-204), e declarava o custo:
  -- "um alter type ... add value futuro NAO entra sozinho no Admin". A 0053
  -- acrescentou o decimo verbo e esse custo foi cobrado -- para conceder UM
  -- verbo, seria preciso REPUBLICAR ESTA FUNCAO DE 170 LINHAS byte a byte, em
  -- producao, de novo, a cada verbo novo, para sempre. Republicar funcao de
  -- producao e a operacao que a 0024 documenta como perigosa; repeti-la por
  -- rotina e acumular risco sem ganho.
  --
  -- `enum_range` diz a MESMA coisa que a lista dizia, sem o custo: o Admin e
  -- `nivel 1`, `escopo tudo`, `protegido` -- ele E o enum inteiro por desenho, e
  -- e isso que o proprio nome do teste guardiao afirma ("os verbos do Admin
  -- cobrem o enum INTEIRO", app/tests/migration-0050.spec.ts).
  --
  -- E o guardiao NAO se perde: a lista fixa continua existindo, so que DO LADO
  -- DO TESTE. No dia em que o enum crescer, aquele teste fica vermelho do mesmo
  -- jeito e obriga alguem a decidir -- que e a garantia que a 0050 queria. O que
  -- se perde e so a republicacao obrigatoria desta funcao.
  --
  -- ATENCAO: NAO transformar isto num `check` DENTRO da migration -- ai sim a
  -- reaplicacao dela quebraria no dia seguinte ao verbo novo (0050:250-254).
  -- Isto e o VALOR gravado no cargo, avaliado a cada chamada, nao uma assercao.
  c_perms_admin constant public.permissao_cargo[] :=
    enum_range(null::public.permissao_cargo);

  v_uid  uuid;
  v_nome text;
  v_cnpj text;
  v_id   uuid;
  v_janela_dia       date;
  v_contagem_espacos int;
  v_cargo_admin      uuid;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception '%', c_nao_auth using errcode = '28000';
  end if;

  -- FECHO DE SEGURANCA (rodada de correcao 1) -- ENCARECE a amplificacao,
  -- NAO a elimina (texto corrigido na rodada de correcao 2 -- ver
  -- "HONESTIDADE SOBRE O ALCANCE" no cabecalho do arquivo: remover o
  -- funcionario do espaco zera o vinculo dele e reabre a porta). Cada conta
  -- criada ganha cota PROPRIA de espacos/contas, entao um atacante que crie
  -- N espacos de empresa multiplica a superficie por N. Quem JA e membro de
  -- algum espaco NAO-PESSOAL (dono OU funcionario) nao passa daqui. Um
  -- admin master recem-cadastrado NAO e membro de espaco nenhum neste
  -- momento -- e esta propria chamada que cria o primeiro vinculo dele; so
  -- o espaco PESSOAL (que todo usuario ja tem, via `handle_new_user`) nao
  -- entra no `exists` abaixo (`e.pessoal = false`). Cedo de proposito: antes
  -- do teto, para nao gastar linha da tabela de contagem com um chamador
  -- que ja seria recusado de qualquer jeito.
  if exists (
    select 1
      from public.espaco_membros m
      join public.espacos e on e.id = m.espaco_id
     where m.usuario_id = v_uid
       and e.pessoal = false
  ) then
    raise exception '%', c_ja_membro using errcode = '55000';
  end if;

  -- Teto de espacos de empresa por usuario, por dia (Parte 2 da 0029). No
  -- mesmo lugar em que `definir_cpf` (0021, bloco J) faz o rate limit dela
  -- -- antes de qualquer validacao de nome/CNPJ. A mensagem diz QUANDO
  -- tentar de novo ("amanha") e NAO expoe a contagem alheia. NAO e peso
  -- morto atras do fecho acima -- o ciclo "admin remove o funcionario, a
  -- conta tenta de novo" alcanca este teto de verdade; ver "HONESTIDADE
  -- SOBRE O ALCANCE" no cabecalho do arquivo.
  v_janela_dia := current_date;

  delete from public.espacos_empresa_criados
   where janela < v_janela_dia - 1;

  insert into public.espacos_empresa_criados as e (usuario_id, janela, contagem)
  values (v_uid, v_janela_dia, 1)
  on conflict (usuario_id, janela)
    do update set contagem = e.contagem + 1
  returning e.contagem into v_contagem_espacos;

  if v_contagem_espacos > 3 then
    raise exception '%', c_limite_espacos using errcode = '54000';
  end if;

  v_nome := btrim(coalesce(p_nome, ''));
  if v_nome = '' then
    raise exception '%', c_nome using errcode = '22023';
  end if;

  -- CNPJ agora OBRIGATORIO (Parte 1 da 0029, decisao do dono em 2026-08-16).
  -- Antes: `p_cnpj is null or btrim(p_cnpj) = ''` gravava `v_cnpj := null` e
  -- seguia -- era exatamente a porta que deixava qualquer usuario logado
  -- criar espaco de empresa sem nenhum rastro de CNPJ. So a AUSENCIA/DV
  -- errado bloqueia aqui; a SITUACAO cadastral (baixada/inapta/nula) e
  -- checagem do app, nao desta RPC -- ver o cabecalho do arquivo.
  if p_cnpj is null or btrim(p_cnpj) = '' then
    raise exception '%', c_cnpj_obrigatorio using errcode = '22023';
  end if;

  -- Normalizacao identica a `normalizarDocumento` do bundle: fora tudo que nao
  -- for alfanumerico, e MAIUSCULO. Gravar cru e normalizado e o que faz o indice
  -- unico funcionar (com mascara, "11.222.333/0001-81" e "11222333000181"
  -- seriam duas empresas).
  v_cnpj := upper(regexp_replace(p_cnpj, '[^0-9A-Za-z]', '', 'g'));
  if not coalesce(public.cnpj_dv_valido(v_cnpj), false) then
    raise exception '%', c_cnpj using errcode = '22023';
  end if;

  begin
    insert into public.espacos (nome, pessoal, cnpj, razao_social)
    values (v_nome, false, v_cnpj, null)
    returning id into v_id;
  exception when unique_violation then
    -- SEM `using errcode`: cai em P0001, o mesmo balde de qualquer falha
    -- generica. Ver o cabecalho deste bloco.
    raise exception '%', c_colisao;
  end;

  -- -- O cargo Admin (0050) -------------------------------------------------
  -- Antes do vinculo, porque a FK COMPOSTA `fk_membro_cargo` (0031:73-79) exige
  -- que o par (espaco_id, cargo_id) ja exista. Os QUATRO campos vao explicitos:
  --  - nivel 1     -- o mais forte (0044: MENOR = MAIS FORTE). Com o default 5,
  --                   um gerente de nivel 2 com `gerir_cargos` apagaria este
  --                   cargo pela RLS da 0047 (`nivel_alvo > meu_nivel`);
  --  - escopo tudo -- o default e `proprios`, que mentiria sobre o cargo;
  --  - permissoes  -- o ENUM INTEIRO, nunca os tres do default;
  --  - protegido   -- a marca que o gatilho le.
  -- O espaco acabou de nascer, entao nao ha como colidir com
  -- `uq_cargos_nome_por_espaco`.
  insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel, protegido)
  values (v_id, 'Admin', 'tudo'::public.escopo_cargo, c_perms_admin, 1, true)
  returning id into v_cargo_admin;

  insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id)
  values (v_id, v_uid, 'dono'::public.papel_espaco, v_cargo_admin);

  -- -- Promove o CRIADOR para conta de trabalho (0033, T9a item 1) ----------
  -- Sem isto `perfis.tipo_conta` continuava 'pessoal' para sempre e a porta
  -- de empresa expulsava quem acabou de criar a empresa (`podeEntrar`,
  -- `app/src/lib/modo.ts`). Dentro da MESMA transacao: se algo abaixo
  -- lancar, a promocao reverte junto -- nao existe "promovido" para uma
  -- empresa que nao chegou a existir.
  update public.perfis set tipo_conta = 'trabalho' where id = v_uid;

  -- -- Seed PJ, PROVISORIO (v2, 0024) -----------------------------------------
  -- No espaco NOVO (`v_id`), nunca no pessoal do criador.
  insert into public.categorias (espaco_id, nome, icone, cor, tipo)
  values
    (v_id, 'Vendas',                          'shopping-cart', '#16a34a', 'receita'),
    (v_id, U&'Servi\00E7os prestados',        'briefcase',     '#0ea5e9', 'receita'),
    (v_id, 'Fornecedores',                    'shopping-bag',  '#f97316', 'despesa'),
    (v_id, U&'Sal\00E1rios e pr\00F3-labore', 'hand-coins',    '#8b5cf6', 'despesa'),
    (v_id, 'Impostos e taxas',                'landmark',      '#ef4444', 'despesa'),
    (v_id, 'Aluguel e contas',                'building-2',    '#eab308', 'despesa'),
    (v_id, U&'Opera\00E7\00E3o',              'wrench',        '#06b6d4', 'despesa');

  insert into public.contas (espaco_id, nome, tipo, icone, cor, saldo_inicial, incluir_no_saldo_geral)
  values (v_id, 'Caixa', 'carteira', 'wallet', '#6d5efc', 0, true);

  return v_id;
end;
$$;

comment on function public.criar_espaco_empresa(text, text) is
  'Cria um espaco de empresa (pessoal = false), cria o cargo ADMIN protegido '
  '(v7, 0054 -- nivel 1, escopo tudo, TODO o enum de verbos, protegido) e torna '
  'o chamador dono JA COM esse cargo, PROMOVE o chamador para '
  'perfis.tipo_conta = trabalho (v5, 0033) e semeia o plano de contas MINIMO e '
  'PROVISORIO de PJ (7 categorias + conta Caixa) no espaco novo. v6 (0050): '
  'cargo Admin protegido, nivel 1, escopo tudo. v4 (0029): CNPJ obrigatorio, '
  'teto de 3 espacos/dia, fecho de seguranca contra quem ja e membro de espaco '
  'nao-pessoal. v3 (0028): mensagem de colisao. v2 (0024): seed PJ.';

revoke all    on function public.criar_espaco_empresa(text, text) from public;
revoke all    on function public.criar_espaco_empresa(text, text) from anon;
grant execute on function public.criar_espaco_empresa(text, text) to authenticated;


-- === Bloco J: auto-verificacao ==============================================
-- Molde de 0047:150-196. Aplicar migration nao e prova de que ela fez efeito --
-- a 0018 respondeu COMMIT ok e nao mudou nada (CLAUDE.md).
do $$
declare
  v_func   int;
  v_ruim   int;
  v_bom    int;
  v_pol    int;
  v_admin  int;
begin
  select count(*) into v_func
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname in ('aprovar_pedido', 'cancelar_pedido');
  if v_func <> 2 then
    raise exception '0054: esperava as 2 funcoes de pedido, achei %', v_func;
  end if;

  select count(*) into v_ruim
    from information_schema.routine_privileges
   where routine_schema = 'public'
     and routine_name in ('aprovar_pedido', 'cancelar_pedido')
     and grantee in ('PUBLIC', 'anon');
  if v_ruim <> 0 then
    raise exception '0054 repetiu o erro da 0046: PUBLIC/anon com EXECUTE (% linhas)', v_ruim;
  end if;

  select count(*) into v_bom
    from information_schema.routine_privileges
   where routine_schema = 'public'
     and routine_name in ('aprovar_pedido', 'cancelar_pedido')
     and grantee = 'authenticated';
  if v_bom <> 2 then
    raise exception '0054 incompleta: esperava 2 grants para authenticated, achei %', v_bom;
  end if;

  select count(*) into v_pol
    from pg_policies where schemaname = 'public' and tablename = 'pedidos';
  if v_pol <> 4 then
    raise exception '0054: esperava 4 policies em pedidos, achei %', v_pol;
  end if;

  select count(*) into v_pol
    from pg_policies where schemaname = 'public' and tablename = 'pedido_itens';
  if v_pol <> 4 then
    raise exception '0054: esperava 4 policies em pedido_itens, achei %', v_pol;
  end if;

  -- A PROTECAO REAL de pedido_parcelas e esta contagem: UMA policy, e de select.
  select count(*) into v_pol
    from pg_policies where schemaname = 'public' and tablename = 'pedido_parcelas';
  if v_pol <> 1 then
    raise exception '0054: pedido_parcelas tem de ter UMA policy (select), achei %', v_pol;
  end if;

  select count(*) into v_admin
    from public.cargos
   where protegido
     and not ('aprovar_desconto'::public.permissao_cargo = any (permissoes));
  if v_admin <> 0 then
    raise exception '0054: % cargos protegidos ficaram sem aprovar_desconto', v_admin;
  end if;
end $$;
