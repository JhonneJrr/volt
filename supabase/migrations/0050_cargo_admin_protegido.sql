-- ============================================================================
-- 0050 -- O cargo "Admin": toda empresa nasce com ele, e ele NAO se apaga.
--
-- Decisao do dono (2026-08-28, plano A3a): toda empresa passa a nascer com um
-- cargo "Admin", com o DONO vinculado a ele. O cargo e RENOMEAVEL (o cliente
-- chama do que quiser) mas NAO APAGAVEL. Efeito de produto: o dono sai da
-- faixa "Sem cargo definido" da Hierarquia e passa a aparecer no Grau 1.
--
-- >>> ESTA MIGRATION NAO FOI APLICADA EM PRODUCAO. <<<
-- Escrita e provada so em PGlite (app/tests/migration-0050.spec.ts). A
-- aplicacao e decisao do dono -- ver o relatorio em
-- `.superpowers/sdd/2026-08-28-hierarquia-a3a-lista-criacao-corte/admin-report.md`,
-- que traz o ensaio a seco (a lista numerada das 14 instrucoes) e o comando de
-- aplicacao documentado.
--
-- ----------------------------------------------------------------------------
-- ## Por que uma COLUNA `protegido`, e nao uma protecao DERIVADA
-- A alternativa considerada era derivar a protecao ("nao apaga cargo que esta
-- atribuido a alguem com papel = 'dono'"). Ela foi descartada por um conselho
-- adversarial, com evidencia, por DOIS motivos:
--
--  1. A PREMISSA DELA E FALSA. `definir_cargo_do_membro` (0041:112-119) testa
--     so o ALVO, sem `and v_uid <> p_usuario` -- ou seja, NEM O PROPRIO DONO
--     troca o proprio cargo por esse caminho (verificado no catalogo vivo de
--     producao, `pg_proc.prosrc`). Entao o Admin nunca deixaria de ter um dono
--     vinculado, e a protecao derivada produziria o MESMO "orfao intocavel"
--     que ela alegava evitar -- so que ilegivel, escondida numa juncao.
--  2. `cargos.espaco_id` e `on delete cascade` (0030:78). Um `before delete`
--     que consultasse `espaco_membros` ficaria no caminho do cascade de
--     `espacos`, e como `espaco_membros` TAMBEM cascateia, a ordem entre os
--     dois filhos NAO e deterministica -- o gatilho poderia ver ou nao ver a
--     linha do dono ao apagar uma empresa. A coluna le SO A PROPRIA LINHA
--     (`old.protegido`) e nao tem esse defeito. Mesmo problema que a 0049
--     documentou para setores (`0049:52-68`).
--
-- ## `nivel = 1` EXPLICITO -- e requisito de CORRECAO, nao zelo
-- O default de `nivel` e 5 (`0044:43`). Se o Admin nascesse com o default, um
-- gerente com cargo de nivel 2 e o verbo `gerir_cargos` APAGARIA o cargo
-- Admin: a RLS da 0047 permite quando `nivel_alvo > meu_nivel`, e `5 > 2`. Em
-- producao ja existem cargos de nivel 1 E de nivel 5 -- o retroativo abaixo
-- criaria, com o default, exatamente o buraco que esta migration fecha.
-- Com `nivel = 1` a RLS ja nega o delete a todo nao-dono (nao existe nivel
-- menor que 1: `cargos_nivel_positivo check (nivel >= 1)`, 0044:46), e o
-- gatilho passa a proteger so o dono de si mesmo.
--
-- ## `escopo` e `permissoes` EXPLICITOS -- o default MENTE sobre o que o cargo e
-- O default de `cargos` e `escopo 'proprios'` + `{lancar, anexar_nota,
-- editar_proprio}` (`0030:80-87`). Um "Admin" com escopo `proprios` seria um
-- cargo que mente sobre o que e. Os NOVE verbos do enum vao escritos, um a um,
-- no `insert` -- nada vem de default.
-- ⚠️ Lista FIXA de proposito (o brief exige explicito). Isso tem um custo
-- conhecido: um verbo novo adicionado ao enum por uma migration futura NAO
-- entra sozinho no Admin. O guarda disso e um teste, nao uma checagem daqui --
-- `app/tests/migration-0050.spec.ts` compara a lista com `enum_range` e fica
-- vermelho no dia em que o enum crescer. Uma checagem DENTRO da migration
-- quebraria a reaplicacao dela depois desse dia, o que e pior.
--
-- ## O que o gatilho e, e o que ele NAO e
-- `before delete` em `cargos`, lendo `old.protegido` e mais nada. Errcode
-- `55000` -- o MESMO que a 0049 usa para "setor em uso", e o mesmo que
-- `apagarCargo` (app/src/lib/services/hierarquia.ts) traduz para a tela.
-- NAO e `security definer`: a funcao nao consulta tabela nenhuma, entao nao ha
-- RLS para contornar e nao ha razao para privilegio extra (a 0049 e definer
-- porque ela CONTA linhas de cinco tabelas). Sem bloco de grant/revoke, pelo
-- mesmo motivo escrito em `0049:45-50`: o mecanismo de trigger do Postgres
-- invoca a funcao sem checar EXECUTE.
--
-- ## ATENCAO -- `espacos -> cargos` e CASCADE, e este gatilho fica NO CAMINHO
-- Identico ao aviso de `0049:52-68`, agora para `cargos`: apagar um ESPACO
-- dispara `delete from cargos` por baixo, e cada linha passa por este gatilho.
-- Depois desta migration, `delete from public.espacos` numa empresa que tenha
-- QUALQUER cargo protegido estoura `55000` no meio do cascade.
-- (a) Hoje isso nao e risco vivo: NENHUM caminho da aplicacao apaga espaco --
--     a 0022 define so `espacos_select` e `espacos_update`, sem policy de
--     `delete` em `espacos`.
-- (b) Se um dia for preciso apagar um espaco de proposito (suporte, LGPD,
--     limpeza de teste), o contorno e, DENTRO da mesma transacao do delete:
--       alter table public.cargos  disable trigger trg_impedir_apagar_cargo_protegido;
--       alter table public.setores disable trigger trg_impedir_apagar_setor_em_uso;
--     (os DOIS, porque a 0049 ja pos o irmao dele no caminho), ou apagar os
--     cargos/setores a mao por ultimo, antes do espaco. `disable trigger` nao
--     sobrevive a um `rollback`, entao a transacao fecha sozinha o contorno.
--     PROVADO em `app/tests/migration-0050.spec.ts` ("apagar o ESPACO...").
--
-- ## O retroativo: fail-closed em colisao de nome
-- Para cada espaco de empresa (`pessoal = false`) cujo DONO esta sem cargo,
-- cria o Admin e vincula. Medido em producao em 28/08/2026: sao 3 donos, os 3
-- sem cargo. Se um desses espacos JA tiver um cargo chamado "Admin" que nao
-- seja o desta migration, o bloco LEVANTA EXCECAO em vez de reaproveita-lo:
-- promover um cargo do cliente a nivel 1 com os nove verbos escalaria, em
-- silencio, todo mundo que ja o ocupa. Fail-closed, e a mensagem diz o que
-- fazer.
--
-- ## Acentos: escape Unicode, nunca o caractere (licao da 0018)
-- "Alimentacao" virou mojibake em 2026-07-31 porque o aplicador decodificou
-- errado um caractere acentuado e gravou o de substituicao, que e UTF-8 valido
-- -- o Postgres aceitou. O nome 'Admin' e ASCII puro; os textos com acento
-- desta migration vao em `U&'...'`, e os `comment on` seguem o padrao do repo
-- (portugues SEM acento, ASCII puro, por serem documentacao de catalogo).
--
-- ## Aplicar DENTRO de BEGIN/COMMIT, com ensaio a seco impresso
-- O pooler 5432 e session mode -- BEGIN/COMMIT funciona (CLAUDE.md). Sao 14
-- instrucoes; LISTE-AS antes de executar e confira contra o arquivo. Em
-- 2026-08-01 o separador de instrucoes deste projeto descartou EM SILENCIO
-- todo comando precedido de comentario e reportou 14 quando eram 24 -- e este
-- arquivo e quase todo comentario. A instrucao 13 (auto-verificacao) so
-- protege de verdade dentro da transacao: fora dela, o que ja passou fica
-- autocommitado.
--
-- Idempotente: `add column if not exists`, `create or replace`, `drop trigger
-- if exists`, e o retroativo reaproveita o Admin protegido que ele mesmo criou.
-- PG 17.6 (Supabase); provada no PGlite (app/tests/migration-0050.spec.ts).
-- Rollback em `supabase/migrations/rollback/0050_down.sql`.
-- ============================================================================


-- === Bloco A: a marca na propria linha (instrucoes 1-2) ======================
alter table public.cargos
  add column if not exists protegido boolean not null default false;

comment on column public.cargos.protegido is
  'Marca de cargo que NAO pode ser apagado (o "Admin" do dono, 0050). Lida '
  'pelo gatilho trg_impedir_apagar_cargo_protegido, que le SO ESTA COLUNA da '
  'propria linha -- de proposito: um gatilho que consultasse espaco_membros '
  'ficaria no caminho do cascade de espacos, com ordem nao deterministica '
  'entre os filhos (ver 0049:52-68). Renomear o cargo continua livre; apagar, '
  'nao. O dono desmarca esta coluna se quiser mesmo apagar.';


-- === Bloco B: o gatilho (instrucoes 3-6) =====================================
create or replace function public.impedir_apagar_cargo_protegido()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Le SO a propria linha. Nenhuma consulta a outra tabela: e o que mantem
  -- este gatilho fora da dependencia de ordem do cascade de `espacos`.
  if old.protegido then
    raise exception 'cargo protegido: % nao pode ser apagado', old.nome
      using errcode = '55000';
  end if;

  return old;
end;
$$;

comment on function public.impedir_apagar_cargo_protegido() is
  'BEFORE DELETE em cargos: recusa apagar (errcode 55000) a linha marcada com '
  'protegido = true -- o cargo Admin que toda empresa passa a ter (0050). NAO '
  'e security definer: a funcao nao consulta tabela nenhuma, entao nao ha RLS '
  'para contornar. apagarCargo (app/src/lib/services/hierarquia.ts) traduz o '
  '55000 para o usuario.';

drop trigger if exists trg_impedir_apagar_cargo_protegido on public.cargos;
create trigger trg_impedir_apagar_cargo_protegido
  before delete on public.cargos
  for each row execute function public.impedir_apagar_cargo_protegido();


-- === Bloco C: criar_espaco_empresa v6 (instrucoes 7-11) ======================
-- ⚠️ `create or replace function` substitui o corpo INTEIRO -- nao existe
-- "alter function so uma clausula" (licao da 0028/0029/0033). O corpo abaixo
-- foi copiado byte a byte da versao EM VIGOR (v5, `0033`, bloco A --
-- conferido com `grep -n "function public.criar_espaco_empresa"
-- supabase/migrations/*.sql`: nenhuma migration entre a 0033 e esta redefiniu
-- a funcao). Mudam SO duas coisas: o `insert` do cargo Admin e o `cargo_id` no
-- vinculo do dono -- tudo o mais (fecho de seguranca, teto de espacos, CNPJ
-- obrigatorio, promocao de tipo_conta, seed PJ) e identico.
--
-- Por que e seguro na MESMA transacao: se qualquer coisa depois lancar (seed,
-- teto, colisao), a transacao INTEIRA reverte e o cargo junto -- nunca existe
-- um Admin de uma empresa que nao chegou a nascer.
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

  -- Os NOVE verbos do enum, escritos um a um (0050). NADA aqui vem de default:
  -- o default da tabela e `proprios` + 3 verbos, que para um Admin seria um
  -- cargo mentindo sobre o que e.
  -- Literal INTEIRO numa linha so, sem `||`: concatenar literais para caber na
  -- coluna e exatamente a forma que o comentario da 0033 (bloco B) documenta
  -- como armadilha de resolucao de tipo do operador `||`. Nao vale a economia.
  c_perms_admin constant public.permissao_cargo[] :=
    '{lancar,anexar_nota,editar_proprio,editar_alheio,apagar_lancamento,gerir_pessoas,usar_consultor,gerir_categorias,gerir_cargos}';

  v_uid  uuid;
  v_nome text;
  v_cnpj text;
  v_id   uuid;
  v_janela_dia       date;
  v_contagem_espacos int;
  v_cargo_admin      uuid;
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

  -- ── O cargo Admin (0050) ─────────────────────────────────────────────────
  -- Antes do vinculo, porque a FK COMPOSTA `fk_membro_cargo` (0031:73-79) exige
  -- que o par (espaco_id, cargo_id) ja exista. Os QUATRO campos vao explicitos:
  --  · nivel 1     -- o mais forte (0044: MENOR = MAIS FORTE). Com o default 5,
  --                   um gerente de nivel 2 com `gerir_cargos` apagaria este
  --                   cargo pela RLS da 0047 (`nivel_alvo > meu_nivel`);
  --  · escopo tudo -- o default e `proprios`, que mentiria sobre o cargo;
  --  · permissoes  -- os nove verbos, nunca os tres do default;
  --  · protegido   -- a marca que o gatilho le.
  -- O espaco acabou de nascer, entao nao ha como colidir com
  -- `uq_cargos_nome_por_espaco`.
  insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel, protegido)
  values (v_id, 'Admin', 'tudo'::public.escopo_cargo, c_perms_admin, 1, true)
  returning id into v_cargo_admin;

  insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id)
  values (v_id, v_uid, 'dono'::public.papel_espaco, v_cargo_admin);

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
  'Cria um espaco de empresa (pessoal = false), cria o cargo ADMIN protegido '
  '(v6, 0050 -- nivel 1, escopo tudo, os nove verbos, protegido true) e torna '
  'o chamador dono JA COM esse cargo, PROMOVE o chamador para '
  'perfis.tipo_conta = trabalho (v5, 0033) e semeia o plano de contas MINIMO e '
  'PROVISORIO de PJ (7 categorias + conta Caixa) no espaco novo. v4 (0029): '
  'CNPJ obrigatorio, teto de 3 espacos/dia, fecho de seguranca contra quem ja '
  'e membro de espaco nao-pessoal. v3 (0028): mensagem de colisao atualizada. '
  'v2 (0024): seed PJ.';

