-- 0004_indexes.sql
-- Índices de performance para os padrões de acesso das abas + idempotência da ingestão.

-- Toda listagem é filtrada por dono; índices por usuario_id aceleram o RLS + filtros.
create index if not exists idx_contas_usuario     on public.contas (usuario_id);
create index if not exists idx_categorias_usuario on public.categorias (usuario_id);
create index if not exists idx_metas_usuario      on public.metas (usuario_id);

-- Aba Gastos/Carteira: lista de transações do usuário ordenada por data (desc).
create index if not exists idx_transacoes_usuario_data on public.transacoes (usuario_id, data desc);
-- Saldo por conta e filtros por categoria.
create index if not exists idx_transacoes_conta     on public.transacoes (conta_id);
create index if not exists idx_transacoes_categoria on public.transacoes (categoria_id);

-- Orçamento vs. real por mês.
create index if not exists idx_orcamentos_usuario_mes on public.orcamentos (usuario_id, mes_referencia);

-- Aba Metas: aportes de uma meta (progresso, ritmo, projeção).
create index if not exists idx_aportes_meta    on public.aportes (meta_id);
create index if not exists idx_aportes_usuario on public.aportes (usuario_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- IDEMPOTÊNCIA DA INGESTÃO AUTOMÁTICA (companheiro Android)
-- Uma notificação nunca pode virar duas transações. O app nativo calcula uma
-- chave estável (ex.: hash de pacote+texto+timestamp da notificação) e a envia em
-- `origem_metadata->>'dedupe_key'`. Este índice único parcial rejeita o segundo
-- insert com a mesma chave para o mesmo usuário, sem afetar lançamentos manuais
-- (que não têm dedupe_key). O app nativo deve tratar violação de unicidade como
-- "já capturado" (no-op).
-- ─────────────────────────────────────────────────────────────────────────────
create unique index if not exists uq_transacoes_dedupe_key
  on public.transacoes (usuario_id, (origem_metadata->>'dedupe_key'))
  where origem_metadata ? 'dedupe_key';
