-- supabase/migrations/0052_comercial.sql
-- ============================================================================
-- 0052 -- COMERCIAL (fase 1): carteira de clientes + funil de oportunidades
--
-- Abre o setor 4 do mapa de processos (Comercial -- CRM e prospeccao), que nao
-- tinha cobertura nenhuma: um grep por cliente/lead/oportunidade em
-- `supabase/` inteiro devolvia UM match, e era prosa num README.
-- Microprocessos `4.1` captacao de leads, `4.2` qualificacao, `4.5` (so o
-- VALOR da proposta) e `4.7` registro de ganho ou perda. Spec:
-- docs/superpowers/specs/2026-09-03-comercial-fase1-design.md
--
-- TRES AVISOS QUE PRECISAM ESTAR AQUI, e nao em documento a parte:
--
-- 1. CADASTRO PROVISORIO. `clientes` da fase 1 e o minimo para o funil.
--    `endereco`/`municipio`, que `10.4` (emissao da fatura) e `11.4` (emissao
--    da NFS-e) vao exigir, chegam por ALTER TABLE + retrabalho de tela. O
--    cadastro DEFINITIVO e o `5.5` do mapa. Isto e escolha, nao esquecimento.
--
-- 2. `documento` (CPF/CNPJ) FICOU DE FORA DE PROPOSITO. Sob RLS le-todos-do-
--    espaco, o CPF de um cliente PESSOA FISICA ficaria legivel por todo membro.
--    RLS e por LINHA, nao por coluna -- a mesma regra que obrigou a RPC
--    `security definer` `membros_do_espaco` a nao vazar CPF junto com o nome.
--    Volta na fase 2, junto com mascaramento e unique parcial.
--
-- 3. FUNIL TRANSVERSAL. Nao ha `setor_id` aqui: um funcionario de escopo
--    `setor` ve TODAS as oportunidades da empresa, com valores. E desenho, nao
--    vazamento -- a linha inteira pode ser lida e nao ha dado pessoal nela (ver
--    o aviso 2). Consequencia assumida por escrito.
--
-- ARQUIVO EM ASCII PURO, sem acento em lugar nenhum -- inclusive nos
-- `comment on`. Ver a armadilha da 0018 no CLAUDE.md. Nao ha texto acentuado a
-- gravar nesta migration (sem seed, sem preset -- doutrina da 0030:6-9).
--
-- Molde bloco a bloco: 0030_setores_e_cargos.sql, com os aprendizados da 0051.
-- PG 17.6 (Supabase). Idempotente (`if not exists` / `drop policy if exists`).
-- ============================================================================


-- === Bloco A: o enum ========================================================
-- CREATE TYPE novo + uso na MESMA transacao e PERMITIDO: a 0030 cria
-- `escopo_cargo` em :41 e usa em :80, mesmo arquivo. O 55P04 (ver o cabecalho
-- da 0042:4-10) e sobre ALTER TYPE ADD VALUE em enum EXISTENTE. Logo: UMA
-- migration, nao duas.
--
-- ATENCAO: A ORDEM DOS VALORES E CONTRATO DE APRESENTACAO. `agruparPorEstagio`
-- (app/src/lib/comercial.ts) ordena por ela e a UI nao guarda uma segunda
-- lista. Acrescentar valor NO MEIO depois exigiria
-- `alter type ... add value ... before` -- e ai sim vale o 55P04, em migration
-- propria.
--
-- Os cinco nomes saem literalmente do mapa (docs/MAPA-DE-PROCESSOS.md:58).
do $$ begin
  create type public.estagio_oportunidade as enum
    ('lead', 'qualificado', 'proposta', 'ganho', 'perdido');
exception when duplicate_object then null;
end $$;


-- === Bloco B: clientes ======================================================
-- SEM `atualizado_em`: o gatilho `set_atualizado_em` e aplicado por uma LISTA
--   FIXA de tabelas (schema.sql:449) que nao inclui tabelas novas -- uma coluna
--   `atualizado_em` sem gatilho e uma coluna que MENTE. Mesma escolha de
--   `setores`/`cargos` (0030) e `projetos` (0051).
-- `on delete cascade` no espaco_id: apagar a empresa leva a carteira, como em
--   `setores` (0030:57) e `projetos` (0051:40).
-- `observacoes` absorve o `4.3` (diagnostico do cliente) em texto livre. Um
--   diagnostico estruturado e entidade propria com forma que ninguem sabe
--   ainda; texto livre registra a maior parte do valor a uma fracao do custo.
create table if not exists public.clientes (
  id          uuid        primary key default gen_random_uuid(),
  espaco_id   uuid        not null references public.espacos (id) on delete cascade,
  nome        text        not null,
  email       text,
  telefone    text,
  observacoes text,
  criado_em   timestamptz not null default now(),
  constraint clientes_nome_nao_vazio check (length(btrim(nome)) > 0)
);

