-- supabase/migrations/0055_vendas_fase2.sql
-- ============================================================================
-- 0055 -- VENDAS (fase 2): politica comercial, apuracao de comissao, handoff
-- para operacoes e cadastro definitivo do cliente.
--
-- Fecha o setor 5 do mapa de processos. Microprocessos `5.2` conferencia da
-- politica comercial, `5.5` cadastro definitivo do cliente, `5.6` apuracao de
-- comissao e `5.7` handoff para operacoes. Spec:
-- docs/superpowers/specs/2026-09-04-vendas-fase2-design.md
--
-- ESTA MIGRATION ESCREVE EM VOLTA DE CODIGO QUE JA ESTA EM PRODUCAO E E
-- IMUTAVEL (0051, 0052, 0053, 0054). Nenhuma linha delas e reescrita aqui:
-- gatilho novo em vez de funcao republicada, tabela nova em vez de coluna em
-- tabela existente, predicado COPIADO em vez de predicado alterado.
--
-- SETE AVISOS QUE PRECISAM ESTAR AQUI:
--
-- 1. O BLOCO 0 E A PRIMEIRA COISA DO ARQUIVO, ANTES DE QUALQUER CREATE TABLE.
--    `alter default privileges` rege SO tabela criada DEPOIS dele. Colocado no
--    meio, as cinco tabelas novas nasceriam com insert/update/delete herdados
--    da 0016:95-96 -- repetindo o defeito de `pedido_parcelas` (a 0054:1071
--    concedeu `select` acreditando que grant fino subtraia o que o default ja
--    dera; NAO SUBTRAI).
--
-- 2. NENHUM VERBO NOVO NO ENUM `permissao_cargo`. Esta fase reusa
--    `aprovar_desconto` (0053) palavra por palavra nas duas funcoes chamadas
--    pelo cliente -- por isso NAO ha 55P04 e NAO ha par de migrations.
--    ATENCAO: se alguem decidir criar um verbo, a regra da 0053 volta a valer
--    (o `alter type` sozinho, numa migration anterior).
--
-- 3. A ALCADA DO HANDOFF TEM DUAS PERNAS, NAO TRES. As duas funcoes da 0054
--    (:550-556, :810-816) tem uma terceira -- `desconto_pct = 0 and criado_por
--    = auth.uid()` -- e la ela e certa ("pedido sem desconto, o proprio autor
--    aprova"). Copiada para `abrir_projeto_do_pedido`, ela daria a QUALQUER
--    VENDEDOR SEM CARGO NENHUM o poder de criar linha em `projetos`, bastando
--    que a venda dele tivesse 0% de desconto. O molde e literal so enquanto o
--    que ele protege e o mesmo; aqui o eixo e CRIAR PROJETO, nao APROVAR
--    DESCONTO.
--
-- 4. O VINCULO DO HANDOFF E UMA TABELA, NAO UMA COLUNA `pedidos.projeto_id`.
--    Uma coluna obrigaria `update public.pedidos set projeto_id = ...` numa
--    linha cujo `status` e 'aprovado', e o gatilho `trg_pedido_aprovado_e_imutavel`
--    (0054:365-388, 424-427) recusa isso com 42501 -- corretamente. A saida NAO
--    e republicar aquele gatilho para guardar um uuid; e a tabela de vinculo.
--
-- 5. O GATILHO DE APURACAO NAO RECUSA NADA. Ele roda na tabela por onde passa a
--    aprovacao que gera dinheiro; um `raise` aqui ABORTARIA A APROVACAO
--    INTEIRA. Sem politica, sem comissionado, sem percentual: grava
--    `percentual = 0`, `valor = 0` e A LINHA EXISTE.
--
-- 6. `cliente_documento_valido()` E GATILHO E NAO CHECK, e o motivo e concreto:
--    `cpf_dv_valido` (0021:306) e `cnpj_dv_valido` (0022:425) tem `revoke all
--    ... from authenticated` (0021:357, 0022:476). Um `check` que as chamasse
--    seria avaliado com o privilegio de QUEM ESCREVE e morreria com 42501 para
--    todo usuario comum. O gatilho `security definer` roda como `postgres`.
--
-- 7. SEM `atualizado_em` nas cinco tabelas: o gatilho `set_atualizado_em` e
--    aplicado por LISTA FIXA (schema.sql:449) que nao inclui tabela nova --
--    coluna sem gatilho e coluna que mente. Mesma escolha da 0051, 0052 e 0054.
--
-- ARQUIVO EM ASCII PURO, sem acento em lugar nenhum -- inclusive nos
-- `comment on`. Ver a armadilha da 0018 no CLAUDE.md.
-- ATENCAO: `raise exception U&'...'` NAO COMPILA (a gramatica do RAISE exige
-- literal simples como formato; 42601, medido no PGlite em 04/09). Todo texto
-- acentuado mora numa constante `declare` e sai por `'%'` -- molde 0054:372-377.
--
-- ATENCAO: `alter table ... add constraint` NAO aceita `if not exists` no PG 17.
-- TODA constraint desta migration vai dentro de
-- `do $$ begin if not exists (select 1 from pg_constraint where conname = ...)`
-- -- reaplicar o arquivo em dev/teste e rotina, e sem o bloco morre com 42710.
--
-- PG 17.6 (Supabase). Idempotente. Aplicar em producao instrucao por instrucao,
-- dentro de BEGIN/COMMIT, com ensaio a seco impresso -- ver as armadilhas da
-- 0018 e da 0019 no CLAUDE.md.
-- ============================================================================


-- === Bloco 0: privilegio padrao, ANTES DE QUALQUER CREATE TABLE ============
-- Causa raiz: a 0016:95-96 deixou armado um `alter default privileges ... grant
-- select, insert, update, delete on tables to authenticated`, entao TODA TABELA
-- CRIADA DEPOIS NASCE COM ESCRITA LIBERADA -- e a 0054:1071 escreveu
-- `grant select on pedido_parcelas` acreditando que um grant fino SUBTRAIA o
-- que o default ja tinha concedido. NAO SUBTRAI. A tabela so nao e escrita
-- porque NAO TEM POLICY; a protecao e de uma perna so, e o CLAUDE.md ja avisava
-- que essa perna quebra sozinha.
--
-- A partir daqui, tabela nova nasce so com `select` para `authenticated`;
-- escrita pelo cliente passa a ser DECLARACAO EXPLICITA de cada migration.
-- ATENCAO -- O CUSTO PARA AS PROXIMAS FASES: toda migration futura que criar
-- tabela destinada a escrita pelo cliente TEM DE DECLARAR
-- `grant select, insert, update, delete on public.<tabela> to authenticated`.
-- A 0030:165, a 0051:133, a 0052:269 e a 0054:1069 ja fazem isso -- a mudanca
-- nao inventa disciplina nova, ela so para de perdoar quem esquecer.
--
-- O QUE ISTO NAO PROTEGE: um `grant ... on all tables in schema public to
-- authenticated` futuro reabre tudo, sem erro nenhum. `alter default
-- privileges` rege O FUTURO; nao e escudo contra o martelo em massa.
alter default privileges for role postgres in schema public
  revoke insert, update, delete on tables from authenticated;

-- `anon` continua sem privilegio nenhum por default (reafirmacao, ja era assim).
alter default privileges for role postgres in schema public
  revoke all on tables from anon;

-- Correcao cirurgica do caso JA MATERIALIZADO. `select` fica INTACTO -- o app le
-- parcelas de forma aninhada, e as duas RPCs que escrevem la sao `security
-- definer`, entao rodam como `postgres` e nao sentem este revoke.
revoke insert, update, delete on table public.pedido_parcelas from authenticated;
revoke all                   on table public.pedido_parcelas from anon;


-- === Bloco A: `vendas_politica` -- a politica comercial do espaco (5.2) =====
-- UMA LINHA POR ESPACO. A chave primaria E o espaco_id: nao existe "politica
-- numero 2" -- o que existiria numa fase futura e politica POR PRODUTO ou POR
-- CARGO, e ai a tabela e outra, com chave composta (divida 123).
create table if not exists public.vendas_politica (
  espaco_id           uuid primary key
                        references public.espacos (id) on delete cascade,
  -- NULO E ESTADO LEGITIMO: "esta empresa nao definiu teto". NAO cair para
  -- zero: teto zero significa "nenhum desconto e permitido", coisa MUITO
  -- diferente de "ninguem configurou".
  -- ATENCAO: em numeric, `NaN >= 0` e VERDADEIRO -- o check de faixa sozinho
  -- nao barra NaN. Toda coluna de percentual leva O PAR (molde 0054:140-142).
  desconto_teto_pct   numeric(5,2)
                        check (desconto_teto_pct >= 0 and desconto_teto_pct <= 100)
                        check (desconto_teto_pct <> 'NaN'::numeric),
  -- D4: o padrao do espaco, usado por quem nao tem linha em
  -- `vendas_comissionados`. Nulo tambem e legitimo, e significa "sem comissao
  -- por padrao" -- a apuracao grava valor 0 e a linha existe do mesmo jeito.
  comissao_pct_padrao numeric(5,2)
                        check (comissao_pct_padrao >= 0 and comissao_pct_padrao <= 100)
                        check (comissao_pct_padrao <> 'NaN'::numeric),
  criado_em           timestamptz not null default now()
);

comment on table public.vendas_politica is
  'Politica comercial da empresa (setor 5 do mapa, microprocesso 5.2): teto de desconto e comissao padrao. UMA linha por espaco. Nulo e estado legitimo -- nao cai para zero.';


-- === Bloco B: `vendas_comissionados` -- o percentual por pessoa (D4) ========
create table if not exists public.vendas_comissionados (
  espaco_id  uuid          not null references public.espacos (id) on delete cascade,
  -- SEM FK COMPOSTA para espaco_membros: a PK de la e (espaco_id, usuario_id) e
  -- serviria, mas amarrar o percentual ao VINCULO faria o historico sumir
  -- quando alguem e removido do espaco. A FK vai para auth.users -- mesmo
  -- raciocinio de `oportunidades.responsavel_id` (0052:170-175).
  usuario_id uuid          not null references auth.users (id) on delete cascade,
  percentual numeric(5,2)  not null
               check (percentual >= 0 and percentual <= 100)
               check (percentual <> 'NaN'::numeric),
  criado_em  timestamptz   not null default now(),
  primary key (espaco_id, usuario_id)
);

comment on table public.vendas_comissionados is
  'Percentual de comissao por pessoa, por espaco (D4). Uma linha aqui NAO implica vinculo ativo: a apuracao e sobre o negocio ultimado, nao sobre o cracha.';


-- === Bloco C: `pedido_comissoes` -- a apuracao, uma linha por aprovacao =====
create table if not exists public.pedido_comissoes (
  id                uuid          primary key default gen_random_uuid(),
  espaco_id         uuid          not null references public.espacos (id) on delete cascade,
  pedido_id         uuid          not null,
  -- NULLABLE, `on delete set null`, pelo MESMO motivo de `pedidos.criado_por`
  -- (aviso 3 do cabecalho da 0054): `not null` obrigaria `restrict` na FK para
  -- auth.users e QUEBRARIA `auth.admin.deleteUser` (armadilha do Bloco B2 da
  -- 0032, :451-463). A apuracao sobrevive a conta apagada.
  beneficiario_id   uuid,
  -- A BASE E A SOMA DAS PARCELAS JA MATERIALIZADAS -- ver o Bloco E. Isso e D5
  -- (comissao sobre o LIQUIDO) sem reimplementar nada: o desconto ja foi
  -- aplicado pela guarda 7 de aprovar_pedido (0054:597-602) antes do rateio.
  base              numeric(14,2) not null
                      check (base >= 0) check (base <> 'NaN'::numeric),
  percentual        numeric(5,2)  not null
                      check (percentual >= 0 and percentual <= 100)
                      check (percentual <> 'NaN'::numeric),
  valor             numeric(14,2) not null
                      check (valor >= 0) check (valor <> 'NaN'::numeric),
  desconto_pct      numeric(5,2)  not null,
  -- O SNAPSHOT do teto no instante da aprovacao. Nulo = nao havia politica.
  -- Sem o snapshot, mudar o teto amanha REESCREVERIA o julgamento de todo
  -- pedido ja aprovado -- e um registro que muda sozinho nao e registro.
  teto_pct_vigente  numeric(5,2),
  acima_da_politica boolean       not null default false,
  -- Cancelamento NAO APAGA a linha: o historico de um pedido cancelado e
  -- informacao (mesma doutrina de 0054:102-105 para o proprio status).
  cancelada_em      timestamptz,
  criado_em         timestamptz   not null default now(),
  constraint uq_comissao_por_pedido unique (espaco_id, pedido_id)
);

comment on table public.pedido_comissoes is
  'Apuracao de comissao (setor 5 do mapa, microprocesso 5.6): UMA linha por pedido aprovado. Devida na aprovacao (D3); o LIBERADO e derivado na leitura por comissoes_do_espaco, nunca gravado. SEM POLICY DE ESCRITA.';
comment on column public.pedido_comissoes.teto_pct_vigente is
  'SNAPSHOT do teto no instante da aprovacao. Nulo = nao havia politica cadastrada. Mudar a politica depois NAO reescreve esta coluna.';

do $$
begin
  if not exists (select 1 from pg_constraint
                  where conname = 'fk_comissao_pedido') then
    alter table public.pedido_comissoes
      add constraint fk_comissao_pedido
      foreign key (espaco_id, pedido_id) references public.pedidos (espaco_id, id)
      on delete cascade;
  end if;

  -- A SEGUNDA FK, sem a qual `beneficiario_id` e um uuid solto: apagar a conta
  -- pelo `auth.admin.deleteUser` NAO poria null aqui, e a tela ficaria com um
  -- id fantasma em vez do "beneficiario removido" que a spec promete.
  if not exists (select 1 from pg_constraint
                  where conname = 'fk_comissao_beneficiario') then
    alter table public.pedido_comissoes
      add constraint fk_comissao_beneficiario
      foreign key (beneficiario_id) references auth.users (id)
      on delete set null;
  end if;
end $$;

-- A tela de comissoes agrupa por pessoa. O unique (espaco_id, pedido_id) ja
-- serve a manutencao da FK composta -- NAO criar um terceiro indice redundante.
create index if not exists idx_pedido_comissoes_beneficiario
  on public.pedido_comissoes (espaco_id, beneficiario_id);


-- === Bloco D: `pedido_projetos` -- o vinculo do handoff (5.7) ===============
-- O VINCULO NAO MORA EM `pedidos` -- ver o aviso 4 do cabecalho.
create table if not exists public.pedido_projetos (
  espaco_id  uuid        not null references public.espacos (id) on delete cascade,
  pedido_id  uuid        not null,
  projeto_id uuid        not null,
  criado_por uuid,
  criado_em  timestamptz not null default now(),
  primary key (espaco_id, pedido_id),                                -- UM projeto por pedido
  constraint uq_projeto_de_um_pedido unique (espaco_id, projeto_id)  -- e vice-versa
);

comment on table public.pedido_projetos is
  'Vinculo pedido -> projeto (setor 5 do mapa, microprocesso 5.7). Tabela e nao coluna: `update pedidos` numa linha aprovada levaria 42501 do gatilho de imutabilidade da 0054. Escrita SO pela RPC abrir_projeto_do_pedido.';

do $$
begin
  if not exists (select 1 from pg_constraint
                  where conname = 'fk_pedido_projeto_pedido') then
    alter table public.pedido_projetos
      add constraint fk_pedido_projeto_pedido
      foreign key (espaco_id, pedido_id)
      references public.pedidos (espaco_id, id) on delete cascade;
  end if;

  if not exists (select 1 from pg_constraint
                  where conname = 'fk_pedido_projeto_projeto') then
    alter table public.pedido_projetos
      add constraint fk_pedido_projeto_projeto
      foreign key (espaco_id, projeto_id)
      references public.projetos (espaco_id, id) on delete cascade;
  end if;

  if not exists (select 1 from pg_constraint
                  where conname = 'fk_pedido_projeto_autor') then
    alter table public.pedido_projetos
      add constraint fk_pedido_projeto_autor
      foreign key (criado_por)
      references auth.users (id) on delete set null;
  end if;
end $$;


-- === Bloco E: o gatilho de apuracao (5.6) ===================================
-- POR QUE GATILHO, E NAO UMA LINHA DENTRO DE `aprovar_pedido`:
--  1. `aprovar_pedido` esta em producao e escreve dinheiro. Acrescentar a
--     comissao dentro dela exigiria `create or replace` da funcao INTEIRA --
--     250 linhas copiadas byte a byte, na funcao que a 0054:431-434 chama de "a
--     categoria de codigo mais perigosa deste repo";
--  2. o gatilho cobre `cancelar_pedido` DE GRACA -- as duas transicoes sao
--     `update pedidos set status = ...`;
--  3. o `when (old.status is distinct from new.status)` e filtro do
--     planejador, nao um `if` no corpo: em update que nao mexe em status o
--     gatilho NEM E CHAMADO.
create or replace function public.apurar_pedido_aprovado()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_base_cent  bigint;
  v_pct        numeric(5,2);
  v_valor_cent bigint;
  v_teto       numeric(5,2);
  v_acima      boolean;
begin
  if old.status = 'rascunho'::public.status_pedido
     and new.status = 'aprovado'::public.status_pedido then
    -- 1. A BASE VEM DAS PARCELAS JA GRAVADAS, e nao de um recalculo. A regra do
    --    total do pedido ja existe DUAS vezes no repo (app/src/lib/vendas.ts e
    --    a guarda 7 de aprovar_pedido, 0054:597-602) e a divida 103 chama isso
    --    de "um centavo esperando meses". Uma terceira implementacao seria a
    --    pior decisao desta fase. As parcelas ja existem aqui: o laco de
    --    0054:638-663 roda antes da guarda 10 (0054:692-701).
    select coalesce(sum(round(pp.valor * 100)), 0)::bigint
      into v_base_cent
      from public.pedido_parcelas pp
     where pp.espaco_id = new.espaco_id and pp.pedido_id = new.id;

    -- 2. O percentual, NESTA ordem (D4): a linha da pessoa, o padrao do espaco,
    --    zero. A terceira perna e o caso do recem-cadastrado sem politica.
    v_pct := coalesce(
      (select vc.percentual
         from public.vendas_comissionados vc
        where vc.espaco_id = new.espaco_id and vc.usuario_id = new.criado_por),
      (select vp.comissao_pct_padrao
         from public.vendas_politica vp
        where vp.espaco_id = new.espaco_id),
      0);

    -- 3. Arredondado UMA vez, em centavos inteiros.
    v_valor_cent := round(v_base_cent::numeric * v_pct / 100);

    -- 4 e 5. O SNAPSHOT do teto e o julgamento, GRAVADOS -- nunca derivados na
    --    leitura. Sem isto, mudar o teto amanha reescreveria o julgamento de
    --    todo pedido ja aprovado, e um registro que muda sozinho nao e
    --    registro. Teto NULO ("ninguem configurou") NAO e violacao.
    select vp.desconto_teto_pct
      into v_teto
      from public.vendas_politica vp
     where vp.espaco_id = new.espaco_id;
    v_acima := v_teto is not null and new.desconto_pct > v_teto;

    -- 6. `do nothing` e nao `do update`: uma segunda aprovacao do mesmo pedido e
    --    impossivel (guarda 4 de aprovar_pedido), mas se um dia for, o valor
    --    devido e o do instante da PRIMEIRA aprovacao.
    insert into public.pedido_comissoes
      (espaco_id, pedido_id, beneficiario_id, base, percentual, valor,
       desconto_pct, teto_pct_vigente, acima_da_politica)
    values (
      new.espaco_id,
      new.id,
      new.criado_por,
      v_base_cent::numeric / 100,
      v_pct,
      v_valor_cent::numeric / 100,
      new.desconto_pct,
      v_teto,
      v_acima
    )
    on conflict (espaco_id, pedido_id) do nothing;

  elsif new.status = 'cancelado'::public.status_pedido then
    -- NAO APAGA. A linha cancelada e a unica prova de que houve uma comissao e
    -- ela foi desfeita.
    update public.pedido_comissoes
       set cancelada_em = now()
     where espaco_id = new.espaco_id and pedido_id = new.id and cancelada_em is null;
  end if;

  return new;
end $$;

comment on function public.apurar_pedido_aprovado() is
  'AFTER UPDATE em pedidos: materializa a comissao devida na aprovacao (base = soma das parcelas ja gravadas) e carimba cancelada_em no cancelamento. NAO RECUSA NADA -- um raise aqui abortaria a aprovacao inteira.';

drop trigger if exists trg_pedido_apura on public.pedidos;
create trigger trg_pedido_apura
  after update on public.pedidos
  for each row
  when (old.status is distinct from new.status)
  execute function public.apurar_pedido_aprovado();


-- === Bloco F: `abrir_projeto_do_pedido` -- a RPC do handoff (5.7) ===========
-- ATENCAO -- `security definer` RODA COMO `postgres` E IGNORA RLS. Esta funcao
-- CRIA LINHA EM `projetos` contornando `projetos_insert` (0051:108-111), que
-- reserva a criacao ao dono. E o preco do handoff: um handoff que so o dono
-- dispara nao e handoff, e mais uma tarefa do dono. Divida 124.
--
-- PARAMETRO UNICO, DE PROPOSITO (molde 0054:449-451): todo `espaco_id` daqui em
-- diante vem DA LINHA DO PEDIDO, nunca de parametro.
create or replace function public.abrir_projeto_do_pedido(p_pedido uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_sessao  constant text := U&'sess\00E3o ausente';
  c_sem_pedido  constant text := U&'pedido n\00E3o encontrado';
  c_sem_vinculo constant text := U&'voc\00EA n\00E3o participa desta empresa';
  c_nao_aprovado constant text :=
    U&'s\00F3 um pedido aprovado vira projeto';
  c_sem_alcada  constant text :=
    U&'voc\00EA n\00E3o tem al\00E7ada para abrir projeto deste pedido';
  c_outro_setor constant text := U&'este pedido \00E9 de outro setor';

  v_uid     uuid;
  v_pedido  public.pedidos%rowtype;
  v_espaco  uuid;
  v_projeto uuid;
  v_receita numeric(14,2);
  v_cliente text;
begin
  -- GUARDA 1 -- sessao ausente: fail-closed.
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception '%', c_sem_sessao using errcode = '28000';
  end if;

  -- GUARDA 2 -- a linha do pedido, com `for update` (serializa dois cliques).
  -- Daqui em diante, TODO espaco_id vem desta linha.
  select * into v_pedido from public.pedidos where id = p_pedido for update;
  if not found then
    raise exception '%', c_sem_pedido using errcode = 'P0002';
  end if;
  v_espaco := v_pedido.espaco_id;

  -- GUARDA 3 -- vinculo ATIVO no espaco do pedido.
  if not exists (
    select 1 from public.espaco_membros m
     where m.espaco_id = v_espaco and m.usuario_id = v_uid and m.ativo
  ) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;

  -- GUARDA 4 -- STATUS. E `<> aprovado`, e NAO `= rascunho`: escrita da outra
  -- forma, a guarda passaria nos outros dois casos e DEIXARIA ABRIR PROJETO A
  -- PARTIR DE VENDA CANCELADA. Rascunho nao vira projeto (nao ha dinheiro nem
  -- numero); cancelado, menos ainda.
  if v_pedido.status <> 'aprovado'::public.status_pedido then
    raise exception '%', c_nao_aprovado using errcode = '42501';
  end if;

  -- GUARDA 5 -- A ALCADA, e ela tem DUAS PERNAS, NAO TRES.
  --
  -- ATENCAO -- NAO COPIAR A TERCEIRA PERNA DAS FUNCOES DA FASE 1
  -- (`or (v_pedido.desconto_pct = 0 and v_pedido.criado_por = v_uid)`,
  -- 0054:550-556 e :810-816). LA ela e certa -- "pedido sem desconto, o proprio
  -- autor aprova" e o caso em que NAO HA DESCONTO PARA ALCAR. Copiada para ca,
  -- ela diria outra coisa: QUALQUER VENDEDOR, SEM CARGO NENHUM, CRIARIA LINHA
  -- EM `projetos` bastando que a venda dele tivesse 0% de desconto. O molde e
  -- literal so enquanto o que ele protege e o mesmo; aqui o eixo e CRIAR
  -- PROJETO, nao APROVAR DESCONTO. O caso 6(c) do teste prova exatamente este
  -- cenario.
  --
  -- A perna do dono e redundante de proposito (`espacos_onde_posso` ja
  -- curto-circuita para dono, 0032:108-109): fica como blindagem.
  if not (
       v_espaco in (select public.espacos_meus_como_dono())
    or v_espaco in (select public.espacos_onde_posso('aprovar_desconto'::public.permissao_cargo))
  ) then
    raise exception '%', c_sem_alcada using errcode = '42501';
  end if;

  -- GUARDA 6 -- O ALCANCE DE SETOR, e ela e OBRIGATORIA. Sem ela, um gerente
  -- com o verbo e escopo `setor` restrito ao setor A abre projeto de uma venda
  -- do setor B. E A QUARTA COPIA DESTE PREDICADO NO REPO (0054:568-573,
  -- 0054:826-831 e a trava do WITH CHECK de `pedidos`): SE UM MUDAR, OS QUATRO
  -- MUDAM.
  -- A borda: `null is not distinct from null` e verdadeiro, entao quem tambem
  -- nao tem setor passa; quem tem setor X nao decide sobre pedido sem setor.
  if not (
       v_espaco in (select public.espacos_escopo_tudo())
    or v_pedido.setor_id is not distinct from (select public.meu_setor_no(v_espaco))
  ) then
    raise exception '%', c_outro_setor using errcode = '42501';
  end if;

  -- GUARDA 7 -- o clique duplo. NOOP DELIBERADO, e ele diverge da doutrina da
  -- fase 1 de proposito: la o silencio duplicaria dinheiro (parcelas); aqui o
  -- ERRO e que criaria um SEGUNDO projeto. A resposta certa para "abra o
  -- projeto deste pedido" quando ele ja esta aberto e O PROJETO.
  select pp.projeto_id into v_projeto
    from public.pedido_projetos pp
   where pp.espaco_id = v_espaco and pp.pedido_id = p_pedido;
  if found then
    return v_projeto;
  end if;

  -- A receita prevista e a SOMA DAS PARCELAS -- mesma fonte da base da comissao
  -- (o dinheiro que de fato foi lancado), e nao `oportunidades.valor_estimado`.
  select coalesce(sum(pp.valor), 0)
    into v_receita
    from public.pedido_parcelas pp
   where pp.espaco_id = v_espaco and pp.pedido_id = p_pedido;

  select c.nome into v_cliente
    from public.clientes c
   where c.espaco_id = v_espaco and c.id = v_pedido.cliente_id;

  -- `valor_investido = 0`: o custo do projeto NAO EXISTE no handoff -- ele
  -- nasce da execucao (7.4 do mapa). `data_fim = null`: prazo de entrega nao
  -- esta no pedido.
  insert into public.projetos
    (espaco_id, nome, valor_investido, receita_prevista, data_inicio, data_fim)
  values (
    v_espaco,
    'Pedido #' || coalesce(v_pedido.numero::text, '?') || coalesce(' - ' || v_cliente, ''),
    0,
    v_receita,
    current_date,
    null
  )
  returning id into v_projeto;

  insert into public.pedido_projetos (espaco_id, pedido_id, projeto_id, criado_por)
  values (v_espaco, p_pedido, v_projeto, v_uid);

  return v_projeto;
end $$;

comment on function public.abrir_projeto_do_pedido(uuid) is
  'Handoff de vendas para operacoes (5.7): cria UM projeto a partir de um pedido APROVADO e grava o vinculo em pedido_projetos. Devolve o id do projeto -- novo, ou o ja existente no clique duplo. security definer: ler as guardas antes de mexer.';


-- === Bloco G: `comissoes_do_espaco` -- a RPC de leitura (5.6) ===============
-- POR QUE ELA PRECISA DE PRIVILEGIO: `transacoes_select` (0032:271-417) recorta
-- por escopo, e um vendedor de escopo `proprios` NAO VE as transacoes do
-- proprio pedido (quem as criou foi o APROVADOR). Calculado no cliente, o
-- "liberado" do proprio vendedor seria sempre zero -- a tela mentiria para
-- exatamente a pessoa cujo dinheiro esta em jogo.
--
-- ATENCAO -- ELA SO LE. Nenhum insert/update/delete, e o recorte devolvido e
-- estreito (agregado por pedido, nunca o extrato).
create or replace function public.comissoes_do_espaco(p_espaco uuid)
returns table (
  pedido_id         uuid,
  numero            integer,
  cliente           text,
  beneficiario_id   uuid,
  base              numeric,
  percentual        numeric,
  valor             numeric,
  liberado          numeric,
  acima_da_politica boolean,
  cancelada_em      timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_sessao  constant text := U&'sess\00E3o ausente';
  c_sem_vinculo constant text := U&'voc\00EA n\00E3o participa desta empresa';

  v_uid uuid;
begin
  -- GUARDA 1 -- sessao ausente: fail-closed, nunca `return` vazio silencioso.
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception '%', c_sem_sessao using errcode = '28000';
  end if;

  -- GUARDA 2 -- VINCULO ATIVO NO ESPACO PEDIDO. E ELA QUE IMPEDE ESTA FUNCAO DE
  -- SER UM LEITOR UNIVERSAL: `p_espaco` e PARAMETRO, e o parametro so serve
  -- depois desta guarda. Sem ela, `security definer` (que ignora RLS) leria o
  -- faturamento parcelado de QUALQUER empresa da instancia. Mesma defesa que
  -- `membros_do_espaco` usa desde a 0022 -- precedente, nao invencao.
  if not exists (
    select 1 from public.espaco_membros m
     where m.espaco_id = p_espaco and m.usuario_id = v_uid and m.ativo
  ) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;

  -- GUARDA 3 -- o recorte das linhas, com o MESMO predicado da policy de
  -- `pedido_comissoes`: a minha linha sempre, as dos outros so com escopo
  -- `tudo`. Um eixo, uma regra, dois lugares concordando.
  --
  -- O LIBERADO E DERIVADO AQUI, e nunca gravado (D3): a regra do rateio da
  -- comissao pelas parcelas existe UMA UNICA VEZ, dentro desta funcao.
  --   fatia_i = round(V * p_i / B, 2)   para i = 2..n
  --   fatia_1 = V - soma(fatia_2..fatia_n)
  -- O resto vai na PRIMEIRA -- mesma doutrina de `ratearParcelas` e da guarda 8
  -- de aprovar_pedido (0054:620-625). Com B = 0, liberado = 0, sem divisao.
  -- `coalesce` obrigatorio: a RPC NUNCA devolve nulo em `liberado`.
  return query
    select pc.pedido_id,
           p.numero,
           cl.nome,
           pc.beneficiario_id,
           pc.base,
           pc.percentual,
           pc.valor,
           coalesce((
             select sum(case when f.rn = 1
                             then pc.valor - (f.total_bruto - f.bruta)
                             else f.bruta end)
               from (
                 select pp.transacao_id,
                        row_number() over (order by pp.numero) as rn,
                        case when pc.base > 0
                             then round(pc.valor * pp.valor / pc.base, 2)
                             else 0::numeric end as bruta,
                        sum(case when pc.base > 0
                                 then round(pc.valor * pp.valor / pc.base, 2)
                                 else 0::numeric end) over () as total_bruto
                   from public.pedido_parcelas pp
                  where pp.espaco_id = pc.espaco_id and pp.pedido_id = pc.pedido_id
               ) f
               join public.transacoes t on t.id = f.transacao_id
              where t.efetivada
           ), 0)::numeric as liberado,
           pc.acima_da_politica,
           pc.cancelada_em
      from public.pedido_comissoes pc
      join public.pedidos p
        on p.espaco_id = pc.espaco_id and p.id = pc.pedido_id
      left join public.clientes cl
        on cl.espaco_id = p.espaco_id and cl.id = p.cliente_id
     where pc.espaco_id = p_espaco
       and ( pc.beneficiario_id = v_uid
             or p_espaco in (select public.espacos_escopo_tudo()) )
     order by p.numero;
end $$;

comment on function public.comissoes_do_espaco(uuid) is
  'Apuracoes de comissao do espaco (5.6), com o LIBERADO derivado das parcelas ja recebidas -- ele nunca e gravado (D3). Recorte identico ao da policy de pedido_comissoes. NAO soma nada e NAO trata cancelamento: devolve liberado numerico sempre e cancelada_em ao lado.';


-- === Bloco H: `clientes` ganha endereco, e `cliente_documentos` nasce (5.5) =
-- ALTER TABLE ADD COLUMN em tabela PEQUENA e recem-nascida (0052, aplicada em
-- 03/09) -- nao e a operacao que a 0049 evitou para `transacoes`.
-- `numero` e TEXTO e nao integer: "s/n" e "123-A" sao enderecos reais.
alter table public.clientes add column if not exists logradouro  text;
alter table public.clientes add column if not exists numero      text;
alter table public.clientes add column if not exists complemento text;
alter table public.clientes add column if not exists bairro      text;
alter table public.clientes add column if not exists municipio   text;
alter table public.clientes add column if not exists uf          text;
alter table public.clientes add column if not exists cep         text;

-- Os dois `check`, no MESMO molde idempotente dos blocos C e D (e nao
-- `exception when duplicate_object`: os dois padroes funcionam, usar os dois no
-- mesmo arquivo convida o terceiro). Ambos ACEITAM NULO -- cadastro incompleto e
-- estado legitimo; o CEP e gravado SEM MASCARA, pelo mesmo motivo que o CNPJ do
-- espaco e normalizado antes de gravar (0054:1243-1247).
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'clientes_uf_valida') then
    alter table public.clientes
      add constraint clientes_uf_valida check (uf is null or uf ~ '^[A-Z]{2}$');
  end if;

  if not exists (select 1 from pg_constraint where conname = 'clientes_cep_valido') then
    alter table public.clientes
      add constraint clientes_cep_valido check (cep is null or cep ~ '^[0-9]{8}$');
  end if;
end $$;

-- O documento mora em TABELA IRMA, e nao em coluna de `clientes`: RLS e por
-- LINHA, nao por coluna (CLAUDE.md), e `clientes_select` libera a linha inteira
-- para todo membro (0052:218-221). Pondo o documento numa linha SEPARADA, o
-- recorte por linha passa a ser exatamente o recorte que se queria -- a mesma
-- jogada da 0021 com `tentativas_cpf`.
create table if not exists public.cliente_documentos (
  espaco_id  uuid        not null references public.espacos (id) on delete cascade,
  cliente_id uuid        not null,
  -- Normalizado pelo gatilho: so alfanumerico, MAIUSCULO -- identico ao que
  -- `criar_espaco_empresa` faz com o CNPJ (0054:1247).
  documento  text        not null,
  tipo       text        not null check (tipo in ('cpf', 'cnpj')),
  criado_em  timestamptz not null default now(),
  primary key (espaco_id, cliente_id),
  constraint cliente_documentos_nao_vazio check (length(btrim(documento)) > 0)
);

comment on table public.cliente_documentos is
  'CPF/CNPJ do cliente (setor 5 do mapa, microprocesso 5.5). Tabela irma de clientes porque RLS e por LINHA, nao por coluna: aqui a leitura e so de quem tem escopo tudo. Divida 78 fechada.';

do $$
begin
  if not exists (select 1 from pg_constraint
                  where conname = 'fk_cliente_documento_cliente') then
    alter table public.cliente_documentos
      add constraint fk_cliente_documento_cliente
      foreign key (espaco_id, cliente_id) references public.clientes (espaco_id, id)
      on delete cascade;
  end if;
end $$;

-- Dois clientes com o mesmo CNPJ na mesma empresa e quase sempre duplicata.
-- POR ESPACO, e nao global: a mesma pessoa pode ser cliente de duas empresas.
create unique index if not exists uq_cliente_documento_por_espaco
  on public.cliente_documentos (espaco_id, documento);

-- A VALIDACAO DO DOCUMENTO -- GATILHO, E NAO CHECK, e o motivo e concreto:
-- `cpf_dv_valido` (0021:306) e `cnpj_dv_valido` (0022:425) tem
-- `revoke all ... from authenticated` (0021:357, 0022:476). Um `check` que as
-- chamasse seria avaliado com o privilegio de QUEM ESCREVE e morreria com 42501
-- para todo usuario comum. O gatilho `security definer` roda como `postgres` e
-- alcanca as duas.
create or replace function public.cliente_documento_valido()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- Texto acentuado em CONSTANTE, e nunca no RAISE: `raise exception U&'...'`
  -- NAO COMPILA (42601). Molde 0054:372-377.
  c_msg_dv  constant text := U&'Documento inv\00E1lido: d\00EDgito verificador n\00E3o confere';
  c_msg_tam constant text := U&'Documento inv\00E1lido: tamanho incompat\00EDvel com o tipo';
begin
  -- NORMALIZA ANTES DE VALIDAR: so alfanumerico, maiusculo (molde 0054:1247).
  -- Se alguem trocar a ordem, o DV e calculado sobre a string COM MASCARA e
  -- nada passa.
  new.documento := upper(regexp_replace(new.documento, '[^a-zA-Z0-9]', '', 'g'));

  if new.tipo = 'cpf' then
    if length(new.documento) <> 11 then
      raise exception '%', c_msg_tam using errcode = '22023';
    end if;
    if not coalesce(public.cpf_dv_valido(new.documento), false) then
      raise exception '%', c_msg_dv using errcode = '22023';
    end if;
  else
    if length(new.documento) <> 14 then
      raise exception '%', c_msg_tam using errcode = '22023';
    end if;
    if not coalesce(public.cnpj_dv_valido(new.documento), false) then
      raise exception '%', c_msg_dv using errcode = '22023';
    end if;
  end if;

  return new;
end $$;

comment on function public.cliente_documento_valido() is
  'BEFORE INSERT OR UPDATE em cliente_documentos: normaliza (so alfanumerico, maiusculo) e valida o digito verificador, recusando com 22023. E gatilho e nao check porque cpf_dv_valido/cnpj_dv_valido tem revoke para authenticated.';

create or replace trigger trg_cliente_documento_valido
  before insert or update on public.cliente_documentos
  for each row execute function public.cliente_documento_valido();

-- A MARCA DE EXISTENCIA. Diz SE existe documento, nunca QUAL. Quem nao pode ver
-- o documento pode saber que ele existe -- e essa e a diferenca entre "sem
-- acesso a este dado" e "sem documento cadastrado". Sem ela a tela teria de
-- adivinhar a permissao inspecionando o cargo no frontend.
alter table public.clientes
  add column if not exists tem_documento boolean not null default false;

comment on column public.clientes.tem_documento is
  'Marca de existencia do documento, mantida SO por cliente_documento_marca(). Fora das listas de grant de update e insert -- uma coluna que o cliente pudesse escrever mentiria.';

create or replace function public.cliente_documento_marca()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    update public.clientes set tem_documento = false
     where espaco_id = old.espaco_id and id = old.cliente_id;
    return old;
  end if;

  update public.clientes set tem_documento = true
   where espaco_id = new.espaco_id and id = new.cliente_id;
  return new;
end $$;

comment on function public.cliente_documento_marca() is
  'AFTER INSERT OR DELETE em cliente_documentos: mantem clientes.tem_documento. security definer porque a marca e escrita em nome de quem nao tem grant nessa coluna.';

create or replace trigger trg_cliente_documento_marca
  after insert or delete on public.cliente_documentos
  for each row execute function public.cliente_documento_marca();

-- O GRANT FINO, DEPOIS DO MARTELO (cuidado herdado 4). ATENCAO: NAO e
-- `revoke update (tem_documento)` -- a 0052:269 concedeu `update` na TABELA
-- INTEIRA, e revogar uma COLUNA sob grant de tabela NAO TEM EFEITO no Postgres.
-- O caminho e o da 0021:215-218: derrubar o amplo e reconceder a LISTA.
--
-- ATENCAO -- ESTAS DUAS LISTAS SAO A COISA MAIS FACIL DE ERRAR DESTA MIGRATION,
-- E O ERRO E SILENCIOSO NOS DOIS SENTIDOS:
--  - esquecer uma coluna de endereco -> o cadastro para de salvar aquele campo,
--    com 42501, e so aparece quando alguem tenta editar;
--  - incluir `tem_documento` -> a marca vira escrivel e a distincao entre "sem
--    acesso a este dado" e "sem documento cadastrado" passa a poder MENTIR.
-- `update` tem ONZE colunas; `insert` tem DOZE (as mesmas + `espaco_id`, porque
-- criar cliente exige dizer em qual empresa, mas MOVER um cliente de empresa
-- nao e operacao que exista -- mesma assimetria de 0021:215-218).
-- Ficam FORA DAS DUAS: `id` e `criado_em` (tem default) e `tem_documento`.
-- FECHAR SO O `update` NAO BASTA: criar cliente ja e a operacao em que se
-- escolheria o valor.
--
-- FRAGILIDADE HERDADA, a mesma da 0021: um `grant ... on all tables` futuro
-- devolve o update de tabela cheia e desfaz este bloco SEM ERRO NENHUM. O aviso
-- literal de 0021:212-214 vale aqui: reaplicar a 0055 se a 0016 rodar de novo.
revoke update on table public.clientes from authenticated;
revoke update on table public.clientes from anon;
grant update (nome, email, telefone, observacoes,
              logradouro, numero, complemento, bairro, municipio, uf, cep)
  on table public.clientes to authenticated;

revoke insert on table public.clientes from authenticated;
revoke insert on table public.clientes from anon;
grant insert (espaco_id, nome, email, telefone, observacoes,
              logradouro, numero, complemento, bairro, municipio, uf, cep)
  on table public.clientes to authenticated;


-- === Bloco I: RLS das cinco tabelas novas ===================================
alter table public.vendas_politica      enable row level security;
alter table public.vendas_comissionados enable row level security;
alter table public.pedido_comissoes     enable row level security;
alter table public.pedido_projetos      enable row level security;
alter table public.cliente_documentos   enable row level security;

-- 1. `vendas_politica` -- LER todo membro (o teto PRECISA ser legivel por quem
--    cria pedido, senao a tela nao tem como avisar), ESCREVER so o dono.
drop policy if exists vendas_politica_select on public.vendas_politica;
create policy vendas_politica_select on public.vendas_politica
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));

