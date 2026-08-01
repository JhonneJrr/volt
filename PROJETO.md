# App de Controle de Gastos Pessoal

Documento-mestre do projeto. Captura as decisões tomadas no brainstorm inicial.

## Visão

App para o usuário **registrar e acompanhar os próprios gastos** — lançamento manual,
tudo bem separado por categoria, com **dashboards e gráficos** (pizza, evolução mensal,
orçamento vs. real). Visual **leve, bonito e interativo**, estilo **glassmorphism**
(vidro translúcido, blur, borda luminosa), com **light e dark mode**.

## Plataforma

- **Mobile:** Android **exclusivamente** (sem iPhone/iOS).
- **Desktop:** PC via web.
- Sem Expo / Expo Go.

## Arquitetura

**Decisão revista em 2026-07-12** (era "híbrida com 2 apps"; ver histórico no git). Motivo
da mudança: `NotificationListenerService` é permissão sensível no Android — o Google Play
escrutina fortemente e o Play Protect pode alertar/bloquear instalação. Ter um **segundo
app** ("companheiro") instalado à parte pareceria suspeito a um usuário real e dificulta
uma eventual publicação na Play Store. O precedente real (**Organizze**, app popular de
finanças no Brasil, aprovado na Play Store) mostra que o padrão aceito é a leitura de
notificação viver dentro de **um único app**, com consentimento explícito e claro.

```
                    ☁️ SUPABASE (auth + Postgres + realtime, RLS)
                              ▲              ▲
                              │              │
                    ┌─────────┘              └─────────┐
              WEB (PWA, PC)              APP ANDROID (Capacitor, nativo único)
              - Mesmo código React        - MESMO código React (UI idêntica)
              - Dashboards, gráficos      - + plugin nativo: NotificationListenerService
              - Lançamento manual           (captura PIX/cartão, com consentimento
              - Boleto via Web Share         explícito na primeira execução)
                Target                     - Um só app na Play Store, sem instalação
                                              separada
```

- **Capacitor** (Ionic) embrulha o MESMO código React num app Android nativo real —
  diferente de Expo (vetado pelo usuário): gera projeto Android de verdade (Android
  Studio), permite plugin nativo próprio em Kotlin para o `NotificationListenerService`.
  Sem "Expo Go", sem caixa-preta.
- **Um app Android só.** PC continua sendo a versão web/PWA (não precisa do plugin nativo,
  já que navegador não acessa notificação — segue como sempre foi).
- Consentimento da leitura de notificação é **opt-in explícito**, explicado na tela, nunca
  ativado silenciosamente — requisito de política do Google e de confiança do usuário.
- Transação capturada por notificação **aparece sozinha** no app (sync em tempo real via
  Supabase Realtime), com `origem = 'notificacao'`.

## Stack

| Camada | Tecnologia |
|---|---|
| App principal | React + Vite + TypeScript + Tailwind CSS |
| PWA (PC) | vite-plugin-pwa (instalável, offline, share target) |
| Gráficos | Recharts |
| Backend/Nuvem | Supabase (Auth, Postgres, Realtime, RLS) |
| App Android | **Capacitor** (Ionic) embrulhando o MESMO código React num app nativo único |
| Plugin nativo | Kotlin — `NotificationListenerService` dentro do app Capacitor (não é app separado) |
| IA (Consultor) | GitHub Models API, via Supabase Edge Function como proxy seguro |

## Navegação principal (abas)

| Aba | Conteúdo |
|---|---|
| 💸 **Gastos** | Só saídas: lista de despesas, adicionar rápido, filtros por categoria/período, orçamento por categoria |
| 💰 **Carteira** | Dinheiro total: saldo geral, saldo por conta (banco/carteira/cartão), entradas e saídas do mês, movimentações. Também abriga o **card de Investimentos**, que leva à tela abaixo |
| 📈 **Investimentos** *(não é aba — entra pela Carteira)* | Carteira de ações, FIIs e cripto com **cotação ao vivo** (brapi.dev + CoinGecko, via Edge Function). v1 guarda a POSIÇÃO (quantidade + preço médio), não o histórico de compras. Mostra investido, valor atual e resultado; sem cotação, exibe a posição pelo preço médio e diz isso por escrito. **Não virou aba** porque a barra não comporta 6 itens a 320px — medido, não opinado |
| 🎯 **Metas** | Criar/gerenciar metas, registrar aportes, progresso, prazo, quanto falta |
| 📈 **Análises** | Entrada vs. saída ao longo do tempo, pizza por categoria, ritmo de aportes por meta (projeção de conclusão), comparativos mensais, tendências |
| 🤖 **Consultor IA** *(v1.5, após backend)* | Chat livre sobre dados reais, lançamento por linguagem natural (com confirmação), insights proativos, planejamento/simulação com salário e metas reais. Ver detalhes na seção dedicada abaixo. |

