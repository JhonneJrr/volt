# Fase Empresa 3 — Identidade visual e completude

**Data:** 2026-08-24 · **Aprovado por entrevista com o dono nesta data.**
**Modelo do spec/plano:** Fable (autorizado pelo dono para isto). **Execução:** Sonnet.

## 1. Contexto

Em 24/08 o dono redefiniu o alvo: o Volt Empresa não é recorte de demo — é app
completo, nível do Volt Pessoal. A leitura de completude
(`docs/LEITURA-COMPLETUDE-2408.md`) mediu as lacunas; um protótipo de identidade
visual foi iterado com o dono até nota **10/10** e está congelado em
`.superpowers/brainstorm/prototipo-funcional/index.html` — **ele é a referência
visual normativa desta fase**. Esta fase transporta o protótipo para o app real
e fecha as lacunas funcionais que o dono escolheu.

O backend (RLS, migrations 0037/0038, Edge Functions) está aplicado e provado em
produção — esta fase é quase toda frontend.

## 2. Decisões do dono (24/08, por entrevista)

1. **Fusão:** "A pagar" + "A receber" + "Conferência" viram **uma aba
   "Pendências"** com sub-abas Pagar | Receber | Conferir (padrão `BarraDeAbas`
   da Hierarquia). Navegação cai de 9 para **7 itens**.
2. **Escopo desta fase:** seletor de mês; paleta Ctrl+K; editar
   pendente/tipo depois de criado; menu do avatar com **Sair funcional** e
   estrutura pronta para itens futuros.
3. **Painel** vira o dashboard do protótipo **inteiro** (rio + cartões +
   agenda de vencimentos + fita de caixa + card do consultor).
4. **Dívidas condicionais** — entram SÓ se sobrar orçamento de token, senão
   ficam registradas: (a) **categorias por setor** — as categorias deixam de
   ser globais do espaço e passam a pertencer ao setor; básicas pré-criadas;
   admin master cria/edita/remove (**exige migration — é por isso que é
   condicional**); (b) mini-Ajustes da empresa, dividida e menor que a do
   Pessoal; (c) opções de conta no menu do avatar. **2FA está fora, decisão
   explícita.**

## 3. Identidade visual (normativa: o protótipo v4)

### 3.1 Tokens — escopo `.tema-empresa`

A classe `.tema-empresa` **já existe** em `app/src/index.css` (semeada em
24/08) e **já envolve** o `AppShellEmpresa`. Esta fase **substitui os valores**
pelos do protótipo v4. O app Pessoal não muda 1px — tudo escopado.

Claro (padrão): canvas `#f1eefb` · surface `#ffffff` · hover `#f7f5fd` ·
ink `#14121f` / `#5b5770` / `#918dab` · indigo `#5b4fe8` (strong `#4a3fd1`) ·
pink `#e14f9a` · amber `#e79a1f` · green `#0e8a55` · red `#c22a45` ·
softs a ~12–16% · radius 24px · sombras suaves (ver protótipo).
Escuro (`.dark .tema-empresa`): canvas `#0b0a12` · surface `#1e1c29` ·
indigo `#8b7fff` · pink `#f472b6` etc. — valores exatos no protótipo.

### 3.2 Tipografia

- Números/manchetes: **Sora** · corpo: **Inter** (já existe) · dados/etiquetas:
  **JetBrains Mono** com `font-variant-numeric: tabular-nums`.
- Sora e JetBrains Mono entram **pelo mesmo mecanismo que o Inter já usa hoje**
  (o implementador verifica como o Inter é carregado e replica — atenção ao
  `check:csp` do build).

### 3.3 Anatomia e assinaturas

- **Cartão:** surface + borda 1px + radius 24 + *eyebrow* mono com o **código
  do microprocesso** (`12.5 · fluxo de caixa`) — o fio de identidade da fase,
  em TODA tela nova/reformada. Fonte dos códigos: `docs/MAPA-DE-PROCESSOS.md`.
