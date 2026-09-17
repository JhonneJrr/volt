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

--  FIM DA TRANSACAO -- todo bloco novo desta onda entra ACIMA desta linha.
commit;
