-- 0067_contas.sql -- fase Contas (setor 12: 12.1, 12.3, 12.4, 12.5)
--
-- UMA TRANSACAO. Blocos na ordem: tabelas -> gatilhos -> RPCs ->
-- republicacoes -> concessoes -> ASSERCOES (sempre por ultimo).

begin;

--  BLOCO 0 -- AS COLUNAS NOVAS DE `transacoes` QUE OUTROS BLOCOS JA LEEM
--
-- ATENCAO -- ESTA COLUNA NASCE AQUI, E O MOTIVO E DE ORDEM DE EXECUCAO.
-- `gerar_fatura_de_cartao` (BLOCO 7) soma o ciclo com
-- `and t.transferencia_id is null`, e o teste dela RODA antes de o BLOCO 8
-- existir. Corpo plpgsql nao resolve coluna no `create function`, entao a
-- funcao seria criada sem erro -- mas a primeira EXECUCAO morre com 42703, e o
-- conserto curto (apagar a perna do recorte) faz o pagamento da fatura entrar
-- na fatura SEGUINTE, calado. Coluna de schema nasce no bloco de schema.
--
-- CUIDADO -- NULAVEL e SEM default: toda linha que ja existe continua valida e continua
-- fora do recorte. Criar INDICE UNICO novo em `transacoes` esta PROIBIDO
-- (aviso 2 da 0054) -- este e um indice comum, parcial, e e o que o recorte
-- `transferencia_id is null` e a busca pelas duas pernas usam.
alter table public.transacoes
  add column if not exists transferencia_id uuid;

comment on column public.transacoes.transferencia_id is
  'Amarra as DUAS pernas de uma transferencia entre contas (12.5): elas nascem e morrem juntas com o mesmo valor aqui. ATENCAO -- ESTA COLUNA E O DISCRIMINADOR DO RECORTE: a DRE, o fluxo de caixa e a apuracao EXCLUEM toda linha com este campo preenchido -- transferencia nao e receita nem despesa, e sem o recorte ela infla os dois lados. O saldo POR CONTA, ao contrario, INCLUI as duas pernas: o dinheiro andou de verdade. Quem ESCREVE aqui e `transferir_entre_contas` (BLOCO 8), nunca o cliente.';

create index idx_transacoes_transferencia
  on public.transacoes (transferencia_id)
  where transferencia_id is not null;

--  BLOCO 1 -- O LIVRO DE BAIXAS (12.1 e 12.3)
--
--  POR QUE ELE EXISTE: ate aqui `transacoes.valor` ERA o saldo, e baixar era
-- virar `efetivada`. Isso mente em tres lugares: o caixa e datado no
-- VENCIMENTO e nao no dia em que o dinheiro andou; juros, multa e desconto nao
-- tem onde morar; e a conciliacao (12.4) nao tem OBJETO contra o que casar a
-- linha do extrato. O titulo continua sendo `transacoes`; o que nasce e o
-- livro ao lado.
create table public.titulo_baixas (
  id              uuid primary key default gen_random_uuid(),
  espaco_id       uuid not null references public.espacos (id) on delete cascade,

  --  `on delete restrict` E REDE, NAO PORTA. A porta sao as guardas das RPCs
  -- republicadas (BLOCO 5): elas recusam com 55000 e mensagem de dominio ANTES
  -- de chegar a um delete. Se a FK for quem barra, o usuario le
  -- "violates foreign key constraint" -- e isso e DEFEITO, nao protecao.
  transacao_id    uuid not null references public.transacoes (id) on delete restrict,

  --  O DIA EM QUE O DINHEIRO ANDOU DE VERDADE. E a razao numero um desta fase.
  data_baixa      date not null,

  valor_principal numeric(14,2) not null check (valor_principal > 0),

  --  JUROS E MULTA NAO ABATEM O SALDO: sao receita acessoria. Um titulo de
  -- R$ 1.000 pago com R$ 50 de juros continua sendo um titulo de R$ 1.000.
  juros           numeric(14,2) not null default 0 check (juros >= 0),
  multa           numeric(14,2) not null default 0 check (multa >= 0),

  --  O DESCONTO ABATE. Desconto concedido e titulo LIQUIDADO, nao titulo em
  -- aberto -- sem esta perna, R$ 1.000 pago com R$ 950 + R$ 50 de desconto
  -- ficaria eternamente pendente na tela.
  desconto        numeric(14,2) not null default 0 check (desconto >= 0),

  conta_id        uuid not null references public.contas (id) on delete restrict,
  origem          text not null check (origem in ('manual','ofx','csv')),

  --  A CHAVE DE DEDUP DO EXTRATO (12.4). Vive no BANCO, nao na confianca do
  -- cliente: reimportar o mesmo OFX nao pode duplicar baixa.
  fitid           text,

  criado_por      uuid,
  criado_em       timestamptz not null default now()
);

comment on table public.titulo_baixas is
  'O livro de baixas de um titulo (12.1/12.3). O TITULO continua sendo `transacoes`; aqui mora QUANTO, QUANDO e EM QUE CONTA o dinheiro andou. saldo = transacoes.valor - sum(valor_principal) - sum(desconto). SELADA: escrita so por `baixar_titulo`/`estornar_baixa`.';
comment on column public.titulo_baixas.desconto is
  'ABATE O SALDO (desconto concedido liquida o titulo). Diferente de juros/multa, que NAO abatem -- sao receita acessoria.';
comment on column public.titulo_baixas.fitid is
  'Chave de deduplicacao do extrato. No OFX e o FITID do arquivo; no CSV e identidade sintetica com prefixo `csv:`, porque CSV nao tem FITID e a garantia e mais fraca. O unico parcial abaixo e quem impede a reimportacao duplicar.';

create index idx_titulo_baixas_transacao
  on public.titulo_baixas (transacao_id);
create index idx_titulo_baixas_espaco_data
  on public.titulo_baixas (espaco_id, data_baixa);

--  DEDUP NO BANCO, PARCIAL: `fitid` nulo e estado legitimo (baixa manual).
create unique index uq_titulo_baixas_fitid
  on public.titulo_baixas (espaco_id, conta_id, fitid)
  where fitid is not null;

--  RLS -- E ELA QUE IMPEDE O VAZAMENTO ENTRE EMPRESAS.
--  O `select` do `alter default privileges` da 0016 SOBREVIVEU ao revoke da
-- 0055 (que tirou so insert/update/delete). Sem a linha abaixo, esta tabela
-- nasce legivel por QUALQUER authenticated, de QUALQUER espaco, sem erro
-- nenhum -- passa no lint, no build, na suite e na tela.
alter table public.titulo_baixas enable row level security;

--  O PREDICADO ESPELHA O DE `transacoes`: quem alcanca o titulo alcanca a
-- baixa dele. Nao reinventar recorte aqui -- divergir da policy do titulo
-- criaria uma porta lateral.
create policy titulo_baixas_select on public.titulo_baixas
  for select to authenticated
  using (
    exists (
      select 1 from public.transacoes t
       where t.id = titulo_baixas.transacao_id
    )
  );

--  SELAGEM: grant fino DEPOIS do martelo, sempre. A 0016 ja desfez protecao de
-- coluna exatamente por ter vindo antes.
revoke insert, update, delete on public.titulo_baixas from authenticated;

--  BLOCO 2 -- O SALDO, A PROJECAO E A CONTENCAO

--  A UNICA DEFINICAO DO CALCULO. As tres republicacoes do BLOCO 5 chamam esta
-- funcao; ninguem recalcula a formula em lugar nenhum.
--
-- ATENCAO -- ELA E `invoker` (o padrao), E ISSO E DELIBERADO. Nao ponha
-- `security definer` aqui:
--  (a) como DEFINER o corpo ignora a RLS de `transacoes` e de `titulo_baixas`, e
--    qualquer `authenticated` com um uuid na mao le o saldo de OUTRA EMPRESA.
--    MEDIDO 17/09: o dono do espaco B chamando `saldo_do_titulo(<titulo do A>)`
--    recebia '700.00' -- o valor exato, sem erro nenhum;
--  (b) e `revoke execute from authenticated` NAO e o conserto: a view
--    `public.titulos_em_aberto` e `security_invoker = true` e chama esta funcao,
--    entao quem precisa do `execute` e QUEM CONSULTA. Revogar mataria a fonte de
--    saldo por titulo de toda a Onda C.
-- Como INVOKER o recorte por espaco vem da RLS que ja existe, de graca. O
-- caminho INTERNO nao perde nada: o gatilho de projecao e as RPCs sao elas
-- mesmas `security definer`, entao ao chamarem esta funcao o `current_user` ja
-- e o dono das tabelas, que passa por cima da RLS.
create or replace function public.saldo_do_titulo(p_transacao uuid)
returns numeric
language sql
stable
set search_path = ''
as $fn$
  -- 0067 -- saldo = face - principal - desconto (juros/multa NAO abatem)
  select t.valor
       - coalesce((select sum(b.valor_principal + b.desconto)
                     from public.titulo_baixas b
                    where b.transacao_id = t.id), 0)
    from public.transacoes t
   where t.id = p_transacao;
$fn$;

comment on function public.saldo_do_titulo(uuid) is
  'O saldo de um titulo: valor de face menos principal baixado menos desconto concedido. Juros e multa NAO entram -- sao receita acessoria, nao abatimento. E a UNICA definicao desta conta no banco. INVOKER de proposito (nunca `security definer`): assim o corpo sofre a RLS de quem chama e o saldo de outra empresa nao vaza nem com o uuid na mao. A view `titulos_em_aberto` depende deste `execute`, entao revogar o verbo nao e alternativa.';

--  A CONTENCAO -- quatro pernas, e todas levantam 22023.
--
--  POR QUE GATILHO E NAO `check`: `check` NAO ENXERGA OUTRA TABELA. As quatro
-- pernas precisam ler `espacos`, `transacoes` e `contas`. E por que nao so
-- policy: a policy protege o que o PostgREST alcanca; o gatilho protege
-- tambem o que uma RPC `security definer` faria por engano.
create or replace function public.tg_titulo_baixas_contencao()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_espaco_titulo uuid;
  v_pessoal       boolean;
  v_espaco_conta  uuid;
  v_face          numeric;
  v_ja            numeric;
begin
  -- 0067 -- contencao do livro de baixas
  --  DOUTRINA DO NULO: perna `is null` EXPLICITA e PRIMEIRO. Sem ela, uma
  -- comparacao com NULL devolve NULL, `if not NULL` NAO ENTRA NO RAMO, e a
  -- guarda vira fail-open -- ja aconteceu duas vezes nesta base.
  --  `desconto` ENTRA NESTA LISTA, e nao e zelo: ele e a unica coluna que
  -- participa de CALCULO DE GUARDA (a PERNA 4 soma `new.desconto`). Com ele
  -- nulo a soma inteira vira NULL, o `>` devolve NULL e a PERNA 4 NAO ENTRA NO
  -- RAMO -- a porta fica aberta. O `not null default 0` da coluna pegaria o
  -- caso logo depois com 23502, mas isso e a REDE, nao a PORTA.
  -- (`juros` e `multa` nao entram: nao participam de calculo de guarda nenhum.
  --  `espaco_id` esta coberto pela PERNA 2, que usa `is distinct from`.)
  if new.transacao_id is null or new.conta_id is null
     or new.valor_principal is null or new.data_baixa is null
     or new.desconto is null then
    raise exception 'baixa com campo obrigatorio nulo: titulo, conta, valor, data ou desconto'
      using errcode = '22023';
  end if;

  select t.espaco_id, t.valor into v_espaco_titulo, v_face
    from public.transacoes t where t.id = new.transacao_id;
  if v_espaco_titulo is null then
    raise exception 'titulo inexistente' using errcode = '22023';
  end if;

  --  PERNA 1 -- ESPACO PESSOAL. E esta que sustenta a decisao do dono de
  -- deixar o app Pessoal fora desta fase: enquanto nao houver baixa numa
  -- linha, `valor == saldo` e o Pessoal nao muda de comportamento em NADA.
  select e.pessoal into v_pessoal
    from public.espacos e where e.id = v_espaco_titulo;
  if coalesce(v_pessoal, true) then
    raise exception 'titulo de espaco pessoal nao recebe baixa nesta fase'
      using errcode = '22023';
  end if;

  --  PERNA 2 -- COERENCIA DE ESPACO ENTRE A BAIXA E O TITULO.
  --  E o que a FK composta faria, se fosse possivel: a composta para
  -- `transacoes` da 42830, e criar unique novo em `transacoes` esta PROIBIDO
  -- (aviso 2 da 0054). Entao a coerencia e imposta aqui.
  if new.espaco_id is distinct from v_espaco_titulo then
    raise exception 'a baixa e de outro espaco que o titulo' using errcode = '22023';
  end if;

  --  PERNA 3 -- A CONTA TAMBEM E DO MESMO ESPACO.
  select c.espaco_id into v_espaco_conta
    from public.contas c where c.id = new.conta_id;
  if v_espaco_conta is null or v_espaco_conta is distinct from v_espaco_titulo then
    raise exception 'a conta e de outro espaco que o titulo' using errcode = '22023';
  end if;

  --  PERNA 4 -- BAIXA MAIOR QUE O SALDO. Sem ela o saldo vai a NEGATIVO e a
  -- projecao do BLOCO 2 marca o titulo como efetivado.
  select coalesce(sum(b.valor_principal + b.desconto), 0) into v_ja
    from public.titulo_baixas b
   where b.transacao_id = new.transacao_id
     and (tg_op = 'INSERT' or b.id <> new.id);
  if v_ja + new.valor_principal + new.desconto > v_face then
    raise exception 'baixa de % excede o saldo do titulo', new.valor_principal
      using errcode = '22023';
  end if;

  return new;
end;
$fn$;

create trigger tg_titulo_baixas_contencao
  before insert or update on public.titulo_baixas
  for each row execute function public.tg_titulo_baixas_contencao();

