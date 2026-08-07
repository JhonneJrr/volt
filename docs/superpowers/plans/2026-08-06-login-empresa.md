---
tipo: plano
fase: "Empresa 1 — login novo, cadastro PF/PJ e tenancy"
spec: docs/superpowers/specs/2026-08-06-login-empresa-design.md
status: CÓDIGO COMPLETO em 2026-08-07 — falta publicar (bloqueado por token); ver "Estado da execução"
auditoria: 34 achados (6 críticos) incorporados em 2026-08-06 antes de T0 — v2 deste plano
data: 2026-08-06
projeto: volt
tags: [volt, plano, empresa, login, tenancy]
---

# Plano — Empresa 1 (v2, pós-auditoria adversarial)

## Estado da execução em 2026-08-07 (atual)

**Todas as tarefas T0–T10 estão implementadas e verdes** (406 passed / 2 skipped,
lint com o baseline exato de 34 warnings e zero `jsx-a11y`, build strict).

**Em produção:** migrations **0020–0025 aplicadas e verificadas**, cada uma com
backup, ensaio a seco, transação e releitura em conexão nova
(`Documents\volt-backups\2026-08-06\` e `2026-08-07-pre-0024\`). Frontend da T6
publicado no commit `154b439` (já em `origin/master`).

**Pronto e NÃO publicado** (commit local, sem push): T6b (`consultor-ia` por
espaço), T7 (onboarding), T8 (espaços/convite/membros), T9 (Edge Functions),
T10 (docs + `schema.sql` regenerado do catálogo de produção).

**Por que não publicar ainda:** o token de Management API está revogado (401),
então as 3 Edge Functions não subiram — inclusive a `consultor-ia` corrigida.
Publicar a UI de empresa antes dela abriria exatamente a janela que a auditoria
mandou fechar (Consultor somando caixa de empresa ao dinheiro pessoal de quem
tiver 2+ espaços). **Ordem de retomada:** token novo → deploy das 3 functions →
push → smoke.

## Estado da execução em 2026-08-06 (histórico do ponto de parada)

**Feito e verde (suíte: 282 passed / 2 skipped · lint zero jsx-a11y · build strict):**
- Auditoria (34 achados, 6 críticos) · T0 (PGlite como `authenticated`) ·
  T3 (`lib/documento.ts`) · T1 (0020) · T2 (0021) · T4 (0022) · T5 (0023) ·
  T6 **local** (0024 + 0025 + `rollback/0024_down.sql` + provider
  `EspacoAtivo` + 6 services + tipos + Realtime + 20 testes).
- **PRODUÇÃO: 0020–0023 APLICADAS e verificadas** (backup das 13 tabelas em
  `C:\Users\felip\Documents\volt-backups\2026-08-06\`, 232 linhas; releitura
  dupla pós-COMMIT; `notify pgrst` enviado; app em produção inalterado —
  tudo aditivo). Todos os 9 usuários têm espaço pessoal + membro dono.

**NÃO feito (parado a pedido do dono):**
- **0024/0025 NÃO aplicadas em produção; NADA commitado; NADA pushado.**
  Todo o código vive no working tree, sem commit.
- T6b (consultor-ia) · T7 (UI cadastro/onboarding) · T8 (UI espaços/convite)
  · T9 (Edge Functions) · T10 (passada final).

**Como retomar (a sequência exata):**
1. Commit do working tree (convenção: direto no master — MAS o push publica;
   ver passo 3 antes).
2. Aplicar 0024 em produção (BEGIN/COMMIT, ensaio a seco, scripts prontos em
   scratchpad `pgwork/` da sessão de 2026-08-06 — recriar `conn.js` a partir
   de `credenciais-supabase.secret.txt` se o scratchpad tiver expirado).
3. **Push IMEDIATAMENTE após a 0024** (deploy acoplado — o bundle antigo
   continua funcionando graças aos defaults mantidos, mas o novo precisa da
   coluna renomeada). Smoke REST.
4. Aplicar 0025 (drop defaults) só depois do frontend confirmado.
5. T6b → T7 → T8 → T9 → T10, nesta ordem.

**Avisos ao retomador:** cabeçalhos das migrations 0021–0023 ainda dizem
"não aplicada" (estão aplicadas); `supabase/schema.sql` está desatualizado
(T10); PGlite = PG 18.3, produção = PG 17.6 (NOT NULL em `pg_constraint`
difere — a 0024 já é imune, não "conserte"); as armadilhas novas para o
CLAUDE.md estão listadas na nota de sessão do vault.

Execução da spec `2026-08-06-login-empresa-design.md`. A v1 deste plano foi
auditada adversarialmente (Opus, 34 achados, 6 críticos) e TODAS as emendas
obrigatórias estão incorporadas abaixo. Onde este plano contradiz a spec, o
plano manda (a spec errou em: re-escopo do índice de dedupe, filtro Realtime,
policy de perfis, contagens).

## Portões globais

De dentro de `app/`: `npm run lint` (zero jsx-a11y) · `npm run build` (strict)
· `npm test` (suíte INTEIRA). Migrations: PGlite primeiro; produção pelo pooler
5432 (session mode) **instrução por instrução DENTRO de `BEGIN/COMMIT`**, com
ensaio a seco impresso (contagem de instruções conferida contra o arquivo —
armadilha 0019) e releitura do catálogo dentro da transação antes do COMMIT.
Nenhum teste cria usuário real. Acentos: escape Unicode. Sem `alter
publication` nem `create index concurrently` dentro de transação de migration.

## Regra de deploy (emenda #12 — a janela de quebra foi eliminada)

0020–0023 são aditivas e retrocompatíveis. A **0024 (re-chave) MANTÉM o
`default auth.uid()`** nas colunas renomeadas — o bundle velho continua
inserindo corretamente (uid = id do espaço pessoal). Ordem: dump → 0024 →
push do frontend → confirmar produção → **0025 (uma linha por tabela: drop
default)** → só então T7/T8 (UI de empresa). A "bomba silenciosa nº 1" da
nota 09 só arma quando existe UI de empresa, que chega depois da 0025.

## Fatos verificados que o executor NÃO pode "corrigir"

- **6 services** tocam tabelas re-chaveadas (`contas.ts`, `categorias.ts`,
  `transacoes.ts`, `orcamentos.ts`, `metas.ts`, `aportes.ts`). Os outros 7
  (`conversas`, `mensagens`, `fatos`, `consultorInsights`, `ativos`,
  `cotacoes`, `lerNota`) **permanecem por `usuario_id`** — alterá-los é bug.
- **12 tabelas têm policies**; `metas_reabertas_0017` tem RLS ligado e ZERO
  policies **por desenho** — não criar nenhuma (abriria a auditoria).
- `orcamentos`: a unique inline chama-se
  `orcamentos_usuario_id_categoria_id_mes_referencia_key` e o rename já a
  re-escopa — **nenhum DDL** nela (no máximo `rename constraint`).
- `uq_transacoes_dedupe_key` fica **`(espaco_id, dedupe_key)`** — que é o que
  o rename entrega de graça. NÃO adicionar `criado_por` ao índice (nulável +
  NULL nunca colide = mata a idempotência; e a mesma notificação capturada
  por dois membros viraria duas transações).
- `ativos` NÃO é tocada pela 0024 (nem índices, nem filtro Realtime).
- Realtime: assinatura **continua sem filtro** (replica identity default faz
  filtro por `espaco_id` descartar todo DELETE — o RLS segue autorizando por
  assinante). Publicação **inalterada** (guarda OID; provar com
  `pg_publication_tables` antes/depois).
- Constraints/índices/FKs: o rename re-aponta tudo por attnum. **PROIBIDO
  `drop constraint`/`drop index` + recriar** na 0024 — e `cascade` em
  constraint da 0016 destrói as FKs compostas com log de sucesso. Prova:
  contagem de `pg_constraint` das 6 tabelas antes/depois idêntica, e
  `transacoes_conta_fkey`/`transacoes_categoria_fkey`/`orcamentos_categoria_fkey`/
  `aportes_meta_fkey` existentes ao fim.
- **EXCEÇÃO única e obrigatória (achado pós-auditoria):** as FKs
  `usuario_id → auth.users(id)` da 0003 nas 6 tabelas TÊM de ser re-apontadas
  na 0024 para `public.espacos(id)` (drop + add dessas seis, e só dessas) —
  espaço de empresa tem uuid novo que não existe em `auth.users`; sem o
  re-aponte, NENHUM dado de empresa entra (23503 em tudo). Espaços pessoais
  satisfazem a FK nova por construção (backfill id = uid). `on delete
  cascade` a partir de `espacos`. Consequência na 0022: a RPC
  `criar_espaco_empresa` NASCE SEM seed de categorias (pré-re-chave, o seed
  violaria a FK antiga) — a 0024 publica a v2 da RPC, com seed.

## Tarefas

### T0 — Rede de teste (escopo real, emenda #23)
O helper atual (`app/tests/helpers/pglite-schema.ts`) monta só 4 tabelas e
roda como superusuário (RLS bypassado, o cabeçalho admite). Reescrever para
**aplicar os arquivos reais de migration 0001→0019** (caminho já usado pelos
testes da 0017), com stubs mínimos (schema `auth`, `auth.users`, `auth.uid()`
lendo GUC — já existe). Novo helper `comoUsuario(uid, fn)`: `set_config` do
GUC + `set role authenticated` + `try/finally` com **`reset role`** (o role
persiste na sessão do PGlite). Registrar em comentário: o stub usa
`request.jwt.claim.sub`; o Supabase real usa `request.jwt.claims` (JSON) —
policies que chamem `auth.jwt()` NÃO são provadas aqui.
**Prova:** isolamento atual nas 6 financeiras + perfis — SELECT/UPDATE/DELETE
alheios devolvem **zero linhas**; INSERT contra `with check` **lança 42501**
(não "zero linhas" — afirmar o erro). Suíte antiga continua verde.

### T1 — Migration 0020: policies das 12 tabelas ✅ (2026-08-06)
`(select auth.uid())` + `to authenticated`; `with check` explícito em
`conversas_update`/`mensagens_update`. `metas_reabertas_0017` intocada.
**Correção da execução:** o "`using` sem `with check`" NÃO era vulnerabilidade
— o Postgres aplica o `USING` à linha nova quando o `WITH CHECK` é omitido
(provado empiricamente pré-0020: mover linha para outro dono já falhava com
42501). O `with check` explícito fica como blindagem para a T6 (quando o
`USING` virar "por espaço", a validação de escrita não afrouxa junto em
silêncio) — não como conserto. `fatos_usuario_update` e
`consultor_insights_update` têm a mesma forma e ficaram como estavam
(registrado no cabeçalho da 0020). NÃO reportar isso ao dono como "buraco
fechado".
**Prova (PGlite):** isolamento preservado; update trocando dono bloqueado.
**Produção:** dentro de BEGIN/COMMIT; ensaio a seco; releitura de
`pg_policies` (hoje 47 policies) antes do COMMIT.

### T2 — Migration 0021: identidade em `perfis` (emendas #15/#18/#19)
Colunas: `tipo_pessoa` (enum, nulável) · `cpf` text nulável · `data_nascimento`
date (`>= '1900-01-01'`) · `email_login` text · `cpf_verificado_em`
timestamptz. CHECKs `not valid` + validate. Unique parcial em `cpf`.
`handle_new_user()` ganha a linha do `email_login` (backfill dos existentes
via `auth.users`). **Proteção de coluna:** `revoke update on perfis from
authenticated` + `grant update (nome, avatar_url, moeda, tema, tipo_pessoa,
data_nascimento) ...` — `cpf`, `email_login`, `cpf_verificado_em` só via RPC
`security definer` `definir_cpf(p_cpf)` (guarda `auth.uid() is null`; valida
DV no servidor; **rejeita mudança se `cpf_verificado_em is not null`**; rate
limit simples: máx. 5 tentativas/hora por usuário numa tabela de contagem;
erro de colisão **genérico** — mata o oráculo de sondagem). Trigger `before
update` força `email_login`/`cpf_verificado_em` imutáveis pelo cliente.
**Prova (PGlite):** update direto de `cpf` falha (42501); RPC grava; 6ª
tentativa na hora falha; colisão devolve erro genérico; linhas antigas
intactas.

### T3 — `lib/documento.ts` (em execução, inalterada)

### T4 — Migration 0022: tenancy (emendas #16/#17/#20/#21/#22)
Enum `papel_espaco` · `espacos` · `espaco_membros` · `convites` (com coluna
`aceito_por`) · funções `espacos_meus()`/`espaco_papel()` (`stable`,
`security definer`, `search_path=''`) · RLS na mesma migration ·
`uq_espaco_um_dono`.
- **Grants de função:** para TODA função nova: `revoke all on function ...
  from public, anon; grant execute ... to authenticated;` (padrão da 0017).
  Toda RPC começa com `if auth.uid() is null then raise`.
- **pgcrypto:** conferir `select extnamespace::regnamespace from pg_extension
  where extname='pgcrypto'` e qualificar `extensions.gen_random_bytes(...)`
  (com `search_path=''`, o não-qualificado estoura 42883 em runtime — e o
  PGlite não pega, lá o pgcrypto vive em `public`).
- **Backfill do espaço pessoal:** `insert into espacos (id, nome, pessoal)
  select u.id, coalesce(nullif(p.nome,''), 'Pessoal'), true from auth.users u
  left join perfis p on p.id = u.id on conflict (id) do nothing;` + membro
  `dono` com `on conflict do nothing`. **Prova: rodar o bloco DUAS vezes,
  count estável** (perfis.nome é NULL para todo usuário criado pelo app —
  o coalesce não é decoração).
- **`handle_new_user()` v3:** cria espaço pessoal + membro ANTES de semear;
  o bloco novo envolto em `exception when others then null` explícito.
  Prova: signup com `raw_user_meta_data = '{}'` e com `espacos.id`
  pré-existente — nenhum dos dois aborta.
- **RPCs:** `criar_espaco_empresa(nome, cnpj)` (valida DV; seed PJ mínimo
  com escape Unicode; criador vira dono; colisão de CNPJ → erro genérico) ·
  `criar_convite(espaco, papel)` (só dono; **rejeita `papel='dono'`**;
  token via `extensions.gen_random_bytes`; 7 dias) · `aceitar_convite(token)`
  — consumo **atômico numa instrução**: `update convites set aceito_em=now(),
  aceito_por=auth.uid() where token=$1 and aceito_em is null and expira_em>now()
  returning ...` + `if not found then raise` com mensagem IDÊNTICA para
  inexistente/expirado/usado.
- **Membros SEM policy em `perfis`** (emenda #15 — policy row-level exporia
  `cpf`/`data_nascimento` de todo colega): RPC `membros_do_espaco(p_espaco)`
  `security definer` devolvendo SÓ `(usuario_id, nome, avatar_url, papel)`,
  restrita a membros do espaço.
**Prova (PGlite):** race de aceite (dois uids, mesmo token → um entra);
convite expirado/usado/inexistente → mesma mensagem; anon não executa nada;
não-membro não lê `espaco_membros`; seed PJ sem categorias pessoais.

### T5 — Migration 0023: `criado_por` (inalterada)

### T6 — Migration 0024 (re-chave) + camada de dados — UM deploy
**Banco (dentro de BEGIN/COMMIT):** rename `usuario_id → espaco_id` nas 6 ·
**defaults MANTIDOS** (caem na 0025) · **nenhum drop/recreate** de
constraint/índice (renames cosméticos opcionais) · policies das 6 por espaço
(forma não correlacionada, via `espacos_meus()`) · DELETE de transação: dono
do espaço ou `criado_por` · **`handle_new_user()` v4 na MESMA transação**
(o corpo referencia `usuario_id` por texto — sem a v4, todo signup morre em
42703/500) · última instrução: `notify pgrst, 'reload schema'`.
**Prova (PGlite):** rename preserva índices/FKs/defaults (contagens);
signup completo pós-0024 (insert em `auth.users` → perfil+espaço+membro+
12 categorias+1 conta nascem); membro vê / não-membro zero; FK rejeita
`conta_id` de outro espaço. **0024-down escrita e provada no PGlite** antes
de produção (rename inverso + policies da 0020 + handle_new_user v3).
**Código (mesmo commit):** tipo novo `RegistroEspaco`/`CamposGeradosEspaco`
para as 6 entidades (**`RegistroBase` continua para as 7 pessoais**);
`database.ts` (manual) — 6 entradas; `baseOtimista` ganha variante de espaço
(`useAtivos`/`useFatos` continuam na antiga); provider `EspacoAtivo`
(default: espaço pessoal = uid; persistido em localStorage); **6 services**
enviam `espaco_id` e filtram pelo espaço ativo; `useRealtimeSync` **sem
filtro** (decisão acima), mas invalidação por troca de espaço.
**Deploy:** dump das 13 tabelas (COPY via pg) → 0024 → push → smoke REST
(`GET /rest/v1/transacoes?select=espaco_id&limit=1` com anon key → 200) →
**0025 (drop defaults)** → releitura.

### T6b — `consultor-ia` respeita o espaço (emenda #11 — CRÍTICO)
A function lê as 6 tabelas confiando no RLS como filtro; pós-0024 isso soma
caixa da empresa ao bolso pessoal e responde a funcionário o total da
empresa. Mudança: o cliente envia `espaco_id` no corpo; a function valida
associação (`espaco_membros`) e aplica `.eq('espaco_id', ...)` em TODAS as
queries das 6 tabelas; `conversas`/`mensagens`/`fatos_usuario`/`consultor_insights`
continuam por `usuario_id`. Sem `espaco_id` → 400. Deploy junto com T9
(mesmo caminho de Management API). Até lá, produção fica com o RLS somando —
**janela aceita e registrada** (dono é o único usuário com 2+ espaços até
T7/T8 existirem).

### T7 — UI: cadastro 3 caminhos + onboarding (emenda #29)
Como na spec, com o gate DEFINIDO: o onboarding dispara por **fluxo de
navegação** (estado da rota vindo do cadastro + flag em localStorage até
concluir/pular), **NUNCA por `cpf is null`** — usuário antigo não vê tela
nova. Onboarding e `/convite/:token` moram DENTRO do `ProtectedRoute`
(atrás do gate de MFA). **Prova extra:** teste com sessão de usuário antigo →
nenhuma tela nova aparece.

### T8 — UI: seletor de espaço, convite, membros (emenda #30)
Como na spec; tela de membros consome `membros_do_espaco` (nunca `perfis`
direto). **Risco aceito e registrado:** o ponta-a-ponta do convite (dois
usuários reais + e-mail de confirmação) **fica sem prova automatizada** —
PGlite prova o SQL, visual prova a UI com rede interceptada; o E2E real é
teste manual do dono DEPOIS do SMTP próprio. `espaco_membros ... on delete
cascade` deixa empresa sem dono se o dono apagar a conta — dívida registrada.

### T9 — Edge Functions (emenda #24)
`consultar-cnpj` e `verificar-cpf` como na spec (verify_jwt true, CORS do
`_shared/cors.ts`, sem `service_role`). **Deploy:** Management API
(`api.supabase.com/v1/projects/{ref}/functions`) com o token lido de
`credenciais-supabase.secret.txt` — nunca em arquivo versionado, nunca
`--no-verify-jwt`. **Se o token estiver revogado no momento do deploy: parar
e reportar, não improvisar.** Smoke 401 pós-deploy.

### T10 — Passada final (emenda #14)
Suíte · lint · build · CSP · **atualizar `supabase/schema.sql`** (senão fica
mentiroso) · ROADMAP (linha do tempo + E1) · CLAUDE.md (armadilhas novas:
corpo de função não acompanha rename; pooler session mode aceita BEGIN) ·
nota de sessão · memória · relatório ao dono.
**Teste de aceite:** a pessoa física não percebe nada (fluxos antigos nos
testes visuais, intactos + teste do usuário antigo de T7).

## Fica com o dono (relatório final)
SMTP próprio (bloqueia piloto e o E2E do convite) · revogar `sbp_67de…`
(DEPOIS do deploy de T9, que precisa dele — ou antes, aceitando que T9 fica
pendente) · conferir região · conta na API de CPF + secret · call ·
**expectativa de produto:** a empresa nasce com caixa VAZIO (histórico atual
fica no espaço Pessoal; mover transação entre espaços não existe nesta fase
e a FK composta impede mover linha avulsa).
