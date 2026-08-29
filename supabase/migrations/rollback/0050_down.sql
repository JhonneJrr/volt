-- ============================================================================
-- ROLLBACK DA 0050 -- ESTE ARQUIVO NAO E UMA MIGRATION.
--
-- Desfaz `0050_cargo_admin_protegido.sql` INTEIRA, nas quatro frentes:
--   1. o gatilho `trg_impedir_apagar_cargo_protegido` e a funcao dele;
--   2. as LINHAS do retroativo -- os cargos marcados `protegido` (apagar o
--      cargo desvincula o dono sozinho, pela FK `on delete set null (cargo_id)`
--      de `fk_membro_cargo`, 0031:73-79);
--   3. a coluna `cargos.protegido`;
--   4. `criar_espaco_empresa` de volta para a v5 (a versao publicada pela
--      0033), que cria a empresa sem cargo nenhum e vincula o dono sem
--      `cargo_id`.
--
-- ⚠️ A ORDEM DOS QUATRO NAO E LIVRE:
--  · o gatilho sai ANTES do delete (senao ele recusa exatamente as linhas que
--    este rollback precisa apagar -- com errcode 55000);
--  · o delete vem ANTES do `drop column` (a coluna E o marcador; sem ela nao
--    ha como achar as linhas de novo).
--
-- ⚠️ ISTO E DESTRUTIVO, e a perda nao e simetrica. O passo 2 apaga TODA linha
-- de `cargos` com `protegido = true` -- que e o conjunto que a 0050 cria, mas
-- tambem alcanca:
--  · um Admin que o dono RENOMEOU (renomear e permitido de proposito; o nome
--    nao serve de filtro, so a marca serve);
--  · qualquer cargo que alguem tenha marcado `protegido = true` por outro
--    caminho depois da 0050 (a policy de UPDATE de `cargos` nao trata essa
--    coluna de forma especial -- ver "preocupacoes" no relatorio da 0050).
-- Quem ocupava esses cargos fica SEM CARGO -- o piso do motor de permissao
-- (0032), sem verbo nenhum. Para o DONO isso e inofensivo (ele manda por
-- PAPEL, nao por cargo: `espacos_onde_posso`/`espacos_escopo_tudo`, 0032:
-- 95-135, curto-circuitam em `papel = 'dono'`); para um FUNCIONARIO que
-- estivesse num cargo protegido, nao e. Confira antes de rodar:
--
--   select c.espaco_id, c.id, c.nome, count(m.usuario_id) as ocupantes
--     from public.cargos c
--     left join public.espaco_membros m on m.cargo_id = c.id
--    where c.protegido
--    group by 1,2,3;
--
-- Se alguma linha tiver ocupante que NAO seja o dono, resolva a mao antes.
--
-- ⚠️ NAO RODE `0033_down.sql` PARA DESFAZER A 0050. Ele republica a v4 (0029)
-- e derruba junto a promocao de `perfis.tipo_conta` da 0033, que continua em
-- vigor. O passo 4 abaixo republica a v5 -- byte a byte a mesma do bloco A da
-- 0033.
--
-- Idempotente (`if exists`, `drop column if exists`). PG 17.6 (Supabase);
-- provado no PGlite (app/tests/migration-0050.spec.ts).
-- ============================================================================

-- === Passo 1: o gatilho sai primeiro =========================================
drop trigger if exists trg_impedir_apagar_cargo_protegido on public.cargos;
drop function if exists public.impedir_apagar_cargo_protegido();


-- === Passo 2: as linhas do retroativo ========================================
-- Com o gatilho ja fora, este delete passa. `on delete set null (cargo_id)`
-- desvincula os membros sozinho -- nenhum membro e apagado.
do $$
declare
  v_n int;
begin
  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'cargos' and column_name = 'protegido'
  ) then
    execute 'delete from public.cargos where protegido';
    get diagnostics v_n = row_count;
    raise notice 'rollback 0050: % cargo(s) protegido(s) apagado(s)', v_n;
  else
    raise notice 'rollback 0050: coluna protegido ausente -- nada a apagar';
  end if;
end $$;


-- === Passo 3: a coluna ========================================================
alter table public.cargos drop column if exists protegido;


