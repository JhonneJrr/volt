-- Desfaz a 0026. NAO restaura a handle_new_user() v4 automaticamente: copie o
-- bloco E da 0024 e reaplique-o se precisar voltar de verdade.
drop trigger if exists on_auth_user_password_changed on auth.users;
drop function if exists public.limpar_senha_provisoria();
alter table public.perfis drop constraint if exists perfis_tipo_conta_valido;
alter table public.perfis drop column if exists senha_provisoria;
alter table public.perfis drop column if exists tipo_conta;
-- O valor 'membro' do enum NAO e removido: o Postgres nao suporta remover valor
-- de enum, e ele e inofensivo se ninguem o usar.
