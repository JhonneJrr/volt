-- ============================================================================
-- ROLLBACK DA 0029 -- ESTE ARQUIVO NAO E UMA MIGRATION.
--
-- Desfaz `0029_cnpj_obrigatorio_e_teto.sql`: republica `criar_espaco_empresa`
-- na v3 (a mesma que estava EM VIGOR desde a 0028) -- CNPJ volta a ser
-- OPCIONAL, o teto de 3 espacos/dia some, e o FECHO DE SEGURANCA (recusar
-- quem ja e membro de espaco nao-pessoal, rodada de correcao 1) some junto
-- -- e derruba as duas tabelas seladas e a RPC novas
-- (`espacos_empresa_criados`, `funcionarios_provisionados`,
-- `registrar_provisionamento_funcionario`).
--
-- ATENCAO: A EDGE FUNCTION IMPLANTADA PRECISA VOLTAR JUNTO (rodada de
-- correcao 1, Importante 1). Depois deste rollback, `registrar_provisionamento_funcionario`
-- NAO EXISTE MAIS no catalogo. Se a versao de `criar-funcionario/index.ts`
-- que chama essa RPC continuar publicada, TODA chamada de
-- `sbAdmin.rpc('registrar_provisionamento_funcionario', ...)` volta erro
-- (funcao inexistente) -- e o `index.ts` (pos rodada de correcao 1) distingue
-- esse erro do teto de verdade pelo `errcode`: como "funcao inexistente" NAO
-- e `54000`, ele cai no ramo generico (500), NAO no 429 que mentiria "muitas
-- contas criadas". Ainda assim, o efeito pratico e que NINGUEM consegue
-- criar funcionario ate a function tambem ser revertida para a versao
-- anterior a este teto (ou redeployada sem a chamada). Aplicar este rollback
-- em producao SEM reverter a Edge Function junto quebra a criacao de
-- funcionario ate a correcao manual.
--
-- Corpo da funcao IDENTICO ao publicado pela 0028 -- byte a byte (ver o
-- relatorio da task 6b para o comando de comparacao). Acentos em texto que
-- vai para o banco continuam em escape Unicode (licao da 0018); os
-- `comment on` seguem o padrao ja usado nas migrations anteriores (ASCII
-- puro, sao documentacao de catalogo, nao texto de usuario).
--
-- SEM DADO A RESTAURAR nas duas tabelas do teto: sao contadores efemeros
-- (rate limit), nao dado de produto -- o mesmo raciocinio do `0028_down.sql`
-- ("nao ha dado a restaurar"). Apagar as linhas junto com a tabela nao perde
-- nada que importe.
--
-- Idempotente. PG 17.6 (Supabase); mesmo par migration/rollback provado no
-- PGlite (app/tests/migration-0029.spec.ts).
-- ============================================================================

-- === Bloco A: criar_espaco_empresa volta para a v3 (0028) ===================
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
  c_nome     constant text := U&'Informe o nome da empresa.';
  c_cnpj     constant text := U&'CNPJ inv\00E1lido.';
  c_colisao  constant text :=
    U&'Essa empresa j\00E1 est\00E1 cadastrada no Volt. Fale com quem '
    || U&'administra a conta para receber acesso.';

  v_uid  uuid;
  v_nome text;
  v_cnpj text;
  v_id   uuid;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception '%', c_nao_auth using errcode = '28000';
  end if;

  v_nome := btrim(coalesce(p_nome, ''));
  if v_nome = '' then
    raise exception '%', c_nome using errcode = '22023';
  end if;

  -- Normalizacao identica a `normalizarDocumento` do bundle: fora tudo que nao
  -- for alfanumerico, e MAIUSCULO. Gravar cru e normalizado e o que faz o indice
  -- unico funcionar (com mascara, "11.222.333/0001-81" e "11222333000181"
  -- seriam duas empresas).
  if p_cnpj is null or btrim(p_cnpj) = '' then
    v_cnpj := null;
  else
    v_cnpj := upper(regexp_replace(p_cnpj, '[^0-9A-Za-z]', '', 'g'));
    if not coalesce(public.cnpj_dv_valido(v_cnpj), false) then
      raise exception '%', c_cnpj using errcode = '22023';
    end if;
  end if;

  begin
    insert into public.espacos (nome, pessoal, cnpj, razao_social)
    values (v_nome, false, v_cnpj, null)
    returning id into v_id;
  exception when unique_violation then
    -- SEM `using errcode`: cai em P0001, o mesmo balde de qualquer falha
    -- generica. Ver o cabecalho deste bloco.
    raise exception '%', c_colisao;
  end;

  insert into public.espaco_membros (espaco_id, usuario_id, papel)
  values (v_id, v_uid, 'dono'::public.papel_espaco);

  -- ── Seed PJ, PROVISORIO (v2, 0024) ─────────────────────────────────────────
  -- No espaco NOVO (`v_id`), nunca no pessoal do criador.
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
  'espaco novo. v3 (0028): mensagem de colisao de CNPJ nao cita mais o fluxo '
  'removido -- o caminho real e o admin master criar o acesso (Edge Function '
  'criar-funcionario, T7). v2 (0024): a v1 nascera sem seed porque a FK de '
  'categorias ainda apontava para auth.users.';

revoke all on function public.criar_espaco_empresa(text, text) from public;
revoke all on function public.criar_espaco_empresa(text, text) from anon;
grant execute on function public.criar_espaco_empresa(text, text) to authenticated;


-- === Bloco B: derruba a RPC e as duas tabelas do teto (artefatos da 0029) ===
drop function if exists public.registrar_provisionamento_funcionario(uuid);
drop table if exists public.funcionarios_provisionados;
drop table if exists public.espacos_empresa_criados;