-- === Passo 4: criar_espaco_empresa volta para a v5 (0033) ====================
-- Corpo IDENTICO ao publicado pela 0033 (bloco A) -- byte a byte. A promocao
-- de `perfis.tipo_conta` FICA; some so o cargo Admin e o `cargo_id` no vinculo
-- do dono.
create or replace function public.criar_espaco_empresa(
  p_nome text,
  p_cnpj text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_nao_auth constant text := U&'n\00E3o autenticado';
  c_ja_membro constant text :=
    U&'Voc\00EA j\00E1 administra ou participa de uma empresa no Volt. N\00E3o '
    || U&'\00E9 poss\00EDvel criar outro espa\00E7o de empresa pela mesma conta.';
  c_nome     constant text := U&'Informe o nome da empresa.';
  c_cnpj_obrigatorio constant text := 'Informe o CNPJ da empresa.';
  c_cnpj     constant text := U&'CNPJ inv\00E1lido.';
  c_colisao  constant text :=
    U&'Essa empresa j\00E1 est\00E1 cadastrada no Volt. Fale com quem '
    || U&'administra a conta para receber acesso.';
  c_limite_espacos constant text :=
    U&'Muitos espa\00E7os de empresa criados hoje. Tente novamente amanh\00E3.';

  v_uid  uuid;
  v_nome text;
  v_cnpj text;
  v_id   uuid;
  v_janela_dia       date;
  v_contagem_espacos int;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception '%', c_nao_auth using errcode = '28000';
  end if;

  if exists (
    select 1
      from public.espaco_membros m
      join public.espacos e on e.id = m.espaco_id
     where m.usuario_id = v_uid
       and e.pessoal = false
  ) then
    raise exception '%', c_ja_membro using errcode = '55000';
  end if;

  v_janela_dia := current_date;

  delete from public.espacos_empresa_criados
   where janela < v_janela_dia - 1;

  insert into public.espacos_empresa_criados as e (usuario_id, janela, contagem)
  values (v_uid, v_janela_dia, 1)
  on conflict (usuario_id, janela)
    do update set contagem = e.contagem + 1
  returning e.contagem into v_contagem_espacos;

  if v_contagem_espacos > 3 then
    raise exception '%', c_limite_espacos using errcode = '54000';
  end if;

  v_nome := btrim(coalesce(p_nome, ''));
  if v_nome = '' then
    raise exception '%', c_nome using errcode = '22023';
  end if;

  if p_cnpj is null or btrim(p_cnpj) = '' then
    raise exception '%', c_cnpj_obrigatorio using errcode = '22023';
  end if;

  v_cnpj := upper(regexp_replace(p_cnpj, '[^0-9A-Za-z]', '', 'g'));
  if not coalesce(public.cnpj_dv_valido(v_cnpj), false) then
    raise exception '%', c_cnpj using errcode = '22023';
  end if;

  begin
    insert into public.espacos (nome, pessoal, cnpj, razao_social)
    values (v_nome, false, v_cnpj, null)
    returning id into v_id;
  exception when unique_violation then
    raise exception '%', c_colisao;
  end;

  insert into public.espaco_membros (espaco_id, usuario_id, papel)
  values (v_id, v_uid, 'dono'::public.papel_espaco);

  update public.perfis set tipo_conta = 'trabalho' where id = v_uid;

  insert into public.categorias (espaco_id, nome, icone, cor, tipo)
  values
    (v_id, 'Vendas',                          'shopping-cart', '#16a34a', 'receita'),
    (v_id, U&'Servi\00E7os prestados',        'briefcase',     '#0ea5e9', 'receita'),
    (v_id, 'Fornecedores',                    'shopping-bag',  '#f97316', 'despesa'),
    (v_id, U&'Sal\00E1rios e pr\00F3-labore', 'hand-coins',    '#8b5cf6', 'despesa'),
    (v_id, 'Impostos e taxas',                'landmark',      '#ef4444', 'despesa'),
    (v_id, 'Aluguel e contas',                'building-2',    '#eab308', 'despesa'),
    (v_id, U&'Opera\00E7\00E3o',              'wrench',        '#06b6d4', 'despesa');

  insert into public.contas (espaco_id, nome, tipo, icone, cor, saldo_inicial, incluir_no_saldo_geral)
  values (v_id, 'Caixa', 'carteira', 'wallet', '#6d5efc', 0, true);

  return v_id;
end;
$$;

comment on function public.criar_espaco_empresa(text, text) is
  'Cria um espaco de empresa (pessoal = false), torna o chamador dono, PROMOVE '
  'o chamador para perfis.tipo_conta = trabalho (v5, 0033 -- sem isto a porta '
  'de empresa expulsava quem acabou de criar a empresa) e semeia o plano de '
  'contas MINIMO e PROVISORIO de PJ (7 categorias + conta Caixa) no espaco '
  'novo. v4 (0029): CNPJ obrigatorio, teto de 3 espacos/dia, fecho de '
  'seguranca contra quem ja e membro de espaco nao-pessoal. v3 (0028): '
  'mensagem de colisao atualizada. v2 (0024): seed PJ.';

revoke all on function public.criar_espaco_empresa(text, text) from public;
revoke all on function public.criar_espaco_empresa(text, text) from anon;
grant execute on function public.criar_espaco_empresa(text, text) to authenticated;

notify pgrst, 'reload schema';
