-- ============================================================================
-- 0034 -- Backfill do primeiro setor: o nulo ESTRUTURAL some no instante
-- certo, e carimba o historico ANTES que a distincao deixe de existir.
-- Fase Empresa 2B, Onda 2 (Task 7). Ratificado pelo dono em 2026-08-22.
-- ----------------------------------------------------------------------------
-- ## O problema que esta migration fecha
-- A policy `transacoes_select` (0032:286-296) tem esta perna:
--
--   or (setor_id is null and espaco_id in (select public.espacos_sem_setor()))
--
-- `espacos_sem_setor()` (0032:163-175) devolve os espacos que AINDA NAO tem
-- nenhum setor cadastrado -- o nulo ESTRUTURAL (caso 3 do cabecalho da 0031).
-- Enquanto a empresa nao tem setor nenhum, todo lancamento com `setor_id`
-- nulo fica visivel a QUALQUER membro do espaco -- e essa e a garantia que o
-- comentario da propria 0032:283-284 promete ("com o gate, o historico
-- pre-setor continua visivel").
--
-- Essa promessa MORRE no instante em que o PRIMEIRO setor da empresa nasce:
-- a partir dali `espacos_sem_setor()` para de devolver aquele espaco, a
-- perna do SELECT nunca mais casa, e o banco deixa de distinguir o nulo
-- ESTRUTURAL (caso 3 -- "a empresa ainda nao tinha setor") do nulo de AUTOR
-- SEM SETOR (caso 2 -- tipicamente o dono, que nunca tem cargo nem setor por
-- desenho). O UNICO momento em que a distincao ainda existe -- em que o
-- banco ainda sabe "estas linhas eram estruturais, nao autorais" -- e o da
-- criacao do primeiro setor. E la que ela tem de ser carimbada.
--
-- ## A regra: gatilho AFTER INSERT em `setores`, so no PRIMEIRO -- e NUNCA no
-- espaco PESSOAL
-- Ao nascer o primeiro setor de um espaco de EMPRESA, todo lancamento daquele
-- espaco com `setor_id` nulo herda o `id` desse setor. Do segundo setor em
-- diante, nada e remexido -- o nulo que sobrar dali para frente e autoral
-- (caso 2) ou fruto de um lancamento novo sem setor do autor, nunca mais
-- estrutural.
--
-- Espaco PESSOAL (achado 1 da rodada 2 de revisao da Task 7) e EXCECAO, nao
-- caso raro que a regra acima ja cobre por vacuidade: `setores_insert` (0030)
-- so exige `espacos_meus_como_dono()`, e o dono de um espaco pessoal e dono
-- dele -- entao o RLS permite o insert ali mesmo sem UI nenhuma para isso.
-- Num espaco pessoal COMPARTILHADO (feature `compartilhar`), um segundo
-- membro que nao e dono enxerga o lancamento do dono pela mesma perna nula
-- estrutural de `transacoes_select` -- carimbar essas linhas apagaria essa
-- visibilidade. Por isso o gatilho le `espacos.pessoal` e sai (`return new`)
-- sem tocar em nada quando o espaco do novo setor e pessoal.
--
-- Postgres nao aceita subconsulta em `WHEN` de gatilho -- por isso a checagem
-- de "sou o primeiro setor deste espaco" mora DENTRO do corpo da funcao, nao
-- numa clausula WHEN.
--
-- ## Isto NAO reabre o achado C1 (0032)
-- Antes do backfill, aquelas linhas eram visiveis a TODO membro do espaco
-- (o proprio comportamento que o gate de `espacos_sem_setor()` existe para
-- dar, enquanto a empresa nao tem setor). Depois do backfill, elas passam a
-- ser visiveis so a quem tem escopo naquele setor, escopo `tudo`, ou e o
-- proprio autor -- ou seja, o backfill REDUZ exposicao, nunca aumenta.
--
-- ## Renumeracao (nota do brief da Task 7, secao 1)
-- Este backfill precisou do numero 0034 -- a Task 6 (que ja teria usado esse
-- numero no plano original) passa a 0035, e a Task 8 passa a 0036. Nenhuma
-- das tres estava aplicada em producao quando a troca foi decidida.
--
-- ## Ordem de deploy -- EXCECAO a regra "frontend primeiro" (regra 5.2 do
-- ROADMAP-EMPRESA.md)
-- A regra normal existe para migration que apaga RPC ou vira flag que o
-- frontend antigo ainda espera. Aqui e o oposto: esta migration e a REDE que
-- precisa existir ANTES do gatilho de negocio que ela protege (a Task 7
-- e onde setores passam a ser criaveis pela primeira vez no produto) --
-- aplicar depois deixaria uma janela em que o primeiro setor nasce sem
-- ninguem carimbando o historico. Ratificado pelo dono em 2026-08-22.
--
-- `security definer` + `set search_path = ''` + schema qualificado, como toda
-- funcao desta base. Acentos em texto que vai para o banco usam escape
-- Unicode (`U&'...'`); os `comment on` seguem ASCII puro.
--
-- Idempotente: `create or replace function` e `drop trigger if exists` +
-- `create trigger` sobrescrevem sem guarda extra. PG 17.6 (Supabase);
-- verificada em PGlite (app/tests/migration-0034.spec.ts). Aplicar em
-- producao dentro de BEGIN/COMMIT, instrucao por instrucao, com ensaio a
-- seco.
-- ============================================================================


