-- ============================================================================
-- 0032 -- O motor de permissao, e a reescrita das policies de `transacoes`
-- Fase Empresa 2B, Onda 1. Spec D9.
-- ----------------------------------------------------------------------------
-- ## DIVERGENCIA DELIBERADA DA SPEC, e o motivo e medido
-- A spec descreve `pode(espaco, permissao)` e `escopo_de(espaco)`. Escritas
-- assim, as policies ficariam CORRELACIONADAS -- a funcao recebe a coluna da
-- linha e o planejador a reavalia por linha. Esse e exatamente o caso de 178 s
-- medido na nota 09 e proibido no cabecalho do bloco D da 0024.
-- Aqui a mesma intencao (permissao no banco, lida por funcao STABLE) usa tres
-- funcoes que devolvem CONJUNTO e nao recebem nada da linha. O parametro de
-- `espacos_onde_posso` e sempre um LITERAL na policy.
--
-- ## `dono` curto-circuita, e e isso que protege o app pessoal
-- No espaco pessoal a pessoa e `dono` (backfill da 0022), entao ela cai no
-- ramo `papel = 'dono'` das tres funcoes e continua vendo e podendo tudo.
-- Nenhuma consulta do Volt pessoal muda de comportamento -- a propriedade que
-- esta fase mais precisa preservar.
--
-- ## `ativo` entra nas TRES funcoes
-- Desligar um membro tem de valer NA CONSULTA SEGUINTE, sem esperar refresh de
-- token. E o motivo pelo qual a spec (D9) recusou permissao no JWT.
--
-- ## O recorte de VISIBILIDADE vale para `transacoes`, e so -- mas ESCRITA e
-- ## outra coisa, e a spec nao tratou dela
-- Esconder a categoria "Marketing" de quem nao e do Marketing quebraria os
-- seletores de lancamento sem proteger nada (spec D9). Ate aqui, spec.
--
-- 🔴 O QUE A SPEC NAO VIU, e a auditoria de 2026-08-20 mediu (achado A1):
-- `contas_delete` (0024:281-282) libera DELETE a QUALQUER membro, e
-- `transacoes.conta_id ... on delete cascade` (0003_tables.sql) roda em
-- trigger de integridade referencial, com row security DESLIGADA. Ou seja: um
-- funcionario de escopo 'proprios' -- que nao pode nem VER o lancamento dos
-- outros -- apaga uma conta e leva o historico inteiro da empresa junto,
-- sem encostar em policy nova nenhuma.
-- O proprio bloco D da 0024 adiou isso "para a fase de papeis diferenciados".
-- Esta E a fase. O DELETE de `contas` passa a exigir dono.
-- As outras quatro (`categorias`, `orcamentos`, `metas`, `aportes`) ficam como
-- DIVIDA DATADA, registrada no fim deste plano -- nenhuma delas tem cascade
-- para `transacoes`.
--
-- ## `ativo` entra em `espacos_meus()`, e por isso ela e republicada aqui
-- Desligar um membro tem de tirar TUDO, nao so `transacoes`. Como as 6 tabelas
-- financeiras filtram por `espacos_meus()` (0024, bloco D), o ponto unico e
-- dentro dela -- e nao em cada policy. A coluna nasce `true` na 0031, entao o
-- app pessoal nao muda. ATENCAO: `create or replace function` substitui o
-- corpo INTEIRO; o corpo abaixo foi copiado de 0022_tenancy.sql e so ganhou a
-- clausula nova.
--
-- Idempotente. Aplicar instrucao por instrucao, em BEGIN/COMMIT.
-- ============================================================================


-- === Bloco A0: `ativo` nas duas funcoes que TODA policy financeira usa =======
create or replace function public.espacos_meus()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.espaco_id
    from public.espaco_membros m
   where m.usuario_id = (select auth.uid())
     and m.ativo
$$;

create or replace function public.espacos_meus_como_dono()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.espaco_id
    from public.espaco_membros m
   where m.usuario_id = (select auth.uid())
     and m.papel = 'dono'::public.papel_espaco
     and m.ativo
$$;

