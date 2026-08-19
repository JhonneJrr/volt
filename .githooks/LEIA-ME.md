# Hooks versionados

Estes hooks vivem no repositorio (e nao em `.git/hooks/`, que nao e versionado)
para sobreviverem a um clone novo.

**Ativar depois de clonar:**

```
git config core.hooksPath .githooks
```

Sem esse comando, o git usa `.git/hooks/` e nenhum destes roda.

## O que cada um faz

- **pre-commit** — duas travas:
  1. **Varredura de segredo**, sempre. Barra commit que contenha token do
     Supabase (`sbp_`), token da Vercel (`vcp_`), token do GitHub
     (`ghp_`/`github_pat_`), chave privada, JWT ou senha de banco em URL.
     Existe porque em 2026-07-25 um Access Token foi colado dentro de um
     `curl` de exemplo, num documento em `docs/`, e foi para o GitHub — o
     `.gitignore` nao pega isso, porque o segredo estava DENTRO de um arquivo
     legitimo. Custou abandonar o repositorio inteiro em 2026-08-07, porque
     commit orfao sobrevive a reescrita de historico no GitHub.
  2. **Lint e build**, so quando `app/` foi tocado. O push e auto-deploy na
     Vercel; sem isso, codigo quebrado chega a producao antes do CI reprovar.
- **post-commit** — reconstroi o grafo do graphify em segundo plano.
- **post-checkout** — idem, ao trocar de branch.
- **provar-mutacao.sh** — NAO e hook: e o instrumento que mede o `pre-commit`.
  `sh .githooks/pre-commit --autoteste` prova que o detector ACERTA;
  `sh .githooks/provar-mutacao.sh --censo` prova que ele DISCRIMINA — afrouxa um
  ponto por vez e exige vermelho. Roda no CI. Mutacao que nao muda o arquivo
  aborta como `MUTACAO NAO APLICOU — INVALIDO` em vez de virar verdicto: esse
  `exit=0` de mentira e o jeito mais comum de um verde falso entrar.

  O censo mede **duas metades**, e a diferenca importa: a **deteccao** (o regex)
  pelo `--autoteste`, e a **enumeracao** (quais arquivos o hook varre) pelo
  `--autoteste-completo`. Ate 2026-08-19 so a primeira era medida — e foi
  exatamente na segunda que uma auditoria adversarial achou dois vazamentos:
  segredo acrescentado num arquivo **renomeado** no mesmo commit escapava do
  `--diff-filter=ACM`, e segredo **em stage** passava se o arquivo fosse apagado
  do disco. Os dois estao travados por caso de fluxo e por mutacao agora.

**Pular num caso legitimo:** `git commit --no-verify`.
