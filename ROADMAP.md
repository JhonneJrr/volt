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
| F4 | Deploy — GitHub privado + Vercel com auto-deploy. ⚠️ **Em 2026-08-07 o repositório mudou para `JhonneJrr/volt`**: o `meus-gastos` foi abandonado porque o histórico dele guardava o Access Token vazado (`sbp_67de…`) em commits órfãos que sobrevivem à reescrita de histórico. O `volt` nasceu vazio e recebeu só o histórico já limpo, então não tem objeto órfão nenhum | ✅ |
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
| 6 | Diagnóstico de saúde financeira (nota + parecer) | — | `calcular_saude_financeira` | ✅ 2026-08-01 (item 18) |
| 7a | Contexto macro (IPCA/CDI via **API do Banco Central**) | — (cache opcional) | `consultar_indice_economico` | ⏳ |
| 7b | **Carteira de investimentos** (v1: posição, com cotação ao vivo) | `ativos` | `consultar_investimentos` | ✅ 2026-08-01 (item 20) |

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
| 12 | OCR de recibo (IA multimodal) | ✅ 2026-08-01 — foto de nota fiscal (item 18 da linha do tempo) |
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
| 21 | Bugs de produto: meta concluída não volta a ativa (status reconciliado por gatilho, migration 0017 + `status_manual`); propostas de memória somem no reload (e eram APAGADAS do banco na regravação — corrigido); soma de progresso em centavos; primeira suíte de testes (PGlite); HSTS sem preload | ✅ |
| 22 | Qualidade: TypeScript strict, code-splitting do bundle, lote de a11y, CI (item "Vitest" removido em 2026-07-30 — a Fase 21 já deixou o projeto com testes reais via `playwright/test` + PGlite; um segundo runner seria redundância) | ✅ |
| 23 | Recuperação e troca de senha: `resetPasswordForEmail` + tela de redefinir + trocar senha no `SegurancaCard` de Ajustes. Hoje não existe nada disso no app — quem esquecer a senha de 12 caracteres fica sem saída a não ser o dashboard | ⏳ |
| 24 | **Polimento e segurança final** (fim do projeto, não antes). Passada única de revisão/endurecimento sobre tudo que foi construído rápido demais para esperar essa análise — inclusive decisões conscientes do modo empresa que trocaram rigor por velocidade (ex.: verificação de CPF hoje cogitada via API de terceiro de origem não declarada, ver pesquisa em `Volt-Empresa/`). Lembrete, não escopo — o que entra aqui só se decide quando o projeto estiver completo. | 🔮 |

---

## Trilha D — Modo Empresa

> 📍 **A fonte da verdade desta trilha é [`docs/ROADMAP-EMPRESA.md`](docs/ROADMAP-EMPRESA.md).**
> A tabela abaixo cobre até a Fase 6; **de 27/08 em diante a trilha virou uma
> campanha de reestruturação de UI/UX de 4 telas** (Hierarquia, DRE, Análises,
> Painel), fatiada em planos A1/A2/A3a/A3b + Fases B e C. O estado de produção
> **diverge da branch** — o detalhe mora lá, medido, com data.
>
> **Em 28/08:** A1, contraste AA e A2 publicados em `origin/master`; **A3a em
> execução** num worktree, ainda **não publicado**.
>
> **Em 20/09:** a fase **Contas (setor 12)** — saldo do título, conciliação
> bancária, cartão de crédito com fatura e a fusão de "Contas" com
> "Pendências" — está **FECHADA**, com o portão medido verde. As Ondas A a D
> estão publicadas em `origin/master` (`700f768`) e as migrations
> `0066`/`0067`/`0068` já aplicadas em produção; os commits da **T25** e o
> desta documentação seguem **retidos no worktree**, sem push, à espera da
> sua palavra. Detalhe — portão medido, as 26 tarefas com o commit de cada
> uma, e as dívidas **245 a 257**: `docs/ROADMAP-EMPRESA.md`, seção "Da fase
> Contas". O que sobrou para você decidir ou fazer:
> `docs/PENDENTE-DO-DONO.md`, itens **67 a 78**.
>
> ⚠️ **A entrada 21 da linha do tempo, mais abaixo, está DESATUALIZADA**: ela diz
> que `consultar-cnpj`, `verificar-cpf` e a `consultor-ia` corrigida não subiram.
> As três estão ACTIVE em produção **desde 2026-08-07 17:09 UTC** (medido na
> Management API em 2026-08-20). O texto foi escrito antes de o token ter sido
> recuperado do backup e nunca corrigido.

Nasceu da entrevista de 2026-08-01 (interesse real de uma empresa). Pesquisa de
fundamento em `Obsidian-MeusGastos/Volt-Empresa/` (12 notas + síntese).

