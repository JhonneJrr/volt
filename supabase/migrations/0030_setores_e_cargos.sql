-- ============================================================================
-- 0030 -- Setores e cargos: o cadastro que o CLIENTE monta
-- Fase Empresa 2B, Onda 1 (motor). Spec: docs/superpowers/specs/
-- 2026-08-15-volt-empresa-design.md, decisoes D6 e D9.
-- ----------------------------------------------------------------------------
-- ## Sem preset nosso (D6)
-- Nenhuma linha de setor ou cargo nasce aqui. Preset nosso vira vocabulario
-- nosso na boca do cliente: se a empresa chama de "Analista de contas", nada
-- nosso deveria chamar de "Lancador".
--
-- ## Por que 7 verbos e nao os 10 do mockup
-- "Aprovar pagamento", "Ver a DRE" e "Conciliar banco" NAO TEM MECANISMO no
-- Volt de hoje, e a propria spec poe DRE e contas a pagar/receber fora de
-- escopo. Checkbox que nao governa nada e promessa falsa -- num controle de
-- acesso, a pior especie. Entram quando o mecanismo existir; `add value` em
-- enum e barato (ver o comentario do bloco A da 0022).
--
-- ## Menor privilegio no default, e isso e desenho (D6)
-- `escopo` default 'proprios' e `permissoes` default com os TRES verbos que a
-- spec D6 nomeia (lancar, anexar_nota, editar_proprio): cargo novo enxerga so
-- o que ele mesmo fez e nao encosta no lancamento de ninguem. O contrario --
-- tudo ligado -- seria preset disfarcado.
-- (Uma versao anterior deste plano usava '{}'. A auditoria de 2026-08-20 pegou
-- que isso e MAIS restritivo que a spec e, sem tela de trocar cargo, deixaria
-- todo funcionario sem poder lancar, sem conserto pelo produto.)
--
-- ## O indice unico (espaco_id, id) nao e redundante com a PK
-- Ele existe para ser ALVO de FK COMPOSTA na 0031. E o padrao de propriedade
-- da Fase 19: sem ele, `espaco_membros.cargo_id` poderia apontar para um cargo
-- de OUTRO espaco, e nenhuma constraint reclamaria.
--
-- Idempotente: pode ser reaplicada. Aplicar em producao instrucao por
-- instrucao, dentro de BEGIN/COMMIT, com ensaio a seco impresso.
-- DEPENDE de 0026-0029 ja aplicadas (producao estava na 0025 em 2026-08-20).
-- ============================================================================


-- === Bloco A: os dois enums ==================================================
-- Formato idempotente da 0002/0022.
do $$ begin
  create type public.escopo_cargo as enum ('tudo', 'setor', 'proprios');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.permissao_cargo as enum (
    'lancar', 'anexar_nota', 'editar_proprio', 'editar_alheio',
    'apagar_lancamento', 'gerir_pessoas', 'usar_consultor'
  );
exception when duplicate_object then null;
end $$;


-- === Bloco B: `setores` ======================================================
create table if not exists public.setores (
  id        uuid        primary key default gen_random_uuid(),
  espaco_id uuid        not null references public.espacos (id) on delete cascade,
  nome      text        not null,
  criado_em timestamptz not null default now()
);

comment on table public.setores is
  'Area/setor da empresa, criada pelo admin master. Escopo do CNPJ: pertence a '
  'um espaco e nunca e compartilhada entre espacos.';

-- Sem diferenciar caixa, para nao conviverem "Comercial" e "comercial".
create unique index if not exists uq_setores_nome_por_espaco
  on public.setores (espaco_id, lower(nome));

-- Alvo da FK composta da 0031 -- ver o cabecalho.
create unique index if not exists uq_setores_espaco_id
  on public.setores (espaco_id, id);


