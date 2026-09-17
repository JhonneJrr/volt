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

--  FIM DA TRANSACAO -- todo bloco novo desta onda entra ACIMA desta linha.
commit;