drop policy if exists vendas_politica_insert on public.vendas_politica;
create policy vendas_politica_insert on public.vendas_politica
  for insert to authenticated
  with check (espaco_id in (select public.espacos_meus_como_dono()));

-- USING e WITH CHECK explicitos: blindagem para quando o USING mudar, nao
-- conserto (CLAUDE.md). Molde literal de 0052:228-235.
drop policy if exists vendas_politica_update on public.vendas_politica;
create policy vendas_politica_update on public.vendas_politica
  for update to authenticated
  using      (espaco_id in (select public.espacos_meus_como_dono()))
  with check (espaco_id in (select public.espacos_meus_como_dono()));

drop policy if exists vendas_politica_delete on public.vendas_politica;
create policy vendas_politica_delete on public.vendas_politica
  for delete to authenticated
  using (espaco_id in (select public.espacos_meus_como_dono()));

-- 2. `vendas_comissionados` -- LER a MINHA linha sempre; as dos outros so com
--    escopo `tudo` (que ja inclui o dono, 0032:129-130). ESCREVER so o dono.
drop policy if exists vendas_comissionados_select on public.vendas_comissionados;
create policy vendas_comissionados_select on public.vendas_comissionados
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and ( usuario_id = (select auth.uid())
          or espaco_id in (select public.espacos_escopo_tudo()) )
  );

