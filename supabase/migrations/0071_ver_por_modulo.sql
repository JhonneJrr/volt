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
--   BLOCO C  policies de contas/fornecedores/clientes + as tres views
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

--  A COLUNA QUE FALTAVA. `oportunidades` e transversal (sem setor_id, 0052:135).
--  O COMENTARIO DA 0052:137-138 -- que chama `responsavel_id` de "metadado de
-- negocio, nao de permissao" e o proibe de entrar em policy -- ESTA VENCIDO
-- desde a spec desta fase (secao 5.2), que autorizou a perna `responsavel_id =
-- auth.uid()` de `oportunidades_select` abaixo: sem ela, o responsavel por uma
-- oportunidade que ele nao criou perderia o proprio funil. A 0052 esta em
-- producao e NAO e editada -- quem revoga o comentario e este aqui.
--  Sem `criado_por`, o escopo `proprios` ficaria sem perna nenhuma e veria zero
-- linhas SEMPRE -- recorte por acidente, nao por desenho.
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

--  `pedido_comissoes` (5.6) -- A COMISSAO E DINHEIRO, E ELA ESTAVA FORA DO
-- INVENTARIO DA SPEC. O texto vivo (0055:866-873) e
-- `espacos_meus() and (beneficiario_id = auth.uid() or espacos_escopo_tudo())`:
-- sem a perna do verbo, um cargo de escopo `tudo` e SEM `ver_vendas` continuava
-- lendo base, percentual e valor de TODA comissao da empresa.
--  A PERNA DO VERBO ENTRA ENTRE `espacos_meus` E O PARENTESE, como nas outras:
-- as duas pernas de alcance ficam VERBATIM. A consequencia declarada e que o
-- BENEFICIARIO tambem precisa de `ver_vendas` para ler a PROPRIA comissao --
-- e o que a regua D1 manda ("sem o verbo, sem linha") e o que o BLOCO E torna
-- inofensivo no deploy (todo cargo legado nasce com os oito verbos).
drop policy if exists pedido_comissoes_select on public.pedido_comissoes;
create policy pedido_comissoes_select on public.pedido_comissoes
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and espaco_id in (select public.espacos_onde_posso('ver_vendas'::public.permissao_cargo))
    and ( beneficiario_id = (select auth.uid())
          or espaco_id in (select public.espacos_escopo_tudo()) )
  );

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

--  AS TRES FILHAS DE FECHAMENTO DE HORAS TAMBEM PASSAM A DELEGAR (7.4). O
-- comentario da 0064:4849 ja PROMETIA "quem le o CONTRATO (contratos_select)" --
-- e as tres nasceram PLANAS (`espaco_id in (select espacos_meus())`,
-- 0064:4850-4859). `contrato_fechamentos_horas` carrega
-- `valor_hora_excedente` e `valor_excedente`: dinheiro POR CONTRATO a qualquer
-- membro do espaco.
--  A DELEGACAO HERDA O VERBO SOZINHA: quem alcanca o pai alcanca a filha, e a
-- regra fica num lugar so. Nenhuma das tres repete `ver_contratos`.
--  ATENCAO -- `contratos_select` NAO nomeia nenhuma das tres: sem ciclo (42P17).
drop policy if exists contrato_fechamentos_horas_select on public.contrato_fechamentos_horas;
create policy contrato_fechamentos_horas_select on public.contrato_fechamentos_horas
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and exists (select 1 from public.contratos c
                 where c.espaco_id = contrato_fechamentos_horas.espaco_id
                   and c.id        = contrato_fechamentos_horas.contrato_id)
  );

--  AS DUAS DE BAIXO NAO TEM `contrato_id`, E POR ISSO A CORRELACAO PASSA PELO
-- FECHAMENTO. `contrato_saldo_consumos` tem PK (fechamento_consumidor_id,
-- fechamento_origem_id) e `contrato_fechamento_eventos` tem `fechamento_id`
-- (0064:1869-1890) -- nenhuma das duas carrega o contrato. O `exists` ENTAO
-- ATRAVESSA `contrato_fechamentos_horas` ATE `contratos`, correlacionando por
-- `espaco_id` + `contrato_id` no ultimo salto: e a MESMA delegacao, um andar
-- mais longe, e nao uma regra nova.
--  O FECHAMENTO CONSUMIDOR e o que responde pela linha de saldo: origem e
-- consumidor sao sempre do MESMO contrato (o saldo FIFO so anda dentro dele,
-- `consumo_de_horas`, 0064:2270-2276).
drop policy if exists contrato_saldo_consumos_select on public.contrato_saldo_consumos;
create policy contrato_saldo_consumos_select on public.contrato_saldo_consumos
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and exists (select 1 from public.contrato_fechamentos_horas f
                  join public.contratos c
                    on c.espaco_id = f.espaco_id and c.id = f.contrato_id
                 where f.espaco_id = contrato_saldo_consumos.espaco_id
                   and f.id        = contrato_saldo_consumos.fechamento_consumidor_id)
  );

drop policy if exists contrato_fechamento_eventos_select on public.contrato_fechamento_eventos;
create policy contrato_fechamento_eventos_select on public.contrato_fechamento_eventos
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and exists (select 1 from public.contrato_fechamentos_horas f
                  join public.contratos c
                    on c.espaco_id = f.espaco_id and c.id = f.contrato_id
                 where f.espaco_id = contrato_fechamento_eventos.espaco_id
                   and f.id        = contrato_fechamento_eventos.fechamento_id)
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

--  `fatura_tributos` (11.2) -- A APURACAO ESTAVA FORA DO INVENTARIO DA SPEC.
-- O texto vivo (0062:3576-3595) ESPELHA as quatro pernas de escopo de `faturas`
-- e NAO tem a perna do verbo -- e a primeira delas (`espacos_escopo_tudo()`)
-- libera SOZINHA: um cargo de escopo `tudo` sem `ver_faturamento` lia a
-- apuracao inteira (base, aliquota e valor de cada tributo).
--  AS QUATRO PERNAS DE ESCOPO FICAM VERBATIM, inclusive a chamada a
-- `fatura_emitida_por_mim` -- que aqui, como em `fatura_itens_select`, e o que
-- impede o ciclo faturas <-> fatura_tributos (42P17). Molde de `0071` acima.
drop policy if exists fatura_tributos_select on public.fatura_tributos;
create policy fatura_tributos_select on public.fatura_tributos
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and espaco_id in (select public.espacos_onde_posso('ver_faturamento'::public.permissao_cargo))
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or public.fatura_emitida_por_mim(fatura_tributos.espaco_id,
                                       fatura_tributos.fatura_id)
      or exists (select 1 from public.fatura_itens i
                  where i.espaco_id = fatura_tributos.espaco_id
                    and i.fatura_id = fatura_tributos.fatura_id
                    and i.setor_id in (select public.meus_setores()))
      or ( espaco_id in (select public.espacos_sem_setor())
           and not exists (select 1 from public.fatura_itens i
                            where i.espaco_id = fatura_tributos.espaco_id
                              and i.fatura_id = fatura_tributos.fatura_id
                              and i.setor_id is not null) )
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

-- === BLOCO C -- OS CADASTROS E AS TRES VIEWS DE ESCOLHA (D6) ================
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

--  `cliente_documentos` (4.1) -- O CPF/CNPJ. O texto vivo (0055:885-890) e
-- `espacos_meus() and espacos_escopo_tudo()`: a perna de escopo `tudo` e
-- RESTRICAO DELIBERADA da 0055 para dado sensivel, e FICA. O que faltava era a
-- perna do MODULO: um cargo de escopo `tudo` e sem `ver_comercial` lia o
-- documento de toda a carteira (medido: o CPF sai inteiro).
--  A DIVIDA 78 NAO REABRE: a view `clientes_para_escolha` continua sem tocar
-- esta tabela -- ela leva so a marca `tem_documento`.
drop policy if exists cliente_documentos_select on public.cliente_documentos;
create policy cliente_documentos_select on public.cliente_documentos
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and espaco_id in (select public.espacos_onde_posso('ver_comercial'::public.permissao_cargo))
    and espaco_id in (select public.espacos_escopo_tudo())
  );

--  `cliente_contatos` (4.1 / 8.1) -- NOME, E-MAIL, TELEFONE E CARGO de pessoa
-- fisica. O texto vivo (0064:4778-4780) e `espacos_meus()` PURO: qualquer
-- membro lia a agenda inteira da carteira.
--  TRES VERBOS NA UNIAO, E NAO UM, porque os consumidores reais sao tres: a
-- ficha do cliente (`ver_comercial`), a ficha do chamado -- que EMBUTE o
-- contato (`lib/services/suporte.ts`) -- e quem ATENDE. Cobrar so
-- `ver_comercial` aqui esvaziaria o contato do chamado para o atendente, que e
-- exatamente quem precisa ligar de volta.
--  SEM PERNA DE ESCOPO: `cliente_contatos` nao tem `setor_id` nem coluna de
-- autor, como os cadastros deste bloco. A spec 9 registra "escopo em cadastros"
-- como divida futura.
drop policy if exists cliente_contatos_select on public.cliente_contatos;
create policy cliente_contatos_select on public.cliente_contatos
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and espaco_id in (
          select public.espacos_onde_posso('ver_comercial'::public.permissao_cargo)
           union
          select public.espacos_onde_posso('ver_suporte'::public.permissao_cargo)
           union
          select public.espacos_onde_posso('atender_chamados'::public.permissao_cargo)
        )
  );

--  AS TRES VIEWS DE ESCOLHA (D6). A terceira, `contratos_para_escolha`, nasce
-- na Task 11b (23/09) e o comentario dela esta logo acima do `create`.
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

--  A TERCEIRA VIEW (Task 11b, 23/09) -- MESMO DEFEITO, UM ANDAR ACIMA.
--  O `COLUNAS` de `services/pedidos.ts` embutia `contrato:contratos(id, numero,
-- status)` na lista de pedidos. Embed do PostgREST e leitura SEPARADA sob a RLS
-- de quem chama, e o BLOCO A acima poe `contratos_select` atras de
-- `ver_contratos`: para um cargo com `ver_vendas` e SEM `ver_contratos` o embed
-- voltaria VAZIO no pedido que JA virou contrato, e a tela ofereceria "Gerar
-- contrato" de novo. A RPC `criar_contrato_do_pedido` recusa a duplicata
-- (`uq_contrato_por_pedido_vivo`, 0057) -- quem mentia era a TELA.
--
--  `pedido_id` E A COLUNA QUE JUSTIFICA A VIEW: e por ela que a lista de pedidos
-- resolve o contrato de cada linha. Nula no contrato AVULSO (caminho B da 0057),
-- e isso e estado legitimo, nao ausencia de dado.
--  `numero` e `status` sao o ROTULO e o que decide se o contrato esta VIVO --
-- `uq_contrato_por_pedido_vivo` e indice PARCIAL (`status <> 'cancelado'`),
-- entao um pedido pode ter um contrato cancelado E um vivo, e quem escolhe qual
-- mostrar e `contratoVivoDoPedido` (`lib/contratos.ts`), na tela.
--  NENHUMA COLUNA DE DINHEIRO NEM DE TEXTO DE NEGOCIO: `valor_periodo`,
-- `titulo`, `objeto`, `cliente_id` e a trilha de encerramento ficam FORA -- a
-- divida 157 (o funcionario de escopo `setor` que via todo contrato da empresa,
-- COM VALORES) foi fechada pelo BLOCO A e nao reabre por aqui.
--  SAO DOIS VERBOS SO, e nenhum e de ACAO: `ver_vendas` (quem consome) e
-- `ver_contratos` (o modulo dono, pelo mesmo motivo das duas irmas acima -- a
-- view e um RECORTE do que ele ja pode ver inteiro, e nunca abre nada).
--  `security_barrier = true` pelo mesmo motivo medido das irmas.
--
-- ESTA VIEW TEM PERNA DE ESCOPO, E AS IRMAS NAO TEM -- E A DIFERENCA E DO
-- MODELO, nao de rigor. `contas`, `fornecedores` e `clientes` sao cadastros SEM
-- `setor_id` e SEM coluna de autor: nao existe ali recorte para escrever.
-- `contratos` TEM as duas (0057:129 e :216), e a D4 manda o escopo recortar
-- LINHA em todo modulo. Sem esta perna, um cargo de escopo `proprios` com
-- `ver_vendas` leria o vinculo (e o numero) de TODO contrato da empresa.
--
-- E O RECORTE DO LADO DE VENDAS SEGUE O **PEDIDO**, NAO O CONTRATO. Copiar o
-- predicado de `contratos_select` aqui seria a resposta errada com a forma
-- certa: o contrato nascido de um pedido tem `criado_por` = QUEM APERTOU "Gerar
-- contrato" (a RPC `criar_contrato_do_pedido` carimba o chamador) e `setor_id`
-- copiado do pedido -- entao o vendedor de escopo `proprios` perderia o link do
-- contrato do PROPRIO pedido assim que outra pessoa o gerasse. Quem responde
-- pela visibilidade da linha, do lado de Vendas, e o pedido: se o cargo alcanca
-- o PEDIDO por `pedidos_select`, ele alcanca o vinculo do contrato dele.
--
-- AS PERNAS SAO ESCRITAS AQUI POR EXTENSO PORQUE A VIEW RODA COM O
-- PRIVILEGIO DO DONO: nenhuma RLS de `pedidos` ou de `contratos` e aplicada
-- dentro dela (dono de tabela bypassa RLS). O `exists` sobre `public.pedidos`
-- NAO importa `pedidos_select` -- ele so casa a linha; a regra e a copia
-- literal das quatro pernas canonicas, aplicada as colunas DO PEDIDO.
--
--  O LADO DE `ver_contratos` usa as pernas sobre as colunas DO PROPRIO
-- CONTRATO, iguais as de `contratos_select` no BLOCO A -- ali a view nunca e
-- mais larga que a tabela.
--  E TRES COLUNAS DE IDENTIFICACAO A MAIS, PELO LADO DO SUPORTE (onda de
-- conserto, 24/09). `cliente_id`, `setor_id` e `politica_sla_id` nao sao valor
-- nem texto de negocio: sao as CHAVES com que o dialogo "Abrir chamado" escolhe
-- o contrato do cliente, herda a fila e le o prazo da politica. Sem elas, o
-- dialogo continuaria lendo a TABELA `contratos` e, sem `ver_contratos`, todo
-- chamado nasceria AVULSO -- hora faturada por `valor_hora_avulsa` em vez de
-- consumir o pacote do contrato. `titulo`, `objeto` e `valor_periodo`
-- continuam FORA: a divida 157 nao reabre.
create or replace view public.contratos_para_escolha
with (security_barrier = true) as
select c.id,
       c.espaco_id,
       c.pedido_id,
       c.numero,
       c.status,
       c.cliente_id,
       c.setor_id,
       c.politica_sla_id
  from public.contratos c
 where c.espaco_id in (select public.espacos_meus())
   and (
     --  (1) QUEM VE O PEDIDO VE O VINCULO DELE. Contrato AVULSO (`pedido_id`
     -- nulo) nao entra por esta perna: nao ha pedido para responder por ele.
     ( c.espaco_id in (select public.espacos_onde_posso('ver_vendas'::public.permissao_cargo))
       and exists (select 1 from public.pedidos p
                    where p.espaco_id = c.espaco_id
                      and p.id = c.pedido_id
                      and ( p.espaco_id in (select public.espacos_escopo_tudo())
                            or p.setor_id in (select public.meus_setores())
                            or (p.setor_id is null and p.espaco_id in (select public.espacos_sem_setor()))
                            or p.criado_por = (select auth.uid()) )) )
     or
     --  (2) O MODULO DONO, pelas colunas do proprio contrato.
     ( c.espaco_id in (select public.espacos_onde_posso('ver_contratos'::public.permissao_cargo))
       and ( c.espaco_id in (select public.espacos_escopo_tudo())
             or c.setor_id in (select public.meus_setores())
             or (c.setor_id is null and c.espaco_id in (select public.espacos_sem_setor()))
             or c.criado_por = (select auth.uid()) ) )
     or
     --  (3) QUEM ATENDE (onda de conserto, 24/09). O dialogo "Abrir chamado"
     -- precisa saber QUAL contrato do cliente esta em vigor -- e sem esta perna
     -- ele so poderia oferecer "Sem contrato (tempo e material)", e a hora sairia
     -- faturada por avulso. Os dois verbos de Suporte entram porque sao os dois
     -- que abrem chamado: `ver_suporte` (a aba) e `atender_chamados` (a acao).
     --  AS QUATRO PERNAS CANONICAS SAO AS DO PROPRIO CONTRATO, como em (2): aqui
     -- nao ha pedido que responda pela linha, e alargar o recorte para "todo
     -- contrato da empresa" reabriria a divida 157 por um terceiro caminho.
     ( c.espaco_id in (
           select public.espacos_onde_posso('ver_suporte'::public.permissao_cargo)
            union
           select public.espacos_onde_posso('atender_chamados'::public.permissao_cargo))
       and ( c.espaco_id in (select public.espacos_escopo_tudo())
             or c.setor_id in (select public.meus_setores())
             or (c.setor_id is null and c.espaco_id in (select public.espacos_sem_setor()))
             or c.criado_por = (select auth.uid()) ) )
   );

