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

-- === BLOCO B -- FATURAMENTO, SUPORTE E ORCAMENTO ============================
--  AS CINCO JA RECORTAVAM POR ESCOPO. Elas nao ganham predicado novo: so a
-- perna do verbo, entre o `espacos_meus()` e o parentese de escopo. Todo o
-- resto e o texto VIVO (0060:2022-2066, 0064:4807-4816, 0037:206-216 e
-- 0038:149-159), copiado letra por letra.

--  FATURAS (10.1). As quatro pernas de escopo sao as de 0060:2023-2040.
-- `faturas` NAO tem setor_id: o setor mora nos itens (N5, 0060:105-107), e por
-- isso a perna de setor pergunta "esta fatura tem ALGUM item no meu setor?" e a
-- do nulo estrutural e a negacao dela.
drop policy if exists faturas_select on public.faturas;
create policy faturas_select on public.faturas
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and espaco_id in (select public.espacos_onde_posso('ver_faturamento'::public.permissao_cargo))
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or emitida_por = (select auth.uid())
      or exists (select 1 from public.fatura_itens i
                  where i.espaco_id = faturas.espaco_id
                    and i.fatura_id = faturas.id
                    and i.setor_id in (select public.meus_setores()))
      or ( espaco_id in (select public.espacos_sem_setor())
           and not exists (select 1 from public.fatura_itens i
                            where i.espaco_id = faturas.espaco_id
                              and i.fatura_id = faturas.id
                              and i.setor_id is not null) )
    )
  );

--  A QUARTA PERNA CONTINUA SENDO A FUNCAO `public.fatura_emitida_por_mim`,
-- e NAO um `exists`: qualquer referencia a `public.faturas` DENTRO desta policy
-- fecha o ciclo faturas <-> fatura_itens e derruba TODA leitura das duas com
-- 42P17, EM RUNTIME, sem que nenhum `create policy` reclame (0060:2043-2050).
-- NAO "simplifique" isto. A assercao B2 do BLOCO G abaixo le este predicado.
drop policy if exists fatura_itens_select on public.fatura_itens;
create policy fatura_itens_select on public.fatura_itens
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and espaco_id in (select public.espacos_onde_posso('ver_faturamento'::public.permissao_cargo))
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or setor_id in (select public.meus_setores())
      or (setor_id is null and espaco_id in (select public.espacos_sem_setor()))
      or public.fatura_emitida_por_mim(fatura_itens.espaco_id, fatura_itens.fatura_id)
    )
  );

--  `fatura_creditos` NAO E TOCADA: ela delega a fatura por `exists`
-- (0060:2069-2076), e a policy da tabela referenciada E APLICADA dentro do
-- exists. Quem enxerga a fatura enxerga os creditos dela; repetir o verbo la
-- seria uma segunda escrita da mesma regra, e e assim que duas regras divergem.

--  CHAMADOS (8.2). As quatro pernas sao as de 0064:4808-4816. A tabela e
-- SELADA (0064:4921 revoga insert/update/delete de `authenticated`; so RPC
-- escreve) -- isto aqui e SELECT e so.
--  `chamados.setor_id` e NOT NULL (0064:456): esta familia NAO tem a perna do
-- nulo estrutural, e nao e omissao -- nao existe chamado sem setor para ela
-- alcancar.
drop policy if exists chamados_select on public.chamados;
create policy chamados_select on public.chamados
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and espaco_id in (select public.espacos_onde_posso('ver_suporte'::public.permissao_cargo))
    and ( espaco_id in (select public.espacos_escopo_tudo())
          or setor_id in (select public.meus_setores())
          or responsavel_id = (select auth.uid())
          or criado_por = (select auth.uid()) )
  );

--  `chamado_interacoes` NAO E TOCADA: ela sobe pelo chamado (0064:4823-4828),
-- e `chamados_select` nao nomeia interacoes -- sem ciclo (42P17).