comment on function public.espacos_meus() is
  'Ids dos espacos em que o chamador e membro ATIVO. A clausula `ativo` entrou '
  'na 0032: desligar um membro tem de valer na consulta seguinte, nas 6 tabelas '
  'financeiras, nao so em transacoes.';

comment on function public.espacos_meus_como_dono() is
  'Ids dos espacos em que o chamador e DONO e esta ATIVO. A clausula `ativo` '
  'entrou na 0032, no mesmo espirito de `espacos_meus()`: um dono desligado '
  '(ex-socio) nao pode mais apagar `contas` nem escrever cadastro de '
  'hierarquia so por ter sido dono um dia.';


-- === Bloco A: as tres funcoes ================================================
create or replace function public.espacos_onde_posso(p_permissao public.permissao_cargo)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.espaco_id
    from public.espaco_membros m
    left join public.cargos c
      on c.id = m.cargo_id and c.espaco_id = m.espaco_id
   where m.usuario_id = (select auth.uid())
     and m.ativo
     and ( m.papel = 'dono'::public.papel_espaco
           or p_permissao = any (c.permissoes) )
$$;

comment on function public.espacos_onde_posso(public.permissao_cargo) is
  'Espacos em que o chamador tem o verbo pedido. NAO recebe coluna da linha -- '
  'a policy passa literal, e o planejador avalia uma vez por consulta.';

create or replace function public.espacos_escopo_tudo()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.espaco_id
    from public.espaco_membros m
    left join public.cargos c
      on c.id = m.cargo_id and c.espaco_id = m.espaco_id
   where m.usuario_id = (select auth.uid())
     and m.ativo
     and ( m.papel = 'dono'::public.papel_espaco
           or c.escopo = 'tudo'::public.escopo_cargo )
$$;

comment on function public.espacos_escopo_tudo() is
  'Espacos em que o chamador ve TODOS os lancamentos. Inclui o espaco pessoal, '
  'onde ele e dono.';

create or replace function public.meus_setores()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.setor_id
    from public.espaco_membros m
    join public.cargos c
      on c.id = m.cargo_id and c.espaco_id = m.espaco_id
   where m.usuario_id = (select auth.uid())
     and m.ativo
     and m.setor_id is not null
     and c.escopo = 'setor'::public.escopo_cargo
$$;

comment on function public.meus_setores() is
  'Setores cujos lancamentos o chamador ve por escopo de SETOR. `setor_id` e '
  'uuid global, entao nao ha como casar setor de outro espaco -- e a policy '
  'ainda guarda `espaco_id in (espacos_meus())` por cima.';

-- Fecha o achado C1 da revisao de 2026-08-20: espacos onde o nulo de
-- `setor_id` e ESTRUTURAL (a empresa ainda nao criou setor nenhum -- caso 3
-- do cabecalho da 0031), nao o nulo de AUTOR SEM SETOR (caso 2, tipicamente
-- o dono). So o caso 3 deve deixar a linha visivel a todo mundo do espaco.
create or replace function public.espacos_sem_setor()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.espaco_id
    from public.espaco_membros m
   where m.usuario_id = (select auth.uid())
     and m.ativo
     and not exists (select 1 from public.setores s where s.espaco_id = m.espaco_id)
$$;

comment on function public.espacos_sem_setor() is
  'Espacos do chamador que AINDA NAO tem nenhum setor cadastrado -- o nulo '
  'estrutural (caso 3 do cabecalho da 0031). Usada para liberar o ramo '
  '`setor_id is null` do SELECT de transacoes; nao confundir com o nulo de '
  'autor sem setor (caso 2), que continua invisivel a quem nao e o autor. '
  'NA ESCRITA ela nunca aparece sozinha -- ver espacos_escopo_setor().';