-- === Bloco C: `cargos` =======================================================
create table if not exists public.cargos (
  id         uuid                     primary key default gen_random_uuid(),
  espaco_id  uuid                     not null references public.espacos (id) on delete cascade,
  nome       text                     not null,
  escopo     public.escopo_cargo      not null default 'proprios',
  -- O default LIGA exatamente os tres verbos que a spec D6 nomeia:
  -- "cargo novo abre com quase tudo desligado (lancar, anexar, editar o
  -- proprio)" -- a lista e o que fica LIGADO, nao o que fica desligado.
  -- Um default '{}' seria mais restritivo que a spec E criaria um beco: sem
  -- tela de trocar cargo, o funcionario nasceria sem poder lancar nada.
  permissoes public.permissao_cargo[] not null
             default '{lancar,anexar_nota,editar_proprio}'::public.permissao_cargo[],
  criado_em  timestamptz              not null default now()
);

comment on table public.cargos is
  'Cargo REUTILIZAVEL do espaco: criado uma vez, escolhido nas proximas contas. '
  'Editar o cargo vale para todos que o tem -- e o pedido original do dono.';
comment on column public.cargos.permissoes is
  'Array do enum, nao tabela filha: a policy le isto a cada consulta e array '
  'evita um join no caminho quente.';
comment on column public.cargos.escopo is
  'Recorte de VISIBILIDADE, separado dos verbos: tudo | setor | proprios. '
  'Vale para transacoes e so -- ver o cabecalho da 0032.';

create unique index if not exists uq_cargos_nome_por_espaco
  on public.cargos (espaco_id, lower(nome));

create unique index if not exists uq_cargos_espaco_id
  on public.cargos (espaco_id, id);


-- === Bloco D: RLS das duas tabelas ===========================================
-- LER: qualquer membro (o seletor de cargo na tela de criar funcionario precisa
-- listar). ESCREVER: so o dono do espaco -- "gerir pessoas e cargos" ainda nao
-- pode ser exigido aqui, porque o motor que le `permissoes` so nasce na 0032 e
-- criar dependencia circular entre 0030 e 0032 quebraria o ensaio a seco.
-- A 0032 NAO reabre estas policies: dono continua sendo o unico que escreve
-- cadastro de hierarquia nesta fase.
alter table public.setores enable row level security;
alter table public.cargos  enable row level security;

drop policy if exists setores_select on public.setores;
create policy setores_select on public.setores
  for select to authenticated using (espaco_id in (select public.espacos_meus()));

drop policy if exists setores_insert on public.setores;
create policy setores_insert on public.setores
  for insert to authenticated
  with check (espaco_id in (select public.espacos_meus_como_dono()));

drop policy if exists setores_update on public.setores;
create policy setores_update on public.setores
  for update to authenticated
  using      (espaco_id in (select public.espacos_meus_como_dono()))
  with check (espaco_id in (select public.espacos_meus_como_dono()));

drop policy if exists setores_delete on public.setores;
create policy setores_delete on public.setores
  for delete to authenticated
  using (espaco_id in (select public.espacos_meus_como_dono()));

drop policy if exists cargos_select on public.cargos;
create policy cargos_select on public.cargos
  for select to authenticated using (espaco_id in (select public.espacos_meus()));

drop policy if exists cargos_insert on public.cargos;
create policy cargos_insert on public.cargos
  for insert to authenticated
  with check (espaco_id in (select public.espacos_meus_como_dono()));

drop policy if exists cargos_update on public.cargos;
create policy cargos_update on public.cargos
  for update to authenticated
  using      (espaco_id in (select public.espacos_meus_como_dono()))
  with check (espaco_id in (select public.espacos_meus_como_dono()));

drop policy if exists cargos_delete on public.cargos;
create policy cargos_delete on public.cargos
  for delete to authenticated
  using (espaco_id in (select public.espacos_meus_como_dono()));


-- === Bloco E: grants FINOS, e eles vao DEPOIS de qualquer martelo ============
-- A 0016 fez `grant ... on all tables ... to authenticated`. Qualquer reexecucao
-- dela (ou do bloco de grants do schema.sql) desfaz revoke de coluna feito
-- antes. Regra do CLAUDE.md: grant fino sempre DEPOIS do martelo, no mesmo
-- bloco. Aqui nao ha revoke de coluna -- os grants sao de tabela inteira, e a
-- RLS acima e quem recorta.
grant select, insert, update, delete on public.setores to authenticated;
grant select, insert, update, delete on public.cargos  to authenticated;
revoke all on public.setores from anon;
revoke all on public.cargos  from anon;
