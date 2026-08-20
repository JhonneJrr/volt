-- ============================================================================
-- 0031 -- O vinculo pessoa<->cargo/setor, e o setor da transacao
-- Fase Empresa 2B, Onda 1. Spec D9.
-- ----------------------------------------------------------------------------
-- ## FK COMPOSTA, e por que ela nao e preciosismo
-- `cargo_id uuid references cargos(id)` sozinho deixaria vincular um membro da
-- Acme a um cargo da concorrente -- o banco aceitaria, e a permissao daquele
-- cargo passaria a valer aqui. E a mesma classe que a Fase 19 fechou nas 6
-- tabelas financeiras (UNIQUE + FK composta). Os indices alvo nascem na 0030.
--
-- ## Setor NULO e estado legitimo -- e o plano diz onde ele aparece
-- A spec (D9) diz "lancamento nunca fica sem setor". Na pratica ha TRES casos
-- em que o nulo e correto, e o plano os declara em vez de fingir que preenche:
--   1. espaco PESSOAL -- la todos sao `dono`, o escopo e sempre 'tudo', e nada
--      filtra por setor. Forcar setor ali criaria cadastro que a pessoa fisica
--      nunca pediu, e a propriedade que esta fase mais precisa preservar e: o
--      Volt que ja esta no ar nao piora;
--   2. autor SEM setor -- tipicamente o proprio dono da empresa (0029:338-339
--      insere o vinculo dele sem setor);
--   3. empresa que ainda nao criou nenhum setor -- que e o caminho PADRAO,
--      porque a entrevista de primeiro login e a Task 9, na Onda 2, cortavel.
--
-- Por isso a 0032 trata `setor_id is null` como VISIVEL dentro do espaco --
-- mas SO no caso 3 (empresa sem nenhum setor cadastrado), via a funcao
-- `espacos_sem_setor()`. NAO no caso 2 (autor sem setor, tipicamente o
-- dono): a revisao de 2026-08-20 (achado C1) mediu que tratar TODO
-- `setor_id` nulo como visivel -- a forma original desta nota, sem NENHUM
-- gate -- expunha pro-labore, folha e fornecedor a qualquer funcionario,
-- inclusive escopo 'proprios'. O gate `espacos_sem_setor()` existe
-- exatamente para diferenciar os dois casos. Nota de precisao (achado da
-- re-revisao de 2026-08-20, sinalizado por ambiguidade de pronome nesta
-- mesma frase numa versao anterior): SEM NENHUMA visibilidade para
-- `setor_id` nulo -- nem gate, nem perna alguma -- o caso 3 esconderia todo
-- o historico da empresa no dia em que o admin criasse o primeiro setor, um
-- sumico silencioso, a falha mais dificil de perceber; COM visibilidade mas
-- SEM o gate (a perna crua `or setor_id is null`, a forma pre-C1), o nulo do
-- caso 2 -- o do dono -- vira publico. Ver o cabecalho da 0032 (achado C1)
-- para o mecanismo exato.
--
-- ## O BACKFILL DO BLOCO D ESCREVE ZERO LINHAS NA PRIMEIRA APLICACAO
-- Por construcao, nao por acidente: `espaco_membros.setor_id` nasce vazio no
-- bloco A DESTA migration, e `setores` nasce vazia na 0030. Ele existe para a
-- reaplicacao e para o caso de alguem popular setores por fora. Nao espere
-- rowCount > 0 no ensaio a seco -- zero e o resultado certo.
-- (Achados B3 e RAIZ B da auditoria de 2026-08-20.)
--
-- ## O gatilho e BEFORE INSERT, e le `auth.uid()` -- nao a coluna criado_por
-- `criado_por` tem default `auth.uid()` (0023), entao no BEFORE ele pode ainda
-- nao estar materializado quando o app omite a coluna. Ler a sessao e a fonte
-- confiavel; e a mesma pessoa por construcao (a policy de INSERT da 0024 exige
-- `criado_por = auth.uid()`).
--
-- Idempotente. Aplicar instrucao por instrucao, em BEGIN/COMMIT, com backup:
-- o backfill do bloco D ESCREVE em `transacoes`, que e a tabela mais cheia.
-- ============================================================================


-- === Bloco A: colunas de `espaco_membros` ====================================
alter table public.espaco_membros add column if not exists cargo_id uuid;
alter table public.espaco_membros add column if not exists setor_id uuid;
alter table public.espaco_membros add column if not exists ativo boolean not null default true;

comment on column public.espaco_membros.ativo is
  'Desligar NAO apaga (spec D5): o membro fica false, esmaecido na lista, e os '
  'lancamentos dele permanecem com autoria.';

-- `on delete set null (cargo_id)` -- FORMA DE LISTA DE COLUNAS, PG 15+.
-- Sem a lista, o SET NULL anula TODAS as colunas da FK, inclusive `espaco_id`,
-- que e NOT NULL e parte da PK (0022:128,132) -- entao apagar um cargo em uso
-- estouraria 23502, e como `cargos_delete` da 0030 permite DELETE ao dono, o
-- erro apareceria na primeira vez que ele tentasse limpar o cadastro.
-- O padrao ja esta escrito neste repo: 0016_fase19_fk_composta_deny_default.sql:53.
do $$ begin
  alter table public.espaco_membros
    add constraint fk_membro_cargo
    foreign key (espaco_id, cargo_id) references public.cargos (espaco_id, id)
    on delete set null (cargo_id);
