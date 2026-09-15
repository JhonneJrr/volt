-- supabase/migrations/rollback/0058_down.sql
-- ============================================================================
-- ROLLBACK DA 0058 -- ESTE ARQUIVO NAO E UMA MIGRATION.
--
-- Derruba as DUAS tabelas da fase 2 de Contratos (`contrato_cobrancas` e
-- `contrato_aditivos`), as DUAS funcoes novas
-- (`registrar_aditivo_de_contrato` e `gerar_plano_de_cobranca`) e RECOLOCA DE
-- PE a `encerrar_contrato` na versao `void` da 0057.
--
-- E DESTRUTIVO: todo aditivo registrado e todo plano de cobranca somem, e nao
-- ha copia em lugar nenhum. Um contrato reajustado CONTINUA com o valor
-- reajustado em `contratos.valor_periodo` -- o efeito foi aplicado la, e este
-- arquivo NAO o desfaz: some so o REGISTRO de que ele aconteceu. So rode isto
-- se a fase tiver sido revertida junto e o dono tiver dito, naquela conversa,
-- que os dados podem ir.
--
--  O PASSO 5 (restaurar `encerrar_contrato`) E O QUE TORNA ESTE ARQUIVO
-- DIFERENTE DE TODOS OS ROLLBACKS ANTERIORES DESTE REPO: os outros so derrubam
-- o que a fase criou. Um rollback sem ele deixaria `encerrar_contrato`
-- apontando para uma tabela que ACABOU DE SER DERRUBADA, com a tela morrendo em
-- 42P01 no primeiro encerramento. E `drop` + `create`, e nao `create or
-- replace`, porque o tipo de retorno muda de volta (integer -> void, 42P13); e
-- o `drop` leva o grant junto, entao o grant e RECONCEDIDO no fim.
--
--  E O `declare` DESTA VERSAO NAO LEVA `v_canceladas`: a versao `void` nao
-- conta nada, e copiar o `declare` da fase 2 para ca deixaria uma variavel
-- declarada e nunca usada, mentindo sobre o que a funcao faz.
--
-- ELE TAMBEM NAO DESFAZ:
--  - o `alter default privileges` (Bloco 0 da 0055): esta fase nao o tocou;
--  - nada de `contratos`, `contrato_assinaturas` ou do enum `status_contrato` --
--    a fase 2 nao criou nenhum dos tres.
--
-- A ORDEM DAS QUEDAS IMPORTA: `contrato_cobrancas` antes de
-- `contrato_aditivos` por simetria com a ordem de criacao (as duas apontam para
-- `contratos`, nao uma para a outra), e as funcoes DEPOIS das tabelas, porque
-- referenciam as duas.
--
-- ATENCAO: ESTE ARQUIVO NAO TEM TESTE. O corte de casos do teste de migration
-- foi ordem do dono em 03/09 (divida 69) e vale igual aqui. Nao suponha
-- cobertura.
--
-- Idempotente (`if exists`). PG 17.6 (Supabase). ASCII puro.
-- ============================================================================

--  AS TRES TABELAS DA FASE FATURAMENTO CAEM PRIMEIRO, E ISTO NAO E ESCOPO
-- ALHEIO: `fatura_itens` tem FK COMPOSTA `on delete RESTRICT` para
-- `contrato_cobrancas (espaco_id, id)` (`fk_item_cobranca`, 0060), entao o
-- `drop table public.contrato_cobrancas` abaixo BATE NA CONSTRAINT enquanto
-- elas existirem. Sem estas tres linhas este arquivo passou a MENTIR no
-- instante em que a 0060 aplicou. Se a intencao for reverter SO a fase
-- Faturamento, o arquivo certo e `0060_down.sql`, que preserva a 0058.
--  E o `drop column` da coluna que `pedido_parcelas` ganhou na 0060 vem
-- ANTES delas, pela mesma razao de la: ela tem FK para `faturas`.
alter table public.pedido_parcelas drop column if exists substituida_por_fatura_id;
--  E `fatura_tributos` (0062) CAI ANTES DE TODAS ELAS, PELO MESMO MOTIVO
-- ELEVADO MAIS UMA VEZ: ela tem FK COMPOSTA `on delete CASCADE` para
-- `faturas (espaco_id, id)` (`fatura_tributos_fatura_fkey`), e o Postgres
-- RECUSA derrubar tabela referenciada por FK de outra tabela, qualquer que seja
-- o `on delete`. Sem esta linha este arquivo passou a MENTIR no instante em que
-- a 0062 aplicou. Para reverter SO a fase Fiscal, use `0062_down.sql`.
drop table if exists public.fatura_tributos;
drop table if exists public.fatura_creditos;
drop table if exists public.fatura_itens;
drop table if exists public.faturas;

drop table if exists public.contrato_cobrancas;
drop table if exists public.contrato_aditivos;