- **Navegação lateral:** trilho de ícones (lucide-react, já instalado) com
  pílula deslizante no item ativo; marca VOLT; `ThemeToggle` (já plugado) no
  rodapé do trilho.
- **Topbar da empresa (novo componente):** saudação por horário + nome do
  espaço · seletor de mês `‹ Mês AAAA ›` · botão de busca (abre a paleta) ·
  **avatar com menu no hover/clique: Sair** (via `useSair`, hoje só usado em
  `ProtectedRoute.tsx`) + estrutura para itens futuros.
- **Gráficos (SVG próprio, sem lib):** rio/butterfly com hachura diagonal,
  gridlines e correnteza (partículas `animateMotion`); cascata DRE com eixo e
  tooltip; barras-bala de orçamento com texto-lógica ("faltam R$ X"); agenda
  de vencimentos com espinha; fita de caixa em marquee. Tooltips em cartão
  claro. **Tudo respeita `prefers-reduced-motion` e tem fallback estático.**
- Microinterações: contagem do número-manchete, holofote no hover do cartão,
  tema com transição circular (View Transitions API, com fallback), toasts.

## 4. Estrutura de navegação (7 abas)

Painel · Lançamentos · **Pendências** · DRE · Orçamento · Consultor · Hierarquia

- Rotas antigas `/empresa/pagar`, `/empresa/receber`, `/empresa/conciliacao`
  **redirecionam** para `/empresa/pendencias` com a sub-aba certa (deep links
  e specs antigos não podem quebrar mudo).
- `TitulosPage` e `ConferenciaPage` são absorvidas por `PendenciasPage`.

## 5. Por aba

| Aba | O que muda |
|---|---|
| **Painel** | Vira o dashboard do protótipo: hero-rio (série de 6 meses, `serieMensal()` nova e pura em `lib/`), 2 mini-stats com ícone, agenda de vencimentos (pendentes ordenados por `data`, "em Xd", selo de urgência ≤5d), fita de caixa (últimos lançamentos), card do Consultor com `useInsightProativo` (já existe) e chips que navegam para a aba Consultor. |
| **Lançamentos** | Design novo; **editar passa a permitir trocar tipo e pendente** (ver §6.3). |
| **Pendências** | Nova: sub-abas Pagar / Receber / Conferir; totalizadores (a pagar / a receber / líquido); lista com valores assinados e coloridos, ícone de categoria, agrupamento por dia (portar o padrão de `ListaGastos`); ação **Conferir** disponível nas três sub-abas. Conserta também: a ordenação passa a ser **por data ascendente** (mais próximo de vencer primeiro — hoje a query ordena descendente e contradiz o subtítulo da tela, `services/transacoes.ts:15`). |
| **DRE** | Ganha a **cascata** (Receita → Custos → Despesas → Resultado) com eixo, tooltip por degrau e rodapé de margem; a tabela por categoria continua abaixo. |
| **Orçamento** | Ganha as **barras-bala** por centro de custo com as frases-lógica; CRUD existente (`OrcadoXRealizado`) continua por trás. |
| **Consultor** | Só reskin de tokens (a tela é compartilhada — mudanças mínimas e escopadas à porta empresa, regra da Task 18: sinal de casca é estrutural, não `ehPessoal`). |
| **Hierarquia** | Reskin de tokens + eyebrows. A Dívida 16 (polimento profundo) continua dívida — não entra aqui. |

## 6. Funcionalidades novas

### 6.1 Seletor de mês (global da porta empresa)

Estado no `AppShellEmpresa` (contexto `MesAtivoEmpresa`), controle na topbar,
padrão = mês corrente. Painel, DRE, Lançamentos e Orçamento **consomem o
contexto** em vez de `periodoDoMesCorrente()`. Nova função pura
`periodoDoMes(ano, mes)` em `lib/format.ts` (a atual vira caso particular).
`useTransacoes` já aceita `dataInicio/dataFim` — zero mudança de hook.