revoke all on function public.criar_espaco_empresa(text, text) from public;
revoke all on function public.criar_espaco_empresa(text, text) from anon;
grant execute on function public.criar_espaco_empresa(text, text) to authenticated;


-- === Bloco D: retroativo (instrucao 12) ======================================
-- Para cada espaco de empresa cujo DONO esta sem cargo: cria o Admin e
-- vincula. Medido em producao em 28/08/2026: 3 donos, os 3 sem cargo.
--
-- NAO filtra por `ativo`: um dono desligado continua sendo o dono da linha, e
-- deixa-lo sem cargo criaria um segundo caso ("empresa cujo dono nao tem
-- Admin") que nada mais no sistema trata.
--
-- Espaco cujo dono JA TEM cargo nao e tocado -- ele fez uma escolha, e
-- sobrescrever escolha do cliente por migration e o que produziu o I3.
do $$
declare
  r         record;
  v_cargo   uuid;
  v_prot    boolean;
  v_criados int := 0;
  v_ligados int := 0;
begin
  for r in
    select m.espaco_id, m.usuario_id
      from public.espaco_membros m
      join public.espacos e on e.id = m.espaco_id
     where e.pessoal = false
       and m.papel = 'dono'::public.papel_espaco
       and m.cargo_id is null
     order by m.espaco_id, m.usuario_id
  loop
    -- Reaproveita o Admin protegido que ESTE bloco criou (reaplicacao da
    -- migration; ou um espaco com dois donos, que a PK de espaco_membros
    -- permite). Um cargo "Admin" do CLIENTE nunca e reaproveitado -- ver o
    -- fail-closed logo abaixo.
    select c.id, c.protegido into v_cargo, v_prot
      from public.cargos c
     where c.espaco_id = r.espaco_id
       and lower(c.nome) = 'admin'
     limit 1;

    if v_cargo is not null and not v_prot then
      raise exception
        '0050: o espaco % ja tem um cargo chamado "Admin" que NAO e o cargo protegido desta migration. Renomeie o cargo do cliente (ou vincule o dono a mao) e reaplique -- promover um cargo do cliente a nivel 1 com os nove verbos escalaria, em silencio, quem ja o ocupa.',
        r.espaco_id
        using errcode = '55000';
    end if;

    if v_cargo is null then
      insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel, protegido)
      values (
        r.espaco_id,
        'Admin',
        'tudo'::public.escopo_cargo,
        -- Os mesmos nove verbos do bloco C, numa linha so (ver o comentario la
        -- sobre o `||`). Duplicados de proposito: a lista tem de estar VISIVEL
        -- nos dois lugares que criam o Admin.
        '{lancar,anexar_nota,editar_proprio,editar_alheio,apagar_lancamento,gerir_pessoas,usar_consultor,gerir_categorias,gerir_cargos}'::public.permissao_cargo[],
        1,
        true
      )
      returning id into v_cargo;
      v_criados := v_criados + 1;
    end if;

    update public.espaco_membros
       set cargo_id = v_cargo
     where espaco_id = r.espaco_id
       and usuario_id = r.usuario_id;

    v_ligados := v_ligados + 1;
  end loop;

  raise notice '0050 retroativo: % cargo(s) Admin criado(s), % dono(s) vinculado(s)', v_criados, v_ligados;