drop policy if exists vendas_comissionados_insert on public.vendas_comissionados;
create policy vendas_comissionados_insert on public.vendas_comissionados
  for insert to authenticated
  with check (espaco_id in (select public.espacos_meus_como_dono()));

drop policy if exists vendas_comissionados_update on public.vendas_comissionados;
create policy vendas_comissionados_update on public.vendas_comissionados
  for update to authenticated
  using      (espaco_id in (select public.espacos_meus_como_dono()))
  with check (espaco_id in (select public.espacos_meus_como_dono()));

drop policy if exists vendas_comissionados_delete on public.vendas_comissionados;
create policy vendas_comissionados_delete on public.vendas_comissionados
  for delete to authenticated
  using (espaco_id in (select public.espacos_meus_como_dono()));

-- 3. `pedido_comissoes` -- UMA policy, e ela e de SELECT. NENHUMA de escrita, de
--    proposito: so o gatilho do Bloco E escreve aqui. Molde LITERAL de
--    `pedido_parcelas` (0054:1049-1062), pelo mesmo motivo -- uma comissao
--    editavel a mao e a porta lateral para mudar quanto a empresa deve.
drop policy if exists pedido_comissoes_select on public.pedido_comissoes;
create policy pedido_comissoes_select on public.pedido_comissoes
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and ( beneficiario_id = (select auth.uid())
          or espaco_id in (select public.espacos_escopo_tudo()) )
  );

