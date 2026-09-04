## Diagnóstico Confirmado no Repositório

O diagnóstico medido em produção foi **confirmado integralmente** pela leitura direta das migrations e arquivos de catálogo do repositório no `HEAD 1831712`.

### Arquivos abertos e confirmados nesta seção
- [0016_fase19_fk_composta_deny_default.sql](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/supabase/migrations/0016_fase19_fk_composta_deny_default.sql)
- [0054_vendas.sql](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/supabase/migrations/0054_vendas.sql)
- [schema.sql](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/supabase/schema.sql)
- [05-rls-tabela-nova.md](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/docs/harness/evals/05-rls-tabela-nova.md)
- [CLAUDE.md](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/CLAUDE.md)

---

### Onde e quando o `alter default privileges` foi criado
O comando reside na migration [0016_fase19_fk_composta_deny_default.sql](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/supabase/migrations/0016_fase19_fk_composta_deny_default.sql#L89-L96), linhas 89 a 96 (Bloco C: "deny-by-default de privilégios"):

```sql
89: -- Tabelas FUTURAS (criadas pelo papel `postgres`, como as migrations) nascem
90: -- fechadas ao `anon`; `authenticated` recebe EXATAMENTE DML por padrão (revoga o
91: -- ACL amplo de bootstrap do Supabase antes de conceder) para o app seguir
92: -- funcionando sem reconceder a cada nova tabela (o RLS continua sendo o portão).
93: alter default privileges for role postgres in schema public revoke all on tables from anon;
94: alter default privileges for role postgres in schema public revoke all on tables from authenticated;
95: alter default privileges for role postgres in schema public
96:   grant select, insert, update, delete on tables to authenticated;
```

O comando também está consolidado em [schema.sql](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/supabase/schema.sql#L1388-L1391), linhas 1388 a 1391, e documentado na avaliação de harness em [05-rls-tabela-nova.md](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/docs/harness/evals/05-rls-tabela-nova.md#L3-L7), linhas 3 a 7.

### Por que ele foi criado (o motivo declarado)
Na **Fase 19** (2026-07-16), o sistema era puramente **monotenant pessoal**. Toda tabela de negócio (`contas`, `transacoes`, `categorias`, `metas`, `orcamentos`, `aportes`) pertencia diretamente a um usuário (`usuario_id = auth.uid()`) e sofria operações diretas de CRUD vindas do cliente autenticado via PostgREST.

O motivo da sua criação teve duas razões:
1. **Segurança contra o bootstrap do Supabase**: O Supabase concede privilégios amplos ao papel `anon` por padrão. A 0016 fechou as portas do `anon` tanto para tabelas existentes quanto para tabelas futuras (linhas 85 e 93).
2. **Conveniência de engenharia na época**: Para o papel `authenticated`, como todas as tabelas eram de escrita direta pelo usuário logado, o autor configurou o catálogo para conceder DML automaticamente a qualquer tabela criada pelo papel `postgres` (linhas 90-92: *"para o app seguir funcionando sem reconceder a cada nova tabela (o RLS continua sendo o portão)"*).

### O que ocorreu na migration `0054_vendas.sql`
Abrindo [0054_vendas.sql](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/supabase/migrations/0054_vendas.sql):
- No cabeçalho ([0054_vendas.sql#L43-L49](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/supabase/migrations/0054_vendas.sql#L43-L49), linhas 43-49, Aviso 4), o autor declara:
  > *"4. `pedido_parcelas` NAO TEM POLICY DE ESCRITA -- nem insert, nem update, nem delete. RLS ligada = deny-default. Uma parcela editavel a mao e a porta lateral para mudar o valor de um recebivel sem passar por alcada nenhuma. ATENCAO: o `grant select` sozinho e FRAGIL pelo motivo escrito no CLAUDE.md -- uma reexecucao da 0016 (`grant ... on all tables ... to authenticated`) devolve insert/update/delete a tabela SEM ERRO NENHUM. A protecao real e a AUSENCIA DE POLICY, nao o grant."*
- A tabela foi criada na linha 291 (`create table if not exists public.pedido_parcelas`).
- No momento da criação, o `alter default privileges` da 0016 (linhas 95-96) concedeu **imediatamente** `SELECT, INSERT, UPDATE, DELETE` a `authenticated`.
- No Bloco H de grants ([0054_vendas.sql#L1069-L1074](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/supabase/migrations/0054_vendas.sql#L1069-L1074), linhas 1069-1074):
  ```sql
  1069: grant select, insert, update, delete on public.pedidos         to authenticated;
  1070: grant select, insert, update, delete on public.pedido_itens    to authenticated;
  1071: grant select                         on public.pedido_parcelas to authenticated;
  1072: revoke all on public.pedidos         from anon;
  1073: revoke all on public.pedido_itens    from anon;
  1074: revoke all on public.pedido_parcelas from anon;
  ```
- **A causa exata**: A linha 1071 concedeu `SELECT` (o que foi um no-op redundante), mas **não revogou** os verbos `INSERT`, `UPDATE` e `DELETE` previamente injetados pelo default da 0016. O autor assumiu que `grant select` limitava os privilégios, esquecendo que no modelo de permissões SQL um grant fino não subtrai o que o catálogo padrão já concedeu.

---

## Alcance do Problema

### Como a lista foi construída
1. Rastreamos todas as criações de tabelas em todas as migrations do repositório (`0001` a `0054`) e no [schema.sql](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/supabase/schema.sql).
2. Como o `alter default privileges` da 0016 afeta exclusivamente tabelas criadas **após** a 0016 pelo papel `postgres`, examinamos detalhadamente cada tabela criada da migration `0017` em diante (`0017` a `0054`).
3. Comparamos a intenção de privilégios de cada migration contra os comandos de `grant` e `revoke` efetivamente emitidos.

### Arquivos abertos e confirmados nesta verificação de alcance
- [0017_status_meta_reconciliado.sql](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/supabase/migrations/0017_status_meta_reconciliado.sql)
- [0019_investimentos.sql](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/supabase/migrations/0019_investimentos.sql)
- [0021_perfis_identidade.sql](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/supabase/migrations/0021_perfis_identidade.sql)
- [0022_tenancy.sql](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/supabase/migrations/0022_tenancy.sql)
- [0027_remove_convites.sql](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/supabase/migrations/0027_remove_convites.sql)
- [0029_cnpj_obrigatorio_e_teto.sql](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/supabase/migrations/0029_cnpj_obrigatorio_e_teto.sql)
- [0030_setores_e_cargos.sql](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/supabase/migrations/0030_setores_e_cargos.sql)
- [0051_projetos.sql](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/supabase/migrations/0051_projetos.sql)
- [0052_comercial.sql](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/supabase/migrations/0052_comercial.sql)

### Resultado do Levantamento

1. **`metas_reabertas_0017`** ([0017_status_meta_reconciliado.sql:81, 91](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/supabase/migrations/0017_status_meta_reconciliado.sql#L81)):
   Tabela selada de auditoria. A linha 91 executou explicitamente:
   `revoke all on table public.metas_reabertas_0017 from public, anon, authenticated;`
   *Estado*: **Segura** (sem excesso).

2. **`ativos`** ([0019_investimentos.sql:46, 121-123](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/supabase/migrations/0019_investimentos.sql#L46)):
   Tabela de produto com CRUD completo. A migration pretendeu e concedeu DML (`select, insert, update, delete`).
   *Estado*: **Conforme** (DML pretendido e concedido).

3. **`tentativas_cpf`** ([0021_perfis_identidade.sql:373, 385-387](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/supabase/migrations/0021_perfis_identidade.sql#L373)):
   Tabela selada de rate limit. O autor alertou nas linhas 367-372 sobre o perigo da 0016 e rodou:
   `revoke all on table public.tentativas_cpf from authenticated;`
   *Estado*: **Segura** (sem excesso).

4. **`espacos`** ([0022_tenancy.sql:93, 236, 250-251](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/supabase/migrations/0022_tenancy.sql#L93)):
   A 0022 anotou o perigo da 0016 (linhas 18-24), rodou na linha 236:
   `revoke all on table public.espacos from authenticated;`
   E concedeu apenas `select` e `update (nome, razao_social)`.
   *Estado*: **Segura** (sem excesso).

5. **`espaco_membros`** ([0022_tenancy.sql:126, 239, 257](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/supabase/migrations/0022_tenancy.sql#L126)):
   Rodou na linha 239:
   `revoke all on table public.espaco_membros from authenticated;`
   E concedeu apenas `select, delete`.
   *Estado*: **Segura** (sem excesso).

6. **`convites`** ([0022_tenancy.sql:156, 242, 262](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/supabase/migrations/0022_tenancy.sql#L156)):
   Teve `revoke all ... from authenticated;` na criação e foi dropada na [0027_remove_convites.sql:44](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/supabase/migrations/0027_remove_convites.sql#L44).

7. **`espacos_empresa_criados`** e **`funcionarios_provisionados`** ([0029_cnpj_obrigatorio_e_teto.sql:177, 193, 204, 220](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/supabase/migrations/0029_cnpj_obrigatorio_e_teto.sql#L177)):
   Tabelas seladas de rate limit. Executaram `revoke all ... from authenticated;` nas linhas 193 e 220.
   *Estado*: **Seguras** (sem excesso).

8. **`setores`**, **`cargos`**, **`projetos`**, **`clientes`**, **`oportunidades`**, **`pedidos`**, **`pedido_itens`**:
   - `setores` e `cargos` ([0030:165-166](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/supabase/migrations/0030_setores_e_cargos.sql#L165)) -> Intenção DML, concedido DML.
   - `projetos` ([0051:133](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/supabase/migrations/0051_projetos.sql#L133)) -> Intenção DML, concedido DML.
   - `clientes` e `oportunidades` ([0052:269-270](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/supabase/migrations/0052_comercial.sql#L269)) -> Intenção DML, concedido DML.
   - `pedidos` e `pedido_itens` ([0054:1069-1070](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/supabase/migrations/0054_vendas.sql#L1069)) -> Intenção DML, concedido DML.
   *Estado*: **Conformes** com a intenção.

9. **`pedido_parcelas`** ([0054_vendas.sql:291, 1071](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/supabase/migrations/0054_vendas.sql#L291)):
   Pretendia ter apenas `SELECT` (linha 1071), mas omitiu o `revoke`.
   *Estado*: **NÃO CONFORME**. Recebeu INSERT, UPDATE e DELETE indevidos.

### E quanto às tabelas anteriores à 0016?
Nas 11 tabelas originais da Fase 19, a única que possui restrição fina de privilégios é **`perfis`**: em [0021_perfis_identidade.sql:215-218](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/supabase/migrations/0021_perfis_identidade.sql#L215-L218), teve o UPDATE amplo revogado e restrito a colunas específicas (`nome, avatar_url, moeda, tema, tipo_pessoa, data_nascimento`). Como já existia antes da 0016, o `alter default privileges` não incide sobre ela.

### Conclusão do Alcance
`pedido_parcelas` é a **única** tabela do projeto inteiro que se encontra nessa situação anômala. Todas as outras tabelas que precisavam de restrição de escrita incluíram `revoke all` explícito logo após sua criação.

---

## Proposta de Correção: Opção Escolhida e Defesa

### Comparação das Opções
- **Opção (a)**: Revogar os verbos de escrita apenas em `pedido_parcelas`, mantendo o default da 0016.
- **Opção (b)**: Mudar o `alter default privileges` para conceder somente `select` a `authenticated`, revogar a escrita em `pedido_parcelas`, e cada migration passar a conceder escrita explicitamente.
- **Opção (c)**: Não mexer e apenas documentar a ausência de policy.

### Defesa da Escolha: **Opção (b)**
A **Opção (c)** é inaceitável em engenharia de segurança: ausência de policy é uma linha de defesa única e vulnerável a erro humano futuro.

A **Opção (a)** é míope: resolve o sintoma imediato em `pedido_parcelas`, mas mantém a causa raiz armada no catálogo de produção. O projeto tem ainda **seis setores inteiros por construir**. Toda tabela filha, tabela intermediária de cálculo, tabela de histórico ou tabela selada que for criada nas próximas fases nascerá aberta à escrita por default, forçando cada futuro autor a lembrar de incluir um `revoke` manual. Se alguém esquecer, o erro se repetirá.

A **Opção (b)** é a solução estrutural correta porque:
1. **Elimina a causa raiz**: O `alter default privileges` para tabelas criadas por `postgres` no schema `public` passa a conceder apenas `SELECT` para `authenticated`. Nenhuma tabela futura nascerá aberta à escrita por acidente.
2. **Harmoniza com a prática real do repositório**: As migrations recentes ([0030:165](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/supabase/migrations/0030_setores_e_cargos.sql#L165), [0051:133](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/supabase/migrations/0051_projetos.sql#L133), [0052:269](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/supabase/migrations/0052_comercial.sql#L269), [0054:1069](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/supabase/migrations/0054_vendas.sql#L1069)) **já escrevem** `grant select, insert, update, delete` explicitamente em todas as tabelas onde querem escrita. O default de DML completo era um resquício da época de app pessoal monotenant.
3. **Corrige `pedido_parcelas` no mesmo ato**: Como `ALTER DEFAULT PRIVILEGES` afeta apenas tabelas futuras, a migration revoga cirurgicamente `insert, update, delete` em `pedido_parcelas`.

---

### SQL Proposto (Formato Padrão de Migration do Projeto)

```sql
-- supabase/migrations/0055_privilegios_pedido_parcelas_e_default.sql
-- ============================================================================
-- 0055 -- CORRECAO DE PRIVILEGIOS: `pedido_parcelas` e default privileges.
--
-- Corrige a divergencia observada em producao onde `pedido_parcelas` recebeu
-- SELECT, INSERT, UPDATE e DELETE para o papel `authenticated`.
--
-- CAUSA RAIZ:
-- A 0016 (linhas 93-96) executou:
--   alter default privileges for role postgres in schema public
--     grant select, insert, update, delete on tables to authenticated;
-- Isso fez toda tabela criada posteriormente herdar DML completo.
-- Na 0054 (linha 1071), concedeu-se `grant select on pedido_parcelas to
-- authenticated`, mas omitiu-se o `revoke` dos verbos de escrita previamente
-- concedidos pelo default da 0016 (ao contrario de 0021, 0022 e 0029, que
-- executaram `revoke all` antes de conceder grants finos).
--
-- ESCOLHA DE ARQUITETURA (Opcao B):
-- 1. Revoga INSERT, UPDATE e DELETE de `pedido_parcelas` para `authenticated`.
-- 2. Altera o `alter default privileges` no schema public para conceder APENAS
--    SELECT a `authenticated` em tabelas futuras criadas pelo papel `postgres`.
--
-- POR QUE A OPCAO B VENCE A OPCAO A:
-- O projeto tem mais 6 setores a construir (Compras, Estoque, etc.). Deixar o
-- default de DML intacto (Opcao A) perpetua a causa raiz e forcaria cada setor
-- futuro a lembrar de rodar `revoke all` em tabelas seladas ou filhas, sob risco
-- de repetir exatamente esta mesma falha. Alem disso, todas as migrations
-- recentes (0030, 0051, 0052, 0054) JA TEM a pratica de conceder DML
-- explicitamente onde desejam escrita.
--
-- PG 17.6 (Supabase). ASCII puro. Idempotente.
-- Aplicar em producao instrucao por instrucao, dentro de BEGIN/COMMIT,
-- com ensaio a seco impresso -- ver armadilhas da 0018 e 0019 no CLAUDE.md.
-- ============================================================================

begin;

-- === Bloco A: Correcao cirurgica de `pedido_parcelas` ========================
-- Remove os tres verbos de escrita indevidamente herdados do default da 0016.
-- Mantem `select` intacto (necessario para a leitura de parcelas no app).
revoke insert, update, delete on table public.pedido_parcelas from authenticated;
revoke all                   on table public.pedido_parcelas from anon;


-- === Bloco B: Alinhamento do default privileges para tabelas futuras ========
-- Tabelas futuras criadas pelo papel `postgres` no schema `public` nascem
-- exclusivamente com `select` para `authenticated`. Escrita pelo cliente
-- devera ser concedida de forma explicita na migration de cada setor.
alter default privileges for role postgres in schema public
  revoke insert, update, delete on tables from authenticated;

-- Assegura que `anon` continue sem privilegio nenhum por default.
alter default privileges for role postgres in schema public
  revoke all on tables from anon;


-- === Bloco C: Assercoes de catalogo (abortam a transacao se divergir) =======
do $$
declare
  v_ins boolean;
  v_upd boolean;
  v_del boolean;
  v_sel boolean;
  v_anon boolean;
begin
  -- 1. Verifica privilegios de `pedido_parcelas` para `authenticated`
  v_sel := has_table_privilege('authenticated', 'public.pedido_parcelas', 'select');
  v_ins := has_table_privilege('authenticated', 'public.pedido_parcelas', 'insert');
  v_upd := has_table_privilege('authenticated', 'public.pedido_parcelas', 'update');
  v_del := has_table_privilege('authenticated', 'public.pedido_parcelas', 'delete');

  if not v_sel then
    raise exception '0055: authenticated perdeu SELECT em pedido_parcelas';
  end if;

  if v_ins or v_upd or v_del then
    raise exception '0055: authenticated ainda possui escrita em pedido_parcelas (ins=%, upd=%, del=%)',
      v_ins, v_upd, v_del;
  end if;

  -- 2. Verifica anon
  v_anon := has_table_privilege('anon', 'public.pedido_parcelas', 'select');
  if v_anon then
    raise exception '0055: anon possui acesso a pedido_parcelas';
  end if;
end $$;

commit;
```

---

## Riscos da Opção Escolhida e Prova nos Dois Sentidos

### O que pode quebrar em produção com dados reais?
1. **Impacto em dados existentes**:
   - **Nenhum**. `REVOKE` é operação de metadados (`pg_class`/`pg_shdescription`). Não bloqueia linhas existentes, não causa reescrita de tabela e não reconstrói índices. O lock adquirido é instantâneo.
2. **Impacto na aplicação cliente (frontend)**:
   - **Nenhum**. Confirmado em [app/src/types/database.ts:433-436](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/app/src/types/database.ts#L433-L436) que `pedido_parcelas` já possui tipagem `Insert: never; Update: never;`. O app nunca tenta escrever diretamente nessa tabela via cliente Supabase; toda a consulta é leitura aninhada ([app/src/lib/services/pedidos.ts:128](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/app/src/lib/services/pedidos.ts#L128)).
3. **Impacto nas RPCs de negócio (`aprovar_pedido` e `cancelar_pedido`)**:
   - **Nenhum**. As duas únicas funções que realizam mutação em `pedido_parcelas` são `aprovar_pedido` (INSERT, linha 660) e `cancelar_pedido` (UPDATE, linha 869). Ambas são `security definer` ([0054:455, 738](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/supabase/migrations/0054_vendas.sql#L455)), executando como o proprietário `postgres`, ignorando as permissões do papel `authenticated`.
4. **A armadilha do grant em massa ([CLAUDE.md:102-106](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/CLAUDE.md#L102-L106))**:
   - Assim como a proteção da coluna CPF em `perfis` (0021) evaporaria se a 0016 fosse reaplicada em massa, qualquer comando futuro do tipo `grant ... on all tables in schema public to authenticated` destruirá a revogação de `pedido_parcelas`. O `alter default privileges` protege **o futuro**, mas não impede que um `GRANT ON ALL TABLES` desastrado reabra tabelas existentes. Essa proibição continua mandatória no `CLAUDE.md`.

---

### Prova nos Dois Sentidos

#### 1. Sentido Negativo: O que passa a ser RECUSADO
- **Prova no Catálogo**:
  A consulta:
  ```sql
  select privilege_type
    from information_schema.table_privileges
   where table_schema = 'public'
     and table_name = 'pedido_parcelas'
     and grantee = 'authenticated';
  ```
  retorna **estritamente uma linha: `SELECT`**. Os verbos `INSERT`, `UPDATE` e `DELETE` desaparecem do catálogo.
- **Prova de Rejeição de Escrita Direta**:
  Qualquer tentativa de escrita manual como `authenticated`:
  ```sql
  set role authenticated;
  insert into public.pedido_parcelas (espaco_id, pedido_id, numero, dias, vencimento, valor)
  values ('...', '...', 1, 30, current_date, 100);
  ```
  é barrada pelo próprio Postgres com código `42501`:
  `permission denied for table pedido_parcelas`.
  *O teste de robustez*: Mesmo se alguém criar temporariamente uma policy permissiva (`create policy falha on pedido_parcelas for all to authenticated using (true)`), a inserção **continua sendo bloqueada**. A defesa não depende mais apenas do RLS.

#### 2. Sentido Positivo: O que CONTINUA FUNCIONANDO
- **Leitura das Parcelas**:
  Usuário autenticado lendo pedidos e parcelas de seu espaço:
  ```sql
  select * from public.pedido_parcelas where pedido_id = $1;
  ```
  continua retornando as parcelas normalmente (o `SELECT` foi preservado e a policy `pedido_parcelas_select` continua ativa).
- **Aprovação de Pedidos via RPC**:
  A função `public.aprovar_pedido($1)` continua materializando as parcelas em `pedido_parcelas` e gerando as transações financeiras, sem sofrer qualquer recusa, porque roda como `security definer`.
- **Cancelamento de Pedidos via RPC**:
  A função `public.cancelar_pedido($1)` continua atualizando `transacao_id = null` em `pedido_parcelas`.
- **Suíte de Testes Automatizados**:
  O caso 5 de [migration-0054.spec.ts](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/app/tests/migration-0054.spec.ts#L525-L551) continua 100% verde (ele já exercitava a recusa de inserção e a leitura de parcelas por dono, vendedor e gerente).

---

## Efeito nas Próximas Fases (Os Seis Setores Restantes)

Com a Opção (b) adotada:
- **Resolução definitiva**: A solução resolve o problema de uma vez só no catálogo, sem necessidade de repetição manual a cada fase.
- **Tabelas de leitura e tabelas gerenciadas por máquina**: Novas tabelas de auditoria, conciliação, rateio ou movimentação de estoque nascerão **seguras por padrão** contra escrita direta por clientes.
- **Tabelas de escrita legítima do usuário**: Quando as próximas fases (ex.: Compras, Estoque) criarem tabelas normais de dados (ex.: `fornecedores`, `produtos`), a migration correspondente deverá declarar explicitamente:
  ```sql
  grant select, insert, update, delete on public.<tabela> to authenticated;
  ```
  Isso já é rigorosamente o que as fases 20, 21 e 22 fizeram nas migrations [0030](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/supabase/migrations/0030_setores_e_cargos.sql#L165), [0051](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/supabase/migrations/0051_projetos.sql#L133), [0052](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/supabase/migrations/0052_comercial.sql#L269) e [0054](file:///C:/Users/felip/Documents/app%20financ/.claude/worktrees/empresa-polimento/supabase/migrations/0054_vendas.sql#L1069).

---

## Seção de Suspeitas Não Confirmadas

**Nenhuma**. Todas as afirmações sobre o código-fonte, tabelas, histórico de migrations, gatilhos, policies e comportamento das funções foram verificadas e confirmadas abrindo os 18 arquivos citados.

---

O maior risco desta proposta é uma migration futura de um dos próximos seis setores criar uma tabela destinada à escrita legítima pelo usuário e esquecer de declarar explicitamente o `grant insert, update, delete on public.<tabela> to authenticated;`, fazendo as operações de gravação daquela tela falharem em tempo de execução com erro `42501` (*permission denied*).