## Modelo de dados (esboço)

- `usuario`
- `conta` (carteira, banco, cartão)
- `categoria` (nome, ícone, cor)
- `transacao` (valor, data, tipo entrada/saída, descrição, conta, categoria,
  **`origem`** = `manual` | `notificacao` | `boleto` | `banco`)
- `orcamento` (categoria, mês, limite)
- `meta` (nome, valor-alvo, prazo opcional, ícone/cor, status ativa/concluída)
- `aporte` (valor, data, meta vinculada — cada depósito rumo a uma meta)

O campo **`origem`** deixa a fundação pronta pra importação automática futura sem retrabalho.
As métricas de Análises (ritmo médio de aporte, projeção de conclusão, % do objetivo,
quanto falta por mês pra bater o prazo) derivam de `meta` + `aporte`.

## Funcionalidades

### v1 (agora)
- Login/cadastro (Supabase Auth)
- Aba **Gastos**: despesas, adicionar rápido, filtros, orçamento por categoria
- Aba **Carteira**: saldo geral e por conta, entradas/saídas do mês
- Aba **Metas**: criar/gerenciar metas, registrar aportes, progresso
- Aba **Análises**: gráficos de entrada/saída, pizza por categoria, ritmo e projeção de aportes
- Config: dark mode, gerenciar categorias
- **Boleto via compartilhamento** (Web Share Target no Android)
- **Captura automática por notificação** (dentro do app Android único via Capacitor,
  com consentimento explícito — não é mais app companheiro separado)

### v1.5 (após Supabase estar funcional) — Consultor IA
5ª aba: um consultor financeiro com acesso real e seguro aos dados do usuário via
**tool-calling** (não context-dumping — o modelo chama ferramentas como
`consultar_transacoes`, `consultar_metas`, `calcular_projecao_meta` sob demanda, sempre
com dados reais e atuais).

- **Chat livre**: perguntas em linguagem natural sobre os próprios dados.
- **Lançamento por linguagem natural** ("gastei 50 no mercado hoje") — a IA propõe, o
  usuário **sempre confirma** antes de qualquer escrita no banco.
- **Insights proativos**: ao abrir a aba, uma checagem rápida (comparação com mês
  anterior, orçamento perto do limite, ritmo de meta). v1: computado on-demand, sem job
  agendado.
- **Consultor/planejador**: cruza salário informado + metas + padrão de gasto real para
  recomendar planos com números verificáveis, não "achismo" do modelo.

**Arquitetura (não negociável):** a chave da API do GitHub Models nunca entra no código
do app (PWA = código visível no navegador). Toda chamada passa por uma **Supabase Edge
Function**, autenticada com o **JWT do próprio usuário** (não `service_role`) — assim o
RLS do backend protege os dados mesmo dentro da IA. Detalhes completos em
`.claude/agents/ia-financeira.md`.

**Por que esperar o Supabase:** a feature só é testável de verdade com dados reais e auth
funcionando; construir agora seria contra dados mock sem sentido prático, e a Edge
Function já nasce dependente do schema/RLS que o `backend` vai criar.

### v2 (futuro)
- Investimentos / carteira

### Open Finance — DESCARTADO por ora (decisão 2026-07-12)
Importação automática direto dos bancos exigiria um agregador (Pluggy, Belvo, Tecnospeed).
Pesquisa de 2026: preços são de escala empresarial — **Pluggy ~R$ 2.500/mês, Belvo
~R$ 6.000/mês, Tecnospeed R$ 1.500 entrada + R$ 540/mês**. Inviável para um app pessoal.
O caminho oficial direto (sem agregador) exige ser instituição homologada pelo BC
(certificados, FAPI, mTLS) — fora de cogitação. **Substituído pela captura por
notificação** (grátis, dentro do próprio app Android). Reavaliar só se o app virar produto
com receita que justifique a mensalidade. O campo `transacao.origem = 'banco'` fica
reservado caso um dia se integre.

## Time de agents

Ver `.claude/agents/`. Oito agents especializados:

1. `design-system` — identidade visual glass
2. `dataviz` — visualização financeira
3. `frontend` — telas e PWA
4. `architecture` — estrutura, estado e modelo de dados
5. `backend` — Supabase (auth, dados, sync, segurança)
6. `mobile-android` — app companheiro nativo (notificações)
7. `quality-a11y` — qualidade, acessibilidade e revisão
8. `ia-financeira` — consultor IA (5ª aba, v1.5, construído após o backend)
