-- ============================================================================
-- 0051 -- PROJETOS (fase 1: simular)
--
-- Abre o setor 7 do mapa de processos (Operacoes -- projetos e OS), que nao
-- tinha cobertura nenhuma. Microprocessos `1.6` (decisao de investimento) e
-- `7.7` (encerramento e margem). Spec:
-- docs/superpowers/specs/2026-09-03-projetos-fase1-design.md
--
-- ESCOPO DESTA MIGRATION: uma tabela transversal ao espaco (SEM setor_id, por
-- decisao do dono em 03/09) com os DOIS numeros DIGITADOS -- quanto foi
-- investido e quanto se espera receber. `transacoes` NAO e tocada: carimbar
-- `transacoes.projeto_id` para APURAR o realizado e a fase 2, e nasce de
-- brainstorm proprio.
--
-- ARQUIVO EM ASCII PURO, sem acento em lugar nenhum -- inclusive nos
-- `comment on`. Ver a armadilha da 0018 no CLAUDE.md: acento em migration vai
-- como escape Unicode ou nao vai.
--
-- Molde bloco a bloco: 0030_setores_e_cargos.sql. PG 17.6 (Supabase).
-- Idempotente (`if not exists` / `drop policy if exists`).
-- ============================================================================


-- === Bloco A: a tabela ======================================================
-- numeric(14,2): o mesmo tipo de `orcamentos.limite` e `metas.valor_alvo`
--   (schema.sql:242,257). Dinheiro nunca em float.
-- default 0: da para cadastrar o projeto antes de saber os dois numeros. A
--   ficha mostra "R$ 0,00" honestamente, em vez de um campo obrigatorio
--   artificial.
-- SEM `atualizado_em`: o gatilho `set_atualizado_em` e aplicado por uma lista
--   fixa de tabelas (schema.sql:449) que nao inclui as novas -- uma coluna
--   `atualizado_em` sem gatilho seria uma coluna que MENTE. `setores`/`cargos`
--   (0030) tambem nao tem.
-- SEM enum de status: a UI deriva "encerrado" de
--   `data_fim is not null and data_fim <= hoje`. Estado derivado nunca diverge
--   do dado; um enum exigiria gatilho de reconciliacao, como `metas.status` ja
--   exigiu na 0017.
create table if not exists public.projetos (
  id               uuid          primary key default gen_random_uuid(),
  espaco_id        uuid          not null references public.espacos (id) on delete cascade,
  nome             text          not null,
  valor_investido  numeric(14,2) not null default 0 check (valor_investido >= 0),
  receita_prevista numeric(14,2) not null default 0 check (receita_prevista >= 0),
  data_inicio      date,
  data_fim         date,
  criado_em        timestamptz   not null default now(),
  constraint projetos_nome_nao_vazio check (length(btrim(nome)) > 0),
  -- Em numeric, `NaN >= 0` e VERDADEIRO -- o check de faixa sozinho nao barra
  -- NaN. Mesma rede que a 0017 teve de por em `metas` (schema.sql:270), la
  -- NOT VALID porque veio sobre dado legado; aqui nasce validada.
  constraint projetos_valores_nao_nan check (valor_investido <> 'NaN'::numeric
                                         and receita_prevista <> 'NaN'::numeric),
  constraint projetos_periodo_coerente check (data_fim is null or data_inicio is null
                                              or data_fim >= data_inicio)
);

comment on table public.projetos is
  'Ficha de investimento x retorno por projeto (setor 7 do mapa, microprocessos 1.6 e 7.7). Fase 1: os dois valores sao DIGITADOS, nao apurados de transacoes.';
comment on column public.projetos.valor_investido is
  'Quanto foi investido, em reais. Digitado pelo dono -- nao vem de transacoes nesta fase.';
comment on column public.projetos.receita_prevista is
  'Quanto se espera receber, em reais. Digitado pelo dono. Saldo previsto = receita_prevista - valor_investido.';