comment on table public.clientes is
  'Carteira de clientes da empresa (setor 4 do mapa, microprocesso 4.1). Cadastro PROVISORIO: sem documento, sem endereco -- ver o cabecalho do arquivo.';
comment on column public.clientes.observacoes is
  'Diagnostico do cliente (4.3) em texto livre. Estruturar isso e fase 2.';

-- NAO e unico (decisao do conselho, 03/09): duas "Padaria Central" reais
-- coexistem, e um unique transformaria um fato do mundo em erro sem conserto
-- pelo produto. A colisao vira AVISO na UI, nunca bloqueio. `lower(nome)`
-- porque quem consulta este indice e a busca da tela e o aviso de colisao --
-- os dois comparam sem caixa.
create index if not exists idx_clientes_nome_por_espaco
  on public.clientes (espaco_id, lower(nome));

-- ALVO REAL da FK composta do Bloco C (nao especulativo), e alvo futuro de
-- `transacoes.cliente_id` (fase 2). Padrao de propriedade da Fase 19;
-- precedente literal 0030:71-72.
create unique index if not exists uq_clientes_espaco_id
  on public.clientes (espaco_id, id);


-- === Bloco C: oportunidades =================================================
-- `titulo` NAO e unico: oportunidade e EVENTO NO TEMPO -- "Renovacao Acme"
--   existe em 2026 e em 2027. Mesmo raciocinio que recusou unicidade em
--   `projetos`.
-- `data_fechamento` existe e NAO ha check acoplando-a a `estagio`: o idioma de
--   UPDATE parcial deste repo grava CAMPO A CAMPO, entao um update que so move
--   `estagio` para 'ganho' violaria o check e devolveria 23514 na cara do
--   usuario. A UI preenche a data; o banco nao policia a combinacao.
-- `valor_estimado numeric(14,2) not null default 0`: mesmo tipo de
--   `orcamentos.limite` e `metas.valor_alvo` (schema.sql:242,257) e de
--   `projetos.valor_investido` (0051:42). Dinheiro nunca em float. O default 0
--   deixa cadastrar o lead antes de saber o valor.
-- `motivo_perda` e TEXTO LIVRE: motivos reais variam por ramo, e um enum errado
--   forca o usuario a escolher a opcao menos falsa -- dado pior que nenhum.
create table if not exists public.oportunidades (
  id              uuid          primary key default gen_random_uuid(),
  espaco_id       uuid          not null references public.espacos (id) on delete cascade,
  cliente_id      uuid          not null,
  titulo          text          not null,
  estagio         public.estagio_oportunidade not null default 'lead',
  valor_estimado  numeric(14,2) not null default 0 check (valor_estimado >= 0),
  data_prevista   date,
  data_fechamento date,
  responsavel_id  uuid,
  observacoes     text,
  motivo_perda    text,
  criado_em       timestamptz   not null default now(),
  constraint oportunidades_titulo_nao_vazio check (length(btrim(titulo)) > 0),
  -- Em numeric, `NaN >= 0` e VERDADEIRO: o check de faixa sozinho nao barra
  -- NaN. Mesma rede que a 0017 pos em `metas` (schema.sql:270, NOT VALID la
  -- porque veio sobre dado legado) e a 0051 em `projetos` (0051:51-52).
  constraint oportunidades_valor_nao_nan check (valor_estimado <> 'NaN'::numeric)
);

comment on table public.oportunidades is
  'Funil comercial (setor 4 do mapa, microprocessos 4.2 e 4.7; 4.4/4.5/4.6 cobertos em parte por observacoes e valor_estimado). Transversal ao espaco: sem setor_id, de proposito.';
comment on column public.oportunidades.responsavel_id is
  'Metadado de negocio. NAO entra em policy nenhuma -- molde literal de metas.responsavel_id (0038:61-71).';
comment on column public.oportunidades.data_fechamento is
  'Preenchida pela UI quando o estagio vira ganho ou perdido. O banco NAO policia a combinacao -- ver o comentario do Bloco C.';

-- === Bloco C1: a FK composta ================================================
-- FORMA DE LISTA DE COLUNAS (PG 15+) -- molde 0031:97-103, com o porque da
-- forma de lista em 0031:67-72. A FK composta e o que impede uma oportunidade
-- de apontar para cliente de OUTRO espaco.
--
-- `on delete restrict` E BARATO E ESPECIFICO AQUI, ao contrario do que a 0049
-- concluiu para `setores`: la as CINCO FKs de setor_id JA EXISTIAM com set
-- null (trocar exigiria dropar e recriar constraint em `transacoes`, a maior
-- tabela do banco) e o erro nao diria QUAL das cinco barrou. Aqui a FK NASCE
-- agora (nada a dropar, nada a lockar) e ha UMA tabela referenciando.
-- `cascade` esta fora de questao: apagar um cliente nao pode apagar o
-- historico de negocios ganhos com ele.
--
-- ATENCAO: O ERRO E `23001` (restrict_violation), NAO `23503`. `23503` e
-- `foreign_key_violation` -- o que um NO ACTION postergado da. Medido em
-- PGlite em 03/09. `mensagemDoBanco` traduz os DOIS, guardada pelo NOME desta
-- constraint (app/src/lib/onboarding.ts).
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