--  ORCAMENTOS (2.6) e METAS (1.2). As tres pernas sao as de 0037:207-216 e
-- 0038:150-159.
--  MEDIDO em 22/09: as "metas de receita" da EMPRESA vivem em `orcamentos`
-- (OrcamentoPage renderiza `OrcadoXRealizado lado="receita"`, que le
-- `useOrcamentos`). A tabela `metas` e do app PESSOAL -- na Empresa so o
-- Consultor a le, por dentro de `useInsightProativo`
-- (app/src/features/consultor/useInsightProativo.ts:69-70). Ela recebe o mesmo
-- verbo por ser a mesma familia de planejamento; a consequencia MEDIDA e que um
-- cargo com `usar_consultor` e sem `ver_orcamento` passa a receber o insight
-- calculado sem metas e sem orcamento -- texto mais pobre, nunca numero errado
-- (a funcao ja lida com listas vazias). No Pessoal nada muda, porque la a pessoa
-- e DONA do proprio espaco e `espacos_onde_posso` inclui o dono.
drop policy if exists orcamentos_select on public.orcamentos;
create policy orcamentos_select on public.orcamentos
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and espaco_id in (select public.espacos_onde_posso('ver_orcamento'::public.permissao_cargo))
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or setor_id in (select public.meus_setores())
      or (setor_id is null and espaco_id in (select public.espacos_sem_setor()))
    )
  );

drop policy if exists metas_select on public.metas;
create policy metas_select on public.metas
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and espaco_id in (select public.espacos_onde_posso('ver_orcamento'::public.permissao_cargo))
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or setor_id in (select public.meus_setores())
      or (setor_id is null and espaco_id in (select public.espacos_sem_setor()))
    )
  );

--  `aportes` NAO E TOCADA: ela delega a meta por `exists` (0040:93-99).

-- === BLOCO C -- OS CADASTROS E AS DUAS VIEWS DE ESCOLHA (D6) ================
--  D6 POR EXTENSO: o cadastro fica atras do verbo do MODULO DONO
-- (`contas`/`fornecedores` -> `ver_contas`; `clientes` -> `ver_comercial`), e os
-- outros modulos leem uma VIEW RESTRITA DE IDENTIFICACAO, liberada pelo verbo de
-- QUEM CONSOME. O conselho de 22/09 recusou a opcao A (cadastro visivel a todo
-- membro, com a tela escondendo) porque ela repetiria a divida 157 em mais tres
-- tabelas -- quem barra e o RLS, e nao a tela.
--
--  NENHUMA DAS QUATRO TABELAS DESTE BLOCO TEM `setor_id` NEM COLUNA DE AUTOR
-- (`contas` 0003:30-43 + 0024, `fornecedores` 0068:1150-1176, `clientes`
-- 0052:135, `conciliacoes` 0068). Logo NAO ha aqui o parentese de escopo nem a
-- perna do NULO ESTRUTURAL que os BLOCOS A e B escrevem: nao existe
-- `setor_id is null` para `espacos_sem_setor()` decidir. So o verbo. A spec 9
-- registra "escopo em cadastros" como divida futura -- inventar um recorte sem
-- coluna seria fingir um controle que o modelo nao sustenta.

--  CONTAS (12.1). O texto vivo e `contas_select` da 0024:266-268, que era so
-- `espaco_id in (select public.espacos_meus())`.
drop policy if exists contas_select on public.contas;
create policy contas_select on public.contas
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and espaco_id in (select public.espacos_onde_posso('ver_contas'::public.permissao_cargo))
  );

--  `conciliacoes` NAO E TOCADA: ela delega a `contas` por `exists`
-- (0068:138-145), e a policy da tabela referenciada E APLICADA dentro do exists
-- (0060:619). Repetir o verbo la seria uma segunda escrita da mesma regra, e e
-- assim que duas regras divergem. A assercao C5 abaixo guarda essa ausencia.

--  FORNECEDORES (12.3). Espelha `contas`: cadastro sem setor, atras do verbo do
-- modulo dono (o texto vivo e 0068:1176-1178). Nenhuma tela de outro modulo o
-- consome hoje (grep de 22/09) -- por isso ele NAO ganha view de escolha. No dia
-- em que ganhar, a view nasce no molde das duas abaixo.
drop policy if exists fornecedores_select on public.fornecedores;
create policy fornecedores_select on public.fornecedores
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and espaco_id in (select public.espacos_onde_posso('ver_contas'::public.permissao_cargo))
  );

