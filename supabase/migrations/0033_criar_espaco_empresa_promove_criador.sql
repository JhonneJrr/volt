-- ============================================================================
-- 0033 -- criar_espaco_empresa promove o CRIADOR para conta de trabalho
-- Fase Empresa 2A - task 9a, achado CRITICO da auditoria 2026-08-19 (Grupo 4:
-- "o modo 'empresa' e um filtro de entrada, nao um app").
--
-- >>> ORDEM DE DEPLOY -- LEIA ANTES DE APLICAR, NAO E OPCIONAL <<<
-- O CLIENTE (com `podeEntrarComEspaco`, `app/src/lib/modo.ts`) vai PRIMEIRO.
-- Esta migration so DEPOIS, nunca antes. Por que: esta migration muda o
-- FLAG (`perfis.tipo_conta`) que a porta pessoal usa; um cliente ANTIGO
-- (que ainda decide a porta pessoal so por `tipo_conta === 'pessoal'`, sem
-- checar espaco) expulsa -- `signOut` irreversivel pelo cliente -- qualquer
-- um dos 9 usuarios de producao que hoje tem conta pessoal e decidir criar
-- uma empresa adicional pelo dialogo de Ajustes. Aplicar esta migration
-- antes do cliente novo estar no ar reproduz o C1 inteiro (rodada de
-- correcao da revisao, ver `app/tests/porta.spec.ts` e
-- `app/tests/visual/porta-c1-espaco-pessoal.spec.ts`) em producao.
-- ----------------------------------------------------------------------------
-- ## O problema que esta migration fecha
-- `modo.ts:49` (`podeEntrar`) exige `tipoConta === 'trabalho'` para a porta de
-- empresa, e `ProtectedRoute.tsx` faz `signOut` de quem nao tem. Mas
-- `criar_espaco_empresa` nunca tocava `perfis.tipo_conta` -- ficava
-- 'pessoal' PARA SEMPRE, tanto para quem se cadastra direto na porta de
-- empresa (T9, sem o metadado certo) quanto para quem cria uma empresa pelo
-- dialogo de Ajustes (`CriarEmpresaDialog.tsx`, feature ja existente).
-- Resultado medido: a pessoa cadastra a empresa, e na PROXIMA VEZ que entrar
-- pela URL de empresa o app a desloga -- a propria porta que ela acabou de
-- criar.
--
-- ## A ARMADILHA: `create or replace function` substitui o corpo INTEIRO
-- Mesma licao da 0028/0029: nao existe "alter function so uma clausula". O
-- corpo abaixo (bloco A) foi copiado byte a byte da versao EM VIGOR
-- (`0029_cnpj_obrigatorio_e_teto.sql`, bloco C -- confirmado com
-- `grep -n "function public.criar_espaco_empresa" supabase/migrations/*.sql`
-- que nenhuma migration entre a 0029 e esta redefiniu a funcao). Muda SO uma
-- linha nova: o `update public.perfis set tipo_conta = 'trabalho'`, logo
-- apos a insercao do vinculo de dono (junto, como pede o brief da T9a) --
-- tudo o mais (fecho de seguranca, teto de espacos, CNPJ obrigatorio, seed
-- PJ) e identico.
--
-- ## Por que e seguro promover DENTRO da mesma transacao da RPC
-- `criar_espaco_empresa` roda `security definer` como o DONO da funcao
-- (postgres) -- o `update` em `perfis` abaixo NAO passa pelas policies de RLS
-- do chamador (que nem tem `update` liberado nessa coluna por design: a
-- protecao contra o proprio usuario trocar o `tipo_conta` continua intacta
-- para qualquer OUTRO caminho de escrita). Se qualquer coisa depois deste
-- `update` lancar (nome vazio, CNPJ invalido, colisao, teto), a transacao
-- INTEIRA reverte e a promocao junto -- ninguem fica "promovido" para uma
-- empresa que nao chegou a nascer.
--
-- ## Efeito sobre `CriarEmpresaDialog.tsx` (Ajustes, app pessoal)
-- Quem ja tem conta pessoal e usa esse dialogo para criar uma empresa
-- ADICIONAL tambem e promovido a 'trabalho' por esta migration. ISTO NAO
-- EXPULSA MAIS DA PORTA PESSOAL -- achado C1 da revisao da propria T9a,
-- corrigido no MESMO dia, no cliente: `podeEntrarComEspaco`
-- (`app/src/lib/modo.ts`) admite a porta pessoal para quem TEM espaco
-- pessoal de verdade, independente do flag `tipo_conta` -- a pergunta certa
-- sempre foi "ha espaco do outro lado" (spec D2), nao "o flag diz pessoal".
-- Essa conta passa a ter as DUAS portas: empresa (via `tipo_conta` =
-- 'trabalho') e pessoal (via posse do espaco). Provado em
-- `app/tests/porta.spec.ts` e `app/tests/visual/porta-c1-espaco-pessoal.spec.ts`.
-- E POR ISSO que a ORDEM DE DEPLOY no topo deste arquivo importa: sem o
-- cliente novo ja publicado, a promocao sozinha AINDA reproduz o lockout
-- que este paragrafo descrevia antes da correcao.
--
-- Acentos em texto que vai para o banco usam escape Unicode (`U&'...'`) --
-- releia o cabecalho da 0018. Os `comment on` seguem o padrao das migrations
-- anteriores: portugues SEM acento (ASCII puro), por serem documentacao de
-- catalogo, nao texto de usuario.
--
-- Idempotente: `create or replace function` e `comment on` sobrescrevem sem
-- guarda extra. PG 17.6 (Supabase); verificada em PGlite
-- (app/tests/migration-0033.spec.ts). Aplicar em producao dentro de
-- BEGIN/COMMIT, com ensaio a seco -- e, por instrucao das restricoes desta
-- task, esta migration NAO foi aplicada em producao (fica escrita e provada
-- so em PGlite).
-- ============================================================================


