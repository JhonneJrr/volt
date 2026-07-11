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

## Arquitetura — Híbrida

Duas peças que conversam pela mesma nuvem:

```
APP PRINCIPAL (Web / PWA)              COMPANHEIRO ANDROID (nativo)
PC + Android                           Android
- UI glass                             - Única função: escutar
- Dashboards, gráficos                   notificações do banco (PIX/cartão),
- Lançamento manual                      ler valor/tipo e gravar na nuvem
- Boleto via Web Share Target          - Serviço em segundo plano
        \\                                      /
         \\____________  ☁️ SUPABASE  _________/
                    (auth + Postgres + realtime, sync automático)
```

- O companheiro é **instalação separada** (APK), acionada por um botão no app principal.
- Transação capturada pelo companheiro **aparece sozinha** no app (sync em tempo real).

## Stack

| Camada | Tecnologia |
|---|---|
| App principal | React + Vite + TypeScript + Tailwind CSS |
| PWA | vite-plugin-pwa (instalável, offline, share target) |
| Gráficos | Recharts |
| Backend/Nuvem | Supabase (Auth, Postgres, Realtime, RLS) |
| Companheiro | Kotlin nativo (Android Studio), NotificationListenerService |
| IA (Consultor) | GitHub Models API, via Supabase Edge Function como proxy seguro |

## Navegação principal (abas)

| Aba | Conteúdo |
|---|---|
| 💸 **Gastos** | Só saídas: lista de despesas, adicionar rápido, filtros por categoria/período, orçamento por categoria |
| 💰 **Carteira** | Dinheiro total: saldo geral, saldo por conta (banco/carteira/cartão), entradas e saídas do mês, movimentações |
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
- **Captura automática por notificação** (app companheiro Android)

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

### v3 (futuro)
- Importação automática via Open Finance (agregador tipo Pluggy/Belvo)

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
