-- 0002_enums.sql
-- Enums do domínio financeiro. Os valores batem 1:1 com os literais de string
-- definidos em `app/src/types/*.ts` (fonte da verdade do lado do app).
--
-- Cada `create type` é embrulhado num bloco idempotente para poder reaplicar o
-- schema sem erro "type already exists".

-- Conta['tipo'] — app/src/types/conta.ts
do $$ begin
  create type public.tipo_conta as enum ('carteira', 'banco', 'cartao');
exception when duplicate_object then null;
end $$;

-- Categoria['tipo'] — app/src/types/categoria.ts
do $$ begin
  create type public.tipo_categoria as enum ('despesa', 'receita');
exception when duplicate_object then null;
end $$;

-- Transacao['tipo'] — app/src/types/transacao.ts
do $$ begin
  create type public.tipo_transacao as enum ('entrada', 'saida');
exception when duplicate_object then null;
end $$;

-- Transacao['origem'] — a fundação da captura automática (manual/notificacao/boleto/banco).
do $$ begin
  create type public.origem_transacao as enum ('manual', 'notificacao', 'boleto', 'banco');
exception when duplicate_object then null;
end $$;

-- Meta['status'] — app/src/types/meta.ts
do $$ begin
  create type public.status_meta as enum ('ativa', 'concluida', 'arquivada');
exception when duplicate_object then null;
end $$;

-- Perfil['tema'] — app/src/types/perfil.ts
do $$ begin
  create type public.tema_perfil as enum ('claro', 'escuro', 'sistema');
exception when duplicate_object then null;
end $$;