-- Irma de `espacos_escopo_tudo()`, para o outro escopo que tem alcance ALEM
-- da propria autoria. Existe por causa de um achado de 2026-08-20 (4a
-- rodada): a perna do nulo estrutural no `USING` de `transacoes_update` foi
-- espelhada do SELECT, e la ela vale para TODO membro -- inclusive escopo
-- `proprios`, cuja promessa inteira e "so mexe nos proprios". No SELECT isso
-- e inofensivo (numa empresa sem setor a linha ja e legivel por todo mundo,
-- por desenho -- achado C1); num `USING` de UPDATE, e escrita: medido, um
-- ator `proprios` + `editar_alheio` sobrescrevia o pro-labore do dono, e um
-- `update transacoes set valor = ...` cego pegava toda linha do espaco.
-- `tudo` ja tem perna propria e `proprios` nao deve ter nenhuma; entao a
-- perna da escrita pede EXATAMENTE o escopo `setor`.
create or replace function public.espacos_escopo_setor()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.espaco_id
    from public.espaco_membros m
    join public.cargos c
      on c.id = m.cargo_id and c.espaco_id = m.espaco_id
   where m.usuario_id = (select auth.uid())
     and m.ativo
     and c.escopo = 'setor'::public.escopo_cargo
$$;

comment on function public.espacos_escopo_setor() is
  'Espacos em que o escopo do chamador e SETOR. Diferente de meus_setores(), '
  'NAO exige que ele ja tenha um setor -- e justamente o caso da empresa sem '
  'setor cadastrado, onde o vinculo nasce com setor_id nulo. Sem papel de '
  'dono no meio: dono ja entra por espacos_escopo_tudo().';

-- ⚠️ ESTA e a UNICA funcao do plano que recebe coluna da linha, e a excecao
-- e deliberada. A proibicao de forma correlacionada (cabecalho do bloco D da
-- 0024, 178 s medidos) vale para o `USING` de SELECT, que o planejador avalia
-- contra a tabela INTEIRA. Aqui ela e usada so no `WITH CHECK` de INSERT e
-- UPDATE, avaliado contra as linhas que estao sendo ESCRITAS -- uma, no caminho
-- do app. Trocar por funcao de conjunto nao daria: o teste precisa comparar o
-- setor da linha nova com o do autor NAQUELE espaco, e `in (...)` nao casa
-- NULL (dai o `is not distinct from`).
create or replace function public.meu_setor_no(p_espaco uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.setor_id
    from public.espaco_membros m
   where m.espaco_id = p_espaco
     and m.usuario_id = (select auth.uid())
     and m.ativo
$$;

comment on function public.meu_setor_no(uuid) is
  'Setor do chamador NAQUELE espaco, ou nulo. Usada SO no WITH CHECK de '
  'escrita -- nunca no USING de SELECT (ver o aviso de correlacao acima).';

-- As TRES instrucoes por funcao, no padrao de 0022_tenancy.sql:767-769. Nao
-- basta o grant: `create or replace` de funcao nova nasce com EXECUTE para
-- PUBLIC, e sem o revoke a funcao fica alcancavel por `anon`.
revoke all on function public.espacos_onde_posso(public.permissao_cargo) from public;
revoke all on function public.espacos_onde_posso(public.permissao_cargo) from anon;
grant execute on function public.espacos_onde_posso(public.permissao_cargo) to authenticated;

revoke all on function public.espacos_escopo_tudo() from public;
revoke all on function public.espacos_escopo_tudo() from anon;
grant execute on function public.espacos_escopo_tudo() to authenticated;

revoke all on function public.meus_setores() from public;
revoke all on function public.meus_setores() from anon;
grant execute on function public.meus_setores() to authenticated;

revoke all on function public.espacos_sem_setor() from public;
revoke all on function public.espacos_sem_setor() from anon;
grant execute on function public.espacos_sem_setor() to authenticated;

revoke all on function public.espacos_escopo_setor() from public;
revoke all on function public.espacos_escopo_setor() from anon;
grant execute on function public.espacos_escopo_setor() to authenticated;

revoke all on function public.meu_setor_no(uuid) from public;
revoke all on function public.meu_setor_no(uuid) from anon;
grant execute on function public.meu_setor_no(uuid) to authenticated;


-- === Bloco B: as 4 policies de `transacoes` ==================================
-- Nomes IDENTICOS aos da 0024: a contagem de pg_policies nao muda.

-- VER: o espaco continua sendo a barreira externa; o recorte e por dentro.
-- `setor_id is null` e VISIVEL dentro do espaco SO quando o nulo e
-- ESTRUTURAL -- a empresa ainda nao criou setor nenhum (caso 3 do cabecalho
-- da 0031), via `espacos_sem_setor()`. NAO e visivel para o nulo de AUTOR
-- SEM SETOR (caso 2 do mesmo cabecalho -- tipicamente o dono): a revisao de
-- 2026-08-20 (achado C1) mediu que a forma antiga (`or setor_id is null`,
-- sem o gate) expunha pro-labore, folha e fornecedor -- todo lancamento do
-- dono sem setor -- a QUALQUER funcionario, inclusive escopo 'proprios',
-- cuja promessa inteira e "so ve os proprios". Com o gate, o historico
-- pre-setor continua visivel (o caso 3 nao regride) e o nulo de autor sem
-- setor volta a depender so de `criado_por = auth.uid()`.
drop policy if exists transacoes_select on public.transacoes;
create policy transacoes_select on public.transacoes
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or setor_id in (select public.meus_setores())
      or (setor_id is null and espaco_id in (select public.espacos_sem_setor()))
      or criado_por = (select auth.uid())
    )
  );

