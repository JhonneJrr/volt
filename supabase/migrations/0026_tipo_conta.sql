-- ============================================================================
-- 0026 — tipo da conta (pessoal | trabalho) e marca de senha provisoria
-- Fase Empresa 2A · spec docs/superpowers/specs/2026-08-15-volt-empresa-design.md
-- ----------------------------------------------------------------------------
-- ADITIVA: colunas nulaveis-com-default e uma funcao republicada. O app em
-- producao continua funcionando sem nenhuma mudanca (toda conta existente e
-- 'pessoal', que e o default).
--
-- ## A decisao de seguranca desta migration
-- `raw_app_meta_data` SO o service_role escreve; `raw_user_meta_data` o cliente
-- escreve no signUp. O gatilho aceita os DOIS canais, com app_metadata vencendo:
--   · funcionario  -> criado pela Edge Function, app_metadata manda;
--   · admin master -> faz signUp normal, so alcanca user_metadata.
-- Aceitar a dica do cliente e seguro porque forjar 'trabalho' e AUTOLESAO (a
-- conta nasce sem espaco e sem seed = app vazio), nao escalada. A direcao
-- perigosa -- funcionario se declarar 'pessoal' -- e impossivel: app_metadata
-- vence e o cliente nao o alcanca.
--
-- ## handle_new_user() v5
-- Corpo da v4 (0024, bloco E) com DUAS mudancas: grava `tipo_conta` no perfil, e
-- pula espaco pessoal + 12 categorias + conta "Carteira" quando o tipo e
-- 'trabalho'. Os tres nomes acentuados continuam em escape Unicode -- releia o
-- cabecalho da 0018 antes de "consertar" isso.
--
-- O bloco da tenancy segue com `exception when others then null`: este gatilho
-- roda DENTRO da transacao do GoTrue e qualquer excecao aqui derruba o SIGNUP.
--
-- Idempotente. PG 17.6 (Supabase); verificada em PGlite
-- (app/tests/migration-0026.spec.ts). Aplicar instrucao por instrucao, dentro de
-- BEGIN/COMMIT, com ensaio a seco.
-- ============================================================================

-- === Bloco A0: o enum ganha `membro` ========================================
-- Com os cargos prontos removidos (spec D6), cinco dos seis valores de
-- `papel_espaco` viraram letra morta. Gravar um funcionario como 'leitura' com
-- cargo "Diretor Financeiro" seria mentira no banco. A Edge Function
-- `criar-funcionario` (T6) INSERE com este valor -- sem ele, 22P02.
--
-- `add value` pode rodar em transacao (PG 12+) desde que o valor novo NAO seja
-- usado na MESMA transacao. Esta migration so o declara; quem o usa e a T6.
alter type public.papel_espaco add value if not exists 'membro';


-- === Bloco A: colunas novas em `perfis` =====================================
alter table public.perfis
  add column if not exists tipo_conta text not null default 'pessoal';

alter table public.perfis
  add column if not exists senha_provisoria boolean not null default false;

do $$ begin
  alter table public.perfis
    add constraint perfis_tipo_conta_valido
    check (tipo_conta in ('pessoal', 'trabalho'));
exception when duplicate_object then null;
end $$;

comment on column public.perfis.tipo_conta is
  'pessoal = self-signup na URL pessoal; trabalho = conta de empresa. Decidido '
  'pelo gatilho a partir de app_metadata (servidor) ou user_metadata (cliente). '
  'Conta de trabalho NAO tem espaco pessoal -- e esse vazio que barra a porta errada.';

comment on column public.perfis.senha_provisoria is
  'true enquanto a pessoa nao trocou a senha que o admin lhe entregou. Limpo '
  'pelo gatilho on_auth_user_password_changed, NUNCA pelo cliente.';

-- === Bloco B: handle_new_user() v5 ==========================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tipo text;
begin
  -- app_metadata (servidor) vence user_metadata (cliente); 'pessoal' por omissao.
  v_tipo := coalesce(
    nullif(new.raw_app_meta_data  ->> 'tipo_conta', ''),
    nullif(new.raw_user_meta_data ->> 'tipo_conta', ''),
    'pessoal'
  );
  if v_tipo not in ('pessoal', 'trabalho') then
    v_tipo := 'pessoal';
  end if;

  insert into public.perfis (id, nome, avatar_url, email_login, tipo_conta)
  values (
    new.id,
    nullif(new.raw_user_meta_data ->> 'nome', ''),
    nullif(new.raw_user_meta_data ->> 'avatar_url', ''),
    new.email,
    v_tipo
  )
  on conflict (id) do nothing;

  -- Conta de trabalho para aqui: sem espaco pessoal, sem categorias, sem conta.
  if v_tipo = 'trabalho' then
    return new;
  end if;

  -- Tenancy (0022): espaco pessoal com id = uid + vinculo de dono.
  -- SIGNUP JAMAIS PODE FALHAR POR CAUSA DESTE BLOCO.
  begin
    insert into public.espacos (id, nome, pessoal)
    values (
      new.id,
      coalesce(nullif(new.raw_user_meta_data ->> 'nome', ''), 'Pessoal'),
      true
    )
    on conflict (id) do nothing;

    insert into public.espaco_membros (espaco_id, usuario_id, papel)
    values (new.id, new.id, 'dono')
    on conflict do nothing;
  exception when others then
    null;
  end;

  insert into public.categorias (espaco_id, nome, icone, cor, tipo)
  values
    (new.id, U&'Alimenta\00E7\00E3o', 'utensils',      '#f97316', 'despesa'),
    (new.id, 'Mercado',               'shopping-cart', '#22c55e', 'despesa'),
    (new.id, 'Transporte',            'car',           '#3b82f6', 'despesa'),
    (new.id, 'Moradia',               'house',         '#8b5cf6', 'despesa'),
    (new.id, 'Lazer',                 'party-popper',  '#ec4899', 'despesa'),
    (new.id, U&'Sa\00FAde',           'pill',          '#ef4444', 'despesa'),
    (new.id, 'Contas',                'receipt',       '#eab308', 'despesa'),
    (new.id, 'Assinaturas',           'tv',            '#06b6d4', 'despesa'),
    (new.id, 'Compras',               'shopping-bag',  '#a855f7', 'despesa'),
    (new.id, U&'Sal\00E1rio',         'banknote',      '#16a34a', 'receita'),
    (new.id, 'Freela',                'briefcase',     '#0ea5e9', 'receita'),
    (new.id, 'Rendimentos',           'trending-up',   '#14b8a6', 'receita');

  if not exists (select 1 from public.contas where espaco_id = new.id) then
    insert into public.contas (espaco_id, nome, tipo, icone, cor, saldo_inicial, incluir_no_saldo_geral)
    values (new.id, 'Carteira', 'carteira', 'wallet', '#6d5efc', 0, true);
  end if;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- === Bloco C: a marca so morre com troca REAL de senha ======================
-- Um RPC que o cliente chamasse poderia ser chamado SEM trocar a senha. Aqui a
-- fonte e o proprio hash: se `encrypted_password` mudou, a senha mudou.
create or replace function public.limpar_senha_provisoria()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.encrypted_password is distinct from old.encrypted_password then
    update public.perfis set senha_provisoria = false where id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists on_auth_user_password_changed on auth.users;
create trigger on_auth_user_password_changed
  after update of encrypted_password on auth.users
  for each row execute function public.limpar_senha_provisoria();
