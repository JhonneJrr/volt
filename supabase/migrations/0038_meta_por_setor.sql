-- ============================================================================
-- 0038 -- Meta por centro de custo e responsavel
-- Fase Empresa 2B, Onda 2. Microprocesso 1.2.
-- ----------------------------------------------------------------------------
-- ## Estado real medido em producao ANTES desta migration (nao o do plano)
-- `metas` colunas hoje: `id`, `espaco_id`, `nome`, `valor_alvo`, `prazo`,
-- `icone`, `cor`, `status`, `status_manual`, `criado_em`, `atualizado_em`.
-- `status` e escrito pelo GATILHO `trg_metas_status` (0017) -- o cliente so
-- escreve `status_manual`. Esta migration NAO mexe nisso.
-- UNIQUE existente: so `uq_metas_usuario_id unique (espaco_id, id)`, que e
-- ESTRUTURAL (sustenta a FK composta de `aportes` -> `metas`, 0016), nao uma
-- UNIQUE de negocio como `(espaco_id, categoria_id, mes_referencia)` de
-- `orcamentos`. `metas` nao tem `categoria_id` nem `mes_referencia` -- nao ha
-- combinacao de colunas que `setor_id` estreitaria ou alargaria. MEDIDO, NAO
-- PRESUMIDO (a licao da 0037): esta migration NAO toca UNIQUE nenhuma, e o
-- Bloco B da 0037 (UNIQUE NULLS NOT DISTINCT) NAO tem equivalente aqui.
-- Populacao medida: 0 metas em producao com `setor_id` (coluna nao existe
-- ainda) -- nenhum backfill necessario.
--
-- ## Gemea da 0037 (`orcamentos`), mesmo molde, ja PROVADO em duas rodadas de
-- revisao -- uma delas pegou um CRITICO de seguranca (ver abaixo). Ler a 0037
-- inteira foi o que definiu a forma daqui; nao ha reinvencao.
--
-- ## FK COMPOSTA para `setor_id`, mesma razao da 0031/0037
-- `setor_id uuid references setores(id)` sozinho deixaria uma meta da Acme
-- apontar para um setor da concorrente -- o banco aceitaria, e a policy de
-- escopo (que compara `setor_id` contra `meus_setores()`, sem checar o
-- espaco do setor) passaria a vazar meta entre empresas. A FK composta amarra
-- "mesmo espaco" no catalogo, nao em disciplina de app.
-- `on delete set null (setor_id)` usa a FORMA DE LISTA DE COLUNAS (PG15+):
-- sem ela, apagar um setor em uso anularia TODAS as colunas da FK, inclusive
-- `espaco_id`, que e NOT NULL -- estourando 23502. Precedente: 0031, 0037.
--
-- ## `setor_id` nulo -- mesmos dois casos legitimos da 0037
-- Igual a `orcamentos` (e diferente de `transacoes`, onde o nulo vem de
-- GATILHO): quem cria a meta escolhe o setor DIRETAMENTE, sem autor/gatilho.
-- Os dois casos de nulo: (1) espaco PESSOAL, onde setor nao existe; (2) meta
-- da DIRETORIA -- escolha deliberada de quem tem escopo `tudo`. O terceiro
-- caso (empresa que ainda nao criou setor nenhum) usa o MESMO mecanismo que
-- `orcamentos`/`transacoes`: `espacos_sem_setor()` libera o nulo estrutural
-- na LEITURA para todo membro; na ESCRITA precisa de guarda extra -- e essa
-- guarda e o ponto central desta migration.
--
-- NOTA (0040, Task 11): o texto acima ja chamava o caso (2) de "sem centro
-- definido" (correcao textual anterior, commit 4af2537 -- na epoca nem esta
-- migration nem a 0037 tinham rodado em producao, entao editar o arquivo
-- direto era seguro). "DIRETORIA" e mais uma correcao textual, mais
-- especifica: nomeia QUEM ve/edita esse caso (dono e escopo `tudo`), nao so
-- que ele "nao tem centro". O `comment on column public.metas.setor_id`
-- alguns paragrafos abaixo, porem, so muda de fato pelo `comment on` NOVO
-- da 0040 (Bloco B) -- editar o `comment on` desta 0038 nao alcancaria quem
-- ja aplicou esta migration tal como ela era antes.
--
-- ## `responsavel_id uuid references auth.users(id) on delete set null`
-- NUNCA cascade: apagar a conta de um funcionario nao pode apagar a meta da
-- empresa -- a meta e um ativo da EMPRESA, nao do individuo. Mesma forma que
-- `transacoes.criado_por` (0023) ja usa para o mesmo motivo (auditoria que
-- sobrevive ao desligamento). Sem FK composta aqui: `auth.users` nao tem
-- `espaco_id` para casar -- e o mesmo padrao de `criado_por`.
--
-- 🔴 DECISAO: `responsavel_id` NAO entra em policy nenhuma.
-- Cogitado: uma meta poderia ficar visivel/editavel a quem e o
-- `responsavel_id`, mesmo fora do escopo dele ("minha porque sou o
-- responsavel"). ISSO E MODELO DE NEGOCIO, nao decisao de implementacao --
-- `orcamentos` (0037) nao tem analogo (a tabela nunca teve autor/responsavel).
-- Default do brief da Task 10, adotado sem escalacao: o recorte sai so de
-- escopo, igual a `orcamentos`. `responsavel_id` e metadado de exibicao (quem
-- a tela mostra como dono da meta), nao um canal de acesso adicional. Se o
-- dono do produto quiser "responsavel sempre ve a propria meta" depois, isso
-- e perna NOVA, com o proprio ciclo de revisao -- nao um acrescimo silencioso
-- aqui.
--
-- 🔴 O CRITICO que a 0037 cometeu, e que esta migration NAO repete. A perna de
-- LEITURA `setor_id is null and espaco_id in (select espacos_sem_setor())`
-- NAO pode ser copiada crua para a ESCRITA. `espacos_sem_setor()`
-- (0032:163-174) devolve o espaco para QUALQUER membro ATIVO, sem olhar cargo
-- nem escopo -- numa empresa que ainda nao criou setor (o estado PADRAO em
-- que toda empresa nasce), isso liberaria QUALQUER funcionario (escopo
-- `proprios`, cargo sem permissao, ou sem cargo) a criar, reescrever e APAGAR
-- toda meta. `delete from public.metas` sem WHERE limparia tudo, e nenhuma
-- policy o impediria. CORRECAO (a MESMA forma que a 0037 ganhou na revisao):
-- as QUATRO pernas de ESCRITA (INSERT `with check`, UPDATE `using` E
-- `with check`, DELETE `using`) guardam o nulo estrutural com
-- `espacos_escopo_setor()` por cima de `espacos_sem_setor()`. So quem tem
-- escopo `setor` (ou `tudo`, que ja tem perna propria) escreve no nulo
-- estrutural; `proprios` fica de fora, como sempre devia. O SELECT NAO leva a
-- guarda: e so LEITURA, e o historico pre-setor continua visivel a todo
-- mundo do espaco, igual a `transacoes_select`/`orcamentos_select`.
--
-- ## Sem verbo novo, sem `meu_setor_no()` -- mesma razao da 0037
-- O enum `permissao_cargo` (0030) e fechado e esta migration NAO acrescenta
-- nenhum verbo. O recorte sai inteiramente do ESCOPO
-- (`espacos_escopo_tudo()` / `meus_setores()`), a mesma perna que
-- `orcamentos`/`transacoes_select` usam. `metas` nao tem autor para comparar
-- (nem `criado_por` nem `responsavel_id` entram em policy, ver acima) -- o
-- modelo de negocio e "escopo `setor` escreve meta do PROPRIO setor, escopo
-- `tudo` escreve em qualquer setor", exatamente o que
-- `setor_id in (select meus_setores())` ja expressa.
--
-- Idempotente. Aplicar instrucao por instrucao, em BEGIN/COMMIT.
-- ============================================================================


-- === Bloco A: as colunas e a FK composta de setor =============================
alter table public.metas add column if not exists setor_id uuid;

comment on column public.metas.setor_id is
  'Centro de custo da meta (microprocesso 1.2). Nulo = meta sem centro '
  'definido (escolha deliberada) ou espaco pessoal -- ver o cabecalho desta '
  'migration para os dois casos.';

do $$ begin
  alter table public.metas
    add constraint fk_meta_setor
    foreign key (espaco_id, setor_id) references public.setores (espaco_id, id)
    on delete set null (setor_id);
exception when duplicate_object then null;
end $$;

-- Mesma razao do indice irmao da 0031/0037: serve a MANUTENCAO do
-- `on delete set null` acima, nao a policy (o sublink IN sob OR vira SubPlan
-- hasheado e nao usa indice).
create index if not exists idx_metas_espaco_setor
  on public.metas (espaco_id, setor_id);


-- === Bloco B: a coluna de responsavel, SEM FK composta (auth.users nao tem
-- espaco_id) -- mesma forma de transacoes.criado_por (0023). ==================
alter table public.metas add column if not exists responsavel_id uuid;

do $$ begin
  alter table public.metas
    add constraint fk_meta_responsavel
    foreign key (responsavel_id) references auth.users (id) on delete set null;
exception when duplicate_object then null;
end $$;

comment on column public.metas.responsavel_id is
  'Funcionario responsavel pela meta (microprocesso 1.2), so metadado de '
  'exibicao -- NAO entra em policy nenhuma (default do brief, ver o '
  'cabecalho). Apagar a conta do responsavel NAO apaga a meta: `on delete '
  'set null`, nunca cascade -- a meta e ativo da empresa, nao do individuo. '
  'Mesma razao de transacoes.criado_por (0023).';


-- === Bloco C: as 4 policies, recortadas por ESCOPO -- ver o cabecalho ========
-- Nomes IDENTICOS aos da 0024: a contagem de pg_policies nao muda.

drop policy if exists metas_select on public.metas;
create policy metas_select on public.metas
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or setor_id in (select public.meus_setores())
      or (setor_id is null and espaco_id in (select public.espacos_sem_setor()))
    )
  );

drop policy if exists metas_insert on public.metas;
create policy metas_insert on public.metas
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

drop policy if exists metas_update on public.metas;
create policy metas_update on public.metas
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

drop policy if exists metas_delete on public.metas;
create policy metas_delete on public.metas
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