-- 4. `pedido_projetos` -- ler todo membro (o vinculo em si nao e sensivel: todo
--    mundo ja ve o pedido e ja ve o projeto), escrever NINGUEM.
drop policy if exists pedido_projetos_select on public.pedido_projetos;
create policy pedido_projetos_select on public.pedido_projetos
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));

-- 5. `cliente_documentos` -- a unica com LEITURA RECORTADA: so quem ja ve TUDO
--    da empresa. O `espacos_meus` e redundante (`espacos_escopo_tudo` ja exige
--    vinculo ativo, 0032:127-128) e fica como blindagem.
drop policy if exists cliente_documentos_select on public.cliente_documentos;
create policy cliente_documentos_select on public.cliente_documentos
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and espaco_id in (select public.espacos_escopo_tudo())
  );

drop policy if exists cliente_documentos_insert on public.cliente_documentos;
create policy cliente_documentos_insert on public.cliente_documentos
  for insert to authenticated
  with check (espaco_id in (select public.espacos_meus_como_dono()));

drop policy if exists cliente_documentos_update on public.cliente_documentos;
create policy cliente_documentos_update on public.cliente_documentos
  for update to authenticated
  using      (espaco_id in (select public.espacos_meus_como_dono()))
  with check (espaco_id in (select public.espacos_meus_como_dono()));

