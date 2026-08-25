-- ============================================================================
-- 0039 -- Autoridade de pessoas: o LIMITE da outorga em plpgsql.
-- Fase Empresa 5, Onda 1 (Task 2, so o Bloco A -- as Tasks 3 acrescentam os
-- Blocos B/C/D neste MESMO arquivo, que combinam esta regra com "o chamador
-- tem autoridade nesta tela").
--
-- ## O que esta migration porta, e de onde
-- `pode_outorgar_cargo` e o espelho em plpgsql de `podeOutorgarCargoOuSetor`
-- (`supabase/functions/criar-funcionario/autorizacao.ts`), a regra RATIFICADA
-- pelo dono em 2026-08-22: nao-dono PODE outorgar cargo/setor, mas so DENTRO
-- do que ele mesmo ja tem. Ate hoje essa regra so existia em TypeScript,
-- dentro de uma Edge Function que roda com `service_role` (RLS desligada) --
-- reimplementa-la aqui, como funcao do banco, e o que permite que RPCs
-- futuras (as Tasks 3) apliquem o MESMO limite sem duplicar a logica numa
-- segunda linguagem.
--
-- Esta funcao responde SO "o par cargo/setor cabe no que o chamador ja tem?".
-- Ela NAO responde "o chamador tem autoridade nesta tela" -- isso e outra
-- pergunta (dono, ou verbo `gerir_pessoas`, mais o espaco ser de empresa), que
-- as Tasks 3 combinam com esta.
--
-- ## Por que `rank_escopo` precisa existir -- a ordem NATIVA do enum e o INVERSO
-- `public.escopo_cargo` foi declarado na 0030 como
-- `enum ('tudo', 'setor', 'proprios')`. O Postgres ordena valores de enum
-- pela ordem de DECLARACAO, entao `'tudo' < 'proprios'` e VERDADEIRO no banco
-- hoje -- exatamente o oposto da regra de autoridade, que precisa de
-- `proprios(fraco) < setor < tudo(forte)`. Comparar `escopo_cargo` direto com
-- `<`/`>` em QUALQUER lugar deste arquivo (ou de qualquer RPC futura que use
-- esta tabela) aprovaria outorgas que deveriam ser recusadas. `rank_escopo`
-- existe so para isso: traduzir o enum para um inteiro na ordem CERTA antes
-- de qualquer comparacao. Nunca comparar `escopo_cargo` com `<`/`>` sem passar
-- por ela primeiro.
--
-- ## As guardas, na mesma ordem do TypeScript original
-- 1. Sessao ausente (`auth.uid()` nulo) -- fail-closed, `return false`.
-- 2. Vinculo do chamador precisa existir E estar `ativo` em `p_espaco` -- um
--    membro desligado (0036) nao outorga nada, mesmo que o cargo dele ainda
--    aponte para um cargo forte.
-- 3. Papel `dono` outorga qualquer par -- sem excecao, curto-circuita aqui.
-- 4. Eixo do SETOR: `p_setor` nulo, ou exatamente o setor do PROPRIO vinculo.
--    `is distinct from`, nao `<>` -- com `v_meu_setor` nulo, `<>` avalia NULL
--    (nao TRUE) e a guarda nao dispararia; `is distinct from` trata NULL como
--    valor comparavel.
-- 5. `p_cargo` nulo: outorga liberada (so setor estava em jogo).
-- 6. Eixo do CARGO, os DOIS lados ao mesmo tempo: `permissoes` do alvo tem
--    de ser SUBCONJUNTO das do chamador (`<@`, contencao de array) E o
--    `rank_escopo` do alvo nao pode ser maior que o do chamador. Qualquer
--    cargo (chamador ou alvo) que nao aparecer na tabela, ou aparecer com
--    `permissoes`/`escopo` nulo, recusa -- nunca aprova por ausencia de dado.
--
-- `security definer` porque o chamador comum nao tem RLS para ler o cargo
-- ALVO se ele nao for o dele -- a leitura de `cargos` (0030, `cargos_select`)
-- ja libera para qualquer membro do espaco, mas a funcao roda como definer
-- pelo mesmo padrao das RPCs anteriores (0032, 0035, 0036) para nao depender
-- da policy continuar assim. `set search_path = ''` (schema-qualifica tudo)
-- + as tres instrucoes de privilegio (`revoke ... from public/anon`,
-- `grant execute ... to authenticated`) na MESMA transacao -- a 0016 desfaz
-- grant fino com martelo em massa se ele vier antes.
--
-- Acentos em texto que vai para o banco usam escape Unicode (nenhum texto de
-- erro aqui precisa); os `comment on` seguem ASCII puro, como toda migration
-- deste repo.
--
-- So o Bloco A nesta task (`rank_escopo` + `pode_outorgar_cargo`). Os Blocos
-- B/C/D (as RPCs que os chamam, a auto-verificacao e o reload do PostgREST)
-- entram numa dispatch posterior, no MESMO arquivo. PG 17.6 (Supabase);
-- verificada em PGlite (app/tests/migration-0039.spec.ts). NAO aplicada em
-- producao -- fica escrita e provada so em PGlite; aplicar e decisao do
-- dono, com ensaio a seco.
-- ============================================================================


-- === Bloco A: rank_escopo e pode_outorgar_cargo ==============================
create or replace function public.rank_escopo(p public.escopo_cargo)
returns int
language sql
immutable
set search_path = ''
as $$
  select case p
           when 'proprios'::public.escopo_cargo then 0
           when 'setor'::public.escopo_cargo    then 1
           when 'tudo'::public.escopo_cargo     then 2
         end
$$;

comment on function public.rank_escopo(public.escopo_cargo) is
  'Ordem de FORCA do escopo: proprios(0) < setor(1) < tudo(2). Existe porque '
  'o enum foi declarado (tudo, setor, proprios) na 0030 e o Postgres ordena '
  'enum pela ordem de DECLARACAO -- comparar escopo com < daria o INVERSO da '
  'regra. Nunca comparar escopo_cargo diretamente.';

create or replace function public.pode_outorgar_cargo(
  p_espaco uuid,
  p_cargo  uuid,
  p_setor  uuid
) returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid          uuid := (select auth.uid());
  v_papel        text;
  v_meu_setor    uuid;
  v_meu_cargo    uuid;
  v_minhas_perms public.permissao_cargo[];
  v_meu_escopo   public.escopo_cargo;
  v_perms_alvo   public.permissao_cargo[];
  v_escopo_alvo  public.escopo_cargo;
begin
  if v_uid is null then return false; end if;

  select m.papel::text, m.setor_id, m.cargo_id
    into v_papel, v_meu_setor, v_meu_cargo
    from public.espaco_membros m
   where m.espaco_id = p_espaco and m.usuario_id = v_uid and m.ativo;
  if not found then return false; end if;

  if v_papel = 'dono' then return true; end if;

  -- Eixo do SETOR: nulo, ou exatamente o setor do PROPRIO vinculo. Vinculo
  -- com setor nulo so aceita alvo nulo -- `is distinct from` porque `<>` com
  -- NULL avalia NULL e o `if` nao dispararia.
  if p_setor is not null and p_setor is distinct from v_meu_setor then
    return false;
  end if;

  if p_cargo is null then return true; end if;

  select c.permissoes, c.escopo into v_minhas_perms, v_meu_escopo
    from public.cargos c where c.id = v_meu_cargo and c.espaco_id = p_espaco;
  if v_minhas_perms is null or v_meu_escopo is null then return false; end if;

  select c.permissoes, c.escopo into v_perms_alvo, v_escopo_alvo
    from public.cargos c where c.id = p_cargo and c.espaco_id = p_espaco;
  if v_perms_alvo is null or v_escopo_alvo is null then return false; end if;

  -- `<@` e contencao de array: as permissoes do alvo cabem nas do chamador.
  if not (v_perms_alvo <@ v_minhas_perms) then return false; end if;

  if public.rank_escopo(v_escopo_alvo) > public.rank_escopo(v_meu_escopo) then
    return false;
  end if;

  return true;
end $$;

comment on function public.pode_outorgar_cargo(uuid, uuid, uuid) is
  'Limite da OUTORGA -- espelho em plpgsql de podeOutorgarCargoOuSetor em '
  'supabase/functions/criar-funcionario/autorizacao.ts (regra ratificada pelo '
  'dono em 2026-08-22). NAO responde se o chamador tem autoridade na tela: '
  'so se o par cargo/setor cabe no que ele ja tem. Fail-closed em tudo.';

revoke all on function public.rank_escopo(public.escopo_cargo) from public;
revoke all on function public.rank_escopo(public.escopo_cargo) from anon;
grant execute on function public.rank_escopo(public.escopo_cargo) to authenticated;

revoke all on function public.pode_outorgar_cargo(uuid, uuid, uuid) from public;
revoke all on function public.pode_outorgar_cargo(uuid, uuid, uuid) from anon;
grant execute on function public.pode_outorgar_cargo(uuid, uuid, uuid) to authenticated;