-- === Bloco A: o gatilho ======================================================
create or replace function public.backfill_primeiro_setor()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pessoal boolean;
begin
  -- Espaco PESSOAL nao entra no backfill (achado Importante 1 da revisao):
  -- `setores_insert` (0030) exige so `espacos_meus_como_dono()`, que o dono
  -- de um espaco pessoal satisfaz -- o RLS permite o insert mesmo sem UI para
  -- ele. Num espaco pessoal COMPARTILHADO (feature `compartilhar`), um
  -- segundo membro que nao e dono enxerga os lancamentos do dono pela perna
  -- `setor_id is null and espaco_id in espacos_sem_setor()` de
  -- `transacoes_select` (0032) -- carimbar essas linhas apagaria essa
  -- visibilidade. Mesmo padrao de guarda de `preencher_setor_da_transacao`
  -- (0031): le `espacos.pessoal`, e `coalesce(..., true)` trata espaco
  -- inexistente (nunca deveria acontecer -- FK garante) como pessoal, pelo
  -- lado mais seguro.
  select e.pessoal into v_pessoal from public.espacos e where e.id = new.espaco_id;
  if coalesce(v_pessoal, true) then
    return new;
  end if;

  -- "Sou o primeiro setor deste espaco?" -- checado AQUI (corpo da funcao),
  -- nao num WHEN: Postgres nao aceita subconsulta em WHEN de gatilho. O
  -- `s.id <> new.id` exclui a propria linha que acabou de ser inserida (ela
  -- ja esta visivel para a subconsulta neste ponto, porque o gatilho e
  -- AFTER INSERT).
  if not exists (
    select 1
      from public.setores s
     where s.espaco_id = new.espaco_id
       and s.id <> new.id
  ) then
    update public.transacoes
       set setor_id = new.id
     where espaco_id = new.espaco_id
       and setor_id is null;
  end if;

  return new;
end $$;

comment on function public.backfill_primeiro_setor() is
  'AFTER INSERT em setores, FOR EACH ROW: no nascimento do PRIMEIRO setor de '
  'um espaco de EMPRESA, carimba com o id dele todo lancamento daquele espaco '
  'que ainda tinha setor_id nulo -- e o unico momento em que o banco ainda '
  'distingue o nulo ESTRUTURAL (empresa sem setor nenhum) do nulo de AUTOR '
  'SEM SETOR (tipicamente o dono). Do segundo setor em diante, nao mexe em '
  'nada. Espaco PESSOAL nunca e tocado (RLS permite o insert em setores la '
  'tambem, mas a funcao sai sem fazer nada quando espacos.pessoal e true).';

drop trigger if exists trg_backfill_primeiro_setor on public.setores;
create trigger trg_backfill_primeiro_setor
  after insert on public.setores
  for each row execute function public.backfill_primeiro_setor();


-- === Bloco B: auto-verificacao ================================================
-- Licao da 0018/0019: "COMMIT ok" nao prova que a instrucao rodou de verdade.
-- NAO CONSERTAR AQUI: esta migration ja esta aplicada em producao (arquivo
-- byte-identico ao banco) -- `v_faltando || 'texto'` abaixo resolve para
-- array_cat, nao array_append, e falha com "malformed array literal" (achado
-- da revisao ampla, item 3d; ver 0035 para o conserto e a explicacao completa,
-- ja aplicado la); o ajuste aqui vai numa migration futura, nunca nesta.
do $$
declare
  v_faltando text[] := '{}';
begin
  if to_regprocedure('public.backfill_primeiro_setor()') is null then
    v_faltando := v_faltando || 'function public.backfill_primeiro_setor()';
  end if;

  if not exists (
    select 1 from pg_trigger
     where tgname = 'trg_backfill_primeiro_setor'
       and tgrelid = 'public.setores'::regclass
       and not tgisinternal
  ) then
    v_faltando := v_faltando || 'trigger trg_backfill_primeiro_setor em public.setores';
  end if;

  if array_length(v_faltando, 1) is not null then
    raise exception '0034 incompleta: %', array_to_string(v_faltando, '; ');
  end if;
end $$;


-- === Bloco C: cache do PostgREST =============================================
notify pgrst, 'reload schema';
