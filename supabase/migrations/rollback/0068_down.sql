-- supabase/migrations/rollback/0068_down.sql
-- ============================================================================
-- ROLLBACK DA 0068 -- ESTE ARQUIVO NAO E UMA MIGRATION.
--
-- ATENCAO -- RODE A `0069_down` ANTES DESTE ARQUIVO, nunca depois. A 0069
-- republicou `transferir_entre_contas` e `gerar_fatura_de_cartao` por
-- `create or replace`; se a 0069_down rodar DEPOIS desta, ela RECRIA as duas
-- funcoes sobre tabelas que este arquivo acabou de derrubar, e o banco fica com
-- RPC viva que morre na primeira chamada com 42P01.
-- A ORDEM DA SERIE E: 0069_down -> 0068_down -> 0067_down.
--
-- Derruba a fase Contas onda B: a conciliacao bancaria (12.4), o cartao com
-- fatura e a transferencia entre contas (12.5), os fornecedores (12.3), as
-- tres agregacoes da tela e a view de saldo por titulo.
--
-- ============================================================================
-- ATENCAO -- ELE E DESTRUTIVO E NAO TEM TESTE DE IDA E VOLTA. So a `0069_down`
-- tem; esta e a `0067_down` foram escritas e revisadas POR LEITURA (a divida
-- 247 -- "a serie de rollback parou na 0064" -- foi fechada em 21/09 com os
-- tres arquivos, e o teste de ida e volta ficou no ultimo da serie, que e o
-- unico cuja migration ainda nao esta em producao).
--
-- ATENCAO -- DADO DE PRODUCAO VAI JUNTO, E NAO HA COPIA EM LUGAR NENHUM:
--   * `public.conciliacoes` -- TODO fechamento de caixa ja assinado, com quem
--     conferiu e quando. E historico auditado, e nao volta;
--   * `public.fatura_de_cartao` -- TODA fatura de cartao, paga ou nao, com o
--     total fotografado do ciclo;
--   * `public.fornecedores` -- TODO cadastro de contraparte de despesa;
--   * `transacoes.fornecedor_id` -- o vinculo de cada despesa ao fornecedor
--     dela (a COLUNA cai, e com ela o vinculo de toda linha);
--   * `contas.dia_fechamento` / `contas.dia_vencimento` -- o ciclo configurado
--     de cada cartao.
--  As TRANSACOES nao sao apagadas -- nem as duas pernas das transferencias ja
-- feitas. Elas ficam, com `transferencia_id` preenchido e SEM o gatilho que as
-- fazia morrer em par: apagar uma perna depois deste rollback deixa a irma orfa,
-- escondida da DRE e somando no saldo. Isto NAO tem conserto neste arquivo (o
-- gatilho e da 0068); esta escrito aqui para quem for rodar saber.
--
-- ATENCAO -- O QUE ESTE ARQUIVO **NAO** DESFAZ, de proposito:
--   1. OS VERBOS `baixar_titulo` e `conciliar_banco` FICAM nos cargos nivel 1
--      protegidos. Verbo inerte nao faz mal -- e este arquivo derruba todo ponto
--      de aplicacao de `conciliar_banco`. Precedente literal: `0064_down`
--      ("NAO devolve verbo nenhum dos cargos"). Os VALORES do enum
--      `permissao_cargo` tambem ficam: o Postgres nao tem
--      `alter type ... drop value`, e a `0066_down` seria um no-op pelo mesmo
--      motivo da `0063_down`;
--   2. `uq_contas_espaco_id` (0068:41) FICA. E um indice unico sobre
--      `(espaco_id, id)` de `contas` -- uma coluna que ja e PK mais o espaco --,
--      nao muda comportamento nenhum, e derruba-lo aqui arriscaria bater numa FK
--      composta criada por uma fase FUTURA que tambem o use como alvo. Indice
--      redundante e barato; erro de dependencia em rollback nao e;
--   3. A COLUNA `transacoes.transferencia_id` FICA: ela nasce na 0067
--      (`0067:22-23`), nao aqui. Quem a derruba e a `0067_down`.
-- ============================================================================

begin;

