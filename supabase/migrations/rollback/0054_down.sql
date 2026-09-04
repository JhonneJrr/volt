-- supabase/migrations/rollback/0054_down.sql
-- ============================================================================
-- ROLLBACK DA 0054 -- ESTE ARQUIVO NAO E UMA MIGRATION.
--
-- Derruba `public.pedido_parcelas`, `public.pedido_itens` e `public.pedidos`, as
-- duas funcoes `security definer` da fase, os dois gatilhos de imutabilidade (que
-- caem junto com a tabela) e o type `public.status_pedido`.
--
-- E DESTRUTIVO: todo pedido, todo item e toda parcela somem, e nao ha copia em
-- lugar nenhum. So rode isto se a aba Vendas tiver sido revertida junto e o dono
-- tiver dito, naquela conversa, que os dados podem ir.
--
-- ATENCAO -- ELE NAO DESFAZ AS TRANSACOES QUE A FASE GEROU. Esta e a primeira
-- fase que escreve sozinha em `transacoes`, e as linhas criadas por
-- `aprovar_pedido` NAO SAO APAGADAS AQUI: elas nao tem nada que as identifique
-- depois que `pedido_parcelas` cair (a ligacao mora la, e nao em `transacoes` --
-- ver o aviso 2 do cabecalho da 0054). Quem rodar isto sem CANCELAR OS PEDIDOS
-- ANTES deixa recebiveis orfaos no caixa, sem pedido nenhum por tras deles, e
-- sem forma barata de acha-los. A ORDEM CORRETA e: cancelar os pedidos
-- aprovados pela tela (ou por `cancelar_pedido`), CONFERIR que o caixa voltou ao
-- que era, e so entao rodar este arquivo.
--
-- A ORDEM DAS QUEDAS IMPORTA: as filhas antes do pai, por causa das FKs
-- compostas com `on delete cascade`; as funcoes depois das tabelas (elas
-- referenciam `public.pedidos%rowtype`); o TYPE por ultimo, porque a coluna
-- `status` depende dele.
--
-- O QUE ELE NAO DESFAZ, ALEM DAS TRANSACOES:
--  - o verbo `aprovar_desconto` no enum `permissao_cargo` -- `alter type ...
--    drop value` NAO EXISTE no Postgres (ver rollback/0053_down.sql);
--  - o decimo verbo nos cargos protegidos (Bloco I da 0054) e a versao v7 de
--    `criar_espaco_empresa`. Tirar o verbo de um cargo depois que ele existe no
--    enum nao conserta nada e mexeria em dado do cliente.
--
-- ATENCAO: ESTE ARQUIVO NAO TEM TESTE. O corte de casos do teste de migration foi
-- ordem do dono em 03/09 (divida 69) e vale igual aqui. Nao suponha cobertura.
--
-- Idempotente (`if exists`). PG 17.6 (Supabase).
-- ============================================================================

drop table if exists public.pedido_parcelas;
drop table if exists public.pedido_itens;
drop table if exists public.pedidos;

drop function if exists public.aprovar_pedido(uuid);
drop function if exists public.cancelar_pedido(uuid);
drop function if exists public.pedido_aprovado_e_imutavel();
drop function if exists public.autoria_do_pedido_e_imutavel();

drop type if exists public.status_pedido;