--  CLIENTES (4.1). `clientes` e transversal (0052:135): sem setor, sem autor. O
-- Vhsys tem "Somente deste usuario" para Clientes -- candidato de fase futura,
-- registrado na spec 9.
drop policy if exists clientes_select on public.clientes;
create policy clientes_select on public.clientes
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and espaco_id in (select public.espacos_onde_posso('ver_comercial'::public.permissao_cargo))
  );

--  AS DUAS VIEWS DE ESCOLHA (D6).
--
--  ATENCAO -- ELAS NAO SAO `security_invoker`, E ISSO E O PONTO INTEIRO. View
-- comum, dona `postgres`, le a tabela com o privilegio do DONO -- e dono de
-- tabela BYPASSA RLS (nenhuma tabela deste repo tem `force row level security`).
-- Com `security_invoker = true` a view herdaria `contas_select` e devolveria
-- ZERO linhas exatamente para quem ela existe para atender.
--  E o OPOSTO de `titulos_em_aberto` (0068:1818-1836) e `chamados_com_sla`
-- (0064:1799), que sao `security_invoker` de proposito. As duas doutrinas
-- convivem porque o objetivo e outro: aquelas sao janelas sobre a MESMA linha;
-- estas sao RECORTE DE COLUNA, que a RLS nao sabe fazer (RLS e por LINHA).
--
--  O `where` PROPRIO E O PORTAO, e ele tem duas partes: (a) ser membro do
-- espaco, e (b) ter ALGUM verbo que consome aquele cadastro. A forma
-- `in (select f() union select f() ...)` e InitPlan -- avaliada uma vez por
-- consulta, nao por linha (divida 151).
--
--  COLUNAS: so identificacao (mais a MARCA DE COMPLETUDE de cliente). NENHUM
-- valor, saldo, limite, documento ou contato. `saldo_inicial`,
-- `incluir_no_saldo_geral`, `dia_fechamento` e `dia_vencimento` ficam FORA.
--
--  O VERBO DO MODULO DONO ENTRA NA UNIAO DE CADA VIEW (`ver_contas` na de
-- contas, `ver_comercial` na de clientes). Sem ele, quem e dono do modulo --
-- justamente quem mais mexe no cadastro -- dependeria de ter por acaso um verbo
-- consumidor de terceiros para ler a propria lista reduzida. A view e um
-- RECORTE do que ele ja pode ver inteiro: ela nunca abre nada para ele.
--
--  `faturar` e `atender_chamados` estao nas listas embora o gatilho de
-- coerencia (Task 7) ja garanta que quem os tem tambem tem `ver_faturamento` /
-- `ver_suporte`. A redundancia e DELIBERADA: e ela que mantem a view correta se
-- um dia a coerencia for afrouxada para esses dois. Ela NAO abre nada hoje.
--
--  ATENCAO -- `security_barrier = true` NAO E ENFEITE, E MEDIDO. Sem ele o
-- planejador pode empurrar um predicado BARATO do usuario para DENTRO da view,
-- antes do `where` dela, e uma funcao com efeito observavel vira ORACULO sobre
-- linha de outra empresa. Medido em 23/09, como membro da empresa A:
--
--   select nome from public.contas_para_escolha
--    where 1 / (case when nome = 'SECRET' then 0 else 1 end) = 1;
--
-- devolveu `division by zero` PORQUE existia uma conta chamada 'SECRET' na
-- empresa B -- ou seja, o erro confirmou a EXISTENCIA e o CONTEUDO de uma linha
-- que a view existe para esconder. Com a barreira ligada a mesma consulta
-- devolve so as linhas de A. `security_barrier` e o oposto de
-- `security_invoker`: a barreira TRANCA a ordem de avaliacao, o invoker trocaria
-- o dono do privilegio -- e e o dono que faz esta view funcionar.
create or replace view public.contas_para_escolha
with (security_barrier = true) as
select c.id,
       c.espaco_id,
       c.nome,
       c.tipo,
       c.arquivada
  from public.contas c
 where c.espaco_id in (select public.espacos_meus())
   and c.espaco_id in (
         select public.espacos_onde_posso('lancar'::public.permissao_cargo)
          union
         select public.espacos_onde_posso('ver_contas'::public.permissao_cargo)
          union
         select public.espacos_onde_posso('baixar_titulo'::public.permissao_cargo)
          union
         select public.espacos_onde_posso('conciliar_banco'::public.permissao_cargo)
          union
         select public.espacos_onde_posso('ver_vendas'::public.permissao_cargo)
          union
         select public.espacos_onde_posso('ver_contratos'::public.permissao_cargo)
          union
         select public.espacos_onde_posso('ver_faturamento'::public.permissao_cargo)
          union
         select public.espacos_onde_posso('faturar'::public.permissao_cargo)
       );