comment on view public.contratos_para_escolha is
  U&'Lista de ESCOLHA de contratos: id, pedido_id, numero, status, cliente_id, setor_id e politica_sla_id, e mais nada -- as tres ultimas servem ao di\00E1logo "Abrir chamado", que precisa achar o contrato do cliente, herdar a fila e ler o prazo da pol\00EDtica (onda de conserto, 24/09), e por elas o Suporte entra na uni\00E3o de verbos com as quatro pernas can\00F4nicas do pr\00F3prio contrato. Existe porque a lista de PEDIDOS precisa saber se o pedido j\00E1 virou contrato -- sem ela, um cargo com ver_vendas e sem ver_contratos receberia o embed vazio e perderia o v\00EDnculo (Task 11b, 23/09). NENHUM valor, t\00EDtulo ou objeto: a d\00EDvida 157 n\00E3o reabre. DIFERENTE das duas irm\00E3s, ESTA TEM PERNA DE ESCOPO, porque contratos tem setor_id e criado_por e a D4 manda o escopo recortar linha: pelo lado de ver_vendas o recorte segue o PEDIDO (quem alcan\00E7a o pedido alcan\00E7a o v\00EDnculo dele -- o contrato gerado por outra pessoa tem criado_por dela), e pelo lado de ver_contratos segue o pr\00F3prio contrato. NAO e `security_invoker` de prop\00F3sito: a view roda como dono, ent\00E3o as pernas s\00E3o escritas aqui por extenso.';

--  GRANT FINO SEMPRE DEPOIS DO MARTELO. O `alter default privileges` da 0016
-- (0016:95-96) ainda concede `select` em objeto novo a `authenticated` -- o
-- revoke da 0055:98-99 tirou dali so `insert, update, delete`. Logo view nova
-- NASCE legivel por qualquer `authenticated`, e o `revoke` abaixo e cinto sobre
-- suspensorio; o `grant` e a porta declarada.
revoke all on public.contas_para_escolha     from public, anon;
revoke all on public.clientes_para_escolha   from public, anon;
revoke all on public.contratos_para_escolha  from public, anon;
grant select on public.contas_para_escolha    to authenticated;
grant select on public.clientes_para_escolha  to authenticated;
grant select on public.contratos_para_escolha to authenticated;

--  E SO `select`. AS TRES SAO AUTO-ATUALIZAVEIS: view simples sobre UMA tabela,
-- com colunas que sao referencia direta, aceita `insert`/`update`/`delete` e
-- escreve na tabela de baixo POR TABELA INTERPOSTA. Como a view roda com o
-- privilegio do DONO, uma escrita por aqui passaria POR CIMA de `contas_update`,
-- `clientes_update` e `contratos_update` -- e, em `clientes`, por cima do grant
-- de COLUNA da 0055:769-782 que mantem `tem_documento` fora do alcance de
-- `authenticated`. Em `contratos` seria pior: `numero` e `status` sao carimbados
-- por RPC `security definer` (0057), e um `update` pela view os moveria sem
-- passar por nenhuma delas.
-- Molde literal de `titulos_em_aberto` (0068:1875). A assercao C3 abaixo le os
-- tres verbos.
revoke insert, update, delete on public.contas_para_escolha     from authenticated, anon, public;
revoke insert, update, delete on public.clientes_para_escolha   from authenticated, anon, public;
revoke insert, update, delete on public.contratos_para_escolha  from authenticated, anon, public;

-- === BLOCO D -- AS NOVE RPCS `security definer` DE LEITURA ==================
--  `security definer` RODA COM A RLS FORA DO CAMINHO. Sem checagem no corpo,
-- um cargo sem `ver_contas` continuaria somando a posicao de caixa da empresa
-- inteira por RPC, com as policies do BLOCO C intactas. Esta e a porta lateral.
--
--  TODA REPUBLICACAO AQUI E COPIA LITERAL DO CORPO VIVO, com DUAS mudancas: a
-- linha do marcador (`-- 0068 ` / `-- 0064 ` vira `-- 0071 `) e a insercao da
-- guarda. Procedencia:
--   saldo_efetivado_da_conta  <- 0068_contas_fase2.sql:179-219
--   posicao_de_caixa          <- 0068_contas_fase2.sql:1338-1400
--   titulos_por_faixa         <- 0068_contas_fase2.sql:1426-1494
--   projecao_de_caixa         <- 0068_contas_fase2.sql:1584-1798
--   previa_de_vencimentos     <- 0064_suporte.sql:1759-1794
--   consumo_de_horas          <- 0064_suporte.sql:2214-2286
--   horas_a_faturar           <- 0064_suporte.sql:2637-2702
--   comissoes_do_espaco       <- 0055_vendas_fase2.sql:522-612   (onda 24/09)
--   periodos_a_fechar         <- 0064_suporte.sql:2571-2631      (onda 24/09)
--  As tres da 0064 e as DUAS da onda NAO TINHAM linha de marcador: nelas ele
-- nasce aqui, como primeira linha depois do `begin`.
--
--  A ASSINATURA TEM DE SER EXATA. `create or replace` com assinatura diferente
-- cria SOBRECARGA -- a regra velha continua viva e chamavel, e nada reclama. A
-- assercao D1 conta as nove por `pg_proc` e cobra o marcador.
--
--  A ORDEM DAS GUARDAS: PARAMETRO PRIMEIRO, VERBO DEPOIS. `null in (select ...)`
-- e NULL, e `if not NULL` NAO ENTRA NO RAMO -- e assim que uma guarda vira
-- fail-open (medido em 09/09). Por isso toda checagem de verbo vai dentro de
-- `coalesce(..., false)`, e nunca antes da guarda de parametro nulo.
--  EM `projecao_de_caixa` AS GUARDAS DE PARAMETRO SAO DUAS (nulo e a faixa de
-- 1 a 104, as duas 22023) e a do verbo entra depois das DUAS: colocada no meio,
-- ela trocaria o 22023 de "104 semanas e o teto" por 42501 e mudaria o contrato
-- de uma validacao que nada tem a ver com permissao.
--
--  DIVERGENCIA REGISTRADA (a mensagem de Contas): o texto do plano era
-- 'voce nao tem acesso a Contas nesta empresa', sem o verbo. As tres de Contas
-- levam `(ver_contas)` no fim, como as de Suporte e Faturamento -- mesma razao:
-- a mensagem e o unico jeito de um teste distinguir ESTE 42501 de outro.

--  A EXCECAO DO BLOCO, E A RAZAO E DE DOMINIO: `saldo_efetivado_da_conta` e
-- `language sql`, NAO recebe espaco (recebe uma CONTA) e e chamada POR LINHA
-- dentro de `posicao_de_caixa` (0068:1367,1377), `projecao_de_caixa`
-- (0068:1620), `abrir_conciliacao` (0068:313) e `fechar_conciliacao`
-- (0068:393). O proprio SQL da 0068 declara o que ela e: "saldo_efetivado_da_
-- conta FILTRA" (0068:703) -- ela e o ESPELHO da policy, e policy filtra, nao
-- levanta. Logo ela ganha o verbo como PERNA DE FILTRO, nas tres subconsultas,
-- e continua devolvendo 0 para quem nao alcanca a conta -- que e o que ela ja
-- fazia para quem nao e membro. As outras SEIS levantam 42501.
create or replace function public.saldo_efetivado_da_conta(p_conta uuid, p_ate date)
returns numeric
language sql
stable
security definer
set search_path = ''
as $fn$
  -- 0071 -- saldo efetivado de uma conta ate uma data, atras de ver_contas
  select
    coalesce((select c.saldo_inicial
                from public.contas c
               where c.id = p_conta
                 and c.espaco_id in (select public.espacos_meus())
                 and c.espaco_id in (select public.espacos_onde_posso('ver_contas'::public.permissao_cargo))), 0)
  + coalesce((
      select sum(case when t.tipo = 'entrada' then t.valor else -t.valor end)
        from public.transacoes t
       where t.conta_id = p_conta
         and t.data <= p_ate
         and t.efetivada
         and not exists (select 1 from public.titulo_baixas b where b.transacao_id = t.id)
         and t.espaco_id in (select public.espacos_meus())
         and t.espaco_id in (select public.espacos_onde_posso('ver_contas'::public.permissao_cargo))
         and ( t.espaco_id in (select public.espacos_escopo_tudo())
               or t.setor_id in (select public.meus_setores())
               or (t.setor_id is null and t.espaco_id in (select public.espacos_sem_setor()))
               or t.criado_por = (select auth.uid()) )
    ), 0)
  + coalesce((
      select sum(case when t.tipo = 'entrada'
                      then  (b.valor_principal + b.juros + b.multa)
                      else -(b.valor_principal + b.juros + b.multa) end)
        from public.titulo_baixas b
        join public.transacoes t on t.id = b.transacao_id
       where b.conta_id = p_conta
         and b.data_baixa <= p_ate
         and t.espaco_id in (select public.espacos_meus())
         and t.espaco_id in (select public.espacos_onde_posso('ver_contas'::public.permissao_cargo))
         and ( t.espaco_id in (select public.espacos_escopo_tudo())
               or t.setor_id in (select public.meus_setores())
               or (t.setor_id is null and t.espaco_id in (select public.espacos_sem_setor()))
               or t.criado_por = (select auth.uid()) )
    ), 0);
$fn$;

revoke all on function public.saldo_efetivado_da_conta(uuid, date) from public, anon;
grant execute on function public.saldo_efetivado_da_conta(uuid, date) to authenticated;