drop policy if exists cliente_documentos_delete on public.cliente_documentos;
create policy cliente_documentos_delete on public.cliente_documentos
  for delete to authenticated
  using (espaco_id in (select public.espacos_meus_como_dono()));


-- === Bloco J: grants, e eles vao DEPOIS de qualquer martelo =================
-- A 0016 fez `grant ... on all tables ... to authenticated`. Qualquer
-- reexecucao dela (ou do bloco de grants do schema.sql) desfaz revoke feito
-- antes. Regra do CLAUDE.md: grant fino sempre DEPOIS do martelo.
grant select, insert, update, delete on public.vendas_politica      to authenticated;
grant select, insert, update, delete on public.vendas_comissionados to authenticated;
grant select, insert, update, delete on public.cliente_documentos   to authenticated;
grant select                         on public.pedido_comissoes     to authenticated;
grant select                         on public.pedido_projetos      to authenticated;

-- CINTO E SUSPENSORIO nas duas tabelas seladas. O Bloco 0 ja as fez nascerem
-- sem escrita, entao estes dois revokes sao NO-OP hoje -- e e exatamente por
-- isso que ficam: se alguem reordenar a migration e o Bloco 0 cair depois dos
-- `create table`, ESTES revokes sao a diferenca entre a tabela selada e uma
-- repeticao literal do defeito de `pedido_parcelas`.
revoke insert, update, delete on public.pedido_comissoes from authenticated;
revoke insert, update, delete on public.pedido_projetos  from authenticated;