-- === DOWN-A -- A VIEW E AS AGREGACOES (BLOCOS 8B e 8C) ======================
--  A VIEW CAI PRIMEIRO: ela LE `public.saldo_do_titulo` e projeta colunas de
-- `transacoes`, e `drop column fornecedor_id` mais abaixo bateria na dependencia
-- (2BP01) enquanto ela existisse.
--  SEM `cascade`, aqui e em todo `drop` deste arquivo: se algo inesperado
-- depender do objeto, o rollback tem de PARAR e ser lido, nunca arrastar junto.
drop view if exists public.titulos_em_aberto;

drop function if exists public.projecao_de_caixa(uuid, integer);
drop function if exists public.titulos_por_faixa(uuid, public.tipo_transacao);
drop function if exists public.posicao_de_caixa(uuid);

-- === DOWN-B -- TRANSFERENCIA ENTRE CONTAS (BLOCO 8) =========================
--  O GATILHO CAI ANTES DA FUNCAO DELE: `drop function` com gatilho pendurado
-- morre com 2BP01.
drop trigger if exists tg_transferencia_morre_em_par on public.transacoes;
drop function if exists public.tg_transferencia_morre_em_par();

--  `pagar_fatura_de_cartao` CAI ANTES de `transferir_entre_contas` porque
-- depende dela em EXECUCAO. A ordem nao e exigida pelo catalogo (corpo plpgsql
-- nao cria dependencia), mas deixar a chamadora viva sobre a chamada morta e
-- exatamente o estado que este arquivo existe para nao produzir.
drop function if exists public.pagar_fatura_de_cartao(uuid, uuid, date);
drop function if exists public.transferir_entre_contas(uuid, uuid, numeric, date, text);

-- === DOWN-C -- O CARTAO COM FATURA (BLOCO 7) ================================
drop function if exists public.gerar_fatura_de_cartao(uuid, date);

--  A TABELA LEVA JUNTO os dois indices, a policy e a FK composta dela.
drop table if exists public.fatura_de_cartao;

drop function if exists public.ciclo_do_cartao(smallint, date);

--  AS DUAS COLUNAS DO CICLO, e com elas os dois `check` da 0068
-- (`contas_ciclo_so_em_cartao` e `contas_dias_do_ciclo_validos`): `drop column`
-- leva a constraint que so fala daquela coluna. Os `drop constraint` explicitos
-- vao ANTES mesmo assim, porque `contas_dias_do_ciclo_validos` fala das DUAS
-- colunas -- derrubar a primeira coluna ja a levaria, e o `if exists` do segundo
-- comando e quem torna isso inofensivo.
alter table public.contas drop constraint if exists contas_dias_do_ciclo_validos;
alter table public.contas drop constraint if exists contas_ciclo_so_em_cartao;
alter table public.contas drop column if exists dia_vencimento;
alter table public.contas drop column if exists dia_fechamento;

-- === DOWN-D -- FORNECEDORES (BLOCO 8A) ======================================
--  A COLUNA CAI ANTES DA TABELA: `transacoes_fornecedor_fkey` aponta para
-- `fornecedores`, e `drop table` sem `cascade` bateria nela. Derrubar a coluna
-- leva a FK e o indice parcial `idx_transacoes_fornecedor` junto.
alter table public.transacoes drop constraint if exists transacoes_fornecedor_fkey;
alter table public.transacoes drop column if exists fornecedor_id;

drop table if exists public.fornecedores;

-- === DOWN-E -- AS RPCS E A TABELA DE CONCILIACAO (BLOCOS 4 e 6) =============
--  `fechar_conciliacao` e `abrir_conciliacao` caem antes de
-- `saldo_efetivado_da_conta`, que as duas chamam -- mesma razao do DOWN-B.
drop function if exists public.fechar_conciliacao(uuid);
drop function if exists public.abrir_conciliacao(uuid, date, numeric);
drop function if exists public.saldo_efetivado_da_conta(uuid, date);

--  ATENCAO -- AQUI MORRE O HISTORICO DE FECHAMENTO DE CAIXA. Ver o cabecalho.
--  A tabela leva junto os tres indices (inclusive o parcial
-- `uq_conciliacoes_aberta`), a policy e a FK composta.
drop table if exists public.conciliacoes;

