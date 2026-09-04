-- supabase/migrations/rollback/0055_down.sql
-- ============================================================================
-- ROLLBACK DA 0055 -- ESTE ARQUIVO NAO E UMA MIGRATION.
--
-- Derruba as CINCO tabelas da fase 2 de Vendas (`cliente_documentos`,
-- `pedido_projetos`, `pedido_comissoes`, `vendas_comissionados`,
-- `vendas_politica`), as CINCO funcoes (os tres gatilhos caem junto com as
-- tabelas em que estao, menos `trg_pedido_apura`, que vive em `pedidos` e cai
-- com o `drop function ... cascade` explicito abaixo) e as OITO colunas que a
-- fase acrescentou a `clientes`.
--
-- E DESTRUTIVO: toda apuracao de comissao, todo vinculo pedido->projeto, toda
-- politica comercial, todo percentual por pessoa e TODO CPF/CNPJ de cliente
-- somem, e nao ha copia em lugar nenhum. So rode isto se a fase tiver sido
-- revertida junto e o dono tiver dito, naquela conversa, que os dados podem ir.
--
-- ATENCAO -- ELE NAO DESFAZ OS PROJETOS QUE O HANDOFF CRIOU. As linhas de
-- `projetos` nascidas de `abrir_projeto_do_pedido` NAO SAO APAGADAS aqui: a
-- ligacao mora em `pedido_projetos`, e depois que essa tabela cair nao ha como
-- distinguir um projeto do handoff de um projeto que o dono cadastrou a mao.
-- Quem quiser desfaze-los tem de anota-los ANTES (a consulta e
-- `select projeto_id from public.pedido_projetos`).
--
-- ATENCAO -- ELE NAO RESTAURA O PRIVILEGIO PADRAO DA 0016, E ISSO E
-- DELIBERADO. Desfazer o Bloco 0 devolveria `insert/update/delete` a TODA
-- TABELA FUTURA deste schema -- que e o defeito que a fase veio corrigir, nao
-- um estado a restaurar. O mesmo vale para o `revoke` cirurgico de
-- `pedido_parcelas`: aquela tabela nunca teve escrita legitima pelo cliente.
--
-- O QUE ELE TAMBEM NAO DESFAZ:
--  - o grant de COLUNA de `clientes`. Depois de derrubar as oito colunas, o
--    `grant update/insert` por lista fica citando colunas que nao existem mais,
--    entao ele PRECISA ser reescrito -- e as duas ultimas instrucoes deste
--    arquivo o devolvem a forma da 0052 (grant de TABELA inteira). Sem elas, o
--    cadastro de cliente para de funcionar com 42501.
--
-- A ORDEM DAS QUEDAS IMPORTA: as filhas antes do pai (FKs compostas com
-- `on delete cascade`), e as funcoes depois das tabelas (`abrir_projeto_do_pedido`
-- referencia `public.pedidos%rowtype`).
--
-- ATENCAO: ESTE ARQUIVO NAO TEM TESTE. O corte de casos do teste de migration
-- foi ordem do dono em 03/09 (divida 69) e vale igual aqui. Nao suponha
-- cobertura.
--
-- Idempotente (`if exists`). PG 17.6 (Supabase). ASCII puro.
-- ============================================================================

drop table if exists public.cliente_documentos;
drop table if exists public.pedido_projetos;
drop table if exists public.pedido_comissoes;
drop table if exists public.vendas_comissionados;
drop table if exists public.vendas_politica;

-- `cascade` SO nesta: o gatilho `trg_pedido_apura` vive em `public.pedidos`,
-- que continua existindo, e um `drop function` simples seria recusado por
-- dependencia. As outras quatro caem sem cascade.
drop function if exists public.apurar_pedido_aprovado() cascade;
drop function if exists public.cliente_documento_valido();
drop function if exists public.cliente_documento_marca();
drop function if exists public.abrir_projeto_do_pedido(uuid);
drop function if exists public.comissoes_do_espaco(uuid);

alter table public.clientes drop column if exists tem_documento;
alter table public.clientes drop column if exists cep;
alter table public.clientes drop column if exists uf;
alter table public.clientes drop column if exists municipio;
alter table public.clientes drop column if exists bairro;
alter table public.clientes drop column if exists complemento;
alter table public.clientes drop column if exists numero;
alter table public.clientes drop column if exists logradouro;

-- O grant de coluna volta a ser grant de tabela, na forma da 0052:269. Sem
-- estas duas linhas o cliente perde `insert`/`update` em `clientes`.
grant insert, update on table public.clientes to authenticated;
revoke all on table public.clientes from anon;