| Fase | Entrega | Status |
|------|---------|--------|
| E1 | **Login novo + cadastro PF/PJ + tenancy** — login segue e-mail+senha; documento só no onboarding pós-signup; CNPJ é do espaço, CPF de cada pessoa; `espacos`+`espaco_membros`+convite por token (uso único, 7 dias); re-chave `usuario_id→espaco_id` em 6 tabelas; verificação de CNPJ (APIs públicas) e CPF (API de terceiro — risco aceito, revisar na Fase 24). Hierarquia de papéis adiada (call). Spec: `docs/superpowers/specs/2026-08-06-login-empresa-design.md` · Plano (com estado de execução e roteiro de retomada): `docs/superpowers/plans/2026-08-06-login-empresa.md` | ⏳ **QUASE COMPLETA em 2026-08-07 — falta publicar.** **Em produção:** migrations **0020–0025 aplicadas e verificadas** (backup em `Documents\volt-backups\`) + o frontend da T6 (provider `EspacoAtivo`, 6 services por espaço) commitado e pushado (`154b439`). **Pronto e NÃO publicado** (vive só no working tree): T6b (`consultor-ia` filtrando por `espaco_id`), T7 (onboarding pós-cadastro com os 3 caminhos), T8 (seletor de espaço, convite, membros via RPC) e T9 (Edge Functions `consultar-cnpj` e `verificar-cpf`). **Bloqueio RESOLVIDO — medido em 23/08/2026 pela Management API:** as 3 Edge Functions estão **ACTIVE**. `consultar-cnpj` v1 (07/08 14:09), `consultor-ia` **v12** (07/08 14:10) e `verificar-cpf` v1 (07/08 14:10). A janela do T6b está **FECHADA**: o commit que fez o consultor filtrar por `espaco_id` é `a687b3a`, de 07/08 às **11:50** — duas horas e vinte ANTES do deploy da v12 —, e `git log --since="2026-08-07 14:10" -- supabase/functions/consultor-ia/` volta vazio, ou seja nada mudou depois. O Consultor **não** soma caixa de empresa ao pessoal. ⚠️ O texto anterior desta linha afirmava o contrário e ficou **16 dias desatualizado**; foi repassado ao dono como risco vivo antes de alguém medir. `supabase/schema.sql` regenerado do catálogo de produção (reflete até a 0025) |
| E2+ | Papéis diferenciados, e o resto das 12 notas — o dono escolhe, fase a fase, após as respostas da call | 🔮 |

---

## Fora da numeração

| Item | Descrição | Status |
|------|-----------|--------|
| App Android | Capacitor (Ionic, não Expo) + plugin Kotlin de `NotificationListenerService` p/ captura de PIX/cartão. Mesmo código React empacotado num app único. É o grande passo pra virar nativo. | ⏳ (adiado) |
| Open Finance | **DESCARTADO** (2026-07-12): agregadores custam R$2,5k–6k/mês. Substituído pela captura por notificação. | ❌ |
| Voz no Consultor | Botão de microfone no Composer, Web Speech API do navegador | ✅ 2026-07-31 (item 16 da linha do tempo) |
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

12. **Qualidade — Fase 21** (2026-07-30, entrega única em 8 commits, escolhida
    pelo dono em 2026-07-29). Plano em [[2026-07-29-fase21-bugs-produto]];
    artefatos da investigação em `docs/superpowers/plans/fase21-artefatos/`.
    - **Bug 2 (propostas de memória)** — era pior que "o card some": a releitura
      descartava tipos fora da allowlist (7 de 9; faltavam
      `lembrar_fato`/`esquecer_fato`) e a regravação do array inteiro **apagava
      do banco** a proposta descartada. Agora a releitura nunca perde nada
      (`propostas.ts`, allowlist exaustiva por construção + flag `desconhecida`).
      **O que já foi perdido antes do fix não volta** — não há backfill possível.
    - **Bug 1 (meta travada em "concluída")** — `metas.status` virou propriedade
      do banco: a **migration 0017** (aplicada em produção em 2026-07-30 via
      conexão direta, verificada com smoke test ao vivo) deriva o status da soma
      dos aportes por gatilho, e a coluna nova `status_manual` é o único canal
      de decisão humana (Reabrir / Concluir agora / Voltar ao automático, no
      detalhe da meta e via chat). Apagar aporte reabre; meta reaberta não
      refecha. Backfill auditado em `metas_reabertas_0017` (em produção: 2
      arquivadas viraram override, zero reaberturas). A 0017 levou 10 patches da
      verificação adversarial (overflow de `numeric(14,2)` na soma, NaN,
      backfill que fecharia metas reabertas, ordem do rastro por `criado_em`,
      TRUNCATE, auditoria) — todos provados em `app/tests/migration-0017.spec.ts`.
    - **Soma em centavos** — banco (`numeric` exato) e front (float IEEE-754)
      discordavam com dado comum (10 × R$ 0,10 ≠ R$ 1,00 em float). Toda soma de
      progresso agora é em centavos inteiros, e o critério de "concluída" está
      unificado em `metaEstaConcluida` (cards, resumo, Análises, insights).
    - **Primeira suíte de testes do projeto** — `npm test` (em `app/`) roda o
      runner do `playwright` sem browser + `@electric-sql/pglite` (PostgreSQL
      18.3 real em WASM, offline). 27 testes. Foi o que permitiu validar a 0017
      antes de produção; as 16 migrations anteriores foram aplicadas às cegas.
    - **HSTS sem `preload`** (compromisso quase irreversível que ninguém
      assumiu de propósito).
    - ⚠️ **Riscos residuais registrados:** (a) clobber entre abas em
      `mensagens.propostas` continua — duas abas decidindo propostas da mesma
      mensagem sofrem last-write-wins (pré-existente, ortogonal ao bug 2);
      (b) `metas.atualizado_em` deixou de significar "o usuário editou" (o
      gatilho reescreve a linha); nada lê esse campo hoje, mas sync incremental
      futuro nasce errado se confiar nele; (c) janela do bundle velho até o SW
      atualizar: a escrita antiga de `status` vira no-op de valor (o gatilho
      sobrescreve), mas ainda reescreve a linha e emite um evento Realtime.

13. **Qualidade — Fase 22** (2026-07-30, mesmo dia da Fase 21, 9 tarefas).
    - **TypeScript strict** ligado nos dois `tsconfig` (app e node), zero erros.
    - **3 achados de responsividade fora do escopo original do item do
      ROADMAP**, corrigidos e travados por teste visual: (1) overflow
      horizontal em telas 1024–1280px (`min-w-0` no `AppShell`); (2)
      `table-layout: fixed` nas 4 tabelas `sr-only` dos gráficos, que estufavam
      o scroll em telas estreitas; (3) alvo de toque dos seletores de ícone
      pequeno demais no mobile (`grid-cols-6` até 640px).
    - **FAB novo**: `BotaoCriarFlutuante` + `useFabAoRolar` (aparece só quando
      o cabeçalho sai da vista ao rolar — decisão do dono) substituiu o FAB
      fixo duplicado que existia em Gastos/Carteira/Metas. O botão "criar" do
      cabeçalho é visível em TODAS as larguras (o `hidden sm:inline-flex`
      original não escondia nada — `cn()` não usa tailwind-merge e o
      `inline-flex` incondicional do `Button` sempre vence — corrigido na
      revisão final da fase para refletir isso de propósito); no mobile, o
      FAB assume quando o botão do cabeçalho rola pra fora da vista.
    - **Infra de teste visual**: projetos `unit` e `visual` no
      `playwright.config`, 31 testes no total (27 unit + 4 visuais de
      regressão de layout, cobrindo só os 3 bugs acima).
    - **Lote de acessibilidade**: plugin `jsx-a11y` ligado no lint;
      `prefer-tag-over-role` desligado por incompatibilidade com o design
      system; os 6 avisos reais que o plugin encontrou foram corrigidos.
    - **Code-splitting por rota**: chunk principal caiu de 1,16 MB para
      314 kB, com 6 chunks lazy.
    - **CI** (`.github/workflows/ci.yml`): lint + build + `npm test` (unit +
      visual) em todo push/PR pra `master`. Primeira execução (`82c2bbd`)
      **falhou** no job de testes — 30/31 passaram, 1 falhou (o teste do FAB
      de Metas, "FAB começa escondido e aparece só ao rolar"). Causa raiz
      confirmada por reprodução local com as mesmas variáveis de ambiente do
      workflow: o secret `VITE_SUPABASE_ANON_KEY` **não está cadastrado no
      repo** (ação do dono, não feita por este agente); sem ele,
      `app/src/lib/supabase.ts` lança exceção síncrona na carga do módulo, e o
      app trava (tela em branco) em qualquer rota `/__preview/*` no ambiente
      do CI. O teste do FAB expôs isso por checar a presença de um elemento
      real; os outros 3 testes visuais (as duas checagens de overflow em
      1024/1280px e a de 320px) passam **mesmo com o app travado**, porque
      "sem overflow horizontal" também é verdade numa página em branco — ou
      seja, hoje só 1 dos 4 testes visuais de fato detecta um app que não
      renderizou. O build passa apesar do secret ausente (o `check:csp` usa a
      URL hardcoded do workflow, não a anon key). **Resolvido em 2026-07-30
      17:02 UTC:** o dono cadastrou o secret `VITE_SUPABASE_ANON_KEY` no repo;
      as execuções seguintes do CI (a partir de `82c2bbd`+1) voltaram a passar
      100%.
    - ⚠️ **Riscos residuais registrados:** (a) as rotas `/__preview/*`
      continuam obsoletas fora de teste — sem o secret, caem em erro/tela em
      branco; com o secret, ainda dependem de mocks manuais por teste; (b)
      Ajustes e Consultor não têm varredura visual nenhuma — só as telas que
      já tinham bug entraram na suíte; (c) a regressão visual cobre
      exclusivamente os 3 bugs corrigidos nesta fase, não é uma suíte de
      snapshot geral.

14. **FLUXO — redesenho da interface** (2026-07-30, fora da numeração das
    trilhas, 11 tarefas). Spec em [[2026-07-30-fluxo-design-design]], plano em
    [[2026-07-30-fluxo-redesign]].
    - **Identidade "dinheiro é água".** O cabeçalho de cada aba de lançamento
      virou um *Reservatório*: cartão de vidro com água cujo NÍVEL é dado real
      (% do orçamento do mês usado em Gastos; saídas/entradas em Carteira;
      guardado/alvos em Metas). Sem orçamento definido a água fica num nível
      neutro e o rótulo convida a definir — um medidor sem denominador mentiria.
    - **Respiro:** ao rolar, o Reservatório se estica até as bordas e vira a
      barra do topo, interpolado pixel a pixel por `window.scrollY` (0→110px).
      A água continua visível na barra compacta.
    - **Eclusas:** as barras de orçamento viraram canaletas com água, que enchem
      quando entram na viewport. Mantêm `role="progressbar"`, `aria-valuetext` e
      **todos** os números escritos (gasto, limite, restante, percentual).
      O limiar de alerta é o único do projeto: `LIMIAR_QUASE_ORCAMENTO` = **85%**
      em `lib/orcamento.ts` (o spec cita 80% num texto antigo — o código manda).
    - **Leque Magnético** substituiu o FAB da Fase 22. Toque seco dispara a ação
      da aba; arrastar seleciona por ângulo num arco de 90°; segurar ~350 ms abre
      um segundo anel, por fora, com as ações de configuração. **Cross-tab de
      verdade:** a navegação leva `location.state.abrirCriacao` e a aba de destino
      abre o diálogo ao montar e limpa o estado. De Gastos, Carteira e Metas dá
      para criar as seis ações (gasto, movimentação, meta, aporte, conta,
      categoria — as duas últimas no anel secundário, revelado ao segurar). De
      **Ajustes** só cinco: conta, categoria, gasto, movimentação e aporte — sem
      anel secundário. Falta "meta" ali de propósito: seria a 6ª posição no
      mesmo anel principal, e o teto ergonômico do leque é 4–5 fatias; quem está
      em Ajustes e quer uma meta *nova* (não só aportar numa existente) precisa
      ir até a aba Metas. Todo destino tem caminho sem gesto: o botão do
      Reservatório, o teclado (o FAB responde a `click` com `detail === 0`) e a
      tela de origem de cada ação.
    - **Gota:** ao criar um lançamento a página sobe e uma gota viaja até o
      Reservatório. Suprimida sob `prefers-reduced-motion`.
    - **Tipografia:** face display (Space Grotesk) só nos números, com
      `tabular-nums`; o corpo continua em Inter, na mesma requisição de fonte
      (`index.html`, junto com Inter — sem `@font-face` próprio).
    - **Testes:** 31 → **53 verdes** (27 unit + 4 visuais → 42 unit + 11
      visuais). Os 22 novos: `fluxo.spec.ts` (7, a lógica pura da metáfora da
      água), `leque.spec.ts` (8, a geometria pura do leque) e
      `fluxo-visual.spec.ts` (7, regressão visual — Respiro, botão nos dois
      estados, navegação de mês com a página no topo, texto das eclusas, leque
      por toque, leque por teclado, ausência de overflow em 320/390/1024px). O
      relógio do navegador é congelado em julho/2026 nos testes visuais porque
      os mocks de Gastos têm mês fixo.
    - **Tarefa 11 (fechamento):** verificação de acessibilidade por script
      Playwright (`chromium.launch()` contra `/__preview/gastos` mockado, nos
      moldes de `tests/visual/helpers/mock-rest.ts`) confirmou: (a) sob
      `prefers-reduced-motion`, ondas e transições de altura da água/eclusa
      param (`transition-property: none`), o donut nasce sem animação
      (`isAnimationActive={!matchMedia(reduce)}`) e a gota não aparece ao
      salvar; o Respiro (gesto de scroll) continua funcionando; (b) o rótulo
      "X% do orçamento do mês" é legível sobre a água nos dois temas; (c) sem
      erro de carregamento de fonte, números confirmados em Space Grotesk via
      `getComputedStyle`; (d) `oxlint --jsx-a11y-plugin` zero avisos. A
      verificação **encontrou um bug real** nessa rodada: no estado compacto do
      Reservatório, o VALOR (`ml-auto`) ficava por baixo do botão encolhido —
      a pendência que a Tarefa 4 tinha deixado em aberto. Corrigido em
      `Reservatorio.tsx` com um `paddingRight` dinâmico que reserva o espaço do
      botão (`10px de right-2.5` + a largura interpolada dele + 8px de
      respiro), preso à mesma variável `p` que já governa toda a geometria do
      componente.
    - ⚠️ **Pendências assumidas:** (a) o *fio* de correnteza da lista de
      lançamentos (spec §1.5) **não foi implementado** — nenhuma das 11
      tarefas do plano previa construí-lo; é decoração estrutural, ficou para
      depois; (b) a marola e a contagem animada do número (spec Parte 3, passo
      3) também não — a gota entrega o feedback, o resto era enfeite; (c) as
      ações cross-tab não são testáveis em `/__preview/*`, que vive fora do
      `ProtectedRoute`; (d) os **chips de período no Respiro** (spec §1.2) não
      foram construídos — a prop `children` do `Reservatorio` existe desde a
      Tarefa 4 e nunca foi usada por nenhuma das três páginas; (e) o **feixe
      direcional** do leque (spec §2.2, a trilha visual que acompanha o dedo do
      centro até a bolha mirada) não foi implementado — a mira muda de bolha
      ativa, mas sem o traço entre elas; (f) o **destaque temporário do
      lançamento novo na lista** (spec Parte 3, passo 4 — o item recém-criado
      deveria piscar/realçar por um instante) também não — a gota entrega o
      feedback no Reservatório, a lista não reage.
    - ⚠️ **Riscos residuais:** teto de 4–5 fatias por anel no leque (ações
      novas vão para o secundário, não para o principal — Ajustes já está no
      teto do anel principal, sem secundário disponível); as ondas animam
      enquanto o Reservatório está visível — se aparecer queixa de bateria,
      pausar via `IntersectionObserver`; ninguém está medindo se o gesto do
      leque é descoberto; o Respiro depende de `window.scrollY` e precisa ser
      reapontado se o app passar a rolar num container próprio; **nenhuma
      cobertura de gesto touch na suíte** — todos os testes do leque
      (`leque.spec.ts`, `fluxo-visual.spec.ts`) usam ponteiro mouse. O fix do
      `touch-action: none` no FAB (fast-follow de 2026-07-30) foi por análise
      de código, não por teste automatizado de gesto touch real.
    - **Fast-follows da revisão final** (2026-07-30, mesmo dia, antes de
      qualquer nova fase): `touch-none` no FAB do leque (sem ele, `pointercancel`
      matava o arrasto em touch real); `role="progressbar"` das eclusas movido
      da raiz para um wrapper interno de tamanho estável, sem texto próprio
      (a água segue decorativa/`aria-hidden`; a raiz tinha filhos podados da
      árvore de acessibilidade — "Children Presentational" do ARIA); `aria-valuetext`
      das eclusas ganhou o estado "quase no limite" entre 85–100%; subtítulo de
      Metas ("Seus objetivos e o quanto falta para cada um.") reposto via
      `delta` do Reservatório; cleanup do timeout do anel secundário no
      unmount; `scrollTo` da gota respeita `prefers-reduced-motion`; cross-tab
      de Ajustes ganhou "aporte" (ver acima). **Sobre o `h1` do Reservatório ao
      rolar:** a raiz do problema é a mesma dos avisos anteriores — o bloco
      expandido vira `inert`/`aria-hidden` ao encolher, e o único `h1` da
      página vivia lá dentro. Corrigido com um `<h1 className="sr-only">`
      sempre presente, IRMÃO do bloco expandido/compacto (o `h1` visível virou
      `<span>`). **Decisão pragmática mantida:** as setas de navegação de mês
      (`periodo`) continuam dentro do bloco `inert` quando compacto — com o
      header compacto (rolado), a navegação de mês fica temporariamente
      inacessível por teclado/leitor de tela; é preciso rolar de volta ao topo
      para trocar de mês. Mover `periodo` para fora do `inert` foi avaliado e
      descartado: sem mudar o layout compacto (que não tem espaço para as
      setas), a única forma de mantê-lo interativo ali é deixá-lo focável
      enquanto visualmente oculto por opacidade — "foco fantasma" para quem
      usa teclado com visão, pior troca que a limitação atual.

15. **MARÉ — a identidade visual do FLUXO** (2026-07-31, fora da numeração das
    trilhas, 13 tarefas). Spec em [[2026-07-31-mare-identidade]], plano em
    [[2026-07-31-mare-implementacao]].
    - **A viewport virou o reservatório — e o dono desligou a água depois de
      ver no celular.** A camada `Mar` + `marContexto` é montada uma vez pelo
      `AppShell` e entrega céu opaco, corpo d'água com linha real deslocada por
      `translateY` (nunca `height`), superfície ondulando, 5 bolhas recortadas
      dos corredores com `backdrop-filter`, e o véu do mergulho que escurece o
      fundo ao rolar (opacidade por `ref` em `requestAnimationFrame` coalescido
      — zero `setState` por quadro). Tudo `fixed`/`absolute`: 0px de fluxo em
      todos os estados (a invariante que protege o `useRespiro` do ciclo-limite
      já pago com uma sessão).
      **⚠️ EM 2026-07-31 o dono avaliou em aparelho real e pediu a água de
      FUNDO fora:** gostou da água de dentro do cartão (o Reservatório, fase
      FLUXO — intocado), não da do fundo. Nenhuma página chama `useMar`, então
      **o app inteiro fica em calmaria**: céu e mergulho, sem linha d'água,
      sem ondas, sem bolhas. **Nada foi apagado** — `Mar.tsx`, `marContexto` e
      os tokens seguem compilados e testados; religar é `useMar(nivelAgua)` nas
      3 páginas e trocar 2 `test.skip` por `test` em `mare.spec.ts`. A calmaria
      já era o estado padrão do contexto (era como Análises/Ajustes/Consultor
      se comportavam), então o desligamento não inventou caminho novo.
    - **Cartões viraram boias:** `GlassCard` perdeu o `backdrop-blur-xl` (com
      o fundo mudando a cada quadro, refiltrar 5–8 regiões por tela seria
      custo permanente) e ganhou `shadow-boia` (sombra rasa + reflexo de
      refração por baixo); os `StatTile` balançam (`boia-balanco`, teto de 3
      por tela). Números em face display com `tabular-nums` (`.num`) e halo
      submerso no escuro.
    - **O Fio:** as listas de Gastos e Carteira viraram linha do tempo — uma
      prumada por dia com nó de cabeçalho e nós por item na cor da categoria,
      micro-bolhas só nos 3 primeiros itens do primeiro grupo (teto por prop,
      nunca seletor global), e a pílula do total do dia em água soft com o
      texto do `--text-primary`. Tudo decorativo é `aria-hidden` e a árvore
      de acessibilidade da lista não mudou.
    - **O Leque virou Leme:** quarto-de-disco de setores ladrilhados (SVG,
      geometria pura em `lib/leque.ts`, testável em Node) com letreiro que
      nomeia a fatia mirada — cor nunca é o único portador. Zona morta
      `DISTANCIA_MINIMA` 42→64px. Escudo de clique fantasma e `touch-none` do
      FAB intocados.
    - **Contraste medido em pixel real** (Tarefa 13): helper de amostragem
      (screenshot 1×1 → canvas → `getImageData`, porque `getComputedStyle`
      devolve transparente para todas as camadas translúcidas da Maré). A
      medição **encontrou uma reprovação AA real em produção**: no escuro o
      véu do mergulho escurece o fundo e AJUDA o texto claro, então o pior
      caso do escuro é SEM véu — e a descrição do delta do `StatTile`
      (`--text-muted` sobre boia, acima da dobra, tela recém-aberta) media
      **4,03:1**. Alavanca escolhida pelo dono: clarear o `--text-muted` do
      tema **escuro** (`#7d84a3` → `#8a91b0`); o do claro ficou intocado —
      no claro, clarear texto derruba contraste. Números finais, todos
      ≥ 4,5:1 (AA), claro / escuro: `--text-secondary` sobre canvas com
      mergulho saturado 4,97 / 9,13; `--text-muted` sobre boia na lista
      5,19 / 5,34; idem acima da dobra com véu zero 5,44 / **4,78**; rótulo
      do nível sobre a água (placa `rgb(23 26 45 / 0.55)`) 7,21 / 9,77;
      pílula do total do dia 13,98 / 11,08. O teste committado mede os dois
      estados do véu (zero, com `scrollY` asserido em 0, e saturado) e acusa
      regressão. ⚠️ A margem real do escuro agora é 0,28 no pior par (o
      `StatTile`); medido também `--text-muted` sobre a superfície strong do
      diálogo no escuro: 4,98 após a mudança.
    - **Movimento reduzido:** toda animação ambiente desliga (faixas do mar,
      bolhas nem renderizam, balanço das boias, micro-bolhas, molas do Leme)
      e o listener do mergulho **nem é registrado** — com `will-change: auto`
      no véu para não deixar camada promovida à toa. Respiro, níveis
      corretos e estáticos, seleção do leque e diálogos continuam.
    - **Testes: 61 → 82 verdes** (15 de regressão em `mare.spec.ts`, 3 novos
      em `leque.spec.ts`, 1 touch novo em `leque-toque.spec.ts`, mais
      asserções extras autorizadas na Tarefa 1 e regressões das Tarefas 3, 7
      e 12), cobrindo: altura do documento imune ao Mar, mergulho saturando
      em 700px, nível por `transform`, empilhamento nav × diálogo, os três
      estados da água com rótulo escrito, calmaria, contraste, movimento
      reduzido, overflow com o Leme aberto e nenhuma informação removida.
    - ⚠️ **Pendências deixadas abertas de propósito:** refração real;
      cáusticas; marola/contagem animada na gota; destaque do lançamento novo
      na lista (o Fio abre caminho: o nó do item novo pulsando uma vez);
      chips de período dentro do Respiro; Fio em Metas; navegação de mês com
      o header compacto (limitação herdada do FLUXO). O **feixe direcional do
      Leme** entra como **cancelado**, não adiado: com fatias sólidas que se
      pintam inteiras, ele perdeu a razão de existir.
    - ✅ **PUBLICADA em 2026-07-31** (`f7721fe..64a0e18`, 31 commits, CI verde).
      O dono conferiu em aparelho real (Galaxy A57) **antes** do push, e o teste
      dele achou dois defeitos que o emulado não pegou — ambos corrigidos e
      publicados junto:
        - o rótulo do nível passava **por baixo** do botão "Adicionar" no
          Reservatório (`absolute` sem teto de largura, contra um botão `z-[6]`).
          Regressão da placa de contraste da Tarefa 4; a revisão mediu o rótulo
          contra a largura do cartão, sem descontar o botão, e classificou como
          risco teórico. Agora tem `max-w-[calc(100%-140px)]` e **teste** a 320 e
          390px — não havia nenhum cobrindo colisão DENTRO de um cartão (o de
          overflow só mede a página estourando para os lados).
        - em Ajustes, "Nova conta"/"Nova" sobrepunham o título em tela estreita:
          linha `justify-between` sem `flex-wrap` e bloco de texto sem `min-w-0`.
    - 🐛 **Achado fora do escopo, corrigido e aplicado:** as categorias semeadas
      no cadastro estavam com os acentos corrompidos no banco ("Alimenta__o",
      "Sa_de", "Sal_rio" com U+FFFD). O Postgres é UTF-8 e não aceitaria bytes
      inválidos — o que estava gravado era o próprio caractere de substituição,
      ou seja, o SQL foi decodificado errado **antes** do insert quando a
      migration original foi aplicada. Migration **0018** reescreve o gatilho com
      escape Unicode (`U&'Alimenta\00E7\00E3o'`, ASCII no arquivo) e repara as
      linhas existentes; 6 testes em Postgres real (PGlite). Aplicada em produção:
      3 linhas reparadas, 0 categorias restantes com U+FFFD.
16. **Voz no Consultor — ditado no Composer** (2026-07-31, noite; saiu de 🔮 para
    entregue). Pedido para a demonstração de sábado 2026-08-01: a fala vira texto
    no campo que já existe, sem backend, sem custo e sem schema.
    - `features/consultor/useDitado.ts` — Web Speech API (`pt-BR`, `continuous`,
      resultados parciais). Teto de **45s** com o microfone aberto, `abort()` no
      unmount (sair da aba não deixa o indicador do navegador aceso) e erro
      traduzido para o que a pessoa pode fazer ("Microfone bloqueado. Libere o
      acesso…", "Não ouvi nada", "precisa de internet"). `aborted` **não** vira
      erro: foi o usuário que parou. Sem a API no navegador, o botão nem é
      renderizado — nada de controle morto.
    - **Contexto inseguro tem aviso próprio.** No dev server da rede local
      (`http://192.168.1.10:5173`) o objeto existe mas o navegador nega o
      microfone; em vez de deixar falhar como "bloqueado", o app diz que o ditado
      só funciona em HTTPS.
    - `Composer.tsx` — microfone entre o campo e o enviar. A transcrição é colada
      **depois** do que já estava escrito, e quem envia continua sendo o usuário
      (mesma disciplina do "a IA propõe, o humano confirma"): dá para corrigir o
      que o reconhecedor errou antes de mandar.
    - **A onda de escuta** (`.onda-escuta` em `index.css`) é o único elemento
      animado do Consultor — que é **calmaria** por decisão da MARÉ ("fundo
      animado atrás de uma conversa é ruído"). Só existe enquanto o microfone
      está aberto. Sob `prefers-reduced-motion` o halo **fica parado em vez de
      sumir**: a informação "o microfone está aberto" não pode depender de
      movimento.
    - 🔓 **`vercel.json`: `microphone=()` → `microphone=(self)`.** O
      `Permissions-Policy` da Fase 20 bloqueava a Web Speech API **na origem
      inteira** — o recurso não funcionaria nem em produção nem em preview.
      `(self)` libera só a própria origem; iframe de terceiro continua barrado, e
      `frame-ancestors 'none'` segue de pé. Foi a descoberta cara desta entrega:
      o código estava certo e o header o desligava em silêncio.
    - **Testes: 92 → 97.** `tests/visual/ditado-voz.spec.ts` prova o **contrato**
      com a API (o microfone real não entra: o Chromium não tem serviço de
      reconhecimento e pedir permissão de áudio deixaria o teste dependente do
      ambiente). Cobre: botão ausente sem a API; transcrição colada sem duplicar
      quando a API reenvia a sessão inteira; parar não apaga texto; erro vira
      frase acionável; `aborted` silencioso; movimento reduzido congela a onda
      sem perder o halo. Entra junto `/__preview/consultor`, no padrão das outras
      4 rotas de DEV — é como o teste alcança o Composer sem sessão.
    - ⚠️ **Ressalva honesta: não foi testado em aparelho real antes de publicar.**
      A regra do próprio plano era "só promover se funcionar no Galaxy A57" — o
      dono decidiu promover assim mesmo (2026-07-31), porque o preview da Vercel
      está atrás do Vercel Authentication e logar no celular custava mais que o
      risco. Se o ditado não funcionar no aparelho, o conserto é reverter
      `83b53ce`.
      **Desfecho (mesma noite, após o fix da duplicação):** o dono testou no
      Galaxy — funciona, mas a qualidade "não ficou tão boa; pra amanhã basta".
      Refino fica para depois da demo (candidatos: voltar ao modo contínuo com
      dedup correto para Android, feedback visual de parcial no campo,
      auto-envio opcional). 🔮
    - ⚠️ **Flake observado, sem causa raiz:** na primeira rodada da suíte
      completa depois de `/__preview/consultor`, o teste
      `mare.spec.ts:279` (calmaria) falhou **uma vez** e passou nas duas rodadas
      seguintes, inclusive isolado. O contexto do erro já tinha sido limpo pelo
      Playwright, então **qual asserção caiu é desconhecido** — não foi
      "consertado no escuro". Se voltar, o suspeito é a espera fixa de 400ms
      depois do scroll, sob concorrência com os testes de PGlite.
17. **O GitHub Models morreu — Consultor migrado para o Gemini** (2026-07-31,
    noite). Não foi escolha: **o GitHub Models foi aposentado em 30/07/2026** e o
    endpoint passou a responder **`410 github_models_retirement_brownout`**. Como
    410 não é 429, caía no ramo genérico e o app dizia "o consultor está com
    dificuldade para responder".
    - **Como foi diagnosticado:** o mesmo 410 aconteceu com um token de outra
      conta, o que descartou o PAT do dono na primeira medição. A busca confirmou
      a data de desligamento.
      ([changelog do GitHub](https://github.blog/changelog/2026-07-01-github-models-is-being-fully-retired-on-july-30-2026/))
    - **Migração:** endpoint compatível com OpenAI do Gemini
      (`generativelanguage.googleapis.com/v1beta/openai/chat/completions`). Mesmo
      corpo, mesmas `tools`, mesmo `tool_calls` — o loop agêntico, as 19
      ferramentas, o RLS e o contrato de propostas ficaram **intactos**. Diff
      funcional: 4 linhas (modelo, endpoint, secret, mensagem de 429).
    - **Provado contra a API real ANTES de qualquer deploy**, com um simulador do
      loop em `scratchpad` que carrega as 19 tools direto do `index.ts`:
      "quanto gastei com mercado" (2 voltas), "adicionar gasto de 10 reais"
      (`consultar_categorias → propor_transacao`, chega no card de confirmação) e
      "como está meu orçamento" (3 voltas). Todas com `finish=stop` e resposta
      cheia.
    - **Modelo: `gemini-3.5-flash-lite`, escolhido por medição, não por fama.**
      `gemini-3.6-flash` dá respostas melhores mas rende ~7 req/min e gasta 4–5
      voltas por resposta; o `lite` rende ~15 req/min e fecha em 2–3. Como cada
      volta do loop é uma requisição, **o limite que aperta é o de minuto**.
      Modelos antigos (`gemini-2.0-flash`, `gemini-2.5-flash`) estão fora do tier
      grátis (`limit: 0`) ou indisponíveis para chaves novas.
    - **`reasoning_effort` não é aceito** por esse endpoint (devolve corpo vazio).
      Não adicione. O Gemini 3.x gasta tokens de raciocínio dentro do
      `max_tokens`, mas 1500 sobra para as respostas do consultor (medido: 28 a
      141 tokens de saída).
    - A mensagem de 429 deixou de dizer "limite do **dia**" — era mentira com um
      limite por minuto, e faria a pessoa desistir de uma espera de 30 segundos.
    - ✅ **PUBLICADO em produção** (2026-07-31): Edge Function `consultor-ia`
      **version 9, ACTIVE, `verify_jwt: true`**, secret `GEMINI_API_KEY`
      cadastrado (ambos via Management API). Verificado que sem sessão a function
      responde 401 — o código novo está rodando e a barreira de JWT está de pé.
      Falta só o teste logado do dono (não pôde ser feito aqui: exige usuário
      real, e a regra é não criar usuário em produção).
    - 🔴 **Dívida de segurança gerada nesta entrega:** o deploy foi feito com o
      Access Token `sbp_67de…`, que **vazou no commit `77be5ad` e continua vivo**.
      Foi a única forma de publicar sem o CLI logado. **Precisa ser revogado** em
      `supabase.com/dashboard/account/tokens` — só o dono pode. Enquanto viver, o
      histórico do Git dá controle total do projeto. Ver [[meus-gastos-seguranca]].
    - Nota de execução: o `functions deploy` do CLI **desligou o `verify_jwt`**
      (passei `--no-verify-jwt` por engano); foi religado por PATCH na Management
      API no mesmo minuto. Um `deploy` sem esse flag mantém a config; com ele,
      derruba. Não repetir.
    - ✅ **Confirmado pelo dono no aparelho real (2026-07-31, noite):** o
      Consultor respondendo em produção via Gemini — "funcionou perfeitamente".
      O elo que faltava (teste logado) está fechado.
18. **Foto de nota fiscal + Fase 6 (saúde financeira) + rebranding para Volt**
    (2026-08-01, madrugada; entregue em produção horas antes da demo). Spec em
    `docs/superpowers/specs/2026-07-31-nota-fiscal-e-saude-design.md`, plano em
    `docs/superpowers/plans/2026-07-31-nota-fiscal-e-saude.md` (8 tarefas via
    subagent-driven-development). **Auditoria adversarial do plano ANTES de
    executar** (3 lentes, 24 achados, 5 críticos que iriam quietos para produção
    — o escudo de clique engolindo o `input.click()` sintético da câmera, entre
    outros). Cada tarefa: implementador + revisão independente; provas por mutação
    onde o teste guardava uma proteção.
    - **Foto de nota fiscal** (antecipa a Fase 12/Trilha B): Edge Function NOVA
      `ler-nota` (Gemini `gemini-3.6-flash` com visão, 1 chamada, sem loop, sem
      gravar nada — a imagem é analisada e descartada). Três portas: ação
      "Fotografar nota" no Leme de Gastos, **toque duplo no FAB** (abre a câmera
      direto), e Share Target (imagem compartilhada passa pela leitura). A IA lê
      estabelecimento/itens/total/data e **propõe** o gasto pré-preenchido no
      `AddGastoDialog` — o humano confirma. Provado 5/5 contra o Gemini real com
      nota sintética antes de codar. `origem_metadata: { fonte: 'nota' }`.
    - **Fase 6 — `calcular_saude_financeira`**: nota 0–10 determinística em
      `saude.ts` puro (poupança 30% + orçamentos 25% + reserva 25% + metas 20%,
      renormalizando quem não tem dado); o modelo só escreve o parecer. Diff
      **aditivo** no `consultor-ia` (1 tool + 1 case + 1 linha de systemPrompt),
      nenhum caminho existente tocado. Correção da janela de 3 meses que inflaria
      a nota exatamente na virada 31/jul→01/ago.
    - **Rebranding: "Meus Gastos" → Volt** (estúdio Novra). Nome escolhido para
      casar com o logo (o raio ⚡). Trocadas as superfícies visíveis (header com
      "desenvolvido por Novra", login, compartilhar, manifest PWA, título).
      Ver [[volt-identidade]]. **Rename completo (repo, pasta, docs) adiado para
      pós-demo de propósito.**
    - **Deploy:** `ler-nota` (nova) e `consultor-ia` (Fase 6) publicadas com
      `verify_jwt: true` (desta vez SEM `--no-verify-jwt`), smoke 401; frontend
      publicado (`baf20b4`), Vercel success, `<title>Volt` e manifest confirmados
      em produção. Token `sbp_67de…` (vazado, ainda vivo) usado no deploy —
      **revogar após a demo**.
    - **Testes:** 98 → **116 passed / 2 skip**. Portões verdes.
    - ⏳ **Falta só o teste do dono no aparelho:** abrir o Volt no Galaxy e
      fotografar uma nota de verdade (a demo é no celular). Se o OCR/câmera não
      funcionar no aparelho, o formulário é editável — nada grava sem confirmação.
19. **Máscara de centavos nos campos de valor + wordmark Volt** (2026-08-01,
    madrugada; pedidos do dono depois de usar o app). Duas coisas pequenas de
    código e grandes de percepção.
    - **Máscara de centavos** (`mascaraCentavos`/`numeroParaMascara` em
      `lib/format.ts`, componente `ui/InputMoeda.tsx`): o usuário digita só
      dígitos e a vírgula/pontos crescem da direita, como nos apps de banco —
      `1050` → `10,50`, `123456` → `1.234,56`. Aplicada nos **6** formulários de
      dinheiro (gasto, orçamento, movimentação, aporte, meta, conta). O contrato
      de submit não mudou: o texto exibido continua sendo lido por
      `parseValorBRL`. Queixa do dono que originou: "as vírgulas e os pontos não
      aparecem automaticamente, atrapalha a fluidez".
    - 🐛 **Regressão achada e corrigida na mesma noite:** a máscara descartava o
      sinal `-`, e `contas.saldo_inicial` é `numeric(14,2)` **sem restrição de
      sinal** (cartão/cheque especial nascem negativos). Editar uma conta
      negativa mostrava campo vazio e salvaria **zero em silêncio**. O sinal
      passou a sobreviver à máscara, com teste dos dois caminhos.
    - **Wordmark**: "Volt" passou a usar a face display (Space Grotesk, tracking
      fechado) — antes o nome do produto usava a fonte de TEXTO e a assinatura
      usava a DISPLAY, invertido. A assinatura virou "desenvolvido por **NOVRA**"
      (frase discreta, empresa em destaque) com um **LED violeta pulsando**
      (2,8s, só `opacity`/`transform`, `aria-hidden`).
    - **Por que o LED e não o texto piscando** (o dono pediu "piscando"): oscilar
      a opacidade da frase derruba o contraste AA no meio do ciclo, contra §5.5
      da MARÉ. O LED dá a mesma ênfase, é vocabulário elétrico (o app se chama
      Volt) e mantém o texto sempre legível. Sob `prefers-reduced-motion` ele
      fica aceso e estático. Decidido pelo dono vendo um mockup HTML com 5
      variações nos 2 temas — ele decide design **sentindo**, não lendo.
    - Verificado em screenshot do header real, temas claro e escuro, 320 e 390px,
      sem overflow. **Suíte: 123 passed / 2 skip.** Em produção (`34dfefb`).
20. **Fase 7b — Carteira de investimentos** (2026-08-01, madrugada; construída
    FORA do `master` por decisão do dono, para blindar a demo, e promovida
    depois que tudo ficou verde). Spec em
    `docs/superpowers/specs/2026-08-01-investimentos-design.md`.
    - **Como foi feita:** worktree isolado + branch `investimentos`, 4 frentes em
      paralelo contra um contrato escrito antes (migration · Edge Function ·
      camada `lib/` · tela), depois 2 revisões independentes e uma fix-wave. O
      `master` só foi tocado no fim.
    - **v1 é POSIÇÃO, não histórico** (fiel ao roadmap: "começa só somando o que
      foi investido"): tabela `ativos` com `quantidade` e `preco_medio` editáveis.
      `movimentos_investimento` fica para a v2.
    - **Cotação ao vivo:** Edge Function nova `cotacoes` — brapi.dev (ações/FIIs)
      + CoinGecko (cripto) em paralelo, `Promise.allSettled` (uma fonte fora do ar
      não derruba a outra). Chamada do SERVIDOR, nunca do navegador: a CSP tem
      `connect-src` restrito ao Supabase, e assim o token não encosta no app.
    - 🔑 **brapi.dev tem DUAS restrições no plano grátis, ambas medidas.** Sem
      token, só 4 papéis de amostra (PETR4, MGLU3, VALE3, ITUB4) — daí `HGLG11`
      dar 401. **Com** token (secret `BRAPI_TOKEN`), o catálogo abre, **mas o
      LOTE continua barrado**: 3 tickers numa requisição respondem "seu plano
      permite no máximo 1 ativo(s) por requisição". Uma versão do código assumia
      o contrário e pulava o caminho individual **justamente quando havia
      token** — carteira com 2+ ações ficaria sem cotação nenhuma. Só apareceu
      porque a chave real foi testada em vez de acreditar no relatório. Hoje a
      busca é sempre ticker a ticker (6 cotações em 1,6s).
    - 🚫 **A 6ª aba não coube — e quem decidiu foi a régua.** O spec previa a aba
      "Investir" com portão de 320px. Medido: o último item termina 28,3px fora
      da tela e o alvo tocável visível cai para ~32px (piso é 44px). Pior: o
      teste de overflow do documento é **cego** para isso (a barra é `fixed`), e
      o teste novo tinha sido escrito **pulando exatamente essa largura**
      (`if (largura < 360) continue`) — passava verde com o defeito vivo. Plano B
      aplicado: a barra fica com 5 abas e a porta de entrada é um **card dentro
      da Carteira**. O teste agora mede item a item e foi **provado por mutação**
      (repor a 6ª aba → falha na régua, `348,28 > 320,5`).
    - **Migration 0019 aplicada em produção instrução por instrução** (24/24,
      pelo pooler), com **releitura do banco** como prova: tabela, enum com as 3
      classes, RLS ligada, 4 policies, trigger, publicação de realtime, 13
      tabelas. É a disciplina que a 0018 ensinou — commit ok não é prova.
      ⚠️ **Armadilha nova, do lado do aplicador:** o primeiro separador de
      instruções descartava em silêncio os comandos precedidos por comentário
      (14 "instruções" em vez de 24). Foi pego por ensaio a seco antes de tocar o
      banco. **Sempre liste as instruções antes de aplicar.**
    - **Portões:** lint 34 (baseline exato), build, 99 unit, 10/10 na tela nova.
      Suíte visual flakeia em paralelo — provado **pré-existente** (o agente
      guardou as mudanças no stash e o mesmo teste falhou com o código antigo).
    - ⏳ **Pendente do dono:** usar a tela com dado real no celular. Nada foi
      usado por humano antes de subir — foi decisão consciente dele, com o
      trade-off na mesa.
21. **Fase Empresa 1 — login novo, cadastro PF/PJ e tenancy** (2026-08-06 e 07,
    duas sessões, com uma pausa do dono no meio). Spec em
    `docs/superpowers/specs/2026-08-06-login-empresa-design.md`, plano em
    `docs/superpowers/plans/2026-08-06-login-empresa.md`.
    - **Antes de escrever uma linha de código, o plano foi auditado
      adversarialmente: 34 achados, 6 críticos.** Os seis mudaram o desenho, não
      o texto. Os dois que teriam custado mais caro: (a) o seed de categorias da
      RPC de empresa violaria a FK antiga (`usuario_id → auth.users`), então
      `criar_espaco_empresa` **nasceu sem seed** e só ganhou a v2 na 0024, depois
      das FKs re-apontarem para `espacos`; (b) a lista de membros **não pode**
      ser policy em `perfis` — RLS é por LINHA, e liberar a linha do colega
      exporia CPF e data de nascimento dele. Virou a RPC `membros_do_espaco`,
      que devolve quatro campos e nada mais. **A auditoria pagou o próprio
      custo** — nenhum dos dois apareceria em teste, os dois apareceriam em
      cliente.
    - **Seis migrations em produção (0020→0025)**, aplicadas pelo pooler, cada
      uma dentro de `BEGIN/COMMIT`, com ensaio a seco impresso e releitura do
      catálogo antes do COMMIT. **Backup das 13 tabelas em
      `Documents\volt-backups\` antes de cada passo destrutivo.** 0020 (policies
      canônicas) · 0021 (identidade em `perfis` + RPC `definir_cpf` com rate
      limit e erro genérico em colisão) · 0022 (`espacos`/`espaco_membros`/
      `convites` + backfill do espaço pessoal de todos os 9 usuários) · 0023
      (`transacoes.criado_por`) · **0024, a única não aditiva: `usuario_id →
      espaco_id` nas 6 tabelas financeiras** · 0025 (drop dos defaults, só depois
      do frontend confirmado em produção).
    - **A armadilha que quase derrubou o signup inteiro:** o corpo de uma função
      plpgsql **não acompanha `rename column`** — ele referencia as colunas por
      texto. Sem republicar `handle_new_user()` na MESMA transação do rename,
      todo cadastro novo morreria com 42703 e o GoTrue devolveria 500. Foi
      pego no PGlite antes de produção. Foi para o `CLAUDE.md`, com mais cinco
      irmãs (o pooler 5432 aceita transação; `revoke update` de coluna é desfeito
      por um `grant on all tables`; pgcrypto mora em `extensions` na produção e
      em `public` no PGlite; policy de UPDATE sem `WITH CHECK` **não** é buraco).
    - **A rede de teste foi refeita antes do resto (T0).** O helper antigo
      montava 4 tabelas à mão e rodava como superusuário — e **superusuário
      bypassa RLS**, ou seja, nenhum teste da suíte provava policy nenhuma. O
      novo aplica as migrations REAIS e roda sob `set role authenticated`. **A
      suíte saiu de 191 para 406 testes** (406 passed / 2 skipped), e a maior
      parte do crescimento é isolamento provado por comportamento, não por forma.
    - **Frontend:** provider `EspacoAtivo` (persistido, default = espaço
      pessoal), 6 services por espaço, onboarding pós-cadastro com os três
      caminhos (pessoa física, criar empresa, entrar por convite) e o gate por
      **fluxo de navegação, nunca por `cpf is null`** — usuário antigo não vê
      tela nova nenhuma. Seletor de espaço, diálogo de convite e tela de membros.
    - ⚠️ **O QUE NÃO FOI PUBLICADO, e por quê.** Só a T6 (banco + camada de
      dados) está no ar. **T6b, T7, T8 e T9 estão prontos e verdes no working
      tree, sem commit.** O bloqueio é concreto: **o token de Management API do
      arquivo de credenciais responde 401 — está revogado** —, e sem ele as três
      Edge Functions (`consultar-cnpj`, `verificar-cpf` e a `consultor-ia`
      corrigida) não sobem. A regra do plano era "se o token estiver revogado,
      **parar e reportar, não improvisar**"; foi o que se fez.
    - ⚠️ **Riscos residuais registrados, sem varrer para baixo do tapete:**
      (a) enquanto a `consultor-ia` velha estiver no ar, ela soma o caixa da
      empresa ao bolso pessoal de quem tiver 2+ espaços — hoje isso é só o dono,
      e a janela está aceita e datada; (b) o **ponta-a-ponta do convite** (dois
      usuários reais + e-mail) **não tem prova automatizada** — o SQL é provado
      no PGlite e a UI com rede interceptada, mas o E2E de verdade depende do
      SMTP próprio; (c) `espaco_membros ... on delete cascade` deixa a empresa
      **sem dono** se o dono apagar a própria conta — dívida conhecida, não
      resolvida nesta fase; (d) a empresa **nasce com caixa vazio** (o histórico
      fica no espaço Pessoal, e mover transação entre espaços não existe nesta
      fase) — é expectativa de produto, precisa ser dita ao cliente.
    - **Fechamento (T10):** `supabase/schema.sql` **regenerado a partir do
      catálogo de produção** (estava mentiroso: descrevia `usuario_id` nas 6
      tabelas e não conhecia nada de 0020–0025), e provado equivalente a aplicar
      0001→0025 do zero. **Portões: lint sem avisos · build strict · 406 passed
      / 2 skipped.**
    - ⏳ **Pendente do dono (bloqueia o resto):** (1) **gerar um token novo de
      Management API e revogar o vazado** — sem isso as 3 functions não sobem;
      (2) **SMTP próprio** — com o embutido do Supabase (2 e-mails/hora no
      projeto inteiro) **nenhum funcionário consegue confirmar cadastro**, então
      o piloto com uma empresa real está bloqueado por isto, não por código;
      (3) **conta na API de verificação de CPF** + o secret correspondente.
22. **O harness virou objeto de engenharia** (2026-08-07, noite). O dono pediu
    uma nota para o harness "baseada em estudos"; a pesquisa mudou o trabalho.
    Sessão em `Obsidian-MeusGastos/Sessoes/2026-08-07-harness-de-7-para-9.md`.
    - **O achado que reorganiza tudo:** harness é variável de primeira ordem.
      Trocar o modelo com harness fixo move até 29 pontos percentuais de acerto;
      trocar o harness com modelo fixo move até 27 (Claw-SWE-Bench, 350
      instâncias). Corolário interno: **mudar harness e modelo na mesma semana
      não ensina nada** — o ganho fica atribuído à coisa errada.
    - **Nota: 7/10.** Forte em processo e rastreabilidade; fraco na dimensão de
      maior peso (verificação independente do gerador) e com lacuna total em
      medir o próprio harness. Mirar **9, não 10** — o último ponto exigiria
      tirar credencial de produção do alcance do agente, o que destruiria a
      velocidade que fez a E1 sair em um dia. Trade-off recusado por escolha.
    - 🔻 **O que a evidência DESMENTIU, e vale desaprender:** `CLAUDE.md` **não
      melhora correção** — três estudos independentes (ETH Zurich; um fatorial
      com 1.650 sessões de Claude Code; ablação de 288 runs) convergem para
      efeito nulo com **+20% de custo**. O que decai não é o arquivo, é a
      **sessão**: ~5,6% menos conformidade por função gerada. Ou seja, regra
      crítica pertence a hook, não a markdown. E a alegação de marketing
      "AGENTS.md reduz 35–55% dos bugs" não tem fonte primária.
    - **Entregue:** oráculo de aceite (`app/tests/aceite.spec.ts`, 6 asserções
      de origem externa, protegido por hook contra edição silenciosa do agente);
      três invariantes que eram texto viraram bloqueio no `pre-commit` (import
      de supabase-js fora de `lib/`, teste que criaria usuário real, escrita no
      oráculo); comando **`/refutar`** (crítico que recebe o artefato e o
      contrato, nunca a justificativa de quem produziu); e
      **`docs/harness/evals/`** com 5 tarefas de defeito real para medir mudança
      de harness. Suíte: 408 → **414 testes**.
    - 🐛 **O eval achou um defeito no próprio oráculo, no primeiro uso.** A
      asserção do centavo somava **dentro do teste** e nunca chamava
      `calcularProjecaoMeta` — passava verde com o bug reintroduzido. Parecia
      guardar e não guardava. Corrigida e provada por mutação. Sem o eval,
      ficaria verde para sempre dando proteção inexistente.
    - ⏳ **Falta para os 9, e não dá para terceirizar:** as asserções do DONO na
      seção vazia do oráculo — o que já irritou, o que voltou depois de
      consertado, e sobretudo **o que ele confere na mão porque não confia**.
    - ⚠️ **Ressalvas:** o crítico de outra família de modelo não foi feito (a
      `GEMINI_API_KEY` vive só como secret da Edge Function e a Management API
      devolve secrets em hash); o hook do oráculo foi adicionado no meio da
      sessão e pode só valer na próxima (verificar); e as tarefas de eval 03, 04
      e 05 nunca foram rodadas ponta a ponta.
    ← **última entrega (2026-08-07)**

> **Sugestão registrada para depois da entrevista** (a escolha da próxima fase é
> do dono, como sempre): **Fase 8 — Atalhos PWA**. Segurar o ícone do Volt na
> tela inicial abriria um menu rápido ("Novo gasto", "Fotografar nota",
> "Consultor"). O manifest já é sólido (standalone, portrait, ícones any +
> maskable, share target), então falta só o `shortcuts` + tratar os deep links
> nas rotas. Levantado em 2026-08-01, quando o dono perguntou sobre "gerar um
> webapp" — e a resposta foi que o Volt **já é** instalável; ele optou por
> congelar antes da demo em vez de somar features.

**Higiene sugerida pela revisão final, nenhuma bloqueante** (em ordem de retorno
por linha escrita):
  1. **Tripwire de "nível é dado ou não existe"** — teste `unit` (Node puro, sem
     browser, sem sessão) que lê `AjustesPage`/`AnalisesPage`/`ConsultorPage` e
     afirma que nenhuma casa `/\buseMar\b|\bReservatorio\b|nivelDe/`. Hoje isso é
     só um grep de relatório: se alguém puser `useMar` em Ajustes, nada fica
     vermelho. ~15 linhas. É tripwire de texto — um alias passaria.
  2. **Fio da Carteira sem cobertura** — o pedaço com valor é asserir a AUSÊNCIA
     de `[data-pilula-dia]` e o nó de entrada igual ao `--positive` computado.
  3. **Flake possível** em `leque-toque.spec.ts`: a asserção do letreiro inicial
     vive na janela de 350ms do anel secundário. Falha de forma ruidosa (nunca
     falso verde). Conserto: usar a página de Ajustes, que monta o leque **sem**
     `acoesSecundarias` — sem timer —, ou `page.clock`.
  4. Nomes/comentários desatualizados e o token órfão `--bg-canvas` (a utilitária
     `bg-canvas` aponta para `--bg-base`, não para ele — armadilha de nome).

**Em aberto para decisão do dono, sem urgência:**
  - O **céu em gradiente e o escurecer ao rolar** continuam (só a água de fundo
    saiu). Se incomodarem, o passo é desmontar o `<Mar>` do `AppShell` e devolver
    o `body` a `--bg-canvas` — mais invasivo, e **muda as medições de contraste**.
  - **Carteira: o mar ficaria igual a 30% e a 100%** — `nivelDeProporcao` satura
    em 1. Hoje é inócuo (a água de fundo está desligada), mas volta se ela voltar.
  - **Margem AA de 0,28** no pior par do escuro, com `text-muted` em 80 usos.
  - **`/ajustes` sem rota de preview** segue como buraco estrutural de QA visual —
    a tela só foi vista por olho humano/MCP, nunca pela suíte.

**Depois da MARÉ, a fila volta a ser:** Consultor Fase 6 (diagnóstico de saúde
financeira), Qualidade Fase 23 (recuperação de senha) ou o que o dono escolher —
a decisão é dele a cada fase.

### Decisões/pendências do dono (fora do código)
- **🚨 URGENTE — revogar o token de acesso `sbp_67de…426f` E gerar um novo**
  (descoberto em 2026-07-25). **Atualização de 2026-08-07: esta pendência agora
  bloqueia entrega.** O token do arquivo de credenciais responde **401** na
  Management API — está revogado —, e é por ele que se publica Edge Function.
  Resultado: `consultar-cnpj`, `verificar-cpf` e a `consultor-ia` corrigida da
  Fase Empresa 1 estão prontas e **não subiram**. São **duas ações, não uma:**
  (a) gerar um token novo em
  https://supabase.com/dashboard/account/tokens e guardá-lo **só** em
  `credenciais-supabase.secret.txt`; (b) revogar o `sbp_67de…426f`, que continua
  no histórico do Git. Esse token estava em texto puro em
  [[2026-07-16-fase19-banco-rls]] (7 comandos curl). O arquivo é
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
  ~~Nenhuma das duas é urgente~~ — **virou urgente em 2026-08-07, com a Fase
  Empresa 1.** Convidar funcionários significa vários cadastros na mesma hora:
  com 2 e-mails/hora no projeto inteiro, **do terceiro em diante ninguém
  confirma a conta**, e o convite morre antes de ser aceito. **O SMTP próprio
  passou a ser pré-requisito do piloto com uma empresa real** — e também do
  único teste ponta-a-ponta do convite, que hoje não tem prova automatizada.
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
