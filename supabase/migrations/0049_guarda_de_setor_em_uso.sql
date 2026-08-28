-- ============================================================================
-- 0049 -- guarda de SERVIDOR contra apagar setor em uso.
--
-- Por que: hoje `apagarSetor` (app/src/lib/services/hierarquia.ts) e a UNICA
-- barreira contra apagar um setor com uso -- ela CONTA as cinco tabelas que
-- apontam para `setor_id` antes do `.delete()`, mas so no CLIENTE. Todo FK de
-- `setor_id` e `on delete set null` (0031, 0037, 0038, 0040): um DELETE que
-- passasse por cima da contagem nao apagaria so o setor -- apagaria o CENTRO
-- DE CUSTO de todo lancamento historico dele, em silencio, sem volta, mudando
-- a DRE de meses fechados. Ha ainda uma janela TOCTOU entre a contagem e o
-- delete, e qualquer outro caminho (curl, Edge Function, uma aba futura)
-- contorna a funcao inteira. Nenhum botao de apagar setor pode nascer (plano
-- A2, Tarefas 2-5) antes desta guarda existir no BANCO.
--
-- ## TRIGGER, nao `on delete restrict` -- a escolha e do schema, nao de gosto
-- As cinco FKs compostas ja declaram `on delete set null (setor_id)`
-- (`fk_membro_setor`/`fk_transacao_setor` em 0031:84-85,100-101; `orcamentos`
-- em 0037:140-141; `metas` em 0038:115-116; `categorias` em 0040:229-230), e o
-- cabecalho dessas migrations discute em detalhe o que `setor_id` NULO
-- significa em cada tabela -- estado LEGITIMO, nao lixo (0031:23-41,
-- 0037:43-63, 0038:34-49). Trocar para `on delete restrict` exigiria DROPAR e
-- RECRIAR as cinco constraints (lock + revalidacao de cada tabela, incluindo
-- `transacoes`, a maior do banco) so para reimplementar o mesmo bloqueio que
-- um trigger da numa unica funcao nova, sem tocar nenhuma FK ja em producao.
-- E pior na mensagem: `on delete restrict` devolve 23503 no primeiro FK que o
-- Postgres checar, em ORDEM ARBITRARIA -- erro generico de UMA tabela, nunca
-- a contagem agregada das cinco. Um trigger `before delete` conta as cinco e
-- levanta UMA excecao com o resumo -- e o que o Step 7 (apagarSetor) traduz
-- para a tela.
--
-- ## `security definer` fecha o item (e) do docblock de `apagarSetor`
-- A contagem do CLIENTE e filtrada por RLS -- mede o que o CHAMADOR enxerga,
-- nao o que existe de verdade. Hoje isso e seguro so por acidente de escopo
-- (`setores_delete`, 0030:133-136, e dono-only, e o dono ve tudo); quebraria
-- em silencio se essa policy fosse alargada. O trigger roda como o DONO DA
-- FUNCAO (nao a role do chamador), entao conta o uso REAL nas cinco tabelas,
-- RLS ou nao -- e por isso esta guarda mora no banco, nao so no cliente.
--
-- ## Mensagem ASCII pura -- evita a armadilha da 0018
-- "Alimentacao" virou mojibake em 2026-07-31 por causa de acento cru numa
-- migration. A excecao daqui e so para TRADUCAO (Step 7 do brief da Tarefa 1)
-- -- ninguem le o texto cru na tela -- entao ASCII evita o problema por
-- completo, em vez de escapar Unicode.
--
-- Idempotente (`create or replace function`, `drop trigger if exists`). Segue
-- o padrao do irmao `preencher_setor_da_transacao` (0031:115-159): mesma
-- forma de trigger function, sem bloco de grant/revoke -- o mecanismo de
-- trigger do Postgres invoca a funcao sem checar EXECUTE (isso so importa
-- para chamada direta via SQL, e chamar uma trigger function fora de gatilho
-- ja e erro nativo do Postgres).
--
-- ## ATENCAO -- `espacos -> setores` e CASCADE, e este trigger fica NO CAMINHO
-- `setores.espaco_id` e `references public.espacos (id) on delete cascade`
-- (0030:57). Ou seja: apagar um ESPACO dispara `delete from setores` por
-- baixo, um setor por vez, e cada um passa por ESTE trigger. Depois desta
-- migration aplicada, `delete from public.espacos` numa empresa com QUALQUER
-- setor em uso estoura `55000` no meio do cascade, em vez de completar.
-- (a) Hoje isso nao e risco vivo: NENHUM caminho da aplicacao apaga espaco --
--     a 0022 define so `espacos_select` e `espacos_update`, sem policy de
--     `delete` em `espacos`. (b) Se um dia for preciso apagar um espaco de
--     proposito (suporte, LGPD, limpeza de teste), o contorno e
--     `alter table public.setores disable trigger
--     trg_impedir_apagar_setor_em_uso;` dentro da MESMA transacao do delete
--     (reabilitar depois, ou deixar a transacao cair -- `disable trigger` nao
--     sobrevive a um `rollback`), ou apagar os setores um a um por ultimo,
--     antes do espaco. Registrado aqui para quem topar com o 55000 num delete
--     de espaco nao ter de descobrir isso na hora.
--
-- ## Aplicar DENTRO de uma transacao (BEGIN/COMMIT), nao instrucao solta
-- O pooler 5432 e session mode -- BEGIN/COMMIT funciona (CLAUDE.md). Sem
-- transacao, aplicar instrucao por instrucao deixa `create or replace
-- function` e `create trigger` autocommitados ANTES do bloco `do $$` de
-- autoverificacao rodar -- se o separador de instrucoes engolir alguma (a
-- armadilha da 0019, medida em 2026-08-01), a autoverificacao falha dando a
-- impressao de "nada mudou" com a funcao (ou o trigger) ja vivos no banco.
-- Dentro de BEGIN/COMMIT, uma autoverificacao que falhe desfaz tudo -- e
-- exatamente a garantia que "COMMIT ok nao e prova de que algo mudou"
-- (armadilha da 0018, 2026-07-31) pede.
--
-- PG 17.6 (Supabase). NAO APLICADA em producao por esta tarefa -- aplicar
-- exige palavra explicita do dono, em passo proprio (Step 9 do brief).
-- ============================================================================