revoke all on public.vendas_politica      from anon;
revoke all on public.vendas_comissionados from anon;
revoke all on public.pedido_comissoes     from anon;
revoke all on public.pedido_projetos      from anon;
revoke all on public.cliente_documentos   from anon;

-- OS PRIVILEGIOS DAS FUNCOES, e sem eles a assercao 4 do Bloco K DERRUBA ESTA
-- MIGRATION: toda funcao nasce com EXECUTE para PUBLIC (default do Postgres, e
-- nao ha `alter default privileges` neste repo que o desligue).
--
-- As de GATILHO: ninguem executa como RPC. Gatilho roda como dono da tabela.
revoke all on function public.apurar_pedido_aprovado()   from public, anon, authenticated;
revoke all on function public.cliente_documento_valido() from public, anon, authenticated;
revoke all on function public.cliente_documento_marca()  from public, anon, authenticated;

-- As DUAS que o cliente chama: fecha tudo, abre so para `authenticated`.
-- A ORDEM IMPORTA (revoke antes do grant) -- licao que a 0046 teve de existir
-- para consertar (0047:52-56, repetida em 0054:709-711). Assinatura COMPLETA:
-- sem ela o comando falha se houver sobrecarga.
revoke all on function public.abrir_projeto_do_pedido(uuid) from public, anon, authenticated;
revoke all on function public.comissoes_do_espaco(uuid)     from public, anon, authenticated;
grant execute on function public.abrir_projeto_do_pedido(uuid) to authenticated;
grant execute on function public.comissoes_do_espaco(uuid)     to authenticated;