--  A PROJECAO DE `efetivada`.
--
-- ATENCAO -- O GATILHO VIVE EM `titulo_baixas`, NUNCA EM `transacoes`. Em
-- `transacoes` ele forcaria TODO lancamento manual a `false` -- contra
-- `types/transacao.ts` ("Lancamentos manuais nascem `true`"),
-- `features/gastos/useGastosData.ts:205` e `features/carteira/useCarteiraData.ts:91`.
-- Linha sem baixa nenhuma NUNCA e tocada, e e isso que mantem o app Pessoal
-- identico ao que e hoje.
create or replace function public.tg_titulo_baixas_projetar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_alvo uuid := coalesce(new.transacao_id, old.transacao_id);
begin
  -- 0067 -- projeta efetivada a partir do saldo
  --  MEDIDO 17/09 no PGlite 18.3: num gatilho FOR EACH ROW o registro `new` do
  -- DELETE e um composto NULO do tipo da linha -- `new.transacao_id` devolve
  -- NULL, nao erro, e o `coalesce` cai em `old`. (O "record new is not
  -- assigned yet" e de gatilho FOR EACH STATEMENT, outra coisa.)
  update public.transacoes t
     set efetivada = (public.saldo_do_titulo(v_alvo) <= 0)
   where t.id = v_alvo;
  return null;
end;
$fn$;

create trigger tg_titulo_baixas_projetar
  after insert or update or delete on public.titulo_baixas
  for each row execute function public.tg_titulo_baixas_projetar();

--  BLOCO 3 -- A PORTA DE ESCRITA
--
--  A tabela e SELADA (bloco 1). Estas duas funcoes sao o unico caminho, e e
-- aqui que a alcada e cobrada -- o gatilho do bloco 2 e rede, nao porta.
--
-- ATENCAO -- AS DUAS SAO `security definer` E PRECISAM CONTINUAR SENDO.
-- `saldo_do_titulo` deixou de ser (bloco 2), mas quem a chama de DENTRO de uma
-- definer continua enxergando tudo. Se uma destas virasse invoker, a guarda
-- poderia ler NULL onde espera numero -- e sob a doutrina do nulo isso e
-- FAIL-OPEN, nao erro.
create or replace function public.baixar_titulo(
  p_transacao uuid,
  p_valor     numeric,
  p_data      date,
  p_conta     uuid,
  p_juros     numeric default 0,
  p_multa     numeric default 0,
  p_desconto  numeric default 0,
  p_origem    text    default 'manual',
  p_fitid     text    default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_espaco uuid;
  v_setor  uuid;
  v_id     uuid;
  v_saldo  numeric;
  v_data   date;
begin
  -- 0067 -- registra uma baixa
  --
  -- CUIDADO -- `p_data` E O UNICO PARAMETRO OPCIONAL, e por um motivo medido:
  -- `hoje_no_espaco(uuid)` esta REVOGADA de `authenticated` (0064:4912), entao
  -- o CLIENTE NAO PODE CHAMA-LA. Como esta RPC e `security definer`, ela pode
  -- -- e e por isso que a data resolvida mora aqui dentro. Sem esta perna, a
  -- decisao de "um clique" da spec 6.3 seria impossivel, ou o cliente mandaria
  -- `new Date()` (o fuso do NAVEGADOR) e a data da baixa mentiria.
  -- ATENCAO -- NUNCA contornar isto mandando data do cliente.
  if p_transacao is null or p_valor is null or p_conta is null then
    raise exception 'baixa exige titulo, valor e conta' using errcode = '22023';
  end if;

  select t.espaco_id, t.setor_id into v_espaco, v_setor
    from public.transacoes t where t.id = p_transacao;
  if v_espaco is null then
    raise exception 'titulo inexistente' using errcode = '22023';
  end if;

  --  A data de hoje NO FUSO DO CALENDARIO DO ESPACO, nunca `current_date`
  -- (que e o fuso da sessao) e nunca o relogio do navegador.
  v_data := coalesce(p_data, public.hoje_no_espaco(v_espaco));

  --  ALCADA POR SETOR, pelo mesmo motor de todas as fases.
  --
  -- ATENCAO -- `coalesce(..., false)` E OBRIGATORIO: argumento nulo faz a
  -- chamada devolver NULL, e `if not NULL` NAO ENTRA NO RAMO -- fail-open. Ja
  -- mordeu duas vezes nesta base.
  -- ATENCAO -- O VERBO PRECISA DO CAST EXPLICITO para `public.permissao_cargo`.
  -- CUIDADO -- `posso_no_setor` responde VERDADEIRO para setor NULO de
  -- proposito ("item sem setor nao e item de OUTRO setor"). Aqui isso e o
  -- comportamento certo -- e o mesmo uso de 0064:2346-2348. Ela so NAO serve
  -- para SOMAR.
  if not coalesce(public.posso_no_setor(
                    v_espaco, v_setor,
                    'baixar_titulo'::public.permissao_cargo), false) then
    raise exception 'sem permissao para baixar titulo' using errcode = '42501';
  end if;

  insert into public.titulo_baixas
    (espaco_id, transacao_id, data_baixa, valor_principal,
     juros, multa, desconto, conta_id, origem, fitid, criado_por)
  values
    (v_espaco, p_transacao, v_data, p_valor,
     coalesce(p_juros, 0), coalesce(p_multa, 0), coalesce(p_desconto, 0),
     p_conta, coalesce(p_origem, 'manual'), p_fitid, auth.uid())
  returning id into v_id;

  v_saldo := public.saldo_do_titulo(p_transacao);
  return jsonb_build_object(
    'baixa_id', v_id,
    'saldo_restante', v_saldo,
    'efetivada', (v_saldo <= 0)
  );
end;
$fn$;

--  O PAR DE CONCESSAO VAI JUNTO DA FUNCAO, como nas outras nove RPCs da fase.
-- Sem ele a funcao fica com o `execute` que `PUBLIC` ganha por padrao, o que
-- inclui `anon`. Nao e buraco (com `auth.uid()` nulo `espacos_onde_posso`
-- devolve vazio, `posso_no_setor` da false e a porta fecha com 42501), mas e
-- superficie nao qualificada.
-- ATENCAO -- A ASSINATURA TEM DE BATER EXATAMENTE com a do `create function`
-- acima: `revoke`/`grant` com lista de tipos errada e no-op SILENCIOSO, a mesma
-- familia da armadilha do `drop function`.
revoke all on function public.baixar_titulo(uuid, numeric, date, uuid, numeric, numeric, numeric, text, text) from public, anon;
grant execute on function public.baixar_titulo(uuid, numeric, date, uuid, numeric, numeric, numeric, text, text) to authenticated;

create or replace function public.estornar_baixa(p_baixa uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_titulo uuid;
  v_espaco uuid;
  v_setor  uuid;
  v_conta  uuid;
  v_data   date;
  v_saldo  numeric;
begin
  -- 0067 -- desfaz uma baixa
  if p_baixa is null then
    raise exception 'estorno exige a baixa' using errcode = '22023';
  end if;

  select b.transacao_id, b.espaco_id, b.conta_id, b.data_baixa, t.setor_id
    into v_titulo, v_espaco, v_conta, v_data, v_setor
    from public.titulo_baixas b
    join public.transacoes t on t.id = b.transacao_id
   where b.id = p_baixa;
  if v_titulo is null then
    raise exception 'baixa inexistente' using errcode = '22023';
  end if;

  if not coalesce(public.posso_no_setor(
                    v_espaco, v_setor,
                    'baixar_titulo'::public.permissao_cargo), false) then
    raise exception 'sem permissao para estornar baixa' using errcode = '42501';
  end if;

  --  PERIODO CONCILIADO NAO SE MEXE. Estornar dentro de uma conciliacao ja
  -- FECHADA reescreveria um fechamento de caixa que alguem assinou.
  --  `public.conciliacoes` nasce no BLOCO 4 (T7), DEPOIS deste bloco. A CRIACAO
  -- desta funcao nao sofre com isso: corpo plpgsql nao resolve nome de tabela no
  -- `create function`. So a EXECUCAO precisa da tabela.
  if exists (select 1 from public.conciliacoes c
              where c.conta_id = v_conta
                and c.data_referencia >= v_data
                and c.fechada_em is not null) then
    raise exception 'a conciliacao desta conta ja foi fechada nesta data'
      using errcode = '55000';
  end if;

  delete from public.titulo_baixas b where b.id = p_baixa;

  v_saldo := public.saldo_do_titulo(v_titulo);
  return jsonb_build_object('saldo_restante', v_saldo, 'efetivada', (v_saldo <= 0));
end;
$fn$;

revoke all on function public.estornar_baixa(uuid) from public, anon;
grant execute on function public.estornar_baixa(uuid) to authenticated;


--  BLOCO 5 -- AS TRES REPUBLICACOES
--
--  ELAS ESTAO EM PRODUCAO DESDE 07/09-15/09 e decidiam sobre um BOOLEANO. A
-- baixa PARCIAL e o unico estado que `efetivada` nao sabe representar -- um
-- titulo de R$ 1.000 com R$ 300 recebidos fica `efetivada = false` e com o
-- valor de face INTACTO --, e por isso as tres o liam como "previsao nao
-- realizada, pode apagar" e chegavam ao `delete` de um titulo com dinheiro
-- dentro. MEDIDO em 17/09 pela prova permanente de 13.1.
--
-- ATENCAO -- CADA CORPO ABAIXO E COPIA DA VERSAO VIVA, e a procedencia foi
-- medida por grep de TODAS as definicoes de cada nome:
--   `emitir_fatura`            <- 0064_suporte.sql:3384 (a 0064:5019 e o bloco
--                                 de REVOKE, nao o corpo);
--   `cancelar_fatura`          <- 0064_suporte.sql:4069;
--   `emitir_credito_de_fatura` <- 0062_fiscal.sql:2917 -- NUNCA a 0060:1534,
--                                 que NAO tem `retencoes_mantidas` no retorno:
--                                 partir dela REVERTERIA A FASE FISCAL EM
--                                 SILENCIO.
--
-- ATENCAO -- `drop function if exists` COM ASSINATURA ERRADA E NO-OP
-- SILENCIOSO. Isto e DIFERENTE de `revoke`/`grant`, onde lista de tipos errada
-- erra ALTO com 42883 (medido): aqui o `if exists` ENGOLE o erro, e o
-- `create or replace` seguinte cria uma SOBRECARGA VIVA com a regra velha ainda
-- chamavel. `emitir_fatura` teve DUAS assinaturas na historia -- nove tipos
-- hoje, sete na 0060 (a 0064:2759 ja dropou aquela) --, e e a de NOVE que sai.
--
-- ATENCAO -- AS TRES SAO E CONTINUAM `security definer`. `saldo_do_titulo`
-- deixou de ser (bloco 2), mas quem a chama de DENTRO de uma definer continua
-- enxergando tudo. Se uma destas virasse invoker, a guarda leria NULL onde
-- espera numero -- e sob a doutrina do nulo isso e FAIL-OPEN, nao erro.
--
-- ATENCAO -- O PAR REVOKE/GRANT VOLTA DEPOIS DE CADA UMA, e nao e zelo: o
-- `drop` LEVA JUNTO as concessoes da 0064/0062, e o `create` seguinte nasce com
-- o `execute` que `PUBLIC` ganha por padrao -- o que inclui `anon`. Sem estas
-- seis linhas a fase publicaria as tres RPCs de dinheiro para o publico.

-- --- emitir_fatura ------------------------------------------------
drop function if exists public.emitir_fatura(uuid, uuid, uuid[], jsonb, date, text, uuid, uuid[], uuid[]);

create or replace function public.emitir_fatura(
  p_cliente uuid, p_conta uuid, p_cobrancas uuid[], p_itens_avulsos jsonb,
  p_vencimento date, p_observacao text, p_contrato_origem uuid,
  p_fechamentos uuid[] default '{}'::uuid[], p_apontamentos uuid[] default '{}'::uuid[])
returns jsonb   --  as SETE chaves de sempre (D12 do plano: nenhuma a mais)
language plpgsql
security definer
set search_path = ''
as $$
declare
  --  AS TRES MENSAGENS QUE SO ESTA FUNCAO TEM: a guarda 6 tem DUAS e a 12 tem
  -- UMA. QUINZE (da auxiliar) + TRES = DEZOITO mensagens de 22023, DOZE
  -- guardas.
  --  E COM A 0062 SAO CATORZE GUARDAS E VINTE MENSAGENS: DOZE PROPRIAS E AS
  -- DUAS HERDADAS de `calcular_tributos_da_fatura` (a 13, parametro em vigor, e
  -- a 14, tomador indefinido). AS DUAS NAO SAO REESCRITAS AQUI, e a ausencia e
  -- a regra: elas moram numa casa so, e a emissao as herda PELO ATO DE CHAMAR a
  -- conta no passo 6.5. A assercao 25 do Bloco M reprova a migration se
  -- qualquer uma das duas mensagens aparecer neste corpo -- copia-las "por
  -- seguranca" e o defeito, porque duas redacoes divergem no primeiro ajuste.
  c_sem_conta    constant text :=
    U&'a fatura precisa da conta em que o t\00EDtulo a receber vai nascer';
  c_conta_alheia constant text := U&'a conta escolhida n\00E3o \00E9 desta empresa';
  c_origem_alheia constant text :=
    U&'o contrato de origem n\00E3o \00E9 um contrato deste cliente';
  --  CONFERENCIAS, e nao guardas: nao entram na contagem de doze nem na de
  -- dezoito.
  c_corrida      constant text :=
    U&'algu\00E9m faturou uma destas cobran\00E7as agora h\00E1 pouco -- tente de novo';
  c_divergencia  constant text :=
    U&'a soma dos itens gravados diverge do total da fatura';

  --  A CATEGORIA, OS CODIGOS DE DARF E O FAIL-CLOSED DO 1708 MORAM EM
  -- `criar_titulo_de_retencao`, UMA CASA SO -- eles estavam declarados aqui E
  -- na nota de credito, e a divida 232 vai editar exatamente o `case` do DARF.
  v_uid      uuid;
  v_espaco   uuid;
  v_linhas   jsonb;
  v_total    numeric(14,2);
  v_primeiro date;
  v_numero   integer;
  v_fatura   uuid;
  v_cliente  text;
  v_tx       uuid;
  v_titulos  integer := 0;
  v_pro_rata boolean := false;
  v_esperado integer := 0;
  v_n        integer;
  v_conferencia numeric(14,2);
  v_neutralizadas integer := 0;
  v_mantidas integer := 0;
  v_primeira boolean;
  v_ids      uuid[];
  v_c        record;
  v_parcela  record;
  v_t        record;
  v_g        record;

  --  0062 -- O QUE A APURACAO PRECISA. `v_emissao` E A DATA DO FATO GERADOR e
  -- sai de `faturas.emitida_em`, NUNCA de `now()` lido de novo nem de
  -- `p_vencimento`: e ela que escolhe a linha de vigencia (2.1, decisao 2), e
  -- reler o relogio daria duas respostas para a mesma fatura na virada do dia.
  v_emissao  date;
  v_base     jsonb;
  v_cat_ret  uuid;
  v_tx_ret   uuid;
  --  OS DOIS NUMEROS NOVOS DO RETORNO, e eles NAO sao a mesma coisa:
  -- `v_ret_valor` e QUANTO o cliente retem (dinheiro) e `v_ret_titulos` e
  -- QUANTOS lancamentos nasceram no caixa. Zerados na declaracao, como os
  -- contadores da D3.
  v_ret_valor   numeric(14,2) := 0;
  v_ret_titulos integer := 0;
  v_r        record;
  v_h        record;
  v_item     uuid;
begin
  -- 0067 -- a D3 pergunta ao LIVRO DE BAIXAS, e nao so a `efetivada`.
  --  (da 0064, inalterado: as horas viram item na MESMA transacao -- 7.6/7.7.)
  v_uid := (select auth.uid());

  --  PASSO 0 -- TRAVAR A LINHA DO CLIENTE, E SO AQUI. `perform`, e nao
  -- `select`: em plpgsql um `select` sem `into` NAO COMPILA (42601). ELA NAO E
  -- GUARDA e nao levanta nada -- cliente inexistente simplesmente nao trava
  -- linha alguma, e quem recusa com P0002 e a guarda 2, dentro da auxiliar. A
  -- trava vem ANTES da montagem para que as guardas 10 e 11 leiam sob ela.
  --  A PREVIA NAO TEM ESTE PASSO (8.6), e a assercao 17 do Bloco K prova.
  perform 1 from public.clientes cl where cl.id = p_cliente for update;

  --  0064 -- TRAVAR AS HORAS SELECIONADAS antes da montagem, para que as guardas
  -- 10-B/10-C leiam sob a trava e duas emissoes simultaneas nao faturem a mesma hora (R1).
  perform 1 from public.contrato_fechamentos_horas fh where fh.id = any (p_fechamentos) for update;
  perform 1 from public.apontamentos a where a.id = any (p_apontamentos) for update;
  --  E OS CHAMADOS DELES, `for share` (revisao da T6): a guarda 10-C le
  -- `contrato_id` e `status` do chamado, e sem a trava um `cancelar_chamado` ou
  -- a troca de contrato concorrente mudaria o que a guarda acabou de aprovar.
  -- A guarda roda DEPOIS, na montagem, e por isso revalida sob a trava.
  perform 1 from public.chamados ch
   where ch.id in (select a.chamado_id from public.apontamentos a where a.id = any (p_apontamentos))
     for share;

  --  PASSO 1 -- AS DEZ GUARDAS COMPARTILHADAS E TODAS AS LINHAS SAEM DAQUI.
  -- NENHUMA delas e repetida abaixo: repetir seria a regra em dois lugares, que
  -- e o defeito que N6 existe para nao cometer.
  select coalesce(pg_catalog.jsonb_agg(to_jsonb(l) order by l.vencimento, l.descricao),
                  '[]'::jsonb)
    into v_linhas
    from public.montar_linhas_de_fatura(p_cliente, p_cobrancas, p_itens_avulsos, p_vencimento,
                                        p_fechamentos, p_apontamentos) l;

  --  `v_espaco` SAI DAS PROPRIAS LINHAS (8.3-A) -- as guardas 6 e 12 NAO
  -- reabrem a guarda 2 para descobrir o espaco, e por isso nao releem o
  -- cliente.
  v_espaco   := (v_linhas -> 0 ->> 'espaco_id')::uuid;
  select sum(x.valor), min(x.vencimento),
         bool_or(x.pro_rata_dias is not null)
    into v_total, v_primeiro, v_pro_rata
    from pg_catalog.jsonb_to_recordset(v_linhas)
      as x(valor numeric, vencimento date, pro_rata_dias integer);

  --  PASSO 1-B -- AS GUARDAS 6 E 12, as DUAS de `emitir_fatura` e de mais
  -- ninguem, avaliadas contra o `v_espaco` do passo 1. Nada foi gravado ainda.
  --  A PERNA `is null` VEM PRIMEIRA E EXPLICITA: guarda escrita como
  -- comparacao NAO BARRA NULL -- `null <> v_espaco` e NULL, e `if NULL then`
  -- nao entra no ramo. CONSTRAINT E REDE, NAO PORTA.
  if p_conta is null then
    raise exception '%', c_sem_conta using errcode = '22023';
  end if;
  if not exists (select 1 from public.contas ct
                  where ct.id = p_conta and ct.espaco_id = v_espaco) then
    raise exception '%', c_conta_alheia using errcode = '22023';
  end if;
  --  GUARDA 12 -- `p_contrato_origem` NULO E LEGITIMO: e a PORTA B (a aba
  -- Faturamento), o caminho do dia 1o. Trilha que aponta para o contrato de
  -- outro cliente e trilha que mente.
  if p_contrato_origem is not null
     and not exists (select 1 from public.contratos ct
                      where ct.id = p_contrato_origem
                        and ct.espaco_id  = v_espaco
                        and ct.cliente_id = p_cliente) then
    raise exception '%', c_origem_alheia using errcode = '22023';
  end if;

  --  PASSO 2 -- NUMERAR POR ESPACO, sob uq_faturas_numero. Colisao concorrente
  -- devolve 23505 e O APP RETENTA (molde de contratos.numero).
  select coalesce(max(f.numero), 0) + 1 into v_numero
    from public.faturas f where f.espaco_id = v_espaco;

  --  PASSO 3 -- INSERIR `faturas` JA COM O TOTAL. NUNCA com zero provisorio:
  -- `faturas_total_positivo` e `check`, e `check` NAO E POSTERGAVEL no Postgres
  -- (DEFERRABLE so existe para FK e unicidade) -- o insert com zero morre em
  -- 23514 e nenhuma fatura nasce. `primeiro_vencimento` e o MENOR vencimento
  -- das linhas (N4), nem `p_vencimento` nem o maior.
  insert into public.faturas
    (espaco_id, cliente_id, numero, primeiro_vencimento, total, observacao,
     emitida_por, emitida_do_contrato_id)
  values (v_espaco, p_cliente, v_numero, v_primeiro, v_total, p_observacao,
          v_uid, p_contrato_origem)
  returning id, emitida_em::date into v_fatura, v_emissao;

  --  PASSOS 4 e 5 -- OS ITENS, DA ESTRUTURA, COLUNA POR COLUNA, com as ONZE de
  -- 8.3-A. NADA e recalculado aqui, e `cobranca_id` e `descricao` NAO FICAM
  -- PARA TRAS: sem `cobranca_id` todo item de plano vira avulso EM SILENCIO
  -- (escapa de uq_fatura_itens_cobranca e a competencia pode ser faturada de
  -- novo); sem `descricao` o insert morre em 23502. As duas ja faltaram.
  insert into public.fatura_itens
    (espaco_id, fatura_id, cobranca_id, contrato_id, setor_id, competencia,
     vencimento, descricao, valor, valor_integral, pro_rata_dias, pro_rata_dias_base)
  select v_espaco, v_fatura, x.cobranca_id, x.contrato_id, x.setor_id, x.competencia,
         x.vencimento, x.descricao, x.valor, x.valor_integral,
         x.pro_rata_dias, x.pro_rata_dias_base
    from pg_catalog.jsonb_to_recordset(v_linhas)
      as x(cobranca_id uuid, contrato_id uuid, setor_id uuid, competencia date,
           vencimento date, descricao text, valor numeric, valor_integral numeric,
           pro_rata_dias integer, pro_rata_dias_base integer,
           fechamento_id uuid, apontamento_ids uuid[])
   where x.fechamento_id is null and x.apontamento_ids is null;

  --  0064 -- AS LINHAS DE HORAS, UMA A UMA, porque cada item precisa do PROPRIO
  -- id para a volta. A volta e conferida por `get diagnostics`: se alguem
  -- faturou a mesma hora entre a guarda e o update, 40001 e nada fica gravado (R1).
  for v_h in
    select x.contrato_id, x.setor_id, x.competencia, x.vencimento, x.descricao,
           x.valor, x.valor_integral, x.fechamento_id, x.apontamento_ids
      from pg_catalog.jsonb_to_recordset(v_linhas)
        as x(contrato_id uuid, setor_id uuid, competencia date, vencimento date, descricao text,
             valor numeric, valor_integral numeric, fechamento_id uuid, apontamento_ids uuid[])
     where x.fechamento_id is not null or x.apontamento_ids is not null
     order by x.descricao
  loop
    insert into public.fatura_itens
      (espaco_id, fatura_id, cobranca_id, contrato_id, setor_id, competencia,
       vencimento, descricao, valor, valor_integral, pro_rata_dias, pro_rata_dias_base)
    values (v_espaco, v_fatura, null, v_h.contrato_id, v_h.setor_id, v_h.competencia,
            v_h.vencimento, v_h.descricao, v_h.valor, v_h.valor_integral, null, null)
    returning id into v_item;
    if v_h.fechamento_id is not null then
      update public.contrato_fechamentos_horas fh
         set fatura_item_id = v_item
       where fh.id = v_h.fechamento_id and fh.situacao = 'fechado' and fh.fatura_item_id is null;
      get diagnostics v_n = row_count;
      if v_n <> 1 then
        raise exception '%', c_corrida using errcode = '40001';
      end if;
    else
      update public.apontamentos a
         set fatura_item_id = v_item
       where a.id = any (v_h.apontamento_ids) and a.fechamento_id is null and a.fatura_item_id is null;
      get diagnostics v_n = row_count;
      if v_n is distinct from array_length(v_h.apontamento_ids, 1) then
        raise exception '%', c_corrida using errcode = '40001';
      end if;
    end if;
  end loop;

  --  PASSO 6 -- CARIMBAR `faturada_em`, com `get diagnostics` conferindo. A
  -- guarda 10 LE; este `update` ESCREVE; entre os dois ha uma janela, e o
  -- pooler e session mode com outras sessoes vivas. O 40001 diz ao cliente que
  -- e para tentar de novo -- nao que os dados estavam errados.
  if coalesce(array_length(p_cobrancas, 1), 0) > 0 then
    select count(distinct u.x) into v_esperado from pg_catalog.unnest(p_cobrancas) as u(x);
    update public.contrato_cobrancas cc
       set faturada_em = now()
     where cc.id = any (p_cobrancas)
       and cc.faturada_em is null
    ;
    get diagnostics v_n = row_count;
    if v_n <> v_esperado then
      raise exception '%', c_corrida using errcode = '40001';
    end if;
  end if;

  --  PASSO 7 -- CONFERIR O TOTAL CONTRA O QUE FICOU GRAVADO. E CONFERENCIA,
  -- NAO GUARDA: nao entra na contagem de guardas nem na das mensagens de 22023.
  select coalesce(sum(fi.valor), 0) into v_conferencia
    from public.fatura_itens fi where fi.fatura_id = v_fatura;
  if v_conferencia <> v_total then
    raise exception '%', c_divergencia using errcode = '55000';
  end if;

  select cl.nome into v_cliente from public.clientes cl where cl.id = p_cliente;

  --  PASSO 8 -- UM TITULO POR (vencimento, setor_id) -- 8.4. O laco anda os
  -- GRUPOS, nunca as linhas uma a uma: duas competencias com o mesmo vencimento
  -- e o mesmo setor sao UM titulo, e e isso que faz a baixa ser por vencimento.
  --  A REGUA E MAIS GRANULAR QUE N4, NUNCA MENOS: um titulo de dois setores
  -- NAO TEM SETOR DEFINIVEL e cairia fora da DRE de todos, em silencio.
  for v_g in
    select fi.vencimento as venc, fi.setor_id as setor, sum(fi.valor) as valor
      from public.fatura_itens fi
     where fi.fatura_id = v_fatura
     group by fi.vencimento, fi.setor_id
     order by fi.vencimento
  loop
    insert into public.transacoes
      (espaco_id, conta_id, valor, tipo, descricao, data, efetivada, setor_id, criado_por)
    values (
      v_espaco, p_conta, v_g.valor,
      'entrada'::public.tipo_transacao,
      --  O VENCIMENTO VAI NA DESCRICAO, e nao e enfeite: uma fatura de tres
      -- meses gera TRES linhas na tela de Lancamentos, e sem a data elas ficam
      -- identicas e alguem apaga duas achando que e emissao duplicada. ASCII
      -- puro; `to_char` para nao depender de locale.
      'Fatura #' || v_numero || coalesce(' - ' || v_cliente, '')
        || ' (venc. ' || pg_catalog.to_char(v_g.venc, 'DD/MM/YYYY') || ')',
      v_g.venc,
      false,          --  PENDENTE. E O QUE A TORNA CONTA A RECEBER.
      v_g.setor,      --  EXPLICITO -- D5 de 0054
      v_uid
    )
    returning id into v_tx;

    --  ATENCAO -- NAO E REDUNDANTE, E A OMISSAO E SILENCIOSA. Com o setor do
    -- GRUPO nulo o curto-circuito de `trg_preencher_setor` (0031:123-125) NAO
    -- acontece e 0031:143-146 grava o setor de `auth.uid()` -- que aqui e O
    -- EMISSOR. Sem estas duas linhas, todo titulo de item sem setor (contrato
    -- sem setor, ou item AVULSO) cai na DRE do setor pessoal de quem emitiu,
    -- sem excecao e sem aviso. Molde LITERAL da guarda 9a de aprovar_pedido
    -- (0054:667-694), INCLUSIVE o `if`: incondicional, este update apagaria o
    -- setor explicito quando ele existe.
    --  E COM N4 ELE RODA DENTRO DO LACO: um `if` unico, fora, olharia UM setor
    -- so e deixaria os outros titulos com o setor do emissor.
    --  NAO EXISTE `v_contrato` AQUI: com N5 a fatura e do CLIENTE e os
    -- contratos estao desagregados nas linhas, entao qualquer
    -- `v_contrato.setor_id` copiado da 0054 morre em 42703 na compilacao.
    if v_g.setor is null then
      update public.transacoes set setor_id = null where id = v_tx;
    end if;

    --  OS ITENS DAQUELE GRUPO APONTAM PARA O TITULO. `is not distinct from` no
    -- setor porque ele pode ser NULO nos dois lados, e `=` NAO CASA NULO -- com
    -- `=`, todo item de avulso ficaria com transacao_id NULO e a fatura
    -- nasceria "sem titulo no caixa" sem erro nenhum.
    update public.fatura_itens fi
       set transacao_id = v_tx
     where fi.fatura_id  = v_fatura
       and fi.vencimento = v_g.venc
       and fi.setor_id is not distinct from v_g.setor;

    v_titulos := v_titulos + 1;
  end loop;

  --  PASSO 6.5 -- 0062 -- A APURACAO E OS TITULOS DE RETENCAO (11.2 e 11.3).
  -- ELE VEM DEPOIS DO PASSO 8 E ANTES DO 9, e a posicao e o desenho: precisa
  -- dos titulos principais ja gravados (e o setor deles que a retencao segue) e
  -- tem de rodar antes da D3, que apaga transacoes.
  --   A CONTA NAO MORA AQUI. `calcular_tributos_da_fatura` (Bloco G) e a UNICA
  -- implementacao, e e por chama-la que esta funcao herda as guardas 13 e 14 --
  -- as duas mensagens de 22023 que a assercao 25 proibe neste corpo.
  --   A BASE VAI POR (vencimento, setor_id), a MESMA tripla do passo 8: a conta
  -- decide SE retem pela soma do VENCIMENTO (o pagamento do tomador, Lei 10.833
  -- arts. 30 e 31 par. 3) e so depois rateia pelos setores. Mandar a base ja
  -- somada por vencimento apagaria o eixo do rateio e jogaria a despesa dos
  -- dois setores na DRE de um so.
  select coalesce(pg_catalog.jsonb_agg(
           pg_catalog.jsonb_build_object('vencimento', g.venc,
                                         'setor_id',   g.setor,
                                         'base',       g.valor)), '[]'::jsonb)
    into v_base
    from (select fi.vencimento as venc, fi.setor_id as setor,
                 --  `round(..., 2)` E A ESCALA DO DINHEIRO, e ela e EXPLICITA
                 -- nas DUAS portas de proposito: `sum()` de `numeric` NAO herda
                 -- typmod, e plpgsql NAO aplica typmod a coluna de
                 -- `returns table`. Sem ele a previa devolveria `base: 10000` e
                 -- a emissao gravaria `10000.00` -- MESMO VALOR, texto
                 -- diferente, e a paridade do caso 7 quebraria por FORMA.
                 round(sum(fi.valor), 2) as valor
            from public.fatura_itens fi
           where fi.fatura_id = v_fatura
           group by fi.vencimento, fi.setor_id) g;

  --  A GERACAO 1. As CATORZE colunas saem NOMEADAS da funcao, e o `insert` as
  -- copia uma a uma: um `select t.*` dependeria de a ordem das colunas do
  -- `returns table` casar com a da tabela, e no dia em que uma delas mudasse a
  -- aliquota entraria no campo de valor sem erro nenhum.
  insert into public.fatura_tributos
    (espaco_id, fatura_id, geracao, tributo, natureza, vencimento, setor_id,
     base, aliquota, valor, recolhimento, fato_gerador, fato_gerador_regra,
     parametro_id, regime, parametro_vigencia_inicio, explicacao)
  select v_espaco, v_fatura, 1, t.tributo, t.natureza, t.vencimento, t.setor_id,
         t.base, t.aliquota, t.valor, t.recolhimento, t.fato_gerador,
         t.fato_gerador_regra, t.parametro_id, t.regime,
         t.parametro_vigencia_inicio, t.explicacao
    from public.calcular_tributos_da_fatura(
           v_fatura, v_base, v_total, p_cliente, v_espaco, v_emissao) t;

  --  OS TITULOS DE RETENCAO (7.4). SO o retido `devido` vira lancamento:
  -- `dispensado_minimo`, `dispensado_regime` e `informativo` tem NUMERO e NAO
  -- tem DINHEIRO, e o check `fatura_tributos_dispensa_sem_titulo` e a rede.
  --  UM POR LINHA, e nao um agregado: cada retencao tem DARF proprio, prazo
  -- proprio e comprovante proprio, e um lancamento somado seria impossivel de
  -- conciliar com o comprovante que o cliente manda.
  --  O RECORTE E DAQUI; A ESCRITA E DE `criar_titulo_de_retencao`. NAO HA
  -- `valor > 0` NESTE `where`, e a ausencia e medida: na emissao a base de um
  -- grupo e a soma dos itens daquele vencimento, que `montar_linhas_de_fatura`
  -- nunca deixa chegar a zero -- retido `devido` com valor zero nao existe por
  -- aqui. Na REAPURACAO existe (nota de credito integral zera a base), e por
  -- isso o laco de la tem a condicao a mais.
  for v_r in
    select ft.id as id, ft.valor as valor
      from public.fatura_tributos ft
     where ft.fatura_id = v_fatura
       and ft.geracao   = 1
       and ft.natureza  = 'retido'
       and ft.recolhimento = 'devido'
     order by ft.vencimento, ft.tributo, ft.setor_id
  loop
    --  UMA CASA SO PARA A ESCRITA: a categoria, a descricao, o
    -- `origem_metadata` com o par `darf`/`darf_observacao`, a compensacao do
    -- setor nulo e o `update` que aponta a linha para o titulo estao TODOS em
    -- `criar_titulo_de_retencao`. Este corpo tinha o bloco inteiro copiado da
    -- nota de credito ate a revisao da T6.
    perform public.criar_titulo_de_retencao(v_r.id, p_conta, v_uid);

    v_ret_titulos := v_ret_titulos + 1;
    v_ret_valor   := v_ret_valor + v_r.valor;
  end loop;

  --  PASSO 9 -- A D3 (8.5), POR CONTRATO DOS ITENS (N5). Os contadores
  -- ACUMULAM ao longo do laco e sao zerados ANTES dele (na declaracao): zerar
  -- dentro faria o retorno contar so o ultimo contrato -- e o numero pareceria
  -- plausivel, que e o pior tipo de erro desta fase.
  for v_c in
    select distinct ct.id as id, ct.pedido_id as pedido_id
      from public.fatura_itens fi
      join public.contratos ct on ct.id = fi.contrato_id
     where fi.fatura_id = v_fatura
       and fi.contrato_id is not null
       and fi.cobranca_id is not null   -- 0064 -- item de HORAS nao e "primeira fatura" do contrato (D5)
       and ct.pedido_id  is not null
  loop
    --  "PRIMEIRA FATURA DESTE CONTRATO" se pergunta pelo ITEM (N5), porque
    -- `faturas.contrato_id` nao existe. E o `<> v_fatura` e OBRIGATORIO: os
    -- itens desta fatura JA ESTAO GRAVADOS quando a D3 roda (o passo 9 vem
    -- depois do 4), e sem ele TODA fatura seria "nao primeira", a D3 nunca
    -- rodaria e a dupla contagem voltaria inteira, sem erro nenhum.
    v_primeira := not exists (
      select 1 from public.fatura_itens i
       where i.espaco_id   = v_espaco
         and i.contrato_id = v_c.id
         and i.cobranca_id is not null   -- 0064 -- idem
         and i.fatura_id  <> v_fatura);
    if not v_primeira then
      continue;
    end if;

    v_ids := '{}'::uuid[];
    -- PRIMEIRA VARREDURA -- SO LE. Nada e apagado enquanto houver duvida.
    for v_parcela in
      select pp.numero as numero, pp.valor as valor, pp.vencimento as vencimento,
             pp.transacao_id as transacao_id
        from public.pedido_parcelas pp
       where pp.pedido_id = v_c.pedido_id and pp.transacao_id is not null
       order by pp.numero
    loop
      select t.id as id, t.valor as valor, t.data as data, t.efetivada as efetivada
        into v_t
        from public.transacoes t where t.id = v_parcela.transacao_id;
      -- A parcela pode ter ficado orfa (alguem apagou o lancamento a mao).
      if not found then
        continue;
      end if;
      --  AS JA EFETIVADAS FICAM INTACTAS, SEMPRE -- dinheiro que entrou nao se
      -- desfaz. E o DESVIO DELIBERADO do molde: `cancelar_pedido` RECUSA
      -- (55000); esta RPC NAO E FAIL-CLOSED aqui -- ela MANTEM, CONTA e DEVOLVE
      -- o numero. Recusar transformaria "uma parcela foi recebida" em bloqueio
      -- PERMANENTE de faturamento de um contrato que tem de ser faturado todo
      -- mes, para sempre.
      --  A PERNA NOVA DA 0067, E ELA VEM ANTES DA DE `efetivada`: uma baixa
      -- PARCIAL deixa `efetivada` em FALSE (saldo 700 > 0) e o valor de face
      -- INTACTO, entao as duas pernas de baixo diriam "previsao nao realizada,
      -- pode apagar" -- e o `delete` do fim do bloco levaria os R$ 300 que ja
      -- entraram junto. A baixa PARCIAL e o unico estado que `efetivada` nao
      -- sabe representar, e e ele que esta perna cobre.
      --  DINHEIRO QUE ENTROU NAO SE DESFAZ, e aqui isso NAO significa recusar:
      -- e o MESMO desvio deliberado da perna de `efetivada` logo abaixo --
      -- `cancelar_pedido` RECUSA (55000); esta RPC NAO E FAIL-CLOSED aqui, ela
      -- MANTEM, CONTA e DEVOLVE o numero em `parcelas_mantidas`. Recusar
      -- transformaria "uma parcela foi recebida" em bloqueio PERMANENTE de
      -- faturamento de um contrato que tem de ser faturado todo mes, para
      -- sempre.
      if exists (select 1 from public.titulo_baixas b
                  where b.transacao_id = v_t.id) then
        v_mantidas := v_mantidas + 1;
        continue;
      end if;
      if v_t.efetivada then
        v_mantidas := v_mantidas + 1;
        continue;
      end if;
      if v_t.valor <> v_parcela.valor or v_t.data <> v_parcela.vencimento then
        v_mantidas := v_mantidas + 1;
        continue;
      end if;
      v_ids := v_ids || v_t.id;
    end loop;

    --  SO ENTAO ESCREVE, E A ORDEM E `update` E DEPOIS `delete`. INVERTE-LA
    -- APAGA A D3 EM SILENCIO: `pedido_parcelas.transacao_id` e FK
    -- `on delete set null` (0054:308), entao com o `delete` primeiro o Postgres
    -- JA ZEROU a coluna quando o `update` chega -- o `where` acha ZERO LINHAS,
    -- `substituida_por_fatura_id` fica NULA e NENHUM ERRO E LEVANTADO. O
    -- sintoma so aparece em Vendas, meses depois, como "recebivel removido".
    update public.pedido_parcelas pp
       set transacao_id = null,
           substituida_por_fatura_id = v_fatura
     where pp.pedido_id = v_c.pedido_id
       and pp.transacao_id = any (v_ids);
    --  `v_neutralizadas` VEM DO `update`, nao do `delete`: a unidade contada e
    -- a PARCELA, que e o que o retorno nomeia. Contar o que se quer nomear e o
    -- que sobrevive ao dia em que os dois numeros deixarem de coincidir.
    get diagnostics v_n = row_count;
    v_neutralizadas := v_neutralizadas + v_n;

    --  O `delete` E O ULTIMO ATO DO BLOCO, e e ele que desfaz a dupla
    -- contagem: enquanto aquelas linhas existirem, o mesmo dinheiro esta
    -- previsto duas vezes.
    delete from public.transacoes t where t.id = any (v_ids);
  end loop;

  --  PASSO 10 -- AS SETE CHAVES, E ELAS EXISTEM SEMPRE, inclusive com zero e
  -- `false`. Chave ausente obriga o cliente a um `??` e transforma "nao houve"
  -- em "nao sei".
  --  AS DUAS NOVAS DA 0062 NAO SAO O MESMO NUMERO: `retencoes` e QUANTO o
  -- cliente retem (dinheiro, e o que falta para o liquido) e
  -- `titulos_de_retencao` e QUANTOS lancamentos nasceram no caixa. Com o piso
  -- de 7.2 os dois divergem de proposito: uma fatura pode ter retencao apurada
  -- e ZERO titulo.
  return pg_catalog.jsonb_build_object(
    'numero', v_numero,
    'titulos', v_titulos,
    'parcelas_neutralizadas', v_neutralizadas,
    'parcelas_mantidas', v_mantidas,
    'pro_rata', coalesce(v_pro_rata, false),
    'retencoes', v_ret_valor,
    'titulos_de_retencao', v_ret_titulos);
end $$;

comment on function public.emitir_fatura(uuid, uuid, uuid[], jsonb, date, text, uuid, uuid[], uuid[]) is
  'Emite a fatura do CLIENTE (10.4, N5), apurada pela 0062 (passo 6.5), e desde a 0064 com as HORAS: p_fechamentos (excedente de pacote, 7.6) e p_apontamentos (tempo e material, 7.7) viram itens pela MESMA montar_linhas_de_fatura, e fatura_item_id e gravado no fechamento e nos apontamentos NA MESMA TRANSACAO, conferido por get diagnostics (40001). A D3 so conta item de COBRANCA como primeira fatura do contrato. Devolve as MESMAS SETE chaves. Republicada pela 0064 com drop da assinatura de sete tipos; os dois parametros novos tem default vazio e a chamada de sete argumentos continua resolvendo. Republicada DE NOVO pela 0067 (bloco 5), com drop da assinatura de NOVE tipos: a D3 pergunta ao LIVRO DE BAIXAS antes de `efetivada`, e parcela com baixa e MANTIDA e CONTADA em parcelas_mantidas -- nunca apagada. Sem essa perna a baixa PARCIAL (que deixa efetivada em false e o face intacto) chegava ao delete com dinheiro dentro.';

revoke all on function public.emitir_fatura(uuid, uuid, uuid[], jsonb, date, text, uuid, uuid[], uuid[]) from public, anon, authenticated;
grant execute on function public.emitir_fatura(uuid, uuid, uuid[], jsonb, date, text, uuid, uuid[], uuid[]) to authenticated;

-- --- cancelar_fatura ------------------------------------------------
drop function if exists public.cancelar_fatura(uuid, text);

create or replace function public.cancelar_fatura(p_fatura uuid, p_motivo text)
returns integer   --  QUANTAS COBRANCAS VOLTARAM AO PLANO
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_sessao  constant text := U&'sess\00E3o ausente';
  c_sem_fatura  constant text := U&'fatura n\00E3o encontrada';
  c_sem_vinculo constant text := U&'voc\00EA n\00E3o participa desta empresa';
  c_alcada_ini  constant text := U&'esta fatura tem itens do setor \00AB';
  c_alcada_fim  constant text :=
    U&'\00BB, que est\00E1 fora do seu alcance -- o void desfaz o documento inteiro.';
  c_sem_verbo   constant text :=
    U&'voc\00EA n\00E3o tem al\00E7ada para anular faturas nesta empresa';
  c_nao_emitida constant text := U&'somente uma fatura emitida pode ser anulada';
  c_recebido    constant text :=
    U&'esta fatura j\00E1 teve t\00EDtulo recebido; emita uma nota de cr\00E9dito';
  c_tem_credito constant text :=
    U&'esta fatura j\00E1 tem nota de cr\00E9dito; n\00E3o se anula o que j\00E1 foi creditado';
  c_sem_motivo  constant text := U&'a anula\00E7\00E3o precisa de um motivo';
  c_alterado    constant text :=
    U&'o t\00EDtulo desta fatura foi alterado \00E0 m\00E3o no caixa; ajuste-o antes de anular';
  --  A DECIMA GUARDA -- 0062 -- E ELA E `55000` E NAO `42501` (4.10.2.1): nao e
  -- falta de alcada, e um FATO DO MUNDO que o void nao alcanca. O dinheiro foi
  -- retido pelo cliente e recolhido em DARF; o comprovante existe e o contador
  -- vai compensa-lo. E a doutrina que a fase anterior fixou -- "dinheiro que
  -- entrou nao se desfaz" -- DO LADO DO QUE SAIU.
  c_retencao_paga constant text :=
    U&'esta fatura tem reten\00E7\00E3o j\00E1 paga no caixa: anular apagaria um tributo que foi efetivamente recolhido. Estorne a baixa da reten\00E7\00E3o em Lan\00E7amentos e tente de novo \2014 ou emita uma nota de cr\00E9dito, que preserva o que j\00E1 aconteceu.';
  --  0067 -- A SEGUNDA MENSAGEM DA GUARDA 10, E ELA EXISTE PORQUE OS FATOS SAO
  -- DOIS: "recolhido" (o DARF saiu, `efetivada`) e "pago pela metade" (baixa
  -- parcial, `efetivada` ainda false). "Frase unica so vale quando o fato e o
  -- mesmo" -- o mesmo criterio que separou `c_ret_baixada` de `c_recebido` em
  -- `emitir_credito_de_fatura`.
  --  E ELA NAO SUGERE A NOTA DE CREDITO, ao contrario da de cima. A sugestao e
  -- CERTA no caso recolhido (a reapuracao preserva aquele titulo via
  -- `retido_a_maior`) e ERRADA aqui: a nota de credito recusa este mesmo estado,
  -- com `c_ret_baixada`. Duas mensagens do mesmo sistema mandando fazer o que a
  -- outra recusa e defeito, nao imprecisao.
  c_retencao_baixa constant text :=
    U&'um t\00EDtulo de reten\00E7\00E3o desta fatura tem pagamento PARCIAL no caixa: anular apagaria o lan\00E7amento e a baixa junto. Estorne a baixa da reten\00E7\00E3o em Lan\00E7amentos e tente de novo.';

  v_uid    uuid;
  v_fatura public.faturas%rowtype;
  v_espaco uuid;
  v_msg    text;
  v_nome   text;
  v_s      uuid;
  v_setores uuid[] := '{}'::uuid[];
  v_sem_setor boolean := false;
  v_t      record;
  v_tx     record;
  v_n      integer;
begin
  -- 0067 -- a guarda 6 pergunta `efetivada` OU baixa, nunca so uma.
  --  (da 0064, inalterado: as horas voltam a "a faturar" -- 7.8.)
  -- GUARDAS 1 a 3 -- as comuns.
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception '%', c_sem_sessao using errcode = '28000';
  end if;

  select * into v_fatura from public.faturas f where f.id = p_fatura for update;
  if not found then
    raise exception '%', c_sem_fatura using errcode = 'P0002';
  end if;
  v_espaco := v_fatura.espaco_id;

  if not exists (
    select 1 from public.espaco_membros m
     where m.espaco_id = v_espaco and m.usuario_id = v_uid and m.ativo
  ) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;

  --  GUARDA 4 -- `creditar_fatura`, E NAO `faturar`: anular e desfazer
  -- cobranca, e e disso que a segregacao trata. E AQUI A ALCADA E SOBRE TODOS
  -- OS SETORES, ao contrario da nota de credito (guarda 8 de 9.3): O VOID
  -- DESFAZ O DOCUMENTO INTEIRO -- apaga TODOS os titulos e descarimba TODAS as
  -- cobrancas. Quem alcanca um setor so nao pode apagar o titulo do outro. A
  -- diferenca entre as duas guardas e o ALCANCE DO ATO, nao uma inconsistencia
  -- a "unificar por simetria".
  --  `coalesce(..., false)` EM TODA CHAMADA A `posso_no_setor`, sem excecao
  -- (4.8): ela devolve NULL com argumento nulo e `if not NULL then raise` NAO
  -- ENTRA NO RAMO -- o FAIL-OPEN registrado no CLAUDE.md.
  select array_agg(distinct fi.setor_id) filter (where fi.setor_id is not null),
         bool_or(fi.setor_id is null)
    into v_setores, v_sem_setor
    from public.fatura_itens fi where fi.fatura_id = p_fatura;
  v_setores := coalesce(v_setores, '{}'::uuid[]);
  if coalesce(v_sem_setor, false)
     and not coalesce(public.posso_no_setor(v_espaco, null, 'creditar_fatura'::public.permissao_cargo), false) then
    raise exception '%', c_sem_verbo using errcode = '42501';
  end if;
  foreach v_s in array v_setores loop
    if not coalesce(public.posso_no_setor(v_espaco, v_s, 'creditar_fatura'::public.permissao_cargo), false) then
      select s.nome into v_nome from public.setores s where s.id = v_s;
      v_msg := c_alcada_ini || coalesce(v_nome, '?') || c_alcada_fim;
      raise exception '%', v_msg using errcode = '42501';
    end if;
  end loop;

  --  GUARDA 5 -- a primeira das tres condicoes de 9.1. Segunda chamada e ERRO,
  -- nao noop.
  if v_fatura.status <> 'emitida' then
    raise exception '%', c_nao_emitida using errcode = '42501';
  end if;

  --  GUARDA 6 -- NENHUM TITULO RECEBIDO (N4: basta UM). E ela, e nao a regua
  -- de calendario que N2 tirou, a defesa real: os titulos que o void apaga sao
  -- todos `efetivada = false`, isto e PREVISAO NAO REALIZADA -- e previsao
  -- pendente nao esta em mes fechado nenhum.
  --  E ELA CONSULTA SO `fatura_itens`, QUE E EXATAMENTE O SEU LIMITE: os
  -- titulos de RETENCAO nao estao ali, nem podem estar -- eles nao sao itens do
  -- documento. Quem os cobre e a guarda 10, logo abaixo.
  --  0067 -- AS DUAS PERNAS CONVIVEM, E ISSO NAO E REDUNDANCIA.
  --   `efetivada` SOZINHA nao ve a baixa PARCIAL: R$ 300 recebidos num titulo
  -- de R$ 1.000 deixam `efetivada` em FALSE, e o void chegava ao `delete`.
  --   O LIVRO SOZINHO nao ve o botao "Conferir" da tela, que grava
  -- `efetivada = true` SEM BAIXA NENHUMA (`PendenciasPage.tsx`) -- e existem
  -- titulos assim em PRODUCAO. Uma guarda so com a perna nova
  -- DESPROTEGERIA exatamente o caso que esta guarda protege hoje.
  --   E A OBJECAO E DE DOMINIO, NAO ERRO DE FK: 55000 com `c_recebido`, ANTES
  -- do `delete`. Se quem barrasse fosse o `on delete restrict` do livro
  -- (bloco 1), o usuario leria "violates foreign key constraint" -- e isso e
  -- DEFEITO, nao protecao. A FK e REDE; esta guarda e a PORTA.
  if exists (select 1 from public.fatura_itens fi
               join public.transacoes t on t.id = fi.transacao_id
              where fi.fatura_id = p_fatura
                and (t.efetivada
                     or exists (select 1 from public.titulo_baixas b
                                 where b.transacao_id = t.id))) then
    raise exception '%', c_recebido using errcode = '55000';
  end if;

  --  GUARDA 10 -- 0062 -- NENHUMA RETENCAO JA EFETIVADA (4.10.2.1). Espelho da
  -- guarda 6 para os titulos que NAO estao em `fatura_itens`.
  --   A POSICAO E DESENHO, e nao ordem de escrita: DEPOIS da 6 e ANTES da 7,
  -- porque ela e da MESMA FAMILIA da 6 e o usuario deve ver as duas objecoes na
  -- ordem em que o dinheiro acontece.
  --   E O CASO NAO E TEORICO: a baixa do titulo de retencao e INDEPENDENTE da
  -- do principal (divida 218), entao a guarda 6 pode passar (principal
  -- pendente) com o DARF ja pago. Sem esta guarda, a fatura seria anulada e o
  -- lancamento conciliado APAGADO DO CAIXA, sem bloqueio nenhum.
  --   VARRE TODAS AS GERACOES, e e o MESMO recorte que o efeito 1-B usa.
  --   0067 -- A MESMA PERNA DO LIVRO, PELO MESMO MOTIVO. O efeito 1-B abaixo
  -- tambem apaga `transacoes` (as de RETENCAO), e uma baixa PARCIAL num titulo
  -- de DARF deixa `efetivada` em false exatamente como no principal -- o void
  -- passaria por esta guarda e morreria no `on delete restrict`, entregando
  -- 23001/23503 ao usuario. A guarda 6 e esta sao espelho uma da outra, e
  -- espelho tem de refletir as DUAS pernas.
  --   DUAS PERNAS, DUAS MENSAGENS -- e nao um `or` com frase unica: os fatos sao
  -- dois e o conserto que o usuario tem de fazer e o mesmo, mas o que ele deve
  -- fazer DEPOIS nao e (so o caso recolhido tem a nota de credito como saida).
  --   A DE `efetivada` VEM PRIMEIRO: dinheiro que SAIU e o fato mais forte, e um
  -- titulo pode ter as duas coisas (baixa parcial hoje, quitacao amanha) -- a
  -- ordem decide qual objecao o usuario le, e ele deve ler a mais grave.
  if exists (
    select 1 from public.fatura_tributos ft
      join public.transacoes t on t.id = ft.transacao_id
     where ft.fatura_id = p_fatura and t.efetivada
  ) then
    raise exception '%', c_retencao_paga using errcode = '55000';
  elsif exists (
    select 1 from public.fatura_tributos ft
      join public.transacoes t on t.id = ft.transacao_id
     where ft.fatura_id = p_fatura
       and exists (select 1 from public.titulo_baixas b
                    where b.transacao_id = t.id)
  ) then
    raise exception '%', c_retencao_baixa using errcode = '55000';
  end if;

  -- GUARDA 7 -- nenhum credito emitido sobre ela.
  if exists (select 1 from public.fatura_creditos fc where fc.fatura_id = p_fatura) then
    raise exception '%', c_tem_credito using errcode = '55000';
  end if;

  --  GUARDA 8 -- ANULACAO SEM MOTIVO NAO E DOCUMENTO. `btrim` e nao `is null`:
  -- a tela devolve string vazia quando o usuario apaga o campo, e dois espacos
  -- passam por qualquer teste de nulidade.
  if coalesce(pg_catalog.btrim(p_motivo), '') = '' then
    raise exception '%', c_sem_motivo using errcode = '22023';
  end if;

  --  GUARDA 9 -- ALGUM TITULO FOI ALTERADO A MAO. A COMPARACAO E POR TITULO,
  -- contra a soma dos itens QUE APONTAM PARA ELE -- `valor <> faturas.total`
  -- acusaria adulteracao em TODA fatura de mais de um vencimento (N4). Ela
  -- continua honesta aqui por causa da condicao 3 (nenhum credito): sem
  -- creditos, o pendente de cada titulo E a soma dos itens dele.
  --  `emitir_credito_de_fatura` NAO PODE COPIAR ESTA EXPRESSAO (9.3, guarda
  -- 10): la existem creditos por definicao. A frase e a mesma; a conta, nao.
  --  E ELA NAO OLHA O TITULO DE RETENCAO, e a ausencia e decisao: o valor dele
  -- nao sai de `fatura_itens`, sai da apuracao -- comparar os dois aqui
  -- acusaria adulteracao em toda fatura com retencao.
  for v_t in
    select fi.transacao_id as id, sum(fi.valor) as soma, min(fi.vencimento) as venc
      from public.fatura_itens fi
     where fi.fatura_id = p_fatura and fi.transacao_id is not null
     group by fi.transacao_id
  loop
    select t.valor as valor, t.data as data into v_tx
      from public.transacoes t where t.id = v_t.id;
    if found and (v_tx.valor <> v_t.soma or v_tx.data <> v_t.venc) then
      raise exception '%', c_alterado using errcode = '55000';
    end if;
  end loop;

  --  EFEITO 1 -- APAGAR TODOS OS TITULOS (N4), e APAGAR e nao contra-lancar:
  -- `transacoes` e o caixa GERENCIAL, nao um livro-razao, e duas linhas de
  -- R$ 15.000 que se anulam inflam receita bruta em toda analise
  -- (0054:725-732). A linha que se apaga e uma PREVISAO NAO REALIZADA -- e a
  -- condicao 2 que garante isso. Os `fatura_itens.transacao_id` ficam nulos
  -- pelo `set null` da FK.
  delete from public.transacoes t
   where t.id in (select distinct fi.transacao_id from public.fatura_itens fi
                   where fi.fatura_id = p_fatura and fi.transacao_id is not null);

  --  EFEITO 1-B -- 0062 -- OS TITULOS DE RETENCAO (4.10.2). Sem ele, a fatura
  -- anulada deixaria DESPESAS DE RETENCAO FANTASMAS no caixa, para sempre: o
  -- dono veria imposto a pagar de uma fatura que nao existe.
  --   O CRITERIO E A FK `fatura_tributos.transacao_id`, E NAO `origem_metadata`.
  -- Os titulos de retencao NAO estao em `fatura_itens`, que e de onde o efeito
  -- 1 tira os ids -- e um `@>` sobre `jsonb` dependeria de a emissao ter escrito
  -- a chave na forma exata: errada a forma, ele apaga ZERO LINHAS EM SILENCIO e
  -- a despesa fantasma fica. `origem_metadata.fonte` continua sendo a marca de
  -- LEITURA (o 11.5, o caso 13, o 0062_down); ACHAR NAO E APAGAR.
  --   TODAS AS GERACOES (`where fatura_id = p_fatura`), sem recorte por
  -- `max(geracao)`: uma fatura que ja sofreu nota de credito tem geracoes 1..N,
  -- e um recorte pela vigente deixaria orfao qualquer titulo que uma reapuracao
  -- tenha esquecido de recriar. E o MESMO recorte que a guarda 10 varre.
  --   E AS LINHAS DE `fatura_tributos` NAO SAO APAGADAS: `transacao_id` e
  -- `on delete set null` (4.7), entao a apuracao FICA com `transacao_id` nulo --
  -- que e o estado que a historia fiscal precisa. A apuracao da fatura anulada
  -- fica INALTERADA E SEM MARCA DE CANCELAMENTO: `faturas.status` ja responde
  -- se a fatura vive, e uma coluna de estado seria estado derivado sem
  -- reconciliador. SO O LANCAMENTO NO CAIXA SOME.
  delete from public.transacoes t
   where t.id in (select ft.transacao_id
                    from public.fatura_tributos ft
                   where ft.fatura_id = p_fatura
                     and ft.transacao_id is not null);

  --  EFEITO 2 -- DESCARIMBAR `faturada_em`. A fatura anulada NAO EXISTIU: as
  -- cobrancas voltam ao plano e podem ser faturadas de novo. SEM ESTE PASSO,
  -- anular uma fatura tornaria as competencias dela IMPOSSIVEIS DE COBRAR PARA
  -- SEMPRE -- o defeito mais caro que o void poderia ter.
  update public.contrato_cobrancas cc
     set faturada_em = null
   where cc.id in (select fi.cobranca_id from public.fatura_itens fi
                    where fi.fatura_id = p_fatura and fi.cobranca_id is not null);
  get diagnostics v_n = row_count;

  --  EFEITO 2-B (da 0064) -- AS HORAS VOLTAM A "A FATURAR" (7.8). O excedente do
  -- fechamento e o tempo e material dos itens desta fatura perdem a trava de
  -- fatura; o fechamento continua `fechado`. Depois do `get diagnostics`, de
  -- proposito: o retorno continua contando SO as cobrancas.
  update public.contrato_fechamentos_horas fh
     set fatura_item_id = null
   where fh.fatura_item_id in (select fi.id from public.fatura_itens fi where fi.fatura_id = p_fatura);
  update public.apontamentos a
     set fatura_item_id = null
   where a.fatura_item_id in (select fi.id from public.fatura_itens fi where fi.fatura_id = p_fatura);

  -- EFEITO 3 -- marcar. OS ITENS NAO SAO APAGADOS: "nunca apagar o documento".
  update public.faturas f
     set status = 'cancelada',
         cancelada_em = now(),
         cancelada_por = v_uid,
         cancelamento_motivo = p_motivo
   where f.id = p_fatura;

  --  E AS PARCELAS DO PEDIDO NEUTRALIZADAS PELA D3 NAO VOLTAM (8.5, divida
  -- 198): o void desfaz a fatura, nao o passado. A tela diz isso ANTES de
  -- confirmar.
  return v_n;
end $$;

comment on function public.cancelar_fatura(uuid, text) is
  'Anula (void) uma fatura EMITIDA (9.2): DEZ guardas -- as da 0060 mais a decima da 0062 (nenhuma retencao ja efetivada), que entra DEPOIS da 6 e ANTES da 7 porque e da mesma familia da 6 e o usuario ve as duas objecoes na ordem em que o dinheiro acontece. N2 tirou a do calendario, e a regua de tempo que resta e do PRODUTO, nao do banco. A alcada e creditar_fatura sobre TODOS os setores dos itens, porque o void desfaz o documento inteiro. Apaga TODOS os titulos (apagar, nao contra-lancar) E TAMBEM OS TITULOS DE RETENCAO de TODAS as geracoes, pela FK fatura_tributos.transacao_id e nunca por origem_metadata; as LINHAS de fatura_tributos FICAM, inalteradas e sem marca de cancelamento, com transacao_id nulo pelo on delete set null -- a apuracao e historia fiscal e so o lancamento no caixa some. DESCARIMBA faturada_em -- sem isso as competencias ficariam impossiveis de cobrar para sempre --, marca cancelada e devolve quantas cobrancas voltaram ao plano. Os ITENS NAO sao apagados e as parcelas da D3 NAO voltam (divida 198). Republicada pela 0062 por create or replace, com a assinatura IDENTICA a da 0060. Desde a 0064 tambem LIMPA fatura_item_id dos fechamentos de horas e dos apontamentos dos itens -- o excedente e o tempo e material voltam a a faturar (7.8). Desde a 0067 (bloco 5) as guardas 6 e 10 perguntam `efetivada` OU BAIXA NO LIVRO: as duas pernas convivem porque o botao Conferir grava efetivada sem baixa nenhuma, e a baixa parcial deixa efetivada em false -- uma perna so desprotegeria metade dos casos. A objecao e de DOMINIO (55000), levantada ANTES do delete, para que o usuario nunca leia 23001/23503 do on delete restrict do livro. A guarda 10 tem DUAS MENSAGENS, uma por fato: retencao RECOLHIDA (efetivada) diz para estornar ou emitir nota de credito; retencao com pagamento PARCIAL diz so para estornar, porque a nota de credito recusa esse mesmo estado -- duas mensagens do mesmo sistema mandando fazer o que a outra recusa e defeito. A perna efetivada vem primeiro: dinheiro que saiu e o fato mais forte.';

revoke all on function public.cancelar_fatura(uuid, text) from public, anon, authenticated;
grant execute on function public.cancelar_fatura(uuid, text) to authenticated;

-- --- emitir_credito_de_fatura ------------------------------------------------
drop function if exists public.emitir_credito_de_fatura(uuid, uuid, numeric, text);

create or replace function public.emitir_credito_de_fatura(
  p_fatura uuid, p_titulo uuid, p_valor numeric, p_motivo text)
returns jsonb    --  {numero, efeito, saldo_do_titulo, saldo_da_fatura, retencoes_mantidas}
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_sessao  constant text := U&'sess\00E3o ausente';
  c_sem_fatura  constant text := U&'fatura n\00E3o encontrada';
  c_sem_vinculo constant text := U&'voc\00EA n\00E3o participa desta empresa';
  c_nao_emitida constant text :=
    U&'n\00E3o se credita fatura anulada -- n\00E3o h\00E1 o que reduzir';
  c_valor_nulo  constant text := U&'a nota de cr\00E9dito precisa de um valor';
  c_valor_zero  constant text :=
    U&'o valor da nota de cr\00E9dito precisa ser maior que zero';
  c_sem_motivo  constant text := U&'a nota de cr\00E9dito precisa de um motivo';
  c_escolha_ini constant text := U&'esta fatura tem ';
  c_escolha_fim constant text :=
    U&' t\00EDtulos; escolha contra qual o cr\00E9dito incide';
  c_titulo_alheio constant text :=
    U&'o t\00EDtulo informado n\00E3o \00E9 um t\00EDtulo desta fatura';
  c_alcada_ini  constant text := U&'o t\00EDtulo deste cr\00E9dito \00E9 do setor \00AB';
  c_alcada_fim  constant text := U&'\00BB, que est\00E1 fora do seu alcance';
  c_sem_verbo   constant text :=
    U&'voc\00EA n\00E3o tem al\00E7ada para emitir notas de cr\00E9dito nesta empresa';
  c_teto_tit_ini constant text :=
    U&'o cr\00E9dito n\00E3o pode passar do saldo deste t\00EDtulo, que \00E9 R$ ';
  c_teto_fat_ini constant text :=
    U&'esta fatura n\00E3o tem t\00EDtulo no caixa; o cr\00E9dito n\00E3o pode passar do saldo dela, que \00E9 R$ ';
  c_alterado    constant text :=
    U&'o t\00EDtulo desta fatura foi alterado \00E0 m\00E3o no caixa; ajuste-o antes de creditar';
  --  0067 -- A OBJECAO DO LIVRO DE BAIXAS, e ela e a MESMA FRASE das duas
  -- pernas novas abaixo (o teto e o `titulo_removido`): o fato e um so --
  -- entrou dinheiro neste titulo -- e duas redacoes divergem no primeiro
  -- ajuste. `55000`, NUNCA `23001`/`23503`: a objecao e do NEGOCIO, e a FK do
  -- bloco 1 e so a rede atras dela.
  c_recebido_ini constant text := U&'este t\00EDtulo j\00E1 tem R$ ';
  c_recebido_fim constant text :=
    U&' recebidos; o cr\00E9dito n\00E3o pode passar do saldo em aberto, que \00E9 R$ ';
  --  0067 -- O QUINTO CAMINHO QUE APAGA TITULO, e ele NAO e sobre o principal:
  -- a REAPURACAO (o `delete` mais abaixo) apaga os titulos de RETENCAO
  -- PENDENTES para recria-los na geracao nova. O recorte dela e `not
  -- efetivada`, e titulo de DARF com baixa PARCIAL fica `efetivada = false`
  -- exatamente como o principal -- entrava no `delete` e batia no
  -- `on delete restrict` do livro, entregando 23001/23503 ao usuario.
  --  E A MENSAGEM E OUTRA, de proposito: aqui o dinheiro nao e do CLIENTE, e do
  -- fisco, e o conserto que o usuario tem de fazer e outro (estornar a baixa da
  -- RETENCAO, nao a do principal). Frase unica so vale quando o fato e o mesmo.
  c_ret_baixada constant text :=
    U&'um t\00EDtulo de reten\00E7\00E3o desta fatura tem baixa no caixa: a nota de cr\00E9dito refaz a apura\00E7\00E3o e precisaria apagar esse lan\00E7amento. Estorne a baixa da reten\00E7\00E3o em Lan\00E7amentos e tente de novo.';

  --  O QUE A REAPURACAO PRECISA -- 0062 -- e a categoria, os codigos de DARF e
  -- o fail-closed do 1708 NAO ESTAO MAIS AQUI: eles moram em
  -- `criar_titulo_de_retencao`, que este corpo e o passo 6.5 da emissao
  -- compartilham. "Duas redacoes da mesma regra divergem no primeiro ajuste", e
  -- a divida 232 ja tem hora marcada para editar aquele `case`.
  --  AS DUAS CLAUSULAS PADRAO DA EXPLICACAO DO RETIDO, para serem TROCADAS na
  -- linha do retido a maior. `replace` e nao regex: em `U&'...'` a barra e o
  -- proprio escape, e `\s` nao compila.
  c_ret_cliente  constant text := U&' \2014 retido pelo cliente no pagamento';
  c_ret_tomador  constant text := U&' \2014 retido pelo tomador no pagamento';
  --  A FRASE DE 4.10.2.2, LITERAL. A padrao MENTIRIA: `base` e `aliquota`
  -- continuam sendo os da REAPURACAO, e "IRRF 1,50% sobre R$ 5.000,00" ao lado
  -- de um `valor` de R$ 150,00 faria a ficha parecer errada.
  c_e_maior      constant text :=
    U&' \2014 R$ %s j\00E1 retidos e recolhidos sobre a base anterior; R$ %s recolhidos a maior ap\00F3s a nota de cr\00E9dito, cr\00E9dito a compensar na apura\00E7\00E3o';

  v_uid     uuid;
  v_fatura  public.faturas%rowtype;
  v_espaco  uuid;
  v_msg     text;
  v_nome    text;
  v_s       uuid;
  v_setores uuid[] := '{}'::uuid[];
  v_sem_setor boolean := false;
  v_n_titulos integer;
  v_titulo  uuid;
  v_tx      record;
  v_soma    numeric(14,2);
  v_creditado numeric(14,2);
  v_saldo_titulo numeric(14,2);
  --  0067 -- O SALDO DO LIVRO, E ELE E OUTRA CONTA (ver o calculo abaixo).
  v_saldo_livro  numeric(14,2);
  v_saldo_fatura numeric(14,2);
  v_efeito  text;
  v_numero  integer;
  v_saida   uuid;
  v_cliente text;
  v_retorno_saldo numeric(14,2);

  --  A REAPURACAO -- 0062 -- os nomes novos deste corpo.
  v_emissao   date;
  v_geracao   integer;
  v_nova      integer;
  v_base      jsonb;
  v_total_novo numeric(14,2);
  v_conta     uuid;
  v_efet_id   uuid;
  v_efet_valor numeric(14,2);
  v_reapurado numeric(14,2);
  v_a_maior   numeric(14,2);
  v_expl      text;
  --  QUANTOS TITULOS DE RETENCAO JA EFETIVADOS FORAM MANTIDOS -- molde literal
  -- do `parcelas_mantidas` da D3. Zerado na declaracao, como ele.
  v_ret_mantidas integer := 0;
  v_r         record;
  v_g         record;
begin
  -- 0067 -- o teto do credito e a perna `titulo_removido` leem o SALDO DO LIVRO.
  --
  -- GUARDAS 1 a 3 -- as comuns.
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception '%', c_sem_sessao using errcode = '28000';
  end if;

  select * into v_fatura from public.faturas f where f.id = p_fatura for update;
  if not found then
    raise exception '%', c_sem_fatura using errcode = 'P0002';
  end if;
  v_espaco := v_fatura.espaco_id;

  if not exists (
    select 1 from public.espaco_membros m
     where m.espaco_id = v_espaco and m.usuario_id = v_uid and m.ativo
  ) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;

  --  GUARDA 4 -- O ESTADO DO DOCUMENTO. Ela e a PRIMEIRA das especificas
  -- porque nao depende de nada resolvido.
  if v_fatura.status <> 'emitida' then
    raise exception '%', c_nao_emitida using errcode = '42501';
  end if;

  -- GUARDA 5 -- `p_valor`, com a perna do nulo EXPLICITA E PRIMEIRA.
  if p_valor is null then
    raise exception '%', c_valor_nulo using errcode = '22023';
  end if;
  if p_valor <= 0 then
    raise exception '%', c_valor_zero using errcode = '22023';
  end if;

  -- GUARDA 6 -- o motivo.
  if coalesce(pg_catalog.btrim(p_motivo), '') = '' then
    raise exception '%', c_sem_motivo using errcode = '22023';
  end if;

  --  GUARDA 7 -- `p_titulo` (N4). E ELA QUE RESOLVE O ALVO, e por isso vem
  -- ANTES da 8 (alcada), da 9 (teto) e da 10 (adulteracao), que sao TODAS
  -- LEITORAS DELE. Na ordem antiga -- a alcada como guarda 4 --, um `p_titulo`
  -- nulo numa fatura de tres titulos devolvia 42501 ("voce nao tem permissao")
  -- onde a spec promete 22023 ("escolha contra qual"): o operador levava uma
  -- acusacao de alcada por um erro de digitacao. ERRO DE ARGUMENTO VEM ANTES DE
  -- ERRO DE PERMISSAO SEMPRE QUE A PERMISSAO DEPENDER DO ARGUMENTO.
  select count(distinct fi.transacao_id) into v_n_titulos
    from public.fatura_itens fi
   where fi.fatura_id = p_fatura and fi.transacao_id is not null;
  --  NULO NUMA FATURA DE UM TITULO SO E LEGITIMO (o caso comum), e NULO NUMA
  -- FATURA DE ZERO TITULOS TAMBEM -- e a UNICA porta do efeito 'sem_titulo':
  -- "mais de um" e falso quando nao ha nenhum.
  if p_titulo is null and v_n_titulos > 1 then
    v_msg := c_escolha_ini || v_n_titulos::text || c_escolha_fim;
    raise exception '%', v_msg using errcode = '22023';
  end if;
  if p_titulo is not null
     and not exists (select 1 from public.fatura_itens fi
                      where fi.fatura_id = p_fatura and fi.transacao_id = p_titulo) then
    raise exception '%', c_titulo_alheio using errcode = '22023';
  end if;
  if p_titulo is not null then
    v_titulo := p_titulo;
  elsif v_n_titulos = 1 then
    select distinct fi.transacao_id into v_titulo
      from public.fatura_itens fi
     where fi.fatura_id = p_fatura and fi.transacao_id is not null;
  else
    v_titulo := null;
  end if;

  if v_titulo is not null then
    select t.id as id, t.valor as valor, t.data as data, t.efetivada as efetivada,
           t.setor_id as setor_id, t.conta_id as conta_id
      into v_tx
      from public.transacoes t where t.id = v_titulo;
  end if;

  --  GUARDA 8 -- A ALCADA E DO TITULO, e nao do conjunto dos setores da fatura
  -- (N1 + N4 + N5). Exigir todos os setores quebraria a gestao descentralizada
  -- que N5 criou: numa fatura consolidada, o gestor do setor A nao conseguiria
  -- creditar o titulo do PROPRIO setor. A REGUA E O ALCANCE DO ATO: o void
  -- apaga TODOS os titulos e precisa de todos os setores; o credito mexe em UM
  -- titulo e precisa DAQUELE setor.
  --  A EXCECAO E O 'sem_titulo', E ELA E UMA REGRA PROPRIA, NAO UMA DISPENSA:
  -- sem titulo nao ha setor de onde partir, e a exigencia VOLTA a ser sobre
  -- TODOS os setores dos itens -- inclusive os SEM setor, que qualquer escopo
  -- alcanca (5.10, terceira perna). FAIL-CLOSED ONDE O ALVO NAO EXISTE.
  --  `coalesce(..., false)` EM TODAS AS QUATRO CHAMADAS (4.8): `posso_no_setor`
  -- devolve NULL com argumento nulo, e `if not NULL then raise` NAO ENTRA NO
  -- RAMO -- a guarda de alcada SUMIRIA.
  if v_titulo is not null then
    if not coalesce(public.posso_no_setor(v_espaco, v_tx.setor_id,
                                          'creditar_fatura'::public.permissao_cargo), false) then
      if v_tx.setor_id is null then
        raise exception '%', c_sem_verbo using errcode = '42501';
      end if;
      select s.nome into v_nome from public.setores s where s.id = v_tx.setor_id;
      v_msg := c_alcada_ini || coalesce(v_nome, '?') || c_alcada_fim;
      raise exception '%', v_msg using errcode = '42501';
    end if;
  else
    select array_agg(distinct fi.setor_id) filter (where fi.setor_id is not null),
           bool_or(fi.setor_id is null)
      into v_setores, v_sem_setor
      from public.fatura_itens fi where fi.fatura_id = p_fatura;
    v_setores := coalesce(v_setores, '{}'::uuid[]);
    if coalesce(v_sem_setor, false)
       and not coalesce(public.posso_no_setor(v_espaco, null,
                                              'creditar_fatura'::public.permissao_cargo), false) then
      raise exception '%', c_sem_verbo using errcode = '42501';
    end if;
    foreach v_s in array v_setores loop
      if not coalesce(public.posso_no_setor(v_espaco, v_s,
                                            'creditar_fatura'::public.permissao_cargo), false) then
        select s.nome into v_nome from public.setores s where s.id = v_s;
        v_msg := c_alcada_ini || coalesce(v_nome, '?') || c_alcada_fim;
        raise exception '%', v_msg using errcode = '42501';
      end if;
    end loop;
  end if;

  --  O SALDO DA FATURA -- `total` menos TODOS os creditos dela.
  select coalesce(sum(fc.valor), 0) into v_creditado
    from public.fatura_creditos fc where fc.fatura_id = p_fatura;
  v_saldo_fatura := v_fatura.total - v_creditado;

  --  O SALDO DO TITULO -- a soma dos itens que apontam para ele MENOS os
  -- creditos com aquele `titulo_id`. E a mesma conta da guarda 10.
  if v_titulo is not null then
    select coalesce(sum(fi.valor), 0) into v_soma
      from public.fatura_itens fi
     where fi.fatura_id = p_fatura and fi.transacao_id = v_titulo;
    select coalesce(sum(fc.valor), 0) into v_creditado
      from public.fatura_creditos fc
     where fc.fatura_id = p_fatura and fc.titulo_id = v_titulo;
    v_saldo_titulo := v_soma - v_creditado;

    --  0067 -- O SALDO DO LIVRO, E ELE NAO SUBSTITUI O DE CIMA -- SAO DUAS
    -- CONTAS DIFERENTES, e trocar uma pela outra quebra a guarda 10:
    --   `v_saldo_titulo` = quanto do titulo AINDA NAO FOI CREDITADO (soma dos
    -- itens menos as notas de credito). E com ele que a guarda 10 compara
    -- `transacoes.valor`, e a baixa NAO MEXE no valor de face -- se este
    -- variavel passasse a valer o saldo do livro, TODO titulo com baixa seria
    -- acusado de "alterado a mao" e a nota de credito ficaria impossivel.
    --   `v_saldo_livro` = quanto o cliente AINDA DEVE (face menos o que ja
    -- entrou). E a UNICA definicao dessa conta no banco e mora em
    -- `public.saldo_do_titulo` (bloco 2); ninguem a recalcula aqui.
    v_saldo_livro := public.saldo_do_titulo(v_titulo);
  end if;

  --  GUARDA 9 -- O TETO, E ELE TEM DUAS FORMAS, uma por estado da fatura. SEM
  -- A SEGUNDA, O EFEITO 'sem_titulo' E INALCANCAVEL: numa fatura sem titulo o
  -- saldo do titulo escolhido e ZERO, e todo credito positivo era recusado --
  -- um efeito documentado que nenhuma chamada podia produzir.
  if v_titulo is not null then
    if p_valor > v_saldo_titulo then
      v_msg := c_teto_tit_ini || pg_catalog.to_char(v_saldo_titulo, 'FM999999990.00');
      raise exception '%', v_msg using errcode = '22023';
    end if;
    --  0067 -- A SEGUNDA PERNA DO TETO: O DINHEIRO QUE JA ENTROU.
    --   O teto de cima era CEGO AO LIVRO -- num titulo de R$ 1.000 com R$ 300
    -- recebidos ele aceitava um credito de R$ 1.000 (o cliente deve 700), o
    -- efeito eleito virava `titulo_removido` e a RPC ia apagar a `transacao`
    -- com o dinheiro pendurado nela.
    --   ELA VEM DEPOIS DA DE CIMA, e a ordem e desenho: creditar acima do que
    -- ainda existe do documento e ERRO DE ARGUMENTO (22023); creditar acima do
    -- que o cliente ainda deve e FATO DO MUNDO (55000).
    --   E ELA SO VALE NO TITULO PENDENTE. No titulo RECEBIDO o saldo do livro
    -- e zero e o credito NAO o toca: o efeito e `devolucao_criada`, que nasce
    -- uma saida ao lado -- recusar ali mataria o unico caminho que a tabela de
    -- 9.1 prescreve para dinheiro que entrou.
    if not v_tx.efetivada and p_valor > v_saldo_livro then
      v_msg := c_recebido_ini
               || pg_catalog.to_char(v_tx.valor - v_saldo_livro, 'FM999999990.00')
               || c_recebido_fim
               || pg_catalog.to_char(v_saldo_livro, 'FM999999990.00');
      raise exception '%', v_msg using errcode = '55000';
    end if;
  else
    if p_valor > v_saldo_fatura then
      v_msg := c_teto_fat_ini || pg_catalog.to_char(v_saldo_fatura, 'FM999999990.00');
      raise exception '%', v_msg using errcode = '22023';
    end if;
  end if;

  --  GUARDA 10 -- O TITULO ALTERADO A MAO. A EXPRESSAO E
  -- `transacoes.valor <> saldo_do_TITULO_antes_deste_credito`, e NUNCA
  -- `<> faturas.total`. Copiar a do void TORNA O SEGUNDO CREDITO IMPOSSIVEL: um
  -- credito parcial de R$ 300 sobre um titulo de R$ 1.000 reduz
  -- `transacoes.valor` para 700, e a partir dai `valor <> total` e VERDADE
  -- PERMANENTE E LEGITIMA -- o segundo credito morreria em 55000 acusando uma
  -- edicao que A PROPRIA RPC fez. A perna da DATA compara com o vencimento
  -- DAQUELE titulo. So vale no titulo PENDENTE: no recebido o credito nao o
  -- toca.
  --  E ELA CONTINUA OLHANDO SO O PRINCIPAL: o titulo de RETENCAO nao sai de
  -- `fatura_itens` e nao entra nesta conta -- compara-lo aqui acusaria
  -- adulteracao em toda fatura com retencao.
  if v_titulo is not null and not v_tx.efetivada then
    if v_tx.valor <> v_saldo_titulo
       or v_tx.data <> (select min(fi.vencimento) from public.fatura_itens fi
                         where fi.fatura_id = p_fatura and fi.transacao_id = v_titulo) then
      raise exception '%', c_alterado using errcode = '55000';
    end if;
  end if;

  --  O EFEITO NO CAIXA -- as QUATRO pernas, e e aqui que a distincao do
  -- mercado vira codigo. A tabela le "o titulo" como o TITULO ESCOLHIDO: os
  -- outros titulos da mesma fatura NAO SAO TOCADOS por este credito.
  if v_titulo is null then
    v_efeito := 'sem_titulo';
  elsif v_tx.efetivada then
    v_efeito := 'devolucao_criada';
  elsif p_valor >= v_saldo_titulo then
    --  0067 -- O TERCEIRO CAMINHO QUE APAGA TITULO, e a revisao 1 da spec o
    -- esqueceu: os outros dois sao a D3 de `emitir_fatura` e o efeito 1 de
    -- `cancelar_fatura`. O ato deste ramo e um `delete` em `transacoes`, e
    -- `delete` de titulo com dinheiro dentro NAO PODE depender de nenhuma
    -- outra guarda ter funcionado -- a de cima recusa por VALOR, esta recusa
    -- por EXISTENCIA de baixa. FAIL-CLOSED NO ATO, e nao so na antessala.
    if exists (select 1 from public.titulo_baixas b
                where b.transacao_id = v_titulo) then
      v_msg := c_recebido_ini
               || pg_catalog.to_char(v_tx.valor - v_saldo_livro, 'FM999999990.00')
               || c_recebido_fim
               || pg_catalog.to_char(v_saldo_livro, 'FM999999990.00');
      raise exception '%', v_msg using errcode = '55000';
    end if;
    v_efeito := 'titulo_removido';
  else
    v_efeito := 'titulo_reduzido';
  end if;

  select coalesce(max(fc.numero), 0) + 1 into v_numero
    from public.fatura_creditos fc
   where fc.espaco_id = v_espaco and fc.fatura_id = p_fatura;

  --  A ORDEM DE ESCRITA, E ELA NAO E DETALHE DE IMPLEMENTACAO: em TODA perna o
  -- `insert` em `fatura_creditos` vem ANTES de tocar o caixa, com as tres
  -- colunas de trilha preenchidas DO TITULO COMO ELE ESTA AGORA.
  --  Na perna 'titulo_removido' a ordem e obrigatoria por DUAS razoes
  -- diferentes: (1) invertida, o `insert` apontaria `titulo_id` para uma
  -- `transacao` JA APAGADA e morreria em 23503; (2) na ordem certa o `delete`
  -- dispara o `on delete set null` e ZERA o `titulo_id` da linha recem-gravada
  -- -- E ESSE NULO E ESPERADO E E O ESTADO FINAL, porque o snapshot
  -- (vencimento, setor, valor_antes) ja esta la.
  insert into public.fatura_creditos
    (espaco_id, fatura_id, numero, valor, motivo, efeito, titulo_id,
     titulo_vencimento, titulo_setor_id, titulo_valor_antes, emitido_por)
  values (v_espaco, p_fatura, v_numero, p_valor, p_motivo, v_efeito,
          v_titulo,
          case when v_titulo is null then null else v_tx.data end,
          case when v_titulo is null then null else v_tx.setor_id end,
          case when v_titulo is null then null else v_saldo_titulo end,
          v_uid);

  if v_efeito = 'titulo_reduzido' then
    update public.transacoes t set valor = t.valor - p_valor where t.id = v_titulo;
    v_retorno_saldo := v_saldo_titulo - p_valor;

  elsif v_efeito = 'titulo_removido' then
    --  APAGA A `transacao` -- previsao nao realizada. O `set null` da FK zera
    -- `fatura_creditos.titulo_id` e `fatura_itens.transacao_id` daquele titulo;
    -- os itens dos OUTROS titulos continuam apontando para os deles (N4).
    delete from public.transacoes t where t.id = v_titulo;
    --  ZERO AQUI E FATO, NAO AUSENCIA: o pendente CHEGOU a zero, e foi isso que
    -- apagou a linha.
    v_retorno_saldo := 0;

  elsif v_efeito = 'devolucao_criada' then
    --  O DINHEIRO ENTROU: a entrada NAO E TOCADA -- nem apagada, nem reduzida.
    -- O que nasce e a DEVOLUCAO A PAGAR. Apagar destruiria a trilha do que
    -- entrou, que e o que a tabela de 9.1 proibe. Quem "unificar por simetria"
    -- com o void quebra uma das duas.
    select cl.nome into v_cliente
      from public.clientes cl where cl.id = v_fatura.cliente_id;
    insert into public.transacoes
      (espaco_id, conta_id, valor, tipo, descricao, data, efetivada, setor_id, criado_por)
    values (
      v_espaco,
      v_tx.conta_id,        --  A CONTA DA PROPRIA ENTRADA creditada: o dinheiro
                            -- entrou naquela conta, e devolver por outra faria o
                            -- saldo das duas mentir.
      p_valor,
      'saida'::public.tipo_transacao,
      'Devolucao - Fatura #' || v_fatura.numero || coalesce(' - ' || v_cliente, ''),
      current_date,         --  E NAO o vencimento do titulo: a devolucao e uma
                            -- obrigacao que NASCE HOJE. Data-la no passado a
                            -- faria aparecer JA VENCIDA no instante em que nasce.
      false,                --  CONTA A PAGAR.
      v_tx.setor_id,        --  O SETOR DO TITULO CREDITADO (N5).
      v_uid
    )
    returning id into v_saida;
    --  A COMPENSACAO DO SETOR NULO E OBRIGATORIA AQUI TAMBEM, e o erro custa
    -- MAIS que na entrada: sem ela a DESPESA cai na DRE de quem emitiu o
    -- credito (0031:143-146), e a do setor certo nao a ve.
    if v_tx.setor_id is null then
      update public.transacoes t set setor_id = null where t.id = v_saida;
    end if;
    update public.fatura_creditos fc
       set transacao_id = v_saida
     where fc.espaco_id = v_espaco and fc.fatura_id = p_fatura and fc.numero = v_numero;
    --  O titulo foi RECEBIDO e o credito nao o toca: quem carrega o valor deste
    -- credito e a devolucao.
    v_retorno_saldo := v_tx.valor;

  else
    --  'sem_titulo' -- nada muda no caixa. `saldo_do_titulo` e NULL: a chave
    -- EXISTE, o valor NAO. `0.00` aqui seria uma MENTIRA DE TELA, e da pior
    -- especie -- o aviso diria "o saldo do titulo caiu para R$ 0,00" sobre um
    -- titulo que NUNCA ESTEVE NO CAIXA, indistinguivel do 'titulo_removido',
    -- que e o fato oposto.
    v_retorno_saldo := null;
  end if;

  --  PASSO NOVO -- 0062 -- A REAPURACAO SOBRE A BASE REDUZIDA (4.10.2, 4.10.2.2).
  --   ELA VEM DEPOIS DO EFEITO NO CAIXA, e a posicao e desenho: a base nova ja
  -- tem de contar ESTE credito, que so existe depois do `insert` em
  -- `fatura_creditos` acima.
  --   A NOVA GERACAO RECALCULA TUDO, nao a diferenca: `geracao = max + 1`, e a
  -- anterior FICA (4.6, append-only por geracao). A conta NAO MORA AQUI --
  -- `calcular_tributos_da_fatura` e a UNICA implementacao, e e por chama-la que
  -- esta funcao herda as guardas 13 e 14.
  select coalesce(max(ft.geracao), 0) into v_geracao
    from public.fatura_tributos ft where ft.fatura_id = p_fatura;

  --  `v_geracao = 0` E A FATURA ANTERIOR A PARAMETRIZACAO FISCAL (8.3), e ela
  -- NAO E REAPURADA: nunca teve apuracao, e forcar uma agora leria a vigencia
  -- de hoje contra um documento antigo -- ou recusaria a nota de credito inteira
  -- pela guarda 13, num caminho que a 0060 sempre permitiu. "Nao ha apuracao
  -- para ela" e o estado que a ficha ja sabe mostrar.
  if v_geracao > 0 then
    --  A DATA DO FATO GERADOR SAI DE `faturas.emitida_em`, NUNCA de `now()`
    -- (2.1, decisao 2): a reapuracao explica o MESMO documento, sob a MESMA
    -- vigencia que a emissao usou. Ler o relogio aqui reescreveria a historia da
    -- fatura com a lei de hoje.
    v_emissao := v_fatura.emitida_em::date;

    --  A BASE POR (vencimento, setor_id) -- a MESMA tripla do passo 8 da 0060 e
    -- do passo 6.5 da emissao --, REDUZIDA pelos creditos daquele titulo.
    --   O RECORTE DO CREDITO E PELO SNAPSHOT (`titulo_vencimento`,
    -- `titulo_setor_id`) E NAO POR `titulo_id`: `titulo_id` e `on delete set
    -- null`, entao um credito que TENHA REMOVIDO o titulo ficaria com a FK nula
    -- e sumiria da conta -- a base voltaria ao bruto e a retencao renasceria
    -- inteira. O snapshot foi gravado para isso.
    --   `greatest(..., 0)`: a guarda 9 ja impede credito acima do saldo, entao
    -- o negativo nao acontece -- e o `check (base >= 0)` nao e lugar de
    -- descobrir isso.
    select coalesce(pg_catalog.jsonb_agg(
             pg_catalog.jsonb_build_object('vencimento', g.venc,
                                           'setor_id',   g.setor,
                                           'base',       g.valor)), '[]'::jsonb)
      into v_base
      from (select fi.vencimento as venc, fi.setor_id as setor,
                   greatest(
                     round(sum(fi.valor), 2)
                     - coalesce((select sum(fc.valor)
                                   from public.fatura_creditos fc
                                  where fc.fatura_id = p_fatura
                                    and fc.titulo_vencimento is not distinct from fi.vencimento
                                    and fc.titulo_setor_id   is not distinct from fi.setor_id), 0),
                     0) as valor
              from public.fatura_itens fi
             where fi.fatura_id = p_fatura
             group by fi.vencimento, fi.setor_id) g;

    -- O TOTAL NOVO -- o bruto menos TODOS os creditos, este inclusive.
    v_total_novo := round(v_saldo_fatura - p_valor, 2);

    --  A CONTA DOS TITULOS NOVOS, LIDA ANTES DO `delete`: `emitir_fatura` usa
    -- UMA conta (`p_conta`) para todos os titulos de retencao da fatura, e esta
    -- funcao nao recebe conta nenhuma. A ordem da busca vai do mais proximo ao
    -- mais distante -- o titulo de retencao que existia, depois o principal.
    select t2.conta_id into v_conta
      from public.fatura_tributos ft
      join public.transacoes t2 on t2.id = ft.transacao_id
     where ft.fatura_id = p_fatura
     limit 1;
    if v_conta is null then
      select t2.conta_id into v_conta
        from public.fatura_itens fi
        join public.transacoes t2 on t2.id = fi.transacao_id
       where fi.fatura_id = p_fatura
       limit 1;
    end if;

    --  A ANTESSALA DO DELETE -- 0067. O QUINTO CAMINHO QUE APAGA TITULO.
    --   O `delete` logo abaixo e IRMAO GEMEO do efeito 1-B de `cancelar_fatura`:
    -- mesma tabela, mesmo recorte por `fatura_tributos.transacao_id`, mesmo
    -- `not efetivada`. A guarda 10 daquela funcao ganhou a perna do livro nesta
    -- mesma migration; ESTA aqui e a outra metade do espelho, e sem ela a
    -- propria mensagem da guarda 10 ("...ou emita uma nota de credito, que
    -- preserva o que ja aconteceu") mandaria o usuario para um caminho que
    -- morre em 23001/23503.
    --   RECUSAR, E NAO EXCLUIR DO RECORTE. Deixar o titulo baixado de fora do
    -- `delete` seria pior: o laco de reaproveitamento abaixo so acha titulo
    -- `t2.efetivada`, entao o baixado PARCIAL nao seria reaproveitado e um
    -- SEGUNDO titulo nasceria ao lado -- a empresa pagando duas vezes, que e
    -- exatamente o que 4.10.2.2 proibe.
    --   ELA MORA AQUI, e nao la em cima com as dez guardas, porque depende do
    -- `v_geracao > 0` e do recorte EXATO deste `delete` -- guarda que espelha um
    -- comando tem de ficar ao lado dele, para nao divergir no dia em que o
    -- comando mudar. A RPC e uma transacao so: o `raise` desfaz o credito e o
    -- efeito no caixa que ja foram gravados acima, e nada fica pela metade.
    if exists (
      select 1 from public.fatura_tributos ft
        join public.transacoes t on t.id = ft.transacao_id
       where ft.fatura_id = p_fatura
         and ft.transacao_id is not null
         and not t.efetivada
         and exists (select 1 from public.titulo_baixas b
                      where b.transacao_id = t.id)
    ) then
      raise exception '%', c_ret_baixada using errcode = '55000';
    end if;

    --  OS TITULOS DE RETENCAO PENDENTES SAO APAGADOS E RECRIADOS, e nao
    -- editados: editar um lancamento que o operador pode ja ter conciliado NAO
    -- DEIXA RASTRO, e o `delete` + `insert` deixa.
    --   `and not t.efetivada` E A REGRA 1 DE 4.10.2.2: o titulo cujo DARF ja foi
    -- pago NAO E TOCADO -- nem `delete`, nem `update`, nem titulo novo ao lado.
    -- Dinheiro que saiu nao se desfaz.
    delete from public.transacoes t
     where t.id in (select ft.transacao_id
                      from public.fatura_tributos ft
                     where ft.fatura_id = p_fatura
                       and ft.transacao_id is not null)
       and not t.efetivada;

    v_nova := v_geracao + 1;

    --  O LACO GRAVA LINHA A LINHA, e nao por `insert ... select`, porque UMA
    -- das linhas pode ser a do retido a maior -- e ela nao sai da conta.
    for v_r in
      select t.* from public.calcular_tributos_da_fatura(
        p_fatura, v_base, v_total_novo, v_fatura.cliente_id, v_espaco, v_emissao) t
    loop
      v_efet_id    := null;
      v_efet_valor := null;
      --  O TITULO JA EFETIVADO DAQUELE `(tributo, vencimento, setor)` NA
      -- GERACAO VIGENTE. `is not distinct from` e nao `=`: `setor_id` e nulo em
      -- item avulso, e `null = null` e NULL -- a busca nunca acharia o titulo do
      -- avulso e um SEGUNDO titulo nasceria ao lado do que ja foi pago.
      if v_r.natureza = 'retido' then
        select ft.transacao_id, t2.valor into v_efet_id, v_efet_valor
          from public.fatura_tributos ft
          join public.transacoes t2 on t2.id = ft.transacao_id
         where ft.fatura_id  = p_fatura
           and ft.geracao    = v_geracao
           and ft.tributo    = v_r.tributo
           and ft.vencimento is not distinct from v_r.vencimento
           and ft.setor_id   is not distinct from v_r.setor_id
           and t2.efetivada
         limit 1;
      end if;

      if v_efet_id is not null then
        --  AS REGRAS 2, 3 E 4 DE 4.10.2.2, e as tres numa linha so:
        --   `valor` = O QUE FOI RETIDO DE FATO (e o que o DARF pagou), NAO o
        -- reapurado -- e o unico ponto do laco em que o `insert` de 7.4 NAO
        -- roda, porque `transacao_id` REAPROVEITA o id do titulo que ja existe;
        --   `retido_a_maior` = retido - reapurado, e e AQUI que a diferenca
        -- existe, nomeada e consultavel. Sem ela, ou nasceria um SEGUNDO titulo
        -- (R$ 225 saindo por um imposto de R$ 150 -- a empresa pagando duas
        -- vezes), ou a linha valeria o reapurado com um titulo maior ao lado,
        -- ESCONDENDO que o dinheiro maior ja saiu;
        --   o DEVIDO REAPURADO e DERIVADO (`valor - retido_a_maior`) e nao
        -- ganha coluna: dois numeros para uma subtracao divergem no primeiro
        -- ajuste.
        --   `greatest(..., 0)`: a nota de credito so REDUZ a base, entao o
        -- reapurado nunca passa o retido. Se um caminho futuro invertesse isso,
        -- a diferenca seria retencao A MENOR, que exige titulo complementar --
        -- e esta fase NAO o gera (divida 228).
        --   E O REAPURADO E ZERO QUANDO O RECOLHIMENTO NAO E `devido`: a
        -- reapuracao pode cair abaixo do piso de 7.2, e ai o devido e zero,
        -- `retido_a_maior` e o valor INTEIRO e o `recolhimento` CONTINUA
        -- `devido` -- o dinheiro saiu, e um `dispensado_minimo` com titulo ao
        -- lado violaria o check `fatura_tributos_dispensa_sem_titulo` alem de
        -- mentir.
        v_reapurado := case when v_r.recolhimento = 'devido' then v_r.valor else 0 end;
        v_a_maior   := greatest(v_efet_valor - v_reapurado, 0);
        --  E A `explicacao` E OUTRA. `base` e `aliquota` continuam sendo os da
        -- REAPURACAO -- e por isso a clausula padrao ("retido pelo cliente no
        -- pagamento") sai e a de 4.10.2.2 entra: uma frase "IRRF 1,50% sobre
        -- R$ 5.000,00 -- retido pelo cliente no pagamento" ao lado de um `valor`
        -- de R$ 150,00 faria a ficha parecer errada.
        v_expl := pg_catalog.replace(
                    pg_catalog.replace(v_r.explicacao, c_ret_cliente, ''),
                    c_ret_tomador, '')
                  || pg_catalog.format(c_e_maior,
                       pg_catalog.translate(
                         pg_catalog.to_char(v_efet_valor, 'FM9,999,999,990.00'), '.,', ',.'),
                       pg_catalog.translate(
                         pg_catalog.to_char(v_a_maior, 'FM9,999,999,990.00'), '.,', ',.'));

        insert into public.fatura_tributos
          (espaco_id, fatura_id, geracao, tributo, natureza, vencimento, setor_id,
           base, aliquota, valor, retido_a_maior, recolhimento, fato_gerador,
           fato_gerador_regra, parametro_id, regime, parametro_vigencia_inicio,
           explicacao, transacao_id)
        values (v_espaco, p_fatura, v_nova, v_r.tributo, v_r.natureza,
                v_r.vencimento, v_r.setor_id, v_r.base, v_r.aliquota,
                v_efet_valor, v_a_maior, 'devido', v_r.fato_gerador,
                v_r.fato_gerador_regra, v_r.parametro_id, v_r.regime,
                v_r.parametro_vigencia_inicio, v_expl, v_efet_id);
        v_ret_mantidas := v_ret_mantidas + 1;
      else
        --  A REGRA 5: as demais linhas nascem como na emissao, com
        -- `retido_a_maior = 0`. `transacao_id` fica NULO aqui e o laco de baixo
        -- e quem cria o titulo -- a mesma ordem do passo 6.5.
        insert into public.fatura_tributos
          (espaco_id, fatura_id, geracao, tributo, natureza, vencimento, setor_id,
           base, aliquota, valor, retido_a_maior, recolhimento, fato_gerador,
           fato_gerador_regra, parametro_id, regime, parametro_vigencia_inicio,
           explicacao, transacao_id)
        values (v_espaco, p_fatura, v_nova, v_r.tributo, v_r.natureza,
                v_r.vencimento, v_r.setor_id, v_r.base, v_r.aliquota,
                v_r.valor, 0, v_r.recolhimento, v_r.fato_gerador,
                v_r.fato_gerador_regra, v_r.parametro_id, v_r.regime,
                v_r.parametro_vigencia_inicio, v_r.explicacao, null);
      end if;
    end loop;

    --  OS TITULOS DE RETENCAO DA GERACAO NOVA -- molde LITERAL do passo 6.5 de
    -- `emitir_fatura`, com UMA condicao a mais: `transacao_id is null`, que e o
    -- que deixa de fora a linha do retido a maior. Sem ela nasceria o SEGUNDO
    -- titulo que 4.10.2.2 proibe.
    --   `v_conta is null` e a fatura sem UM UNICO lancamento no caixa (todos
    -- apagados a mao): `transacoes.conta_id` e `not null` e nao ha conta de onde
    -- tirar. A linha da apuracao fica `devido` com `transacao_id` nulo -- que o
    -- check `fatura_tributos_dispensa_sem_titulo` aceita e a ficha ja sabe ler
    -- como "titulo removido do caixa" (4.7). Inventar uma conta seria pior.
    if v_conta is not null then
      --  `and ft.valor > 0` -- E ELE NAO E ZELO. A nota de credito INTEGRAL
      -- leva a base do grupo a zero (`greatest(10000 - 10000, 0)`), e ai
      -- `calcular_tributos_da_fatura` compara `0 <= retencao_valor_minimo` e,
      -- com `irrf_regra_minimo = 'acumula'` (o DEFAULT da coluna), escolhe o
      -- ramo `recolhimento := 'devido'` com valor ZERO. Sem esta condicao
      -- nasceria uma `transacao` de R$ 0,00 no caixa, pendente, com carimbo de
      -- DARF -- e `transacoes.valor` e `check (valor >= 0)`, entao nao ha erro:
      -- a linha simplesmente APARECE em Lancamentos. E a despesa fantasma que
      -- esta fase existe para impedir, de valor zero.
      --   O PASSO 6.5 DA EMISSAO NAO PRECISA DELA e por isso nao a tem: la a
      -- base de um grupo e a soma dos itens do vencimento, e
      -- `montar_linhas_de_fatura` nunca deixa chegar a zero. A exposicao nasceu
      -- com a reapuracao.
      --   E A LINHA DA APURACAO FICA, com `recolhimento='devido'`, valor zero e
      -- `transacao_id` nulo: o check `fatura_tributos_dispensa_sem_titulo`
      -- aceita, e a ficha precisa dela para explicar que aquele tributo foi
      -- apurado e nao virou DARF. O que nao pode nascer e o LANCAMENTO.
      for v_g in
        select ft.id as id
          from public.fatura_tributos ft
         where ft.fatura_id = p_fatura
           and ft.geracao   = v_nova
           and ft.natureza  = 'retido'
           and ft.recolhimento = 'devido'
           and ft.transacao_id is null
           and ft.valor > 0
         order by ft.vencimento, ft.tributo, ft.setor_id
      loop
        --  UMA CASA SO PARA A ESCRITA -- a mesma auxiliar que o passo 6.5 da
        -- emissao chama. Este bloco era copiado dela palavra por palavra ate a
        -- revisao da T6.
        perform public.criar_titulo_de_retencao(v_g.id, v_conta, v_uid);
      end loop;
    end if;
  end if;

  --  CREDITO NAO DESCARIMBA `faturada_em` (9.3): a competencia FOI faturada; o
  -- que mudou foi quanto se deve. Descarimbar permitiria faturar o mesmo mes de
  -- novo -- dupla cobranca pela porta dos fundos.
  --  A QUINTA CHAVE -- 0062 -- `retencoes_mantidas`: QUANTOS titulos de retencao
  -- JA EFETIVADOS a reapuracao preservou. Ela existe SEMPRE, inclusive zero --
  -- chave ausente obriga o cliente a um `??` e transforma "nao houve" em "nao
  -- sei". Molde literal do `parcelas_mantidas` da D3.
  return pg_catalog.jsonb_build_object(
    'numero', v_numero,
    'efeito', v_efeito,
    'saldo_do_titulo', v_retorno_saldo,
    'saldo_da_fatura', v_saldo_fatura - p_valor,
    'retencoes_mantidas', v_ret_mantidas);
end $$;

comment on function public.emitir_credito_de_fatura(uuid, uuid, numeric, text) is
  'Nota de credito sobre UM TITULO de uma fatura emitida (10.5 + N4). DEZ guardas, e a ORDEM importa: a 7 RESOLVE O ALVO (p_titulo) e vem ANTES da 8 (alcada), da 9 (teto) e da 10 (adulteracao), que sao leitoras dele -- erro de ARGUMENTO vem antes de erro de PERMISSAO sempre que a permissao depender do argumento. A alcada e DO TITULO, e volta a ser de TODOS os setores apenas no efeito sem_titulo (fail-closed onde o alvo nao existe). QUATRO efeitos: titulo_reduzido, titulo_removido, devolucao_criada (o dinheiro ENTROU: nasce uma saida pendente, a entrada nao e tocada) e sem_titulo. DESDE A 0062 ela tambem REAPURA sobre a base reduzida: grava a geracao N+1 inteira de fatura_tributos (a anterior FICA), apaga e recria os titulos de retencao PENDENTES e NAO TOCA o titulo ja efetivado -- a linha N+1 daquele tributo nasce com o valor RETIDO DE FATO, recolhimento devido, o MESMO transacao_id reaproveitado e a diferenca em retido_a_maior (o devido reapurado e derivado, valor - retido_a_maior), com a explicacao propria de 4.10.2.2. Devolve {numero, efeito, saldo_do_titulo, saldo_da_fatura, retencoes_mantidas} -- saldo_do_titulo e NULL no sem_titulo, com a CHAVE PRESENTE, nunca 0.00, e retencoes_mantidas conta os titulos de retencao ja recolhidos que a reapuracao preservou. Republicada pela 0062 por create or replace, com a assinatura IDENTICA a da 0060, e DE NOVO pela 0067 (bloco 5) -- que partiu do corpo da 0062, com retencoes_mantidas e a reapuracao inteiros. Desde a 0067 o TETO tem uma segunda perna (o credito nao passa do SALDO DO LIVRO, public.saldo_do_titulo, quando o titulo esta pendente) e a perna titulo_removido RECUSA titulo que tenha baixa: as duas levantam 55000 com a mesma frase de dominio, ANTES de qualquer delete, para que o on delete restrict do livro nunca apareca ao usuario como 23001/23503. E a REAPURACAO ganhou a guarda propria dela na antessala do delete dos titulos de retencao pendentes (o QUINTO caminho que apaga titulo): retencao com baixa no caixa RECUSA com 55000 e mensagem propria -- a do fisco, nao a do cliente --, porque excluir o titulo baixado do recorte faria nascer um SEGUNDO titulo ao lado, a empresa pagando duas vezes.';

revoke all on function public.emitir_credito_de_fatura(uuid, uuid, numeric, text) from public, anon, authenticated;
grant execute on function public.emitir_credito_de_fatura(uuid, uuid, numeric, text) to authenticated;

--  FIM DA TRANSACAO -- todo bloco novo desta fase entra ACIMA desta linha.
commit;