create or replace function public.posicao_de_caixa(p_espaco uuid)
returns table (
  conta_id        uuid,
  nome            text,
  tipo            public.tipo_conta,
  saldo_efetivado numeric,
  saldo_projetado numeric,
  entra_no_total  boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $fn$
declare
  v_hoje date;
  c_sem_ver constant text := U&'voc\00EA n\00E3o tem acesso a Contas nesta empresa (ver_contas)';
begin
  -- 0071 -- posicao de caixa por conta, atras de ver_contas
  if p_espaco is null then
    raise exception 'posicao_de_caixa exige o espaco' using errcode = '22023';
  end if;

  --  A GUARDA DO VERBO VEM DEPOIS DA DE PARAMETRO, SEMPRE. `null in (select
  -- ...)` e NULL, e `if not NULL` NAO ENTRA NO RAMO: na ordem inversa, chamada
  -- com espaco nulo PASSARIA pela guarda de permissao. Por isso o `coalesce`.
  if not coalesce(p_espaco in (select public.espacos_onde_posso('ver_contas'::public.permissao_cargo)), false) then
    raise exception '%', c_sem_ver using errcode = '42501';
  end if;

  v_hoje := public.hoje_no_espaco(p_espaco);

  return query
  select
    c.id,
    c.nome,
    c.tipo,
    public.saldo_efetivado_da_conta(c.id, v_hoje),
    --  PROJETADO = TUDO o que vai ter andado (efetivado SEM corte de data)
    -- MAIS o saldo dos titulos ainda pendentes daquela conta.
    --  SEM CORTE DE DATA, e nao ate hoje (Rodada 1): lancamento efetivado com
    -- data FUTURA e baixa com `data_baixa` FUTURA ficam fora do efetivado de
    -- hoje -- e a baixa futura ja SAIU do `saldo_do_titulo` do pendente. Com o
    -- corte em hoje, esse dinheiro sumia dos DOIS numeros. `'infinity'` pega
    -- todos, e o efetivado da coluna ao lado continua cortando em hoje.
    --  E `saldo_do_titulo`, nunca `valor`: com baixa parcial o valor de face
    -- conta uma segunda vez o dinheiro que ja entrou.
    public.saldo_efetivado_da_conta(c.id, 'infinity'::date)
      + coalesce((
          select sum(case when t.tipo = 'entrada'
                          then  public.saldo_do_titulo(t.id)
                          else -public.saldo_do_titulo(t.id) end)
            from public.transacoes t
           where t.conta_id = c.id
             and not t.efetivada
             --  O PREDICADO DA POLICY DE `transacoes` (0032:289-295), literal.
             and t.espaco_id in (select public.espacos_meus())
             and ( t.espaco_id in (select public.espacos_escopo_tudo())
                   or t.setor_id in (select public.meus_setores())
                   or (t.setor_id is null and t.espaco_id in (select public.espacos_sem_setor()))
                   or t.criado_por = (select auth.uid()) )
        ), 0),
    c.incluir_no_saldo_geral
  from public.contas c
  where c.espaco_id = p_espaco
    and not c.arquivada
    --  O predicado de `contas_select` (0024:266-268): conta nao tem setor.
    and c.espaco_id in (select public.espacos_meus())
  order by c.nome;
end;
$fn$;

revoke all on function public.posicao_de_caixa(uuid) from public, anon;
grant execute on function public.posicao_de_caixa(uuid) to authenticated;

create or replace function public.titulos_por_faixa(
  p_espaco uuid,
  p_tipo   public.tipo_transacao
)
returns table (
  faixa      text,
  quantidade integer,
  total      numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $fn$
declare
  v_hoje date;
  c_sem_ver constant text := U&'voc\00EA n\00E3o tem acesso a Contas nesta empresa (ver_contas)';
begin
  -- 0071 -- titulos pendentes por faixa de vencimento (12.1 e 12.3), atras de ver_contas
  if p_espaco is null or p_tipo is null then
    raise exception 'titulos_por_faixa exige o espaco e o tipo' using errcode = '22023';
  end if;

  --  A GUARDA DO VERBO VEM DEPOIS DA DE PARAMETRO, SEMPRE. `null in (select
  -- ...)` e NULL, e `if not NULL` NAO ENTRA NO RAMO: na ordem inversa, chamada
  -- com espaco nulo PASSARIA pela guarda de permissao. Por isso o `coalesce`.
  if not coalesce(p_espaco in (select public.espacos_onde_posso('ver_contas'::public.permissao_cargo)), false) then
    raise exception '%', c_sem_ver using errcode = '42501';
  end if;

  v_hoje := public.hoje_no_espaco(p_espaco);

  return query
  with pendentes as (
    select
      public.saldo_do_titulo(t.id) as saldo,
      (t.data - v_hoje) as dias
    from public.transacoes t
    where t.espaco_id = p_espaco
      and t.tipo = p_tipo
      and not t.efetivada
      and t.transferencia_id is null
      --  O PREDICADO DA POLICY DE `transacoes` (0032:289-295), literal.
      and t.espaco_id in (select public.espacos_meus())
      and ( t.espaco_id in (select public.espacos_escopo_tudo())
            or t.setor_id in (select public.meus_setores())
            or (t.setor_id is null and t.espaco_id in (select public.espacos_sem_setor()))
            or t.criado_por = (select auth.uid()) )
  ),
  classificadas as (
    select
      case
        when p.dias >  5   then 'a_vencer'
        when p.dias >= 0   then 'vence_em_5'
        when p.dias >= -30 then 'vencido_30'
        when p.dias >= -60 then 'vencido_60'
        else                    'vencido_60_mais'
      end as rotulo,
      p.saldo
    from pendentes p
    --  Titulo com saldo zerado nao e pendencia.
    where p.saldo > 0
  )
  select
    k.rotulo,
    count(*)::integer,
    sum(k.saldo)
  from classificadas k
  group by k.rotulo
  --  ORDEM DE URGENCIA DECRESCENTE, a mesma de `ORDEM_FAIXAS` (aging.ts).
  -- Faixa vazia e OMITIDA, como `agruparPorFaixa` faz.
  order by array_position(
    array['vencido_60_mais','vencido_60','vencido_30','vence_em_5','a_vencer'],
    k.rotulo
  );
end;
$fn$;

revoke all on function public.titulos_por_faixa(uuid, public.tipo_transacao) from public, anon;
grant execute on function public.titulos_por_faixa(uuid, public.tipo_transacao) to authenticated;

create or replace function public.projecao_de_caixa(
  p_espaco  uuid,
  p_semanas integer
)
returns table (
  semana_inicio   date,
  entradas        numeric,
  saidas          numeric,
  saldo_acumulado numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $fn$
declare
  v_hoje     date;
  v_primeira date;
  v_ultima   date;
  v_caixa    numeric;
  c_sem_ver constant text := U&'voc\00EA n\00E3o tem acesso a Contas nesta empresa (ver_contas)';
begin
  -- 0071 -- fluxo de caixa projetado, semana a semana (12.5), atras de ver_contas
  if p_espaco is null or p_semanas is null then
    raise exception 'projecao_de_caixa exige o espaco e o numero de semanas' using errcode = '22023';
  end if;
  if p_semanas < 1 or p_semanas > 104 then
    raise exception 'projecao_de_caixa aceita de 1 a 104 semanas, recebeu %', p_semanas
      using errcode = '22023';
  end if;

  --  A GUARDA DO VERBO VEM DEPOIS DA DE PARAMETRO, SEMPRE. `null in (select
  -- ...)` e NULL, e `if not NULL` NAO ENTRA NO RAMO: na ordem inversa, chamada
  -- com espaco nulo PASSARIA pela guarda de permissao. Por isso o `coalesce`.
  if not coalesce(p_espaco in (select public.espacos_onde_posso('ver_contas'::public.permissao_cargo)), false) then
    raise exception '%', c_sem_ver using errcode = '42501';
  end if;

  v_hoje     := public.hoje_no_espaco(p_espaco);
  v_primeira := v_hoje - (extract(isodow from v_hoje)::integer - 1);
  v_ultima   := v_primeira + (p_semanas * 7) - 1;

  --  O PONTO DE PARTIDA: o que ja esta em caixa HOJE, no conjunto de contas do
  -- caixa (o mesmo do fluxo, abaixo). `0.00` e nao `0`: escala 2, como o resto.
  select coalesce(sum(public.saldo_efetivado_da_conta(c.id, v_hoje)), 0.00)
    into v_caixa
    from public.contas c
   where c.espaco_id = p_espaco
     and c.incluir_no_saldo_geral
     and not c.arquivada
     and c.tipo <> 'cartao'
     and c.espaco_id in (select public.espacos_meus());

  return query
  with contas_caixa as (
    --  O MESMO conjunto do caixa inicial, repetido literal.
    select c.id
      from public.contas c
     where c.espaco_id = p_espaco
       and c.incluir_no_saldo_geral
       and not c.arquivada
       and c.tipo <> 'cartao'
       and c.espaco_id in (select public.espacos_meus())
  ),
  semanas as (
    select v_primeira + (n * 7) as inicio
      from generate_series(0, p_semanas - 1) as n
  ),
  ultimo_vencido as (
    --  O FECHAMENTO do ciclo mais recente cujo vencimento ja passou (antes de
    -- hoje), por cartao. Os ciclos sao mensais e o vencimento cai no maximo no
    -- mes seguinte ao fechamento, entao quatro meses de candidatos bastam. O
    -- vencimento e a mesma regra da perna (4) e de `gerar_fatura_de_cartao`.
    select c.id as conta_id, max(cand.fech) as fech
      from public.contas c
      cross join lateral (
        select public.ciclo_do_cartao(c.dia_fechamento, (v_hoje - make_interval(months => k))::date) as fech
          from generate_series(0, 3) as k
      ) cand
     where c.espaco_id = p_espaco
       and c.tipo = 'cartao'
       and c.dia_fechamento is not null
       and c.dia_vencimento is not null
       and (case
              when public.ciclo_do_cartao(c.dia_vencimento, cand.fech) > cand.fech
                then public.ciclo_do_cartao(c.dia_vencimento, cand.fech)
              else public.ciclo_do_cartao(c.dia_vencimento, (cand.fech + interval '1 month')::date)
            end) < v_hoje
     group by c.id
  ),
  fluxo as (
    --  (1) TITULO PENDENTE, pelo saldo.
    select t.data as quando, t.tipo as sentido, public.saldo_do_titulo(t.id) as quanto
      from public.transacoes t
     where t.espaco_id = p_espaco
       and not t.efetivada
       and t.transferencia_id is null
       and t.conta_id in (select k.id from contas_caixa k)
       and t.data <= v_ultima
       --  O PREDICADO DA POLICY DE `transacoes` (0032:289-295), literal.
       and t.espaco_id in (select public.espacos_meus())
       and ( t.espaco_id in (select public.espacos_escopo_tudo())
             or t.setor_id in (select public.meus_setores())
             or (t.setor_id is null and t.espaco_id in (select public.espacos_sem_setor()))
             or t.criado_por = (select auth.uid()) )

    union all

    --  (2) EFETIVADO COM DATA FUTURA, pelo valor. "Sem baixa" pelo mesmo motivo
    -- de `saldo_efetivado_da_conta`: titulo liquidado por baixa anda pela
    -- baixa, perna (3), e nao pelo valor de face.
    select t.data, t.tipo, t.valor
      from public.transacoes t
     where t.espaco_id = p_espaco
       and t.efetivada
       and t.data > v_hoje
       and t.data <= v_ultima
       and t.conta_id in (select k.id from contas_caixa k)
       and not exists (select 1 from public.titulo_baixas b where b.transacao_id = t.id)
       and ( t.transferencia_id is null
             or not exists (select 1 from public.transacoes t2
                             where t2.transferencia_id = t.transferencia_id
                               and t2.id <> t.id
                               and t2.conta_id in (select k.id from contas_caixa k)) )
       --  O PREDICADO DA POLICY DE `transacoes` (0032:289-295), literal.
       and t.espaco_id in (select public.espacos_meus())
       and ( t.espaco_id in (select public.espacos_escopo_tudo())
             or t.setor_id in (select public.meus_setores())
             or (t.setor_id is null and t.espaco_id in (select public.espacos_sem_setor()))
             or t.criado_por = (select auth.uid()) )

    union all

    --  (3) BAIXA COM DATA FUTURA, pelo que move dinheiro, na conta em que ela cai.
    select b.data_baixa, t.tipo, (b.valor_principal + b.juros + b.multa)
      from public.titulo_baixas b
      join public.transacoes t on t.id = b.transacao_id
     where t.espaco_id = p_espaco
       and b.data_baixa > v_hoje
       and b.data_baixa <= v_ultima
       and b.conta_id in (select k.id from contas_caixa k)
       --  O PREDICADO DA POLICY DE `transacoes` (0032:289-295), literal.
       and t.espaco_id in (select public.espacos_meus())
       and ( t.espaco_id in (select public.espacos_escopo_tudo())
             or t.setor_id in (select public.meus_setores())
             or (t.setor_id is null and t.espaco_id in (select public.espacos_sem_setor()))
             or t.criado_por = (select auth.uid()) )

    union all

    --  (4) COMPRA DE CARTAO, no vencimento da fatura do ciclo dela. Soma o que
    -- esta EM ABERTO na compra visivel, nunca o total da fatura.
    select v.venc, t.tipo, public.saldo_do_titulo(t.id)
      from public.transacoes t
      join public.contas c on c.id = t.conta_id
      left join ultimo_vencido uv on uv.conta_id = c.id
      cross join lateral (
        select case
                 when c.dia_fechamento is null then null
                 when t.data <= public.ciclo_do_cartao(c.dia_fechamento, t.data)
                   then public.ciclo_do_cartao(c.dia_fechamento, t.data)
                 else public.ciclo_do_cartao(c.dia_fechamento, (t.data + interval '1 month')::date)
               end as fech
      ) f
      cross join lateral (
        select case
                 when f.fech is null or c.dia_vencimento is null then t.data
                 when public.ciclo_do_cartao(c.dia_vencimento, f.fech) > f.fech
                   then public.ciclo_do_cartao(c.dia_vencimento, f.fech)
                 else public.ciclo_do_cartao(c.dia_vencimento, (f.fech + interval '1 month')::date)
               end as venc
      ) v
     where t.espaco_id = p_espaco
       and c.espaco_id = p_espaco
       --  SEM filtro de `arquivada`: arquivar o cartao nao quita a divida.
       and c.tipo = 'cartao'
       and t.transferencia_id is null
       and v.venc <= v_ultima
       --  CICLO JA PAGO sai: o pagamento foi uma transferencia do banco, e ela ja
       -- esta no caixa de hoje (ou na perna (2), se tiver data futura).
       and not exists (select 1 from public.fatura_de_cartao fc
                        where fc.conta_id = t.conta_id
                          and fc.fechamento = f.fech
                          and fc.paga_em is not null)
       --  VENCIMENTO PASSADO so entra se for o ciclo MAIS RECENTE ja vencido OU
       -- uma fatura EMITIDA e nao paga. Um `or` so: o ciclo que e as duas coisas
       -- conta uma vez.
       and ( v.venc >= v_primeira
             or f.fech = uv.fech
             or exists (select 1 from public.fatura_de_cartao fe
                         where fe.conta_id = t.conta_id
                           and fe.fechamento = f.fech
                           and fe.paga_em is null) )
       --  O PREDICADO DA POLICY DE `transacoes` (0032:289-295), literal.
       and t.espaco_id in (select public.espacos_meus())
       and ( t.espaco_id in (select public.espacos_escopo_tudo())
             or t.setor_id in (select public.meus_setores())
             or (t.setor_id is null and t.espaco_id in (select public.espacos_sem_setor()))
             or t.criado_por = (select auth.uid()) )
  ),
  movimento as (
    select
      --  O QUE VENCEU E NAO ANDOU E CAIXA ESPERADO, nao caixa perdido: e
      -- dobrado para a PRIMEIRA semana da janela em vez de sumir do grafico.
      greatest(x.quando - (extract(isodow from x.quando)::integer - 1), v_primeira) as semana,
      sum(case when x.sentido = 'entrada' then x.quanto else 0.00 end) as ent,
      sum(case when x.sentido = 'saida'   then x.quanto else 0.00 end) as sai
    from fluxo x
    where x.quanto > 0
    group by 1
  )
  select
    s.inicio,
    coalesce(m.ent, 0.00),
    coalesce(m.sai, 0.00),
    v_caixa
      + sum(coalesce(m.ent, 0.00) - coalesce(m.sai, 0.00))
          over (order by s.inicio rows between unbounded preceding and current row)
  from semanas s
  left join movimento m on m.semana = s.inicio
  order by s.inicio;
end;
$fn$;

revoke all on function public.projecao_de_caixa(uuid, integer) from public, anon;
grant execute on function public.projecao_de_caixa(uuid, integer) to authenticated;

create or replace function public.previa_de_vencimentos(p_politica uuid, p_inicio timestamptz)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c_sem_pol     constant text := U&'pol\00EDtica n\00E3o encontrada';
  c_sem_vinculo constant text := U&'voc\00EA n\00E3o participa desta empresa';
  c_sem_ver_sup constant text := U&'voc\00EA n\00E3o tem acesso ao Suporte nesta empresa (ver_suporte)';
  v_espaco uuid;
  v_snap   jsonb;
  v_inicio timestamptz;
  v_saida  jsonb := '{}'::jsonb;
  v_p      text;
  v_venc   record;
begin
  -- 0071 -- previa dos vencimentos de SLA da politica (9.5), atras de ver_suporte
  select p.espaco_id into v_espaco from public.politicas_sla p where p.id = p_politica;
  if not found then
    raise exception '%', c_sem_pol using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.espaco_membros m
                  where m.espaco_id = v_espaco and m.usuario_id = (select auth.uid()) and m.ativo) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;
  --  A GUARDA DO VERBO, DEPOIS DA DE VINCULO. `coalesce` porque `v_espaco`
  -- nulo faria `in (select ...)` devolver NULL e `if not NULL` nao entrar no
  -- ramo -- o molde do fail-open medido em 09/09.
  if not coalesce(v_espaco in (select public.espacos_onde_posso('ver_suporte'::public.permissao_cargo)), false) then
    raise exception '%', c_sem_ver_sup using errcode = '42501';
  end if;
  --  O NULO DE `p_inicio` E DADO: "agora".
  v_inicio := coalesce(p_inicio, pg_catalog.now());
  v_snap := public.snapshot_de_politica(p_politica);
  foreach v_p in array array['urgente', 'alta', 'normal', 'baixa'] loop
    select * into v_venc from public.vencimentos_pelo_snapshot(v_inicio, v_snap, v_p::public.prioridade_chamado, 0);
    v_saida := v_saida || pg_catalog.jsonb_build_object(v_p, pg_catalog.jsonb_build_object(
      'primeira_resposta_vence_em', v_venc.primeira_resposta_vence_em,
      'resolucao_vence_em', v_venc.resolucao_vence_em));
  end loop;
  return v_saida;
end $$;

revoke all on function public.previa_de_vencimentos(uuid, timestamptz) from public, anon;
grant execute on function public.previa_de_vencimentos(uuid, timestamptz) to authenticated;

create or replace function public.consumo_de_horas(p_contrato uuid, p_referencia date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c_sem_sessao   constant text := U&'sess\00E3o ausente';
  c_sem_args     constant text := U&'informe o contrato e a data de refer\00EAncia';
  c_sem_contrato constant text := U&'contrato n\00E3o encontrado';
  c_sem_ver_sup constant text := U&'voc\00EA n\00E3o tem acesso ao Suporte nesta empresa (ver_suporte)';
  v_uid       uuid := (select auth.uid());
  v_ct        public.contratos%rowtype;
  v_per       record;
  v_fech      public.contrato_fechamentos_horas%rowtype;
  v_consumido numeric;
  v_saldo     numeric;
  v_exc       numeric;
begin
  -- 0071 -- consumo de horas do contrato no periodo (7.2), atras de ver_suporte
  if v_uid is null then
    raise exception '%', c_sem_sessao using errcode = '28000';
  end if;
  if p_contrato is null or p_referencia is null then
    raise exception '%', c_sem_args using errcode = '22023';
  end if;
  select * into v_ct from public.contratos ct where ct.id = p_contrato;
  --  Contrato de OUTRA empresa e contrato INEXISTENTE: a MESMA resposta.
  if not found
     or not exists (select 1 from public.espaco_membros m
                     where m.espaco_id = v_ct.espaco_id and m.usuario_id = v_uid and m.ativo) then
    raise exception '%', c_sem_contrato using errcode = 'P0002';
  end if;
  --  A GUARDA DO VERBO, DEPOIS DA DE CONTRATO. `coalesce` pelo mesmo motivo
  -- de sempre: `null in (select ...)` e NULL e `if not NULL` nao levanta.
  if not coalesce(v_ct.espaco_id in (select public.espacos_onde_posso('ver_suporte'::public.permissao_cargo)), false) then
    raise exception '%', c_sem_ver_sup using errcode = '42501';
  end if;
  --  O NULO DA FRANQUIA E DADO: contrato sem pacote.
  if v_ct.horas_franquia_periodo is null then
    return pg_catalog.jsonb_build_object('tem_pacote', false);
  end if;
  select * into v_per from public.periodo_do_contrato(p_contrato, p_referencia);
  if v_per.periodo_inicio is null then
    return pg_catalog.jsonb_build_object('tem_pacote', true, 'fechado', false, 'periodo_inicio', null);
  end if;

  select * into v_fech from public.contrato_fechamentos_horas f
   where f.contrato_id = p_contrato and f.periodo_inicio = v_per.periodo_inicio and f.situacao = 'fechado';
  if found then
    return pg_catalog.jsonb_build_object(
      'tem_pacote', true, 'fechado', true,
      'periodo_inicio', v_per.periodo_inicio, 'periodo_fim', v_per.periodo_fim,
      'franquia_horas', v_fech.franquia_horas, 'consumido_horas', v_fech.consumido_horas,
      'saldo_disponivel_horas', v_fech.saldo_anterior_usado_horas,
      'excedente_horas', v_fech.excedente_horas, 'valor_excedente', v_fech.valor_excedente);
  end if;

  select coalesce(round(sum(a.minutos * a.fator_consumo) / 60.0, 2), 0) into v_consumido
    from public.apontamentos a join public.chamados ch on ch.id = a.chamado_id
   where ch.contrato_id = p_contrato and a.faturavel
     --  Chamado CANCELADO e servico nao prestado: nao consome o pacote (revisao da T5).
     and ch.status <> 'cancelado'
     and a.data_trabalho between v_per.periodo_inicio and v_per.periodo_fim;
  select coalesce(sum(f.saldo_gerado_horas
                      - coalesce((select sum(s.horas) from public.contrato_saldo_consumos s
                                   where s.fechamento_origem_id = f.id), 0)), 0)
    into v_saldo
    from public.contrato_fechamentos_horas f
   where f.contrato_id = p_contrato and f.situacao = 'fechado' and f.saldo_gerado_horas > 0
     and f.saldo_expira_apos >= v_per.periodo_fim and f.periodo_inicio < v_per.periodo_inicio;
  v_exc := greatest(v_consumido - v_ct.horas_franquia_periodo - v_saldo, 0);
  return pg_catalog.jsonb_build_object(
    'tem_pacote', true, 'fechado', false,
    'periodo_inicio', v_per.periodo_inicio, 'periodo_fim', v_per.periodo_fim,
    'franquia_horas', v_ct.horas_franquia_periodo, 'consumido_horas', v_consumido,
    'saldo_disponivel_horas', v_saldo, 'excedente_horas', v_exc,
    'valor_excedente', round(v_exc * v_ct.valor_hora_excedente, 2));
end $$;

revoke all on function public.consumo_de_horas(uuid, date) from public, anon;
grant execute on function public.consumo_de_horas(uuid, date) to authenticated;

create or replace function public.horas_a_faturar(p_espaco uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c_sem_sessao  constant text := U&'sess\00E3o ausente';
  c_sem_espaco  constant text := U&'informe a empresa';
  c_sem_vinculo constant text := U&'voc\00EA n\00E3o participa desta empresa';
  c_sem_alcada  constant text := U&'voc\00EA n\00E3o tem al\00E7ada para emitir faturas nesta empresa';
  c_sem_ver_fat constant text := U&'voc\00EA n\00E3o tem acesso ao Faturamento nesta empresa (ver_faturamento)';
  v_uid uuid := (select auth.uid());
begin
  -- 0071 -- horas e excedentes a faturar (9.4/10.5), atras de ver_faturamento
  if v_uid is null then
    raise exception '%', c_sem_sessao using errcode = '28000';
  end if;
  if p_espaco is null then
    raise exception '%', c_sem_espaco using errcode = '22023';
  end if;
  if not exists (select 1 from public.espaco_membros m
                  where m.espaco_id = p_espaco and m.usuario_id = v_uid and m.ativo) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;
  --  A GUARDA DO VERBO VEM ANTES DA DE ALCADA, e a ordem e a prova: um 42501
  -- de quem nao tem `ver_faturamento` so pode ter vindo daqui, e a mensagem o
  -- diz (a da alcada velha nao cita verbo nenhum).
  if not coalesce(p_espaco in (select public.espacos_onde_posso('ver_faturamento'::public.permissao_cargo)), false) then
    raise exception '%', c_sem_ver_fat using errcode = '42501';
  end if;
  if not coalesce(public.posso_no_setor(p_espaco, null::uuid, 'faturar'::public.permissao_cargo), false) then
    raise exception '%', c_sem_alcada using errcode = '42501';
  end if;
  return pg_catalog.jsonb_build_object(
    'valor_hora_avulsa', (select sc.valor_hora_avulsa from public.suporte_configuracoes sc where sc.espaco_id = p_espaco),
    'excedentes', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'fechamento_id', f.id, 'cliente_id', ct.cliente_id, 'cliente_nome', cl.nome,
               'contrato_id', ct.id, 'contrato_numero', ct.numero,
               'periodo_inicio', f.periodo_inicio, 'periodo_fim', f.periodo_fim,
               'excedente_horas', f.excedente_horas, 'valor_excedente', f.valor_excedente)
             order by cl.nome, f.periodo_inicio)
        from public.contrato_fechamentos_horas f
        join public.contratos ct on ct.id = f.contrato_id
        join public.clientes cl on cl.id = ct.cliente_id
       where f.espaco_id = p_espaco and f.situacao = 'fechado'
         and f.valor_excedente > 0 and f.fatura_item_id is null
         --  ESCOPO (revisao M11): a lista nao le mais do que `chamados_select` e
         -- `faturas_select` deixariam -- `tudo`, o setor do membro, ou sem setor.
         --  A perna `is null` e EXPLICITA: `null in (...)` e NULL e cortaria o
         -- contrato sem setor, que nao e de setor nenhum (0060:594).
         and ( p_espaco in (select public.espacos_escopo_tudo())
               or ct.setor_id is null
               or ct.setor_id in (select public.meus_setores()) )), '[]'::jsonb),
    'atendimentos', coalesce((
      select pg_catalog.jsonb_agg(s.x order by s.x ->> 'cliente_nome', (s.x ->> 'chamado_numero')::integer)
        from (select pg_catalog.jsonb_build_object(
                       'chamado_id', ch.id, 'chamado_numero', ch.numero, 'chamado_titulo', ch.titulo,
                       'cliente_id', ch.cliente_id, 'cliente_nome', cl.nome,
                       'minutos', sum(a.minutos),
                       'apontamento_ids', pg_catalog.jsonb_agg(a.id order by a.id)) as x
                from public.apontamentos a
                join public.chamados ch on ch.id = a.chamado_id
                join public.clientes cl on cl.id = ch.cliente_id
               where a.espaco_id = p_espaco and ch.contrato_id is null and a.faturavel
                 and a.fechamento_id is null and a.fatura_item_id is null
                 --  Chamado CANCELADO nao se fatura (revisao M13).
                 and ch.status <> 'cancelado'
                 and ( p_espaco in (select public.espacos_escopo_tudo())
                       or ch.setor_id in (select public.meus_setores()) )
               group by ch.id, ch.numero, ch.titulo, ch.cliente_id, cl.nome) s), '[]'::jsonb));
