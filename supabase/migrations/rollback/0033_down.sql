-- ============================================================================
-- ROLLBACK DA 0033 -- ESTE ARQUIVO NAO E UMA MIGRATION.
--
-- Desfaz `0033_criar_espaco_empresa_promove_criador.sql`: republica
-- `criar_espaco_empresa` na v4 (a mesma que estava EM VIGOR desde a 0029) --
-- a promocao de `perfis.tipo_conta` para 'trabalho' some, o resto (fecho de
-- seguranca, teto de espacos, CNPJ obrigatorio, seed PJ) fica exatamente
-- como estava.
--
-- Corpo da funcao IDENTICO ao publicado pela 0029 (bloco C) -- byte a byte.
-- Acentos em texto que vai para o banco continuam em escape Unicode (licao
-- da 0018); os `comment on` seguem o padrao ja usado nas migrations
-- anteriores (ASCII puro).
--
-- ATENCAO -- ISTO NAO DESFAZ AS PROMOCOES JA FEITAS. Nenhuma tabela nasce ou
-- morre nesta migration, mas enquanto a 0033 esteve em vigor toda chamada
-- BEM-SUCEDIDA de `criar_espaco_empresa` gravou `perfis.tipo_conta =
-- 'trabalho'` no chamador -- e este script troca so o CORPO da funcao de
-- volta para a v4 (0029); as linhas ja promovidas CONTINUAM 'trabalho'
-- depois dele rodar. Se a 0033 foi aplicada fora da ordem de deploy descrita
-- no cabecalho dela e alguem ficou trancado fora da porta pessoal, restaurar
-- a funcao NAO destranca essa pessoa -- e preciso reverter o flag dela a
-- mao, uma linha de cada vez:
--
-- update public.perfis set tipo_conta = 'pessoal' where id = '<uuid>';
--
-- Comentado de proposito -- NAO existe update em massa aqui. Um update sem
-- `where id = ...` tambem demoveria conta 'trabalho' LEGITIMA (criada por
-- `criar-funcionario` ou por signup direto com o metadado certo), que nunca
-- teve espaco pessoal e precisa continuar 'trabalho'. So o operador sabe,
-- caso a caso, quem foi promovido pela 0033 e precisa voltar.
--
-- Idempotente. PG 17.6 (Supabase); mesmo par migration/rollback provado no
-- PGlite (app/tests/migration-0033.spec.ts).
-- ============================================================================

-- === Bloco A: criar_espaco_empresa volta para a v4 (0029) ===================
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
  'Cria um espaco de empresa (pessoal = false), torna o chamador dono e semeia '
  'o plano de contas MINIMO e PROVISORIO de PJ (7 categorias + conta Caixa) no '
  'espaco novo. v4 (0029): CNPJ obrigatorio, teto de 3 espacos/dia, fecho de '
  'seguranca contra quem ja e membro de espaco nao-pessoal. v3 (0028): '
  'mensagem de colisao atualizada. v2 (0024): seed PJ.';

revoke all on function public.criar_espaco_empresa(text, text) from public;
revoke all on function public.criar_espaco_empresa(text, text) from anon;
grant execute on function public.criar_espaco_empresa(text, text) to authenticated;
