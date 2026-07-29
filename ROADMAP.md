# Roadmap — Meus Gastos

Ordem completa das fases do projeto, da fundação até o que ainda falta.
Status: ✅ feito · ⏳ pendente · 🔮 ideia (não priorizada).

> O projeto roda em **três trilhas paralelas** (Consultor IA, Features novas,
> Segurança/Qualidade). A numeração indica prioridade **dentro de cada trilha**,
> não a ordem cronológica em que foram/serão feitas — elas se intercalam conforme
> o dono dá o sinal. A seção final ("Linha do tempo real") mostra a ordem de fato.

---

## Fundação (pré-numeração)

Blocos sequenciais entregues antes de o projeto adotar numeração por fases.

| # | Entrega | Status |
|---|---------|--------|
| F0 | App base: 5 abas + Ajustes com dados reais (auth + RLS + CRUD + realtime) — 💸 Gastos, 💰 Carteira, 🎯 Metas, 📈 Análises, ⚙️ Ajustes | ✅ |
| F1 | Consultor IA v1 — chat sobre dados reais + lançamento por linguagem natural (propõe → confirma → grava), via Edge Function na API do GitHub Models | ✅ |
| F2 | Migração de ícones emoji → Lucide em todo o app (migração 0012) | ✅ |
| F3 | PWA instalável + Boleto via Web Share Target (service worker, offline, A2HS) | ✅ |
| F4 | Deploy — GitHub privado `JhonneJrr/meus-gastos` + Vercel com auto-deploy | ✅ |
| F5 | Correção de bugs de usabilidade nos formulários (foco, parsing de valor pt-BR) | ✅ |

---

## Trilha A — Consultor IA v2 (Fases 1–7)

Plano detalhado em `.claude/plans/logical-singing-eich.md`.

| Fase | Entrega | Schema novo | Tools novas | Status |
|------|---------|-------------|-------------|--------|
| 1 | Histórico de conversas persistido (sobrevive a reload; toggle de histórico, export .md, indicador de contexto) | `conversas`, `mensagens` | — | ✅ |
| 2 | Metas ativas via chat (aportar/criar/ajustar) | — | `propor_aporte`, `propor_meta`, `propor_ajuste_meta` | ✅ |
| 3 | Editar/excluir transação, criar orçamento, múltiplas propostas por resposta | — | `buscar_transacao_candidata`, `propor_edicao_transacao`, `propor_exclusao_transacao`, `propor_orcamento` | ✅ |
| 4 | Memória de longo prazo (fatos do usuário) | `fatos_usuario` | `lembrar_fato`, `esquecer_fato` | ✅ |
| 5 | Proatividade (insight determinístico ao abrir a aba, sem gastar cota) | `consultor_insights` | — | ✅ |
| 6 | Diagnóstico de saúde financeira (nota + parecer) | — | `calcular_saude_financeira` | ⏳ |
| 7a | Contexto macro (IPCA/CDI via **API do Banco Central**) | — (cache opcional) | `consultar_indice_economico` | ⏳ |
| 7b | **Carteira de investimentos** (começa só somando o valor investido) | `ativos`, `movimentos_investimento` | `consultar_investimentos`, `propor_movimento_investimento` | ⏳ |

**Extensões opcionais (mesmo schema, sem compromisso):**
- 5B — redação do insight proativo por LLM (≤1/dia).
- Ligar as 3 famílias de insight de "segunda leva" (patrimônio, categoria sem orçamento, meta quase concluída).
- Cotação de investimento ao vivo (via **brapi.dev** p/ ações/FIIs e **CoinGecko** p/ cripto — grátis). 🔮

---

## Trilha B — Features novas (Fases 8–16)

Do brainstorm de jul/2026. Todas pendentes. Só ferramentas **grátis** (sem API paga).

| Fase | Entrega | Status |
|------|---------|--------|
| 8 | Atalhos PWA | ⏳ |
| 9 | Webhooks de saída (Database Webhooks nativo) | ⏳ |
| 10–11 | Auto-categorização (dicionário → aprende) | ⏳ |
| 12 | OCR de recibo (IA multimodal) | ⏳ |
| 13 | Importador OFX/CSV | ⏳ |
| 14 | **API de entrada (chave pessoal)** — receber transações de fora; fundação da captura automática | ⏳ |
| 15 | Push real (Web Push + cron) | ⏳ |
| 16 | Conta compartilhada/família (alto esforço). ⚠️ A FK composta da Fase 19 protege o modelo single-owner — compartilhar exigirá **revisitar a semântica de propriedade** (re-chavear em grupo/household), não só somar uma tabela de convite | ⏳ |

