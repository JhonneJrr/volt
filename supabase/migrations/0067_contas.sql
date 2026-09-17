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

--  FIM DA TRANSACAO -- todo bloco novo desta fase entra ACIMA desta linha.
commit;