-- === Bloco K: auto-verificacao ==============================================
-- Molde de 0054:1322-1385 e 0047:150-196. Aplicar migration NAO E PROVA de que
-- ela fez efeito -- a 0018 respondeu COMMIT ok e nao mudou nada (CLAUDE.md).
do $$
declare
  v_n     int;
  v_pol   int;
  v_tab   text;
  v_verbo text;
  v_acl   text;
begin
  -- 1. as cinco tabelas novas existem e tem RLS ligada.
  foreach v_tab in array array['vendas_politica', 'vendas_comissionados',
                               'pedido_comissoes', 'pedido_projetos',
                               'cliente_documentos'] loop
    select count(*) into v_n
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relname = v_tab and c.relrowsecurity;
    if v_n <> 1 then
      raise exception '0055: tabela % ausente ou sem RLS', v_tab;
    end if;
  end loop;

  -- 2 e 3. as duas tabelas SELADAS tem UMA policy cada, e ela e de select.
  --    E a contagem que a 0054:1370-1375 usa para pedido_parcelas, e e A
  --    PROTECAO REAL.
  foreach v_tab in array array['pedido_comissoes', 'pedido_projetos'] loop
    select count(*) into v_pol
      from pg_policies where schemaname = 'public' and tablename = v_tab;
    if v_pol <> 1 then
      raise exception '0055: % tem de ter UMA policy (select), achei %', v_tab, v_pol;
    end if;
    select count(*) into v_pol
      from pg_policies where schemaname = 'public' and tablename = v_tab and cmd = 'SELECT';
    if v_pol <> 1 then
      raise exception '0055: a unica policy de % tem de ser de SELECT', v_tab;
    end if;
  end loop;

  -- 4. as funcoes novas existem, e os DOIS GRUPOS tem regras OPOSTAS.
  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('apurar_pedido_aprovado', 'cliente_documento_valido',
                       'cliente_documento_marca', 'abrir_projeto_do_pedido',
                       'comissoes_do_espaco');
  if v_n <> 5 then
    raise exception '0055: esperava as 5 funcoes da fase, achei %', v_n;
  end if;

  -- 4a. as duas chamadas pelo cliente: EXECUTE para authenticated, e nada para
  --     PUBLIC/anon.
  select count(*) into v_n
    from information_schema.routine_privileges
   where routine_schema = 'public'
     and routine_name in ('abrir_projeto_do_pedido', 'comissoes_do_espaco')
     and grantee in ('PUBLIC', 'anon');
  if v_n <> 0 then
    raise exception '0055 repetiu o erro da 0046: PUBLIC/anon com EXECUTE (% linhas)', v_n;
  end if;

  select count(*) into v_n
    from information_schema.routine_privileges
   where routine_schema = 'public'
     and routine_name in ('abrir_projeto_do_pedido', 'comissoes_do_espaco')
     and grantee = 'authenticated';
  if v_n <> 2 then
    raise exception '0055 incompleta: esperava 2 grants para authenticated, achei %', v_n;
  end if;

  -- 4b. as de gatilho: NENHUM execute para authenticated/PUBLIC/anon.
  select count(*) into v_n
    from information_schema.routine_privileges
   where routine_schema = 'public'
     and routine_name in ('apurar_pedido_aprovado', 'cliente_documento_valido',
                          'cliente_documento_marca')
     and grantee in ('PUBLIC', 'anon', 'authenticated');
  if v_n <> 0 then
    raise exception '0055: funcao de gatilho com EXECUTE concedido (% linhas)', v_n;
  end if;

  -- 5. os TRES gatilhos existem.
  select count(*) into v_n
    from pg_trigger t join pg_class c on c.oid = t.tgrelid
   where not t.tgisinternal
     and ( (c.relname = 'pedidos'            and t.tgname = 'trg_pedido_apura')
        or (c.relname = 'cliente_documentos' and t.tgname = 'trg_cliente_documento_valido')
        or (c.relname = 'cliente_documentos' and t.tgname = 'trg_cliente_documento_marca') );
  if v_n <> 3 then
    raise exception '0055: esperava os 3 gatilhos da fase, achei %', v_n;
  end if;

  -- 5a. E `clientes.tem_documento` NAO E ESCRIVEL por `authenticated` -- a
  --     marca que mente e pior que marca nenhuma.
  if has_column_privilege('authenticated', 'public.clientes', 'tem_documento', 'update')
     or has_column_privilege('authenticated', 'public.clientes', 'tem_documento', 'insert') then
    raise exception '0055: clientes.tem_documento ficou escrivel por authenticated';
  end if;
  -- ANCORA POSITIVA na mesma verificacao: o cadastro continua inteiro. Um
  -- revoke largo demais (que quebrasse a tela de Comercial) passaria pelo teste
  -- acima sem ninguem notar.
  if not has_column_privilege('authenticated', 'public.clientes', 'municipio', 'update')
     or not has_column_privilege('authenticated', 'public.clientes', 'espaco_id', 'insert') then
    raise exception '0055: o grant de coluna de clientes ficou estreito demais';
  end if;

  -- 6. o enum `permissao_cargo` continua com DEZ valores (prova negativa de que
  --    esta fase nao acrescentou verbo), e `aprovar_desconto` continua entre
  --    eles (ancora positiva na mesma verificacao).
  select count(*) into v_n from unnest(enum_range(null::public.permissao_cargo));
  if v_n <> 10 then
    raise exception '0055: o enum permissao_cargo mudou de tamanho (% valores)', v_n;
  end if;
  if not ('aprovar_desconto'::public.permissao_cargo
          = any (enum_range(null::public.permissao_cargo))) then
    raise exception '0055: aprovar_desconto sumiu do enum';
  end if;

  -- 7. OS PRIVILEGIOS DO BLOCO 0, com AS DUAS PERNAS, nas tres tabelas seladas.
  foreach v_tab in array array['pedido_parcelas', 'pedido_comissoes',
                               'pedido_projetos'] loop
    -- ANCORA POSITIVA: `authenticated` TEM `select`. Sem esta perna, um
    -- `revoke all` acidental passaria verde e quebraria a leitura do app.
    if not has_table_privilege('authenticated', 'public.' || v_tab, 'select') then
      raise exception '0055: authenticated perdeu o select em %', v_tab;
    end if;
    -- PERNA NEGATIVA: nada de escrita, e `anon` nao le.
    foreach v_verbo in array array['insert', 'update', 'delete'] loop
      if has_table_privilege('authenticated', 'public.' || v_tab, v_verbo) then
        raise exception '0055: authenticated tem % em % -- o Bloco 0 nao pegou',
          v_verbo, v_tab;
      end if;
    end loop;
    if has_table_privilege('anon', 'public.' || v_tab, 'select') then
      raise exception '0055: anon tem select em %', v_tab;
    end if;
  end loop;

  -- 8. A CAUSA RAIZ, e nao so o caso particular: o DEFAULT PRIVILEGES ficou como
  --    o Bloco 0 pediu. ESTA E A ASSERCAO QUE A 0054 NAO TINHA -- se existisse
  --    la, o defeito de `pedido_parcelas` teria abortado a migration em vez de
  --    virar auditoria depois de ja estar em producao.
  --    ATENCAO ao escopo: em PRODUCAO existem DOIS default ACL de tabela em
  --    `public` -- o do papel `postgres` (o nosso, que o Bloco 0 altera) e um
  --    do `supabase_admin` (da plataforma, que nao e nosso e nao mexemos).
  --    No PGlite so existe o primeiro, entao uma assercao que exigisse "um so"
  --    passa no teste e DERRUBA a migration em producao -- foi o que aconteceu
  --    na primeira tentativa de aplicar, em 04/09. A assercao mira o papel.
  --    O default do `supabase_admin` continua concedendo escrita a tabela que
  --    ELE cria; nenhuma migration deste repo cria tabela por aquele papel.
  select count(*) into v_n
    from pg_default_acl d
    cross join unnest(d.defaclacl) as acl
   where d.defaclnamespace = 'public'::regnamespace
     and d.defaclobjtype = 'r'
     and d.defaclrole = 'postgres'::regrole
     and acl::text like 'authenticated=%';
  if v_n <> 1 then
    raise exception '0055: esperava 1 default ACL de authenticated do papel postgres, achei %', v_n;
  end if;

  select split_part(split_part(acl::text, '=', 2), '/', 1) into v_acl
    from pg_default_acl d
    cross join unnest(d.defaclacl) as acl
   where d.defaclnamespace = 'public'::regnamespace
     and d.defaclobjtype = 'r'
     and d.defaclrole = 'postgres'::regrole
     and acl::text like 'authenticated=%';
  if position('r' in v_acl) = 0 then
    raise exception '0055: o default privilege de authenticated perdeu o select (%)', v_acl;
  end if;
  if position('a' in v_acl) > 0 or position('w' in v_acl) > 0
     or position('d' in v_acl) > 0 then
    raise exception '0055: tabela nova ainda nasce escrivel por authenticated (%)', v_acl;
  end if;
end $$;
