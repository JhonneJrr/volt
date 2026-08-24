-- ============================================================================
-- 0037 -- Orcamento por centro de custo
-- Fase Empresa 2B, Onda 2. Microprocessos 2.1 e 2.6.
-- ----------------------------------------------------------------------------
-- ## Estado real medido em producao ANTES desta migration (nao o do plano)
-- `orcamentos` NAO tem mais `usuario_id` -- a 0024 ja renomeou para
-- `espaco_id` (rename de coluna, nao drop/recreate: a UNIQUE existente
-- continuou valendo, so trocou de colunas por baixo). Colunas hoje: `id`,
-- `espaco_id`, `categoria_id`, `mes_referencia`, `limite`, `criado_em`,
-- `atualizado_em`. `orcamentos_categoria_fkey` JA e composta
-- `(espaco_id, categoria_id) -> categorias(espaco_id, id)` (0016) -- o
-- precedente direto para a FK composta de setor abaixo. A UNIQUE atual e
-- `(espaco_id, categoria_id, mes_referencia)`, com o nome historico
-- `orcamentos_usuario_id_categoria_id_mes_referencia_key` (sobrevivente do
-- rename da 0024 -- nome de constraint nao acompanha `rename column`).
-- Populacao medida: 3 orcamentos, 1 setor (`carros`), 0 duplicata possivel
-- (a UNIQUE atual ja garante isso na trinca existente).
--
-- ## FK COMPOSTA, mesma razao da 0031
-- `setor_id uuid references setores(id)` sozinho deixaria um orcamento da
-- Acme apontar para um setor da concorrente -- o banco aceitaria, e a
-- policy de escopo (que compara `setor_id` contra `meus_setores()`, sem
-- checar o espaco do setor) passaria a vazar orcamento entre empresas. A FK
-- composta amarra "mesmo espaco" no catalogo, nao em disciplina de app.
-- `on delete set null (setor_id)` usa a FORMA DE LISTA DE COLUNAS (PG15+):
-- sem ela, apagar um setor em uso anularia TODAS as colunas da FK, inclusive
-- `espaco_id`, que e NOT NULL -- estourando 23502 na primeira tentativa do
-- dono de limpar o cadastro de setores. Precedente: 0031 (`fk_membro_setor`,
-- `fk_transacao_setor`), que documenta o mesmo raciocinio.
--
-- 🔴 INTERACAO DELIBERADA com a UNIQUE NULLS NOT DISTINCT do Bloco B: se o
-- setor apagado tinha um orcamento para (categoria, mes) e JA EXISTE um
-- orcamento "sem centro definido" (`setor_id` nulo) para a MESMA categoria/mes,
-- o `SET NULL` faria as duas linhas colidirem -- e a UNIQUE aborta o DELETE
-- inteiro com `23505`. DECISAO: aceitar esse comportamento tipo `restrict`,
-- em vez de trocar para `on delete cascade` (que apagaria dado de
-- planejamento financeiro sem o dono pedir -- pior que um DELETE que falha
-- com erro claro e pede para o dono resolver a duplicata a mao primeiro).
-- Provado nos dois sentidos em `migration-0037.spec.ts`: apagar um setor SEM
-- colisao continua fazendo SET NULL normalmente; apagar um QUE colidiria
-- aborta com `23505` e o setor continua existindo.
--
-- ## `setor_id` nulo -- DOIS casos legitimos, DIFERENTES dos de `transacoes`
-- Ao contrario de `transacoes.setor_id` (0031), que nasce de um GATILHO que
-- herda o setor de quem lancou, o `setor_id` de `orcamentos` e escolhido
-- DIRETAMENTE por quem cria o orcamento -- nao ha autor/gatilho aqui
-- (a tabela nunca teve `criado_por`). Os dois casos de nulo:
--   1. espaco PESSOAL -- setor nao existe nesse mundo; a coluna fica nula
--      por desenho, como em `transacoes`.
--   2. orcamento "sem centro definido", ESCOLHIDO deliberadamente por quem
--      tem escopo `tudo` -- o proprio ponto do microprocesso 2.6 (orcamento
--      que nao pertence a nenhum setor especifico). NAO e "empresa inteira":
--      o realizado (`OrcadoXRealizado`) soma so as transacoes do MESMO
--      `setor_id`, nulo incluso -- nunca o total da empresa (divida 18,
--      Task 19). Diferente do caso 2 de
--      `transacoes` (autor sem setor, tipicamente o dono): la o nulo e um
--      ACIDENTE de cadastro; aqui e uma ESCOLHA de negocio.
-- O terceiro caso do cabecalho da 0031 (empresa que ainda nao criou nenhum
-- setor) tambem vale aqui, com o MESMO mecanismo: `espacos_sem_setor()`
-- libera o nulo estrutural para todo membro do espaco, nao so escopo `tudo` --
-- MAS ISSO VALE SO NA LEITURA. Na ESCRITA essa mesma liberacao precisa de
-- guarda extra, ou vaza para quem nao devia escrever nada; ver a secao
-- "MAS A PERNA `setor_id is null and espacos_sem_setor()` NAO PODE SER
-- COPIADA SEM GUARDA PARA A ESCRITA" logo abaixo, que e a correcao real.
--
-- ## Sem verbo novo, sem `meu_setor_no()` -- por que o INSERT diverge de `transacoes`
-- O enum `permissao_cargo` e fechado (0030) e `permissoes.spec.ts` reprova
-- verbo sem mecanismo de aplicacao -- esta migration NAO acrescenta nenhum.
-- O recorte de orcamento sai inteiramente do ESCOPO (`espacos_escopo_tudo()`
-- / `meus_setores()`), a mesma perna que `transacoes_select` usa (0032:286).
-- Por isso o INSERT/UPDATE/DELETE daqui repetem a MESMA perna do SELECT, em
-- vez do padrao de `transacoes_insert` (0032:307-316, que usa
-- `meu_setor_no()` para exigir "o setor da linha nova = o setor do autor
-- NAQUELE espaco"): `orcamentos` nao tem autor para comparar, e o modelo de
-- negocio e "escopo `setor` escreve orcamento do PROPRIO setor, escopo
-- `tudo` escreve em qualquer setor" -- exatamente o que
-- `setor_id in (select meus_setores())` ja expressa. E a mesma perna do
-- USING ja governa o WITH CHECK do UPDATE, entao um ator de escopo `setor`
-- nao consegue mover um orcamento do proprio setor para o setor do colega --
-- o CHECK reprova o destino do mesmo jeito que o USING reprova a origem
-- alheia.
--
-- 🔴 MAS A PERNA `setor_id is null and espacos_sem_setor()` NAO PODE SER
-- COPIADA SEM GUARDA PARA A ESCRITA -- achado do revisor (modelo mais
-- capaz), e e o MESMO defeito que a 0032 (4a rodada) ja documentou e que o
-- cabecalho anterior desta migration citava e tirava a licao OPOSTA:
-- `espacos_sem_setor()` (0032:163-174) devolve o espaco para QUALQUER
-- membro ATIVO, sem olhar cargo nem escopo -- e o comentario guardado na
-- propria funcao (0032:181) ja avisa: "NA ESCRITA ela nunca aparece
-- sozinha -- ver espacos_escopo_setor()". Copiada crua para o `with check`
-- do INSERT/UPDATE e o `using` do DELETE, ela liberava CRIAR, REESCREVER e
-- APAGAR qualquer orcamento -- inclusive para escopo `proprios`, cargo sem
-- permissao nenhuma, ou membro sem cargo -- em toda empresa que ainda nao
-- criou setor (o caminho PADRAO ate a Task 9, 0031). O `delete from
-- orcamentos` sem `where` era o pior caso: nenhuma policy o impedia.
-- CORRECAO: as tres pernas de ESCRITA (INSERT `with check`, UPDATE `using` e
-- `with check`, DELETE `using`) guardam o nulo estrutural com
-- `espacos_escopo_setor()` -- a MESMA forma que `transacoes_update` usa em
-- 0032:380-383. So quem tem escopo `setor` (ou `tudo`, que ja tem perna
-- propria) escreve no nulo estrutural; `proprios` fica de fora, como sempre
-- devia. O SELECT (linha do `orcamentos_select` acima) NAO leva a guarda:
-- ela e so LEITURA, e o caso 6 do teste prova que o historico pre-setor
-- continua visivel a todo mundo do espaco, igual a `transacoes_select`.
--
-- ## RULING do controlador -- a UNIQUE precisa incluir `setor_id`
-- A UNIQUE atual, `(espaco_id, categoria_id, mes_referencia)`, e MAIS FORTE
-- do que o modelo de negocio permite a partir de agora: ela impediria dois
-- setores diferentes (ex.: "Comercial" e "Financeiro") de terem orcamento
-- para a MESMA categoria no MESMO mes -- que e exatamente o ponto de existir
-- orcamento por centro de custo. A UNIQUE tem de crescer para
-- `(espaco_id, categoria_id, mes_referencia, setor_id)`.
--
-- ⚠️ O NULO NUMA UNIQUE COMUM NAO COLIDE COM ELE MESMO -- Postgres trata
-- `NULL <> NULL`, entao duas linhas "sem centro definido" (`setor_id` nulo) para
-- a mesma categoria/mes NAO seriam barradas por uma UNIQUE comum, reabrindo
-- exatamente a duplicata que a constraint existe para impedir.
-- DECISAO: `UNIQUE NULLS NOT DISTINCT`, disponivel desde PG15 -- producao
-- mede PG 17.6, dentro do suporte. Preferida a um indice unico parcial por
-- `coalesce(setor_id, '00000000-...'::uuid)` porque expressa a INTENCAO
-- direto na declaracao da constraint (duas linhas com os mesmos 4 valores,
-- nulo incluso, sao a MESMA linha de negocio) em vez de um uuid sentinela
-- arbitrario que teria de ser lembrado/documentado em outro lugar. Testado
-- em PGlite (PG18 wasm) e funciona identico ao PG 17.6 de producao.
--
-- Idempotente. Aplicar instrucao por instrucao, em BEGIN/COMMIT.
-- ============================================================================


-- === Bloco A: a coluna e a FK composta ========================================
alter table public.orcamentos add column if not exists setor_id uuid;

comment on column public.orcamentos.setor_id is
  'Centro de custo do orcamento (microprocesso 2.1). Nulo = orcamento sem '
  'centro definido (escolha deliberada, microprocesso 2.6) ou espaco '
  'pessoal -- ver o cabecalho desta migration para os dois casos.';

do $$ begin
  alter table public.orcamentos
    add constraint fk_orcamento_setor
    foreign key (espaco_id, setor_id) references public.setores (espaco_id, id)
    on delete set null (setor_id);
exception when duplicate_object then null;
end $$;

-- Mesma razao do indice irmao da 0031 (`idx_transacoes_espaco_setor`): serve
-- a MANUTENCAO do `on delete set null` acima, nao a policy (o sublink IN sob
-- OR vira SubPlan hasheado e nao usa indice).
create index if not exists idx_orcamentos_espaco_setor
  on public.orcamentos (espaco_id, setor_id);


-- === Bloco B: a UNIQUE cresce para incluir `setor_id`, com NULLS NOT DISTINCT
alter table public.orcamentos
  drop constraint if exists orcamentos_usuario_id_categoria_id_mes_referencia_key;

do $$ begin
  alter table public.orcamentos
    add constraint orcamentos_espaco_categoria_mes_setor_key
    unique nulls not distinct (espaco_id, categoria_id, mes_referencia, setor_id);
exception when duplicate_object then null;
end $$;

-- Sentinela do ensaio a seco (achado dos minors da revisao, rodada 2): a
-- versao anterior desta sentinela procurava o MESMO nome literal que o DROP
-- de cima acabou de apagar -- depois de um `drop ... if exists`, esse nome
-- NUNCA existe mais, entao a sentinela era tautologica (sempre falsa) e
-- nunca disparava. O risco real, que o proprio comentario do DROP ja
-- nomeia, e o nome historico ser OUTRO (banco divergente, aplicado por mao
-- diferente) -- nesse caso o DROP nao-opa em silencio (nome errado, nada
-- apagado) e a sentinela precisa achar a constraint pelo FORMATO, nao pelo
-- nome. Este bloco procura qualquer UNIQUE (`contype = 'u'`) em
-- `public.orcamentos` cujas colunas sejam EXATAMENTE
-- (espaco_id, categoria_id, mes_referencia) -- a trinca antiga, sem setor --
-- e cujo nome NAO seja o da UNIQUE nova. Achando, a UNIQUE antiga sobreviveu
-- sob outro nome e a migration falha alto em vez de deixar as duas UNIQUEs
-- coexistindo em silencio.
do $$
declare
  v_conname text;
begin
  select k.conname into v_conname
    from pg_constraint k
    join pg_class c on c.oid = k.conrelid
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relname = 'orcamentos'
     and k.contype = 'u'
     and k.conname <> 'orcamentos_espaco_categoria_mes_setor_key'
     and (
       select array_agg(a.attname order by a.attname)
         from unnest(k.conkey) as col(attnum)
         join pg_attribute a on a.attrelid = k.conrelid and a.attnum = col.attnum
     ) = array['categoria_id', 'espaco_id', 'mes_referencia']::name[]
   limit 1;

  if v_conname is not null then
    raise exception '0037: a UNIQUE antiga (espaco_id, categoria_id, mes_referencia) continua no catalogo sob o nome "%" -- o DROP por nome literal nao-opou em silencio porque o nome historico era outro', v_conname
      using errcode = '55000';
  end if;
end $$;


-- === Bloco C: as 4 policies, recortadas por ESCOPO -- ver o cabecalho ========
-- Nomes IDENTICOS aos da 0024: a contagem de pg_policies nao muda.

drop policy if exists orcamentos_select on public.orcamentos;
create policy orcamentos_select on public.orcamentos
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or setor_id in (select public.meus_setores())
      or (setor_id is null and espaco_id in (select public.espacos_sem_setor()))
    )
  );

