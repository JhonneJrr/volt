-- supabase/migrations/rollback/0069_down.sql
-- ============================================================================
-- ROLLBACK DA 0069 -- ESTE ARQUIVO NAO E UMA MIGRATION.
--
-- Ele devolve o banco ao estado da 0068: derruba o gatilho de trava de
-- `transacoes`, republica as QUATRO funcoes com o corpo VIVO ANTERIOR (copiado
-- do arquivo, nunca referenciado), tira `criado_por` da view `titulos_em_aberto`
-- e tira `titulo_baixas` da publicacao do Realtime.
--
-- ATENCAO -- RODE ESTE ARQUIVO ANTES DA `0068_down`, nunca depois: os
-- `create or replace` abaixo tocam funcoes que a 0068_down APAGA. Na ordem
-- inversa eles as RECRIARIAM, e o rollback da 0068 aplicaria "verde" deixando
-- `transferir_entre_contas` e `gerar_fatura_de_cartao` vivas sobre tabelas que
-- nao existem mais.
--
--  O CORPO DE CADA FUNCAO E COPIA LITERAL, e nao referencia a outro arquivo --
-- a mesma doutrina da `0064_down` ("um down que dependa de outro arquivo nao
-- roda quando mais precisa"). Procedencia:
--   `baixar_titulo`            <- 0067_contas.sql:283-360;
--   `emitir_credito_de_fatura` <- 0067_contas.sql:1264-1957;
--   `transferir_entre_contas`  <- 0068_contas_fase2.sql:790-924;
--   `gerar_fatura_de_cartao`   <- 0068_contas_fase2.sql:593-762.
--
-- ============================================================================
--  O QUE ESTE ARQUIVO **NAO** DESFAZ -- e a lista e honesta, nao defensiva:
--
--  1. ATENCAO -- DADO NENHUM E APAGADO, e isso e deliberado. As baixas, transferencias
--     e faturas de cartao gravadas ENQUANTO a 0069 estava no ar sao dinheiro de
--     verdade e FICAM. Nenhuma delas e invalida sob a 0068 -- a 0069 so
--     RESTRINGIU o que se pode escrever, nunca mudou a forma do que ja esta
--     escrito.
--  2. AS RECUSAS NAO SE DESFAZEM. Uma fatura que a 0069 recusou gerar
--     simplesmente nao existe; voltar para a 0068 nao a cria. Quem precisar dela
--     gera de novo depois do rollback.
--  3. O TOTAL DAS FATURAS DE CARTAO GERADAS SOB A 0069 fica como esta: elas
--     somaram o SALDO das compras. Sob a 0068 uma nova geracao do MESMO ciclo
--     recalcula pelo valor de face -- mas so quando alguem gerar. Este arquivo
--     nao mexe em `fatura_de_cartao.total`, porque reescrever total de fatura
--     paga seria destruir uma fotografia contabil para "arrumar" o rollback.
--  4. A DATA DA DEVOLUCAO das notas de credito emitidas sob a 0069 ficou pelo
--     `hoje_no_espaco`. Ela nao e recalculada: e a data de um titulo que ja
--     existe no caixa.
--  5. `titulo_baixas` SAI da publicacao do Realtime, mas as assinaturas de
--     Realtime que o cliente ja abriu nao sao canceladas aqui -- elas morrem
--     sozinhas na proxima reconexao.
-- ============================================================================

begin;

-- === DOWN-1 -- O GATILHO DE TRAVA DE `transacoes` (item 79) =================
--  A ORDEM E OBRIGATORIA: `drop function` numa funcao que ainda tem gatilho
-- pendurado morre com 2BP01 (dependencia). O gatilho cai primeiro.
drop trigger if exists tg_transacoes_trava_com_baixa on public.transacoes;
drop function if exists public.tg_transacoes_trava_com_baixa();

-- === DOWN-2 -- `baixar_titulo` VOLTA AO CORPO DA 0067 =======================
--  Sem `for update`, sem a recusa de data futura e sem a de periodo fechado.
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

revoke all on function public.baixar_titulo(uuid, numeric, date, uuid, numeric, numeric, numeric, text, text) from public, anon;
grant execute on function public.baixar_titulo(uuid, numeric, date, uuid, numeric, numeric, numeric, text, text) to authenticated;

-- === DOWN-3 -- `transferir_entre_contas` VOLTA AO CORPO DA 0068 =============
--  `pagar_fatura_de_cartao` NAO precisa ser tocada: ela herdava as duas guardas
-- por DELEGACAO (0068:1092), e perde as duas junto, sem uma linha aqui.
create or replace function public.transferir_entre_contas(
  p_origem    uuid,
  p_destino   uuid,
  p_valor     numeric,
  p_data      date,
  p_descricao text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_espaco_o uuid;
  v_espaco_d uuid;
  v_pessoal  boolean;
  --  `pg_catalog.` EXPLICITO, e nao e enfeite: com `set search_path = ''` so o
  -- `pg_catalog` continua implicito, e `gen_random_uuid()` e BUILT-IN desde o
  -- PG13 -- nao e o `gen_random_bytes` do pgcrypto, que vive em `extensions` na
  -- producao e em `public` no PGlite (a armadilha do 42883 que so aparece la).
  v_transf   uuid := pg_catalog.gen_random_uuid();
  v_saida    uuid;
  v_entrada  uuid;
  v_texto    text;
begin
  -- 0068 -- transfere entre duas contas do mesmo espaco, em duas pernas amarradas
  --
  --  DOUTRINA DO NULO: perna `is null` EXPLICITA e PRIMEIRO. Comparacao com
  -- NULL devolve NULL, `if not NULL` NAO ENTRA NO RAMO, e a guarda vira
  -- fail-open -- ja aconteceu duas vezes nesta base.
  if p_origem is null or p_destino is null or p_valor is null or p_data is null then
    raise exception 'transferencia exige origem, destino, valor e data' using errcode = '22023';
  end if;
  --  O `check (valor >= 0)` da coluna (0003:72) aceitaria ZERO sem reclamar:
  -- quem recusa transferencia de nada e esta porta, com palavra de dominio.
  if p_valor <= 0 then
    raise exception 'transferencia exige valor positivo' using errcode = '22023';
  end if;
  if p_origem = p_destino then
    raise exception 'origem e destino sao a mesma conta' using errcode = '22023';
  end if;

  --  O `espaco_id` SAI DAS CONTAS, NUNCA DE PARAMETRO -- molde da PERNA 3 do
  -- gatilho de coerencia da 0067 (`0067:214-219`) e da vizinha deste arquivo
  -- (`gerar_fatura_de_cartao`, BLOCO 7). A FK composta de `transacoes` ja
  -- impediria a linha torta, mas ela recusaria com 23503/23001 na cara do
  -- usuario -- e erro de FK na tela e DEFEITO, nao protecao.
  select c.espaco_id into v_espaco_o from public.contas c where c.id = p_origem;
  select c.espaco_id into v_espaco_d from public.contas c where c.id = p_destino;
  if v_espaco_o is null or v_espaco_d is null then
    raise exception 'conta inexistente' using errcode = '22023';
  end if;

  --  COERENCIA DE ESPACO. E o que a FK composta faria se pudesse: a composta
  -- por espaco para `transacoes` da 42830 (aviso da 0054), entao a coerencia
  -- entre as DUAS contas so pode ser cobrada aqui.
  if v_espaco_o is distinct from v_espaco_d then
    raise exception 'origem e destino sao de espacos diferentes' using errcode = '22023';
  end if;

  --  ESPACO PESSOAL FICA DE FORA NESTA FASE -- molde LITERAL de
  -- `abrir_conciliacao` (BLOCO 6) e de `gerar_fatura_de_cartao` (BLOCO 7),
  -- inclusive o `coalesce(v_pessoal, true)` FAIL-CLOSED.
  --  A RAZAO, E ELA E MEDIDA, NAO HERDADA. Transferir entre contas E operacao
  -- legitima num app pessoal, e o mercado inteiro a oferece -- por isso a perna
  -- precisa de motivo proprio, e o motivo do plano ("o recorte novo esconderia
  -- essas linhas da Carteira") esta INVERTIDO: `useCarteiraData` passa
  -- `incluirTransferencias: true` desde esta mesma tarefa, entao a Carteira VE
  -- as duas pernas. O que ela NAO tem e o recorte do outro lado:
  -- `CarteiraPage` deriva `entradasMes`, `saidasMes` e o fluxo mensal da MESMA
  -- lista, dentro do componente, sem passar por `aplicarFiltroTransacoes`. Uma
  -- transferencia pessoal seria contada como receita E como despesa do mes --
  -- ela infla os dois lados dos indicadores do app Pessoal, que e exatamente o
  -- defeito que esta fase existe para fechar, e nenhuma tela do Pessoal pede
  -- transferencia hoje.
  --  QUANDO O PESSOAL ENTRAR: o conserto e recortar na DERIVACAO da
  -- `CarteiraPage` (indicadores do mes e fluxo) e SO ENTAO apagar esta perna --
  -- nunca o contrario.
  -- ATENCAO A ALCADA NAO SUBSTITUI ESTA PERNA, e isso foi MEDIDO na T9: em
  -- espaco pessoal o titular E DONO, entao a PERNA 1 de `posso_no_setor` passa,
  -- e a PERNA 2 passa porque o setor vai nulo (`0060:605-610`). As duas passam.
  select e.pessoal into v_pessoal from public.espacos e where e.id = v_espaco_o;
  if coalesce(v_pessoal, true) then
    raise exception 'espaco pessoal nao transfere entre contas nesta fase'
      using errcode = '22023';
  end if;

  --  ALCADA: o verbo e `lancar`, o mesmo de criar os dois lancamentos a mao.
  -- ATENCAO NAO ha verbo novo para transferencia, e isso e deliberado: a 0066 tem
  -- DUAS instrucoes e NADA MAIS (55P04), e acrescentar uma terceira agora
  -- obrigaria a reabrir uma migration ja provada.
  -- ATENCAO `coalesce(..., false)` E OBRIGATORIO: argumento nulo faz a chamada
  -- devolver NULL, e `if not NULL` NAO ENTRA NO RAMO -- fail-open.
  --  O SETOR VAI NULO DE PROPOSITO, pelo mesmo motivo da vizinha do BLOCO 7: a
  -- transferencia e entre CONTAS, e `contas` nao tem setor. `posso_no_setor`
  -- responde VERDADEIRO para setor nulo (`0060:610`), o que dispensa a prova de
  -- SETOR -- nunca a de VERBO, que e a perna 1 dela.
  if not coalesce(public.posso_no_setor(
                    v_espaco_o, null,
                    'lancar'::public.permissao_cargo), false) then
    raise exception 'sem permissao para lancar neste espaco' using errcode = '42501';
  end if;

  v_texto := coalesce(nullif(btrim(p_descricao), ''), 'Transferencia entre contas');

  --  AS DUAS PERNAS NASCEM JUNTAS, e nao e promessa: os dois `insert` vivem no
  -- corpo de UMA funcao, que roda dentro da transacao implicita do comando do
  -- chamador -- excecao em qualquer ponto desfaz os dois. O teste
  -- "as duas pernas nao NASCEM meio a meio" prova isso com um gatilho que barra
  -- a SEGUNDA e mede que a PRIMEIRA nao sobrou.
  --  E ELAS MORREM JUNTAS POR OUTRO MECANISMO, que e o gatilho
  -- `tg_transferencia_morre_em_par` logo acima -- a atomicidade do insert NAO
  -- diz nada sobre o delete, e por um tempo este comentario prometeu as duas
  -- coisas entregando so a primeira.
  --  E ELAS NASCEM `efetivada = true`: transferencia e dinheiro que JA andou,
  -- nao titulo a vencer. Elas nao passam por `titulo_baixas` e por isso o
  -- gatilho do BLOCO 2 da 0067 nunca as toca.
  insert into public.transacoes
    (espaco_id, conta_id, valor, tipo, descricao, data, efetivada, criado_por, transferencia_id)
  values
    (v_espaco_o, p_origem, p_valor, 'saida', v_texto, p_data, true, auth.uid(), v_transf)
  returning id into v_saida;

  insert into public.transacoes
    (espaco_id, conta_id, valor, tipo, descricao, data, efetivada, criado_por, transferencia_id)
  values
    (v_espaco_d, p_destino, p_valor, 'entrada', v_texto, p_data, true, auth.uid(), v_transf)
  returning id into v_entrada;

  return jsonb_build_object(
    'transferencia_id', v_transf,
    'saida_id',         v_saida,
    'entrada_id',       v_entrada
  );
end;
$fn$;

revoke all on function public.transferir_entre_contas(uuid, uuid, numeric, date, text) from public, anon;
grant execute on function public.transferir_entre_contas(uuid, uuid, numeric, date, text) to authenticated;

-- === DOWN-4 -- `gerar_fatura_de_cartao` VOLTA AO CORPO DA 0068 ==============
--  Volta a somar `t.valor`, volta a devolver o id do ciclo ja pago sem erro e
-- volta a nao enxergar sobreposicao de fechamento.
create or replace function public.gerar_fatura_de_cartao(p_conta uuid, p_referencia date)
returns uuid
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_espaco     uuid;
  v_pessoal    boolean;
  v_tipo       public.tipo_conta;
  v_dia_fech   smallint;
  v_dia_venc   smallint;
  v_fechamento date;
  v_anterior   date;
  v_vencimento date;
  v_total      numeric;
  v_id         uuid;
begin
  -- 0068 -- gera/atualiza a fatura de um ciclo do cartao
  --
  --  DOUTRINA DO NULO: perna `is null` EXPLICITA e PRIMEIRO. Comparacao com
  -- NULL devolve NULL, `if not NULL` NAO ENTRA NO RAMO, e a guarda vira
  -- fail-open -- ja aconteceu duas vezes nesta base.
  if p_conta is null or p_referencia is null then
    raise exception 'fatura de cartao exige conta e referencia' using errcode = '22023';
  end if;

  --  O `espaco_id` SAI DA CONTA, NUNCA DE PARAMETRO -- molde da PERNA 3 do
  -- gatilho de coerencia da 0067 (0067:214-219). A FK composta ja impede a
  -- linha torta de existir, mas ela recusaria com 23503/23001 na cara do
  -- usuario -- e erro de FK na tela e DEFEITO, nao protecao. A porta e a guarda
  -- de dominio; a FK e a rede.
  select c.espaco_id, c.tipo, c.dia_fechamento, c.dia_vencimento
    into v_espaco, v_tipo, v_dia_fech, v_dia_venc
    from public.contas c where c.id = p_conta;
  if v_espaco is null then
    raise exception 'conta inexistente' using errcode = '22023';
  end if;
  if v_tipo is distinct from 'cartao' then
    raise exception 'esta conta nao e um cartao de credito' using errcode = '22023';
  end if;

  --  ESPACO PESSOAL FICA FORA, pela mesma decisao do dono que mantem o app
  -- Pessoal fora da fase inteira -- molde LITERAL de `abrir_conciliacao`
  -- (BLOCO 6), inclusive o `coalesce(v_pessoal, true)` FAIL-CLOSED.
  -- ATENCAO A ALCADA NAO SUBSTITUI ESTA PERNA, e isso foi MEDIDO: em espaco
  -- pessoal o titular E DONO, entao a PERNA 1 de `posso_no_setor`
  -- (`p_espaco in (espacos_meus_como_dono)`, 0060:605-607) passa, e a PERNA 2
  -- passa porque `p_setor is null` (0060:610). As duas passam.
  -- ATENCAO E O CICLO NULO TAMBEM NAO BASTA -- ele so barra ENQUANTO ninguem
  -- preencher os dois dias, e `AddContaDialog` e COMPARTILHADO com o Pessoal
  -- (`ContasPage.tsx` importa de `../../ajustes/components/AddContaDialog`).
  -- No dia em que a Onda C ensinar o dialog a mandar os dois dias, ela ensina
  -- o Pessoal junto, e a unica barreira cairia sozinha. Esta perna e a que
  -- continua valendo depois disso.
  select e.pessoal into v_pessoal from public.espacos e where e.id = v_espaco;
  if coalesce(v_pessoal, true) then
    raise exception 'cartao de espaco pessoal nao emite fatura nesta fase'
      using errcode = '22023';
  end if;

  --  O CARTAO SEM CICLO E ESTADO LEGITIMO, nao dado corrompido: as colunas
  -- nascem nulaveis para o app Pessoal e para todo cartao ja cadastrado. Quem
  -- nao configurou o ciclo simplesmente nao tem fatura -- e o 22023 aqui e o
  -- que diz isso com palavra de dominio, em vez de deixar `ciclo_do_cartao`
  -- devolver nulo e o `not null` da tabela estourar 23502 depois.
  if v_dia_fech is null or v_dia_venc is null then
    raise exception 'o cartao ainda nao tem dia de fechamento e vencimento'
      using errcode = '22023';
  end if;

  --  ALCADA, pelo mesmo motor das irmas desta fase (`abrir_conciliacao` e
  -- `fechar_conciliacao`, BLOCO 6).
  -- ATENCAO `coalesce(..., false)` E OBRIGATORIO: argumento nulo faz a chamada
  -- devolver NULL, e `if not NULL` NAO ENTRA NO RAMO -- fail-open.
  --  O SETOR VAI NULO DE PROPOSITO: a fatura e de uma CONTA, e `contas` nao tem
  -- setor. `posso_no_setor` responde VERDADEIRO para setor nulo (0060:589-590),
  -- o que dispensa a prova de SETOR -- nunca a de VERBO, que e a perna 1 dela.
  --  E O VERBO E `lancar`, nao `conciliar_banco`: fechar a fatura do proprio
  -- cartao e operacao de lancamento, nao de conferencia de extrato.
  if not coalesce(public.posso_no_setor(
                    v_espaco, null,
                    'lancar'::public.permissao_cargo), false) then
    raise exception 'sem permissao para lancar neste espaco' using errcode = '42501';
  end if;

  v_fechamento := public.ciclo_do_cartao(v_dia_fech, p_referencia);
  v_anterior   := public.ciclo_do_cartao(v_dia_fech, (p_referencia - interval '1 month')::date);

  --  VENCIMENTO DEPOIS DO FECHAMENTO, SEMPRE. Dia 10 com fechamento dia 20 e o
  -- caso comum do mercado brasileiro, e ele significa "10 do mes SEGUINTE".
  v_vencimento := public.ciclo_do_cartao(v_dia_venc, p_referencia);
  if v_vencimento <= v_fechamento then
    v_vencimento := public.ciclo_do_cartao(v_dia_venc, (p_referencia + interval '1 month')::date);
  end if;

  --  REGIME DE COMPETENCIA: a compra entra pelo dia em que foi FEITA. O dia do
  -- fechamento pertence ao ciclo que fecha (`<=`), e o dia do fechamento
  -- anterior ja foi cobrado (`>`).
  --
  -- ATENCAO O PREDICADO DA POLICY DE `transacoes` NAO E COPIADO AQUI, E ISSO E
  -- DELIBERADO -- o oposto de `saldo_efetivado_da_conta` (BLOCO 6), e a diferenca
  -- e de DOMINIO. La, saldo recortado por setor assinaria uma DIFERENCA FALSA
  -- num fechamento auditado; aqui, fatura recortada por setor seria uma fatura
  -- PARCIAL -- a empresa pagaria menos do que deve ao banco. A fatura e o total
  -- do CARTAO, e `contas` nao tem setor: o recorte de leitura que vale e o da
  -- policy da tabela, que espelha `contas` e libera todo membro do espaco --
  -- exatamente o que ja acontece com o saldo do cartao na tela de hoje.
  --
  -- ATENCAO NAO HA `and t.efetivada` AQUI, E ISSO E DELIBERADO -- e o eixo VIZINHO
  -- daquele aviso, porque `saldo_efetivado_da_conta` (BLOCO 6) FILTRA
  -- (`and t.efetivada`) e as duas funcoes se encostam neste mesmo arquivo. La a
  -- pergunta e "quanto dinheiro JA ANDOU na conta", e lancamento pendente nao
  -- andou; aqui a pergunta e "quanto a empresa DEVE ao banco neste ciclo", e o
  -- cartao e REGIME DE COMPETENCIA: a compra entra pelo dia em que foi feita,
  -- tenha ou nao alguem marcado a caixinha depois. Filtrar por `efetivada`
  -- produziria fatura MENOR do que a do banco.
  --  O QUE MUDA SE A TELA PASSAR A LANCAR COMPRA DE CARTAO COMO PENDENTE: nada
  -- no codigo, mas o SIGNIFICADO desta soma muda -- "pendente" passaria a
  -- significar "compra que talvez nao exista", e entrariam na fatura compras
  -- que o usuario ainda esta rascunhando. Se esse dia chegar, a decisao a tomar
  -- e qual estado de `transacoes` significa "compra feita", nao acrescentar o
  -- filtro por reflexo.
  --
  --  `and t.transferencia_id is null` E LOAD-BEARING, NAO HIGIENE. A coluna
  -- nasce no BLOCO 0 da 0067 (0067:23), que JA ESTA EM PRODUCAO. Sem esta
  -- perna, o pagamento da fatura (que e uma transferencia, T10) entra na fatura
  -- SEGUINTE, calado, e a empresa paga duas vezes o mesmo ciclo. Nunca apague.
  --
  -- ATENCAO A PREMISSA QUE TORNA ESTA PERNA CORRETA, E ELA VIVE NA OUTRA FUNCAO:
  -- a UNICA transferencia que toca uma conta de CARTAO e a ENTRADA do pagamento
  -- da propria fatura. Quem garante isso e `pagar_fatura_de_cartao` (BLOCO 8),
  -- que RECUSA conta de cartao como ORIGEM. Sem aquela guarda, pagar a fatura do
  -- cartao A com o cartao B poria uma perna de SAIDA dentro do cartao B -- e
  -- esta perna a excluiria de TODA fatura dele, enquanto ela continuaria pesando
  -- no saldo: divida que some do extrato e nao some da conta. As duas guardas
  -- sao UMA regra so, escrita em dois lugares; mexer numa exige reler a outra.
  select coalesce(sum(case when t.tipo = 'saida' then t.valor else -t.valor end), 0)
    into v_total
    from public.transacoes t
   where t.conta_id = p_conta
     and t.data > v_anterior
     and t.data <= v_fechamento
     and t.transferencia_id is null;

  --  O ALIAS `f` EXISTE PARA O `where` DO `do update`: e ele que le a linha JA
  -- GRAVADA (o `excluded` e a linha nova), e sem alias a referencia teria de
  -- repetir o nome da tabela inteiro.
  insert into public.fatura_de_cartao as f
    (espaco_id, conta_id, fechamento, vencimento, total)
  values
    (v_espaco, p_conta, v_fechamento, v_vencimento, v_total)
  on conflict (conta_id, fechamento) do update
    set total      = excluded.total,
        vencimento = excluded.vencimento
    where f.paga_em is null
  returning f.id into v_id;

  --  `do update ... where` que nao casa devolve ZERO linhas: a fatura ja PAGA
  -- nao e reescrita, e o id dela e recuperado aqui. Sem este ramo a funcao
  -- devolveria NULL para a fatura paga -- que e o caso em que a tela mais
  -- precisa do id.
  if v_id is null then
    select f2.id into v_id from public.fatura_de_cartao f2
     where f2.conta_id = p_conta and f2.fechamento = v_fechamento;
  end if;

  return v_id;
end;
$fn$;

revoke all on function public.gerar_fatura_de_cartao(uuid, date) from public, anon;
grant execute on function public.gerar_fatura_de_cartao(uuid, date) to authenticated;

-- === DOWN-5 -- `emitir_credito_de_fatura` VOLTA AO CORPO DA 0067 ============
--  Volta a datar a devolucao com `current_date` (divida 257 reaberta, que e
-- exatamente o que "voltar para a 0068" significa).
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

revoke all on function public.emitir_credito_de_fatura(uuid, uuid, numeric, text) from public, anon, authenticated;
grant execute on function public.emitir_credito_de_fatura(uuid, uuid, numeric, text) to authenticated;

-- === DOWN-6 -- A VIEW PERDE `criado_por` ====================================
--
-- ATENCAO -- AQUI E `drop view` + `create view`, e NAO `create or replace`.
-- `create or replace view` SO acrescenta coluna ao fim; REMOVER uma da 42P16.
-- Isto tem duas consequencias, e as duas estao tratadas abaixo:
--   (a) o `drop` LEVA JUNTO os grants da 0068 -- por isso eles voltam logo
--       depois, na mesma ordem (grant fino DEPOIS do martelo);
--   (b) `drop view` sem `cascade` FALHA se algo no banco depender da view. Isso
--       e PROTECAO, nao estorvo: medido em 21/09, nenhuma outra view, funcao ou
--       constraint do repo le `titulos_em_aberto` -- so o CLIENTE (`lib/`,
--       `aging.ts`, `extrato.ts`, `conciliar.ts` e as telas). NAO acrescente
--       `cascade` aqui: se um dia o `drop` reclamar, e porque nasceu um
--       dependente que alguem precisa ver antes de perder.
drop view if exists public.titulos_em_aberto;

create view public.titulos_em_aberto
with (security_invoker = true)
as
  -- 0068 -- titulo com o saldo ao lado, uma linha por titulo
  select
    t.id,
    t.espaco_id,
    t.setor_id,
    t.conta_id,
    t.tipo,
    t.data,
    t.descricao,
    t.valor,
    public.saldo_do_titulo(t.id) as saldo,
    t.efetivada,
    t.fornecedor_id,
    t.transferencia_id
  from public.transacoes t;

comment on view public.titulos_em_aberto is
  'Titulo com o SALDO ao lado, uma linha por titulo (12.1 e 12.3). E a fonte de saldo por titulo do cliente: `lib/` le DAQUI, nunca de `transacoes` cru, sempre que precisar mostrar quanto ainda se deve. `security_invoker = true` e obrigatorio -- sem ele a RLS de `transacoes` nao e aplicada a quem consulta e a view devolve titulo de outra empresa em silencio, inclusive por setor. NAO filtra por `efetivada` de proposito: titulo recem-liquidado continua na lista com saldo 0.';

grant select on public.titulos_em_aberto to authenticated;
grant execute on function public.saldo_do_titulo(uuid) to authenticated;
revoke insert, update, delete on public.titulos_em_aberto from authenticated;

-- === DOWN-7 -- `titulo_baixas` SAI DA PUBLICACAO DO REALTIME ================
--  As MESMAS tres guardas do BLOCO 7 da 0069, pelo mesmo motivo: publicacao que
-- nao existe da 42704, tabela que nao esta la da 42704 no `drop table`, e
-- publicacao `for all tables` nao aceita remocao avulsa.
do $$
begin
  if exists (select 1 from pg_catalog.pg_publication p
              where p.pubname = 'supabase_realtime' and not p.puballtables)
     and exists (select 1 from pg_catalog.pg_publication_tables t
                  where t.pubname = 'supabase_realtime'
                    and t.schemaname = 'public'
                    and t.tablename = 'titulo_baixas') then
    execute 'alter publication supabase_realtime drop table public.titulo_baixas';
  end if;
end $$;

commit;
