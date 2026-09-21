-- 0069_contas_travas.sql -- fase Contas (setor 12): as travas de dinheiro que
-- existiam SO no app e que o banco aceitava contornar por chamada direta a API.
--
-- UMA TRANSACAO. Blocos na ordem: gatilho -> republicacoes -> view -> realtime
-- -> ASSERCOES (sempre por ultimo).
--
-- CUIDADO -- A 0066, A 0067 E A 0068 ESTAO EM PRODUCAO E SAO IMUTAVEIS. Tudo o
-- que muda nelas se faz AQUI, por `create or replace` com a assinatura IDENTICA
-- a viva. `create or replace` com assinatura diferente NAO substitui: cria uma
-- SOBRECARGA VIVA, com a regra velha ainda chamavel pelo PostgREST (a assercao
-- M-A abaixo e quem pega isso).
--
--  DE ONDE VEM CADA CORPO, e a procedencia foi medida por extracao do arquivo,
-- nunca digitada:
--   `baixar_titulo`            <- 0067_contas.sql:283-360;
--   `transferir_entre_contas`  <- 0068_contas_fase2.sql:790-924;
--   `gerar_fatura_de_cartao`   <- 0068_contas_fase2.sql:593-762;
--   `emitir_credito_de_fatura` <- 0067_contas.sql:1264-1957.
--  O diff de cada um contra o vivo esta no relatorio da fase e mostra SO as
-- linhas dos itens abaixo -- nada mais mudou.
--
--  O MARCADOR DESTA MIGRATION E `-- 0069 ` (UM espaco), na PRIMEIRA linha do
-- corpo. O marcador ANTERIOR (`-- 0067 ` / `-- 0068 `) FICA na linha seguinte,
-- de proposito: ele e a procedencia do corpo, e e o que mantem verdes as
-- assercoes de marcador que a 0067 e a 0068 ja publicaram (elas medem
-- `prosrc like '%-- 0068 %'`). Comentario que comeca com `--  ` (DOIS espacos) e
-- estilo do projeto, nunca marcador.
--
--  O QUE ESTA MIGRATION FECHA, por item de `docs/PENDENTE-DO-DONO.md`:
--   67 -- data futura e periodo conciliado fechado em `baixar_titulo`,
--         `transferir_entre_contas` e, por heranca, `pagar_fatura_de_cartao`;
--   68 -- `gerar_fatura_de_cartao`: ciclo ja pago recusa, fechamento sobreposto
--         recusa, e o total soma SALDO e nao valor de face;
--   70/71 -- atenuados pelo item 68 (a compra baixada sai da fatura), NAO
--         fechados: a decisao de restringir `p_conta` continua do dono;
--   72 -- `titulos_em_aberto` passa a projetar `criado_por`;
--   74 -- `titulo_baixas` entra na publicacao do Realtime;
--   79 -- o gatilho que trava valor e tipo de titulo com baixa.
--  E a divida 257 (`emitir_credito_de_fatura` usava `current_date`).
--
--  LIMITE CONHECIDO, NAO CONSERTADO: baixa e estorno simultaneos do MESMO FITID
-- podem dar deadlock, porque `estornar_baixa` apaga a baixa (0067:420) ANTES de
-- o gatilho `after delete` atualizar `transacoes`, que a nova baixa ja segura
-- (`for update`). O Postgres aborta UMA das duas (40P01), sem corromper dado.

begin;

--  BLOCO 1 -- A TRAVA DE VALOR E TIPO EM TITULO COM BAIXA (item 79)
--
--  O QUE ESTAVA ABERTO, e foi MEDIDO: o banco concede `update` de todas as
-- colunas de `transacoes` menos `transferencia_id` (0068:1934-1944) e nao tinha
-- gatilho nenhum de `update` em `valor`/`tipo`. As duas travas viviam so no app
-- (`lib/regrasDeTitulo.ts`, `corrigirFace`/`corrigirTipo` em
-- `useEscritaGuardada`). Uma chamada direta a API passava por cima das duas.
--
--  POR QUE TROCAR O TIPO E O PIOR DOS DOIS: o banco deriva o sinal de TODA
-- baixa pelo tipo ATUAL do titulo (0068:206 -- `case when t.tipo = 'saida'`).
-- Inverter entrada <-> saida num titulo com R$ 300 ja baixados vira -R$ 300
-- RETROATIVAMENTE, inclusive dentro de periodo conciliado ja fechado. Nao ha
-- conserto parcial: ou o tipo se trava, ou o historico mente.
--  E BAIXAR O `valor` abaixo do que ja foi baixado poe o saldo em NEGATIVO --
-- `saldo_do_titulo` (0067:135) devolve numero negativo, o gatilho de projecao
-- marca `efetivada = true` e o titulo some das faixas de `titulos_por_faixa`.
--
--  POR QUE GATILHO E NAO `check`: `check` NAO ENXERGA OUTRA TABELA, e a regra
-- inteira depende de contar `titulo_baixas`. E por que nao policy: policy
-- protege o que o PostgREST alcanca; o gatilho protege tambem o que uma RPC
-- `security definer` faria por engano.
--
--  POR QUE `security definer` COM `set search_path = ''`: a contagem de baixas
-- NAO pode depender da RLS de quem escreve. Como INVOKER, o `select` do corpo
-- sofreria a policy de quem esta gravando -- e guarda que le ZERO onde ha baixa
-- e FAIL-OPEN, nao erro.
--
-- ATENCAO -- E AQUI VAI A MEDICAO HONESTA, porque ela NAO confirma o pior caso.
-- MEDIDO em 21/09, publicando este gatilho como INVOKER numa sonda: um membro de
-- cargo `proprios` que alcanca o titulo TAMBEM alcanca a baixa dele, e a trava
-- continuou pegando. O motivo e que `titulo_baixas_select` (0067:103-110)
-- ESPELHA a visibilidade de `transacoes` -- quem chega a linha para edita-la
-- enxerga o livro dela.
--  ENTAO O DEFINER NAO E O QUE FAZ A GUARDA FUNCIONAR HOJE. Ele e o que a mantem
-- funcionando quando as duas policies divergirem -- e elas podem divergir sem
-- ninguem notar: `transacoes_update` (0032:407-417) e uma policy SEPARADA da de
-- `select`, e basta ela liberar uma linha que o `select` esconde para a contagem
-- voltar a ZERO e a porta abrir. Custa nada e fecha a classe inteira.
--  O que NAO se pode e escrever aqui que "o membro nao enxerga a baixa do
-- colega": a sonda mediu o contrario, e comentario que afirma o que a medicao
-- negou e pior que comentario nenhum.
--
-- ATENCAO -- SO AGE QUANDO O TITULO TEM BAIXA, e isso e o que mantem o app
-- Pessoal identico ao que e hoje: espaco pessoal nao recebe baixa nesta fase
-- (PERNA 1 do gatilho de contencao, 0067:196-204), entao `v_n = 0` e o corpo
-- devolve `new` sem olhar mais nada. Lancamento comum de empresa idem.
create or replace function public.tg_transacoes_trava_com_baixa()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_n        integer;
  v_baixado  numeric;