---

## Trilha C — Segurança / Qualidade (Fases 17–23)

Do backlog da auditoria (saúde 7,5/10, zero críticos). Ver `.claude/` e memória de auditoria.

| Fase | Entrega | Status |
|------|---------|--------|
| 17 | Auth + MFA/2FA (TOTP) + política de senha + confirmação de e-mail (⚠️ a confirmação foi ativada, mas a configuração de URL/SMTP ficou pendente e hoje **impede** qualquer usuário novo de entrar — ver pendências do dono) | ✅ |
| 18 | Edge hardening: `getUser`→401, limites de mensagens, escape de ilike | ✅ |
| 19 | Banco/RLS: propriedade de FK (UNIQUE + FK composta) + deny-by-default (REVOKE) — co-desenhar com a Fase 16 | ✅ |
| 20 | Frontend/PWA: CSP/headers no `vercel.json`, boleto consumir-e-apagar do cache, SW validar origem/tipo | ✅ |
| 21 | Bugs de produto: meta concluída não volta a ativa; propostas de memória somem no reload | ⏳ |
| 22 | Qualidade: TypeScript strict, Vitest, code-splitting do bundle, lote de a11y, CI | ⏳ |
| 23 | Recuperação e troca de senha: `resetPasswordForEmail` + tela de redefinir + trocar senha no `SegurancaCard` de Ajustes. Hoje não existe nada disso no app — quem esquecer a senha de 12 caracteres fica sem saída a não ser o dashboard | ⏳ |

---

## Fora da numeração

| Item | Descrição | Status |
|------|-----------|--------|
| App Android | Capacitor (Ionic, não Expo) + plugin Kotlin de `NotificationListenerService` p/ captura de PIX/cartão. Mesmo código React empacotado num app único. É o grande passo pra virar nativo. | ⏳ (adiado) |
| Open Finance | **DESCARTADO** (2026-07-12): agregadores custam R$2,5k–6k/mês. Substituído pela captura por notificação. | ❌ |
| Voz no Consultor | Botão de microfone no Composer (começar pela Web Speech API do navegador, grátis) | 🔮 |
| Consultor via WhatsApp | Conversar/receber lembretes no WhatsApp; sobrepõe à Fase 5. Exige app Meta Business + templates aprovados p/ msgs proativas | 🔮 |

---

## Linha do tempo real (ordem cronológica do que foi entregue)

1. Fundação F0–F5 (app base → Consultor v1 → ícones Lucide → PWA → deploy → fix de forms)
2. Consultor IA v2 — Fase 1 (histórico)
3. Consultor IA v2 — Fase 2 (metas via chat)
4. Consultor IA v2 — Fase 3 (editar/excluir + múltiplas propostas)
5. Consultor IA v2 — Fase 4 (memória de longo prazo)
6. Consultor IA v2 — Fase 5 (proatividade)
7. Segurança — Fase 17 (Auth + MFA)
8. Segurança — Fase 18 (Edge hardening)
9. Segurança — Fase 19 (Banco/RLS: FK composta + deny-by-default)
10. Segurança — Fase 20 (Frontend/PWA: CSP/headers no `vercel.json`, boleto
    consumir-e-apagar do cache, SW validar origem/tipo — verificado ponta a
    ponta sob a CSP real: login + 5 abas + Realtime + Consultor sem violação
    de `script-src`/`connect-src`; guarda do SW contra POST não-navigate
    confirmada. Fast-follow da revisão: guardrail `app/scripts/check-csp-host.mjs`
    no `build` (falha se o host do `VITE_SUPABASE_URL` divergir do `connect-src`),
    limite do boleto 10→20 MB, CSRF-ish residual documentado)
