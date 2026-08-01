-- ============================================================================
-- 0019_investimentos.sql
-- Fase 7b — Carteira de investimentos. UMA tabela: `ativos`.
--
-- v1 e POSICAO, nao historico: `quantidade` e `preco_medio` sao editaveis
-- direto (comprar mais = editar a linha). A tabela `movimentos_investimento`
-- (compras/vendas com preco medio derivado) fica para a v2 — por isso o
-- UNIQUE (usuario_id, id) do Bloco A ja nasce aqui: e o pre-requisito da FK
-- composta da Fase 19 para quando existir um filho apontando para `ativos`.
--
-- COBERTURA: acoes/FIIs brasileiros + cripto — os que tem cotacao por API
-- gratuita. Renda fixa (CDB/Tesouro) NAO entra na v1: nao tem cotacao, exige
-- projecao por indexador.
--
-- UNIDADES (a armadilha desta fase):
--   `preco_medio` esta em REAIS, numeric(14,2), como todo dinheiro do resto do
--   app (o cliente e quem converte de/para centavos inteiros nas SOMAS).
--   `quantidade` e FRACIONARIA — numeric(18,8) — porque cripto se compra em
--   fracao (0.00042100 BTC). Nunca arredonde quantidade para inteiro.
--
-- ARQUIVO EM ASCII PURO: nenhum acento como caractere, nem em comentario.
-- E a licao da 0018 — o arquivo estava em UTF-8 valido e mesmo assim o acento
-- chegou corrompido ao banco. Texto acentuado que PRECISASSE ir para o banco
-- iria como escape Unicode do Postgres (U&'...\00E7...'), nunca como o
-- caractere. Esta migration nao grava nenhum dado, entao nao ha literal
-- acentuado — e o enum usa 'acao' sem cedilha, igual a 'cartao' de tipo_conta.
--
-- Idempotente: pode ser reaplicada. PG 17.6.
--
-- COMO APLICAR: instrucao por instrucao, conferindo o `rowCount` de cada uma,
-- e relendo o banco no fim. Mandar o arquivo inteiro numa query so pelo pooler
-- devolve COMMIT com sucesso e NAO altera nada — foi o que aconteceu com a
-- 0018 em 2026-07-31.
-- ============================================================================

-- ── Bloco A: enum ───────────────────────────────────────────────────────────
-- Estilo da 0002: `create type` embrulhado em bloco idempotente. Os valores
-- batem 1:1 com os literais de string de `app/src/types/*.ts`.
do $$ begin
  create type public.classe_ativo as enum ('acao', 'fii', 'cripto');
exception when duplicate_object then null; end $$;

-- ── Bloco B: tabela ─────────────────────────────────────────────────────────
-- Convencoes de RegistroBase (0003): id uuid PK, usuario_id com FK para
-- auth.users on delete cascade, criado_em/atualizado_em timestamptz.
create table if not exists public.ativos (
  id            uuid primary key default gen_random_uuid(),
  usuario_id    uuid not null references auth.users (id) on delete cascade,
  ticker        text not null,
  nome          text not null,
  classe        public.classe_ativo not null,
  quantidade    numeric(18, 8) not null check (quantidade > 0),
  preco_medio   numeric(14, 2) not null check (preco_medio >= 0),
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  -- Um ativo por usuario: comprar mais e EDITAR a linha, nao criar outra.
  -- Escopo por dono — dois usuarios podem ter o mesmo ticker.
  constraint uq_ativos_usuario_ticker unique (usuario_id, ticker),
  -- Pre-requisito da FK composta da Fase 19 (0016): a mae precisa de uma
  -- unicidade que cubra exatamente (usuario_id, id) para um filho futuro
  -- (movimentos_investimento, v2) poder amarrar dono-da-linha = dono-do-pai.
  constraint uq_ativos_usuario_id unique (usuario_id, id)
);
-- Os COMMENTs abaixo sao DADO (vao para pg_description), entao seguem a regra da
-- 0018: acento em escape Unicode, nunca o caractere. Cada um e UM literal so —
-- COMMENT ON aceita constante de string, nao expressao, entao nao da para
-- concatenar com `||`. Legenda dos escapes usados aqui:
--   \00E1 a-agudo   \00E3 a-til    \00E7 c-cedilha
--   \00E9 e-agudo   \00F3 o-agudo  \00C1 A-agudo     \00C9 E-agudo
comment on table public.ativos is U&'Posi\00E7\00E3o de investimento por ativo (Fase 7b). v1 \00E9 posi\00E7\00E3o, n\00E3o hist\00F3rico: quantidade e preco_medio s\00E3o editados direto. Um ativo por (usu\00E1rio, ticker).';
comment on column public.ativos.ticker is U&'C\00F3digo da fonte de cota\00E7\00E3o: brapi para a\00E7\00E3o/fii (PETR4, HGLG11); id da CoinGecko para cripto (bitcoin). \00C9 a chave usada na chamada em lote.';
comment on column public.ativos.quantidade is U&'FRACION\00C1RIA (cripto): numeric(18,8). Nunca arredondar para inteiro; 0.00042100 BTC \00E9 uma posi\00E7\00E3o v\00E1lida.';
comment on column public.ativos.preco_medio is U&'Pre\00E7o m\00E9dio de compra em REAIS (n\00E3o em centavos), como o resto do app.';

