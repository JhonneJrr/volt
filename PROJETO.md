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

## Navegação principal (abas)

| Aba | Conteúdo |
|---|---|
| 💸 **Gastos** | Só saídas: lista de despesas, adicionar rápido, filtros por categoria/período, orçamento por categoria |
| 💰 **Carteira** | Dinheiro total: saldo geral, saldo por conta (banco/carteira/cartão), entradas e saídas do mês, movimentações |
| 🎯 **Metas** | Criar/gerenciar metas, registrar aportes, progresso, prazo, quanto falta |
| 📈 **Análises** | Entrada vs. saída ao longo do tempo, pizza por categoria, ritmo de aportes por meta (projeção de conclusão), comparativos mensais, tendências |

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

### v2 (futuro)
- Investimentos / carteira

### v3 (futuro)
- Importação automática via Open Finance (agregador tipo Pluggy/Belvo)

## Time de agents

Ver `.claude/agents/`. Sete agents especializados:

1. `design-system` — identidade visual glass
2. `dataviz` — visualização financeira
3. `frontend` — telas e PWA
4. `architecture` — estrutura, estado e modelo de dados
5. `backend` — Supabase (auth, dados, sync, segurança)
6. `mobile-android` — app companheiro nativo (notificações)
7. `quality-a11y` — qualidade, acessibilidade e revisão
