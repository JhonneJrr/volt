/**
 * Réplica mínima do schema PRÉ-0017 para o PGlite, com tudo de que a migration
 * depende: enums, metas/aportes com a FK COMPOSTA da 0016 (é ela que segura o
 * FOR KEY SHARE), conversas/mensagens com propostas jsonb (0013),
 * trg_atualizado_em (0005), RLS+policies (0006) e os papéis do Supabase
 * (anon/authenticated — o Bloco E da 0017 revoga EXECUTE deles).
 *
 * Sob o superusuário do PGlite o RLS é BYPASSADO — as policies existem para a
 * migration não quebrar, não para testar RLS aqui.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PGlite } from '@electric-sql/pglite';

export const USUARIO = '11111111-1111-1111-1111-111111111111';
export const OUTRO = '22222222-2222-2222-2222-222222222222';

/** Sobe a partir do cwd até achar a migration (npm test roda de `app/`). */
export function lerMigration0017(): string {
  let dir = process.cwd();
  for (let i = 0; i < 5; i += 1) {
    const alvo = join(dir, 'supabase', 'migrations', '0017_status_meta_reconciliado.sql');
    if (existsSync(alvo)) return readFileSync(alvo, 'utf8');
    dir = join(dir, '..');
  }
  throw new Error('0017_status_meta_reconciliado.sql não encontrada subindo a partir de ' + process.cwd());
}

export async function montarSchemaBase(db: PGlite): Promise<void> {
  await db.exec(`
    create schema if not exists auth;
    create table if not exists auth.users (id uuid primary key);
    create or replace function auth.uid() returns uuid
      language sql stable as $fn$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $fn$;

    -- papéis do Supabase (o Bloco E da 0017 os referencia)
    do $$ begin create role anon; exception when duplicate_object then null; end $$;
    do $$ begin create role authenticated; exception when duplicate_object then null; end $$;

    do $$ begin create type public.status_meta as enum ('ativa','concluida','arquivada');
    exception when duplicate_object then null; end $$;
    do $$ begin create type public.papel_mensagem as enum ('user','assistant');
    exception when duplicate_object then null; end $$;

    -- metas (0003) + UNIQUE(usuario_id,id) da 0016
    create table if not exists public.metas (
      id            uuid primary key default gen_random_uuid(),
      usuario_id    uuid not null references auth.users (id) on delete cascade,
      nome          text not null,
      valor_alvo    numeric(14,2) not null check (valor_alvo >= 0),
      prazo         date,
      icone         text,
      cor           text,
      status        public.status_meta not null default 'ativa',
      criado_em     timestamptz not null default now(),
      atualizado_em timestamptz not null default now(),
      constraint uq_metas_usuario_id unique (usuario_id, id)
    );

    -- aportes (0003) + FK COMPOSTA da 0016 (é ela que segura o FOR KEY SHARE)
    create table if not exists public.aportes (
      id            uuid primary key default gen_random_uuid(),
      usuario_id    uuid not null references auth.users (id) on delete cascade,
      meta_id       uuid not null,
      valor         numeric(14,2) not null check (valor >= 0),
      data          date not null,
      observacao    text,
      criado_em     timestamptz not null default now(),
      atualizado_em timestamptz not null default now(),
      constraint aportes_meta_fkey foreign key (usuario_id, meta_id)
        references public.metas (usuario_id, id) on delete cascade
    );

    create table if not exists public.conversas (
      id            uuid primary key default gen_random_uuid(),
      usuario_id    uuid not null references auth.users (id) on delete cascade,
      titulo        text,
      arquivada     boolean not null default false,
      criado_em     timestamptz not null default now(),
      atualizado_em timestamptz not null default now(),
      constraint uq_conversas_usuario_id unique (usuario_id, id)
    );

    create table if not exists public.mensagens (
      id            uuid primary key default gen_random_uuid(),
      usuario_id    uuid not null references auth.users (id) on delete cascade,
      conversa_id   uuid not null,
      papel         public.papel_mensagem not null,
      conteudo      text not null default '',
      propostas     jsonb not null default '[]'::jsonb,
      criado_em     timestamptz not null default now(),
      atualizado_em timestamptz not null default now(),
      constraint mensagens_conversa_fkey foreign key (usuario_id, conversa_id)
        references public.conversas (usuario_id, id) on delete cascade
    );

    create index if not exists idx_aportes_meta on public.aportes (meta_id);

    -- 0005
    create or replace function public.set_atualizado_em() returns trigger
    language plpgsql as $fn$
    begin new.atualizado_em := now(); return new; end;
    $fn$;
    do $$ declare t text; begin
      foreach t in array array['metas','aportes','conversas','mensagens'] loop
        execute format('drop trigger if exists trg_atualizado_em on public.%I;', t);
        execute format('create trigger trg_atualizado_em before update on public.%I
                        for each row execute function public.set_atualizado_em();', t);
      end loop;
    end $$;

    -- 0006 (RLS ligado; bypassado sob superusuário — ver cabeçalho)
    do $$ declare t text; begin
      foreach t in array array['metas','aportes','conversas','mensagens'] loop
        execute format('alter table public.%I enable row level security;', t);
        execute format('drop policy if exists %I_select on public.%I;', t, t);
        execute format('create policy %I_select on public.%I for select using (usuario_id = auth.uid());', t, t);
        execute format('drop policy if exists %I_update on public.%I;', t, t);
        execute format('create policy %I_update on public.%I for update using (usuario_id = auth.uid()) with check (usuario_id = auth.uid());', t, t);
      end loop;
    end $$;
  `);
  await db.query(`insert into auth.users (id) values ($1), ($2) on conflict do nothing`, [
    USUARIO,
    OUTRO,
  ]);
}
