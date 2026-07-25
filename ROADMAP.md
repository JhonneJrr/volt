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

## Trilha C — Segurança / Qualidade (Fases 17–22)

Do backlog da auditoria (saúde 7,5/10, zero críticos). Ver `.claude/` e memória de auditoria.

| Fase | Entrega | Status |
|------|---------|--------|
| 17 | Auth + MFA/2FA (TOTP) + política de senha + confirmação de e-mail | ✅ |
| 18 | Edge hardening: `getUser`→401, limites de mensagens, escape de ilike | ✅ |
| 19 | Banco/RLS: propriedade de FK (UNIQUE + FK composta) + deny-by-default (REVOKE) — co-desenhar com a Fase 16 | ✅ |
| 20 | Frontend/PWA: CSP/headers no `vercel.json`, boleto consumir-e-apagar do cache, SW validar origem/tipo | ✅ |
| 21 | Bugs de produto: meta concluída não volta a ativa; propostas de memória somem no reload | ⏳ |
| 22 | Qualidade: TypeScript strict, Vitest, code-splitting do bundle, lote de a11y, CI | ⏳ |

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
    parou de mentir "Conta criada!" e agora avisa que a conta já existe.
    ← **última entrega (2026-07-25)**

**Próxima da fila (aguardando sinal do dono):** Segurança Fase 21 (bugs de
produto: meta concluída não volta a ativa; propostas de memória somem no
reload), ou Consultor Fase 6 (diagnóstico de saúde financeira) — a decisão é
do dono a cada fase.

### Decisões/pendências do dono (fora do código)
- **⚠️ Confirmação de e-mail pode bloquear usuários novos** (descoberto em 2026-07-25,
  ao corrigir o bug de senha): `/auth/v1/settings` do projeto retorna
  `mailer_autoconfirm: false` — todo cadastro novo exige confirmar o e-mail antes de
  entrar. O SMTP embutido do Supabase no plano free é fortemente limitado (poucos
  e-mails por hora e, em projetos novos, entrega restrita a membros do projeto), então
  quem for testar o app pode criar a conta e nunca receber o link. **Ação do dono:**
  conferir no dashboard (Authentication → Emails/SMTP) se um SMTP próprio está
  configurado e se o e-mail de confirmação chega a um endereço externo. Se não chegar,
  as saídas são configurar um SMTP grátis (ex.: Resend) ou desligar a confirmação
  temporariamente para os testes. Fora do escopo do fix de senha por decisão do dono.
- **HSTS `preload`** (`app/vercel.json`): ideal em domínio próprio, mas é tiro no pé
  se o app roda num subdomínio `*.vercel.app` (que o dono não controla). Se for
  vercel.app, remover `preload` do header `Strict-Transport-Security`. **Decisão pendente.**
- Conferir no deploy publicado: build da Vercel passa (o `check:csp` roda lá) e o
  console do app sem violação de CSP.
- Pendências antigas da Fase 17 (ações do dono): revogar o token `sbp_` no dashboard,
  trocar a própria senha (a política nova só vale p/ senhas novas) e ativar o 2FA.

---

*Convenções do projeto: nunca avançar de fase sem sinal explícito; sempre verificar
ponta a ponta com Playwright antes de dar por pronto; só ferramentas grátis.*
