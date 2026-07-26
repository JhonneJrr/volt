# Meus Gastos — instruções para o assistente

## Antes de qualquer coisa

1. **`ROADMAP.md` é a fonte da verdade do progresso.** Leia-o antes de propor
   trabalho: ele diz qual foi a última entrega, o que está pendente do dono e qual
   é a próxima fase da fila.
2. **O dono escolhe a próxima fase a cada fase.** Não emende uma na outra sozinho.
3. **Commits vão direto no `master`**, sem branch — é a convenção do projeto, já
   consentida. A Vercel faz auto-deploy de `origin/master`, então todo push publica.

## Regras duras de segurança

- **Nenhum teste pode criar usuário real** no Supabase de produção
  (ref `ngqebrprfnxbkrcbptns`). Um `signUp` de verdade dispara o trigger
  `handle_new_user()`, que escreve em `perfis`, `categorias` e `contas`. Em teste de
  browser, intercepte `**/auth/v1/signup` com `page.route` + `route.fulfill`.
- **Nenhum token do Supabase em arquivo versionado** — use o placeholder
  `$SUPABASE_ACCESS_TOKEN`. Valores reais só em `credenciais-supabase.secret.txt`
  (git-ignored). Em 2026-07-25 um token vazou exatamente assim, colado num curl
  dentro de um plano em `docs/` — e continua no histórico do Git.
- `lib/` é a **única porta** para o backend. Telas não importam
  `@supabase/supabase-js` direto.

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:
- For codebase questions, first run `graphify query "<question>"` when graphify-out/graph.json exists. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).

### Notas deste projeto

- O grafo cobre **código + SQL** (o `tree_sitter_sql` está instalado via
  `pip install "graphifyy[sql]"` — sem ele as 17 migrations não entram no grafo).
  Os **documentos** (`ROADMAP.md`, `PROJETO.md`, `DEPLOY.md`, planos em `docs/`)
  **não** estão indexados: isso exigiria extração semântica com LLM. Leia-os
  direto — o grafo não substitui o ROADMAP.
- `graphify-out/` é **git-ignored** (1,3 MB de JSON gerado que mudaria a cada
  commit). O hook `post-commit` reconstrói o grafo localmente; quem clonar o repo
  gera o seu com `graphify extract . --code-only`.
- `.graphifyignore` existe para garantir que o arquivo de credenciais nunca seja
  indexado, mesmo se alguém rodar com `--no-gitignore`. **Não remova.**
