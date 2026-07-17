-- ============================================================================
-- 0016_fase19_fk_composta_deny_default.sql
-- Fase 19 — Banco/RLS. Fecha "propriedade de FK não verificada": um usuário
-- autenticado não pode mais referenciar conta/categoria/meta/conversa de OUTRO
-- dono. A FK composta amarra dono-da-linha = dono-do-pai — é a invariante certa
-- para o modelo de HOJE (um dono por recurso).
-- Nota p/ Fase 16 (conta compartilhada): NÃO é "só adicionar tabela de convite".
-- Compartilhar significa B lançar na conta de A (usuario_id=B, conta_id=conta de
-- A), o que ESTA FK rejeita por construção. A Fase 16 terá de revisitar a
-- semântica de propriedade (ex.: re-chavear em grupo/household), não apenas somar
-- uma tabela. Esta FK protege o invariante single-owner; não pré-cozinha multi-dono.
--
-- Idempotente: pode ser reaplicada. PG 17.6.
-- ============================================================================

-- ── Bloco A: UNIQUE(usuario_id, id) nas tabelas-mãe ──────────────────────────
-- Pré-requisito da FK composta: o alvo precisa de uma unicidade que cubra
-- exatamente (usuario_id, id). `id` já é PK; esta UNIQUE é o que a FK referencia.
-- Reaplicação: a UNIQUE cria um índice implícito de mesmo nome, então a 2ª vez
-- lança 42P07 (duplicate_table) ANTES do 42710 (duplicate_object) da constraint;
-- capturamos os dois para a migration ser idempotente.
do $$ begin
  alter table public.contas     add constraint uq_contas_usuario_id     unique (usuario_id, id);
exception when duplicate_object or duplicate_table then null; end $$;
do $$ begin
  alter table public.categorias add constraint uq_categorias_usuario_id unique (usuario_id, id);
exception when duplicate_object or duplicate_table then null; end $$;
do $$ begin
  alter table public.metas      add constraint uq_metas_usuario_id      unique (usuario_id, id);
exception when duplicate_object or duplicate_table then null; end $$;
do $$ begin
  alter table public.conversas  add constraint uq_conversas_usuario_id  unique (usuario_id, id);
exception when duplicate_object or duplicate_table then null; end $$;

-- ── Bloco B: FKs compostas (usuario_id, <fk>) → mãe(usuario_id, id) ──────────
-- Força "mesmo dono" no banco. `drop ... if exists` torna reaplicável.

-- transacoes.conta_id  (NOT NULL, cascade ao apagar a conta)
alter table public.transacoes drop constraint if exists transacoes_conta_id_fkey;
alter table public.transacoes drop constraint if exists transacoes_conta_fkey;
alter table public.transacoes
  add constraint transacoes_conta_fkey
  foreign key (usuario_id, conta_id) references public.contas (usuario_id, id)
  on delete cascade;

-- transacoes.categoria_id  (NULLABLE: ao apagar a categoria, anula SÓ categoria_id,
-- preservando usuario_id — usa a forma de lista de colunas do SET NULL, PG 15+)
alter table public.transacoes drop constraint if exists transacoes_categoria_id_fkey;
alter table public.transacoes drop constraint if exists transacoes_categoria_fkey;
alter table public.transacoes
  add constraint transacoes_categoria_fkey
  foreign key (usuario_id, categoria_id) references public.categorias (usuario_id, id)
  on delete set null (categoria_id);

-- orcamentos.categoria_id  (NOT NULL, cascade)
alter table public.orcamentos drop constraint if exists orcamentos_categoria_id_fkey;
alter table public.orcamentos drop constraint if exists orcamentos_categoria_fkey;
alter table public.orcamentos
  add constraint orcamentos_categoria_fkey
  foreign key (usuario_id, categoria_id) references public.categorias (usuario_id, id)
  on delete cascade;

-- aportes.meta_id  (NOT NULL, cascade)
alter table public.aportes drop constraint if exists aportes_meta_id_fkey;
alter table public.aportes drop constraint if exists aportes_meta_fkey;
alter table public.aportes
  add constraint aportes_meta_fkey
  foreign key (usuario_id, meta_id) references public.metas (usuario_id, id)
  on delete cascade;

-- mensagens.conversa_id  (NOT NULL, cascade)
alter table public.mensagens drop constraint if exists mensagens_conversa_id_fkey;
alter table public.mensagens drop constraint if exists mensagens_conversa_fkey;
alter table public.mensagens
  add constraint mensagens_conversa_fkey
  foreign key (usuario_id, conversa_id) references public.conversas (usuario_id, id)
  on delete cascade;

-- ── Bloco C: deny-by-default de privilégios ──────────────────────────────────
-- O RLS já barra linha a linha; isto é defesa em profundidade no nível de GRANT.
-- `anon` (pré-login) não toca nenhuma tabela de dados — o app só usa auth.* antes
-- do login (todas as telas de dados estão sob ProtectedRoute). `authenticated`
-- mantém DML, sempre filtrado pelo RLS (usuario_id = auth.uid()).
-- `service_role` é deixado intocado de propósito.
revoke all on all tables in schema public from anon;
revoke all on all tables in schema public from authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;

-- Tabelas FUTURAS (criadas pelo papel `postgres`, como as migrations) nascem
-- fechadas ao `anon`; `authenticated` recebe EXATAMENTE DML por padrão (revoga o
-- ACL amplo de bootstrap do Supabase antes de conceder) para o app seguir
-- funcionando sem reconceder a cada nova tabela (o RLS continua sendo o portão).
alter default privileges for role postgres in schema public revoke all on tables from anon;
alter default privileges for role postgres in schema public revoke all on tables from authenticated;
alter default privileges for role postgres in schema public
  grant select, insert, update, delete on tables to authenticated;