### 6.2 Paleta Ctrl+K

Componente global na casca da empresa: Ctrl+K ou `/` abre; busca lançamentos
(dados já em cache do React Query) e ações (navegar para cada aba, novo
lançamento → abre `AddGastoDialog`, alternar tema). Teclado completo
(↑↓ ⏎ esc), `role="dialog"`, foco preso.

### 6.3 Editar pendente/tipo

`AddGastoDialog` passa a mostrar seletor de tipo e checkbox de pendente
**também na edição**; `editarGasto`/`useGastosData` passam a incluir `tipo` e
`efetivada` no PATCH. ⚠️ Isto **reverte deliberadamente** a decisão da Task
15/17 ("editar não mexe em efetivada/tipo") — por ordem do dono de 24/08.
Os testes que travam o corpo do PATCH excluindo `tipo` serão **atualizados,
não deletados**: passam a travar o corpo novo.

### 6.4 Menu do avatar

Hover/clique no avatar da topbar abre menu: **Sair** (funcional, `useSair`) +
lugar para itens futuros. Sem 2FA, sem "minha conta" ainda.

## 7. Fora de escopo (registrar como dívida no ROADMAP-EMPRESA, PARTE 6)

- **Dívida 22 — categorias por setor** (palavras do dono em 24/08: categorias
  presas ao setor, básicas pré-criadas, admin master cria/edita/remove; nem
  todo setor tem o mesmo gasto). Exige migration + RLS + UI de gestão.
  Condicional: entra nesta fase só com sobra de token e nova palavra do dono.
- Mini-Ajustes da empresa (versão menor e dividida). Condicional.
- Opções de conta no menu do avatar. Condicional.
- 2FA — **não fazer**, decisão explícita.
- Análises da empresa, Carteira/Contas múltiplas, bottom nav mobile glass,
  busca server-side, export CSV — continuam no `LEITURA-COMPLETUDE-2408.md`.

## 8. Processo econômico desta fase (aprovado pelo dono)

- **Spec e plano:** Fable (este documento). **Implementação:** Sonnet, via
  `superpowers:subagent-driven-development`, com prompts da skill.
- **Plano carrega `arquivo:linha`** de tudo (vem das auditorias de 24/08) —
  implementador não faz busca exploratória.
- **Portão completo 1× por onda**, não por task. Expectativas visuais
  quebradas pelo redesign são corrigidas **em lote no fim de cada onda**
  (contagens de nav 9→7 vão quebrar specs — é esperado, não é regressão).
- **Revisão: 1 rodada.** Re-revisão apenas para task que toque rota, dado ou
  o PATCH do §6.3. Teste novo só onde há lógica; zero teste para mudança
  puramente de token/CSS.
- Sem migration nesta fase (a menos que a Dívida 22 entre — aí volta o
  protocolo completo de migration com palavra explícita do dono).
- Travas de sempre: **sem merge, sem push em master** sem palavra do dono.

## 9. Riscos nomeados

1. **Quebra em massa de specs visuais** — mitigado pelo lote por onda (§8).
2. **Componentes compartilhados com o Pessoal** (`AddGastoDialog`,
   `ListaGastos`, Consultor): toda mudança visual escopada por
   `.tema-empresa`/props de porta; o portão do Pessoal (`visual`) prova a
   não-regressão no fim de cada onda.
3. **CSP/fonts:** Sora/JetBrains Mono precisam passar no `check:csp` — seguir
   o mecanismo do Inter.
4. **View Transitions API** não existe em todo browser — sempre com fallback
   (o protótipo já implementa o padrão certo).
5. **`cn()` sem tailwind-merge** — classe da base vence; cuidado ao
   sobrescrever componentes compartilhados (armadilha conhecida do projeto).