comment on column public.projetos.data_fim is
  'Fim previsto ou real. A UI deriva "encerrado" de data_fim <= hoje -- nao existe coluna de status.';


-- === Bloco B: indices =======================================================
-- Alvo da FK COMPOSTA da fase 2 (`transacoes.projeto_id`). Mesmo papel do
-- uq_setores_espaco_id da 0030:70-72: sem ele, uma FK de coluna unica deixaria
-- um lancamento apontar para projeto de OUTRO espaco. NAO serve a nada nesta
-- fase -- entra agora porque custa uma linha, nao muda comportamento nenhum, e
-- poupa uma migration inteira da fase 2. Precedente literal: 0030:70-72, que
-- criou o indice de `setores` para ser alvo da 0031.
create unique index if not exists uq_projetos_espaco_id
  on public.projetos (espaco_id, id);

-- Ordem da lista: mais recente primeiro.
create index if not exists idx_projetos_espaco_criado
  on public.projetos (espaco_id, criado_em desc);


-- === Bloco C: RLS ===========================================================
-- LER: qualquer membro do espaco. ESCREVER: so o dono. E literalmente o que a
-- 0030:108-114 decidiu para `setores`/`cargos`, e pelo mesmo motivo pratico: a
-- tela precisa listar para todo mundo, mas o cadastro e do dono.
--
-- POR QUE NAO UM VERBO `gerir_projetos`: (1) custa DUAS migrations --
-- `alter type ... add value` nao pode ser usado na mesma transacao em que o
-- valor nasceu, 55P04, ver o cabecalho da 0042; (2) `permissoes.spec.ts`
-- reprova verbo sem mecanismo real (doutrina da 0030:11-16, "checkbox que nao
-- governa nada e promessa falsa"); (3) abrir a escrita depois e UMA migration
-- que reescreve tres policies -- o caro seria o contrario.
--
-- CONSEQUENCIA ASSUMIDA POR ESCRITO: como projeto e transversal (sem
-- setor_id), um funcionario de escopo `setor` -- que so enxerga os LANCAMENTOS
-- do setor dele -- ve TODOS os projetos da empresa. Isso e desenho, nao
-- vazamento: informacao estrategica agregada, sem nome de pessoa e sem
-- lancamento individual. A regra dura "RLS e por LINHA, nao por coluna" (a que
-- obrigou a RPC `membros_do_espaco` para nao vazar CPF) nao se aplica aqui: a
-- linha inteira pode ser lida.
alter table public.projetos enable row level security;

drop policy if exists projetos_select on public.projetos;
create policy projetos_select on public.projetos
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));

drop policy if exists projetos_insert on public.projetos;
create policy projetos_insert on public.projetos
  for insert to authenticated
  with check (espaco_id in (select public.espacos_meus_como_dono()));

-- USING e WITH CHECK explicitos: o Postgres ja aplicaria o USING a linha nova
-- se o WITH CHECK fosse omitido -- escrever os dois e blindagem para quando o
-- USING mudar, nao conserto. Ver o CLAUDE.md.
drop policy if exists projetos_update on public.projetos;
create policy projetos_update on public.projetos
  for update to authenticated
  using      (espaco_id in (select public.espacos_meus_como_dono()))
  with check (espaco_id in (select public.espacos_meus_como_dono()));

drop policy if exists projetos_delete on public.projetos;
create policy projetos_delete on public.projetos
  for delete to authenticated
  using (espaco_id in (select public.espacos_meus_como_dono()));


-- === Bloco D: grants, e eles vao DEPOIS de qualquer martelo =================
-- A 0016 fez `grant ... on all tables ... to authenticated`. Qualquer
-- reexecucao dela (ou do bloco de grants do schema.sql) desfaz revoke feito
-- antes. Regra do CLAUDE.md: grant fino sempre DEPOIS do martelo, no mesmo
-- bloco. Aqui nao ha revoke de coluna -- quem recorta e a RLS do Bloco C.
grant select, insert, update, delete on public.projetos to authenticated;
revoke all on public.projetos from anon;