11. **Fix urgente:** cadastro de usuários novos bloqueado — a política de senha
    da Fase 17 (mín. 12 caracteres + minúscula/maiúscula/dígito, aplicada via
    Management API) nunca foi refletida na UI: `LoginPage` anunciava "6
    caracteres" e a tradução de erro escondia a exigência real atrás de uma
    mensagem genérica ou errada. Corrigido: validação client-side com a mesma
    regra do servidor + `isAuthWeakPasswordError` pra mostrar a exigência
    certa. Verificado com Playwright (senha fraca bloqueada no cliente sem
    round-trip; senha válida chega intacta à chamada de rede — sem criar
    usuário real em produção). Revisão final do branch corrigiu mais dois
    pontos: o import direto de `@supabase/supabase-js` na tela saiu de lá e
    virou `ehErroDeSenhaFraca` em `lib/hooks/useAuth`, respeitando a regra de
    só o `lib/` falar com o Supabase; e o cadastro repetido, que o Supabase
    esconde por anti-enumeração (sucesso sem sessão e `identities` vazio),
    parou de mentir "Conta criada!" e agora avisa que a conta já existe
    (`cb36baf`). Entrou junto uma melhoria de acessibilidade (`72b3aa1`): o
    foco vai para o campo Senha quando a validação falha, para o leitor de
    tela anunciar o erro — e o mesmo commit corrigiu um `aria-describedby`
    órfão em `app/src/components/ui/Input.tsx`.
    ⚠️ **Ressalva honesta:** isso derrubou a barreira da *senha*, não fez o
    cadastro funcionar ponta a ponta — quem se cadastrasse ainda esbarrava na
    confirmação de e-mail. Em **2026-07-26** o dono corrigiu o Site URL no
    dashboard (`localhost:3000` → `https://gastoss-pi.vercel.app`), o que
    destravou o link de confirmação. Restou só o teto de 2 e-mails/hora do SMTP
    embutido — ver a pendência logo abaixo.
    ← **última entrega (2026-07-25)**

**Em andamento: Fase 21** — escolhida pelo dono em 2026-07-29, entrega única
(não fatiada). **Plano escrito e SQL validado; nenhuma linha de código entrou
no app ainda.** Ver `docs/superpowers/plans/2026-07-29-fase21-bugs-produto.md`,
que tem o passo a passo, e `docs/superpowers/plans/fase21-artefatos/` com a
migration 0017 e os scripts de teste.

Decisões do dono nesta fase:
1. O bug das metas tem os **dois** lados no escopo: a meta que trava em
   "concluída" depois de apagar aporte/subir o alvo, **e** a ausência de um
   controle para reabrir uma meta que bateu o alvo.
2. `metas.status` continua **materializado, reconciliado por trigger no banco**
   (migration 0017, coluna nova `status_manual` para decisão humana).
3. O bug das propostas de memória corrige **também a perda de dado**.

⚠️ **O bug das propostas de memória é pior do que "o card some":** ele apaga
dado no banco. `atualizarStatusProposta` (`useConsultor.ts:416`) regrava o array
`mensagens.propostas` inteiro a partir da versão em memória — que a releitura já
mutilou — e `services/mensagens.ts:32` faz `update({ propostas })` sem merge.
Numa mensagem com `[transacao, lembrar_fato]`, basta recarregar a página e
**confirmar ou descartar** a proposta vizinha para a de memória sumir do banco
em definitivo. Descartar também dispara. **O que já foi perdido não volta** —
não há backfill possível.

🔴 **Achado que muda o escopo:** o banco e o front discordam com dados comuns.
O gatilho soma em `numeric` exato; `lib/metas.ts` soma em float do JavaScript.
Medido: 10 aportes de R$ 0,10 num alvo de R$ 1,00 → banco conclui, front não
(`0.9999999999999999`). O front precisa somar em centavos inteiros, senão a
Fase 21 entrega a mesma classe de bug que veio matar.

**Infra nova:** o projeto ganha sua primeira suíte de testes. Não precisa de
Docker nem do CLI do Supabase — `@electric-sql/pglite` roda PostgreSQL 18.3 real
em WASM (plpgsql, triggers, enums), offline, e o runner do `playwright` que já
está instalado roda teste unitário sem subir browser. Isso é o que torna a 0017
testável antes de ir para a produção; até aqui, todas as 16 migrations foram
aplicadas direto lá.

**Depois da 21, a fila volta a ser:** Consultor Fase 6 (diagnóstico de saúde
financeira) ou Qualidade Fase 22 — a decisão é do dono a cada fase.

