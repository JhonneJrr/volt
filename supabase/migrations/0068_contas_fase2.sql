-- 0068_contas_fase2.sql -- fase Contas, ONDA B (setor 12: 12.4 e 12.5)
--
-- POR QUE UM ARQUIVO NOVO: a 0067 FOI APLICADA EM PRODUCAO em 17/09 e, pela
-- regra deste projeto desde a 0052, migration em producao e IMUTAVEL. Tudo o
-- que a onda B acrescenta entra aqui, nunca la.
--
-- A 0067 deixou o BLOCO 4 VAGO de proposito: `estornar_baixa` (0067, bloco 3)
-- ja consulta `public.conciliacoes`, e a tabela nasce aqui. Corpo plpgsql nao
-- resolve nome de tabela no `create function` -- por isso a 0067 foi criada sem
-- erro --, mas a EXECUCAO de `estornar_baixa` morre com 42P01 enquanto esta
-- migration nao existir. Este arquivo e quem fecha essa pendura.
--
-- UMA TRANSACAO. Blocos na ordem: tabelas -> gatilhos -> RPCs ->
-- republicacoes -> concessoes -> ASSERCOES (sempre por ultimo).

begin;

--  BLOCO 4 -- CONCILIACAO BANCARIA (12.4)
--
--  POR QUE A TABELA EXISTE: hoje 12.4 e "baixa manual, sem comparar contra
-- extrato". Sem um OBJETO de conciliacao nao ha contra o que casar a linha do
-- extrato, nao ha diferenca amarrada e nao ha fechamento de caixa auditavel --
-- so uma tela que diz "confere" sem ninguem ter assinado nada.
--
--  POSICAO NO ARQUIVO: este bloco e o PRIMEIRO da onda, e o motivo NAO e
-- resolucao de nome -- corpo plpgsql nao resolve tabela no `create function`.
-- O motivo e que ele e a divida: enquanto ele nao existe, `estornar_baixa`
-- esta quebrada em producao. Bloco de schema vem antes de bloco de funcao.

--  O HABILITADOR DA FK COMPOSTA, e ele vem ANTES do `create table`: sem um
-- unico sobre `(espaco_id, id)` no ALVO, a FK composta aborta a migration
-- inteira com 42830 ("there is no unique constraint matching given keys"),
-- antes de qualquer linha rodar.
--  MOLDE de `uq_pedidos_espaco_id` (0054:242), `uq_chamados_espaco_id`
-- (0064:499) e `uq_fechamentos_espaco_id` (0064:1835).
--  E A OBJECAO DA 0054 NAO TRANSFERE PARA CA. `0054:29-31` recusou este molde
-- para `pedido_parcelas -> transacoes` porque seria "indice unico novo na maior
-- tabela do banco, em producao". `contas` e o oposto disso: uma mao-cheia de
-- linhas por espaco, e ate hoje so tem `idx_contas_usuario` (0004:5, a coluna
-- renomeada para `espaco_id` pela 0024) -- nenhum unico composto.
create unique index if not exists uq_contas_espaco_id on public.contas (espaco_id, id);

create table public.conciliacoes (
  id                uuid primary key default gen_random_uuid(),
  espaco_id         uuid not null references public.espacos (id) on delete cascade,

  --  A FK DESTA COLUNA E COMPOSTA e mora no fim do corpo
  -- (`fk_conciliacao_conta`). Nao e estilo: sem ela `espaco_id` seria
  -- desnormalizacao TORCIDA -- uma linha com a conta de uma empresa e o
  -- `espaco_id` de outra seria visivel pela policy (que recorta pela CONTA) e
  -- contabilizada pelo espaco ERRADO, sem erro nenhum. Com a composta, isso
  -- vira INVARIANTE DO BANCO, e nao promessa da RPC.
  conta_id          uuid not null,

  --  ATENCAO -- O `not null` AQUI E LOAD-BEARING, nao higiene. A guarda de
  -- periodo fechado de `estornar_baixa` (0067, bloco 3) compara
  -- `c.data_referencia >= v_data`. Com data nula a comparacao da NULL, o
  -- `exists` da `false`, e o estorno passa POR CIMA de um periodo ja fechado --
  -- doutrina do nulo entrando pela porta do lado. Nao afrouxe esta coluna.
  data_referencia   date not null,

  --  A AMARRACAO. A diferenca entre os dois e o numero que diz quanto falta
  -- fechar; guardar so um dos lados tornaria a conciliacao irrefutavel e
  -- inauditavel ao mesmo tempo.
  saldo_do_banco    numeric(14,2) not null,
  saldo_do_sistema  numeric(14,2) not null,

  --  A TRILHA DE QUEM CONFERIU. `fechada_em` nulo = conciliacao ABERTA, e e
  -- esse nulo que o indice parcial abaixo e a guarda de estorno (0067, bloco 3)
  -- leem.
  fechada_em        timestamptz,

  --  O AUTOR NAO E AMARRADO AO FATO, e NAO TEM FK -- molde de
  -- `titulo_baixas.criado_por` (0067:72), a tabela irma desta onda, que tambem
  -- e `uuid` puro. Sem FK, nada zera esta coluna por baixo.
  fechada_por       uuid,

  criado_em         timestamptz not null default now(),

  --  A FK COMPOSTA: `espaco_id` da conciliacao TEM de ser o `espaco_id` da
  -- conta. Molde de `fk_membro_cargo`/`fk_membro_setor` (0031:76,84),
  -- `fk_transacao_setor` (0031:100), `fk_orcamento_setor` (0037:140),
  -- `fk_meta_setor` (0038:115), `fk_categoria_setor` (0040:229),
  -- `fk_oportunidade_cliente` (0052:161) e `fk_pedido_cliente` (0054:185).
  --  `on delete restrict` E REDE, NAO PORTA, igual ao livro de baixas: a porta
  -- e a guarda de dominio das RPCs. Se a FK for quem barra, o usuario le
  -- "violates foreign key constraint" -- e isso e DEFEITO.
  constraint fk_conciliacao_conta
    foreign key (espaco_id, conta_id) references public.contas (espaco_id, id)
    on delete restrict,

  --  A DIRECAO FRACA, NUNCA A BI-IMPLICACAO. `(fechada_em is null) =
  -- (fechada_por is null)` e a forma que a 0060:167-173 mede como DANOSA num
  -- campo de autoria, e o aviso e literal: "NAO 'corrija por simetria'".
  -- "Fechada por ninguem" e estado ACEITO neste codebase -- e o que sobra
  -- quando o dono apaga um usuario.
  --  Molde de `faturas_cancelamento_coerente` (0060:172-173). O que ela diz:
  -- quem conferiu so existe se houve fechamento.
  --  A METADE INVERSA (`fechada_em` sem `fechada_por`) NAO E DE CONSTRAINT:
  -- ela se resolve pela PORTA -- `fechar_conciliacao` (bloco 6) grava os dois
  -- na MESMA instrucao. Doutrina do projeto, nao economia.
  constraint conciliacoes_fechamento_coerente
    check (fechada_em is not null or fechada_por is null)
);

comment on table public.conciliacoes is
  'Conciliacao bancaria (12.4): o objeto contra o qual a linha do extrato casa. `fechada_em` nulo e conciliacao ABERTA. Fechada, ela CONGELA o periodo: `estornar_baixa` (0067, bloco 3) recusa estorno com data anterior a uma conciliacao fechada da mesma conta. SELADA: escrita so por `abrir_conciliacao`/`fechar_conciliacao`.';
comment on column public.conciliacoes.saldo_do_sistema is
  'O saldo que o SISTEMA calculou para a conta na data de referencia, via `saldo_efetivado_da_conta` (bloco 6). Gravado na abertura e RECALCULADO no fechamento -- e entre os dois que as baixas do extrato entram.';

create index idx_conciliacoes_conta_data
  on public.conciliacoes (conta_id, data_referencia);
create index idx_conciliacoes_espaco
  on public.conciliacoes (espaco_id);

--  UMA CONCILIACAO ABERTA POR CONTA, e o indice e PARCIAL de proposito:
-- conciliacao fechada e historico e se acumula; duas ABERTAS na mesma conta
-- sao duas pessoas conferindo o mesmo caixa sem saber uma da outra.
--  A violacao NUNCA chega ao usuario: `abrir_conciliacao` (bloco 6) devolve
-- 55000 com mensagem de dominio ANTES de tentar o insert. Este indice e rede.
create unique index uq_conciliacoes_aberta
  on public.conciliacoes (conta_id)
  where fechada_em is null;

--  RLS -- E ELA QUE IMPEDE O VAZAMENTO ENTRE EMPRESAS.
--  O `select` do `alter default privileges` da 0016 SOBREVIVEU ao revoke da
-- 0055 (que tirou so insert/update/delete). Sem a linha abaixo, saldo bancario
-- de cada empresa nasce legivel por QUALQUER authenticated.
alter table public.conciliacoes enable row level security;

--  O PREDICADO ESPELHA O DE `contas`, nao o de `transacoes`: conciliacao e de
-- uma CONTA, e `contas` nao tem setor (`contas_select`, 0024:266-268, e so
-- `espaco_id in (select public.espacos_meus())`). Espelhar o recorte de setor
-- de `transacoes` aqui inventaria uma coluna que esta tabela nao tem.
--  O `exists` sem repetir o recorte e deliberado: o `select` de `contas` ja e
-- filtrado pela policy DELA (policy de tabela referenciada dentro de outra
-- policy E aplicada -- 0060:619), entao as duas regras ficam num lugar so.
create policy conciliacoes_select on public.conciliacoes
  for select to authenticated
  using (
    exists (
      select 1 from public.contas c
       where c.id = conciliacoes.conta_id
    )
  );

--  SELAGEM: grant fino DEPOIS do martelo, sempre.
revoke insert, update, delete on public.conciliacoes from authenticated;

--  BLOCO 6 -- AS RPCS DE CONCILIACAO (12.4)
--
--  A PORTA DE ESCRITA DE `conciliacoes`. A tabela e SELADA (BLOCO 4); estas
-- duas sao o unico caminho, e e aqui que a alcada e cobrada.

--  A UNICA DEFINICAO DE "QUANTO JA ANDOU NESTA CONTA ATE TAL DIA".
--  Quem precisar do saldo de uma conta chama ESTA funcao; ninguem reescreve a
-- formula em lugar nenhum -- mesma disciplina de `saldo_do_titulo`
-- (0067, bloco 2).
--
--  AS TRES PARCELAS, e por que cada uma:
--  (a) `saldo_inicial` da conta -- e o que a tela ja soma hoje
--      (ContasPage.tsx: `conta.saldo_inicial * 100 + movimento`);
--  (b) lancamentos `efetivada` que NAO tem baixa -- o lancamento manual
--      comum e o titulo "conferido" pelo botao velho da tela de pendencias,
--      que grava `efetivada` SEM baixa nenhuma e existe em producao;
--  (c) as BAIXAS que cairam nesta conta -- principal + juros + multa, porque
--      juros e multa SAO dinheiro que entrou na conta. O DESCONTO nao entra:
--      desconto abate o titulo, nunca move dinheiro.
--  O `not exists` em (b) e o que impede contar duas vezes o titulo que ja tem
-- baixa: ele fica `efetivada = true` pelo gatilho do bloco 2 da 0067 e seria
-- somado pelo valor de FACE, ignorando a baixa parcial.
--
-- ATENCAO O PREDICADO DA POLICY DE `transacoes` E COPIADO AQUI, INTEIRO. Funcao
-- `security definer` roda como dona da tabela e NAO passa por RLS: sem copiar
-- o predicado, ela devolve o que a policy esconderia. E ele e copiado LITERAL
-- de `transacoes_select` (0032:286-296) -- ATENCAO `posso_no_setor` (0060:594) NAO
-- serve aqui: ela responde VERDADEIRO para setor nulo de proposito, e numa
-- SOMA isso vaza toda linha sem setor do espaco.
create or replace function public.saldo_efetivado_da_conta(p_conta uuid, p_ate date)
returns numeric
language sql
stable
security definer
set search_path = ''
as $fn$
  -- 0068 -- saldo efetivado de uma conta ate uma data
  select
    coalesce((select c.saldo_inicial
                from public.contas c
               where c.id = p_conta
                 and c.espaco_id in (select public.espacos_meus())), 0)
  + coalesce((
      select sum(case when t.tipo = 'entrada' then t.valor else -t.valor end)
        from public.transacoes t
       where t.conta_id = p_conta
         and t.data <= p_ate
         and t.efetivada
         and not exists (select 1 from public.titulo_baixas b where b.transacao_id = t.id)
         and t.espaco_id in (select public.espacos_meus())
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
         and ( t.espaco_id in (select public.espacos_escopo_tudo())
               or t.setor_id in (select public.meus_setores())
               or (t.setor_id is null and t.espaco_id in (select public.espacos_sem_setor()))
               or t.criado_por = (select auth.uid()) )
    ), 0);
$fn$;

comment on function public.saldo_efetivado_da_conta(uuid, date) is
  'Dinheiro que JA andou numa conta ate uma data: saldo_inicial + lancamentos efetivados SEM baixa + baixas que cairam nela (principal + juros + multa; desconto NAO, porque desconto nao move dinheiro). Copia o predicado de `transacoes_select` porque e security definer. E a UNICA definicao desta conta no banco -- 12.4 e 12.5 partem daqui.';

