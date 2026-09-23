-- 0071_ver_por_modulo.sql
-- ============================================================================
-- A REGUA: sem o verbo de leitura do modulo, o cargo NAO ve a aba, NAO abre a
-- rota e NAO recebe a linha do banco.
--
-- Microprocessos: 3.1 (matriz de alcadas), 3.5 (controle de acessos), 14.2
-- (cadastro e cargo). Spec:
-- docs/superpowers/specs/2026-09-22-hierarquia-ver-por-modulo-design.md
--
-- ESTE ARQUIVO E UMA TRANSACAO SO, e a ORDEM INTERNA IMPORTA:
--   BLOCO A  policies de pedidos/contratos/oportunidades + coluna criado_por
--   BLOCO B  policies de faturas/chamados/orcamentos/metas
--   BLOCO C  policies de contas/fornecedores/clientes + as duas views
--   BLOCO D  as sete RPCs republicadas
--   BLOCO E  CONCESSAO EM MASSA  -- antes do gatilho, SEMPRE
--   BLOCO F  GATILHO DE COERENCIA
--   BLOCO G  ASSERCOES -- o ultimo executavel
--
-- POR QUE A CONCESSAO VEM ANTES DO GATILHO: o gatilho e
-- `before insert or update of permissoes` em `cargos`, e a concessao e um
-- `update public.cargos`. Na ordem inversa o gatilho dispararia sobre cada
-- cargo LEGADO no meio do backfill -- e um cargo legado com `faturar` e sem
-- `ver_faturamento` abortaria a migration inteira com 22023.
--
-- O PREDICADO QUE SE REPETE (copiado do canonico `transacoes_select`,
-- 0032:285-296, com a perna do verbo acrescentada):
--
--   espaco_id in (select public.espacos_meus())
--   and espaco_id in (select public.espacos_onde_posso('<ver>'))
--   and ( espaco_id in (select public.espacos_escopo_tudo())
--         or setor_id in (select public.meus_setores())
--         or (setor_id is null and espaco_id in (select public.espacos_sem_setor()))
--         or criado_por = (select auth.uid()) )
--
-- `espacos_onde_posso` (0032:95-110) JA INCLUI O DONO (`m.papel = 'dono'`):
-- nenhuma perna extra de dono e necessaria, e acrescentar uma seria uma segunda
-- escrita da mesma regra.
--
-- A FORMA `in (select funcao())` E DELIBERADA, nao estilo: ela vira InitPlan e
-- e avaliada UMA VEZ por consulta. Funcao chamada por LINHA nao (divida 151).
--
-- O MARCADOR DESTA MIGRATION E `-- 0071 ` (UM espaco), na primeira linha do
-- corpo de toda funcao republicada. O projeto usa `--  ` (dois espacos) como
-- estilo de comentario de bloco; o marcador NAO e comentario decorativo.
--
-- ESTE ARQUIVO E ASCII PURO. Acento vai em escape Unicode (U&'...\00E7...').
-- ============================================================================

begin;

-- === BLOCO A -- VENDAS, CONTRATOS E COMERCIAL ===============================

--  A COLUNA QUE FALTAVA. `oportunidades` e transversal (sem setor_id, 0052:135)
-- e `responsavel_id` e metadado de negocio que 0052:137 proibe de entrar em
-- policy. Sem `criado_por`, o escopo `proprios` ficaria sem perna nenhuma e
-- veria zero linhas SEMPRE -- recorte por acidente, nao por desenho.
--  NULAVEL, com `default auth.uid()`: molde literal de `pedidos.criado_por`
-- (0054:160) e `contratos.criado_por` (0057:216). `not null` quebraria
-- `auth.admin.deleteUser`.
alter table public.oportunidades
  add column if not exists criado_por uuid default auth.uid();

comment on column public.oportunidades.criado_por is
  'Quem cadastrou a oportunidade. Nasce na 0071 para dar perna de escopo `proprios` a uma tabela transversal. Backfill = responsavel_id. NULLABLE, como pedidos.criado_por (0054:160).';

--  BACKFILL: quem respondia pela oportunidade passa a ser o autor dela. E a
-- unica informacao de pessoa que a linha antiga carrega; inventar o dono do
-- espaco como autor faria todo funcionario de escopo `proprios` perder o funil
-- que ele mesmo tocava.
update public.oportunidades
   set criado_por = responsavel_id
 where criado_por is null
   and responsavel_id is not null;