-- LANCAR: exige o verbo, fixa a autoria E fixa o setor.
-- `criado_por = auth.uid()` vem da 0024 -- impede o lancador-fantasma.
-- A clausula de `setor_id` e NOVA (achado B2): sem ela, um membro de escopo
-- 'setor' lanca na Logistica e a linha some da propria vista dele. A spec
-- D9:225 diz que SO quem tem escopo 'tudo' escolhe outro setor.
drop policy if exists transacoes_insert on public.transacoes;
create policy transacoes_insert on public.transacoes
  for insert to authenticated
  with check (
    espaco_id in (select public.espacos_onde_posso('lancar'::public.permissao_cargo))
    and criado_por = (select auth.uid())
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or setor_id is not distinct from (select public.meu_setor_no(espaco_id))
    )
  );

-- EDITAR: dois verbos distintos, e a linha decide qual se aplica.
-- O WITH CHECK repete o USING (quem pode mexer na linha -- editar_proprio ou
-- editar_alheio, exatamente como no USING) e ACRESCENTA a trava de
-- movimentacao: quem nao tem escopo 'tudo' nao move a linha para outro
-- setor. A trava NAO depende de quem e o autor -- autoria ja e governada
-- pelo USING acima, e uma policy nao enxerga a linha OLD para comparar
-- "mudou o autor" de qualquer forma. A revisao de 2026-08-20 (achado I1)
-- mediu que exigir `criado_por = auth.uid()` NESTA perna deixava
-- `editar_alheio` inerte para quem nao tem escopo 'tudo': o supervisor de
-- setor (o proprio caso de uso do verbo) recebia 42501 ao editar a linha do
-- colega, porque a linha nunca foi lancada por ele.
--
-- 🔴 A CORRECAO DO I1 ABRIU UM CRITICO NOVO, e a re-revisao de 2026-08-20
-- (mesma data) mediu: `espacos_onde_posso('editar_alheio')` e `espacos_meus()`
-- nao olham `setor_id` -- entao, SEM a ultima clausula abaixo, `editar_alheio`
-- dava acesso a QUALQUER linha do espaco, nao so as do proprio setor do ator.
-- E a MESMA classe do achado A4 (a razao da segunda perna de
-- `transacoes_delete` existir): uma instrucao SEM `where` e SEM `returning`
-- nao LE nenhuma coluna, entao `transacoes_select` nunca entra em jogo (a
-- regra do Postgres "se um UPDATE/DELETE usa um SELECT, as policies de
-- SELECT tambem se aplicam" so vale quando ha algo a LER). Um
-- `update transacoes set setor_id = <o proprio setor>` (sem where) rebatizava
-- TODA linha do espaco -- inclusive a do dono, sem setor -- para dentro do
-- setor do ator, e a proxima leitura do ator revelava tudo. A ultima clausula
-- espelha a perna do A4 para dentro do `USING`: quem nao e o autor e nao tem
-- escopo 'tudo' so alcanca linhas do PROPRIO setor.
--
-- ⚠️ Achado "Importante" da re-revisao de 2026-08-20 (mesma rodada da perna
-- acima): faltava a QUARTA perna que `transacoes_select` ja tem (achado C1)
-- para o nulo ESTRUTURAL -- empresa sem nenhum setor cadastrado, via
-- `espacos_sem_setor()`. Sem ela, o `USING` ficava MAIS ESTREITO que o
-- SELECT: o ator VIA a linha do colega (o SELECT libera) mas a escrita
-- devolvia 0 linhas em SILENCIO -- o defeito do I1 verbatim, so mudado de
-- policy. E a 0031 chama empresa sem setor de "o caminho PADRAO" ate a Task
-- 9 -- ou seja, `editar_alheio` nascia inerte no estado de entrega padrao.
--
-- 🔴 MAS ESPELHAR A PERNA DO SELECT LETRA POR LETRA ALARGOU A ESCRITA, e a
-- 🔴 revisao de 2026-08-20 (4a rodada) mediu: a justificativa que autorizou o
-- espelho ("a perna nao acrescenta leitura nenhuma") e verdadeira -- e trata
-- so de LEITURA. Aqui a perna vive num `USING` de UPDATE, onde ela acrescenta
-- ESCRITA. `espacos_sem_setor()` devolve o espaco para QUALQUER membro, entao
-- um ator de escopo `proprios` -- cuja promessa inteira e "so mexe nos
-- proprios" -- passava a sobrescrever o pro-labore do dono (`upd 0 -> 1`), e
-- um `update transacoes set valor = ...` CEGO alcancava toda linha do espaco
-- (`0 -> 1` tambem com `apagar_lancamento` junto). Nao era vazamento (o
-- SELECT ja mostrava essas linhas, por desenho) nem escalada de DELETE (segue
-- em 0) -- era INTEGRIDADE: dado alheio reescrito.
-- A intencao da perna e "escopo `setor` nao pode nascer inerte numa empresa
-- que ainda nao tem setor". `tudo` ja tem perna propria, e `proprios` nao
-- deve ter nenhuma -- entao a perna pede o escopo `setor` EXPLICITAMENTE,
-- via `espacos_escopo_setor()` (Bloco A). As duas funcoes sao de CONJUNTO e
-- nao recebem coluna da linha: a forma continua nao correlacionada, como o
-- cabecalho do bloco D da 0024 exige (178 s medidos).
drop policy if exists transacoes_update on public.transacoes;
create policy transacoes_update on public.transacoes
  for update to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and (
      espaco_id in (select public.espacos_onde_posso('editar_alheio'::public.permissao_cargo))
      or ( criado_por = (select auth.uid())
           and espaco_id in (select public.espacos_onde_posso('editar_proprio'::public.permissao_cargo)) )
    )
    and (
      criado_por = (select auth.uid())
      or setor_id in (select public.meus_setores())
      or ( setor_id is null
           and espaco_id in (select public.espacos_sem_setor())
           and espaco_id in (select public.espacos_escopo_setor()) )
      or espaco_id in (select public.espacos_escopo_tudo())
    )
  )
  with check (
    espaco_id in (select public.espacos_meus())
    and (
      espaco_id in (select public.espacos_onde_posso('editar_alheio'::public.permissao_cargo))
      or ( criado_por = (select auth.uid())
           and espaco_id in (select public.espacos_onde_posso('editar_proprio'::public.permissao_cargo)) )
    )
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or setor_id is not distinct from (select public.meu_setor_no(espaco_id))
    )
  );