comment on view public.contas_para_escolha is
  U&'Lista de ESCOLHA de contas: id, nome, tipo e arquivada, e mais nada. Existe porque quem lan\00E7a, fatura ou registra pedido precisa APONTAR a conta sem enxergar saldo, limite ou ciclo do cart\00E3o (D6 da spec de 22/09). NAO e `security_invoker` de prop\00F3sito: o `where` pr\00F3prio e o port\00E3o.';

--  `tem_documento` E COLUNA REAL de `public.clientes` (0055:738), mantida pelo
-- gatilho `trg_cliente_documento_marca` (0055:751-762) e NAO escrivel por
-- `authenticated` (0055:769-782). Ela vai DIRETO, sem `exists` sobre
-- `cliente_documentos`: e a mesma origem que o tipo `Cliente` do cliente ja le
-- hoje (`lib/services/clientes.ts:56,98`), e e dela que FaturamentoPage.tsx:546
-- e FichaDoContrato.tsx:197 alimentam o aviso "Cliente sem documento" do
-- `QuadroDeTributos`. E COMPLETUDE, nao o numero -- o CPF/CNPJ mora em
-- `public.cliente_documentos` (0055:653-663), lido so por escopo `tudo`, e a
-- view NAO o toca: a divida 78 nao reabre.
--  `security_barrier = true` pelo mesmo motivo medido da irma acima.
create or replace view public.clientes_para_escolha
with (security_barrier = true) as
select c.id,
       c.espaco_id,
       c.nome,
       c.tem_documento
  from public.clientes c
 where c.espaco_id in (select public.espacos_meus())
   and c.espaco_id in (
         select public.espacos_onde_posso('ver_comercial'::public.permissao_cargo)
          union
         select public.espacos_onde_posso('ver_vendas'::public.permissao_cargo)
          union
         select public.espacos_onde_posso('ver_contratos'::public.permissao_cargo)
          union
         select public.espacos_onde_posso('ver_faturamento'::public.permissao_cargo)
          union
         select public.espacos_onde_posso('ver_suporte'::public.permissao_cargo)
          union
         select public.espacos_onde_posso('atender_chamados'::public.permissao_cargo)
          union
         select public.espacos_onde_posso('gerir_clientes'::public.permissao_cargo)
       );

comment on view public.clientes_para_escolha is
  U&'Lista de ESCOLHA de clientes: id, nome e a marca `tem_documento`, e mais nada. O DOCUMENTO NAO entra -- ele mora em `cliente_documentos` (0055), lido s\00F3 por escopo `tudo`; `tem_documento` e s\00F3 a marca de completude que o quadro de tributos l\00EA. NAO e `security_invoker` de prop\00F3sito (D6).';

--  GRANT FINO SEMPRE DEPOIS DO MARTELO. O `alter default privileges` da 0016
-- (0016:95-96) ainda concede `select` em objeto novo a `authenticated` -- o
-- revoke da 0055:98-99 tirou dali so `insert, update, delete`. Logo view nova
-- NASCE legivel por qualquer `authenticated`, e o `revoke` abaixo e cinto sobre
-- suspensorio; o `grant` e a porta declarada.
revoke all on public.contas_para_escolha    from public, anon;
revoke all on public.clientes_para_escolha  from public, anon;
grant select on public.contas_para_escolha   to authenticated;
grant select on public.clientes_para_escolha to authenticated;

--  E SO `select`. AS DUAS SAO AUTO-ATUALIZAVEIS: view simples sobre UMA tabela,
-- com colunas que sao referencia direta, aceita `insert`/`update`/`delete` e
-- escreve na tabela de baixo POR TABELA INTERPOSTA. Como a view roda com o
-- privilegio do DONO, uma escrita por aqui passaria POR CIMA de `contas_update`
-- e `clientes_update` -- e, em `clientes`, por cima do grant de COLUNA da
-- 0055:769-782 que mantem `tem_documento` fora do alcance de `authenticated`.
-- Molde literal de `titulos_em_aberto` (0068:1875). A assercao C3 abaixo le os
-- tres verbos.
revoke insert, update, delete on public.contas_para_escolha    from authenticated, anon, public;
revoke insert, update, delete on public.clientes_para_escolha  from authenticated, anon, public;