-- Default do dono (0010): o app omite `usuario_id` no insert e o RLS so
-- VERIFICA, nao preenche — sem este default todo insert daria 42501.
-- Em `alter table` separado (e nao inline) para ser auto-corretivo numa base
-- onde a tabela ja exista sem o default.
alter table public.ativos alter column usuario_id set default auth.uid();

-- ── Bloco C: indices ────────────────────────────────────────────────────────
-- A listagem da aba Investir e "todos os ativos do dono, na ordem em que foram
-- adicionados" (mesmo `order('criado_em')` de contas/metas). O indice implicito
-- da UNIQUE acima ja cobre o filtro por usuario_id, mas nao a ORDENACAO; este
-- indice cobre filtro + ordem numa varredura so. Mesma forma de idx_fatos_usuario.
create index if not exists idx_ativos_usuario on public.ativos (usuario_id, criado_em);

-- Cotacao e buscada em lote por classe (brapi p/ acao+fii, CoinGecko p/ cripto):
-- a tela agrupa os tickers do dono por classe antes de chamar a Edge Function.
create index if not exists idx_ativos_usuario_classe on public.ativos (usuario_id, classe);

-- ── Bloco D: trigger atualizado_em ──────────────────────────────────────────
-- Mesma funcao generica public.set_atualizado_em() da 0005, ja usada pelas
-- outras 11 tabelas. Aqui vai explicito (padrao da 0013/0014) porque a 0005 nao
-- e reexecutada; no `schema.sql` consolidado 'ativos' entra no array do foreach.
drop trigger if exists trg_atualizado_em on public.ativos;
create trigger trg_atualizado_em before update on public.ativos
  for each row execute function public.set_atualizado_em();

-- ── Bloco E: RLS — deny-by-default + as 4 policies do padrao ────────────────
-- Habilitar RLS ja NEGA tudo por padrao; as policies abaixo abrem exatamente o
-- que o dono pode fazer. WITH CHECK impede inserir/"mover" uma linha para outro
-- dono. Mesmo padrao usuario_id = auth.uid() da 0006.
alter table public.ativos enable row level security;

drop policy if exists ativos_select on public.ativos;
create policy ativos_select on public.ativos for select using (usuario_id = auth.uid());
drop policy if exists ativos_insert on public.ativos;
create policy ativos_insert on public.ativos for insert with check (usuario_id = auth.uid());
drop policy if exists ativos_update on public.ativos;
create policy ativos_update on public.ativos for update using (usuario_id = auth.uid()) with check (usuario_id = auth.uid());
drop policy if exists ativos_delete on public.ativos;
create policy ativos_delete on public.ativos for delete using (usuario_id = auth.uid());

-- ── Bloco F: deny-by-default de privilegios (Fase 19 / 0016) ────────────────
-- O `alter default privileges` da 0016 ja deveria dar isto a uma tabela criada
-- pelo papel `postgres`, mas so vale se ESTA migration for aplicada por ele.
-- Repetir explicitamente e defesa em profundidade e custa nada (idempotente):
-- `anon` (pre-login) nao toca a tabela; `authenticated` tem DML, sempre filtrado
-- pelo RLS. `service_role` fica intocado, de proposito.
revoke all on table public.ativos from anon;
revoke all on table public.ativos from authenticated;
grant select, insert, update, delete on table public.ativos to authenticated;

-- ── Bloco G: realtime ───────────────────────────────────────────────────────
-- `ativos` ENTRA na publicacao `supabase_realtime`, igual as outras seis
-- tabelas de dados do dono (0008: contas, categorias, transacoes, orcamentos,
-- metas, aportes).
--
-- POR QUE (a revisao de 2026-08-01 apontou que `useRealtimeSync` assinava uma
-- tabela fora da publicacao — assinatura que nao entrega evento nenhum, um
-- no-op silencioso). Havia duas saidas: somar a tabela aqui, ou tirar `ativos`
-- do hook. Somar, porque o segundo ator EXISTE: e o mesmo dono no outro
-- dispositivo. O app e um PWA usado no celular e no desktop, e foi exatamente
-- para isso que a 0008 existe. O raciocinio de `conversas`/`mensagens` ("so a
-- propria aba escreve") nao se aplica: editar a posicao de PETR4 no celular tem
-- de aparecer no desktop aberto, como ja acontece com uma conta ou uma meta.
--
-- Mesmo bloco idempotente da 0008: so adiciona se ainda nao estiver la. RLS
-- continua valendo no stream — cada cliente so recebe eventos das PROPRIAS
-- linhas (Bloco E).
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'ativos'
  ) then
    alter publication supabase_realtime add table public.ativos;
  end if;
end $$;