--  PEDIDOS (5.1). A 0054 deixou o SELECT sem recorte nenhum alem do espaco
-- (0054:906-908) -- o setor so aparecia no WITH CHECK (:928-931). Aqui ele
-- passa a valer tambem na leitura.
drop policy if exists pedidos_select on public.pedidos;
create policy pedidos_select on public.pedidos
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and espaco_id in (select public.espacos_onde_posso('ver_vendas'::public.permissao_cargo))
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or setor_id in (select public.meus_setores())
      or (setor_id is null and espaco_id in (select public.espacos_sem_setor()))
      or criado_por = (select auth.uid())
    )
  );

--  `pedido_itens` e `pedido_parcelas` NAO SAO TOCADAS. Elas ja delegam ao pai
-- por `exists` (0054:982-991 e :1053-1062), e a policy da tabela referenciada E
-- APLICADA dentro do exists (0060:619). Repetir o verbo nelas seria uma segunda
-- escrita da mesma regra, e e assim que duas regras divergem.

--  CONTRATOS (6.1) -- A DIVIDA 157 FECHA AQUI. O proprio SQL da 0057 registrou
-- a consequencia por escrito: "um funcionario de escopo `setor` VE TODOS OS
-- CONTRATOS DA EMPRESA, com valores" (0057:1184-1186).
drop policy if exists contratos_select on public.contratos;
create policy contratos_select on public.contratos
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and espaco_id in (select public.espacos_onde_posso('ver_contratos'::public.permissao_cargo))
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or setor_id in (select public.meus_setores())
      or (setor_id is null and espaco_id in (select public.espacos_sem_setor()))
      or criado_por = (select auth.uid())
    )
  );

--  AS TRES FILHAS DE CONTRATO PASSAM A DELEGAR. Hoje elas sao PLANAS
-- (`espaco_id in (select espacos_meus())`, 0057:1258-1261 e 0058:853-861) --
-- por isso precisam ser reescritas: sem a delegacao, o plano de cobranca de
-- todo contrato da empresa continuaria a vista para quem perdeu o contrato.
--  Nenhuma delas repete o verbo: quem alcanca o pai alcanca a filha, e a regra
-- fica num lugar so.
--  ATENCAO: `contratos_select` NAO nomeia nenhuma das tres -- sem ciclo (42P17).
drop policy if exists contrato_aditivos_select on public.contrato_aditivos;
create policy contrato_aditivos_select on public.contrato_aditivos
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and exists (select 1 from public.contratos c
                 where c.espaco_id = contrato_aditivos.espaco_id
                   and c.id        = contrato_aditivos.contrato_id)
  );

drop policy if exists contrato_cobrancas_select on public.contrato_cobrancas;
create policy contrato_cobrancas_select on public.contrato_cobrancas
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and exists (select 1 from public.contratos c
                 where c.espaco_id = contrato_cobrancas.espaco_id
                   and c.id        = contrato_cobrancas.contrato_id)
  );

drop policy if exists contrato_assinaturas_select on public.contrato_assinaturas;
create policy contrato_assinaturas_select on public.contrato_assinaturas
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and exists (select 1 from public.contratos c
                 where c.espaco_id = contrato_assinaturas.espaco_id
                   and c.id        = contrato_assinaturas.contrato_id)
  );

--  OPORTUNIDADES (4.2). Sem setor: as pernas sao escopo `tudo`, o NULO
-- ESTRUTURAL e a autoria. Um cargo de escopo `setor` NAO alcanca oportunidade
-- de terceiro numa empresa que ja tem setores -- e o mesmo efeito que
-- `proprios`, e e a verdade do modelo: a tabela nao tem setor para recortar. A
-- spec 9 registra "escopo em cadastros" como divida futura.
--  A PERNA DO NULO ESTRUTURAL, ADAPTADA. No canonico ela e
-- `setor_id is null and espaco_id in (select espacos_sem_setor())`; aqui a
-- tabela NAO TEM `setor_id`, entao a metade que sobra e a que carrega o
-- sentido: numa empresa que ainda nao criou setor nenhum (o caso 3 de
-- 0032:163-177) a linha continua visivel a todo mundo do espaco. Sem esta
-- perna, `oportunidades` seria a UNICA das tres familias a fazer o historico
-- pre-setor sumir.
drop policy if exists oportunidades_select on public.oportunidades;
create policy oportunidades_select on public.oportunidades
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and espaco_id in (select public.espacos_onde_posso('ver_comercial'::public.permissao_cargo))
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or espaco_id in (select public.espacos_sem_setor())
      or criado_por = (select auth.uid())
      or responsavel_id = (select auth.uid())
    )
  );