### Decisões/pendências do dono (fora do código)
- **🚨 URGENTE — revogar o token de acesso `sbp_67de…426f`** (descoberto em
  2026-07-25). Esse token estava em texto puro em
  `docs/superpowers/plans/2026-07-16-fase19-banco-rls.md` (7 comandos curl). O arquivo é
  versionado e foi pushado pro GitHub desde o commit `77be5ad`. Na descoberta ele
  respondia **HTTP 200** na Management API — ou seja, controle total do projeto para
  quem tivesse o arquivo. Já feito: as ocorrências viraram `$SUPABASE_ACCESS_TOKEN` e o
  `.gitignore` ganhou um aviso de que ele não protege segredos colados dentro de arquivos
  versionados. **Falta, e só o dono pode fazer:** revogar em
  https://supabase.com/dashboard/account/tokens. Trocar o texto no arquivo **não apaga o
  token do histórico do git** — ele continua recuperável em qualquer clone; revogar é a
  única remediação real. (O token antigo `sbp_2e1106…`, de
  `credenciais-supabase.secret.txt`, **já está revogado** — a API responde 401. Essa
  pendência está cumprida.)
- **Confirmação de e-mail — limite de envio** (era "bloqueia usuários novos"; verificado
  na Management API em 2026-07-25, ao corrigir o bug de senha — essa config vive só no
  dashboard, não há migration SQL dela). Fatos, não suposições:
  - `mailer_autoconfirm: false` → todo cadastro novo exige confirmar o e-mail antes de entrar;
  - `smtp_host` e `smtp_admin_email` **null** → não há SMTP próprio, usa o embutido do Supabase;
  - `rate_limit_email_sent`: **2 e-mails por hora** no projeto inteiro;
  - ~~`site_url` = `http://localhost:3000`~~ → **corrigido pelo dono em 2026-07-26** para
    `https://gastoss-pi.vercel.app`. Era o pior dos três: o link de confirmação apontava
    para uma máquina que o testador não tem. Como o `signUp` em
    `app/src/lib/hooks/useAuth.ts` não passa `emailRedirectTo`, o link depende
    inteiramente desse campo — com ele certo, o link agora abre o app publicado.

  **Estado em 2026-07-26:** com o Site URL corrigido, o link de confirmação passou a
  funcionar — o caminho do testador está desbloqueado. **O que sobrou:** o limite de
  **2 e-mails/hora** do SMTP embutido, que é do projeto inteiro, não por usuário. Com
  poucos testadores dá para conviver; a partir do terceiro cadastro na mesma hora o
  e-mail simplesmente não sai. **Saídas quando incomodar:** (a) configurar um SMTP
  grátis (ex.: Resend); (b) desligar `mailer_autoconfirm` durante a rodada de testes.
  Nenhuma das duas é urgente — reavaliar depois do primeiro teste real.
- **HSTS `preload`** (`app/vercel.json`): ideal em domínio próprio, mas é tiro no pé
  num subdomínio `*.vercel.app` (que o dono não controla). Com a URL confirmada
  (`https://gastoss-pi.vercel.app`, subdomínio da Vercel), **a condição se cumpriu**:
  remover `preload` do header `Strict-Transport-Security`. Fica para a Fase 21.
- Conferir no deploy publicado: build da Vercel passa (o `check:csp` roda lá) e o
  console do app sem violação de CSP.
- ~~**URL de produção do app não está registrada**~~ — resolvido em 2026-07-26: o dono
  informou `https://gastoss-pi.vercel.app`, agora registrada no topo do `DEPLOY.md`
  junto com os valores exatos de Site URL e Redirect URLs a colar no dashboard.
- Pendências antigas da Fase 17 que continuam válidas (ações do dono): **trocar a
  própria senha** (a política nova só vale p/ senhas novas) e **ativar o 2FA**.
  ⚠️ Atenção: **não existe tela de trocar senha no app** — `features/auth/` só tem
  `LoginPage`, `DesafioMfa` e `senhaPolitica`, e o `SegurancaCard` de Ajustes só oferece
  2FA. Hoje a troca só dá pelo dashboard do Supabase; a tela vem na Fase 23.

---

*Convenções do projeto: nunca avançar de fase sem sinal explícito; sempre verificar
ponta a ponta com Playwright antes de dar por pronto; só ferramentas grátis.*