begin
  -- 0069 -- titulo com baixa nao troca de tipo nem cai abaixo do ja baixado
  --
  --  DOUTRINA DO NULO: perna `is null` EXPLICITA e PRIMEIRO. Sem ela,
  -- `new.valor < v_baixado` com `new.valor` nulo devolve NULL, o `if` NAO ENTRA
  -- NO RAMO e a guarda vira fail-open. O `not null` da coluna pegaria o caso
  -- logo depois com 23502 -- mas isso e a REDE, nao a PORTA.
  if new.valor is null or new.tipo is null then
    raise exception 'titulo sem valor ou sem tipo'
      using errcode = '22023';
  end if;

  --  O ATALHO. O gatilho e `update of valor, tipo`, e isso quer dizer "a
  -- instrucao CITOU uma das duas colunas", nao "o valor mudou": `update ... set
  -- valor = <o mesmo>, descricao = 'x'` dispara igual. Sem este atalho, toda
  -- edicao de descricao de um titulo com baixa pagaria a contagem abaixo.
  --  `is not distinct from` e nao `=`: aqui os dois lados sao NOT NULL (a perna
  -- acima ja provou o lado novo), mas a forma nao muda de comportamento se um
  -- dia uma das colunas virar nulavel.
  if new.valor is not distinct from old.valor
     and new.tipo is not distinct from old.tipo then
    return new;
  end if;

  --  A CONTAGEM E A SOMA NUMA PASSADA SO. `valor_principal + desconto` e a
  -- MESMA conta de `saldo_do_titulo` (0067:143-145) -- juros e multa NAO abatem,
  -- sao receita acessoria. Duas definicoes da mesma soma divergem no primeiro
  -- ajuste; esta copia existe porque `saldo_do_titulo` responde sobre o valor
  -- ATUAL da linha, e aqui a pergunta e sobre o valor NOVO.
  select count(*), coalesce(sum(b.valor_principal + b.desconto), 0)
    into v_n, v_baixado
    from public.titulo_baixas b
   where b.transacao_id = old.id;

  --  TITULO SEM BAIXA NAO E AFETADO. E a perna que mantem o app Pessoal, o
  -- lancamento manual e toda a base anterior a esta fase funcionando igual.
  if coalesce(v_n, 0) = 0 then
    return new;
  end if;

  --  TROCAR O TIPO E RECUSADO SEM EXCECAO -- nem para mais, nem para menos, nem
  -- com baixa de um centavo. Nao existe "trocar o tipo e recalcular": as baixas
  -- ja estao no extrato e ja foram conciliadas.
  if new.tipo is distinct from old.tipo then
    raise exception 'este titulo ja tem baixa no caixa: o tipo nao muda mais. Estorne as baixas antes de inverter entrada e saida.'
      using errcode = '55000';
  end if;

  --  O PISO E O QUE JA FOI BAIXADO, e o `<` (nao `<=`) e deliberado: reduzir o
  -- titulo EXATAMENTE ate o que ja entrou e liquidar o titulo, operacao
  -- legitima -- e e o que `emitir_credito_de_fatura` faz quando o credito
  -- consome o saldo inteiro do livro.
  if new.valor < v_baixado then
    raise exception 'este titulo ja tem R$ % baixados: o valor nao pode ficar abaixo disso. Estorne uma baixa antes de reduzir o titulo.',
      pg_catalog.to_char(v_baixado, 'FM999999990.00')
      using errcode = '55000';
  end if;

  return new;
end;
$fn$;

comment on function public.tg_transacoes_trava_com_baixa() is
  'Gatilho de `transacoes` (12.1/12.3, item 79 da lista do dono): titulo que JA TEM BAIXA nao troca de `tipo` e nao tem o `valor` reduzido abaixo do que ja foi baixado (principal + desconto). As duas recusas sao 55000, com texto de dominio. Titulo SEM baixa nao e afetado -- e o que mantem o app Pessoal e todo lancamento comum identicos. `security definer` de proposito: a contagem de `titulo_baixas` NAO pode sofrer a RLS de quem escreve -- guarda que le ZERO onde ha baixa e fail-open. MEDIDO em 21/09 que, com as policies de HOJE, como INVOKER a trava ainda pegaria (a policy do livro espelha a visibilidade do titulo); o definer e o que a mantem valendo quando `transacoes_update` e `transacoes_select` divergirem, que e uma policy separada da outra. Ate a 0069 as duas travas existiam so no app, e uma chamada direta a API invertia dinheiro ja movimentado -- o banco deriva o sinal de toda baixa pelo tipo ATUAL do titulo.';

--  SEM GRANT PARA NINGUEM. Gatilho nao precisa de `execute`: o privilegio e
-- conferido no `create trigger`, nunca no disparo. E o `revoke` e obrigatorio
-- porque toda funcao NASCE com `execute` para `PUBLIC` -- o que inclui `anon`.
-- Aqui isso nao e buraco (chamada direta de uma funcao `returns trigger` fora de
-- gatilho morre com 0A000), mas e superficie nao qualificada, e a assercao M-E
-- abaixo recusa qualquer funcao desta migration com `execute` publico.
revoke all on function public.tg_transacoes_trava_com_baixa() from public, anon;

--  `drop ... if exists` porque `transacoes` e tabela ANTIGA e este gatilho e
-- novo: reaplicar a migration do zero num banco que ja a rodou daria 42710.
-- Molde literal de `tg_transferencia_morre_em_par` (0068:1013-1018).
drop trigger if exists tg_transacoes_trava_com_baixa on public.transacoes;
create trigger tg_transacoes_trava_com_baixa
  before update of valor, tipo on public.transacoes
  for each row execute function public.tg_transacoes_trava_com_baixa();

--  BLOCO 2 -- `baixar_titulo` REPUBLICADA (item 67 + a corrida da revisao final)
--
--  TRES MUDANCAS, e so elas (o diff contra 0067:283-360 esta no relatorio):
--   (1) `for update` na linha do titulo ANTES de qualquer leitura de saldo;
--   (2) data futura recusada com 22023;
--   (3) data dentro de conciliacao FECHADA recusada com 55000, pelo criterio
--       LITERAL de `estornar_baixa`.
--  TUDO O MAIS FICA: o verbo `baixar_titulo` com `coalesce`, a doutrina do nulo,
-- a recusa de espaco pessoal (que mora no gatilho de contencao), a PERNA 4, a
-- contencao, `origem` e `fitid`.
--
-- ATENCAO -- A ASSINATURA E IDENTICA A VIVA. `create or replace` com lista de
-- tipos diferente cria SOBRECARGA, nao substitui.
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
  --  0069 -- O "HOJE" DO ESPACO, lido UMA vez: a resolucao do nulo e a perna da
  -- data futura falam do MESMO dia, e duas leituras podem divergir na virada.
  v_hoje   date;
begin
  -- 0069 -- republicada: trava a linha, recusa data futura e periodo fechado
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

  --  0069 -- `for update` TRAVA A LINHA DO TITULO ate o fim da transacao, e e
  -- ele que faz a PERNA 4 do gatilho de contencao (0067:221-230) valer tambem EM
  -- CONCORRENCIA. Sem ele: duas baixas simultaneas de R$ 600 num titulo de
  -- R$ 1.000 leem as duas o mesmo `v_ja = 0`, as duas passam pela PERNA 4, e o
  -- saldo termina NEGATIVO -- com o gatilho de projecao marcando o titulo como
  -- efetivado.
  --  A TRAVA E NA LINHA DE `transacoes`, e nao em `titulo_baixas`: `for update`
  -- so trava linha que EXISTE, e a baixa concorrente ainda nao existe. O titulo
  -- e a unica linha que as duas transacoes tocam.
  --  MOLDE de `fechar_conciliacao` (0068:358-361) e de `pagar_fatura_de_cartao`
  -- (0068:1054-1058) -- a mesma licao, ja paga duas vezes nesta fase.
  select t.espaco_id, t.setor_id into v_espaco, v_setor
    from public.transacoes t where t.id = p_transacao
     for update;
  if v_espaco is null then
    raise exception 'titulo inexistente' using errcode = '22023';
  end if;

  --  A data de hoje NO FUSO DO CALENDARIO DO ESPACO, nunca `current_date`
  -- (que e o fuso da sessao) e nunca o relogio do navegador.
  v_hoje := public.hoje_no_espaco(v_espaco);
  v_data := coalesce(p_data, v_hoje);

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

  --  0069 -- DATA FUTURA NAO E BAIXA (item 67). Baixa e o dia em que o dinheiro
  -- ANDOU: datar no futuro inventa um fato que ainda nao aconteceu, e o fluxo de
  -- caixa projetado passa a contar como recebido o que ninguem recebeu.
  --  A REGUA E `hoje_no_espaco`, NUNCA `current_date` (que e o fuso da SESSAO) e
  -- nunca o relogio do navegador -- a MESMA regua que resolve o nulo logo acima,
  -- lida na MESMA variavel, para que as duas nunca divirjam na virada do dia.
  --  `22023` e nao `55000`: e erro de ARGUMENTO (o chamador mandou uma data
  -- impossivel), nao fato do mundo.
  --  A PERNA `is null` NAO FALTA AQUI: `v_data` ja passou pelo `coalesce` e
  -- `v_hoje` sai de uma funcao que nunca devolve nulo (ela tem `coalesce`
  -- proprio no fuso, 0064:313-325) -- os dois lados do `>` sao NOT NULL.
  if v_data > v_hoje then
    raise exception 'a baixa nao pode ter data futura'
      using errcode = '22023';
  end if;

  --  0069 -- PERIODO CONCILIADO FECHADO NAO RECEBE BAIXA (item 67). O CRITERIO E
  -- COPIADO LITERALMENTE de `estornar_baixa` (0067:412-418) -- `>=` na data de
  -- referencia, `fechada_em is not null` --, e a copia e o ponto: baixar e
  -- estornar tem de ter a MESMA fronteira. Se a baixa aceitasse o dia do
  -- fechamento e o estorno o recusasse, existiria uma baixa que ENTRA e NUNCA
  -- MAIS SAI, dentro de um caixa que alguem ja assinou.
  --  `55000` (fato do mundo), nunca `22023`: a data esta bem formada, o periodo
  -- e que esta fechado.
  if exists (select 1 from public.conciliacoes c
              where c.conta_id = p_conta
                and c.data_referencia >= v_data
                and c.fechada_em is not null) then
    raise exception 'a conciliacao desta conta ja foi fechada nesta data'
      using errcode = '55000';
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

comment on function public.baixar_titulo(uuid, numeric, date, uuid, numeric, numeric, numeric, text, text) is
  'Registra uma baixa no livro de `titulo_baixas` (12.1/12.3). `p_data` e o unico parametro opcional: nulo resolve por `hoje_no_espaco` do espaco do titulo, nunca por `current_date` nem pelo relogio do navegador. Exige o verbo `baixar_titulo` no setor do titulo. Desde a 0069: TRAVA A LINHA do titulo (`for update`) antes de o gatilho de contencao ler o saldo -- sem isso duas baixas simultaneas passam juntas e o saldo fica negativo --, RECUSA data futura (22023) e RECUSA data dentro de uma conciliacao ja FECHADA daquela conta (55000), pelo criterio LITERAL de `estornar_baixa`, para que baixar e estornar tenham a mesma fronteira.';

-- ATENCAO A ASSINATURA TEM DE BATER EXATAMENTE com a do `create` acima:
-- `revoke`/`grant` com lista de tipos errada erra ALTO (42883) e ABORTA a
-- migration -- o que e bom, e diferente do `drop function if exists`, que engole.
revoke all on function public.baixar_titulo(uuid, numeric, date, uuid, numeric, numeric, numeric, text, text) from public, anon;
grant execute on function public.baixar_titulo(uuid, numeric, date, uuid, numeric, numeric, numeric, text, text) to authenticated;

--  BLOCO 3 -- `transferir_entre_contas` REPUBLICADA (item 67)
--
--  DUAS MUDANCAS: data futura (22023) e conciliacao fechada em QUALQUER das duas
-- contas (55000). Nada mais muda -- o diff contra 0068:790-924 esta no relatorio.
--
--  `pagar_fatura_de_cartao` (0068:1029) HERDA as duas sem uma linha a mais,
-- porque ela delega a esta funcao (0068:1092) -- a mesma heranca que ja lhe da a
-- alcada, a coerencia de espaco e a recusa do espaco pessoal. MEDIDO pelo teste
-- de pagamento com data futura e em periodo fechado.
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
  -- 0069 -- republicada: recusa data futura e periodo conciliado fechado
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

  --  0069 -- DATA FUTURA NAO E TRANSFERENCIA (item 67). As duas pernas nascem
  -- `efetivada = true` (mais abaixo) -- ou seja, dinheiro que JA ANDOU. Datar no
  -- futuro cria dinheiro que andou amanha, e o saldo por conta de HOJE passa a
  -- contar um movimento que nao existe.
  --  A REGUA E `hoje_no_espaco`, nunca `current_date`. O espaco e o da ORIGEM
  -- porque a coerencia entre os dois ja foi provada acima: `v_espaco_o` e
  -- `v_espaco_d` sao o MESMO espaco neste ponto.
  --  `p_data` ja tem a perna `is null` explicita na primeira guarda do corpo.
  if p_data > public.hoje_no_espaco(v_espaco_o) then
    raise exception 'a transferencia nao pode ter data futura'
      using errcode = '22023';
  end if;

  --  0069 -- PERIODO CONCILIADO FECHADO, NAS DUAS CONTAS (item 67). Uma
  -- transferencia escreve em DUAS contas, e basta UMA delas estar dentro de um
  -- fechamento assinado para o extrato conferido mudar depois de conferido.
  -- Checar so a origem deixaria a outra metade do dinheiro entrar pelo destino.
  --  O CRITERIO E O MESMO de `estornar_baixa` (0067:412-418) e o da irma
  -- `baixar_titulo` desta migration -- uma fronteira so para o dinheiro todo.
  --  E ELE VALE TAMBEM PARA `pagar_fatura_de_cartao` (0068:1092), que chama esta
  -- funcao: a guarda nasce aqui e chega la sem uma linha a mais.
  if exists (select 1 from public.conciliacoes c
              where c.conta_id in (p_origem, p_destino)
                and c.data_referencia >= p_data
                and c.fechada_em is not null) then
    raise exception 'a conciliacao de uma das contas ja foi fechada nesta data'
      using errcode = '55000';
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

comment on function public.transferir_entre_contas(uuid, uuid, numeric, date, text) is
  'Move dinheiro entre duas contas do MESMO espaco criando duas pernas amarradas por `transacoes.transferencia_id` (12.5). As duas NASCEM juntas (mesma funcao, mesma transacao) e MORREM juntas (gatilho `tg_transferencia_morre_em_par`), e nascem efetivadas. O espaco sai DAS CONTAS, nunca de parametro. Recusa espaco pessoal nesta fase. Exige o verbo `lancar`. A DRE, o fluxo de caixa e a apuracao EXCLUEM as duas pernas pelo discriminador; o saldo POR CONTA as INCLUI. Desde a 0069 RECUSA data futura (22023 -- as pernas nascem efetivadas, e dinheiro que andou amanha nao existe) e data dentro de uma conciliacao ja FECHADA de QUALQUER das duas contas (55000). `pagar_fatura_de_cartao` herda as duas por delegacao.';

revoke all on function public.transferir_entre_contas(uuid, uuid, numeric, date, text) from public, anon;
grant execute on function public.transferir_entre_contas(uuid, uuid, numeric, date, text) to authenticated;

--  BLOCO 4 -- `gerar_fatura_de_cartao` REPUBLICADA (item 68)
--
--  TRES MUDANCAS: o total soma `saldo_do_titulo` e nao `t.valor`; ciclo ja PAGO
-- recusa com 55000 em vez de devolver o id calado; e fatura EMITIDA cujo
-- intervalo se SOBREPOE ao do ciclo pedido recusa com 55000, pelo criterio de
-- `faturaSobrepostaAoCiclo` (`app/src/lib/cicloAberto.ts`).
--  O diff contra 0068:593-762 esta no relatorio.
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
  --  0069 -- O ESTADO DO CICLO PEDIDO e o fechamento da fatura que se sobrepoe a
  -- ele: as duas guardas novas do item 68.
  v_paga       timestamptz;
  v_sobreposta date;
  --  A MESMA LEITURA DE `paga_em`, refeita DEPOIS do `on conflict` (a corrida
  -- com `pagar_fatura_de_cartao`). Variavel propria, e nao `v_paga` de novo: a
  -- sonda S10 ancora o texto da guarda de cima, e as duas nao se confundem.
  v_paga_corrida timestamptz;
begin
  -- 0069 -- republicada: soma SALDO, recusa ciclo pago e fechamento sobreposto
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

  --  0069 -- O CICLO JA PAGO RECUSA, em vez de devolver o id calado (item 68).
  --   O corpo da 0068 caia no ramo `if v_id is null` (o `do update ... where
  -- f.paga_em is null` nao casa) e DEVOLVIA O ID da fatura paga -- do lado de
  -- fora, indistinguivel de "gerei e atualizei". Quem chamasse a RPC depois de
  -- pagar recebia sucesso e uma fatura que nao mudou.
  --   `55000`: a chamada esta bem formada, o FATO e que aquele ciclo ja foi
  -- pago. Mesmo codigo e mesma familia de mensagem de `pagar_fatura_de_cartao`
  -- ("esta fatura ja foi paga", 0068:1063).
  --   O `where f.paga_em is null` do `on conflict` FICA onde esta: ele e a rede
  -- atras desta porta, para a corrida entre esta leitura e o `insert`. E a rede
  -- tem a SUA porta, no fim da funcao: `do update ... where` que nao casa
  -- devolve zero linhas, e o ramo `if v_id is null` la embaixo RELE `paga_em` e
  -- recusa com o MESMO 55000 e o MESMO texto -- sem isso a corrida devolvia
  -- SUCESSO para fatura paga, o comportamento que este bloco elimina.
  select f.paga_em into v_paga
    from public.fatura_de_cartao f
   where f.conta_id = p_conta and f.fechamento = v_fechamento;
  if v_paga is not null then
    raise exception 'a fatura deste ciclo ja foi paga e nao se gera de novo'
      using errcode = '55000';
  end if;

  --  0069 -- FECHAMENTO QUE MUDOU: FATURA SOBREPOSTA RECUSA (item 68).
  --   O CASO: o cartao fechava no dia 20, ja tem fatura emitida, e alguem trocou
  -- o dia de fechamento para 10. A janela nova `(anterior, fechamento]` cobre
  -- compras que a fatura antiga JA COBRA -- gerar cobraria as mesmas compras
  -- duas vezes, em dois documentos que ninguem amarra.
  --   O CRITERIO E O DA TELA, espelhado linha a linha de
  -- `faturaSobrepostaAoCiclo` (`app/src/lib/cicloAberto.ts`), e as duas leituras
  -- tem de continuar iguais:
  --     `dentro`  -- o fechamento dela cai DENTRO da janela nova
  --                 (`> anterior` e `< fechamento`);
  --     `alcanca` -- ela fecha DEPOIS do pedido, mas a janela dela comeca, no
  --                 MAXIMO, no dia 1 do mes anterior ao fechamento dela, e esse
  --                 comeco alcanca o fechamento pedido. Regra CONSERVADORA: na
  --                 duvida bloqueia e manda conferir.
  --   FECHAMENTO IGUAL NAO E SOBREPOSICAO: e a PROPRIA fatura do ciclo, e e ela
  -- que o `on conflict` atualiza. Sem essa perna a funcao recusaria a si mesma e
  -- a idempotencia por ciclo morreria.
  --   `::timestamp` no `date_trunc`, pelo mesmo motivo de `ciclo_do_cartao`
  -- (0068:471-477): sem o cast a sobrecarga escolhida e a TIMESTAMPTZ, que
  -- depende do fuso da SESSAO.
  select f.fechamento into v_sobreposta
    from public.fatura_de_cartao f
   where f.conta_id = p_conta
     and f.fechamento <> v_fechamento
     and ( (f.fechamento > v_anterior and f.fechamento < v_fechamento)
        or (f.fechamento > v_fechamento
            and (pg_catalog.date_trunc('month', f.fechamento::timestamp)
                 - interval '1 month')::date <= v_fechamento) )
   order by f.fechamento
   limit 1;
  if v_sobreposta is not null then
    raise exception 'ja existe fatura deste cartao fechada em % cobrindo este periodo -- o dia de fechamento mudou; confira antes de gerar', v_sobreposta
      using errcode = '55000';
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
  --  0069 -- A FATURA SOMA O SALDO, NUNCA O VALOR DE FACE (item 68).
  --   `baixar_titulo` aceita titulo em conta de cartao: uma compra de R$ 500 que
  -- ja foi paga pelo BANCO (baixa no livro) continuava entrando INTEIRA na
  -- fatura -- e o pagamento da fatura cobrava aquele dinheiro DE NOVO.
  --   `public.saldo_do_titulo` e a UNICA definicao dessa conta no banco
  -- (0067:135) e e a MESMA regua que `projecao_de_caixa` ja aplica na perna do
  -- cartao (0068:1550-1553, que diz literalmente que a compra entra pelo que
  -- ainda esta em aberto nela). Com `t.valor` as duas telas divergiam.
  --   BAIXA PARCIAL CONTINUA NA FATURA, pelo RESTO: excluir a compra que tem
  -- baixa perderia o que ainda se deve. O saldo e quem acerta os dois casos.
  --   A VISIBILIDADE NAO MUDA: esta funcao e `security definer` e nao copia o
  -- predicado da policy (o aviso logo abaixo), entao `saldo_do_titulo` -- que e
  -- INVOKER de proposito (0067:121-134) -- roda aqui como o DONO das tabelas e
  -- enxerga o ciclo inteiro. A fatura continua sendo a do CARTAO, nunca parcial.
  select coalesce(sum(case when t.tipo = 'saida'
                           then public.saldo_do_titulo(t.id)
                           else -public.saldo_do_titulo(t.id) end), 0)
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
  -- nao e reescrita. Este ramo e a CORRIDA: a leitura de `paga_em` la em cima
  -- viu NULL, e `pagar_fatura_de_cartao` carimbou a fatura ENTRE aquela leitura
  -- e o upsert. O id dela e recuperado E O CARIMBO RELIDO: fatura paga recusa com
  -- o mesmo 55000 e o mesmo texto da guarda de cima (o app traduz pelo texto
  -- exato), em vez de devolver o id como se tivesse gerado.
  if v_id is null then
    select f2.id, f2.paga_em into v_id, v_paga_corrida
      from public.fatura_de_cartao f2
     where f2.conta_id = p_conta and f2.fechamento = v_fechamento;
    if v_paga_corrida is not null then
      raise exception 'a fatura deste ciclo ja foi paga e nao se gera de novo'
        using errcode = '55000';
    end if;
  end if;

  return v_id;
end;
$fn$;

comment on function public.gerar_fatura_de_cartao(uuid, date) is
  'Gera (ou ATUALIZA) a fatura do ULTIMO CICLO FECHADO em relacao a `p_referencia` (12.5) -- a janela `(fechamento anterior, fechamento]`. O `espaco_id` sai DA CONTA. Recusa espaco pessoal. Exige o verbo `lancar`. Idempotente por ciclo: rodar de novo recalcula o total da fatura ainda NAO PAGA e devolve sempre o mesmo id. NAO paga a fatura. Desde a 0069 o total soma `saldo_do_titulo` de cada compra, e nao o valor de face -- compra de cartao ja baixada pelo banco sai da fatura, e a baixa PARCIAL fica pelo resto, a MESMA regua de `projecao_de_caixa`; o ciclo JA PAGO recusa com 55000 em vez de devolver o id como se tivesse gerado; e a fatura ja emitida cujo intervalo se SOBREPOE ao do ciclo pedido (dia de fechamento que mudou) recusa com 55000, pelo criterio de `faturaSobrepostaAoCiclo` da tela.';

revoke all on function public.gerar_fatura_de_cartao(uuid, date) from public, anon;
grant execute on function public.gerar_fatura_de_cartao(uuid, date) to authenticated;

--  BLOCO 5 -- `emitir_credito_de_fatura` REPUBLICADA (divida 257)
--
--  UMA MUDANCA, e uma so: a data da DEVOLUCAO deixa de ser `current_date` (o
-- fuso da SESSAO, que em producao e UTC) e passa a ser `hoje_no_espaco` do
-- espaco da fatura. Das 21h as 24h de Brasilia o banco ja esta no dia seguinte,
-- e a devolucao nascia datada -- ou seja, VENCENDO -- amanha.
--  O corpo tem 694 linhas e foi EXTRAIDO do arquivo, nunca digitado. O diff
-- contra 0067:1264-1957 mostra DUAS linhas: o marcador e a troca. Ele esta no
-- relatorio, inteiro.
--
-- CUIDADO -- SEM `drop function` AQUI, de proposito. A assinatura e identica a
-- viva, entao `create or replace` substitui; o `drop` so acrescentaria o risco
-- da armadilha do `if exists` com lista de tipos errada (no-op SILENCIOSO que
-- deixa a sobrecarga velha chamavel). O par revoke/grant volta abaixo assim
-- mesmo, por doutrina.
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
  -- 0069 -- republicada SO para trocar `current_date` por `hoje_no_espaco` (257)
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
      --  0069 -- `hoje_no_espaco`, NUNCA `current_date` (divida 257). Aquele e o
      -- fuso da SESSAO, que em producao e UTC: das 21h as 24h de Brasilia o
      -- banco ja esta no dia seguinte, e a devolucao nasceria datada amanha --
      -- ou seja, VENCENDO amanha, num documento emitido hoje.
      -- `v_espaco` ja esta resolvido desde a guarda 1 (`v_fatura.espaco_id`).
      public.hoje_no_espaco(v_espaco),
                            --  E NAO o vencimento do titulo: a devolucao e uma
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

--  O COMENTARIO E O DA 0067, LITERAL, com UMA frase a mais no fim. Ele sobrevive
-- ao `create or replace` (o OID nao muda), mas reemiti-lo e o que mantem a
-- documentacao da funcao contando a historia inteira.
comment on function public.emitir_credito_de_fatura(uuid, uuid, numeric, text) is
  'Nota de credito sobre UM TITULO de uma fatura emitida (10.5 + N4). DEZ guardas, e a ORDEM importa: a 7 RESOLVE O ALVO (p_titulo) e vem ANTES da 8 (alcada), da 9 (teto) e da 10 (adulteracao), que sao leitoras dele -- erro de ARGUMENTO vem antes de erro de PERMISSAO sempre que a permissao depender do argumento. A alcada e DO TITULO, e volta a ser de TODOS os setores apenas no efeito sem_titulo (fail-closed onde o alvo nao existe). QUATRO efeitos: titulo_reduzido, titulo_removido, devolucao_criada (o dinheiro ENTROU: nasce uma saida pendente, a entrada nao e tocada) e sem_titulo. DESDE A 0062 ela tambem REAPURA sobre a base reduzida: grava a geracao N+1 inteira de fatura_tributos (a anterior FICA), apaga e recria os titulos de retencao PENDENTES e NAO TOCA o titulo ja efetivado -- a linha N+1 daquele tributo nasce com o valor RETIDO DE FATO, recolhimento devido, o MESMO transacao_id reaproveitado e a diferenca em retido_a_maior (o devido reapurado e derivado, valor - retido_a_maior), com a explicacao propria de 4.10.2.2. Devolve {numero, efeito, saldo_do_titulo, saldo_da_fatura, retencoes_mantidas} -- saldo_do_titulo e NULL no sem_titulo, com a CHAVE PRESENTE, nunca 0.00, e retencoes_mantidas conta os titulos de retencao ja recolhidos que a reapuracao preservou. Republicada pela 0062 por create or replace, com a assinatura IDENTICA a da 0060, e DE NOVO pela 0067 (bloco 5) -- que partiu do corpo da 0062, com retencoes_mantidas e a reapuracao inteiros. Desde a 0067 o TETO tem uma segunda perna (o credito nao passa do SALDO DO LIVRO, public.saldo_do_titulo, quando o titulo esta pendente) e a perna titulo_removido RECUSA titulo que tenha baixa: as duas levantam 55000 com a mesma frase de dominio, ANTES de qualquer delete, para que o on delete restrict do livro nunca apareca ao usuario como 23001/23503. E a REAPURACAO ganhou a guarda propria dela na antessala do delete dos titulos de retencao pendentes (o QUINTO caminho que apaga titulo): retencao com baixa no caixa RECUSA com 55000 e mensagem propria -- a do fisco, nao a do cliente --, porque excluir o titulo baixado do recorte faria nascer um SEGUNDO titulo ao lado, a empresa pagando duas vezes. Republicada pela 0069 SO para trocar `current_date` por `hoje_no_espaco` na data da devolucao (divida 257): `current_date` e o fuso da SESSAO, que em producao e UTC, e das 21h as 24h de Brasilia a devolucao nascia datada -- ou seja, vencendo -- no dia seguinte. Nenhuma guarda, nenhum efeito e nenhuma chave do retorno mudaram.';

revoke all on function public.emitir_credito_de_fatura(uuid, uuid, numeric, text) from public, anon, authenticated;
grant execute on function public.emitir_credito_de_fatura(uuid, uuid, numeric, text) to authenticated;

--  BLOCO 6 -- `titulos_em_aberto` GANHA `criado_por` (item 72)
--
--  O QUE ISSO DEVOLVE: no bloco "A pagar e a receber" da tela Contas, quem tem
-- so `editar_proprio` (sem `editar_alheio`) voltava a nao poder editar a PROPRIA
-- linha -- fail-closed, porque a view nao tinha a coluna com que comparar. A
-- capacidade nao sumiu do produto (ele continua editando pela tela de
-- Lancamentos); ela some daquela tela.
--
-- ATENCAO -- A COLUNA ENTRA NO FIM DA LISTA, e isso e regra do comando, nao
-- estilo: `create or replace view` SO aceita acrescentar coluna ao FIM. Mudar
-- ordem, nome ou tipo de coluna existente da 42P16 e ABORTA a migration.
--
-- ATENCAO -- `with (security_invoker = true)` TEM DE VOLTAR NO COMANDO. Ele nao
-- e herdado: um `create or replace view` sem ele deixaria a view rodando com o
-- privilegio do DONO e a RLS de `transacoes` deixaria de ser aplicada a quem
-- consulta -- a porta lateral que devolve titulo de OUTRA empresa em silencio,
-- que e o ponto inteiro do BLOCO 8C da 0068. A assercao M-D reconfere.
--
--  OS GRANTS SOBREVIVEM: `create or replace view` nao e `drop` + `create`, entao
-- o `grant select ... to authenticated` e o `revoke insert, update, delete` da
-- 0068 continuam valendo, e o grant de TABELA cobre a coluna nova. As duas
-- linhas abaixo repetem o estado por doutrina (grant fino DEPOIS), nao porque
-- algo se perdeu.
create or replace view public.titulos_em_aberto
with (security_invoker = true)
as
  -- 0069 -- titulo com o saldo ao lado, uma linha por titulo (+ criado_por)
  select
    t.id,
    t.espaco_id,
    t.setor_id,
    t.conta_id,
    t.tipo,
    --  `data` E O VENCIMENTO. O nome vem de `transacoes` e nao muda aqui: a
    -- tela, `aging.ts` e `titulos_por_faixa` ja o leem com esse sentido.
    t.data,
    t.descricao,
    --  AS DUAS COLUNAS, sempre: `valor` e o de FACE e `saldo` e o que resta.
    -- E a diferenca entre elas que a tela mostra ("R$ 1.000, restam R$ 700").
    t.valor,
    public.saldo_do_titulo(t.id) as saldo,
    t.efetivada,
    t.fornecedor_id,
    t.transferencia_id,
    --  0069 -- O AUTOR DA LINHA (item 72). ULTIMA COLUNA, obrigatoriamente.
    -- Nao vaza nada que a linha ja nao entregue: quem alcanca a linha da view
    -- alcanca a linha em `transacoes`, que tem esta mesma coluna desde a 0023.
    t.criado_por
  from public.transacoes t;

comment on view public.titulos_em_aberto is
  'Titulo com o SALDO ao lado, uma linha por titulo (12.1 e 12.3). E a fonte de saldo por titulo do cliente: `lib/` le DAQUI, nunca de `transacoes` cru. `security_invoker = true` e obrigatorio -- sem ele a RLS de `transacoes` nao e aplicada a quem consulta e a view devolve titulo de outra empresa em silencio, inclusive por setor. NAO filtra por `efetivada` de proposito: titulo recem-liquidado continua na lista com saldo 0. Desde a 0069 projeta tambem `criado_por` (ultima coluna), que e o que devolve a quem so tem `editar_proprio` a edicao da propria linha no bloco de titulos da tela Contas.';

grant select on public.titulos_em_aberto to authenticated;
revoke insert, update, delete on public.titulos_em_aberto from authenticated;

--  BLOCO 7 -- `titulo_baixas` NA PUBLICACAO DO REALTIME (item 74)
--
--  O QUE MUDA NA TELA: uma baixa parcial feita por outro membro aparece na hora,
-- e nao no proximo refetch. Dois operadores conferindo a mesma conta deixam de
-- ver saldos divergentes por alguns segundos.
--
-- ATENCAO -- TRES GUARDAS, e as tres sao necessarias:
--   (a) a PUBLICACAO PODE NAO EXISTIR. No Supabase ela e criada pelo proprio
--       projeto; no PGlite dos testes o helper a cria vazia de proposito -- mas
--       um banco montado de outro jeito nao a tem, e `alter publication` numa
--       que nao existe da 42704 e ABORTA a migration inteira;
--   (b) a TABELA PODE JA ESTAR LA. `add table` repetido da 42710. A 0008 e a
--       0019 ja guardavam so esta metade;
--   (c) a publicacao pode ser `for all tables`. Nesse caso a tabela ja esta
--       publicada por construcao e `add table` recusa com 42809.
--  `pg_publication_tables` e `pg_publication` sao de `pg_catalog`, nunca de
-- `information_schema` -- a regra de sempre.
do $$
begin
  if exists (select 1 from pg_catalog.pg_publication p
              where p.pubname = 'supabase_realtime' and not p.puballtables)
     and not exists (select 1 from pg_catalog.pg_publication_tables t
                      where t.pubname = 'supabase_realtime'
                        and t.schemaname = 'public'
                        and t.tablename = 'titulo_baixas') then
    execute 'alter publication supabase_realtime add table public.titulo_baixas';
  end if;
end $$;

--  BLOCO M -- AS ASSERCOES. SEMPRE O ULTIMO EXECUTAVEL, e elas ABORTAM a
-- transacao: nenhuma rede do modelo cai em silencio.
--
--  AS TRES REGRAS DE ESCRITA, herdadas do BLOCO M da 0068 e pagas la:
--  (1) PRIVILEGIO E COLUNA SE MEDEM EM `pg_catalog` (`has_function_privilege`,
--      `aclexplode`, `pg_attribute`), NUNCA em `information_schema`: ela e
--      FILTRADA pelo privilegio de quem consulta, e a assercao mediria MENOS do
--      que existe;
--  (2) BUSCA TEXTUAL EM CORPO DE FUNCAO E LINHA A LINHA, descartando a linha
--      que comeca com `--`. A UNICA excecao e o MARCADOR, que e por definicao
--      uma linha de comentario;
--  (3) TODA CONTAGEM NEGATIVA TEM PERNA POSITIVA ANTES: "zero sem X" tambem e
--      verdade para o que nao existe.
do $$
declare
  v_n  integer;
  v_n2 integer;
  --  A FAMILIA 0069: as quatro republicadas mais o gatilho novo. A lista e
  -- explicita de proposito -- e ela que deixa o M-A enxergar uma sobrecarga
  -- VELHA, que por ser velha nao tem marcador.
  v_familia text[] := array[
    'baixar_titulo','emitir_credito_de_fatura','gerar_fatura_de_cartao',
    'tg_transacoes_trava_com_baixa','transferir_entre_contas'];
  --  AS QUATRO RPCS, sem o gatilho: so elas tem de ter `execute` para
  -- `authenticated`. O gatilho nao recebe grant de ninguem.
  v_rpcs text[] := array[
    'baixar_titulo','emitir_credito_de_fatura','gerar_fatura_de_cartao',
    'transferir_entre_contas'];
begin
  --  M-A -- UMA ASSINATURA POR NOME. Sem isso, um `create or replace` com a
  -- lista de tipos diferente cria SOBRECARGA VIVA e a regra velha continua
  -- chamavel pelo PostgREST -- exatamente o buraco que esta migration fecha.
  --  Perna positiva: os 5 nomes EXISTEM (senao "nenhum duplicado" seria sobre o
  -- nada).
  select count(distinct p.proname) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = any (v_familia);
  if coalesce(v_n, 0) <> 5 then
    raise exception 'M-A: esperava as 5 funcoes da familia 0069, achei %', v_n;
  end if;

  select count(*) into v_n
    from (
      select p.proname
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname = any (v_familia)
       group by p.proname
      having count(*) > 1
    ) as dup;
  if coalesce(v_n, 0) <> 0 then
    raise exception 'M-A: % funcao(oes) da 0069 com mais de uma assinatura viva', v_n;
  end if;

  --  M-B -- O MARCADOR `-- 0069 ` (UM espaco). Prova que cada funcao foi MESMO
  -- republicada por esta migration, e nao so citada num comentario do plano.
  --  `--  0069 ` (DOIS espacos) e estilo de comentario do projeto e NAO conta.
  --  E a SEGUNDA contagem prova que NINGUEM FORA DA LISTA carrega o marcador:
  -- funcao nova que alguem esqueceu de por na lista escaparia do M-A.
  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname = any (v_familia)
     and exists (
       select 1 from regexp_split_to_table(p.prosrc, E'\n') as linha
        where linha ~ '^\s*-- 0069 ');
  select count(*) into v_n2
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and exists (
       select 1 from regexp_split_to_table(p.prosrc, E'\n') as linha
        where linha ~ '^\s*-- 0069 ');
  if coalesce(v_n, 0) <> 5 or coalesce(v_n2, 0) <> 5 then
    raise exception 'M-B: esperava 5 funcoes com o marcador 0069 (todas da lista), achei % na lista e % no schema', v_n, v_n2;
  end if;

  --  M-C -- O `for update` DE `baixar_titulo` ESTA NO CODIGO, fora de
  -- comentario. E a unica rede contra duas baixas simultaneas, e ela some sem
  -- deixar erro nenhum: sem o lock a funcao compila, roda e devolve numero.
  --  Perna positiva: a linha `insert into public.titulo_baixas` continua la --
  -- se o corpo estivesse vazio, "nao tem for update" tambem seria verdade.
  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname = 'baixar_titulo'
     and exists (select 1 from regexp_split_to_table(p.prosrc, E'\n') as linha
                  where linha ~ 'insert into public\.titulo_baixas' and linha !~ '^\s*--');
  if coalesce(v_n, 0) <> 1 then
    raise exception 'M-C: ancora -- baixar_titulo nao tem o insert no livro de baixas';
  end if;

  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname = 'baixar_titulo'
     and exists (select 1 from regexp_split_to_table(p.prosrc, E'\n') as linha
                  where linha ~ 'for update' and linha !~ '^\s*--');
  if coalesce(v_n, 0) <> 1 then
    raise exception 'M-C: baixar_titulo sem `for update` no codigo -- duas baixas simultaneas voltam a passar juntas';
  end if;

  --  M-D -- O GATILHO DE `transacoes` EXISTE, e como foi pedido.
  --  Perna positiva primeiro: a FUNCAO existe, e `security definer` com
  -- `search_path` VAZIO. `proconfig` guarda a configuracao como `chave=valor`.
  -- ATENCAO A FORMA DO VALOR VAZIO NAO E UMA SO, e isso foi MEDIDO no PGlite
  -- 18.3 em 21/09: `set search_path = ''` sai como `search_path=""` -- COM as
  -- aspas --, e nao como `search_path=`. Comparar com a string crua
  -- `'search_path='` reprovava a funcao certa. O padrao aceita as DUAS formas,
  -- porque a producao e 17.6 e a citacao de GUC vazio ja mudou de forma antes.
  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname = 'tg_transacoes_trava_com_baixa'
     and p.prosecdef
     and exists (select 1 from unnest(coalesce(p.proconfig, array[]::text[])) as cfg(v)
                  where cfg.v ~ '^search_path=(|"")$');
  if coalesce(v_n, 0) <> 1 then
    raise exception 'M-D: tg_transacoes_trava_com_baixa nao e security definer com search_path vazio';
  end if;

  --  E O GATILHO ESTA PENDURADO EM `transacoes`, `before`, `for each row`,
  -- EXECUTA ESTA FUNCAO e SO nas duas colunas. `tgtype` e um bitmask: bit 0 =
  -- ROW, bit 1 = BEFORE, bit 4 = UPDATE. `tgattr` e a lista de colunas do
  -- `update of`, e `tgfoid` e a funcao que o gatilho executa.
  --  PERNA POSITIVA PRIMEIRO: o gatilho existe, `before update for each row`,
  -- em `transacoes`. Sem ela, "a coluna nao esta na lista" tambem seria verdade
  -- para um gatilho que nao existe.
  select count(*) into v_n
    from pg_trigger g
    join pg_class c on c.oid = g.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relname = 'transacoes'
     and g.tgname = 'tg_transacoes_trava_com_baixa'
     and not g.tgisinternal
     and (g.tgtype & 1) = 1      --  FOR EACH ROW
     and (g.tgtype & 2) = 2      --  BEFORE
     and (g.tgtype & 16) = 16;   --  UPDATE
  if coalesce(v_n, 0) <> 1 then
    raise exception 'M-D: ancora -- o gatilho tg_transacoes_trava_com_baixa nao existe em transacoes como before update for each row';
  end if;

  --  A FUNCAO QUE ELE EXECUTA e a `public.tg_transacoes_trava_com_baixa`, e nao
  -- outra: um gatilho de mesmo NOME apontado para outra funcao deixaria a funcao
  -- certa solta no schema, com marcador e com grant, e a protecao morta.
  select count(*) into v_n
    from pg_trigger g
    join pg_class c on c.oid = g.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    join pg_proc fp on fp.oid = g.tgfoid
    join pg_namespace fn on fn.oid = fp.pronamespace
   where n.nspname = 'public'
     and c.relname = 'transacoes'
     and g.tgname = 'tg_transacoes_trava_com_baixa'
     and not g.tgisinternal
     and fn.nspname = 'public'
     and fp.proname = 'tg_transacoes_trava_com_baixa';
  if coalesce(v_n, 0) <> 1 then
    raise exception 'M-D: o gatilho tg_transacoes_trava_com_baixa em transacoes nao executa a funcao public.tg_transacoes_trava_com_baixa';
  end if;

  --  E O CONJUNTO DAS COLUNAS DO `update of` E EXATAMENTE {tipo, valor}. Os
  -- NOMES saem de `pg_attribute` por `attrelid = g.tgrelid` e `attnum` dentro de
  -- `tgattr` -- contar `array_length` diria so QUANTAS, nao QUAIS.
  --  O CONJUNTO EXATO E LOAD-BEARING: um gatilho `before update` SEM lista de
  -- colunas dispararia em TODA edicao de lancamento (o custo que o atalho do
  -- corpo existe para evitar) -- `tgattr` vazio da conjunto vazio --, e um com a
  -- lista ERRADA nao dispararia no caso que importa. Comparar ARRAY ordenado por
  -- nome, e nao contagem: dois nomes trocados tambem somam dois.
  select count(*) into v_n
    from pg_trigger g
    join pg_class c on c.oid = g.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relname = 'transacoes'
     and g.tgname = 'tg_transacoes_trava_com_baixa'
     and not g.tgisinternal
     and (select array_agg(a.attname::text order by a.attname::text)
            from pg_catalog.pg_attribute a
           where a.attrelid = g.tgrelid
             and a.attnum = any (g.tgattr::int2[]))
         = array['tipo','valor']::text[];
  if coalesce(v_n, 0) <> 1 then
    raise exception 'M-D: o gatilho tg_transacoes_trava_com_baixa nao esta em transacoes como before update of (valor, tipo) for each row';
  end if;

  --  M-E -- `titulos_em_aberto` TEM `criado_por`, E CONTINUA `security_invoker`.
  --  Perna positiva: as colunas que ja existiam continuam la (`id` e `saldo`) --
  -- sem ela, uma view recriada pela metade passaria por ter a coluna nova.
  select count(*) into v_n
    from pg_catalog.pg_attribute a
    join pg_class c on c.oid = a.attrelid
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'titulos_em_aberto'
     and c.relkind = 'v'
     and a.attnum > 0 and not a.attisdropped
     and a.attname in ('id','saldo','valor','efetivada');
  if coalesce(v_n, 0) <> 4 then
    raise exception 'M-E: ancora -- titulos_em_aberto perdeu coluna antiga, achei % das 4', v_n;
  end if;

  select count(*) into v_n
    from pg_catalog.pg_attribute a
    join pg_class c on c.oid = a.attrelid
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'titulos_em_aberto'
     and c.relkind = 'v'
     and a.attnum > 0 and not a.attisdropped
     and a.attname = 'criado_por';
  if coalesce(v_n, 0) <> 1 then
    raise exception 'M-E: titulos_em_aberto sem a coluna criado_por';
  end if;

  select count(*) into v_n
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relname = 'titulos_em_aberto'
     and c.relkind = 'v'
     and exists (
       select 1 from unnest(c.reloptions) as o(opcao)
        where o.opcao ~* '^security_invoker=(true|on|yes|1)$');
  if coalesce(v_n, 0) <> 1 then
    raise exception 'M-E: titulos_em_aberto perdeu o security_invoker no create or replace';
  end if;

  --  M-F -- NENHUMA FUNCAO DA 0069 GANHOU `execute` PARA `anon` OU `PUBLIC`.
  --  Perna positiva PRIMEIRO: as QUATRO RPCs tem `execute` para
  -- `authenticated` -- sem ela, "ninguem tem execute" tambem passaria com a
  -- funcao inteiramente inacessivel, e o app quebraria em producao.
  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname = any (v_rpcs)
     and has_function_privilege('authenticated', p.oid, 'EXECUTE');
  if coalesce(v_n, 0) <> 4 then
    raise exception 'M-F: ancora -- % das 4 RPCs da 0069 tem execute para authenticated', v_n;
  end if;

  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname = any (v_familia)
     and has_function_privilege('anon', p.oid, 'EXECUTE');
  if coalesce(v_n, 0) <> 0 then
    raise exception 'M-F: % funcao(oes) da 0069 com execute para anon', v_n;
  end if;

  --  O `PUBLIC` NAO E PAPEL e nao se mede com `has_function_privilege`: ele e a
  -- entrada de `grantee = 0` na ACL. E `proacl` NULO significa O PADRAO, que
  -- INCLUI execute para PUBLIC -- por isso o `coalesce` com `acldefault`, e nao
  -- um `is not null` (que leria "sem ACL" como "sem privilegio", ao contrario).
  select count(*) into v_n
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) as a
   where n.nspname = 'public'
     and p.proname = any (v_familia)
     and a.grantee = 0
     and a.privilege_type = 'EXECUTE';
  if coalesce(v_n, 0) <> 0 then
    raise exception 'M-F: % funcao(oes) da 0069 com execute para PUBLIC', v_n;
  end if;

  --  M-G -- NENHUMA FUNCAO DA 0069 USA `current_date`. E o fuso da SESSAO; a
  -- data de hoje vem de `hoje_no_espaco` (0064:313). Esta assercao e a divida
  -- 257 fechada: ate a 0069 `emitir_credito_de_fatura` era a excecao explicita
  -- do M-I da 0068.
  --  Linha a linha, fora de comentario: os corpos de `baixar_titulo`,
  -- `transferir_entre_contas` e `emitir_credito_de_fatura` tem a palavra
  -- `current_date` em COMENTARIO, dizendo justamente para nao usa-la.
  --  Perna positiva: as 5 com marcador, ja contadas no M-B.
  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname = any (v_familia)
     and exists (
       select 1 from regexp_split_to_table(p.prosrc, E'\n') as linha
        where linha ~ 'current_date' and linha !~ '^\s*--');
  if coalesce(v_n, 0) <> 0 then
    raise exception 'M-G: % funcao(oes) da 0069 usando current_date', v_n;
  end if;
end $$;

--  FIM DA TRANSACAO.
--
-- CUIDADO -- O BLOCO M E O ULTIMO EXECUTAVEL. Bloco escrito ABAIXO dele --
-- ainda que acima do `commit;` -- escapa de TODAS as assercoes e aplica VERDE.
-- E bloco que crie COLUNA em `public.transacoes` nao pode entrar nesta migration
-- sem reconceder o grant fino de colunas (0068:1923-1945): a derivacao daquela
-- lista ja rodou, e a coluna nova nasceria SO-LEITURA para o cliente, com a
-- migration verde. A rede disso e `app/tests/grant-colunas-transacoes.spec.ts`,
-- que roda contra TODAS as migrations do disco.
commit;
