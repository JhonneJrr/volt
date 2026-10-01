-- supabase/migrations/rollback/0062_down.sql
-- ============================================================================
-- ROLLBACK DA 0062 -- ESTE ARQUIVO NAO E UMA MIGRATION.
--
-- Derruba as TRES tabelas da fase Fiscal (`fatura_tributos`,
-- `parametros_fiscais` e `simples_faixas`), os dois enums da fase e as funcoes
-- dela, e DEVOLVE as QUATRO policies de escrita ao texto original.
--
-- ATENCAO -- ELE E DESTRUTIVO E NAO TEM TESTE. Nenhum arquivo de rollback tem
-- teste neste repo (divida 69, corte do dono em 03/09). Toda apuracao de toda
-- fatura e toda linha de parametro somem, e nao ha copia em lugar nenhum. So
-- rode isto se a fase tiver sido revertida junto e o dono tiver dito, naquela
-- conversa, que os dados podem ir.
--
-- ORDEM, E ELA NAO E GOSTO:
--  - `fatura_tributos` cai ANTES de `parametros_fiscais`: a FK
--    `fatura_tributos_parametro_fkey` e `on delete RESTRICT`, e derrubar o
--    parametro primeiro bate na constraint;
--  - os TITULOS DE RETENCAO orfaos sao apagados DEPOIS da tabela, porque a FK
--    `fatura_tributos_transacao_fkey` e `on delete set null` e nao impede nada
--    -- o que impede e a ordem inversa deixar a apuracao apontando para
--    transacao que ja sumiu;
--  - os `drop type` vem DEPOIS de todas as tabelas: coluna de enum viva impede
--    o `drop type`.
--
-- O QUE ELE NAO DESFAZ, e cada ausencia e decisao:
--
--  - AS TRES COLUNAS DE `clientes` (`municipio_ibge`, `retencao_federal`,
--    `iss_retido`) FICAM. E cadastro que alguem digitou, e um `down` que apaga
--    trabalho humano e pior que a coluna sobrando. E ele TAMBEM NAO devolve as
--    listas de `grant` de coluna as onze/doze da 0055: revogar o `update` de
--    tres colunas que CONTINUAM EXISTINDO so faria o cadastro parar de salvar
--    campo que a tela ainda mostra;
--  - OS DOIS VERBOS FICAM NOS CARGOS. Tirar `parametrizar_fiscal` e
--    `gerir_clientes` dos cargos nivel 1 protegidos exigiria saber QUEM OS
--    TINHA ANTES, e ninguem guardou. Sem as funcoes e sem as policies desta
--    fase eles ficam INERTES -- verbo sem ponto de aplicacao nao concede nada,
--    exatamente como `gerir_contratos` ficaria depois do 0057_down.sql;
--  - OS DOIS VALORES DE ENUM DA 0061 FICAM: o Postgres NAO TEM
--    `alter type ... drop value`. Ver `0061_down.sql`, que e no-op declarado;
--  - `cliente_documentos` NAO E TOCADA -- nem a tabela, nem o gatilho, nem a
--    marca `tem_documento`. ELA E DA 0055 e esta fase so a LE (e, no caso das
--    duas policies de escrita, apenas devolve o texto original delas);
--  - `alter default privileges` (Bloco 0 da 0055): esta fase nao o tocou;
--  - nada da 0057, da 0058 nem da 0060 alem das quatro RPCs republicadas.
--
--  E O UNICO PASSO QUE FECHA UMA PORTA E O ULTIMO, E E O QUE IMPORTA: as
-- QUATRO policies de escrita voltam ao texto original, com
-- `espacos_meus_como_dono()` sozinho. Verbo inerte nao faz mal; ESCRITA ABERTA
-- POR UM VERBO DE FASE REVERTIDA FAZ.
--
-- Idempotente (`if exists`). PG 17.6 (Supabase). ASCII puro.
-- ============================================================================

-- === Passo 0: as funcoes da fase e as QUATRO RPCs da 0060 ===================
--  ESCRITO NAS T4, T5 E T6. NAO REMOVER ESTE MARCADOR.
--   * a T4 acrescenta aqui os `drop function` das SEIS funcoes que ela cria
--     (as quatro auxiliares mais `definir_parametros_fiscais` e
--     `previa_fiscal`), com a ASSINATURA COMPLETA em cada linha -- assinatura
--     errada nao acha nada, sai em silencio com `if exists` e deixa a funcao
--     viva;
--   * a T5 e a T6 acrescentam aqui as QUATRO RPCs da 0060 voltando ao corpo
--     ORIGINAL, COPIADO e nao referenciado: um `down` que dependa de outro
--     arquivo nao roda quando mais precisa.
--  A ORDEM DENTRO DESTE PASSO: as RPCs restauradas ANTES dos `drop function`
-- das auxiliares desta fase -- as republicadas da 0062 CHAMAM
-- `calcular_tributos_da_fatura`, e derrubar a auxiliar primeiro deixaria as
-- quatro apontando para funcao inexistente ate o `create or replace` rodar.
--  Enquanto os tres blocos nao existirem, as quatro RPCs da 0060 seguem no
-- corpo que a 0062 publicou -- que, ate a T5, ainda e o corpo da propria 0060.

