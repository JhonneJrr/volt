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

--  FIM DA TRANSACAO -- todo bloco novo desta fase entra ACIMA desta linha.
commit;