-- === Bloco A: criar_espaco_empresa v5 (fecho + CNPJ obrigatorio + teto + promocao) ===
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

  -- FECHO DE SEGURANCA (rodada de correcao 1) -- ENCARECE a amplificacao,
  -- NAO a elimina (texto corrigido na rodada de correcao 2 -- ver
  -- "HONESTIDADE SOBRE O ALCANCE" no cabecalho do arquivo: remover o
  -- funcionario do espaco zera o vinculo dele e reabre a porta). Cada conta
  -- criada ganha cota PROPRIA de espacos/contas, entao um atacante que crie
  -- N espacos de empresa multiplica a superficie por N. Quem JA e membro de
  -- algum espaco NAO-PESSOAL (dono OU funcionario) nao passa daqui. Um
  -- admin master recem-cadastrado NAO e membro de espaco nenhum neste
  -- momento -- e esta propria chamada que cria o primeiro vinculo dele; so
  -- o espaco PESSOAL (que todo usuario ja tem, via `handle_new_user`) nao
  -- entra no `exists` abaixo (`e.pessoal = false`). Cedo de proposito: antes
  -- do teto, para nao gastar linha da tabela de contagem com um chamador
  -- que ja seria recusado de qualquer jeito.
  if exists (
    select 1
      from public.espaco_membros m
      join public.espacos e on e.id = m.espaco_id
     where m.usuario_id = v_uid
       and e.pessoal = false
  ) then
    raise exception '%', c_ja_membro using errcode = '55000';
  end if;

  -- Teto de espacos de empresa por usuario, por dia (Parte 2 da 0029). No
  -- mesmo lugar em que `definir_cpf` (0021, bloco J) faz o rate limit dela
  -- -- antes de qualquer validacao de nome/CNPJ. A mensagem diz QUANDO
  -- tentar de novo ("amanha") e NAO expoe a contagem alheia. NAO e peso
  -- morto atras do fecho acima -- o ciclo "admin remove o funcionario, a
  -- conta tenta de novo" alcanca este teto de verdade; ver "HONESTIDADE
  -- SOBRE O ALCANCE" no cabecalho do arquivo.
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

  -- CNPJ agora OBRIGATORIO (Parte 1 da 0029, decisao do dono em 2026-08-16).
  -- Antes: `p_cnpj is null or btrim(p_cnpj) = ''` gravava `v_cnpj := null` e
  -- seguia -- era exatamente a porta que deixava qualquer usuario logado
  -- criar espaco de empresa sem nenhum rastro de CNPJ. So a AUSENCIA/DV
  -- errado bloqueia aqui; a SITUACAO cadastral (baixada/inapta/nula) e
  -- checagem do app, nao desta RPC -- ver o cabecalho do arquivo.
  if p_cnpj is null or btrim(p_cnpj) = '' then
    raise exception '%', c_cnpj_obrigatorio using errcode = '22023';
  end if;

  -- Normalizacao identica a `normalizarDocumento` do bundle: fora tudo que nao
  -- for alfanumerico, e MAIUSCULO. Gravar cru e normalizado e o que faz o indice
  -- unico funcionar (com mascara, "11.222.333/0001-81" e "11222333000181"
  -- seriam duas empresas).
  v_cnpj := upper(regexp_replace(p_cnpj, '[^0-9A-Za-z]', '', 'g'));
  if not coalesce(public.cnpj_dv_valido(v_cnpj), false) then
    raise exception '%', c_cnpj using errcode = '22023';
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

  -- ── Promove o CRIADOR para conta de trabalho (0033, T9a item 1) ──────────
  -- Sem isto `perfis.tipo_conta` continuava 'pessoal' para sempre e a porta
  -- de empresa expulsava quem acabou de criar a empresa (`podeEntrar`,
  -- `app/src/lib/modo.ts`). Dentro da MESMA transacao: se algo abaixo
  -- lancar, a promocao reverte junto -- nao existe "promovido" para uma
  -- empresa que nao chegou a existir.
  update public.perfis set tipo_conta = 'trabalho' where id = v_uid;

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


