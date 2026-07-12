-- 0005_updated_at_trigger.sql
-- Mantém `atualizado_em` sempre em now() a cada UPDATE, em todas as tabelas.
-- Evita depender do cliente para setar o timestamp (e impede que ele o falsifique).

create or replace function public.set_atualizado_em()
returns trigger
language plpgsql
as $$
begin
  new.atualizado_em := now();
  return new;
end;
$$;

-- Aplica o gatilho em cada tabela. `drop ... if exists` deixa a migration reaplicável.
do $$
declare
  t text;
begin
  foreach t in array array['perfis', 'contas', 'categorias', 'transacoes', 'orcamentos', 'metas', 'aportes']
  loop
    execute format('drop trigger if exists trg_atualizado_em on public.%I;', t);
    execute format(
      'create trigger trg_atualizado_em before update on public.%I
         for each row execute function public.set_atualizado_em();', t);
  end loop;
end $$;