drop policy if exists orcamentos_insert on public.orcamentos;
create policy orcamentos_insert on public.orcamentos
  for insert to authenticated
  with check (
    espaco_id in (select public.espacos_meus())
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or setor_id in (select public.meus_setores())
      or ( setor_id is null
           and espaco_id in (select public.espacos_sem_setor())
           and espaco_id in (select public.espacos_escopo_setor()) )
    )
  );

drop policy if exists orcamentos_update on public.orcamentos;
create policy orcamentos_update on public.orcamentos
  for update to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or setor_id in (select public.meus_setores())
      or ( setor_id is null
           and espaco_id in (select public.espacos_sem_setor())
           and espaco_id in (select public.espacos_escopo_setor()) )
    )
  )
  with check (
    espaco_id in (select public.espacos_meus())
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or setor_id in (select public.meus_setores())
      or ( setor_id is null
           and espaco_id in (select public.espacos_sem_setor())
           and espaco_id in (select public.espacos_escopo_setor()) )
    )
  );

drop policy if exists orcamentos_delete on public.orcamentos;
create policy orcamentos_delete on public.orcamentos
  for delete to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or setor_id in (select public.meus_setores())
      or ( setor_id is null
           and espaco_id in (select public.espacos_sem_setor())
           and espaco_id in (select public.espacos_escopo_setor()) )
    )
  );