create or replace function public.impedir_apagar_setor_em_uso()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_partes text[] := '{}';
  v_n integer;
begin
  select count(*) into v_n from public.espaco_membros where setor_id = old.id;
  if v_n > 0 then v_partes := v_partes || format('%s pessoa(s)', v_n); end if;

  select count(*) into v_n from public.transacoes where setor_id = old.id;
  if v_n > 0 then v_partes := v_partes || format('%s lancamento(s)', v_n); end if;

  select count(*) into v_n from public.categorias where setor_id = old.id;
  if v_n > 0 then v_partes := v_partes || format('%s categoria(s)', v_n); end if;

  select count(*) into v_n from public.orcamentos where setor_id = old.id;
  if v_n > 0 then v_partes := v_partes || format('%s orcamento(s)', v_n); end if;

  select count(*) into v_n from public.metas where setor_id = old.id;
  if v_n > 0 then v_partes := v_partes || format('%s meta(s)', v_n); end if;

  if array_length(v_partes, 1) > 0 then
    raise exception 'setor em uso: %', array_to_string(v_partes, ', ')
      using errcode = '55000';
  end if;

  return old;
end;
$$;

comment on function public.impedir_apagar_setor_em_uso() is
  'BEFORE DELETE em setores: conta uso REAL (sem filtro de RLS, por ser '
  'security definer) nas cinco tabelas que apontam para setor_id -- '
  'espaco_membros, transacoes, categorias, orcamentos, metas -- e recusa '
  'apagar com errcode 55000 se alguma tiver linha. Fecha a janela TOCTOU e a '
  'cegueira por RLS da contagem do cliente em apagarSetor '
  '(app/src/lib/services/hierarquia.ts).';

drop trigger if exists trg_impedir_apagar_setor_em_uso on public.setores;
create trigger trg_impedir_apagar_setor_em_uso
  before delete on public.setores
  for each row execute function public.impedir_apagar_setor_em_uso();

-- Auto-verificacao: a funcao e o trigger existem e o trigger e BEFORE DELETE
-- em setores, para cada linha.
do $$
declare
  v_func    int;
  v_trigger int;
begin
  select count(*) into v_func
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'impedir_apagar_setor_em_uso';
  if v_func <> 1 then
    raise exception '0049: esperava a funcao impedir_apagar_setor_em_uso, achei %', v_func;
  end if;

  select count(*) into v_trigger
    from pg_trigger
   where tgname = 'trg_impedir_apagar_setor_em_uso'
     and tgrelid = 'public.setores'::regclass
     and not tgisinternal;
  if v_trigger <> 1 then
    raise exception '0049: esperava o trigger trg_impedir_apagar_setor_em_uso em setores, achei %', v_trigger;
  end if;
end $$;