end $$;

revoke all on function public.horas_a_faturar(uuid) from public, anon;
grant execute on function public.horas_a_faturar(uuid) to authenticated;

--  AS DUAS QUE FALTAVAM NO INVENTARIO DA SPEC (onda de conserto, 24/09). Elas
-- sao PORTA LATERAL pelo mesmo motivo das sete acima: `security definer` roda
-- com a RLS fora do caminho, entao o BLOCO A acima nao as alcanca.
--   comissoes_do_espaco  <- 0055_vendas_fase2.sql:522-612
--   periodos_a_fechar    <- 0064_suporte.sql:2571-2631
--  Nenhuma das duas tinha linha de marcador: nelas ele nasce aqui, como
-- primeira linha depois do `begin`. O corpo e COPIA LITERAL do vivo; a unica
-- mudanca e a guarda do verbo, DEPOIS da guarda de vinculo/contrato.

--  `comissoes_do_espaco` (5.6) devolve `p.numero`, o NOME DO CLIENTE e
-- `base`/`percentual`/`valor` -- dinheiro de comissao. A guarda de hoje e so
-- sessao + vinculo + (a minha linha ou escopo `tudo`), e ela E O ESPELHO da
-- policy de `pedido_comissoes` que o BLOCO A acabou de pos atras de
-- `ver_vendas`: sem esta perna, a RPC continuaria entregando por fora o que a
-- policy passou a recusar.
create or replace function public.comissoes_do_espaco(p_espaco uuid)
returns table (
  pedido_id         uuid,
  numero            integer,
  cliente           text,
  beneficiario_id   uuid,
  base              numeric,
  percentual        numeric,
  valor             numeric,
  liberado          numeric,
  acima_da_politica boolean,
  cancelada_em      timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_sessao  constant text := U&'sess\00E3o ausente';
  c_sem_vinculo constant text := U&'voc\00EA n\00E3o participa desta empresa';
  c_sem_ver_ven constant text := U&'voc\00EA n\00E3o tem acesso a Vendas nesta empresa (ver_vendas)';

  v_uid uuid;
begin
  -- 0071 -- apuracoes de comissao do espaco (5.6), atras de ver_vendas
  -- GUARDA 1 -- sessao ausente: fail-closed, nunca `return` vazio silencioso.
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception '%', c_sem_sessao using errcode = '28000';
  end if;

  -- GUARDA 2 -- VINCULO ATIVO NO ESPACO PEDIDO. E ELA QUE IMPEDE ESTA FUNCAO DE
  -- SER UM LEITOR UNIVERSAL: `p_espaco` e PARAMETRO, e o parametro so serve
  -- depois desta guarda. Sem ela, `security definer` (que ignora RLS) leria o
  -- faturamento parcelado de QUALQUER empresa da instancia. Mesma defesa que
  -- `membros_do_espaco` usa desde a 0022 -- precedente, nao invencao.
  if not exists (
    select 1 from public.espaco_membros m
     where m.espaco_id = p_espaco and m.usuario_id = v_uid and m.ativo
  ) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;

  --  GUARDA 2b -- O VERBO, DEPOIS DA DE VINCULO. `coalesce` porque `p_espaco`
  -- nulo faria `in (select ...)` valer NULL e `if not NULL` NAO ENTRAR NO RAMO
  -- -- o molde do fail-open medido em 09/09. A mensagem cita o verbo: e o unico
  -- jeito de um teste distinguir ESTE 42501 do da guarda de vinculo.
  if not coalesce(p_espaco in (select public.espacos_onde_posso('ver_vendas'::public.permissao_cargo)), false) then
    raise exception '%', c_sem_ver_ven using errcode = '42501';
  end if;

  -- GUARDA 3 -- o recorte das linhas, com o MESMO predicado da policy de
  -- `pedido_comissoes`: a minha linha sempre, as dos outros so com escopo
  -- `tudo`. Um eixo, uma regra, dois lugares concordando.
  --
  -- O LIBERADO E DERIVADO AQUI, e nunca gravado (D3): a regra do rateio da
  -- comissao pelas parcelas existe UMA UNICA VEZ, dentro desta funcao.
  --   fatia_i = round(V * p_i / B, 2)   para i = 2..n
  --   fatia_1 = V - soma(fatia_2..fatia_n)
  -- O resto vai na PRIMEIRA -- mesma doutrina de `ratearParcelas` e da guarda 8
  -- de aprovar_pedido (0054:620-625). Com B = 0, liberado = 0, sem divisao.
  -- `coalesce` obrigatorio: a RPC NUNCA devolve nulo em `liberado`.
  return query
    select pc.pedido_id,
           p.numero,
           cl.nome,
           pc.beneficiario_id,
           pc.base,
           pc.percentual,
           pc.valor,
           coalesce((
             select sum(case when f.rn = 1
                             then pc.valor - (f.total_bruto - f.bruta)
                             else f.bruta end)
               from (
                 select pp.transacao_id,
                        row_number() over (order by pp.numero) as rn,
                        case when pc.base > 0
                             then round(pc.valor * pp.valor / pc.base, 2)
                             else 0::numeric end as bruta,
                        sum(case when pc.base > 0
                                 then round(pc.valor * pp.valor / pc.base, 2)
                                 else 0::numeric end) over () as total_bruto
                   from public.pedido_parcelas pp
                  where pp.espaco_id = pc.espaco_id and pp.pedido_id = pc.pedido_id
               ) f
               join public.transacoes t on t.id = f.transacao_id
              where t.efetivada
           ), 0)::numeric as liberado,
           pc.acima_da_politica,
           pc.cancelada_em
      from public.pedido_comissoes pc
      join public.pedidos p
        on p.espaco_id = pc.espaco_id and p.id = pc.pedido_id
      left join public.clientes cl
        on cl.espaco_id = p.espaco_id and cl.id = p.cliente_id
     where pc.espaco_id = p_espaco
       and ( pc.beneficiario_id = v_uid
             or p_espaco in (select public.espacos_escopo_tudo()) )
     order by p.numero;
end $$;

revoke all on function public.comissoes_do_espaco(uuid) from public, anon;
grant execute on function public.comissoes_do_espaco(uuid) to authenticated;

--  `periodos_a_fechar` (7.4) e do MESMO microprocesso de `consumo_de_horas`,
-- que o bloco acima poe atras de `ver_suporte` -- e a guarda dela hoje e so
-- sessao + contrato + vinculo ativo. Deixa-la de fora seria fechar a porta e
-- esquecer a janela ao lado: as duas leem o mesmo fechamento de horas.
create or replace function public.periodos_a_fechar(p_contrato uuid)
returns table (periodo_inicio date, periodo_fim date, situacao text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c_sem_sessao   constant text := U&'sess\00E3o ausente';
  c_sem_id       constant text := U&'informe o contrato';
  c_sem_contrato constant text := U&'contrato n\00E3o encontrado';
  c_sem_ver_sup  constant text := U&'voc\00EA n\00E3o tem acesso ao Suporte nesta empresa (ver_suporte)';
  v_uid   uuid := (select auth.uid());
  v_ct    public.contratos%rowtype;
  v_passo interval;
  v_k     integer := 0;
  v_sit   public.evento_fechamento;
  v_ini   date;
  v_n     integer := 0;
  v_hoje  date;
begin
  -- 0071 -- periodos de fechamento ainda abertos (7.4), atras de ver_suporte
  if v_uid is null then
    raise exception '%', c_sem_sessao using errcode = '28000';
  end if;
  if p_contrato is null then
    raise exception '%', c_sem_id using errcode = '22023';
  end if;
  select * into v_ct from public.contratos ct where ct.id = p_contrato;
  --  Contrato de OUTRA empresa e contrato INEXISTENTE: a MESMA resposta (C37b).
  if not found
     or not exists (select 1 from public.espaco_membros m
                     where m.espaco_id = v_ct.espaco_id and m.usuario_id = v_uid and m.ativo) then
    raise exception '%', c_sem_contrato using errcode = 'P0002';
  end if;
  --  A GUARDA DO VERBO, DEPOIS DA DE CONTRATO. `coalesce` pelo mesmo motivo de
  -- sempre: `null in (select ...)` e NULL e `if not NULL` nao levanta.
  if not coalesce(v_ct.espaco_id in (select public.espacos_onde_posso('ver_suporte'::public.permissao_cargo)), false) then
    raise exception '%', c_sem_ver_sup using errcode = '42501';
  end if;
  v_passo := public.passo_da_periodicidade(v_ct.periodicidade);
  --  O NULO DA FRANQUIA OU DO PASSO E DADO: sem pacote, nada a fechar.
  if v_ct.horas_franquia_periodo is null or v_passo is null then
    return;
  end if;
  --  O hoje DO ESPACO (revisao final, I1), e o FIM DO CONTRATO (I3): o laco para
  -- no primeiro periodo que comeca depois de `data_fim` -- esse periodo nao
  -- existe. O que CONTEM `data_fim` ainda entra. `data_fim` nula e dado: sem fim.
  v_hoje := public.hoje_no_espaco(v_ct.espaco_id);
  while ((v_ct.data_inicio + (v_k + 1) * v_passo)::date - 1) < v_hoje
        and (v_ct.data_fim is null or (v_ct.data_inicio + v_k * v_passo)::date <= v_ct.data_fim)
        and v_k <= 1200 and v_n < 120 loop
    --  `v_ini` e nao `periodo_inicio` no where: a coluna OUT tem o MESMO nome da
    -- coluna da tabela, e o plpgsql recusa a referencia ambigua em runtime.
    v_ini := (v_ct.data_inicio + v_k * v_passo)::date;
    periodo_inicio := v_ini;
    periodo_fim    := (v_ct.data_inicio + (v_k + 1) * v_passo)::date - 1;
    select f.situacao into v_sit from public.contrato_fechamentos_horas f
     where f.contrato_id = p_contrato and f.periodo_inicio = v_ini;
    if v_sit is distinct from 'fechado' then
      situacao := coalesce(v_sit::text, 'aberto');
      v_n := v_n + 1;
      return next;
    end if;
    v_sit := null;
    v_k := v_k + 1;
  end loop;
end $$;

revoke all on function public.periodos_a_fechar(uuid) from public, anon;
grant execute on function public.periodos_a_fechar(uuid) to authenticated;

-- === BLOCO E -- A CONCESSAO EM MASSA (D5) ==================================
-- ESTE BLOCO VEM ANTES DO GATILHO, E ISSO NAO E ESTILO. O gatilho do BLOCO F
-- e `before insert or update of permissoes` em `public.cargos`, e isto aqui e um
-- `update public.cargos`. Na ordem inversa, o gatilho dispararia sobre cada
-- cargo LEGADO no meio do backfill -- e um cargo legado com `faturar` e sem
-- `ver_faturamento` abortaria a migration inteira com 22023.
--
-- D5, LITERAL: NINGUEM PERDE ACESSO NO DEPLOY. A concessao vai para TODO
-- cargo, nao so para o Admin protegido -- e essa e a diferenca para o BLOCO 9
-- da 0068 (`where nivel = 1 and protegido`, 0068:2028-2036). Uma concessao so
-- ao Admin faria doze abas sumirem para todo funcionario no instante da
-- aplicacao. Apertar os verbos e ato do dono na tela Hierarquia, depois do
-- deploy (docs/PENDENTE-DO-DONO.md).
--
--  SAO NOVE CONCESSOES E UM BACKFILL DE IMPLICACAO: os oito `ver_<modulo>`,
-- mais `usar_consultor` (o `ver` do modulo Consultor), mais `gerir_pessoas`
-- para quem ja tem `gerir_cargos`. As duas ultimas entraram por decisao do dono
-- em 23/09, junto com a entrada de `gerir_cargos` na regra de coerencia.
--
--  IDEMPOTENTE por verbo (`not (permissoes @> array[...])`): reaplicar do zero
-- nao duplica nada.
--  Espaco criado DEPOIS nao depende deste bloco: `criar_espaco_empresa` grava
-- `enum_range(null::public.permissao_cargo)` no Admin desde a 0054 (0054:1168).

update public.cargos
   set permissoes = permissoes || array['ver_contas']::public.permissao_cargo[]
 where not (permissoes @> array['ver_contas']::public.permissao_cargo[]);

update public.cargos
   set permissoes = permissoes || array['ver_orcamento']::public.permissao_cargo[]
 where not (permissoes @> array['ver_orcamento']::public.permissao_cargo[]);

update public.cargos
   set permissoes = permissoes || array['ver_dre_analises']::public.permissao_cargo[]
 where not (permissoes @> array['ver_dre_analises']::public.permissao_cargo[]);

update public.cargos
   set permissoes = permissoes || array['ver_comercial']::public.permissao_cargo[]
 where not (permissoes @> array['ver_comercial']::public.permissao_cargo[]);

update public.cargos
   set permissoes = permissoes || array['ver_vendas']::public.permissao_cargo[]
 where not (permissoes @> array['ver_vendas']::public.permissao_cargo[]);

update public.cargos
   set permissoes = permissoes || array['ver_contratos']::public.permissao_cargo[]
 where not (permissoes @> array['ver_contratos']::public.permissao_cargo[]);

update public.cargos
   set permissoes = permissoes || array['ver_faturamento']::public.permissao_cargo[]
 where not (permissoes @> array['ver_faturamento']::public.permissao_cargo[]);

update public.cargos
   set permissoes = permissoes || array['ver_suporte']::public.permissao_cargo[]
 where not (permissoes @> array['ver_suporte']::public.permissao_cargo[]);

--  `usar_consultor` ENTRA NA MESMA CONCESSAO, e pelo MESMO D5 (decisao do dono,
-- 23/09). Ele e o `ver` do modulo Consultor, e a aba dele passa a ser governada
-- pelo verbo como as outras doze -- logo, sem esta linha, todo cargo legado
-- perderia o Consultor no instante da aplicacao. Apertar depois e ato do dono na
-- tela Hierarquia, como nos oito.
update public.cargos
   set permissoes = permissoes || array['usar_consultor']::public.permissao_cargo[]
 where not (permissoes @> array['usar_consultor']::public.permissao_cargo[]);

--  E `gerir_pessoas` PARA QUEM JA TEM `gerir_cargos`. Esta nao e concessao em
-- massa: e o BACKFILL DA IMPLICACAO que o BLOCO F passa a cobrar (decisao do
-- dono, 23/09 -- `gerir_cargos` saiu da lista de excecoes). Sem ela, todo cargo
-- legado com `gerir_cargos` e sem `gerir_pessoas` sobreviveria a migration e
-- ficaria IMPOSSIVEL DE SALVAR na tela dali em diante (22023).
--  ELA VEM DEPOIS DAS NOVE ACIMA e ANTES do gatilho, pela mesma razao de ordem
-- do cabecalho deste bloco.
update public.cargos
   set permissoes = permissoes || array['gerir_pessoas']::public.permissao_cargo[]
 where permissoes @> array['gerir_cargos']::public.permissao_cargo[]
   and not (permissoes @> array['gerir_pessoas']::public.permissao_cargo[]);

-- === BLOCO F -- O GATILHO DE COERENCIA (Vhsys) =============================
--  A REGRA: acao sem o `ver` do modulo dela e cargo invalido. A tela marca o
-- `ver` sozinha (`fecharCoerencia`, app/src/lib/permissoes.ts); o banco e a
-- porta, e recusa com 22023.
--  FONTE DA VERDADE DA LISTA: o mesmo mapa de `MODULOS` no cliente. Modulo cujo
-- `ver` e null (Lancamentos) nao entra -- nao ha o que exigir.
--
-- O MODULO `Equipe` ENTRA NA LISTA, COM UMA ACAO SO. Decisao do dono em 23/09,
-- revertendo a excecao que a versao anterior deste bloco tinha: `gerir_cargos`
-- PASSA a exigir `gerir_pessoas`. No cliente a excecao que sobra mora em
-- `ACOES_SEM_VER` (`['gerir_categorias']`), e e uma so.
--
--  `gerir_categorias` CONTINUA FORA: categorias sao BASE (spec 4.2). Quem cria
-- categoria do setor nao precisa ver a aba Equipe.
--
--  `gerir_cargos` ENTRA. O que tornava a exigencia perigosa era o cargo LEGADO
-- com `gerir_cargos` e sem `gerir_pessoas`, que sobreviveria a migration e
-- ficaria impossivel de salvar (22023) -- e o conserto na tela seria
-- `fecharCoerencia` concedendo `gerir_pessoas` sozinha, alargando alcada sem
-- decisao do dono. O BLOCO E agora faz esse backfill EXPLICITAMENTE, na mesma
-- transacao e ANTES deste gatilho: a alcada alargada passou a ser ato declarado
-- da migration, e nao efeito colateral da tela.
--
--  `coalesce(new.permissoes, '{}')`: array nulo nao pode virar fail-open --
-- `null && array[...]` e NULL, e `if NULL then raise` nao entra no ramo. Aqui o
-- coalesce e o que garante que a comparacao seja sempre booleana de verdade.
create or replace function public.tg_cargos_coerencia_de_modulo()
returns trigger
language plpgsql
set search_path = ''
as $fn$
declare
  c_msg  constant text := U&'este cargo tem uma a\00E7\00E3o de um m\00F3dulo sem o verbo de ver esse m\00F3dulo: ';
  v_perm public.permissao_cargo[] := coalesce(new.permissoes, '{}'::public.permissao_cargo[]);
  v_m    record;
begin
  -- 0071 -- acao sem o verbo de leitura do modulo e cargo invalido
  --  O MARCADOR VAI AQUI, DEPOIS DO `begin`, e nao no `declare`: e a regra do
  -- cabecalho desta migration, e e onde D1 e o teste de sobrecarga o procuram.
  for v_m in
    select * from (values
      ('Contas',          'ver_contas'::public.permissao_cargo,
         array['baixar_titulo','conciliar_banco']::public.permissao_cargo[]),
      ('Comercial',       'ver_comercial'::public.permissao_cargo,
         array['gerir_clientes']::public.permissao_cargo[]),
      ('Vendas',          'ver_vendas'::public.permissao_cargo,
         array['aprovar_desconto']::public.permissao_cargo[]),
      ('Contratos',       'ver_contratos'::public.permissao_cargo,
         array['gerir_contratos']::public.permissao_cargo[]),
      ('Faturamento',     'ver_faturamento'::public.permissao_cargo,
         array['faturar','creditar_fatura']::public.permissao_cargo[]),
      ('Suporte',         'ver_suporte'::public.permissao_cargo,
         array['atender_chamados','gerir_suporte']::public.permissao_cargo[]),
      -- A LINHA DE `Equipe` TEM UMA ACAO SO, e a que FALTA nela e o ponto:
      -- `gerir_categorias` NAO esta aqui de proposito (categorias sao base), e
      -- `gerir_cargos` esta. Sao SETE modulos nesta tabela.
      ('Equipe',          'gerir_pessoas'::public.permissao_cargo,
         array['gerir_cargos']::public.permissao_cargo[])
    ) as m(modulo, ver, acoes)
  loop
    if v_perm && v_m.acoes and not (v_perm @> array[v_m.ver]) then
      raise exception '%', c_msg || v_m.modulo || ' (falta ' || v_m.ver::text || ')'
        using errcode = '22023';
    end if;
  end loop;
  return new;
end
$fn$;

--  SEM GRANT PARA NINGUEM, e a convencao e medida: `0069:171-174` faz o mesmo
-- com `tg_transacoes_trava_com_baixa()`. Gatilho nao precisa de `execute` -- o
-- privilegio e conferido no `create trigger`, nunca no disparo --, e o `revoke` e
-- obrigatorio porque toda funcao NASCE com `execute` para `PUBLIC`, o que inclui
-- `anon`. Chamada direta de uma funcao `returns trigger` fora de gatilho morre
-- com 0A000, entao nao e buraco; e superficie nao qualificada, e a assercao F2
-- abaixo recusa que ela volte.
--  `authenticated` ENTRA NO REVOKE, e isso foi MEDIDO NA APLICACAO de 24/09.
-- Com `from public, anon` apenas, a F2 abaixo ABORTOU a migration inteira em
-- producao: `has_function_privilege('authenticated', ...)` continuava true.
-- O motivo e o martelo de privilegios padrao da 0016 (`alter default privileges
-- ... grant execute on functions to authenticated`): a funcao nasce com um grant
-- EXPLICITO para `authenticated`, que o revoke de PUBLIC nao alcanca. O PGlite
-- nao reproduz esse estado, entao a suite local ficava verde -- foi o bloco G,
-- rodando contra o banco real, que pegou. A 0069:174 tem a mesma omissao no
-- `tg_transacoes_trava_com_baixa` e por isso aquela funcao esta chamavel hoje:
-- divida registrada, migration aplicada e imutavel.
revoke all on function public.tg_cargos_coerencia_de_modulo() from public, anon, authenticated;

comment on function public.tg_cargos_coerencia_de_modulo() is
  U&'Recusa (22023) um cargo que tenha uma a\00E7\00E3o de um m\00F3dulo sem o verbo de leitura daquele m\00F3dulo. Espelho da regra que `fecharCoerencia` (app/src/lib/permissoes.ts) aplica na tela. S\00E3o SETE m\00F3dulos: os seis com `ver_<modulo>` mais Equipe, onde `gerir_cargos` exige `gerir_pessoas` (decis\00E3o do dono, 23/09). A \00FAnica a\00E7\00E3o de fora \00E9 `gerir_categorias`, porque categorias s\00E3o base.';

drop trigger if exists trg_cargos_coerencia_de_modulo on public.cargos;
create trigger trg_cargos_coerencia_de_modulo
  before insert or update of permissoes on public.cargos
  for each row execute function public.tg_cargos_coerencia_de_modulo();

-- === BLOCO G -- AS ASSERCOES. SEMPRE O ULTIMO EXECUTAVEL ===================
--  Elas ABORTAM a transacao: nenhuma rede do modelo cai em silencio.
--
--  ATE AQUI a migration teve um bloco PARCIAL por passada (Tasks 3, 4, 5 e 6),
-- cada um aferindo so os objetos que ja existiam naquele momento
-- (docs/HARNESS.md:175-191). Este e o COMPLETO, e substitui o ultimo parcial:
-- ele cobre tudo o que os parciais cobriam, mais E, F e o backfill.
--
--  ORDEM INTERNA: as ancoras positivas (o objeto EXISTE, com a forma esperada)
-- vem antes das negativas (a perna que NAO pode estar la). Uma negativa
-- sozinha conta zero tambem quando o objeto sumiu.
do $$
declare
  v_n     integer;
  v_falta text;
  --  O PADRAO DE POSICAO, MONTADO UMA VEZ SO. Ele nao pergunta se o verbo
  -- APARECE no predicado -- pergunta se a perna dele e um `AND` DE TOPO, logo
  -- depois da perna de `espacos_meus`. Presenca nao e posicao: uma perna escrita
  -- com `or` mencionaria o verbo do mesmo jeito e seria fail-open TOTAL.
  --  `%s` e trocado pelo verbo. O `\s+` em vez de espaco literal e tolerancia
  -- ao deparser: `pg_get_expr` e quem escreve este texto, e a producao (17.6) nao
  -- e a mesma versao do PGlite (18.3). MEDIDO em 23/09 no PGlite: ele emite
  -- `(espaco_id IN ( SELECT espacos_meus() AS espacos_meus)) AND (espaco_id IN
  -- ( SELECT espacos_onde_posso('ver_contas'::permissao_cargo) ...`, SEM prefixo
  -- de schema -- por isso o `(public\.)?` opcional, como em A3.
  c_pos constant text :=
    'espacos_meus\(\)\s+AS\s+espacos_meus\)\)\s+AND\s+\(espaco_id\s+IN\s+\(\s*SELECT\s+(public\.)?espacos_onde_posso\(''%s''::';
begin
  -- G1. Os 27 valores do enum. A 0070 poe os oito; esta conta e o guarda de que
  -- a 0071 nao esta rodando sobre um banco que perdeu a 0070 pelo caminho.
  select count(*) into v_n from unnest(enum_range(null::public.permissao_cargo));
  if v_n <> 27 then
    raise exception '0071 G1: esperava 27 valores em permissao_cargo, achei %', v_n;
  end if;

  -- A1. As DEZ policies do BLOCO A existem, CADA UMA NA SUA TABELA.
  --  O par (tabela, policy) e nao so o nome: nome de policy e unico por TABELA,
  -- nao por schema. Contando so por nome, uma policy homonima numa tabela
  -- qualquer entraria na conta e poderia mascarar a AUSENCIA de uma destas.
  --  AS QUATRO DA ONDA DE 24/09 ENTRAM AQUI: `pedido_comissoes` (dinheiro de
  -- comissao) e as tres filhas de fechamento de horas, que a secao 5.2 da spec nao
  -- inventariava e que ficaram planas atras de um verbo que a fase promete.
  select count(*) into v_n from pg_policies p
   where p.schemaname = 'public'
     and (p.tablename, p.policyname) in (
           ('pedidos',                    'pedidos_select'),
           ('pedido_comissoes',           'pedido_comissoes_select'),
           ('contratos',                  'contratos_select'),
           ('oportunidades',              'oportunidades_select'),
           ('contrato_aditivos',          'contrato_aditivos_select'),
           ('contrato_cobrancas',         'contrato_cobrancas_select'),
           ('contrato_assinaturas',       'contrato_assinaturas_select'),
           ('contrato_fechamentos_horas', 'contrato_fechamentos_horas_select'),
           ('contrato_saldo_consumos',    'contrato_saldo_consumos_select'),
           ('contrato_fechamento_eventos','contrato_fechamento_eventos_select'));
  if v_n <> 10 then
    raise exception '0071 A1: esperava 10 policies no BLOCO A, achei %', v_n;
  end if;

  -- A2. As QUATRO que cobram verbo cobram O verbo certo, E EM `AND` DE TOPO.
  for v_falta in
    select x.policyname from (values
      ('pedidos',          'pedidos_select',          'ver_vendas'),
      ('pedido_comissoes', 'pedido_comissoes_select', 'ver_vendas'),
      ('contratos',        'contratos_select',        'ver_contratos'),
      ('oportunidades',    'oportunidades_select',    'ver_comercial')
    ) as x(tablename, policyname, verbo)
    where not exists (
      select 1 from pg_policies p
       where p.schemaname = 'public'
         and (p.tablename, p.policyname) = (x.tablename, x.policyname)
         and p.qual ~ replace(c_pos, '%s', x.verbo))
  loop
    raise exception '0071 A2: a policy % nao poe a perna do verbo em AND de topo, logo depois de espacos_meus', v_falta;
  end loop;

  -- A3. As TRES filhas de contrato delegam ao pai, POR contrato_id.
  --  REGEX, E NAO `like` COM O PREFIXO DE SCHEMA: `pg_get_expr` descompila o
  -- predicado SEM o prefixo de schema quando `public` esta no `search_path`,
  -- entao o `like` com prefixo acha ZERO, o `raise` dispara e a 0071 INTEIRA
  -- rola de volta. `\m` e `\M` sao as fronteiras de palavra: casam `contratos` e
  -- `public.contratos`, e nao casam `contratos_lixo` nem `xcontratos`.
  --  `contrato_id` NO PADRAO, E NAO SO O NOME DA TABELA: um `exists (select 1
  -- from public.contratos)` SEM correlacao tambem nomeia `contratos` e tambem
  -- delega a policy dela -- so que devolve TRUE para qualquer filha assim que o
  -- usuario alcance UM contrato qualquer, o que e o oposto do recorte.
  select count(*) into v_n from pg_policies p
   where p.schemaname = 'public'
     and (p.tablename, p.policyname) in (
           ('contrato_aditivos',    'contrato_aditivos_select'),
           ('contrato_cobrancas',   'contrato_cobrancas_select'),
           ('contrato_assinaturas', 'contrato_assinaturas_select'))
     and p.qual ~* '\m(public\.)?contratos\M'
     and p.qual ~* '\mcontrato_id\M';
  if v_n <> 3 then
    raise exception '0071 A3: esperava 3 filhas de contrato delegando ao pai POR contrato_id, achei %', v_n;
  end if;

  -- A3b. AS TRES FILHAS DE FECHAMENTO DE HORAS TAMBEM DELEGAM A `contratos`,
  -- por `contrato_id` (onda de 24/09). Mesma regex de A3, e pelos mesmos dois
  -- motivos: o prefixo de schema que `pg_get_expr` omite, e a CORRELACAO -- um
  -- `exists (select 1 from public.contratos)` solto tambem nomearia a tabela e
  -- devolveria TRUE assim que o usuario alcancasse UM contrato qualquer.
  --  NAS DUAS QUE NAO TEM `contrato_id` a correlacao passa por
  -- `contrato_fechamentos_horas`, e o `contrato_id` do padrao e o do ULTIMO
  -- salto (f.contrato_id = c.id) -- o mesmo par que A3 mede, um andar acima.
  select count(*) into v_n from pg_policies p
   where p.schemaname = 'public'
     and (p.tablename, p.policyname) in (
           ('contrato_fechamentos_horas',  'contrato_fechamentos_horas_select'),
           ('contrato_saldo_consumos',     'contrato_saldo_consumos_select'),
           ('contrato_fechamento_eventos', 'contrato_fechamento_eventos_select'))
     and p.qual ~* '\m(public\.)?contratos\M'
     and p.qual ~* '\mcontrato_id\M'
     and p.qual !~* '\mespacos_onde_posso\M';
  if v_n <> 3 then
    raise exception '0071 A3b: esperava 3 filhas de fechamento delegando a contratos POR contrato_id e SEM verbo proprio, achei %', v_n;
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

  -- B1. As SEIS policies do BLOCO B existem, CADA UMA NA SUA TABELA, e cobram
  -- O verbo certo EM `AND` DE TOPO. O par (tabela, policy) pelo mesmo motivo de
  -- A1: nome de policy e unico por TABELA, nao por schema.
  --  `fatura_tributos` entrou na onda de 24/09: a apuracao espelhava as pernas
  -- de escopo de `faturas` SEM a do verbo, e a primeira delas liberava sozinha.
  for v_falta in
    select x.policyname from (values
      ('faturas',         'faturas_select',         'ver_faturamento'),
      ('fatura_itens',    'fatura_itens_select',    'ver_faturamento'),
      ('fatura_tributos', 'fatura_tributos_select', 'ver_faturamento'),
      ('chamados',        'chamados_select',        'ver_suporte'),
      ('orcamentos',      'orcamentos_select',      'ver_orcamento'),
      ('metas',           'metas_select',           'ver_orcamento')
    ) as x(tablename, policyname, verbo)
    where not exists (
      select 1 from pg_policies p
       where p.schemaname = 'public'
         and (p.tablename, p.policyname) = (x.tablename, x.policyname)
         and p.qual ~ replace(c_pos, '%s', x.verbo))
  loop
    raise exception '0071 B1: a policy % nao poe a perna do verbo em AND de topo, logo depois de espacos_meus', v_falta;
  end loop;

  -- B2. `fatura_itens_select` continua chamando `fatura_emitida_por_mim` e NAO
  -- nomeia `faturas` -- se alguem trocar a funcao por um `exists` sobre
  -- `public.faturas`, o ciclo faturas <-> fatura_itens volta e derruba as duas
  -- leituras com 42P17 EM RUNTIME, sem que nenhum `create policy` reclame
  -- (0060:2043-2050).
  --  REGEX E NAO `like` COM PREFIXO DE SCHEMA, pelo motivo de A3, e com as DUAS
  -- fronteiras (`\m` e `\M`): sem a da esquerda, `!~* 'faturas\M'` tambem casaria
  -- `xfaturas`; com as duas, a negativa mede o que promete. `fatura_itens` e
  -- `fatura_emitida_por_mim` continuam de fora por construcao.
  --  ANCORA POSITIVA no MESMO predicado: a policy existe e chama a funcao. Sem
  -- ela, a negativa contaria 1 tambem numa policy apagada.
  select count(*) into v_n from pg_policies p
   where p.schemaname = 'public'
     and (p.tablename, p.policyname) = ('fatura_itens', 'fatura_itens_select')
     and p.qual ~* '\mfatura_emitida_por_mim\M'
     and p.qual !~* '\m(public\.)?faturas\M';
  if v_n <> 1 then
    raise exception '0071 B2: fatura_itens_select nao chama mais fatura_emitida_por_mim, ou voltou a nomear faturas (ciclo 42P17)';
  end if;

  -- B3. AS TRES FILHAS QUE DELEGAM CONTINUAM SEM O VERBO. `fatura_creditos`,
  -- `chamado_interacoes` e `aportes` alcancam pelo pai; um verbo repetido nelas
  -- seria uma SEGUNDA escrita da mesma regra, e e assim que duas regras divergem.
  --  A ANCORA POSITIVA E O CONSERTO DE UM VERDE FALSO MEDIDO: a versao
  -- anterior contava as que TINHAM `espacos_onde_posso` e exigia zero -- e zero
  -- e tambem o que se conta quando a policy NAO EXISTE (o revisor apagou
  -- `aportes_select` antes da 0071 e a assercao passou). Aqui as tres primeiro
  -- tem de EXISTIR e DELEGAR ao pai, pela coluna de correlacao; so depois vem a
  -- negativa.
  select count(*) into v_n from pg_policies p
   where p.schemaname = 'public'
     and ( ((p.tablename, p.policyname) = ('fatura_creditos', 'fatura_creditos_select')
            and p.qual ~* '\m(public\.)?faturas\M' and p.qual ~* '\mfatura_id\M')
        or ((p.tablename, p.policyname) = ('chamado_interacoes', 'chamado_interacoes_select')
            and p.qual ~* '\m(public\.)?chamados\M' and p.qual ~* '\mchamado_id\M')
        or ((p.tablename, p.policyname) = ('aportes', 'aportes_select')
            and p.qual ~* '\m(public\.)?metas\M' and p.qual ~* '\mmeta_id\M') )
     and p.qual !~* '\mespacos_onde_posso\M';
  if v_n <> 3 then
    raise exception '0071 B3: esperava 3 filhas delegando ao pai e SEM perna de verbo propria, achei %', v_n;
  end if;

  -- C1. As CINCO policies de cadastro existem, CADA UMA NA SUA TABELA, e cobram
  -- o verbo do MODULO DONO em `AND` de topo. O par (tabela, policy) pelo motivo
  -- de A1: nome de policy e unico por TABELA, nao por schema.
  --  O PADRAO E A CHAMADA EM POSICAO, E NAO O NOME DO VERBO SOLTO. Com
  -- `like '%ver_contas%'` um predicado que apenas MENCIONE o texto -- um
  -- comentario, um `or true` ao lado, uma coluna homonima -- passaria verde sem
  -- governar nada.
  --  AS DUAS DA ONDA DE 24/09 ENTRAM AQUI: `cliente_documentos` (o CPF/CNPJ) e
  -- `cliente_contatos` (nome, e-mail, telefone e cargo). Em `cliente_contatos` o
  -- padrao afere `ver_comercial`, que e o PRIMEIRO ramo da uniao de tres verbos:
  -- o que se mede e a POSICAO da perna, e ela e a mesma para os tres.
  for v_falta in
    select x.policyname from (values
      ('contas',             'contas_select',             'ver_contas'),
      ('fornecedores',       'fornecedores_select',       'ver_contas'),
      ('clientes',           'clientes_select',           'ver_comercial'),
      ('cliente_documentos', 'cliente_documentos_select', 'ver_comercial'),
      ('cliente_contatos',   'cliente_contatos_select',   'ver_comercial')
    ) as x(tablename, policyname, verbo)
    where not exists (
      select 1 from pg_policies p
       where p.schemaname = 'public'
         and (p.tablename, p.policyname) = (x.tablename, x.policyname)
         and p.qual ~ replace(c_pos, '%s', x.verbo))
  loop
    raise exception '0071 C1: a policy % nao poe a perna do verbo do modulo dono em AND de topo', v_falta;
  end loop;

  -- C2. As tres views existem, NAO sao security_invoker, SAO security_barrier, e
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
     and b.relname = case c.relname
                       when 'contas_para_escolha'    then 'contas'
                       when 'contratos_para_escolha' then 'contratos'
                       else 'clientes' end
   where n.nspname = 'public' and c.relkind = 'v'
     and c.relname in ('contas_para_escolha','clientes_para_escolha','contratos_para_escolha')
     and c.relowner = b.relowner
     and not exists (select 1 from unnest(coalesce(c.reloptions, '{}')) as o(opcao)
                      where o.opcao ~* '^security_invoker=(true|on|yes|1)$')
     and exists (select 1 from unnest(coalesce(c.reloptions, '{}')) as o(opcao)
                  where o.opcao ~* '^security_barrier=(true|on|yes|1)$');
  if v_n <> 3 then
    raise exception '0071 C2: esperava 3 views de escolha COM security_barrier, SEM security_invoker e do mesmo dono da tabela base, achei %', v_n;
  end if;

  -- C3. O grant fino pegou: `authenticated` le, `anon` nao. As duas pernas, e
  -- nao so a de `anon`: sem a segunda, um `revoke` largo demais passaria verde
  -- e o picker ficaria vazio em producao.
  if has_table_privilege('anon', 'public.contas_para_escolha', 'select')
     or has_table_privilege('anon', 'public.clientes_para_escolha', 'select')
     or has_table_privilege('anon', 'public.contratos_para_escolha', 'select') then
    raise exception '0071 C3: as views de escolha ficaram legiveis por anon';
  end if;
  if not has_table_privilege('authenticated', 'public.contas_para_escolha', 'select')
     or not has_table_privilege('authenticated', 'public.clientes_para_escolha', 'select')
     or not has_table_privilege('authenticated', 'public.contratos_para_escolha', 'select') then
    raise exception '0071 C3b: authenticated nao le as views de escolha';
  end if;
  --  E SO `select`: as tres sao AUTO-ATUALIZAVEIS, e escrita por aqui passaria
  -- por cima de `contas_update`/`clientes_update`/`contratos_update`, do grant de
  -- coluna de `tem_documento` (0055:769-782) e, em `contratos`, das RPCs que
  -- carimbam `numero` e `status` (0057).
  --  E `anon` ENTRA NA MESMA CONTA: o `revoke all ... from public, anon` acima e
  -- quem o tira, e ele nao e redundante com a checagem de `select` da C3 --
  -- `revoke select` e `revoke insert` sao verbos diferentes, e um `grant` largo
  -- futuro poderia devolver a escrita sem devolver a leitura.
  select count(*) into v_n
    from (values ('authenticated'), ('anon')) as papel(nome)
    cross join (values ('public.contas_para_escolha'),
                       ('public.clientes_para_escolha'),
                       ('public.contratos_para_escolha')) as v(rel)
    cross join (values ('insert'), ('update'), ('delete')) as verbo(nome)
   where has_table_privilege(papel.nome, v.rel, verbo.nome);
  if v_n <> 0 then
    raise exception '0071 C3c: % privilegios de escrita sobraram nas views de escolha -- escrita por tabela interposta', v_n;
  end if;

  -- C4. As COLUNAS das tres views sao EXATAMENTE as declaradas -- a LISTA
  -- INTEIRA, na ordem, e nao so a ausencia de intrusa.
  --  CONTAR SO O QUE SOBRA NAO BASTA: uma view reduzida a `id` tem ZERO colunas
  -- fora da lista e passaria verde, levando junto o picker (sem `nome` nao se
  -- escolhe nada), o aviso "Cliente sem documento" e o `pedido_id` que amarra o
  -- contrato ao pedido. Comparar o `string_agg` pega os dois lados: coluna a
  -- mais (saldo, limite, documento, contato, valor do contrato) e coluna a menos.
  select count(*) into v_n
    from (select c.relname,
                 string_agg(a.attname, ',' order by a.attnum) as lista
            from pg_class c
            join pg_namespace n on n.oid = c.relnamespace
            join pg_attribute a on a.attrelid = c.oid
           where n.nspname = 'public' and c.relkind = 'v'
             and c.relname in ('contas_para_escolha','clientes_para_escolha',
                               'contratos_para_escolha')
             and a.attnum > 0 and not a.attisdropped
           group by c.relname) x
   where (x.relname = 'contas_para_escolha'    and x.lista = 'id,espaco_id,nome,tipo,arquivada')
      or (x.relname = 'clientes_para_escolha'  and x.lista = 'id,espaco_id,nome,tem_documento')
      or (x.relname = 'contratos_para_escolha' and x.lista = 'id,espaco_id,pedido_id,numero,status,cliente_id,setor_id,politica_sla_id');
  if v_n <> 3 then
    raise exception '0071 C4: a lista de colunas das views de escolha mudou -- esperava as 3 exatas, casei %', v_n;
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
     and p.qual ~* '\m(public\.)?contas\M'
     and p.qual ~* '\mconta_id\M'
     and p.qual !~* '\mespacos_onde_posso\M';
  if v_n <> 1 then
    raise exception '0071 C5: conciliacoes_select parou de delegar a contas POR conta_id, ou ganhou perna de verbo propria';
  end if;

  -- D1. As NOVE funcoes tem o marcador `-- 0071 ` NA PRIMEIRA LINHA DO CORPO --
  -- posicao, e nao presenca.
  --  PRESENCA EM QUALQUER LUGAR NAO BASTA: um `-- 0071 ` largado no meio de um
  -- comentario de trinta linhas satisfaria `prosrc like '%-- 0071 %'` sem dizer
  -- nada sobre a republicacao. A regra do cabecalho desta migration e "primeira
  -- linha do corpo", e e ela que se afere.
  --  DUAS FORMAS, porque ha dois tipos de corpo: `language sql`
  -- (`saldo_efetivado_da_conta`) comeca a valer na PRIMEIRA linha nao vazia;
  -- `language plpgsql` tem `declare` antes, e ali a primeira linha do corpo e a
  -- que vem logo DEPOIS do `begin`.
  select count(*) into v_n from (
    select (select array_agg(btrim(l) order by ord)
              from unnest(regexp_split_to_array(p.prosrc, E'\n'))
                   with ordinality as t(l, ord)
             where btrim(l) <> '') as linhas
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('saldo_efetivado_da_conta','posicao_de_caixa','titulos_por_faixa',
                         'projecao_de_caixa','previa_de_vencimentos','consumo_de_horas',
                         'horas_a_faturar','comissoes_do_espaco','periodos_a_fechar')) c
   where c.linhas[1] like '-- 0071 %'
      or c.linhas[array_position(c.linhas, 'begin') + 1] like '-- 0071 %';
  if v_n <> 9 then
    raise exception '0071 D1: esperava 9 funcoes com o marcador -- 0071 na PRIMEIRA linha do corpo, achei %', v_n;
  end if;

  -- D1b. E UMA ASSINATURA SO POR NOME. A D1 conta linhas de `pg_proc` com o
  -- marcador: uma sobrecarga NOVA (assinatura errada) tambem carregaria o
  -- marcador e a contagem passaria de 7 -- mas uma sobrecarga que ficou com a
  -- regra VELHA nao tem marcador nenhum e a D1 sozinha nao a enxerga. Esta conta
  -- os nomes, com marcador ou sem.
  select count(*) into v_n from (
    select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('saldo_efetivado_da_conta','posicao_de_caixa','titulos_por_faixa',
                         'projecao_de_caixa','previa_de_vencimentos','consumo_de_horas',
                         'horas_a_faturar','comissoes_do_espaco','periodos_a_fechar')
     group by p.proname having count(*) <> 1) x;
  if v_n <> 0 then
    raise exception '0071 D1b: % das 9 RPCs tem mais de uma assinatura viva (sobrecarga)', v_n;
  end if;

  -- D2. A checagem do verbo esta em CODIGO, nao em comentario. O recorte e
  -- linha a linha jogando fora o que comeca com `--` (Global Constraint: busca
  -- textual em prosrc MEDE COMENTARIO junto do codigo).
  select count(*) into v_n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('saldo_efetivado_da_conta','posicao_de_caixa','titulos_por_faixa',
                       'projecao_de_caixa','previa_de_vencimentos','consumo_de_horas',
                       'horas_a_faturar','comissoes_do_espaco','periodos_a_fechar')
     and exists (select 1 from regexp_split_to_table(p.prosrc, E'\n') as linha
                  where linha ~ 'espacos_onde_posso' and linha !~ '^\s*--');
  if v_n <> 9 then
    raise exception '0071 D2: so % das 9 RPCs consultam espacos_onde_posso em codigo', v_n;
  end if;

  -- D3. AS OITO QUE LEVANTAM levantam DENTRO de `coalesce(..., false)`. Sem o
  -- `coalesce`, argumento nulo faz `in (select ...)` valer NULL, `if not NULL`
  -- nao entra no ramo e a guarda vira FAIL-OPEN (medido em 09/09). A nona,
  -- `saldo_efetivado_da_conta`, e perna de FILTRO e nao entra nesta conta.
  --  ANINHAMENTO REAL, E NAO DUAS PALAVRAS NA MESMA LINHA: o `[^)]*` entre
  -- `coalesce(` e `espacos_onde_posso(` exige que NENHUM parentese tenha fechado
  -- no caminho -- e o que separa
  -- `coalesce(x in (select espacos_onde_posso(...)), false)` de
  -- `coalesce(a, b) and espacos_onde_posso(...)`, que o `.*` aceitaria.
  --  E O PADRAO COBRA O SEGUNDO ARGUMENTO, `false`, ate o fecho do `coalesce`.
  -- MUTACAO MEDIDA (Codex, 23/09): trocando `, false)` por `, true)` na guarda de
  -- `posicao_de_caixa`, a versao anterior desta assercao PASSAVA -- e um
  -- `coalesce(..., true)` e exatamente o FAIL-OPEN que o `coalesce` existe para
  -- fechar: com argumento nulo a chamada vale NULL, o coalesce devolve TRUE, o
  -- `if not TRUE` nao entra no ramo e qualquer um passa. Medir so a presenca do
  -- `coalesce` mede a forma, nao a garantia.
  --  E A LINHA E RECORTADA NO `--` ANTES DA REGEX: um `-- coalesce(
  -- espacos_onde_posso(..., false)` de comentario inline, no fim de uma linha de
  -- codigo qualquer, satisfaria a busca sem que o codigo fizesse nada disso.
  select count(*) into v_n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('posicao_de_caixa','titulos_por_faixa','projecao_de_caixa',
                       'previa_de_vencimentos','consumo_de_horas','horas_a_faturar',
                       'comissoes_do_espaco','periodos_a_fechar')
     and exists (select 1 from regexp_split_to_table(p.prosrc, E'\n') as linha
                  where split_part(linha, '--', 1)
                        ~ 'coalesce\s*\([^)]*espacos_onde_posso\s*\(.*\)\s*,\s*false\s*\)');
  if v_n <> 8 then
    raise exception '0071 D3: so % das 8 RPCs que levantam checam o verbo dentro de coalesce(..., false)', v_n;
  end if;

  -- E1. TODO cargo com os oito `ver` (D5) -- ninguem perde acesso no deploy.
  --  ZERO CARGOS PASSA POR VACUIDADE, e isso e deliberado: banco recem-criado
  -- (o do PGlite, ou uma instancia nova) legitimamente nao tem cargo nenhum, e
  -- abortar ali seria recusar a propria migration. A ancora positiva desta
  -- promessa vive no teste, que semeia cargos LEGADOS na 0070 e so entao aplica
  -- a 0071 (app/tests/migration-0071-coerencia.spec.ts).
  select count(*) into v_n from public.cargos
   where not (permissoes @> array['ver_contas','ver_orcamento','ver_dre_analises',
                                  'ver_comercial','ver_vendas','ver_contratos',
                                  'ver_faturamento','ver_suporte']::public.permissao_cargo[]);
  if v_n <> 0 then
    raise exception '0071 E1: % cargos ficaram sem algum verbo ver_<modulo>', v_n;
  end if;

  -- E2. `ver_dre_analises`, nomeado sozinho -- e a assercao NAO e redundante.
  --  Ele e o unico dos oito que nao entra em policy nenhuma, em view nenhuma e
  -- na tabela do gatilho: DRE e Analises somam `transacoes`, que continua
  -- recortada so por escopo. O ponto de aplicacao dele nesta migration e a
  -- concessao do BLOCO E e esta linha -- e e por isso que ele saiu de
  -- MOTOR_PENDENTE (app/tests/permissoes.spec.ts). Apagar o `update` dele do
  -- BLOCO E deixaria E1 vermelha com uma mensagem que nao diz qual verbo faltou;
  -- esta diz.
  select count(*) into v_n from public.cargos
   where not (permissoes @> array['ver_dre_analises']::public.permissao_cargo[]);
  if v_n <> 0 then
    raise exception '0071 E2: % cargos ficaram sem ver_dre_analises', v_n;
  end if;

  -- E3. `usar_consultor` em TODO cargo -- a nona concessao do BLOCO E.
  --  Ele nao e um dos oito `ver_<modulo>` e por isso nao entra em E1: e o `ver`
  -- do modulo Consultor, e a aba dele passou a ser governada pelo verbo. Sem a
  -- concessao, todo cargo legado perderia o Consultor no deploy (D7 + D5).
  select count(*) into v_n from public.cargos
   where not (permissoes @> array['usar_consultor']::public.permissao_cargo[]);
  if v_n <> 0 then
    raise exception '0071 E3: % cargos ficaram sem usar_consultor', v_n;
  end if;

  -- E4. A IMPLICACAO DE EQUIPE, ja backfillada: ninguem tem `gerir_cargos` sem
  -- `gerir_pessoas`.
  --  Esta assercao e o PAR do gatilho, e nao um duplicado dele: o gatilho
  -- governa o que entra DEPOIS da migration; esta governa o que ja estava no
  -- banco ANTES dela. Sem o backfill do BLOCO E, todo cargo legado com
  -- `gerir_cargos` ficaria impossivel de salvar na tela (22023) -- e nada
  -- reclamaria ate o dono tentar editar o cargo.
  select count(*) into v_n from public.cargos
   where permissoes @> array['gerir_cargos']::public.permissao_cargo[]
     and not (permissoes @> array['gerir_pessoas']::public.permissao_cargo[]);
  if v_n <> 0 then
    raise exception '0071 E4: % cargos tem gerir_cargos sem gerir_pessoas', v_n;
  end if;

  -- F1. O gatilho de coerencia esta pendurado em `cargos`, e e `before` de
  -- `insert or update` -- `after` nao barra nada, so reclama depois do fato.
  select count(*) into v_n from pg_trigger g join pg_class c on c.oid = g.tgrelid
   where c.relname = 'cargos' and not g.tgisinternal
     and g.tgname = 'trg_cargos_coerencia_de_modulo'
     and (g.tgtype & 2) = 2      -- BEFORE
     and (g.tgtype & 4) = 4      -- INSERT
     and (g.tgtype & 16) = 16;   -- UPDATE
  if v_n <> 1 then
    raise exception '0071 F1: o gatilho de coerencia nao esta em cargos como BEFORE INSERT OR UPDATE (achei %)', v_n;
  end if;

  -- F2. A FUNCAO DO GATILHO NAO TEM `execute` PUBLICO. Toda funcao NASCE com
  -- `execute` para `PUBLIC` (o que inclui `anon` e `authenticated`), e o `revoke`
  -- do BLOCO F e o que tira. MEDIDO em 23/09: sem ele, `has_function_privilege`
  -- respondia true para os dois papeis.
  --  A ANCORA POSITIVA DESTA NEGATIVA NAO CABE AQUI, e por isso ela esta dita:
  -- o `revoke` nao pode ter desligado o gatilho, e quem prova que ele CONTINUA
  -- disparando e o caso de 22023 em
  -- app/tests/migration-0071-coerencia.spec.ts -- privilegio de `execute` nao e
  -- consultado no disparo, so no `create trigger`. F1 acima ja afere que o
  -- gatilho esta pendurado.
  if has_function_privilege('anon', 'public.tg_cargos_coerencia_de_modulo()', 'execute')
     or has_function_privilege('authenticated', 'public.tg_cargos_coerencia_de_modulo()', 'execute') then
    raise exception '0071 F2: a funcao do gatilho de coerencia ficou com execute publico';
  end if;
end $$;

commit;