-- Alvo da FK COMPOSTA da fase 2 (`oportunidade_eventos.oportunidade_id`). NAO
-- serve a nada nesta fase -- entra agora porque custa uma linha e poupa uma
-- migration inteira depois. Precedente literal: 0030:71-72 (para a 0031) e
-- 0051:74-75 (para a fase 2 de Projetos).
create unique index if not exists uq_oportunidades_espaco_id
  on public.oportunidades (espaco_id, id);

-- A lista AGRUPA por estagio.
create index if not exists idx_oportunidades_espaco_estagio
  on public.oportunidades (espaco_id, estagio);

-- Este indice serve a MANUTENCAO DA FK do Bloco C1: sem ele, cada
-- `delete from clientes` varre `oportunidades` inteira para checar o RESTRICT.
-- Mesmo raciocinio de 0031:105-111 -- e, como la, NAO e para a policy.
create index if not exists idx_oportunidades_cliente
  on public.oportunidades (espaco_id, cliente_id);


-- === Bloco D: RLS ===========================================================
-- LER: qualquer membro do espaco. ESCREVER: so o dono. E literalmente o que a
-- 0030:108-114 decidiu para `setores`/`cargos` e o que a 0051:83-85 repetiu
-- para `projetos`, pelo mesmo motivo pratico: a tela precisa listar para todo
-- mundo, mas o cadastro e do dono.
--
-- POR QUE NAO UM VERBO `gerir_comercial`: (1) aqui o 55P04 SE APLICA -- seria
-- `alter type ... add value` num enum EXISTENTE (`permissao_cargo`), e o
-- cabecalho da 0042:4-10 exige que esses fiquem sozinhos numa migration
-- anterior as policies que os consomem; (2) `permissoes.spec.ts:246-257`
-- reprova verbo sem ponto de aplicacao, e `MOTOR_PENDENTE` esta hoje VAZIA --
-- reabri-la para uma tela de cadastro e regressao de processo (doutrina da
-- 0030:11-16, "checkbox que nao governa nada e promessa falsa"); (3) abrir a
-- escrita depois e UMA migration reescrevendo tres policies; tirar valor de
-- enum e que e caro.
--
-- ATENCAO: RISCO ASSUMIDO, MAIOR AQUI QUE EM PROJETOS: um projeto o dono cadastra uma
-- vez por trimestre; uma OPORTUNIDADE um vendedor mexe TODO DIA. Se o Volt for
-- vendido a uma empresa com equipe comercial de verdade, "so o dono edita" e
-- inviavel na semana 1. E a decisao com maior chance de o dono reverter.
alter table public.clientes      enable row level security;
alter table public.oportunidades enable row level security;

drop policy if exists clientes_select on public.clientes;
create policy clientes_select on public.clientes
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));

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

drop policy if exists oportunidades_select on public.oportunidades;
create policy oportunidades_select on public.oportunidades
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));

drop policy if exists oportunidades_insert on public.oportunidades;
create policy oportunidades_insert on public.oportunidades
  for insert to authenticated
  with check (espaco_id in (select public.espacos_meus_como_dono()));

drop policy if exists oportunidades_update on public.oportunidades;
create policy oportunidades_update on public.oportunidades
  for update to authenticated
  using      (espaco_id in (select public.espacos_meus_como_dono()))
  with check (espaco_id in (select public.espacos_meus_como_dono()));

drop policy if exists oportunidades_delete on public.oportunidades;
create policy oportunidades_delete on public.oportunidades
  for delete to authenticated
  using (espaco_id in (select public.espacos_meus_como_dono()));


-- === Bloco E: grants, e eles vao DEPOIS de qualquer martelo =================
-- A 0016 fez `grant ... on all tables ... to authenticated`. Qualquer
-- reexecucao dela (ou do bloco de grants do schema.sql) desfaz revoke feito
-- antes. Regra do CLAUDE.md: grant fino sempre DEPOIS do martelo, no mesmo
-- bloco. Aqui nao ha revoke de coluna -- quem recorta e a RLS do Bloco D.
grant select, insert, update, delete on public.clientes      to authenticated;
grant select, insert, update, delete on public.oportunidades to authenticated;
revoke all on public.clientes      from anon;
revoke all on public.oportunidades from anon;