-- === BLOCO G (PARCIAL -- Task 5) ===========================================
-- ELE AFERE SO O QUE EXISTE NESTA PASSADA (BLOCOS A, B e C), e isso e regra do
-- repo (docs/HARNESS.md:175-191): a migration roda como UMA transacao, e uma
-- assercao que falha da `raise exception` -> ROLLBACK DE TUDO. Nenhuma tabela
-- fica criada, o helper que monta o banco de teste estoura, e TODOS os casos
-- ficam vermelhos pelo mesmo motivo -- apagando o sinal que esta passada existe
-- para colher. "O bloco vai reclamar nesta passada" NAO e instrucao aceitavel.
--
-- A TASK 6 SUBSTITUI ESTE BLOCO PELO DELA. E a UNICA excecao a regra "nenhuma
-- tarefa reescreve bloco de tarefa anterior": o bloco parcial e andaime, nao
-- entrega. A Task 7 substitui o ultimo parcial pelo BLOCO G completo.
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

  -- B1. As CINCO policies do BLOCO B existem, CADA UMA NA SUA TABELA, e cobram
  -- O verbo certo. O par (tabela, policy) pelo mesmo motivo de A1: nome de
  -- policy e unico por TABELA, nao por schema.
  select count(*) into v_n from pg_policies p
   where p.schemaname = 'public'
     and ( ((p.tablename, p.policyname) = ('faturas',      'faturas_select')
            and p.qual like '%ver_faturamento%')
        or ((p.tablename, p.policyname) = ('fatura_itens', 'fatura_itens_select')
            and p.qual like '%ver_faturamento%')
        or ((p.tablename, p.policyname) = ('chamados',     'chamados_select')
            and p.qual like '%ver_suporte%')
        or ((p.tablename, p.policyname) = ('orcamentos',   'orcamentos_select')
            and p.qual like '%ver_orcamento%')
        or ((p.tablename, p.policyname) = ('metas',        'metas_select')
            and p.qual like '%ver_orcamento%') );
  if v_n <> 5 then
    raise exception '0071 B1: esperava 5 policies do BLOCO B cobrando o verbo, achei %', v_n;
  end if;

  -- B2. `fatura_itens_select` continua chamando `fatura_emitida_por_mim` e NAO
  -- nomeia `faturas` -- se alguem trocar a funcao por um `exists` sobre
  -- `public.faturas`, o ciclo faturas <-> fatura_itens volta e derruba as duas
  -- leituras com 42P17 EM RUNTIME, sem que nenhum `create policy` reclame
  -- (0060:2043-2050).
  --  REGEX E NAO `like` COM PREFIXO DE SCHEMA, pelo motivo de A3: `pg_get_expr`
  -- descompila sem o prefixo quando `public` esta no `search_path`. `\M` e a
  -- fronteira de fim de palavra: casa `faturas` e `public.faturas`, e NAO casa
  -- `fatura_itens` nem `fatura_emitida_por_mim`.
  select count(*) into v_n from pg_policies p
   where p.schemaname = 'public'
     and p.tablename = 'fatura_itens' and p.policyname = 'fatura_itens_select'
     and p.qual like '%fatura_emitida_por_mim%'
     and p.qual !~* '(public\.)?faturas\M';
  if v_n <> 1 then
    raise exception '0071 B2: fatura_itens_select nao chama mais fatura_emitida_por_mim, ou voltou a nomear faturas (ciclo 42P17)';
  end if;

  -- B3. AS TRES FILHAS QUE DELEGAM CONTINUAM SEM O VERBO. `fatura_creditos`,
  -- `chamado_interacoes` e `aportes` alcancam pelo pai; um verbo repetido nelas
  -- seria uma SEGUNDA escrita da mesma regra, e e assim que duas regras divergem.
  select count(*) into v_n from pg_policies p
   where p.schemaname = 'public'
     and (p.tablename, p.policyname) in (
           ('fatura_creditos',    'fatura_creditos_select'),
           ('chamado_interacoes', 'chamado_interacoes_select'),
           ('aportes',            'aportes_select'))
     and p.qual like '%espacos_onde_posso%';
  if v_n <> 0 then
    raise exception '0071 B3: % policies que delegam ao pai ganharam perna de verbo propria', v_n;
  end if;

  -- C1. As TRES policies de cadastro existem, CADA UMA NA SUA TABELA, e cobram
  -- o verbo do MODULO DONO. O par (tabela, policy) pelo motivo de A1: nome de
  -- policy e unico por TABELA, nao por schema.
  --  O PADRAO E A CHAMADA, E NAO O NOME DO VERBO SOLTO. Com `like '%ver_contas%'`
  -- um predicado que apenas MENCIONE o texto -- um comentario, um `or true` ao
  -- lado, uma coluna homonima -- passaria verde sem governar nada. O que se mede
  -- e `espacos_onde_posso('<verbo>'::`. MEDIDO em 23/09 no PGlite: `pg_get_expr`
  -- descompila SEM prefixo de schema na funcao E no cast --
  -- `espacos_onde_posso('ver_contas'::permissao_cargo)` --, entao o prefixo vai
  -- opcional (como em A3) e o padrao PARA no `::`, casando tanto
  -- `::permissao_cargo` quanto `::public.permissao_cargo`.
  select count(*) into v_n from pg_policies p
   where p.schemaname = 'public'
     and ( ((p.tablename, p.policyname) = ('contas',       'contas_select')
            and p.qual ~ '(public\.)?espacos_onde_posso\(''ver_contas''::')
        or ((p.tablename, p.policyname) = ('fornecedores', 'fornecedores_select')
            and p.qual ~ '(public\.)?espacos_onde_posso\(''ver_contas''::')
        or ((p.tablename, p.policyname) = ('clientes',     'clientes_select')
            and p.qual ~ '(public\.)?espacos_onde_posso\(''ver_comercial''::') );
  if v_n <> 3 then
    raise exception '0071 C1: esperava 3 policies de cadastro CHAMANDO espacos_onde_posso com o verbo do modulo dono, achei %', v_n;
  end if;

  -- C2. As duas views existem, NAO sao security_invoker, SAO security_barrier, e
  -- pertencem AO MESMO DONO da tabela de baixo.
  --  `security_invoker` ligado faria a view herdar `contas_select`/
  -- `clientes_select` e devolver ZERO linhas justamente para quem ela existe
  -- para atender, SEM erro nenhum.
  --  `security_barrier` DESLIGADO deixa o planejador empurrar predicado barato
  -- do usuario para dentro da view: MEDIDO em 23/09, `1/(case when nome='SECRET'
  -- then 0 else 1 end)` vazou por `division by zero` a existencia de uma conta
  -- de OUTRA empresa. As duas opcoes sao independentes e as duas sao aferidas.
  --  O DONO: a view roda com o privilegio de QUEM A CRIOU, e e disso que ela
  -- vive (dono de tabela bypassa RLS). Aplicada por um papel que NAO e dono de
  -- `contas`/`clientes`, ela devolveria zero linha em producao enquanto o PGlite
  -- -- onde tudo nasce do mesmo superusuario -- ficaria verde.
  select count(*) into v_n
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    join pg_class b on b.relnamespace = n.oid and b.relkind = 'r'
     and b.relname = case when c.relname = 'contas_para_escolha' then 'contas'
                                                                 else 'clientes' end
   where n.nspname = 'public' and c.relkind = 'v'
     and c.relname in ('contas_para_escolha','clientes_para_escolha')
     and c.relowner = b.relowner
     and not exists (select 1 from unnest(coalesce(c.reloptions, '{}')) as o(opcao)
                      where o.opcao ~* '^security_invoker=(true|on|yes|1)$')
     and exists (select 1 from unnest(coalesce(c.reloptions, '{}')) as o(opcao)
                  where o.opcao ~* '^security_barrier=(true|on|yes|1)$');
  if v_n <> 2 then
    raise exception '0071 C2: esperava 2 views de escolha COM security_barrier, SEM security_invoker e do mesmo dono da tabela base, achei %', v_n;
  end if;

  -- C3. O grant fino pegou: `authenticated` le, `anon` nao. As duas pernas, e
  -- nao so a de `anon`: sem a segunda, um `revoke` largo demais passaria verde
  -- e o picker ficaria vazio em producao.
  if has_table_privilege('anon', 'public.contas_para_escolha', 'select')
     or has_table_privilege('anon', 'public.clientes_para_escolha', 'select') then
    raise exception '0071 C3: as views de escolha ficaram legiveis por anon';
  end if;
  if not has_table_privilege('authenticated', 'public.contas_para_escolha', 'select')
     or not has_table_privilege('authenticated', 'public.clientes_para_escolha', 'select') then
    raise exception '0071 C3b: authenticated nao le as views de escolha';
  end if;
  --  E SO `select`: as duas sao AUTO-ATUALIZAVEIS, e escrita por aqui passaria
  -- por cima de `contas_update`/`clientes_update` e do grant de coluna de
  -- `tem_documento` (0055:769-782).
  if has_table_privilege('authenticated', 'public.contas_para_escolha',   'insert')
     or has_table_privilege('authenticated', 'public.contas_para_escolha',   'update')
     or has_table_privilege('authenticated', 'public.contas_para_escolha',   'delete')
     or has_table_privilege('authenticated', 'public.clientes_para_escolha', 'insert')
     or has_table_privilege('authenticated', 'public.clientes_para_escolha', 'update')
     or has_table_privilege('authenticated', 'public.clientes_para_escolha', 'delete') then
    raise exception '0071 C3c: as views de escolha ficaram ESCRIVEIS por authenticated -- escrita por tabela interposta';
  end if;

  -- C4. As COLUNAS das duas views sao EXATAMENTE as declaradas -- a LISTA
  -- INTEIRA, na ordem, e nao so a ausencia de intrusa.
  --  CONTAR SO O QUE SOBRA NAO BASTA: uma view reduzida a `id` tem ZERO colunas
  -- fora da lista e passaria verde, levando junto o picker (sem `nome` nao se
  -- escolhe nada) e o aviso "Cliente sem documento". Comparar o `string_agg`
  -- pega os dois lados: coluna a mais (saldo, limite, documento, contato) e
  -- coluna a menos.
  select count(*) into v_n
    from (select c.relname,
                 string_agg(a.attname, ',' order by a.attnum) as lista
            from pg_class c
            join pg_namespace n on n.oid = c.relnamespace
            join pg_attribute a on a.attrelid = c.oid
           where n.nspname = 'public' and c.relkind = 'v'
             and c.relname in ('contas_para_escolha','clientes_para_escolha')
             and a.attnum > 0 and not a.attisdropped
           group by c.relname) x
   where (x.relname = 'contas_para_escolha'   and x.lista = 'id,espaco_id,nome,tipo,arquivada')
      or (x.relname = 'clientes_para_escolha' and x.lista = 'id,espaco_id,nome,tem_documento');
  if v_n <> 2 then
    raise exception '0071 C4: a lista de colunas das views de escolha mudou -- esperava as 2 exatas, casei %', v_n;
  end if;

  -- C5. `conciliacoes_select` CONTINUA SEM VERBO PROPRIO: ela delega a `contas`
  -- por `exists`, e a policy da tabela referenciada e aplicada dentro dele. Um
  -- verbo repetido la seria a segunda escrita da mesma regra. Mesma familia da
  -- B3, do lado dos cadastros.
  --  `conta_id` NO PADRAO, E NAO SO O NOME DA TABELA: um `exists (select 1 from
  -- public.contas)` SEM correlacao tambem nomeia `contas` e tambem delega a
  -- policy dela -- so que ele devolve TRUE para qualquer conciliacao assim que o
  -- usuario alcance UMA conta qualquer, o que e o oposto do recorte. A
  -- correlacao e o que faz a delegacao valer POR LINHA.
  select count(*) into v_n from pg_policies p
   where p.schemaname = 'public'
     and (p.tablename, p.policyname) = ('conciliacoes', 'conciliacoes_select')
     and p.qual ~* '(public\.)?contas\M'
     and p.qual ~* 'conta_id'
     and p.qual not like '%espacos_onde_posso%';
  if v_n <> 1 then
    raise exception '0071 C5: conciliacoes_select parou de delegar a contas POR conta_id, ou ganhou perna de verbo propria';
  end if;
end $$;

commit;