-- 0064 (Suporte) republicou esta RPC com TREZE parametros. Sem esta linha o
-- drop de oito tipos abaixo nao acha nada e a funcao da 0064 fica viva.
drop function if exists public.registrar_aditivo_de_contrato(uuid, text, numeric, numeric, date, date, text, text, uuid, numeric, numeric, integer, numeric);
drop function if exists public.registrar_aditivo_de_contrato(uuid, text, numeric, numeric, date, date, text, text);
drop function if exists public.gerar_plano_de_cobranca(uuid, date);

-- RESTAURAR `encerrar_contrato` NA VERSAO `void` DA 0057 (corpo literal de
-- 0057:1038-1174).
drop function if exists public.encerrar_contrato(uuid, text, date, text);

create function public.encerrar_contrato(
  p_contrato uuid, p_motivo text, p_data date, p_obrigacoes text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_sessao   constant text := U&'sess\00E3o ausente';
  c_sem_contrato constant text := U&'contrato n\00E3o encontrado';
  c_sem_vinculo  constant text := U&'voc\00EA n\00E3o participa desta empresa';

  c_sem_alcada constant text :=
    U&'voc\00EA n\00E3o tem al\00E7ada para gerir contratos deste setor';
  c_ja_encerrado constant text := U&'este contrato j\00E1 foi encerrado';
  c_sem_motivo constant text := U&'o encerramento precisa de motivo';
  c_motivo_mau constant text := U&'motivo de encerramento inv\00E1lido';
  c_nunca_vigorou constant text :=
    U&'um contrato que nunca vigorou n\00E3o pode encerrar por vencimento';
  c_sem_data   constant text := U&'o encerramento precisa de data';
  c_data_futura constant text :=
    U&'n\00E3o existe encerramento datado no futuro';
  c_data_antiga constant text :=
    U&'a data do encerramento \00E9 anterior ao in\00EDcio do compromisso';

  v_uid        uuid;
  v_contrato   public.contratos%rowtype;
  v_espaco     uuid;
  v_ja_vigorou boolean;
begin
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception '%', c_sem_sessao using errcode = '28000';
  end if;

  select * into v_contrato from public.contratos where id = p_contrato for update;
  if not found then
    raise exception '%', c_sem_contrato using errcode = 'P0002';
  end if;
  v_espaco := v_contrato.espaco_id;

  if not exists (
    select 1 from public.espaco_membros m
     where m.espaco_id = v_espaco and m.usuario_id = v_uid and m.ativo
  ) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;

  if not public.posso_gerir_contrato(v_espaco, v_contrato.setor_id) then
    raise exception '%', c_sem_alcada using errcode = '42501';
  end if;

  if v_contrato.status in ('encerrado'::public.status_contrato,
                           'cancelado'::public.status_contrato) then
    raise exception '%', c_ja_encerrado using errcode = '42501';
  end if;

  v_ja_vigorou := (v_contrato.status = 'vigente'::public.status_contrato
                   and v_contrato.vigente_desde <= current_date);

  if p_motivo is null then
    raise exception '%', c_sem_motivo using errcode = '22023';
  end if;
  if p_motivo not in ('vencimento','rescisao','distrato') then
    raise exception '%', c_motivo_mau using errcode = '22023';
  end if;
  if p_motivo = 'vencimento' and not v_ja_vigorou then
    raise exception '%', c_nunca_vigorou using errcode = '22023';
  end if;

  if p_data is null then
    raise exception '%', c_sem_data using errcode = '22023';
  end if;
  if p_data > current_date then
    raise exception '%', c_data_futura using errcode = '22023';
  end if;
  if v_ja_vigorou then
    if p_data < v_contrato.vigente_desde then
      raise exception '%', c_data_antiga using errcode = '22023';
    end if;
  else
    if p_data < v_contrato.criado_em::date then
      raise exception '%', c_data_antiga using errcode = '22023';
    end if;
  end if;

  perform pg_catalog.set_config('contratos.motor', 'on', true);
  update public.contratos set
    status = case when v_ja_vigorou then 'encerrado'::public.status_contrato
                  else 'cancelado'::public.status_contrato end,
    encerrado_em             = p_data,
    motivo_encerramento      = p_motivo,
    obrigacoes_sobreviventes = p_obrigacoes,
    encerrado_por            = v_uid,
    aviso_encerramento_em         = null,
    aviso_encerramento_motivo     = null,
    aviso_encerramento_obrigacoes = null,
    aviso_encerramento_por        = null
  where id = p_contrato;
end $$;

comment on function public.encerrar_contrato(uuid, text, date, text) is
  'O DESFECHO do contrato (6.7, D3): grava encerrado quando ele ja vigorou e cancelado quando nunca vigorou -- a distincao e do dominio. Devolve void NESTA FASE; a fase 2 muda para integer (cobrancas canceladas), e trocar o tipo exige drop + create + reconceder grant.';

-- E RECONCEDER: o `drop` acima levou o grant junto, e uma funcao recriada sem
-- grant volta ao default do Postgres -- ABERTA AO PUBLIC, sem erro nenhum.
revoke all on function public.encerrar_contrato(uuid, text, date, text) from public, anon, authenticated;
grant execute on function public.encerrar_contrato(uuid, text, date, text) to authenticated;