-- APAGAR: verbo proprio, MAIS o recorte -- e o recorte aqui nao e redundante.
-- 🔴 Medido na auditoria de 2026-08-20 (achado A4): `delete from transacoes`
-- SEM where e SEM returning nao le coluna nenhuma, entao a policy de SELECT
-- NAO recorta nada. Sem a segunda perna abaixo, quem tem o verbo apaga
-- exatamente o que nao pode enxergar.
-- E a 0024 exigia `dono OU autor da linha` (0024:322-331); manter so a perna
-- do dono ALARGARIA a permissao. As duas pernas ficam.
drop policy if exists transacoes_delete on public.transacoes;
create policy transacoes_delete on public.transacoes
  for delete to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and espaco_id in (select public.espacos_onde_posso('apagar_lancamento'::public.permissao_cargo))
    and (
      criado_por = (select auth.uid())
      or espaco_id in (select public.espacos_escopo_tudo())
    )
  );


-- === Bloco B2: autoria da transacao e IMUTAVEL apos criada ===================
-- 🔴 Achado da re-revisao de 2026-08-20 (mesma rodada do achado I1/critico do
-- `USING` do UPDATE, mas NAO causado por nenhuma correcao desta fase -- e o
-- desenho ORIGINAL da 0032, autoria minha): `transacoes_delete` (acima, perna
-- do A4) admite a linha quando `criado_por = auth.uid()` E VERDADE -- e quem
-- tem `editar_alheio` pode FABRICAR essa precondicao escrevendo em
-- `criado_por` antes:
--   update transacoes set criado_por = auth.uid() where descricao = 'alheia';
--   delete from transacoes where descricao = 'alheia';           -- agora passa
-- A medicao confirmou: delete direto = 0 linhas (a policy segura), roubo de
-- autoria = affected 1, delete seguinte = 1 linha (a linha some) -- identico
-- em tres commits (ef6a4b1, d053562, e4dddb3): nenhuma correcao desta fase
-- abriu isso. A licao para a proxima varredura de classe: nao basta
-- perguntar "existe forma cega deste verbo" -- tambem "outro verbo consegue
-- FABRICAR a precondicao que este verbo confere".
--
-- NAO CABE EM POLICY: `WITH CHECK` so enxerga a linha NOVA -- "criado_por nao
-- mudou" exige comparar com a OLD, que so um gatilho ve.
--
-- Levantar EXCECAO (nao restaurar em silencio) e deliberado: nenhum caminho
-- legitimo do app escreve em `criado_por` -- `AtualizarTransacao`
-- (app/src/types/common.ts, via `CamposGeradosEspaco`) exclui o campo do
-- PROPRIO TIPO (TypeScript recusa antes de chegar ao banco), e um
-- `grep -rn criado_por app/src` confirma que so o INSERT (via o default
-- `auth.uid()` da 0023) toca a coluna. Quem tentar mudar esta ERRADO, e
-- merece saber -- nao ter o erro escondido atras de um valor
-- silenciosamente ignorado.
--
-- Tambem fecha a promessa de `0031:64-65` ("os lancamentos dele permanecem
-- com autoria"): sem este gatilho, ela nao valia.
--
-- 🔴 A EXCECAO DA LINHA `not (...)`: SEM ELA, O APP PESSOAL NO AR PARA DE
-- 🔴 CONSEGUIR APAGAR CONTA. Medido na revisao de 2026-08-20 (4a rodada).
-- `criado_por` e `references auth.users (id) ON DELETE SET NULL` (0023:42), e
-- a 0023:11-13 registra a decisao: "a pessoa apagar a propria conta ... nao
-- pode apagar o historico do espaco". Acontece que a ACAO REFERENCIAL do SET
-- NULL E um `update transacoes set criado_por = null` -- que dispara este
-- gatilho. Sem a excecao, `delete from auth.users` estourava 42501 para TODA
-- pessoa que ja tivesse lancado alguma coisa (medido: dono com 2 lancamentos,
-- funcionario que lancou, e o usuario do app pessoal -- so quem nunca lancou
-- passava). A garantia da 0023 nao ficava enfraquecida: ficava INVERTIDA, de
-- "apaga a pessoa, guarda o historico" para "nao da para apagar a pessoa" --
-- pelo `auth.admin.deleteUser`, pelo botao Delete user do painel do Supabase,
-- e por qualquer fluxo de encerramento de conta/LGPD.
--
-- O DISCRIMINADOR e `pg_trigger_depth()`, MEDIDO: 1 no UPDATE que veio do
-- usuario, 2 no que veio da integridade referencial (o gatilho interno do
-- SET NULL ja e o nivel 1, e o UPDATE que ele emite aninha o nosso no 2).
-- `current_user` NAO discrimina -- e `postgres` nos dois, porque esta funcao
-- e `security definer`.
--
-- Por que as DUAS condicoes, e nao so uma:
--  (a) so `pg_trigger_depth() > 1` (deixar passar qualquer escrita aninhada)
--    abriria de novo, para o proximo gatilho que alguem escrever nesta
--    tabela, exatamente a classe que este gatilho existe para fechar
--    ("outro verbo consegue FABRICAR a precondicao que este verbo confere");
--  (b) so `new.criado_por is null` (deixar passar toda transicao para nulo)
--    deixaria o usuario APAGAR autoria de proposito -- `update transacoes set
--    criado_por = null` -- destruindo em silencio o registro que `0031:64-65`
--    promete que sobrevive ao desligamento. Nao e escalada de DELETE
--    (`criado_por = auth.uid()` e falso quando nulo), mas e perda de dado.
-- Conjugadas, a excecao tem a forma EXATA da unica acao referencial declarada
-- na FK -- e nenhuma outra. Toda forma vinda do usuario (com `where`, cega,
-- ou por CTE) continua levantando 42501.
create or replace function public.autoria_e_imutavel()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.criado_por is distinct from old.criado_por
     and not (new.criado_por is null and pg_catalog.pg_trigger_depth() > 1) then
    raise exception 'a autoria de um lancamento nao muda'
      using errcode = '42501';
  end if;
  return new;
end $$;

comment on function public.autoria_e_imutavel() is
  'BEFORE UPDATE em transacoes: recusa qualquer troca de criado_por vinda do '
  'usuario. Fecha a fabricacao de precondicao para transacoes_delete (achado '
  'da re-revisao de 2026-08-20) -- sem isso, quem tem editar_alheio rouba a '
  'autoria de uma linha alheia e depois a apaga pela perna do A4. A UNICA '
  'excecao e a acao referencial da FK criado_por -> auth.users (ON DELETE SET '
  'NULL): transicao para NULO vinda de gatilho aninhado (pg_trigger_depth > '
  '1). Sem ela, apagar um usuario que ja lancou levantava 42501 e a garantia '
  'da 0023 ficava invertida.';

drop trigger if exists trg_autoria_imutavel on public.transacoes;
create trigger trg_autoria_imutavel
  before update on public.transacoes
  for each row execute function public.autoria_e_imutavel();


-- === Bloco C: a conta nao e apagavel por qualquer um =========================
-- Ver o cabecalho (achado A1). Esta e a unica policy FORA de `transacoes` que
-- a 0032 toca, e o motivo e o cascade -- nao a visibilidade.
drop policy if exists contas_delete on public.contas;
create policy contas_delete on public.contas
  for delete to authenticated
  using (espaco_id in (select public.espacos_meus_como_dono()));


-- === Bloco D: medicao do ensaio a seco ========================================
-- Padrao do Bloco E da 0031 (`raise notice`, so MEDE e REPORTA -- nenhuma
-- linha muda aqui). Conta quantos membros ATIVOS, NAO-DONO, estao sem
-- `cargo_id` -- exatamente os que esta migration deixa MUDOS: sem cargo, o
-- `left join` das tres funcoes de conjunto casa `c.permissoes`/`c.escopo`
-- NULOS, e `p_permissao = any(null)` e `null = 'tudo'::escopo_cargo` sao
-- `null`, nao `true` -- ou seja, nenhum verbo e nenhuma visibilidade alem do
-- proprio setor nulo estrutural/propria autoria.
do $$
declare
  v_n int;
begin
  select count(*) into v_n
    from public.espaco_membros m
   where m.ativo
     and m.papel <> 'dono'::public.papel_espaco
     and m.cargo_id is null;

  raise notice '0032: % membro(s) ativo(s) nao-dono sem cargo_id -- ficam MUDOS ate receberem um cargo', v_n;
end $$;