-- >>> A T5 E A T6 ESCREVEM AS QUATRO RPCs RESTAURADAS ACIMA DESTA LINHA. <<<

--  OS SETE `drop function` DA T4, com a ASSINATURA COMPLETA em cada linha:
-- assinatura errada nao acha nada, sai em silencio com `if exists` e DEIXA A
-- FUNCAO VIVA -- que e o pior dos mundos, porque o `down` diz ter rodado.
--  A ORDEM AQUI E DE DEPENDENCIA: `previa_fiscal` chama
-- `calcular_tributos_da_fatura`, que chama as tres primeiras. O `drop` sem
-- `cascade` nao reclama de funcao que chama funcao (plpgsql resolve nomes em
-- runtime), mas a ordem de cima para baixo mantem o arquivo legivel e igual a
-- ordem em que a 0062 as criou, invertida.
--  `gravar_documento_de_cliente` cai junto: sem ela `salvarDocumento` (T7) volta
-- a nao ter porta, e e por isso que o `down` desta fase e de mao unica.
drop function if exists public.previa_fiscal(uuid, jsonb, jsonb, numeric, uuid, date);
drop function if exists public.definir_parametros_fiscais(uuid, date, text, jsonb);
drop function if exists public.gravar_documento_de_cliente(uuid, text, text);
drop function if exists public.calcular_tributos_da_fatura(uuid, jsonb, numeric, uuid, uuid, date, public.parametros_fiscais);
drop function if exists public.fator_r_simples(numeric, numeric);
drop function if exists public.aliquota_efetiva_simples(text, numeric, date);
drop function if exists public.parametro_fiscal_vigente(uuid, date);

--  ATENCAO: `calcular_tributos_da_fatura` recebe `public.parametros_fiscais` na
-- assinatura, logo ela DEPENDE do tipo da tabela. Derrubar a tabela (passo 3)
-- antes deste `drop function` falharia com 2BP01 -- e e por isso que o passo 0
-- vem primeiro.


-- === Passo 1: `fatura_tributos`, ANTES do parametro (on delete RESTRICT) ====
drop table if exists public.fatura_tributos;


-- === Passo 2: os titulos de retencao ORFAOS -- e SO os pendentes ============
--  AS EFETIVADAS FICAM. Dinheiro que ja saiu nao se desfaz nem no rollback, e
-- apaga-las descasaria a conciliacao bancaria: a saida existiu, o DARF foi
-- pago, e o extrato do banco nao sabe que alguem reverteu uma fase.
--  O criterio de LEITURA e `origem_metadata`, que e a marca que a emissao
-- grava. (O criterio de APAGAR da propria fase, dentro das RPCs, e a FK
-- `fatura_tributos.transacao_id` -- mas aqui a tabela ja caiu no passo 1, entao
-- so resta a marca.)
delete from public.transacoes
 where origem_metadata @> '{"fonte":"retencao_fatura"}'::jsonb
   and not efetivada;


-- === Passo 3: as outras duas tabelas =======================================
drop table if exists public.parametros_fiscais;
drop table if exists public.simples_faixas;


-- === Passo 4: os dois enums da fase ========================================
--  Estes SIM podem cair: eles NASCERAM na 0062 (`create type`), ao contrario
-- dos dois valores acrescentados a `permissao_cargo` pela 0061.
drop type if exists public.tributo_fiscal;
drop type if exists public.regime_tributario;


-- === Passo 5: as QUATRO policies de escrita, de volta ao texto original =====
--  O UNICO PASSO QUE FECHA UMA PORTA. As duas de `clientes` voltam ao texto da
-- 0052:223-236 e as duas de `cliente_documentos` ao da 0055:892-902, com
-- `espacos_meus_como_dono()` SOZINHO -- os textos estao COPIADOS aqui, nao
-- referenciados.
--  `clientes_select`, `clientes_delete`, `cliente_documentos_select` e
-- `cliente_documentos_delete` NAO APARECEM: a 0062 nao as tocou, e reescreve-las
-- aqui seria o `down` mexendo em mais coisa do que a migration mexeu.
drop policy if exists clientes_insert on public.clientes;
create policy clientes_insert on public.clientes
  for insert to authenticated
  with check (espaco_id in (select public.espacos_meus_como_dono()));

drop policy if exists clientes_update on public.clientes;
create policy clientes_update on public.clientes
  for update to authenticated
  using      (espaco_id in (select public.espacos_meus_como_dono()))
  with check (espaco_id in (select public.espacos_meus_como_dono()));

drop policy if exists cliente_documentos_insert on public.cliente_documentos;
create policy cliente_documentos_insert on public.cliente_documentos
  for insert to authenticated
  with check (espaco_id in (select public.espacos_meus_como_dono()));

drop policy if exists cliente_documentos_update on public.cliente_documentos;
create policy cliente_documentos_update on public.cliente_documentos
  for update to authenticated
  using      (espaco_id in (select public.espacos_meus_como_dono()))
  with check (espaco_id in (select public.espacos_meus_como_dono()));