end $$;


-- === Bloco E: auto-verificacao (instrucao 13) ================================
-- A 0018/0019 ensinaram que "COMMIT ok" nao prova nada quando o aplicador
-- descarta instrucao em silencio. Mesmo padrao do bloco B da 0033: nao basta
-- "a funcao existe" -- e preciso discriminar a VERSAO NOVA lendo o corpo
-- publicado (`pg_proc.prosrc`).
do $$
declare
  v_faltando text[] := '{}';
  v_col      int;
  v_func     int;
  v_trigger  int;
  v_prosrc   text;
  v_sem_cargo int;
begin
  select count(*) into v_col
    from information_schema.columns
   where table_schema = 'public' and table_name = 'cargos'
     and column_name = 'protegido'
     and is_nullable = 'NO'
     and column_default like 'false%';
  if v_col <> 1 then
    v_faltando := v_faltando || 'cargos.protegido ausente, nullable ou sem default false'::text;
  end if;

  select count(*) into v_func
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'impedir_apagar_cargo_protegido';
  if v_func <> 1 then
    v_faltando := v_faltando || 'function public.impedir_apagar_cargo_protegido ausente'::text;
  end if;

  -- tgtype 11 = ROW (1) + BEFORE (2) + DELETE (8) -- o mesmo carimbo que a
  -- 0049 conferiu em producao para o gatilho de setor.
  select count(*) into v_trigger
    from pg_trigger
   where tgname = 'trg_impedir_apagar_cargo_protegido'
     and tgrelid = 'public.cargos'::regclass
     and not tgisinternal
     and tgtype = 11;
  if v_trigger <> 1 then
    v_faltando := v_faltando || 'trigger trg_impedir_apagar_cargo_protegido ausente ou nao e BEFORE DELETE FOR EACH ROW'::text;
  end if;

  select prosrc into v_prosrc
    from pg_proc
   where oid = to_regprocedure('public.criar_espaco_empresa(text, text)');
  if v_prosrc is null then
    v_faltando := v_faltando || 'function public.criar_espaco_empresa(text, text) ausente'::text;
  elsif position('v_cargo_admin' in v_prosrc) = 0 then
    v_faltando := v_faltando || 'criar_espaco_empresa nao cria o cargo Admin -- corpo antigo (pre-0050) ainda no ar'::text;
  end if;

  if has_function_privilege('authenticated', 'public.criar_espaco_empresa(text,text)', 'execute') is not true then
    v_faltando := v_faltando || 'authenticated deveria ter EXECUTE em criar_espaco_empresa'::text;
  end if;
  if has_function_privilege('anon', 'public.criar_espaco_empresa(text,text)', 'execute') then
    v_faltando := v_faltando || 'anon NAO deveria ter EXECUTE em criar_espaco_empresa'::text;
  end if;
  if has_function_privilege('public', 'public.criar_espaco_empresa(text,text)', 'execute') then
    v_faltando := v_faltando || 'public NAO deveria ter EXECUTE em criar_espaco_empresa'::text;
  end if;

  -- O retroativo de verdade: nenhum dono de espaco de empresa pode ter
  -- sobrado sem cargo.
  select count(*) into v_sem_cargo
    from public.espaco_membros m
    join public.espacos e on e.id = m.espaco_id
   where e.pessoal = false
     and m.papel = 'dono'::public.papel_espaco
     and m.cargo_id is null;
  if v_sem_cargo <> 0 then
    v_faltando := v_faltando ||
      format('%s dono(s) de empresa ficaram sem cargo -- o retroativo nao rodou', v_sem_cargo)::text;
  end if;

  if array_length(v_faltando, 1) is not null then
    raise exception '0050 incompleta: %', array_to_string(v_faltando, '; ');
  end if;
end $$;


-- === Bloco F: cache do PostgREST (instrucao 14) ==============================
-- A coluna `protegido` e nova em `cargos`, entao o PostgREST precisa reler o
-- schema para aceita-la em select/insert.
notify pgrst, 'reload schema';
