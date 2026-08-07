-- 0020_policies_select_authenticated.sql
-- Reescrita das 47 policies existentes. Duas mudanças de forma valendo para
-- todas, mais um `with check` explícito em duas policies de UPDATE.
-- Nenhum predicado muda de sentido; nenhum nome de policy muda; nenhuma tabela
-- ganha ou perde policy. O `pg_policies` depois desta migration tem as MESMAS
-- 47 linhas, com os MESMOS nomes, nas MESMAS 12 tabelas.
--
-- ── Mudança 1: `auth.uid()` → `(select auth.uid())` ──────────────────────────
-- Envolver a chamada num subselect faz o planejador tratá-la como InitPlan:
-- avaliada UMA vez por consulta e cacheada, em vez de uma vez POR LINHA
-- varrida. Os benchmarks oficiais do Supabase ("RLS Performance and Best
-- Practices") medem ~20x em conjuntos pequenos e ~1700x em conjuntos grandes
-- exatamente com esta troca. `auth.uid()` é `stable`, então o resultado é
-- idêntico dentro da mesma instrução — a semântica não muda, só o plano.
--
-- ── Mudança 2: `to authenticated` em toda policy ─────────────────────────────
-- Hoje toda policy é `to public`, ou seja, o Postgres avalia o predicado
-- também para `anon` (que sempre falha, porque `auth.uid()` é NULL e
-- `coluna = NULL` é NULL = negado). Restringir a `authenticated` faz o
-- planejador pular a policy inteira para os outros papéis. Efeito prático
-- idêntico — `anon` já não via nada — com um filtro a menos por consulta.
-- Observação: `anon` e `authenticated` NÃO herdam de `public` para fins de
-- policy; o acesso de `authenticated` continua garantido pelos grants da 0016
-- (e da 0019 para `ativos`), que não são tocados aqui.
--
-- ── Mudança 3: `with check` explícito em conversas_update/mensagens_update ───
-- ATENÇÃO — ISTO **NÃO** É CONSERTO DE BUG, ao contrário do que o plano da
-- fase supôs. As duas nasceram na 0013 com `using` e sem `with check`, e o
-- plano registrou isso como um buraco que deixaria o dono mover a própria
-- linha para outro usuário (`update conversas set usuario_id = '<outro uid>'`).
-- **Medido no PGlite contra o banco 0001→0019, esse update já falhava com
-- 42501 ANTES desta migration.** O motivo está na documentação do Postgres:
-- numa policy de UPDATE, quando `WITH CHECK` é OMITIDO, a expressão de `USING`
-- é usada TAMBÉM para validar a linha nova. Ou seja, `conversas`/`mensagens`
-- nunca estiveram expostas, e `fatos_usuario_update` (0014) e
-- `consultor_insights_update` (0015) — que têm a mesma forma — também não
-- estão. Nenhuma delas é vulnerabilidade.
-- O `with check` entra aqui por DUAS razões, ambas de robustez, nenhuma de
-- comportamento: (a) deixa a intenção legível no catálogo, em vez de depender
-- de uma regra implícita que quase ninguém lembra; (b) blinda contra a edição
-- futura que afrouxar o `USING` (na T6, por espaço) sem perceber que estaria
-- afrouxando a validação de escrita junto. `fatos_usuario_update` e
-- `consultor_insights_update` ficam como estavam porque a T1 enumerou só estas
-- duas — e, agora que se sabe que não é bug, não há urgência em uniformizar.
-- O teste `app/tests/migration-0020.spec.ts` documenta a medição.
--
-- ── metas_reabertas_0017: NÃO TOCAR ──────────────────────────────────────────
-- Ela tem RLS ligado e ZERO policies POR DESENHO (0017 revoga tudo de
-- anon/authenticated). Criar policy ali abriria a tabela de auditoria da
-- reconciliação. Não há uma única linha sobre ela neste arquivo.
--
-- ── Aplicação ────────────────────────────────────────────────────────────────
-- Idempotente (`drop policy if exists` antes de cada `create policy`).
-- Este arquivo tem 95 instruções: 47 `drop` + 47 `create` + 1 bloco `do $$`.
-- No ensaio a seco do aplicador (armadilha da 0019: o separador engoliu
-- comandos precedidos de comentário e reportou 14 de 24), a lista TEM de dar
-- 95. O bloco `do $$` final é a rede: ele confere que sobraram 47 policies e
-- levanta exceção — dentro do BEGIN/COMMIT, abortando tudo — se o aplicador
-- tiver descartado algum `create` em silêncio.

-- ── perfis (a PK É o id do usuário; sem policy de DELETE, por desenho) ───────
drop policy if exists perfis_select on public.perfis;
create policy perfis_select on public.perfis
  for select to authenticated using (id = (select auth.uid()));

drop policy if exists perfis_insert on public.perfis;
create policy perfis_insert on public.perfis
  for insert to authenticated with check (id = (select auth.uid()));

drop policy if exists perfis_update on public.perfis;
create policy perfis_update on public.perfis
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- ── contas ───────────────────────────────────────────────────────────────────
drop policy if exists contas_select on public.contas;
create policy contas_select on public.contas
  for select to authenticated using (usuario_id = (select auth.uid()));

drop policy if exists contas_insert on public.contas;
create policy contas_insert on public.contas
  for insert to authenticated with check (usuario_id = (select auth.uid()));

drop policy if exists contas_update on public.contas;
create policy contas_update on public.contas
  for update to authenticated using (usuario_id = (select auth.uid())) with check (usuario_id = (select auth.uid()));

drop policy if exists contas_delete on public.contas;
create policy contas_delete on public.contas
  for delete to authenticated using (usuario_id = (select auth.uid()));

-- ── categorias ───────────────────────────────────────────────────────────────
drop policy if exists categorias_select on public.categorias;
create policy categorias_select on public.categorias
  for select to authenticated using (usuario_id = (select auth.uid()));

drop policy if exists categorias_insert on public.categorias;
create policy categorias_insert on public.categorias
  for insert to authenticated with check (usuario_id = (select auth.uid()));

drop policy if exists categorias_update on public.categorias;
create policy categorias_update on public.categorias
  for update to authenticated using (usuario_id = (select auth.uid())) with check (usuario_id = (select auth.uid()));

drop policy if exists categorias_delete on public.categorias;
create policy categorias_delete on public.categorias
  for delete to authenticated using (usuario_id = (select auth.uid()));

-- ── transacoes ───────────────────────────────────────────────────────────────
drop policy if exists transacoes_select on public.transacoes;
create policy transacoes_select on public.transacoes
  for select to authenticated using (usuario_id = (select auth.uid()));

drop policy if exists transacoes_insert on public.transacoes;
create policy transacoes_insert on public.transacoes
  for insert to authenticated with check (usuario_id = (select auth.uid()));

drop policy if exists transacoes_update on public.transacoes;
create policy transacoes_update on public.transacoes
  for update to authenticated using (usuario_id = (select auth.uid())) with check (usuario_id = (select auth.uid()));

drop policy if exists transacoes_delete on public.transacoes;
create policy transacoes_delete on public.transacoes
  for delete to authenticated using (usuario_id = (select auth.uid()));

-- ── orcamentos ───────────────────────────────────────────────────────────────
drop policy if exists orcamentos_select on public.orcamentos;
create policy orcamentos_select on public.orcamentos
  for select to authenticated using (usuario_id = (select auth.uid()));

drop policy if exists orcamentos_insert on public.orcamentos;
create policy orcamentos_insert on public.orcamentos
  for insert to authenticated with check (usuario_id = (select auth.uid()));

drop policy if exists orcamentos_update on public.orcamentos;
create policy orcamentos_update on public.orcamentos
  for update to authenticated using (usuario_id = (select auth.uid())) with check (usuario_id = (select auth.uid()));

drop policy if exists orcamentos_delete on public.orcamentos;
create policy orcamentos_delete on public.orcamentos
  for delete to authenticated using (usuario_id = (select auth.uid()));

-- ── metas ────────────────────────────────────────────────────────────────────
drop policy if exists metas_select on public.metas;
create policy metas_select on public.metas
  for select to authenticated using (usuario_id = (select auth.uid()));

drop policy if exists metas_insert on public.metas;
create policy metas_insert on public.metas
  for insert to authenticated with check (usuario_id = (select auth.uid()));

drop policy if exists metas_update on public.metas;
create policy metas_update on public.metas
  for update to authenticated using (usuario_id = (select auth.uid())) with check (usuario_id = (select auth.uid()));

drop policy if exists metas_delete on public.metas;
create policy metas_delete on public.metas
  for delete to authenticated using (usuario_id = (select auth.uid()));

-- ── aportes ──────────────────────────────────────────────────────────────────
drop policy if exists aportes_select on public.aportes;
create policy aportes_select on public.aportes
  for select to authenticated using (usuario_id = (select auth.uid()));

drop policy if exists aportes_insert on public.aportes;
create policy aportes_insert on public.aportes
  for insert to authenticated with check (usuario_id = (select auth.uid()));

drop policy if exists aportes_update on public.aportes;
create policy aportes_update on public.aportes
  for update to authenticated using (usuario_id = (select auth.uid())) with check (usuario_id = (select auth.uid()));

drop policy if exists aportes_delete on public.aportes;
create policy aportes_delete on public.aportes
  for delete to authenticated using (usuario_id = (select auth.uid()));

-- ── conversas (o `with check` do UPDATE é NOVO — e é explicitação, não fix) ──
drop policy if exists conversas_select on public.conversas;
create policy conversas_select on public.conversas
  for select to authenticated using (usuario_id = (select auth.uid()));

drop policy if exists conversas_insert on public.conversas;
create policy conversas_insert on public.conversas
  for insert to authenticated with check (usuario_id = (select auth.uid()));

drop policy if exists conversas_update on public.conversas;
create policy conversas_update on public.conversas
  for update to authenticated using (usuario_id = (select auth.uid())) with check (usuario_id = (select auth.uid()));

drop policy if exists conversas_delete on public.conversas;
create policy conversas_delete on public.conversas
  for delete to authenticated using (usuario_id = (select auth.uid()));

-- ── mensagens (o `with check` do UPDATE é NOVO — e é explicitação, não fix) ──
drop policy if exists mensagens_select on public.mensagens;
create policy mensagens_select on public.mensagens
  for select to authenticated using (usuario_id = (select auth.uid()));

drop policy if exists mensagens_insert on public.mensagens;
create policy mensagens_insert on public.mensagens
  for insert to authenticated with check (usuario_id = (select auth.uid()));

drop policy if exists mensagens_update on public.mensagens;
create policy mensagens_update on public.mensagens
  for update to authenticated using (usuario_id = (select auth.uid())) with check (usuario_id = (select auth.uid()));

drop policy if exists mensagens_delete on public.mensagens;
create policy mensagens_delete on public.mensagens
  for delete to authenticated using (usuario_id = (select auth.uid()));

-- ── fatos_usuario (UPDATE segue sem `with check` explícito, como na 0014;
--    o Postgres reaproveita o `using` — ver o cabeçalho) ─────────────────────
drop policy if exists fatos_usuario_select on public.fatos_usuario;
create policy fatos_usuario_select on public.fatos_usuario
  for select to authenticated using (usuario_id = (select auth.uid()));

drop policy if exists fatos_usuario_insert on public.fatos_usuario;
create policy fatos_usuario_insert on public.fatos_usuario
  for insert to authenticated with check (usuario_id = (select auth.uid()));

drop policy if exists fatos_usuario_update on public.fatos_usuario;
create policy fatos_usuario_update on public.fatos_usuario
  for update to authenticated using (usuario_id = (select auth.uid()));

drop policy if exists fatos_usuario_delete on public.fatos_usuario;
create policy fatos_usuario_delete on public.fatos_usuario
  for delete to authenticated using (usuario_id = (select auth.uid()));

-- ── consultor_insights (UPDATE segue sem `with check` explícito, como na 0015)
drop policy if exists consultor_insights_select on public.consultor_insights;
create policy consultor_insights_select on public.consultor_insights
  for select to authenticated using (usuario_id = (select auth.uid()));

drop policy if exists consultor_insights_insert on public.consultor_insights;
create policy consultor_insights_insert on public.consultor_insights
  for insert to authenticated with check (usuario_id = (select auth.uid()));

drop policy if exists consultor_insights_update on public.consultor_insights;
create policy consultor_insights_update on public.consultor_insights
  for update to authenticated using (usuario_id = (select auth.uid()));

drop policy if exists consultor_insights_delete on public.consultor_insights;
create policy consultor_insights_delete on public.consultor_insights
  for delete to authenticated using (usuario_id = (select auth.uid()));

-- ── ativos ───────────────────────────────────────────────────────────────────
drop policy if exists ativos_select on public.ativos;
create policy ativos_select on public.ativos
  for select to authenticated using (usuario_id = (select auth.uid()));

drop policy if exists ativos_insert on public.ativos;
create policy ativos_insert on public.ativos
  for insert to authenticated with check (usuario_id = (select auth.uid()));

drop policy if exists ativos_update on public.ativos;
create policy ativos_update on public.ativos
  for update to authenticated using (usuario_id = (select auth.uid())) with check (usuario_id = (select auth.uid()));

drop policy if exists ativos_delete on public.ativos;
create policy ativos_delete on public.ativos
  for delete to authenticated using (usuario_id = (select auth.uid()));

-- ── Rede contra o aplicador (armadilha da 0019) ──────────────────────────────
-- Se o separador de instruções descartar qualquer `create policy` em silêncio,
-- a contagem cai e esta exceção aborta a transação inteira. Confere também que
-- nenhuma policy ficou de fora do `to authenticated` e que `metas_reabertas_0017`
-- continua sem policy nenhuma.
do $$
declare
  n_total   int;
  n_public  int;
  n_seladas int;
begin
  select count(*) into n_total  from pg_policies where schemaname = 'public';
  select count(*) into n_public from pg_policies
    where schemaname = 'public' and roles::text <> '{authenticated}';
  select count(*) into n_seladas from pg_policies
    where schemaname = 'public' and tablename = 'metas_reabertas_0017';

  if n_total <> 47 then
    raise exception '0020: esperava 47 policies em public, encontrei %. O aplicador engoliu instrucao (ver armadilha da 0019).', n_total;
  end if;
  if n_public <> 0 then
    raise exception '0020: % policies ficaram fora de "to authenticated".', n_public;
  end if;
  if n_seladas <> 0 then
    -- Literais de erro em ASCII puro (licao da 0018): o texto atravessa o
    -- aplicador e nao ha por que arriscar um caractere de substituicao no log.
    raise exception '0020: metas_reabertas_0017 ganhou % policy(s); ela e selada por desenho.', n_seladas;
  end if;
end $$;
