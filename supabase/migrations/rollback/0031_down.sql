-- Reversao da 0031. O gatilho sai antes da coluna que ele escreve.
drop trigger if exists trg_preencher_setor on public.transacoes;
drop function if exists public.preencher_setor_da_transacao();

alter table public.transacoes drop constraint if exists fk_transacao_setor;
drop index if exists public.idx_transacoes_espaco_setor;
alter table public.transacoes drop column if exists setor_id;

alter table public.espaco_membros drop constraint if exists fk_membro_cargo;
alter table public.espaco_membros drop constraint if exists fk_membro_setor;
alter table public.espaco_membros drop column if exists cargo_id;
alter table public.espaco_membros drop column if exists setor_id;
alter table public.espaco_membros drop column if exists ativo;
