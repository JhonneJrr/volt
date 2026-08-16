-- ============================================================================
-- 0028 — mensagens do banco param de citar o convite
-- Fase Empresa 2A · dívida acrescentada durante a revisão da T4 (task 4b)
-- ----------------------------------------------------------------------------
-- ADITIVA-DE-TEXTO: nenhuma tabela, coluna ou policy muda. Duas strings do
-- catálogo trocam de conteúdo. O app em produção continua funcionando sem
-- nenhuma mudança de comportamento -- só a REDAÇÃO muda.
--
-- ## Por que esta migration existe
-- O convite por token saiu do produto (0027 apagou `convites`,
-- `criar_convite` e `aceitar_convite` do banco; o frontend já foi limpo antes
-- disso). Mas `public.criar_espaco_empresa` -- que NENHUMA migration entre a
-- 0024 e a 0027 redefine -- ainda manda o usuário, na colisão de CNPJ, "pedir
-- o código de convite a quem cadastrou". Não existe mais código de convite: a
-- mensagem manda fazer o impossível. E o comentário de catálogo em
-- `espacos.pessoal` (0022) também cita convite.
--
-- ## A ARMADILHA: `create or replace function` substitui o corpo INTEIRO
-- Não existe "alter function só a mensagem". Para trocar UMA constante de
-- texto é preciso republicar a função inteira -- e cada linha que faltar
-- nessa cópia é dado que desaparece de produção sem erro nenhum. O corpo
-- abaixo (bloco A) foi conferido lado a lado, campo a campo, contra a versão
-- EM VIGOR (`0024_rechave_espacos.sql`, bloco F, linhas ~494-579 -- nem a
-- 0025, nem a 0026, nem a 0027 a tocam): mesma assinatura
-- `(p_nome text, p_cnpj text default null)`, mesmo `security definer`, mesmo
-- `set search_path = ''`, mesmas quatro constantes de erro, mesma validação
-- de nome/CNPJ, mesmo bloco `exception when unique_violation`, mesmo insert
-- em `espaco_membros`, e o seed PJ inteiro (7 categorias + conta "Caixa") --
-- byte a byte, com UMA diferença deliberada: `c_colisao`.
--
-- Texto antigo (mente para o usuário -- não existe mais código de convite):
--   "Essa empresa já está no Volt -- peça o código de convite a quem a
--   cadastrou."
-- Texto novo (o caminho real, hoje: só o admin master cria conta de
-- funcionário -- Edge Function `criar-funcionario`, T7):
--   "Essa empresa já está cadastrada no Volt. Peça a quem administra a conta
--   para criar um acesso para você."
--
-- Acentos em texto que vai para o banco usam escape Unicode (`U&'...\00E7...'`)
-- -- releia o cabeçalho da 0018 antes de "consertar" isso. Os comentários
-- (`comment on ...`) seguem o padrão já usado nas migrations anteriores:
-- português SEM acento (ASCII puro), porque são documentação de catálogo, não
-- texto mostrado ao usuário.
--
-- ## O que esta migration NÃO faz
-- Não toca `supabase/schema.sql` (retrato de outra época, ver o brief da
-- task 4b) nem mexe em `public.convites`/`criar_convite`/`aceitar_convite`
-- (já não existem desde a 0027).
--
-- Idempotente: `create or replace function` e `comment on column` sobrescrevem
-- sem exigir guarda `if exists`. PG 17.6 (Supabase); verificada em PGlite
-- (app/tests/migration-0028.spec.ts). Aplicar dentro de BEGIN/COMMIT, com
-- ensaio a seco.
-- ============================================================================


-- === Bloco A: criar_espaco_empresa v3 (só a mensagem de colisão muda) =======
-- Corpo IDÊNTICO ao v2 (0024, bloco F) -- comparado lado a lado antes de
-- commitar (ver o relatório da task 4b para o método). ÚNICA mudança:
-- `c_colisao` deixa de citar "código de convite".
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
    U&'Essa empresa j\00E1 est\00E1 cadastrada no Volt. Pe\00E7a a quem administra '
    || U&'a conta para criar um acesso para voc\00EA.';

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
  'espaco novo. v3 (0028): mensagem de colisao de CNPJ nao cita mais convite '
  '-- o caminho real e o admin master criar o acesso (Edge Function '
  'criar-funcionario, T7). v2 (0024): a v1 nascera sem seed porque a FK de '
  'categorias ainda apontava para auth.users.';

revoke all on function public.criar_espaco_empresa(text, text) from public;
revoke all on function public.criar_espaco_empresa(text, text) from anon;
grant execute on function public.criar_espaco_empresa(text, text) to authenticated;


-- === Bloco B: comentário de catálogo de espacos.pessoal, sem convite ========
-- Mesmo texto da 0022, trocando só a frase final. `comment on column`
-- sobrescreve o anterior sozinho -- não existe "append" de comentário no
-- Postgres.
comment on column public.espacos.pessoal is
  'Imutavel pelo cliente: `authenticated` so tem UPDATE nas colunas nome e '
  'razao_social (bloco E). Espaco pessoal e privado -- nunca recebe outros '
  'membros.';