exception when duplicate_object then null;
end $$;

do $$ begin
  alter table public.espaco_membros
    add constraint fk_membro_setor
    foreign key (espaco_id, setor_id) references public.setores (espaco_id, id)
    on delete set null (setor_id);
exception when duplicate_object then null;
end $$;


-- === Bloco B: coluna de `transacoes` =========================================
alter table public.transacoes add column if not exists setor_id uuid;

comment on column public.transacoes.setor_id is
  'Setor dono do lancamento -- a coluna que o recorte de visibilidade compara. '
  'NULO no espaco pessoal, por desenho (ver o cabecalho).';

do $$ begin
  alter table public.transacoes
    add constraint fk_transacao_setor
    foreign key (espaco_id, setor_id) references public.setores (espaco_id, id)
    on delete set null (setor_id);
exception when duplicate_object then null;
end $$;

-- Este indice serve a MANUTENCAO DA FK acima: sem ele, cada `delete from
-- setores` varre `transacoes` inteira para aplicar o SET NULL.
-- NAO e para a policy: o sublink IN sob OR vira SubPlan hasheado e nao usa
-- indice. (A primeira versao deste plano afirmava o contrario -- achado B4 da
-- auditoria de 2026-08-20.)
create index if not exists idx_transacoes_espaco_setor
  on public.transacoes (espaco_id, setor_id);


-- === Bloco C: o gatilho que preenche ==========================================
create or replace function public.preencher_setor_da_transacao()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pessoal boolean;
begin
  if new.setor_id is not null then
    return new;
  end if;

  select e.pessoal into v_pessoal from public.espacos e where e.id = new.espaco_id;
  if coalesce(v_pessoal, true) then
    return new;   -- espaco pessoal: nulo e o estado correto
  end if;

  -- O setor do AUTOR, e SO ele (spec D9:225). Se o autor nao tem setor, a
  -- linha fica com setor nulo -- e isso e o estado CORRETO.
  --
  -- NAO cair para "o primeiro setor do espaco": essa e a regra do BACKFILL
  -- (D9:230), nao a do gatilho, e copia-la para ca inverte exatamente o
  -- recorte que esta fase existe para criar. O DONO nunca tem setor (a
  -- 0029:338-339 insere o vinculo dele sem `setor_id`), entao TODO lancamento
  -- dele -- folha, pro-labore, fornecedor -- cairia no setor mais antigo e
  -- ficaria visivel a quem tem escopo 'setor' ali dentro.
  -- (Achado B1 da auditoria de 2026-08-20.)
  select m.setor_id into new.setor_id
    from public.espaco_membros m
   where m.espaco_id = new.espaco_id
     and m.usuario_id = (select auth.uid());

  return new;
end $$;

comment on function public.preencher_setor_da_transacao() is
  'BEFORE INSERT em transacoes: herda o setor de quem lancou. Setor nulo e '
  'estado legitimo -- autor sem setor (o dono, por exemplo) e espaco pessoal. '
  'Linha com setor nulo e visivel a quem tem escopo tudo e ao proprio autor.';

drop trigger if exists trg_preencher_setor on public.transacoes;
create trigger trg_preencher_setor
  before insert on public.transacoes
  for each row execute function public.preencher_setor_da_transacao();


-- === Bloco D: backfill ========================================================
-- Mesma regra do gatilho (spec D9): cada linha existente herda o setor de
-- `criado_por`; o que sobrar cai no primeiro setor do espaco. Espaco pessoal
-- nao e tocado.
update public.transacoes t
   set setor_id = m.setor_id
  from public.espaco_membros m, public.espacos e
 where m.espaco_id = t.espaco_id
   and m.usuario_id = t.criado_por
   and e.id = t.espaco_id
   and e.pessoal = false
   and t.setor_id is null
   and m.setor_id is not null;

update public.transacoes t
   set setor_id = (
     select s.id from public.setores s
      where s.espaco_id = t.espaco_id
      order by s.criado_em, s.id limit 1
   )
  from public.espacos e
 where e.id = t.espaco_id
   and e.pessoal = false
   and t.setor_id is null;


-- === Bloco E: medicao do ensaio a seco =======================================
-- Padrao do Bloco F da 0029 (raise notice, so MEDE e REPORTA -- nenhuma linha
-- muda aqui). Conta quantos lancamentos de espaco NAO-PESSOAL ficam com
-- `setor_id` nulo DEPOIS do backfill acima -- os dois estados legitimos que
-- chegam a esse resultado sao "autor sem setor" (o dono, tipicamente) e
-- "espaco sem nenhum setor cadastrado" (o caminho PADRAO em producao, ate a
-- Task 9 existir). O numero fica conhecido ANTES do apply em producao, no
-- ensaio a seco, em vez de ser descoberto por acidente depois.
do $$
declare
  v_n int;
begin
  select count(*) into v_n
    from public.transacoes t
    join public.espacos e on e.id = t.espaco_id
   where e.pessoal = false
     and t.setor_id is null;

  raise notice '0031: % transacao(oes) de espaco nao-pessoal com setor_id nulo apos o backfill (autor sem setor, ou espaco sem setor cadastrado -- ambos legitimos)', v_n;
end $$;