-- === Bloco B: auto-verificacao ================================================
-- A 0018/0019 ensinaram que "COMMIT ok" nao prova nada quando o aplicador
-- descarta instrucao em silencio. Mesmo padrao do bloco E da 0029.
do $$
declare
  v_faltando text[] := '{}';
  v_prosrc   text;
begin
  if to_regprocedure('public.criar_espaco_empresa(text, text)') is null then
    v_faltando := v_faltando || 'function public.criar_espaco_empresa(text, text)';
  end if;

  if has_function_privilege('authenticated', 'public.criar_espaco_empresa(text,text)', 'execute') is not true then
    v_faltando := v_faltando || 'authenticated deveria ter EXECUTE em criar_espaco_empresa';
  end if;
  if has_function_privilege('anon', 'public.criar_espaco_empresa(text,text)', 'execute') then
    v_faltando := v_faltando || 'anon NAO deveria ter EXECUTE em criar_espaco_empresa';
  end if;
  if has_function_privilege('public', 'public.criar_espaco_empresa(text,text)', 'execute') then
    v_faltando := v_faltando || 'public NAO deveria ter EXECUTE em criar_espaco_empresa';
  end if;

  -- Os quatro testes acima ja eram verdade ANTES desta migration (a 0029 ja
  -- concede os tres privilegios, e a funcao ja existia com esse nome e
  -- assinatura) -- nenhum deles prova que O QUE A 0033 ACRESCENTA (a
  -- promocao de tipo_conta) chegou a valer. Mesma licao da 0018/0019
  -- aplicada ao proprio verificador: "existe e tem grant" nao e "e a versao
  -- nova". Discrimina lendo o CORPO publicado (pg_proc.prosrc) e exigindo a
  -- linha que so a v5 (0033) tem.
  select prosrc into v_prosrc
    from pg_proc
   where oid = to_regprocedure('public.criar_espaco_empresa(text, text)');

  if v_prosrc is not null and position('tipo_conta' in v_prosrc) = 0 then
    -- Cast ::text explicito NAO e estetica: sem ele, o operador `||` entre
    -- `text[]` e um literal de tipo "unknown" com parenteses/travessao
    -- resolve para `array_cat` (que tenta LER a string como literal de
    -- array) em vez de `array_append` -- e falha com "malformed array
    -- literal", mascarando esta mensagem. Medido durante a task-9a Fix 2:
    -- as quatro linhas ORIGINAIS abaixo (herdadas do mesmo padrao da 0029,
    -- bloco E) tem a MESMA ambiguidade e ficam pelo mesmo motivo; fora do
    -- escopo desta task tocar nelas (0029 ja esta em producao).
    v_faltando := v_faltando ||
      'function public.criar_espaco_empresa nao promove tipo_conta -- corpo antigo (pre-0033) ainda no ar'::text;
  end if;

  if array_length(v_faltando, 1) is not null then
    raise exception '0033 incompleta: %', array_to_string(v_faltando, '; ');
  end if;
end $$;


-- === Bloco C: cache do PostgREST =============================================
notify pgrst, 'reload schema';