-- ATENCAO A ASSINATURA TEM DE BATER EXATAMENTE com a do `create function` acima:
-- lista de tipos errada NAO e no-op silencioso aqui -- `revoke`/`grant` erram com
-- 42883 e ABORTAM a migration inteira (medido na 0067).
revoke all on function public.saldo_efetivado_da_conta(uuid, date) from public, anon;
grant execute on function public.saldo_efetivado_da_conta(uuid, date) to authenticated;

create or replace function public.abrir_conciliacao(
  p_conta       uuid,
  p_data        date,
  p_saldo_banco numeric
) returns uuid
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_espaco  uuid;
  v_pessoal boolean;
  v_id      uuid;
begin
  -- 0068 -- abre uma conciliacao bancaria
  --
  --  DOUTRINA DO NULO: perna `is null` EXPLICITA e PRIMEIRO. Comparacao com
  -- NULL devolve NULL, `if not NULL` NAO ENTRA NO RAMO, e a guarda vira
  -- fail-open -- ja aconteceu duas vezes nesta base.
  --  E `p_data` E OBRIGATORIA aqui, ao contrario de `baixar_titulo`: a data de
  -- referencia e a data do EXTRATO, um fato do banco, e nao "hoje". Nao ha o
  -- que resolver por `hoje_no_espaco` -- e por isso tambem nao ha tentacao de
  -- aceitar o relogio do navegador como contorno.
  if p_conta is null or p_data is null or p_saldo_banco is null then
    raise exception 'conciliacao exige conta, data e saldo do banco' using errcode = '22023';
  end if;

  --  O `espaco_id` SAI DA CONTA, NUNCA DE PARAMETRO -- molde da PERNA 3 do
  -- gatilho de coerencia da 0067 (0067:214-219), que busca o espaco da conta
  -- NO BANCO. A FK composta `fk_conciliacao_conta` (BLOCO 4) ja impede a linha
  -- torta de existir, mas ela recusaria com 23503/23001 na cara do usuario --
  -- e erro de FK na tela e DEFEITO, nao protecao. A porta e a guarda de
  -- dominio; a FK e a rede.
  select c.espaco_id into v_espaco from public.contas c where c.id = p_conta;
  if v_espaco is null then
    raise exception 'conta inexistente' using errcode = '22023';
  end if;

  --  ESPACO PESSOAL FICA FORA, pela mesma decisao do dono que mantem o app
  -- Pessoal fora da fase inteira (perna 1 do gatilho da 0067).
  select e.pessoal into v_pessoal from public.espacos e where e.id = v_espaco;
  if coalesce(v_pessoal, true) then
    raise exception 'conta de espaco pessoal nao concilia nesta fase' using errcode = '22023';
  end if;

  --  ALCADA, pelo mesmo motor das irmas desta fase (`baixar_titulo` e
  -- `estornar_baixa`, 0067 bloco 3).
  -- ATENCAO `public.tem_verbo` NAO EXISTE nesta base. O idioma e
  -- `posso_no_setor` (0060:594), e o VERBO PRECISA DO CAST EXPLICITO.
  -- ATENCAO `coalesce(..., false)` E OBRIGATORIO: argumento nulo faz a chamada
  -- devolver NULL, e `if not NULL` NAO ENTRA NO RAMO -- fail-open.
  --  O SETOR VAI NULO DE PROPOSITO: conciliacao e de uma CONTA, e `contas` nao
  -- tem setor. `posso_no_setor` responde VERDADEIRO para setor nulo ("item sem
  -- setor nao e item de OUTRO setor"), o que dispensa a prova de SETOR -- nunca
  -- a de VERBO, que e a perna 1 dela. E o recorte que importa aqui e o de
  -- ESCOPO, cobrado na guarda seguinte.
  if not coalesce(public.posso_no_setor(
                    v_espaco, null,
                    'conciliar_banco'::public.permissao_cargo), false) then
    raise exception 'sem permissao para conciliar banco' using errcode = '42501';
  end if;

  --  ESCOPO `tudo` E EXIGIDO, e o motivo e o NUMERO, nao a burocracia:
  -- `saldo_efetivado_da_conta` copia o predicado da policy, entao para quem tem
  -- escopo de SETOR ela devolve um saldo RECORTADO. Fechar caixa contra um
  -- saldo parcial assina uma diferenca falsa.
  if not coalesce(v_espaco in (select public.espacos_escopo_tudo()), false) then
    raise exception 'conciliacao exige escopo de empresa inteira' using errcode = '55000';
  end if;

  --  MENSAGEM DE DOMINIO ANTES DO INDICE. `uq_conciliacoes_aberta` (BLOCO 4) e
  -- rede: se ele for quem barra, o usuario le "duplicate key value violates
  -- unique constraint" -- e isso e DEFEITO, nao protecao.
  if exists (select 1 from public.conciliacoes c
              where c.conta_id = p_conta and c.fechada_em is null) then
    raise exception 'ja existe uma conciliacao aberta para esta conta'
      using errcode = '55000';
  end if;

  insert into public.conciliacoes
    (espaco_id, conta_id, data_referencia, saldo_do_banco, saldo_do_sistema)
  values
    (v_espaco, p_conta, p_data, p_saldo_banco,
     public.saldo_efetivado_da_conta(p_conta, p_data))
  returning id into v_id;

  return v_id;
end;
$fn$;

comment on function public.abrir_conciliacao(uuid, date, numeric) is
  'Abre a conciliacao de uma conta numa data (12.4). O `espaco_id` sai DA CONTA, nunca de parametro. Exige o verbo `conciliar_banco` E escopo de empresa inteira -- saldo recortado por setor produziria diferenca falsa. Uma aberta por conta.';

revoke all on function public.abrir_conciliacao(uuid, date, numeric) from public, anon;
grant execute on function public.abrir_conciliacao(uuid, date, numeric) to authenticated;

create or replace function public.fechar_conciliacao(p_conciliacao uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_espaco   uuid;
  v_conta    uuid;
  v_data     date;
  v_banco    numeric;
  v_fechada  timestamptz;
  v_sistema  numeric;
  v_agora    timestamptz;
begin
  -- 0068 -- fecha uma conciliacao bancaria
  if p_conciliacao is null then
    raise exception 'fechamento exige a conciliacao' using errcode = '22023';
  end if;

  --  `for update` TRAVA A LINHA ATE O FIM DA TRANSACAO, e ele e o que faz a
  -- guarda de "ja foi fechada" valer tambem EM CONCORRENCIA. Sem ele, dois
  -- fechadores simultaneos leem os dois `fechada_em` NULO, os dois passam pela
  -- guarda, os dois recebem sucesso, e `fechada_por` fica com quem gravou por
  -- ultimo -- a trilha de quem conferiu, que e a unica razao da coluna existir,
  -- seria sobrescrita em silencio.
  -- ATENCAO `uq_conciliacoes_aberta` (BLOCO 4) NAO cobre isto: ele e PARCIAL
  -- (`where fechada_em is null`) e so impede duas ABERTAS na mesma conta --
  -- dois `update` concorrentes na MESMA linha nao violam indice nenhum.
  --  MOLDE de `0064:818` (a corrida `reabrir` x `fechar` da fase Suporte, que
  -- terminou exatamente nesta saida) e das seis irmas de `faturas`
  -- (`0060:1410`, `0060:1594`, `0062:2741`, `0062:3011`, `0064:4119`).
  select c.espaco_id, c.conta_id, c.data_referencia, c.saldo_do_banco, c.fechada_em
    into v_espaco, v_conta, v_data, v_banco, v_fechada
    from public.conciliacoes c where c.id = p_conciliacao
     for update;
  if v_espaco is null then
    raise exception 'conciliacao inexistente' using errcode = '22023';
  end if;

  if not coalesce(public.posso_no_setor(
                    v_espaco, null,
                    'conciliar_banco'::public.permissao_cargo), false) then
    raise exception 'sem permissao para conciliar banco' using errcode = '42501';
  end if;

  --  ESCOPO `tudo` E EXIGIDO AQUI TAMBEM, e pelo MESMO motivo de
  -- `abrir_conciliacao` -- so que aqui ele e MAIS grave, nao menos: esta funcao
  -- RECALCULA `saldo_do_sistema` e o GRAVA. `saldo_efetivado_da_conta` copia o
  -- predicado da policy, entao para quem tem escopo de SETOR ela devolve um
  -- saldo RECORTADO -- e o fechamento assinaria uma DIFERENCA FALSA no
  -- historico auditado, com nome e hora de quem conferiu em cima.
  -- ATENCAO Exigir so na abertura nao protege nada: `fechar_conciliacao` e chamavel
  -- direto, com o id de uma conciliacao que outra pessoa abriu.
  if not coalesce(v_espaco in (select public.espacos_escopo_tudo()), false) then
    raise exception 'conciliacao exige escopo de empresa inteira' using errcode = '55000';
  end if;

  --  FECHAMENTO NAO SE REFAZ. Reabrir para "corrigir" apagaria a trilha de
  -- quem conferiu -- que e a unica razao de `fechada_por` existir.
  if v_fechada is not null then
    raise exception 'esta conciliacao ja foi fechada' using errcode = '55000';
  end if;

  --  RECALCULA. E ENTRE a abertura e o fechamento que as baixas do extrato
  -- entram; congelar o numero da abertura tornaria o fechamento cego ao
  -- trabalho que ele proprio estava conferindo.
  v_sistema := public.saldo_efetivado_da_conta(v_conta, v_data);
  v_agora   := now();

  --  OS DOIS CAMPOS NA MESMA INSTRUCAO. A constraint
  -- `conciliacoes_fechamento_coerente` (BLOCO 4) e a DIRECAO FRACA: ela barra
  -- `fechada_por` sem `fechada_em`, mas NAO a metade inversa. A metade inversa
  -- se resolve AQUI, pela porta -- doutrina do projeto, nao economia.
  update public.conciliacoes c
     set saldo_do_sistema = v_sistema,
         fechada_em       = v_agora,
         fechada_por      = auth.uid()
   where c.id = p_conciliacao;

  return jsonb_build_object(
    'diferenca',  (v_banco - v_sistema),
    'fechada_em', v_agora
  );
end;
$fn$;

comment on function public.fechar_conciliacao(uuid) is
  'Fecha a conciliacao, RECALCULANDO o saldo do sistema (as baixas do extrato entram entre a abertura e o fechamento) e carimbando quem conferiu. Exige `conciliar_banco` E escopo de empresa inteira -- as MESMAS duas exigencias da abertura, porque e AQUI que o numero recortado seria gravado. Fechada, ela congela o periodo: `estornar_baixa` (0067, bloco 3) passa a recusar estorno anterior a ela.';

revoke all on function public.fechar_conciliacao(uuid) from public, anon;
grant execute on function public.fechar_conciliacao(uuid) to authenticated;

--  BLOCO 7 -- CARTAO DE CREDITO COM FATURA (12.5)
--
-- CUIDADO CARTAO JA EXISTE: `contas.tipo = 'cartao'` (0002_enums.sql:10), com
-- `incluir_no_saldo_geral`. Esta fase ESTENDE, nao substitui -- o tipo
-- continua, e as colunas nascem NULAVEIS para que todo cartao ja cadastrado
-- siga valido e `AddContaDialog` (COMPARTILHADO com o app Pessoal) siga
-- inserindo sem mudar uma linha.
alter table public.contas
  add column if not exists dia_fechamento smallint,
  add column if not exists dia_vencimento smallint;

comment on column public.contas.dia_fechamento is
  'Dia do mes em que a fatura do cartao FECHA (12.5). Nulo em conta que nao e cartao. TETO 28, pelo mesmo motivo de `contratos.dia_vencimento` (0057:156-161): dia 29, 30 e 31 nao existem em todo mes.';
comment on column public.contas.dia_vencimento is
  'Dia do mes em que a fatura do cartao VENCE. No mercado brasileiro o vencimento cai depois do fechamento; quando o dia e MENOR que o de fechamento, ele e do mes SEGUINTE -- e o que `gerar_fatura_de_cartao` resolve. TETO 28, igual ao de fechamento.';

--  ESTE `check` E LEGITIMO, e a diferenca importa: ele le SO colunas da
-- PROPRIA linha. As guardas da 0067 sao gatilho porque precisam ler OUTRA
-- tabela, e `check` nao enxerga outra tabela.
alter table public.contas
  add constraint contas_ciclo_so_em_cartao check (
    tipo = 'cartao' or (dia_fechamento is null and dia_vencimento is null)
  );

--  TETO 28, E ELE E O MOLDE JA ESCRITO NESTE REPOSITORIO --
-- `contratos.dia_vencimento` (0057:156-161): "dia 29, 30 e 31 NAO EXISTEM em
-- todo mes, e um vencimento 'dia 31' viraria 28/02 em fevereiro sem ninguem
-- decidir". Fechar dia 31 e a mesma armadilha, do outro lado do ciclo.
--  E A DOUTRINA QUE VEM JUNTO COM O MOLDE: `check` E REDE, A PORTA E O
-- CLIENTE. A tela normaliza ANTES de enviar -- o mesmo papel que
-- `normalizarDiaDeVencimento` faz por contratos (divida 147) --, para o usuario
-- nao levar 23514 na cara.
--  AS DUAS PERNAS `is null` SAO OBRIGATORIAS: `null between 1 and 28` e NULL, e
-- `check` com NULL PASSA -- aqui isso e o que se quer (coluna nulavel), mas
-- escrever a perna e o que torna a intencao legivel em vez de acidental.
alter table public.contas
  add constraint contas_dias_do_ciclo_validos check (
    (dia_fechamento is null or dia_fechamento between 1 and 28)
    and (dia_vencimento is null or dia_vencimento between 1 and 28)
  );

--  A MATEMATICA DO CICLO, PURA E `immutable`: nao le tabela nenhuma, so
-- calcula. `app/src/lib/cartao.ts` (Onda C) espelha ESTA regra -- duas
-- implementacoes da mesma conta so se sustentam se a regra estiver escrita
-- num lugar so, e este comentario e o lugar.
--
--  POR QUE NAO `make_date(ano, mes, p_dia)`: dia 31 em fevereiro LEVANTA
-- excecao (22008). O clamp pelo ultimo dia do mes e o que faz esta funcao ser
-- TOTAL para qualquer `p_dia` -- ela e uma funcao publica e pura, e nao le a
-- constraint de `contas`. Com o teto 28 das colunas o clamp nunca dispara
-- vindo de `contas`; ele e rede para chamada direta, nao a regra de negocio.
--
--  ATENCAO `::timestamp` NAO E ENFEITE, E O QUE FAZ O `immutable` SER VERDADE.
-- MEDIDO: `pg_typeof(date_trunc('month', current_date))` devolve
-- `timestamp with time zone` -- o `date` casa com a sobrecarga TIMESTAMPTZ, que
-- e STABLE (depende do fuso da sessao). Declarar `immutable` sobre ela seria
-- mentir para o planejador: ele pode dobrar a expressao em tempo de plano e
-- ela e aceita em indice de expressao. Com o cast, a sobrecarga escolhida e a
-- de `timestamp`, que e IMMUTABLE de verdade.
create or replace function public.ciclo_do_cartao(p_dia smallint, p_referencia date)
returns date
language sql
immutable
set search_path = ''
as $fn$
  -- 0068 -- dia do ciclo do cartao, normalizado ao mes
  select case
    when p_dia is null or p_referencia is null then null
    else (date_trunc('month', p_referencia::timestamp)::date
          + (least(
               greatest(p_dia, 1),
               extract(day from (date_trunc('month', p_referencia::timestamp)
                                 + interval '1 month - 1 day'))::int
             ) - 1))
  end;
$fn$;

comment on function public.ciclo_do_cartao(smallint, date) is
  'O dia `p_dia` do mes de `p_referencia`, normalizado para o ultimo dia quando o mes e mais curto (dia 31 em fevereiro vira 28/29). Pura e immutable -- espelhada em app/src/lib/cartao.ts. O clamp e rede para chamada direta: as colunas de `contas` ja tem teto 28.';

-- ATENCAO A ASSINATURA TEM DE BATER EXATAMENTE com a do `create function` acima:
-- lista de tipos errada NAO e no-op silencioso -- `revoke`/`grant` erram com
-- 42883 e ABORTAM a migration inteira (medido na 0067).
--  E ELA NAO E `security definer` DE PROPOSITO: nao le tabela nenhuma, entao
-- definer nao daria acesso a nada -- so ampliaria a superficie de graca.
revoke all on function public.ciclo_do_cartao(smallint, date) from public, anon;
grant execute on function public.ciclo_do_cartao(smallint, date) to authenticated;

-- CUIDADO O NOME E `fatura_de_cartao`, NAO `faturas`. `public.faturas`
-- (0060:102) e o documento de VENDA AO CLIENTE; esta e o extrato do cartao. Sao
-- coisas diferentes e o vocabulario da tela depende de continuarem diferentes.
--
--  CARTAO E CONTA DE PASSIVO, nao conta com saldo negativo solto: o que se
-- deve esta na FATURA, com data de fechamento e de vencimento proprias. E por
-- isso que `total` mora aqui e nao e derivado na leitura -- a fatura fechada e
-- uma FOTOGRAFIA do ciclo, e recalcula-la a cada consulta faria o passado
-- mudar quando alguem editasse um lancamento antigo.
create table public.fatura_de_cartao (
  id               uuid primary key default gen_random_uuid(),
  espaco_id        uuid not null references public.espacos (id) on delete cascade,

  --  A FK DESTA COLUNA E COMPOSTA e mora no fim do corpo
  -- (`fk_fatura_de_cartao_conta`), pelo MESMO motivo de `conciliacoes` (BLOCO
  -- 4): sem ela `espaco_id` seria desnormalizacao TORCIDA -- uma fatura com o
  -- cartao de uma empresa e o `espaco_id` de outra seria visivel pela policy
  -- (que recorta pela CONTA) e contabilizada pelo espaco ERRADO, sem erro
  -- nenhum. Com a composta, isso vira INVARIANTE DO BANCO.
  --  O alvo dela e `uq_contas_espaco_id`, criado no BLOCO 4 deste mesmo arquivo.
  conta_id         uuid not null,

  fechamento       date not null,
  vencimento       date not null,
  total            numeric(14,2) not null default 0,

  --  PAGAR A FATURA E UMA TRANSFERENCIA (spec 10/12), nunca dois lancamentos
  -- soltos que se anulam. Estas duas colunas sao carimbadas pela T10, por
  -- `pagar_fatura_de_cartao` -- aqui elas so nascem.
  --  `transferencia_id` E `uuid` PURO, SEM FK, igual a `transacoes.transferencia_id`
  -- (0067:23): nao existe tabela `transferencias` -- a transferencia e um PAR de
  -- transacoes que compartilham este id.
  paga_em          timestamptz,
  transferencia_id uuid,

  criado_em        timestamptz not null default now(),

  constraint fatura_de_cartao_vencimento_apos_fechamento
    check (vencimento > fechamento),

  --  A DIRECAO FRACA, NUNCA A BI-IMPLICACAO -- mesma doutrina de
  -- `conciliacoes_fechamento_coerente` (BLOCO 4) e de
  -- `faturas_cancelamento_coerente` (0060:172-173): a transferencia so existe
  -- se houve pagamento. A metade inversa (pago sem transferencia) NAO e de
  -- constraint -- ela se resolve pela PORTA, em `pagar_fatura_de_cartao` (T10).
  constraint fatura_de_cartao_pagamento_coerente
    check (paga_em is not null or transferencia_id is null),

  constraint fk_fatura_de_cartao_conta
    foreign key (espaco_id, conta_id) references public.contas (espaco_id, id)
    on delete restrict
);

comment on table public.fatura_de_cartao is
  'Fatura do cartao de credito (12.5). NAO confundir com `public.faturas` (0060), que e o documento de venda ao cliente -- o nome e diferente de proposito. Regime de COMPETENCIA: a compra entra no ciclo da DATA DA TRANSACAO. SELADA: escrita so por `gerar_fatura_de_cartao` e, na T10, `pagar_fatura_de_cartao`.';

--  UM CICLO, UMA FATURA. Sem isto, gerar duas vezes o mesmo mes criaria duas
-- faturas e a tela mostraria a divida em dobro.
create unique index uq_fatura_de_cartao_ciclo
  on public.fatura_de_cartao (conta_id, fechamento);
create index idx_fatura_de_cartao_espaco_venc
  on public.fatura_de_cartao (espaco_id, vencimento);

--  RLS -- o `select` do `alter default privileges` da 0016 sobreviveu ao revoke
-- da 0055 (que tirou so insert/update/delete); sem esta linha, a fatura do
-- cartao de cada empresa nasce legivel por QUALQUER authenticated.
alter table public.fatura_de_cartao enable row level security;

--  ESPELHA `contas` (a fatura e de uma CONTA), pelo mesmo motivo do BLOCO 4: o
-- `select` de `contas` ja e filtrado pela policy DELA (policy de tabela
-- referenciada dentro de outra policy E aplicada -- 0060:619), entao as duas
-- regras ficam num lugar so.
create policy fatura_de_cartao_select on public.fatura_de_cartao
  for select to authenticated
  using (
    exists (
      select 1 from public.contas c
       where c.id = fatura_de_cartao.conta_id
    )
  );

--  SELAGEM: grant fino DEPOIS do martelo, sempre.
revoke insert, update, delete on public.fatura_de_cartao from authenticated;

--  A PORTA DE ESCRITA. Idempotente por ciclo: rodar de novo ATUALIZA o total
-- da fatura ainda nao paga, nunca cria uma segunda.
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

comment on function public.gerar_fatura_de_cartao(uuid, date) is
  'Gera (ou ATUALIZA) a fatura do ULTIMO CICLO FECHADO em relacao a `p_referencia` (12.5) -- a janela `(fechamento anterior, fechamento]`, que para toda data POSTERIOR ao dia de fechamento do mes NAO contem `p_referencia`: com fechamento no dia 20, `p_referencia = 25/09` gera a fatura que fechou em 20/09, que e a que o usuario vai PAGAR, e nao o ciclo aberto onde caem as compras de hoje. O `espaco_id` sai DA CONTA, nunca de parametro. Recusa espaco pessoal. Exige o verbo `lancar`. Idempotente por ciclo: rodar de novo recalcula o total da fatura ainda NAO PAGA e devolve sempre o mesmo id. NAO paga a fatura -- pagar e uma transferencia, e mora em `pagar_fatura_de_cartao` (T10).';

revoke all on function public.gerar_fatura_de_cartao(uuid, date) from public, anon;
grant execute on function public.gerar_fatura_de_cartao(uuid, date) to authenticated;

--  BLOCO 8 -- TRANSFERENCIA ENTRE CONTAS (12.5)
--
--  POR QUE ELA EXISTE: hoje transferencia NAO existe, e por isso pagar a
-- fatura do cartao vira dois lancamentos soltos que se anulam -- dois numeros
-- que ninguem amarra, que a DRE conta como receita E como despesa, e que
-- somem do extrato de uma das contas se alguem apagar so um deles.
--
-- CUIDADO A COLUNA `transacoes.transferencia_id` E O INDICE DELA NASCEM NO BLOCO 0
-- DA 0067 (`0067:23`), que JA ESTA EM PRODUCAO -- nao aqui. O motivo e de ordem
-- de execucao: `gerar_fatura_de_cartao` (BLOCO 7) le a coluna, e o teste dela
-- roda antes desta funcao existir. Reescrever a coluna seria inofensivo (tem
-- `if not exists`), mas o `create index` duplicado da 42P07 e ABORTA a migration
-- inteira. Este bloco comeca na funcao.
--
--  E TRANSFERENCIA NAO E RECEITA NEM DESPESA. O recorte que tira as duas pernas
-- da DRE, do fluxo de caixa e da apuracao e o do CLIENTE, num lugar so
-- (`app/src/lib/filtroTransacoes.ts`), e ele e LIGADO POR OMISSAO: quem esquecer
-- de pensar no assunto ganha a protecao. O saldo POR CONTA, ao contrario,
-- INCLUI as duas pernas -- o dinheiro andou de verdade entre as duas contas, e
-- escondelas faria os dois saldos mentirem.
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

comment on function public.transferir_entre_contas(uuid, uuid, numeric, date, text) is
  'Move dinheiro entre duas contas do MESMO espaco criando duas pernas amarradas por `transacoes.transferencia_id` (12.5). As duas NASCEM juntas (mesma funcao, mesma transacao) e MORREM juntas (gatilho `tg_transferencia_morre_em_par`), e nascem efetivadas. O espaco sai DAS CONTAS, nunca de parametro. Recusa espaco pessoal nesta fase. Exige o verbo `lancar`. A DRE, o fluxo de caixa e a apuracao EXCLUEM as duas pernas pelo discriminador -- transferencia nao e receita nem despesa; o saldo POR CONTA as INCLUI, porque o dinheiro andou de verdade.';

-- ATENCAO A ASSINATURA TEM DE BATER EXATAMENTE com a do `create function` acima:
-- lista de tipos errada NAO e no-op silencioso -- `revoke`/`grant` erram com
-- 42883 e ABORTAM a migration inteira (medido na 0067).
revoke all on function public.transferir_entre_contas(uuid, uuid, numeric, date, text) from public, anon;
grant execute on function public.transferir_entre_contas(uuid, uuid, numeric, date, text) to authenticated;

--  AS DUAS PERNAS MORREM JUNTAS -- E ATE AQUI ISSO SO VALIA NO INSERT.
--
--  O QUE FALTAVA: a RPC nasce as duas na mesma transacao, mas apagar UMA
-- continuava permitido: `transacoes_delete` -- a VIVA e a de `0032:407-417`,
-- que substituiu a da 0024 e alem disso exige o verbo `apagar_lancamento` --
-- libera quem e dono do espaco ou autor da linha, e nada amarrava o par. A perna orfa e o PIOR dos
-- dois mundos: ela carrega `transferencia_id`, entao continua ESCONDIDA da DRE
-- pelo recorte, e continua SOMANDO no saldo da conta. O dinheiro anda num lado
-- so, e nenhuma tela mostra por que.
--
--  POR QUE GATILHO E NAO CONSTRAINT: nao existe constraint que diga "estas duas
-- linhas somem juntas". `on delete cascade` amarra tabelas, nao duas linhas da
-- MESMA tabela sem uma linha-pai -- e tabela `transferencias` nao existe de
-- proposito (a transferencia E o par, ver 0067:23).
--
--  `after delete`, E NUNCA `before` -- ISTO FOI MEDIDO, com o `before` no ar.
-- Num `before`, a irma e apagada por um comando SPI PROPRIO; quando o comando
-- EXTERNO alcanca essa mesma irma (apagar as duas pernas de uma vez, apagar o
-- espaco em cascade, limpar as transacoes de um espaco), o `cmax` dela ja e de
-- outro command id e o Postgres levanta 27000 --
-- "tuple to be updated was already modified by an operation triggered by the
-- current command" --, com o hint literal "Consider using an AFTER trigger
-- instead of a BEFORE trigger to propagate changes to other rows".
--  O QUE ISSO QUEBRAVA, e nao era hipotetico: o contorno documentado para
-- apagar um espaco (`app/tests/migration-0050.spec.ts`, que desabilita dois
-- gatilhos dentro da transacao e NAO conhece este) e a futura porta de estorno
-- da transferencia, que e literalmente `delete ... where transferencia_id = $1`.
--  No `after` a linha ja saiu quando o gatilho roda: apagar a irma ou e no-op
-- (o comando externo ja a levou) ou funciona.
--
-- ATENCAO RECURSAO: apagar a irma dispara este mesmo gatilho na irma, que
-- tentaria apagar a primeira. A trava e um marcador de transacao
-- (`set_config(..., true)`, o mesmo idioma de `contratos.motor`).
--  E AQUI VAI A MEDICAO HONESTA, nos DOIS desenhos, porque ela mudou com a
-- troca para `after`:
--   * com `before`, a trava era o que impedia o circulo -- sem ela, MEDIDO,
--     `ERRORDATA_STACK_SIZE exceeded`, porque a primeira linha ainda estava
--     viva quando a segunda passada a procurava;
--   * com `after`, a linha JA SAIU, entao a segunda passada nao acha nada e o
--     circulo fecha sozinho -- MEDIDO tambem: removendo a trava, os quatro
--     testes de delete continuam VERDES.
--  Ela fica assim mesmo, como CINTO SOBRE SUSPENSORIO (a mesma figura do
-- `revoke` de `titulo_baixas`): custa um `if`, evita um comando redundante por
-- perna, e e a unica coisa entre o par e o estouro de pilha se alguem um dia
-- devolver o gatilho para `before`. O que ela NAO e, e este comentario nao
-- finge que seja: a peca que faz o delete funcionar hoje.
--  `pg_trigger_depth()` foi DESCARTADO como trava: acao de FK tambem e gatilho,
-- entao o cascade de `contas -> transacoes` ja entra com profundidade maior que
-- 1 e o par ficaria sem limpeza justamente no caminho que mais apaga linha.
create or replace function public.tg_transferencia_morre_em_par()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  -- 0068 -- apaga a perna irma quando uma das duas e apagada
  if old.transferencia_id is null then
    return old;
  end if;
  if coalesce(current_setting('transferencia.apagando', true), '')
       = old.transferencia_id::text then
    return old;
  end if;

  perform set_config('transferencia.apagando', old.transferencia_id::text, true);
  delete from public.transacoes t
   where t.transferencia_id = old.transferencia_id
     and t.id <> old.id;
  perform set_config('transferencia.apagando', '', true);

  return old;
end;
$fn$;

comment on function public.tg_transferencia_morre_em_par() is
  'Gatilho de `transacoes` (12.5): apagar UMA perna de transferencia apaga a IRMA. Sem ele a perna orfa fica escondida da DRE (carrega `transferencia_id`) e somando no saldo da conta ao mesmo tempo. E `AFTER delete`, nunca BEFORE: no BEFORE, um comando externo que alcance as duas pernas (apagar o espaco em cascade, apagar a transferencia inteira) morre com 27000. `security definer` de proposito: o par e invariante, nao pode depender de a policy alcancar as duas linhas.';

--  `drop ... if exists` porque `transacoes` e tabela ANTIGA e este gatilho e
-- novo: reaplicar a migration do zero num banco que ja a rodou daria 42710.
drop trigger if exists tg_transferencia_morre_em_par on public.transacoes;
create trigger tg_transferencia_morre_em_par
  after delete on public.transacoes
  for each row execute function public.tg_transferencia_morre_em_par();

--  PAGAR A FATURA E UMA TRANSFERENCIA (spec 10/12), nunca dois lancamentos
-- soltos. Vive AQUI, e nao no BLOCO 7, porque depende de
-- `transferir_entre_contas` -- e `fatura_de_cartao` e SELADA, entao sem esta
-- funcao a fatura nasceria impagavel: exatamente o defeito do verbo que "ficou
-- inalcancavel por OMISSAO e virou lei".
--  A DIRECAO DO DINHEIRO: SAI da conta de origem (o banco) e ENTRA na conta do
-- CARTAO -- e a entrada no cartao que abate a divida, porque o saldo do cartao
-- na tela e a soma das transacoes dele. E o par nao volta na fatura seguinte
-- porque `gerar_fatura_de_cartao` (BLOCO 7) recorta `transferencia_id is null`.
create or replace function public.pagar_fatura_de_cartao(
  p_fatura       uuid,
  p_conta_origem uuid,
  p_data         date
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_conta        uuid;
  v_total        numeric;
  v_paga         timestamptz;
  v_tipo_origem  public.tipo_conta;
  v_r            jsonb;
begin
  -- 0068 -- paga a fatura do cartao como transferencia
  if p_fatura is null or p_conta_origem is null or p_data is null then
    raise exception 'pagamento exige fatura, conta de origem e data' using errcode = '22023';
  end if;

  --  A TRAVA NAO E HIGIENE, e a licao que `fechar_conciliacao` (BLOCO 6) ja
  -- pagou nesta fase: sem ela, dois pagadores simultaneos passam OS DOIS pela
  -- guarda `v_paga is not null` -- e a empresa paga a mesma fatura duas vezes,
  -- com um dos dois pares de pernas orfao, apontado por ninguem.
  select f.conta_id, f.total, f.paga_em
    into v_conta, v_total, v_paga
    from public.fatura_de_cartao f
   where f.id = p_fatura
     for update;
  if v_conta is null then
    raise exception 'fatura de cartao inexistente' using errcode = '22023';
  end if;
  if v_paga is not null then
    raise exception 'esta fatura ja foi paga' using errcode = '55000';
  end if;
  if v_total <= 0 then
    raise exception 'fatura sem valor a pagar' using errcode = '22023';
  end if;

  --  CARTAO NAO PAGA CARTAO, e esta guarda vale DINHEIRO, nao estilo.
  -- `origem = destino` (que `transferir_entre_contas` ja barra) NAO cobre isto:
  -- pagar a fatura do cartao A com o cartao B poe a perna de SAIDA dentro do
  -- cartao B, e `gerar_fatura_de_cartao` (BLOCO 7) recorta
  -- `and t.transferencia_id is null` -- entao essa saida NUNCA entra em fatura
  -- nenhuma do B e mesmo assim pesa no saldo dele: divida que some do extrato e
  -- nao some da conta. E a premissa que faz aquele recorte ser correto -- a
  -- unica transferencia que toca um cartao e a ENTRADA do proprio pagamento.
  --  E o dominio concorda com a rede: pagar fatura com outro cartao e
  -- rotativo/portabilidade, produto que esta fase nao tem.
  --  NULO AQUI NAO E FAIL-OPEN, e a razao e explicita: conta inexistente deixa
  -- `v_tipo_origem` nulo, a comparacao devolve NULL, o `if` nao entra -- e quem
  -- levanta e a guarda `conta inexistente` de `transferir_entre_contas`, logo
  -- abaixo, com a mensagem de dominio dela. O teste prova as DUAS saidas.
  select c.tipo into v_tipo_origem from public.contas c where c.id = p_conta_origem;
  if v_tipo_origem = 'cartao' then
    raise exception 'a fatura de um cartao nao e paga com outro cartao'
      using errcode = '22023';
  end if;

  --  A ALCADA, a coerencia de espaco e a recusa do pessoal sao cobradas DENTRO
  -- de `transferir_entre_contas` -- uma checagem so, num lugar so. Pagar com
  -- conta de OUTRA empresa morre la, com a mensagem de dominio de la.
  v_r := public.transferir_entre_contas(p_conta_origem, v_conta, v_total, p_data,
                                        'Pagamento da fatura do cartao');

  --  O `update` so acontece se a transferencia passou: a excecao dela aborta
  -- esta funcao junto, e a fatura nunca fica carimbada sem par.
  update public.fatura_de_cartao f
     set paga_em          = now(),
         transferencia_id = (v_r ->> 'transferencia_id')::uuid
   where f.id = p_fatura;

  return v_r;
end;
$fn$;

comment on function public.pagar_fatura_de_cartao(uuid, uuid, date) is
  'Paga a fatura do cartao COMO TRANSFERENCIA (12.5): uma saida na conta de origem e uma entrada na conta do cartao, amarradas, e o carimbo `paga_em` + `transferencia_id` na fatura. Trava a linha (`for update`) porque dois pagadores simultaneos pagariam a mesma fatura duas vezes. Alcada, coerencia de espaco e recusa de espaco pessoal vem de `transferir_entre_contas`. Fatura ja paga levanta 55000; fatura zerada, 22023.';

revoke all on function public.pagar_fatura_de_cartao(uuid, uuid, date) from public, anon;
grant execute on function public.pagar_fatura_de_cartao(uuid, uuid, date) to authenticated;

--  BLOCO 8A -- FORNECEDORES, A CONTRAPARTE DE 12.3
--
--  POSICAO NO ARQUIVO, E ELA E OBRIGATORIA: este bloco acrescenta uma COLUNA a
-- `public.transacoes`, e o bloco seguinte (o ultimo do arquivo) DERIVA de
-- `pg_attribute` a lista de colunas que `authenticated` pode escrever. Escrito
-- DEPOIS dele, `fornecedor_id` ficaria fora da derivacao e nasceria so-leitura
-- para o cliente. A assercao de paridade daquele bloco e quem pega isso: ela
-- ABORTA a migration se alguma coluna de `transacoes` ficar sem privilegio.
-- Bloco novo que toque `transacoes` entra AQUI, acima.
--
-- CUIDADO TABELA NOVA, e NAO uma generalizacao de `public.clientes` (0052:69).
-- Cliente tem funil (`oportunidades`), proposta e contrato; fornecedor nao tem
-- nada disso. Fundir os dois carregaria o cadastro de VENDAS para dentro do
-- contas a pagar e, na direcao inversa, faria todo fornecedor aparecer na
-- carteira de clientes do Comercial.
--
--  A pagar e a receber seguem usando o MESMO modelo de titulo e de baixa --
-- `agregacao.ts` ja os separa pelo `tipo` da mesma linha. O que difere e so a
-- contraparte, e e so isso que nasce aqui.
--
--  SEM `atualizado_em`: o gatilho `set_atualizado_em` e aplicado por uma LISTA
-- FIXA de tabelas (schema.sql:449) que nao inclui tabelas novas -- uma coluna
-- `atualizado_em` sem gatilho e uma coluna que MENTE. Mesma escolha de
-- `clientes` (0052), `setores`/`cargos` (0030) e `projetos` (0051).
create table public.fornecedores (
  id          uuid        primary key default gen_random_uuid(),
  espaco_id   uuid        not null references public.espacos (id) on delete cascade,
  nome        text        not null,
  documento   text,
  email       text,
  telefone    text,
  observacoes text,

  --  FORNECEDOR INATIVO SOME DO SELETOR, E O HISTORICO FICA. E o que substitui
  -- o `delete` no dia a dia: apagar um fornecedor com anos de titulo em cima e
  -- perder a contraparte de cada despesa dele. `not null default true` para que
  -- todo insert do formulario (que nao manda o campo) nasca ativo.
  ativo       boolean     not null default true,

  criado_em   timestamptz not null default now(),
  constraint fornecedores_nome_nao_vazio check (length(btrim(nome)) > 0)
);

comment on table public.fornecedores is
  'Cadastro de fornecedores (setor 12, microprocesso 12.3). Contraparte do titulo a PAGAR, espelho de `public.clientes` (0052) -- e NAO uma generalizacao dela: cliente tem funil, proposta e contrato; fornecedor nao tem nenhum dos tres.';

--  NAO e unico, pelo mesmo motivo de `clientes` (0052:85-89): duas empresas com
-- o mesmo nome coexistem no mundo real, e um unique transformaria um fato num
-- erro sem conserto pelo produto. A colisao vira AVISO na UI, nunca bloqueio.
-- `lower(nome)` porque quem consulta este indice e a busca da tela.
create index idx_fornecedores_nome_por_espaco
  on public.fornecedores (espaco_id, lower(nome));

--  ALVO REAL da FK composta la embaixo -- nao especulativo. Precedente
-- literal: `uq_clientes_espaco_id` (0052:96), que e o alvo de
-- `oportunidades (espaco_id, cliente_id) references clientes (espaco_id, id)`.
-- Indice unico sem FK que o use e decoracao; este tem a sua.
create unique index uq_fornecedores_espaco_id
  on public.fornecedores (espaco_id, id);

alter table public.fornecedores enable row level security;

--  ESPELHA `clientes` (0052:219-240): a barreira e o espaco, sem recorte de
-- setor -- cadastro nao tem setor.
create policy fornecedores_select on public.fornecedores
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));

--  QUEM CADASTRA E QUEM LANCA, nao so o dono: o fornecedor aparece no ato de
-- registrar a despesa, e quem opera o contas a pagar tem `lancar`. Exigir o
-- dono faria o operador parar no meio do lancamento para pedir um cadastro --
-- e o `delete` abaixo continua so do dono, que e onde o estrago mora.
create policy fornecedores_insert on public.fornecedores
  for insert to authenticated
  with check (espaco_id in (select public.espacos_onde_posso('lancar'::public.permissao_cargo)));

--  USING e WITH CHECK explicitos: o Postgres ja aplicaria o USING a linha nova
-- se o WITH CHECK fosse omitido -- escrever os dois e BLINDAGEM para quando o
-- USING mudar, nao conserto. Ver o CLAUDE.md.
create policy fornecedores_update on public.fornecedores
  for update to authenticated
  using      (espaco_id in (select public.espacos_onde_posso('lancar'::public.permissao_cargo)))
  with check (espaco_id in (select public.espacos_onde_posso('lancar'::public.permissao_cargo)));

create policy fornecedores_delete on public.fornecedores
  for delete to authenticated
  using (espaco_id in (select public.espacos_meus_como_dono()));

-- ATENCAO O GRANT. SEM ESTA LINHA A TABELA NASCE COM QUATRO POLICIES E NENHUMA
-- PORTA, e as policies nunca sao alcancadas: o Postgres recusa por privilegio
-- ANTES de olhar policy, e toda gravacao morre com 42501.
--
--  O QUE ESTA ARMADO, medido: `0016:95-96` deixou
-- `alter default privileges ... grant select, insert, update, delete ... to
-- authenticated`, e `0055_vendas_fase2.sql:98-99` revogou dali
-- `insert, update, delete` -- entao tabela nova nasce LEGIVEL e NAO ESCREVIVEL.
-- A `0055:98-103` e explicita: "toda migration futura que criar tabela
-- destinada a escrita pelo cliente TEM DE DECLARAR `grant select, insert,
-- update, delete ... to authenticated`". A irma `clientes` faz exatamente isso
-- em `0052:269`.
--
-- CUIDADO GRANT FINO DEPOIS DO MARTELO, e aqui o "martelo" e o revoke da 0055 que
-- ja aconteceu: este grant vem DEPOIS das policies de proposito, para que
-- ninguem o mova para antes de um revoke futuro e o perca em silencio.
grant select, insert, update, delete on public.fornecedores to authenticated;

--  ATENCAO -- O `revoke ... from anon` E PARTE DO MOLDE, nao sobra. A irma
-- direta desta tabela, `public.clientes`, faz os DOIS (`0052_comercial.sql:269`
-- e `:271`): concede a `authenticated` e REVOGA de `anon`. Este e o MOLDE
-- COMPLETO de tabela nao selada neste projeto, nao so o grant.
--  E O QUE ELE VALE HOJE, MEDIDO (sonda de 17/09, aplicando a 0068 sem esta
-- linha): `anon` ja nasce SEM select e SEM insert, porque `0016:93` e
-- `0055:102-103` revogaram tudo dele no `alter default privileges`. Ou seja:
-- HOJE a linha e redundante, e nenhum teste consegue prova-la quebrando-a.
-- Ela fica assim mesmo, por duas razoes que nao sao estilo: (a) ela e o molde
-- que a irma segue, e molde meio aplicado e o que faz a proxima tabela nascer
-- torta; (b) ela nao depende do default que estiver armado na HORA do `create
-- table`. `alter default privileges` NUNCA age sobre tabela que ja existe --
-- mexer nele depois desta migration nao abre `fornecedores`, com ou sem esta
-- linha. Onde ela faz diferenca e num banco RECONSTRUIDO em que o default de
-- `anon` chegue diferente ao `create table` acima (ordem de migrations
-- alterada, 0016/0055 ausentes ou editadas): ai a tabela nasceria aberta e
-- esta linha a fecha.
--  NAO escreva teste dizendo que ele prova esta linha: provaria o default.
revoke all on public.fornecedores from anon;

-- CUIDADO ESTA TABELA NAO E SELADA, e a decisao e consciente: o servico do
-- cliente (`lib/services/fornecedores.ts`) e um CRUD, sem RPC no contrato.
-- Selar sem porta faria o cadastro nascer impossivel de criar -- o mesmo
-- defeito do verbo que ficou inalcancavel por OMISSAO. Por isso a assercao das
-- tabelas seladas desta onda lista so `titulo_baixas`, `conciliacoes` e
-- `fatura_de_cartao`, e `fornecedores` esta deliberadamente fora dela.
--  CONSEQUENCIA PARA O TESTE: aqui o RLS FILTRA -- escrita alheia da ZERO
-- LINHAS e sucesso, nunca 42501.

--  A CONTRAPARTE NA TRANSACAO. Nulavel: todo titulo que ja existe continua
-- valido, e o app Pessoal nunca preenche este campo.
alter table public.transacoes
  add column if not exists fornecedor_id uuid;

comment on column public.transacoes.fornecedor_id is
  'Fornecedor da despesa (12.3). Nulo e o estado normal: a maior parte dos lancamentos nao tem contraparte cadastrada, e o app Pessoal nunca preenche este campo. A FK e COMPOSTA por espaco (`uq_fornecedores_espaco_id`): um titulo de uma empresa nao aponta para o fornecedor de outra.';

create index idx_transacoes_fornecedor
  on public.transacoes (fornecedor_id)
  where fornecedor_id is not null;

--  A FK E COMPOSTA POR ESPACO, e ela e POSSIVEL aqui -- o aviso da 0054 e sobre
-- o caso INVERSO. O que da 42830 e a composta que aponta PARA `transacoes`
-- (exigiria indice unico novo nela, proibido desde `0054:22-35`). Aqui
-- `transacoes` e quem REFERENCIA, e o alvo e `uq_fornecedores_espaco_id`,
-- criado acima. Precedente literal na PROPRIA tabela:
-- `transacoes_categoria_fkey` (schema.sql:233-234), que e composta por espaco
-- E usa a forma com lista de colunas abaixo.
--
-- CUIDADO `match simple` (o default) e o que faz o caso comum funcionar: com
-- `fornecedor_id` nulo a constraint e satisfeita sem consultar nada, e a
-- maioria esmagadora dos lancamentos e assim.
--
-- ATENCAO `on delete set null (fornecedor_id)` -- COM A LISTA DE COLUNAS. Sem ela o
-- Postgres tentaria anular TAMBEM `espaco_id`, que e `not null`, e apagar um
-- fornecedor viraria 23502 na cara de quem apagou. A forma com lista existe
-- desde o PG 15; producao e 17.6 e o PGlite e 18.3 -- medido nos dois.
--  E o efeito e o certo de dominio: apagar um fornecedor nao pode apagar nem
-- travar o historico de despesa dele -- o titulo continua sendo um titulo. E a
-- mesma escolha de `transacoes_categoria_fkey` (schema.sql:233-234).
alter table public.transacoes
  add constraint transacoes_fornecedor_fkey
  foreign key (espaco_id, fornecedor_id)
  references public.fornecedores (espaco_id, id)
  on delete set null (fornecedor_id);

--  BLOCO 8B -- AS TRES AGREGACOES (6.7 da spec)
--
--  POSICAO NO ARQUIVO: ACIMA do bloco do grant fino de colunas de
-- `transacoes`, e nao so acima do `commit;`. Este bloco nao cria coluna, mas a
-- regra do fim do arquivo vale para todo bloco que toque `public.transacoes`.
--
--  POR QUE ELAS EXISTEM: hoje `ContasPage.tsx` le TODAS as transacoes do
-- espaco e soma no cliente. O teto de 1.000 linhas do PostgREST e MEDIDO e
-- REAL (`max_rows: 1000`), e `.limit(N)` NAO vence o `db-max-rows` -- o
-- servidor aplica o menor dos dois. Numa empresa com historico, a tela soma as
-- primeiras mil linhas e mostra o numero errado SEM ERRO NENHUM. Estas tres
-- devolvem DEZENAS de linhas em vez de milhares.
--
-- ATENCAO AS TRES COPIAM O PREDICADO DA POLICY DE `select` DE `transacoes`
-- (0032:289-295), LITERAL, AS QUATRO PERNAS. Funcao `security definer` roda
-- como dona da tabela e NAO passa por RLS: sem o predicado, ela devolve o que
-- a policy esconderia -- soma de dado de outro setor, de outra empresa. A
-- perna `setor_id is null and espaco_id in espacos_sem_setor()` e a que mais
-- importa: sem ela a agregacao ESCONDE o que a policy mostra (espaco que ainda
-- nao criou setor); escrita frouxa, ela VAZA o lancamento sem setor do dono.
-- ATENCAO `posso_no_setor` (0060:594) NAO serve aqui: ela responde VERDADEIRO
-- para setor nulo DE PROPOSITO ("item sem setor nao e item de OUTRO setor").
-- Como PORTA de permissao isso esta certo; dentro de uma SOMA, vaza toda linha
-- sem setor do espaco. A assercao M-G barra a chamada -- e ela casa o texto
-- INTEIRO da funcao, comentario incluso, entao o nome dela NAO aparece em
-- nenhum corpo abaixo, nem em comentario.
--
--  `saldo_do_titulo` (0067) e INVOKER de proposito. Chamada DE DENTRO de uma
-- `definer`, ela roda como dona e enxerga tudo -- o recorte e o predicado
-- copiado AQUI, nunca confiado a ela.
--
--  A DATA DE HOJE e `hoje_no_espaco(p_espaco)` (0064:313), o fuso do
-- calendario do espaco; nunca a data corrente da SESSAO, que em producao e
-- UTC e vira o dia as 21h de Brasilia. `hoje_no_espaco` e revogada de
-- `authenticated`, mas estas funcoes sao `definer` e a alcancam.
--
--  DOUTRINA DO NULO: parametro nulo e 22023, perna `is null` EXPLICITA e
-- PRIMEIRO. Por isso as tres sao plpgsql e nao `language sql` -- `sql` nao
-- levanta, e nulo viraria VAZIO silencioso, indistinguivel de "nao ha nada".
-- As tres nao tem porta de permissao propria: quem nao e membro do espaco
-- recebe vazio (ou semanas zeradas), porque o predicado copiado recorta tudo.
--  Em plpgsql as colunas de `returns table` viram VARIAVEIS; por isso toda
-- coluna nos corpos abaixo vai QUALIFICADA pelo alias da tabela.

--  BLOCO 1 DA TELA -- saldo por conta e consolidado.
--
-- CUIDADO ESTA E A UNICA DAS TRES QUE **NAO** RECORTA TRANSFERENCIA, e o motivo e
-- de dominio: uma transferencia MOVE dinheiro entre duas contas de verdade.
-- Recorta-la aqui faria os dois saldos mentirem. A DRE e a projecao recortam
-- porque la a pergunta e "quanto a empresa ganhou/gastou", e transferencia nao
-- e nem uma coisa nem outra. (O efetivado vem de `saldo_efetivado_da_conta`,
-- BLOCO 6, que ja inclui as duas pernas; e a parcela pendente tambem nao
-- recorta, pelo mesmo motivo -- as pernas nascem efetivadas, entao na pratica
-- nao ha perna pendente para somar.)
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
begin
  -- 0068 -- posicao de caixa por conta
  if p_espaco is null then
    raise exception 'posicao_de_caixa exige o espaco' using errcode = '22023';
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

comment on function public.posicao_de_caixa(uuid) is
  'Saldo efetivado e projetado de cada conta do espaco (bloco 1 da tela de Contas). INCLUI transferencia de proposito -- ela move dinheiro entre contas de verdade. Projetado = efetivado + SALDO dos titulos pendentes da conta. `entra_no_total` e `contas.incluir_no_saldo_geral`. Security definer que copia o predicado de `transacoes_select`. Espaco nulo: 22023.';

-- ATENCAO A ASSINATURA TEM DE BATER EXATAMENTE com a do `create function`: tipo
-- errado aqui da 42883 e ABORTA a migration inteira.
revoke all on function public.posicao_de_caixa(uuid) from public, anon;
grant execute on function public.posicao_de_caixa(uuid) to authenticated;

--  BLOCO 2 DA TELA -- o aging, que era a aba Pendencias.
--
-- ATENCAO AS FAIXAS SAO AS DE `app/src/lib/aging.ts` (`faixaDe`), e sao CINCO.
-- Os ids e os limites abaixo sao copia literal -- conferidos no arquivo em
-- 17/09: `dias > 5` a_vencer, `>= 0` vence_em_5, `>= -30` vencido_30,
-- `>= -60` vencido_60, senao vencido_60_mais. Uma spec anterior inventou
-- faixas diferentes e custou uma auditoria. `dias` e o mesmo de
-- `diasAteVencer`: vencimento menos hoje, em dias inteiros.
--
--  `p_tipo public.tipo_transacao` e o que faz a PAGAR (12.3) e a RECEBER (12.1)
-- usarem o mesmo motor.
--
-- ATENCAO O RECORTE DE TRANSFERENCIA VALE AQUI: perna de transferencia nao e
-- titulo a pagar nem a receber. (As pernas nascem efetivadas, entao o recorte
-- e cinto e suspensorio -- mas e o discriminador, e nao o acaso de
-- `efetivada`, que tem de decidir.)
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
begin
  -- 0068 -- titulos pendentes por faixa de vencimento (12.1 e 12.3)
  if p_espaco is null or p_tipo is null then
    raise exception 'titulos_por_faixa exige o espaco e o tipo' using errcode = '22023';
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

comment on function public.titulos_por_faixa(uuid, public.tipo_transacao) is
  'Titulos pendentes agrupados nas CINCO faixas de app/src/lib/aging.ts (a_vencer > 5 dias, vence_em_5 de 0 a 5, vencido_30 de -1 a -30, vencido_60 de -31 a -60, vencido_60_mais abaixo), somando o SALDO e nunca o valor de face. `p_tipo` e o que faz a pagar (12.3) e a receber (12.1) usarem o mesmo motor. Exclui perna de transferencia. Faixa vazia e omitida. Security definer que copia o predicado de `transacoes_select`. Parametro nulo: 22023.';

revoke all on function public.titulos_por_faixa(uuid, public.tipo_transacao) from public, anon;
grant execute on function public.titulos_por_faixa(uuid, public.tipo_transacao) to authenticated;

--  BLOCO 5 DA TELA -- as 13 semanas.
--
--  A PERGUNTA DESTA FUNCAO e "quanto dinheiro vai haver no CAIXA da empresa,
-- semana a semana". Ela parte do que existe HOJE e soma o que ainda vai andar.
-- Por isso ela tem QUATRO fontes de fluxo, e nao uma (Rodada 1 da T12):
--
--   (1) titulo PENDENTE, pelo SALDO, na semana do vencimento (`data`);
--   (2) lancamento EFETIVADO com data FUTURA, pelo valor, na semana da data --
--       ele ja esta fora do caixa de hoje (que corta em hoje) e sumiria;
--   (3) baixa com `data_baixa` FUTURA, pelo que MOVE dinheiro (principal +
--       juros + multa, como `saldo_efetivado_da_conta`), na semana da baixa --
--       ela ja saiu do `saldo_do_titulo` do pendente E esta fora do caixa de
--       hoje, entao sem esta perna o dinheiro sumia dos dois lados;
--   (4) COMPRA DE CARTAO, na semana do VENCIMENTO DA FATURA a que ela pertence,
--       enquanto essa fatura nao estiver paga -- efetivada ou nao. E assim que o
--       fluxo de caixa de mercado trata cartao: a compra nao tira dinheiro do
--       banco no dia da compra, a FATURA tira, no vencimento.
--
-- ATENCAO O CONJUNTO DE CONTAS E UM SO, para o caixa inicial E para o fluxo
-- (`contas_caixa`): conta nao arquivada, com `incluir_no_saldo_geral`, que NAO
-- e cartao. Titulo de conta fora do total (Reserva) NAO entra no fluxo -- se
-- entrasse, o caixa inicial ignoraria o saldo dela e o fluxo contaria o
-- movimento dela, e o acumulado deixaria de ser o saldo de conta nenhuma.
--  O CARTAO FICA FORA DO CONJUNTO DE PROPOSITO, mesmo com
-- `incluir_no_saldo_geral` ligado: o saldo de um cartao e DIVIDA, nao caixa, e
-- ele entra no fluxo SO pela perna (4). Pondo o cartao no caixa inicial E a
-- fatura no fluxo, a mesma compra seria descontada duas vezes.
--
-- ATENCAO O RECORTE DE TRANSFERENCIA: transferencia DENTRO do conjunto nao e
-- entrada nem saida de caixa -- as duas pernas se anulam, e contadas elas
-- inflariam OS DOIS lados de cada semana. Por isso (1) e (4) recortam
-- `transferencia_id is null`. A excecao e a perna (2): uma transferencia
-- efetivada com data FUTURA cuja OUTRA perna esta FORA do conjunto (do Banco
-- para a Reserva, ou o pagamento da fatura do Banco para o cartao) tira
-- dinheiro do caixa de verdade, e sem ela o acumulado nao fecharia com o
-- saldo real. A de data passada ja esta no caixa de hoje.
--
-- ATENCAO A PERNA DO CARTAO SOMA COMPRAS, NUNCA `fatura_de_cartao.total`. A
-- policy da fatura (`fatura_de_cartao_select`) libera a LINHA INTEIRA a
-- qualquer membro do espaco, e o total dela soma compras de TODOS os setores:
-- somar o total vazaria a compra de setor alheio para o funcionario de escopo
-- setor. A soma e de COMPRAS, filtradas pelas mesmas quatro pernas. A tabela da
-- fatura so e lida para saber SE o ciclo ja foi pago.
--  O CICLO DA COMPRA e o de `gerar_fatura_de_cartao` (BLOCO 7): janela
-- `(fechamento anterior, fechamento]`, e vencimento no dia `dia_vencimento`
-- do mes do fechamento, ou do seguinte quando nao cai depois dele. Cartao SEM
-- dia de fechamento/vencimento configurado nao tem como saber o vencimento: a
-- compra entra na semana da propria data, que e o que menos esconde dinheiro.
--  A COMPRA ENTRA PELO QUE AINDA ESTA EM ABERTO NELA (`saldo_do_titulo`), nunca
-- pelo valor de face (Rodada 2). `baixar_titulo` aceita titulo em conta de
-- cartao, com a baixa caindo no Banco: baixa PASSADA ja tirou o dinheiro do
-- caixa de hoje, e baixa FUTURA ja sai pela perna (3). Somar `valor` contaria o
-- mesmo dinheiro duas vezes. `saldo_do_titulo` e a mesma regua da perna (1), e
-- ele ja desconta TODA baixa, de qualquer data -- por isso ele, e nao a
-- exclusao da compra com baixa, que perderia o resto em aberto de uma baixa
-- parcial.
--  FATURA VENCIDA (ruling da Rodada 2): o ciclo MAIS RECENTE ja vencido de cada
-- cartao, se nao estiver pago, entra na semana corrente como ATRASO -- emitida
-- a fatura ou nao. Fatura em atraso continua sendo saida de caixa, e soma-la
-- evita que o caixa projetado INFLE a cada vencimento que passa. Os ciclos
-- vencidos ANTERIORES a esse ficam fora: sao o historico de cartao anterior a
-- esta fase, que na vida real foi pago fora do sistema (dois lancamentos
-- soltos), e dobra-los despejaria anos de compra ja paga nesta semana.
--  A EXCECAO (Rodada 3): toda fatura EMITIDA (`fatura_de_cartao` existe), ja
-- vencida e nao paga entra tambem, seja qual for o ciclo. Ela nasceu depois
-- desta fase -- nao e historico legado, e divida CONHECIDA em atraso. O ciclo
-- que e as duas coisas (o mais recente E emitido) conta UMA vez: as duas regras
-- sao um `or` no filtro de cada compra, nunca duas pernas somadas.
-- CUSTO CONHECIDO: quem paga o cartao com uma transferencia SOLTA para ele, sem
-- `pagar_fatura_de_cartao`, ve em DOBRO nao so este ciclo (a transferencia ja
-- saiu do caixa e o ciclo continua "nao pago"), mas tambem toda fatura EMITIDA
-- e nao paga, de qualquer ciclo, pelo mesmo motivo -- ate pagar pela fatura.
--  CARTAO ARQUIVADO CONTINUA NA PERNA (4), de proposito: arquivar a conta
-- esconde o cartao da tela, mas nao quita a divida. Compra em aberto de cartao
-- arquivado ainda vai sair do caixa no vencimento.
--
--  A SEMANA COMECA NA SEGUNDA, por aritmetica de `date` (`isodow`), e nao por
-- `date_trunc`, que converteria a data para timestamptz no fuso da SESSAO.
--
--  `p_semanas` de 1 a 104: nulo e fora da faixa sao 22023. O teto existe
-- porque `generate_series` com numero arbitrario do cliente e um vetor de
-- carga, e dois anos e mais que qualquer horizonte de fluxo de caixa.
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
begin
  -- 0068 -- fluxo de caixa projetado, semana a semana (12.5)
  if p_espaco is null or p_semanas is null then
    raise exception 'projecao_de_caixa exige o espaco e o numero de semanas' using errcode = '22023';
  end if;
  if p_semanas < 1 or p_semanas > 104 then
    raise exception 'projecao_de_caixa aceita de 1 a 104 semanas, recebeu %', p_semanas
      using errcode = '22023';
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

comment on function public.projecao_de_caixa(uuid, integer) is
  'Fluxo de caixa projetado semana a semana (12.5, bloco 5 da tela), semanas de segunda a domingo. Parte do caixa de HOJE nas contas do caixa (nao arquivadas, no total, que nao sao cartao) e soma, no MESMO conjunto de contas: o SALDO dos titulos pendentes no vencimento, o efetivado de data futura na data dele, e a baixa de data futura na data da baixa. Compra de cartao entra no VENCIMENTO da fatura do ciclo dela, enquanto a fatura nao for paga, pelo que esta EM ABERTO nela (saldo_do_titulo) -- somando as COMPRAS visiveis, nunca o total da fatura; do vencido, o ciclo mais recente entra como atraso na semana corrente, e tambem entra toda fatura EMITIDA, ja vencida e nao paga, de qualquer ciclo -- as duas regras sao um `or` so, o ciclo que e as duas coisas conta uma vez. Transferencia dentro do conjunto nao e fluxo; a de data futura que sai do conjunto e. Vencido e dobrado para a primeira semana. Security definer que copia o predicado de `transacoes_select`. Parametro nulo ou p_semanas fora de 1..104: 22023.';

revoke all on function public.projecao_de_caixa(uuid, integer) from public, anon;
grant execute on function public.projecao_de_caixa(uuid, integer) to authenticated;

--  BLOCO 8C -- A LEITURA DE SALDO POR TITULO
--
--  POR QUE UMA VIEW, E POR QUE ELA NAO PODIA FALTAR: as tres agregacoes do
-- BLOCO 8B sao BALDES -- `titulos_por_faixa` devolve (faixa, quantidade,
-- total), nao devolve linha. E `saldo_do_titulo(uuid)` NAO serve como coluna
-- computada do PostgREST: para isso a assinatura teria de ser
-- `saldo_do_titulo(transacoes)`, recebendo a LINHA. Sem esta view o cliente
-- teria de derivar saldo a partir do embed reverso `titulo_baixas(...)` --
-- o que a spec 4.2 proibe ("saldo no cliente, NUNCA") e o que cai no teto de
-- 1.000 linhas do PostgREST EM SILENCIO, porque o embed traz cada baixa como
-- uma linha a mais do mesmo orcamento e `.limit(N)` nao vence o `db-max-rows`.
--
-- ATENCAO `security_invoker = true` E O PONTO INTEIRO DESTE BLOCO. View sem ele
-- roda com os privilegios do DONO dela e NAO aplica a RLS de `transacoes` a
-- quem consulta: vira uma PORTA LATERAL que devolve titulo de OUTRA empresa --
-- sem erro, sem aviso, passando no lint, no build, na suite e na tela. E o
-- mesmo modo de falha silencioso do `select` que sobreviveu na 0016/0055, com
-- outra roupa. O mesmo mecanismo vale POR SETOR: quem tem cargo de escopo
-- setor so alcanca a linha da view se alcancar a linha em `transacoes`, porque
-- `security_invoker = true` faz a view rodar com o PRIVILEGIO de quem consulta,
-- nao do dono dela -- a RLS de `transacoes` (que ja recorta por setor) se
-- aplica por cima, sem nada escrito aqui para isso.
--
-- CUIDADO A VIEW NAO FILTRA, apesar do nome. Titulo recem-liquidado tem de continuar
-- aparecendo com `saldo = 0` enquanto a pessoa ainda olha para a lista --
-- sumir no meio da interacao e defeito de tela. Quem filtra e o chamador, e e
-- por isso que `efetivada` e `transferencia_id` estao entre as colunas: sao os
-- dois recortes que `lib/` aplica por cima (o de transferencia e o mesmo do
-- BLOCO 8).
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
    t.transferencia_id
  from public.transacoes t;

comment on view public.titulos_em_aberto is
  'Titulo com o SALDO ao lado, uma linha por titulo (12.1 e 12.3). E a fonte de saldo por titulo do cliente: `lib/` le DAQUI, nunca de `transacoes` cru, sempre que precisar mostrar quanto ainda se deve. `security_invoker = true` e obrigatorio -- sem ele a RLS de `transacoes` nao e aplicada a quem consulta e a view devolve titulo de outra empresa em silencio, inclusive por setor. NAO filtra por `efetivada` de proposito: titulo recem-liquidado continua na lista com saldo 0.';

--  GRANT FINO DEPOIS DO MARTELO, e aqui ele tambem TIRA. Uma view simples
-- sobre uma tabela e AUTO-ATUALIZAVEL nas colunas que sao referencia direta:
-- sem o revoke, `update public.titulos_em_aberto set valor = ...` escreveria
-- em `transacoes` por tabela interposta.
grant select on public.titulos_em_aberto to authenticated;

--  ATENCAO -- O GRANT ABAIXO E O QUE MANTEM ESTA VIEW VIVA, e ele NAO e
-- redundante. A view e `security_invoker`, entao quem precisa do `execute` em
-- `saldo_do_titulo` e QUEM CONSULTA, nao o dono. Hoje esse `execute` vem do
-- default implicito de `PUBLIC`: um `revoke execute ... from public` feito por
-- higiene, em qualquer fase futura, MATARIA esta view -- e com ela a fonte de
-- saldo por titulo de toda a camada cliente. Tornar o grant explicito e barato
-- e transforma uma dependencia invisivel em uma linha que se le.
grant execute on function public.saldo_do_titulo(uuid) to authenticated;
revoke insert, update, delete on public.titulos_em_aberto from authenticated;

--  A COLUNA DO PAR E DO BANCO, NAO DO CLIENTE -- e ate aqui isso era so uma
-- FRASE: `0067:25-26` ja dizia "Quem ESCREVE aqui e `transferir_entre_contas`,
-- NUNCA o cliente", e nada impunha.
--
--  O QUE A FRASE SOZINHA DEIXAVA ABERTO, MEDIDO EM CINCO PASSOS: um `membro`
-- de cargo `proprios`, com os verbos ordinarios `lancar` e `apagar_lancamento`,
-- num espaco SEM setor (o caminho padrao da 0031) -- (1) LE o
-- `transferencia_id` do dono, porque `transacoes_select` (0032:285-296) o
-- entrega; (2) tenta apagar a linha alheia e leva 0 linhas, a policy SEGURA;
-- (3) INSERE uma linha PROPRIA com aquele mesmo `transferencia_id` --
-- `transacoes_insert` (0032:304-313) nao olha a coluna e o indice (0067:28-30)
-- NAO e unique, entao um TERCEIRO membro do "par" entra; (4) apaga a PROPRIA
-- linha, que ele pode; (5) o gatilho do par leva AS DUAS DO DONO junto.
--  Cada passo tem regra que o permite, e o gatilho e quem converte "0 linhas, a
-- policy segurou" em destruicao completa de linha alheia. E a MESMA CLASSE que
-- a 0032 fechou para `criado_por` ("outro verbo consegue FABRICAR a precondicao
-- que este verbo confere").
--
--  O CONSERTO E PRIVILEGIO DE COLUNA, molde LITERAL da protecao de CPF da
-- `0021:215-218`. E a forma importa: `revoke insert (coluna)` sozinho seria
-- NO-OP contra quem tem o privilegio de TABELA -- o Postgres nao subtrai coluna
-- de um grant de tabela. Por isso e REVOGAR A TABELA e RECONCEDER a lista fina,
-- exatamente como a 0021 fez em `perfis`.
--  `transferir_entre_contas` e `security definer` e roda como o DONO da tabela,
-- entao ela continua escrevendo. O cliente nunca manda a coluna: ela esta em
-- `CamposGeradosEspaco` (`app/src/types/common.ts`), ao lado de `criado_por` e
-- `setor_id`.
--
-- ATENCAO O QUE SE FECHA AQUI E A ESCRITA, E SO ELA. `select` na coluna
-- CONTINUA CONCEDIDO, e isso e REQUISITO, nao sobra de endurecimento pela
-- metade: o recorte da DRE, do fluxo e da apuracao e
-- `.is('transferencia_id', null)` em `app/src/lib/filtroTransacoes.ts` -- ou
-- seja, o CLIENTE precisa poder FILTRAR por esta coluna. Revogar o `select`
-- dela derruba o recorte inteiro e a transferencia volta a inflar os dois lados
-- da DRE. Quem vier endurecer isto depois: nao "conserte" a leitura.
--
-- CUIDADO ESTE BLOCO E O ULTIMO DO ARQUIVO DE PROPOSITO -- grant fino vem SEMPRE
-- DEPOIS DO MARTELO. Um `grant ... on all tables ... to authenticated` (a 0016,
-- ou o bloco de grants do `schema.sql`) reaplicado DEPOIS desta migration
-- devolve o insert/update de tabela cheia e desfaz isto **sem erro nenhum** --
-- a mesma armadilha que a `0021:212-214` registrou. Reaplicou a 0016? Reaplique
-- este bloco em seguida.
--  A LISTA E DERIVADA DA TABELA, nao digitada: "todas as colunas de hoje menos
-- `transferencia_id`". Digitar a lista arriscaria divergir entre PGlite e
-- producao e apagaria em silencio uma coluna legitima do app. A assercao logo
-- abaixo e o que prova o resultado, nas duas pontas.
do $$
declare
  v_cols text;
begin
  --  A FONTE E `pg_catalog.pg_attribute`, NUNCA `information_schema.columns`, e
  -- a diferenca decide o resultado: a `information_schema` e FILTRADA POR
  -- PRIVILEGIO -- ela so mostra coluna em que o usuario corrente tem algum. Um
  -- aplicador que NAO seja o dono da tabela veria uma lista CURTA e este bloco
  -- concederia menos colunas do que deve, **sem erro nenhum**; o app entao
  -- quebraria numa coluna so (`boleto_url`, `descricao`), em producao, com a
  -- migration verde. `pg_attribute` nao filtra nada.
  select string_agg(quote_ident(a.attname), ', ' order by a.attnum)
    into v_cols
    from pg_catalog.pg_attribute a
   where a.attrelid = 'public.transacoes'::regclass
     and a.attnum > 0
     and not a.attisdropped
     and a.attname <> 'transferencia_id';

  execute 'revoke insert, update on table public.transacoes from authenticated, anon';
  execute format('grant insert (%s) on table public.transacoes to authenticated', v_cols);
  execute format('grant update (%s) on table public.transacoes to authenticated', v_cols);
end $$;

--  A ASSERCAO VIVE NA MIGRATION, e ela ABORTA. Sem isto, um `revoke` que nao
-- pegasse (a forma no-op acima) aplicaria VERDE e o buraco continuaria aberto:
-- e exatamente o modo de falha que esta fase ja pagou sete vezes.
--
--  ELA E DE PARIDADE DE CONTAGEM, e nao uma lista de colunas escolhidas a dedo,
-- porque ancora escolhida a dedo cobre lista VAZIA e NAO cobre lista
-- INCOMPLETA: com 12 das 16 colunas concedidas, e `valor`/`conta_id` entre
-- elas, a migration aplicaria verde e o app quebraria em `boleto_url` ou
-- `descricao`. A paridade compara o conjunto INTEIRO.
--
--  O QUE ELA COBRE, E SO ISSO: a lista derivada DENTRO desta migration, no
-- momento em que esta DO roda. Coluna criada DEPOIS dela -- mais abaixo neste
-- arquivo, ou numa 0069 -- ela NAO ve, por construcao: ela ja rodou. E coluna
-- nova nao herda privilegio nenhum (`alter default privileges` concede no
-- nivel de TABELA e so para tabelas NOVAS), entao essa coluna nasceria
-- SO-LEITURA para o cliente com a migration VERDE. MEDIDO em 17/09 (T11).
--  A REDE DO FUTURO E OUTRA: `app/tests/grant-colunas-transacoes.spec.ts`,
-- que roda contra TODAS as migrations do disco e por isso roda DEPOIS de
-- qualquer 0069. E ele, e nao esta assercao, que fica vermelho quando uma
-- migration futura acrescentar coluna em `transacoes` sem reconceder.
--  As duas direcoes sao obrigatorias: a de cima prova que `transferencia_id`
-- FECHOU (e nada mais fechou junto, pela de baixo), a de baixo prova que
-- nenhuma coluna legitima ficou de fora. E as duas leem `pg_attribute`, pelo
-- mesmo motivo do bloco acima.
do $$
declare
  v_faltando text;
begin
  if has_column_privilege('authenticated', 'public.transacoes', 'transferencia_id', 'insert')
     or has_column_privilege('authenticated', 'public.transacoes', 'transferencia_id', 'update') then
    raise exception 'o cliente ainda escreve transacoes.transferencia_id -- o grant de coluna nao pegou';
  end if;

  select string_agg(a.attname, ', ' order by a.attnum)
    into v_faltando
    from pg_catalog.pg_attribute a
   where a.attrelid = 'public.transacoes'::regclass
     and a.attnum > 0
     and not a.attisdropped
     and a.attname <> 'transferencia_id'
     and not (has_column_privilege('authenticated', 'public.transacoes', a.attname, 'insert')
              and has_column_privilege('authenticated', 'public.transacoes', a.attname, 'update'));
  if v_faltando is not null then
    raise exception 'o grant fino deixou coluna de transacoes sem insert/update para authenticated: %',
      v_faltando;
  end if;

  --  ANCORA DE MONTAGEM: se `pg_attribute` devolvesse vazio (tabela errada,
  -- `regclass` resolvendo para outro schema), o `v_faltando` acima seria NULO e
  -- a paridade passaria medindo NADA.
  if not has_column_privilege('authenticated', 'public.transacoes', 'valor', 'insert')
     or not has_column_privilege('authenticated', 'public.transacoes', 'conta_id', 'insert') then
    raise exception 'o grant fino tirou coluna legitima de transacoes -- o app nao lanca mais';
  end if;
end $$;

--  BLOCO 9 -- CONCESSAO DOS VERBOS
--
-- ATENCAO VERBO QUE NAO CHEGA A CARGO NENHUM E FUNCIONALIDADE MORTA. O
-- `editar_alheio` ficou inalcancavel por OMISSAO e o defeito virou lei. Os dois
-- verbos da fase (`baixar_titulo` e `conciliar_banco`, criados na 0066) vao
-- para o cargo nivel 1 PROTEGIDO de todo espaco, na MESMA transacao.
--
-- CUIDADO NAO EXISTE TABELA `cargo_permissoes`. Permissao de cargo e a COLUNA
-- ARRAY `cargos.permissoes public.permissao_cargo[]` (0030:86). Este e o idioma
-- literal da 0064 (bloco L2) -- um `update` POR VERBO, com `nivel = 1 and
-- protegido` e a guarda `@>` que o torna idempotente POR VERBO.
--
--  JA APLICADO A MAO EM PRODUCAO em 17/09: os tres cargos Admin receberam os
-- dois verbos (19 verbos cada). Contra esse estado, este bloco e um NO-OP -- a
-- guarda `not (@>)` faz os dois `update` afetarem ZERO linhas. Ele continua
-- aqui porque a migration tem de reproduzir o banco sozinha, sem depender de
-- quem lembrou de rodar o que a mao.
--
--  `nivel = 1 and protegido` E O PAR, e ele e o MESMO aqui e no M-K abaixo.
-- Cargo nivel 1 NAO protegido e estado possivel (a tela /empresa/cargos o
-- produz): filtrar por `protegido` so de um lado abortaria a migration em
-- producao; largar dos dois lados derramaria os verbos em cargo do cliente.
--
--  Empresa criada DEPOIS nao depende deste bloco: `criar_espaco_empresa` grava
-- `enum_range(null::public.permissao_cargo)` no Admin desde a 0054.
update public.cargos
   set permissoes = permissoes || array['baixar_titulo']::public.permissao_cargo[]
 where nivel = 1 and protegido
   and not (permissoes @> array['baixar_titulo']::public.permissao_cargo[]);

update public.cargos
   set permissoes = permissoes || array['conciliar_banco']::public.permissao_cargo[]
 where nivel = 1 and protegido
   and not (permissoes @> array['conciliar_banco']::public.permissao_cargo[]);

--  BLOCO M -- AS ASSERCOES. SEMPRE O ULTIMO EXECUTAVEL, e elas ABORTAM a
-- transacao: nenhuma rede do modelo cai em silencio.
--
--  TRES REGRAS DE ESCRITA, todas pagas nesta fase:
--  (1) PRIVILEGIO E COLUNA SE MEDEM EM `pg_catalog` (`has_table_privilege`,
--      `pg_attribute`), NUNCA em `information_schema`: ela e FILTRADA pelo
--      privilegio de quem consulta, e a assercao mediria MENOS do que existe.
--  (2) BUSCA TEXTUAL EM CORPO DE FUNCAO E LINHA A LINHA, descartando a linha
--      que comeca com `--`. Busca que casa COMENTARIO aborta a migration por
--      motivo falso (negativa) ou passa verde por causa de um comentario
--      (positiva). Aconteceu tres vezes nesta fase. A UNICA excecao e o
--      MARCADOR, que e por definicao uma linha de comentario: `-- 0067 ` ou
--      `-- 0068 `, com UM espaco depois dos tracos.
--  (3) TODA CONTAGEM NEGATIVA TEM PERNA POSITIVA: "zero sem RLS" tambem e
--      verdade para tabela que nao existe.
do $$
declare
  v_n  integer;
  v_n2 integer;
  --  AS DUAS FAMILIAS, pelo nome. A 0067 (em producao, imutavel) criou ou
  -- republicou oito funcoes com o marcador `-- 0067 `; a 0068 cria onze com
  -- `-- 0068 `. Contagens MEDIDAS em 18/09 contra o banco das migrations reais,
  -- nao copiadas do plano. A lista e explicita de proposito: e ela que deixa o
  -- M-A enxergar uma sobrecarga VELHA, que por ser velha nao tem marcador.
  v_familia_0067 text[] := array[
    'baixar_titulo','cancelar_fatura','emitir_credito_de_fatura','emitir_fatura',
    'estornar_baixa','saldo_do_titulo','tg_titulo_baixas_contencao',
    'tg_titulo_baixas_projetar'];
  v_familia_0068 text[] := array[
    'abrir_conciliacao','ciclo_do_cartao','fechar_conciliacao',
    'gerar_fatura_de_cartao','pagar_fatura_de_cartao','posicao_de_caixa',
    'projecao_de_caixa','saldo_efetivado_da_conta',
    'tg_transferencia_morre_em_par','titulos_por_faixa','transferir_entre_contas'];
begin
  --  M-A -- UMA ASSINATURA POR NOME. Sem o `drop` com a assinatura exata, o
  -- `create or replace` com parametro novo cria SOBRECARGA VIVA, com a regra
  -- velha ainda chamavel pelo PostgREST.
  --  Perna positiva: os 19 nomes EXISTEM (senao "nenhum duplicado" seria sobre
  -- o nada).
  select count(distinct p.proname) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname = any (v_familia_0067 || v_familia_0068);
  if coalesce(v_n, 0) <> 19 then
    raise exception 'M-A: esperava as 19 funcoes das familias 0067 e 0068, achei %', v_n;
  end if;

  select count(*) into v_n
    from (
      select p.proname
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public'
         and p.proname = any (v_familia_0067 || v_familia_0068)
       group by p.proname
      having count(*) > 1
    ) as dup;
  if coalesce(v_n, 0) <> 0 then
    raise exception 'M-A: % funcao(oes) da fase com mais de uma assinatura viva', v_n;
  end if;

  --  M-B -- O MARCADOR. Prova que cada funcao foi MESMO criada/republicada pela
  -- migration da familia dela, e nao so declarada num comentario do plano.
  --  `--  0068 ` (DOIS espacos) e o estilo de comentario de bloco do projeto e
  -- NAO e marcador: o padrao exige exatamente um espaco.
  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname = any (v_familia_0067)
     and exists (
       select 1 from regexp_split_to_table(p.prosrc, E'\n') as linha
        where linha ~ '^\s*-- 0067 ');
  if coalesce(v_n, 0) <> 8 then
    raise exception 'M-B: esperava 8 funcoes com o marcador 0067, achei %', v_n;
  end if;

  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname = any (v_familia_0068)
     and exists (
       select 1 from regexp_split_to_table(p.prosrc, E'\n') as linha
        where linha ~ '^\s*-- 0068 ');
  --  E NENHUMA FUNCAO FORA DA LISTA carrega o marcador 0068: funcao nova desta
  -- migration que ninguem pos na lista escaparia do M-A.
  select count(*) into v_n2
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and exists (
       select 1 from regexp_split_to_table(p.prosrc, E'\n') as linha
        where linha ~ '^\s*-- 0068 ');
  if coalesce(v_n, 0) <> 11 or coalesce(v_n2, 0) <> 11 then
    raise exception 'M-B: esperava 11 funcoes com o marcador 0068 (todas da lista), achei % na lista e % no schema', v_n, v_n2;
  end if;

  --  M-C -- RLS LIGADA EM TODA TABELA NOVA. O unico modo de falha que nao
  -- produz erro nenhum. Perna positiva primeiro: as quatro EXISTEM.
  select count(*) into v_n
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r'
     and c.relname in ('titulo_baixas','conciliacoes','fatura_de_cartao','fornecedores');
  if coalesce(v_n, 0) <> 4 then
    raise exception 'M-C: esperava as 4 tabelas novas, achei %', v_n;
  end if;

  select count(*) into v_n
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r'
     and c.relname in ('titulo_baixas','conciliacoes','fatura_de_cartao','fornecedores')
     and not c.relrowsecurity;
  if coalesce(v_n, 0) <> 0 then
    raise exception 'M-C: % tabela(s) nova(s) sem RLS', v_n;
  end if;

  --  M-K -- OS VERBOS CHEGARAM AO CARGO NIVEL 1 PROTEGIDO. Mesmo filtro do
  -- BLOCO 9, e tem de ser.
  --  CUIDADO: num banco SEM cargo nenhum (o PGlite dos testes) esta contagem e
  -- VACUAMENTE VERDADEIRA. Ela protege PRODUCAO; quem prova o BLOCO 9 e o teste
  -- de unidade que semeia um Admin sem os verbos e aplica o `update` lido
  -- deste arquivo (`migration-0068-assercoes.spec.ts`).
  select count(*) into v_n
    from public.cargos
   where nivel = 1 and protegido
     and not (permissoes @> array['baixar_titulo','conciliar_banco']::public.permissao_cargo[]);
  if coalesce(v_n, 0) <> 0 then
    raise exception 'M-K: % cargo(s) nivel 1 protegido(s) sem os verbos financeiros', v_n;
  end if;

  --  M-D -- AS TRES TABELAS SELADAS ESTAO SELADAS, nos TRES verbos de escrita.
  -- `has_table_privilege` responde pelo privilegio EFETIVO (grant direto, via
  -- PUBLIC ou via papel herdado), que e o que o Postgres confere antes de olhar
  -- policy.
  --  Perna positiva: o `select` SOBREVIVEU nas tres (e o da 0016 que a 0055 nao
  -- revogou, por isso a RLS do M-C importa).
  --  `fornecedores` fica de fora de proposito: e a unica NAO selada da fase
  -- (CRUD por policy, espelhando `clientes`). Ela e o M-N.
  select count(*) into v_n
    from unnest(array['titulo_baixas','conciliacoes','fatura_de_cartao']) as t(nome)
   where has_table_privilege('authenticated', 'public.' || t.nome, 'SELECT');
  if coalesce(v_n, 0) <> 3 then
    raise exception 'M-D: esperava as 3 tabelas seladas legiveis, achei %', v_n;
  end if;

  select count(*) into v_n
    from unnest(array['titulo_baixas','conciliacoes','fatura_de_cartao']) as t(nome)
   cross join unnest(array['INSERT','UPDATE','DELETE']) as v(verbo)
   where has_table_privilege('authenticated', 'public.' || t.nome, v.verbo);
  if coalesce(v_n, 0) <> 0 then
    raise exception 'M-D: % par(es) tabela selada x verbo de escrita liberado(s) para authenticated', v_n;
  end if;

  --  M-N -- `fornecedores` E ESCREVIVEL, os quatro verbos. O espelho do M-D:
  -- sem o grant o cadastro nasce impossivel de criar e a policy de insert nunca
  -- e alcancada (o Postgres recusa antes de olhar policy).
  select count(*) into v_n
    from unnest(array['SELECT','INSERT','UPDATE','DELETE']) as v(verbo)
   where has_table_privilege('authenticated', 'public.fornecedores', v.verbo);
  if coalesce(v_n, 0) <> 4 then
    raise exception 'M-N: fornecedores sem os 4 privilegios do CRUD, achei %', v_n;
  end if;

  --  M-E -- AS QUATRO TABELAS NOVAS TEM POLICY DE LEITURA. `relrowsecurity`
  -- (M-C) so diz que a RLS esta LIGADA: RLS com ZERO policy nega tudo em
  -- silencio e a tela fica vazia sem erro nenhum. Mede `pg_policy` direto;
  -- `polcmd` 'r' e SELECT e '*' e ALL (que tambem cobre a leitura).
  select count(*) into v_n
    from (values ('titulo_baixas'),('conciliacoes'),('fatura_de_cartao'),('fornecedores')) as t(nome)
   where not exists (
     select 1
       from pg_policy p
       join pg_class c on c.oid = p.polrelid
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and c.relname = t.nome
        and p.polcmd in ('r', '*'));
  if coalesce(v_n, 0) <> 0 then
    raise exception 'M-E: % tabela(s) nova(s) sem policy de select', v_n;
  end if;

  --  M-F -- AS COLUNAS NOVAS SAO NULAVEIS. Uma delas nascer `not null` faria
  -- todo lancamento que ja existe -- e todo insert do app Pessoal -- quebrar.
  -- Perna positiva: as quatro colunas EXISTEM.
  select count(*) filter (where true),
         count(*) filter (where a.attnotnull)
    into v_n, v_n2
    from pg_catalog.pg_attribute a
    join pg_class c on c.oid = a.attrelid
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and a.attnum > 0
     and not a.attisdropped
     and ( (c.relname = 'transacoes' and a.attname in ('transferencia_id','fornecedor_id'))
        or (c.relname = 'contas' and a.attname in ('dia_fechamento','dia_vencimento')) );
  if coalesce(v_n, 0) <> 4 then
    raise exception 'M-F: esperava as 4 colunas novas, achei %', v_n;
  end if;
  if coalesce(v_n2, 0) <> 0 then
    raise exception 'M-F: % coluna(s) nova(s) nasceu NOT NULL', v_n2;
  end if;

  --  M-H -- AS QUATRO AGREGACOES EXISTEM, sao `security definer` e copiaram o
  -- predicado da policy de `transacoes` (0032:286-296) nas quatro pernas. Sem
  -- elas no corpo, a funcao devolve o que a policy esconderia, sem erro.
  -- Recorte LINHA A LINHA: um comentario citando `espacos_meus()` nao conta.
  --  E tambem a perna positiva do M-G logo abaixo.
  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('posicao_de_caixa','titulos_por_faixa','projecao_de_caixa',
                       'saldo_efetivado_da_conta')
     and p.prosecdef
     and exists (select 1 from regexp_split_to_table(p.prosrc, E'\n') as linha
                  where linha ~ 'espacos_meus\(\)' and linha !~ '^\s*--')
     and exists (select 1 from regexp_split_to_table(p.prosrc, E'\n') as linha
                  where linha ~ 'espacos_escopo_tudo\(\)' and linha !~ '^\s*--')
     and exists (select 1 from regexp_split_to_table(p.prosrc, E'\n') as linha
                  where linha ~ 'meus_setores\(\)' and linha !~ '^\s*--')
     and exists (select 1 from regexp_split_to_table(p.prosrc, E'\n') as linha
                  where linha ~ 'espacos_sem_setor\(\)' and linha !~ '^\s*--');
  if coalesce(v_n, 0) <> 4 then
    raise exception 'M-H: esperava 4 agregacoes definer com o predicado copiado, achei %', v_n;
  end if;

  --  M-G -- NENHUMA AGREGACAO CHAMA `posso_no_setor`. Ela responde VERDADEIRO
  -- para setor nulo DE PROPOSITO (0060:594) e numa SOMA isso vaza toda linha
  -- sem setor. E a unica assercao que pega a versao ERRADA de uma funcao que
  -- compila, roda e devolve numero. Linha a linha: o aviso "nunca use
  -- posso_no_setor aqui" num comentario NAO pode abortar a migration.
  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('posicao_de_caixa','titulos_por_faixa','projecao_de_caixa',
                       'saldo_efetivado_da_conta')
     and exists (
       select 1
         from regexp_split_to_table(p.prosrc, E'\n') as linha
        where linha ~ 'posso_no_setor'
          and linha !~ '^\s*--'
     );
  if coalesce(v_n, 0) <> 0 then
    raise exception 'M-G: % agregacao(oes) chamando posso_no_setor', v_n;
  end if;

  --  M-I -- NENHUMA FUNCAO NOVA DESTA MIGRATION USA `current_date`. E o fuso da
  -- SESSAO; a data de hoje vem de `hoje_no_espaco` (0064:313).
  --  So a familia 0068: `emitir_credito_de_fatura` (familia 0067) usa
  -- `current_date` de verdade, herdado da 0060/0062 -- codigo de producao
  -- pre-existente, fora do escopo desta fase. Linha a linha: o corpo de
  -- `baixar_titulo` tem a linha de comentario "nunca `current_date`".
  --  Perna positiva: as 11 da familia 0068 com marcador, provadas no M-B.
  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and exists (
       select 1 from regexp_split_to_table(p.prosrc, E'\n') as linha
        where linha ~ '^\s*-- 0068 ')
     and exists (
       select 1
         from regexp_split_to_table(p.prosrc, E'\n') as linha
        where linha ~ 'current_date'
          and linha !~ '^\s*--'
     );
  if coalesce(v_n, 0) <> 0 then
    raise exception 'M-I: % funcao(oes) nova(s) usando current_date', v_n;
  end if;

  --  M-J -- OS INDICES DAS COLUNAS E TABELAS NOVAS EXISTEM, cada um na tabela
  -- certa. Sem eles, o recorte `transferencia_id is null` vira varredura
  -- completa em toda consulta de dinheiro, e os dois unicos parciais deixam de
  -- ser a rede atras das RPCs.
  select count(*) into v_n
    from pg_index x
    join pg_class i on i.oid = x.indexrelid
    join pg_class t on t.oid = x.indrelid
    join pg_namespace n on n.oid = t.relnamespace
   where n.nspname = 'public'
     and (i.relname, t.relname) in (
       ('idx_transacoes_transferencia', 'transacoes'),
       ('idx_transacoes_fornecedor',    'transacoes'),
       ('uq_conciliacoes_aberta',       'conciliacoes'),
       ('uq_fatura_de_cartao_ciclo',    'fatura_de_cartao'));
  if coalesce(v_n, 0) <> 4 then
    raise exception 'M-J: esperava 4 indices da onda B, achei %', v_n;
  end if;

  --  M-L -- A VIEW DE SALDO POR TITULO TEM `security_invoker`. Sem ele, a RLS
  -- de `transacoes` NAO e aplicada a quem consulta e a view devolve titulo de
  -- OUTRA empresa -- sem erro, sem aviso, passando no lint e na tela.
  --  Perna positiva embutida: a contagem exige a view EXISTIR (relkind 'v').
  select count(*) into v_n
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relname = 'titulos_em_aberto'
     and c.relkind = 'v'
     and exists (
       select 1 from unnest(c.reloptions) as o(opcao)
        where o.opcao ~* '^security_invoker=(true|on|yes|1)$');
  if coalesce(v_n, 0) <> 1 then
    raise exception 'M-L: titulos_em_aberto sem security_invoker (ou inexistente)';
  end if;
end $$;

--  FIM DA TRANSACAO.
--
-- CUIDADO "ACIMA DESTA LINHA" NAO BASTA, E FOI MEDIDO (sonda de 17/09, ao
-- acrescentar `transacoes.fornecedor_id` no BLOCO 8A). Bloco que crie COLUNA em
-- `transacoes` colocado aqui -- acima do `commit;`, mas ABAIXO das duas DO de
-- cima -- aplica **VERDE** e deixa a coluna SO-LEITURA para o cliente: a
-- derivacao ja rodou sem ela e a paridade ja mediu sem ela. A assercao so pega
-- o caso em que a coluna nasce ENTRE as duas DO (medido: aborta com "o grant
-- fino deixou coluna de transacoes sem insert/update para authenticated").
--  ENTAO A REGRA E: todo bloco que TOQUE `public.transacoes` entra ACIMA do
-- bloco do grant fino de colunas, nunca aqui. O resto entra acima desta linha
-- E ACIMA DO BLOCO 9: o BLOCO M e o ultimo executavel antes do `commit;`, e
-- bloco escrito depois dele escaparia das assercoes.
commit;
