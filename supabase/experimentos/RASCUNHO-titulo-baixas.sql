-- ===========================================================================
-- RASCUNHO -- ISTO NAO E UMA MIGRATION.
--
-- Nao tem numero, nao mora em `supabase/migrations/`, nao e aplicado em
-- producao e NAO entra na rede do `bancoComMigrationsReais()` (que so varre
-- `^\d{4}_.*\.sql$` no primeiro nivel daquele diretorio). O unico consumidor
-- deste arquivo e `app/tests/prova-titulo-baixas.spec.ts`, que o aplica A MAO
-- depois das migrations reais.
--
-- PARA QUE ELE EXISTE: a "terceira forma" deliberada pelo conselho em 16/09
-- diz que `public.transacoes` CONTINUA sendo o titulo, que nasce um livro de
-- baixas (`public.titulo_baixas`), que `transacoes.valor` passa a ser o VALOR
-- DE FACE e que o saldo passa a ser `valor - soma das baixas`. `efetivada` fica
-- e vira PROJECAO de `saldo <= 0`.
--
-- Este arquivo e a encarnacao minima e literal desse modelo, feita para ser
-- ATACADA por uma prova descartavel antes de virar spec. Se a prova mostrar que
-- o modelo nao se sustenta, este arquivo morre com ela.
--
-- O QUE FOI DELIBERADAMENTE OMITIDO (e o motivo):
--  · numero de migration -- a 0065 esta reservada para a campanha Controladoria;
--  · RPC de baixar/estornar -- a prova insere no livro direto, porque o alvo da
--    prova e o que o CODIGO JA EM PRODUCAO faz com um titulo baixado, nao o
--    caminho novo;
--  · `gen_random_uuid()` sem qualificar -- em producao o pgcrypto vive em
--    `extensions` (armadilha do CLAUDE.md). Rascunho: fica como esta, mas a
--    spec real tem de qualificar;
--  · toda a alcada (`posso_no_setor`), o `origem` como enum, a conciliacao por
--    `fitid`, e a RLS de verdade. A policy abaixo e forma, nao prova.
-- ===========================================================================

create table if not exists public.titulo_baixas (
  id              uuid primary key default gen_random_uuid(),
  espaco_id       uuid        not null references public.espacos (id)    on delete cascade,

  --  A FK QUE E O CORACAO DO EXPERIMENTO. `on delete restrict` e a escolha de
  -- dominio: um titulo com dinheiro recebido em cima NAO PODE ser apagado.
  -- A prova mede exatamente o que acontece com quem HOJE apaga
  -- `transacoes` sem perguntar (a D3 da `emitir_fatura`, o efeito 1 de
  -- `cancelar_fatura`, a perna `titulo_removido` de
  -- `emitir_credito_de_fatura`).
  --  ATENCAO (CLAUDE.md): `restrict` viola com 23001 no PGlite (PG 18.3) e
  -- 23503 na producao (PG 17.6). Toda assercao aceita OS DOIS.
  transacao_id    uuid        not null references public.transacoes (id) on delete restrict,

  data_baixa      date        not null default current_date,
  valor_principal numeric(14,2) not null check (valor_principal > 0),
  juros           numeric(14,2) not null default 0 check (juros    >= 0),
  multa           numeric(14,2) not null default 0 check (multa    >= 0),
  desconto        numeric(14,2) not null default 0 check (desconto >= 0),
  conta_id        uuid        not null references public.contas (id),
  origem          text        not null default 'manual',
  fitid           text,
  criado_por      uuid        references auth.users (id) on delete set null,
  criado_em       timestamptz not null default now()
);

create index if not exists titulo_baixas_transacao_idx on public.titulo_baixas (transacao_id);
create index if not exists titulo_baixas_espaco_idx    on public.titulo_baixas (espaco_id, data_baixa);

comment on table public.titulo_baixas is
  'RASCUNHO 16/09 -- o livro de baixas da terceira forma. Uma linha por '
  'recebimento/pagamento parcial ou total de um titulo (= uma linha de '
  '`transacoes`). `transacoes.valor` e o valor de FACE; o saldo e '
  '`valor - sum(valor_principal)`.';

-- ── o saldo, como funcao, para nao repetir a conta em lugar nenhum ──────────
create or replace function public.saldo_do_titulo(p_transacao uuid)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select t.valor - coalesce((
           select sum(b.valor_principal) from public.titulo_baixas b
            where b.transacao_id = t.id), 0)
    from public.transacoes t
   where t.id = p_transacao;
$$;

comment on function public.saldo_do_titulo(uuid) is
  'RASCUNHO -- saldo do titulo: valor de face menos a soma do principal baixado. '
  'Devolve NULL para transacao inexistente (a doutrina do nulo do CLAUDE.md vale: '
  'quem comparar isso dentro de um `if not` precisa de `coalesce`).';

-- ── `efetivada` como PROJECAO de `saldo <= 0` ──────────────────────────────
--  Esta e a metade do modelo que o conselho escolheu para nao mexer nas 69
-- ocorrencias de `efetivada` em 25 arquivos, e e ela que a prova ataca: com uma
-- baixa PARCIAL o saldo e 700, logo `efetivada` continua FALSE -- e todo codigo
-- de producao que decide por `efetivada` continua vendo "previsao nao
-- realizada" num titulo que JA TEM R$ 300 dentro.
create or replace function public.projetar_efetivada()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tx uuid;
begin
  v_tx := coalesce(new.transacao_id, old.transacao_id);
  update public.transacoes t
     set efetivada = coalesce(public.saldo_do_titulo(v_tx), t.valor) <= 0
   where t.id = v_tx;
  return null;
end $$;

drop trigger if exists trg_projetar_efetivada on public.titulo_baixas;
create trigger trg_projetar_efetivada
  after insert or update or delete on public.titulo_baixas
  for each row execute function public.projetar_efetivada();

-- ── RLS: FORMA, nao prova (ver o cabecalho) ────────────────────────────────
alter table public.titulo_baixas enable row level security;

drop policy if exists titulo_baixas_select on public.titulo_baixas;
create policy titulo_baixas_select on public.titulo_baixas
  for select to authenticated
  using (espaco_id in (select m.espaco_id from public.espaco_membros m
                        where m.usuario_id = auth.uid()));