-- === DOWN-F -- O GRANT FINO DE COLUNAS DE `transacoes` ======================
--
-- ATENCAO -- ESTE BLOCO E O ULTIMO, pelo mesmo motivo que o bloco original e o
-- ultimo da 0068: ele DERIVA de `pg_attribute` a lista de colunas de
-- `transacoes`, e tem de rodar DEPOIS de `fornecedor_id` ja ter sido derrubada
-- (DOWN-D). Rodando antes, ele reconcederia uma coluna que o DOWN-D apaga em
-- seguida, e o estado final dependeria da ordem sem ninguem ver.
--
--  O QUE ELE DEVOLVE: o estado ANTERIOR a 0068 -- `insert` e `update` de TABELA
-- CHEIA para `authenticated`, sem recorte de coluna.
--
-- ATENCAO -- ISTO REABRE, DE PROPOSITO, O BURACO QUE A 0068 FECHOU: com o grant
-- de tabela, o cliente volta a poder ESCREVER `transacoes.transferencia_id` --
-- e com ele plantar um `transferencia_id` alheio numa linha propria. O que
-- tornava aquilo destrutivo era o gatilho `tg_transferencia_morre_em_par`, que o
-- DOWN-B ja derrubou; o que sobra e uma linha com id de par que nao e par. E o
-- estado da 0067, e e o que "voltar para a 0067" significa.
--
--  `revoke` DE TABELA **NAO** LEVA os grants de COLUNA (eles sao privilegios
-- independentes no catalogo). Por isso o laco abaixo os revoga um a um, ANTES
-- do grant de tabela: sem ele o banco ficaria com os dois -- inofensivo na
-- pratica (o de tabela e superconjunto), mas seria um estado que nem a 0067 nem
-- a 0068 produzem, e rollback que inventa estado terceiro nao e rollback.
--  A FONTE E `pg_catalog.pg_attribute`, NUNCA `information_schema.columns`:
-- aquela e FILTRADA pelo privilegio de quem consulta, e um aplicador que nao
-- seja o dono da tabela veria uma lista CURTA -- revogaria menos do que deve,
-- sem erro nenhum. A mesma armadilha que a 0068 documenta no bloco original.
do $$
declare
  v_cols text;
begin
  select string_agg(quote_ident(a.attname), ', ' order by a.attnum)
    into v_cols
    from pg_catalog.pg_attribute a
   where a.attrelid = 'public.transacoes'::regclass
     and a.attnum > 0
     and not a.attisdropped;

  if v_cols is not null then
    execute format('revoke insert (%s) on table public.transacoes from authenticated, anon', v_cols);
    execute format('revoke update (%s) on table public.transacoes from authenticated, anon', v_cols);
  end if;

  execute 'grant insert, update on table public.transacoes to authenticated';
end $$;

--  A CONFERENCIA, e ela ABORTA. Sem isto, um `revoke`/`grant` que nao pegasse
-- deixaria o rollback "verde" com o cliente sem poder lancar -- o app quebrado
-- com o log dizendo sucesso, que e o modo de falha que esta fase ja pagou.
--  Perna POSITIVA primeiro (o cliente escreve), negativa depois (nao sobrou
-- grant de coluna). `pg_catalog`, nunca `information_schema`.
do $$
declare
  v_n integer;
begin
  if not has_table_privilege('authenticated', 'public.transacoes', 'INSERT')
     or not has_table_privilege('authenticated', 'public.transacoes', 'UPDATE') then
    raise exception '0068_down: authenticated ficou sem insert/update de TABELA em transacoes -- o app nao lanca mais';
  end if;

  select count(*) into v_n
    from pg_catalog.pg_attribute a
   cross join lateral unnest(array['INSERT','UPDATE']) as v(verbo)
   where a.attrelid = 'public.transacoes'::regclass
     and a.attnum > 0
     and not a.attisdropped
     and exists (
       select 1 from aclexplode(coalesce(a.attacl, '{}'::aclitem[])) as x
        where x.privilege_type = v.verbo);
  if coalesce(v_n, 0) <> 0 then
    raise exception '0068_down: sobrou grant de COLUNA em transacoes (% par(es)) -- o estado nao e o da 0067', v_n;
  end if;

  if exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
              where n.nspname = 'public'
                and c.relname in ('conciliacoes','fatura_de_cartao','fornecedores','titulos_em_aberto')) then
    raise exception '0068_down: sobrou objeto da onda B no schema';
  end if;
end $$;

commit;