-- === BLOCO G (PARCIAL -- Task 3) ===========================================
-- ELE AFERE SO O QUE EXISTE NESTA PASSADA, e isso e regra do repo
-- (docs/HARNESS.md:175-191): a migration roda como UMA transacao, e uma
-- assercao que falha da `raise exception` -> ROLLBACK DE TUDO. Nenhuma tabela
-- fica criada, o helper que monta o banco de teste estoura, e TODOS os casos
-- ficam vermelhos pelo mesmo motivo -- apagando o sinal que esta passada existe
-- para colher. "O bloco vai reclamar nesta passada" NAO e instrucao aceitavel.
--
-- A TASK 4 SUBSTITUI ESTE BLOCO PELO DELA (que repete estas assercoes e
-- acrescenta as do BLOCO B). E a UNICA excecao a regra "nenhuma tarefa reescreve
-- bloco de tarefa anterior": o bloco parcial e andaime, nao entrega. A Task 7
-- substitui o ultimo parcial pelo BLOCO G completo.
--
--  NAO HA `raise` FORA DESTE BLOCO em nenhuma das Tasks 3-6 -- nenhuma funcao
-- nova e chamada aqui, e o gatilho so nasce na Task 7.
do $$
declare
  v_n integer;
begin
  -- A1. As SEIS policies do BLOCO A existem, CADA UMA NA SUA TABELA.
  --  O par (tabela, policy) e nao so o nome: nome de policy e unico por TABELA,
  -- nao por schema. Contando so por nome, uma policy homonima numa tabela
  -- qualquer entraria na conta e poderia mascarar a AUSENCIA de uma destas.
  select count(*) into v_n from pg_policies p
   where p.schemaname = 'public'
     and (p.tablename, p.policyname) in (
           ('pedidos',               'pedidos_select'),
           ('contratos',             'contratos_select'),
           ('oportunidades',         'oportunidades_select'),
           ('contrato_aditivos',     'contrato_aditivos_select'),
           ('contrato_cobrancas',    'contrato_cobrancas_select'),
           ('contrato_assinaturas',  'contrato_assinaturas_select'));
  if v_n <> 6 then
    raise exception '0071 A1: esperava 6 policies no BLOCO A, achei %', v_n;
  end if;

  -- A2. As tres que cobram verbo cobram O verbo certo.
  select count(*) into v_n from pg_policies p
   where p.schemaname = 'public'
     and ( (p.policyname = 'pedidos_select'       and p.qual like '%ver_vendas%')
        or (p.policyname = 'contratos_select'     and p.qual like '%ver_contratos%')
        or (p.policyname = 'oportunidades_select' and p.qual like '%ver_comercial%') );
  if v_n <> 3 then
    raise exception '0071 A2: esperava 3 policies cobrando o verbo, achei %', v_n;
  end if;

  -- A3. As TRES filhas de contrato delegam ao pai (hoje elas sao planas).
  --  REGEX, E NAO `like` COM O PREFIXO DE SCHEMA: `pg_get_expr` descompila o
  -- predicado SEM o prefixo de schema quando `public` esta no `search_path`,
  -- entao o `like` com prefixo acha ZERO, o `raise` dispara e a 0071 INTEIRA
  -- rola de volta. `\M` e a fronteira de fim de palavra: casa `contratos` e
  -- `public.contratos`, e nao casa `contratos_lixo`.
  select count(*) into v_n from pg_policies p
   where p.schemaname = 'public'
     and p.policyname in ('contrato_aditivos_select','contrato_cobrancas_select',
                          'contrato_assinaturas_select')
     and p.qual ~* '(public\.)?contratos\M';
  if v_n <> 3 then
    raise exception '0071 A3: esperava 3 filhas de contrato delegando, achei %', v_n;
  end if;

  -- A4. A coluna `criado_por` existe e o backfill COPIOU `responsavel_id`.
  --  `is distinct from`, e nao `is null`: aferir so a ausencia deixaria passar
  -- um `criado_por` preenchido com OUTRA pessoa. E o caso concreto nao e
  -- hipotetico -- o default da coluna e `auth.uid()`, entao uma 0071 aplicada
  -- sob um JWT (e nao pelo papel de migration) escreveria o APLICADOR em toda
  -- linha nova, e a versao fraca desta assercao ficaria verde com o dado errado.
  -- `is distinct from` tambem trata o nulo sem perna extra (doutrina do nulo).
  select count(*) into v_n from public.oportunidades
   where responsavel_id is not null
     and criado_por is distinct from responsavel_id;
  if v_n <> 0 then
    raise exception '0071 A4: % oportunidades com responsavel ficaram com criado_por diferente dele -- o backfill nao copiou', v_n;
  end if;
end $$;

commit;
