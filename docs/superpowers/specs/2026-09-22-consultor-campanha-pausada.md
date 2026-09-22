# Campanha do Consultor — PAUSADA em 22/09/2026 (dívidas 262 a 265)

**Estado:** brainstorm feito, decisões do dono fechadas, **nenhuma linha de código
escrita**. O dono pausou para atacar a Hierarquia primeiro (as permissões dos
cargos não acompanharam os setores novos). Quem retomar entra por aqui: o
brainstorm **não precisa ser refeito** — só o desenho em seções da fase 1
(schema e RLS, fluxo de mensagem, abas e marca de autor, testes), que ficou por
apresentar.

Base medida: `origin/master` em `e954eb3` (21/09), lida no `worktree-contas`.
Todo `arquivo:linha` abaixo é dessa base.

## 1. O pedido do dono (22/09, literal em essência)

1. Mensagens anteriores "ficam bugadas" e o chat real não é salvo.
2. Abas de várias conversas, cada aba marcada com **a conta que a usou**, para
   acompanhar a segurança de uso por funcionário.
3. Um **fluxo expandível** dentro da aba mostrando **tudo que o consultor fez
   no app** naquela conversa (lançamentos e qualquer coisa que ele controlou),
   para conferir depois.
4. Checar se o consultor **cobre o app inteiro** — ele não foi remodelado
   depois que o app cresceu.

Sintomas marcados pelo dono: mensagem duplicada ou fora de ordem; histórico de
outro contexto ("ficam duplicadas com o contexto antigo"); "às vezes eu digito
e nada aparece"; "falta uma melhor visibilidade para o usuário".

## 2. Decisões fechadas (AskUserQuestion, 22/09) — NÃO reabrir

| Decisão | Resposta do dono |
|---|---|
| Visibilidade das conversas no espaço | **Só o autor + dono/admin.** Funcionário vê só as suas; dono e admin veem todas, com o autor marcado |
| Quem é "admin" | **Dono + verbo novo `auditar_consultor`** em `permissao_cargo`. Dono sempre tem; cargo Admin ganha na migration; outros cargos só se marcado |
| Fluxo expandível | **Dentro de cada aba, só ações executadas**, "podendo consultar efetivamente tudo que o app criou naquela conversa" — hora, quem confirmou, link para o registro |
| Ordem das fases | **1 → 2 → 3** (fundação do chat → trilha de ações → cobertura) |
| Cobertura (fase 3) | "**O consultor deve poder fazer tudo que a conta pode fazer**, e nada além" — conta com pouco poder não pode fazer pelo chat o que não pode na tela |
| Lado Pessoal (`/consultor`) | **Por enquanto NÃO ganha abas** — vira dívida (265). Só recebe os consertos de bug |
| Abordagem da fase 1 | **A: estender as tabelas existentes** (`conversas`/`mensagens` ganham `espaco_id`, cai o índice de "uma ativa por usuário", RLS por autor ou `auditar_consultor`). Rejeitada a B (tabelas novas só para a Empresa: dois caminhos de código) |

## 3. O que foi medido no código

### 3.1 Modelo e limites

- Gemini `gemini-3.5-flash-lite`, endpoint compatível com OpenAI, direto na
  Edge Function (`supabase/functions/consultor-ia/index.ts:84-85`).
- Sem streaming; até `MAX_ITERACOES = 5` idas ao modelo (`index.ts:86`),
  `MAX_TOKENS_SAIDA = 1500`, `MAX_MENSAGENS = 40` por chamada, 8000 chars por
  mensagem (`index.ts:87-89`). Orçamento de histórico no front: 3000 tokens
  (`app/src/features/consultor/contexto.ts:13`).
- **Nenhum controle de custo/cota no app** — dívida 44, aberta desde 27/08.
- Erros do Gemini e o 403 de permissão voltam com **HTTP 200** e campo `erro`
  (`index.ts:1867-1872,1892-1899`), porque o supabase-js descarta o corpo de
  resposta não-2xx.

### 3.2 A regra "o consultor pode o que a conta pode" JÁ é a arquitetura

- A Edge Function cria o client com a **anon key + JWT do usuário**
  (`index.ts:1786-1795`): o RLS vale para o consultor igual vale para a tela.
- Toda gravação confirmada roda **no navegador**, pelos mesmos hooks da tela
  (`useCriarTransacao`, `useCriarMeta`, … em
  `app/src/features/consultor/useConsultor.ts:280-388`).
- Gate extra: só o verbo `usar_consultor`
  (`supabase/functions/consultor-ia/permissao.ts:23-37`).
- **Regra para a fase 3:** toda ferramenta nova lê e grava com o token do
  usuário, nunca service role, e reusa RPCs/hooks do setor. Verbo novo no app
  vale automaticamente para o consultor.

### 3.3 Causas prováveis dos sintomas (hipóteses a confirmar com
`systematic-debugging` antes de consertar)

1. **"Digito e nada aparece" / some no reload.** `apagarConversaAtual`
   (`useConsultor.ts:472-487`) limpa a UI e zera `conversaIdRef` **antes** do
   DELETE confirmar; se falhar, a linha velha continua `arquivada=false`, o
   índice único `uq_conversas_usuario_ativa`
   (`supabase/migrations/0013_consultor_historico.sql:47-48`) bloqueia o
   insert da nova, e `garantirConversa()` cai em modo "só em memória"
   (`useConsultor.ts:218-220`, comentário "não sobrevive a refresh").
2. **Duplicação com contexto antigo.** Depois do primeiro carregamento
   (`carregadoRef`, `useConsultor.ts:151-152`) o estado local **nunca** é
   substituído pelo banco; `mensagens` não está no `useRealtimeSync`
   (`useConsultor.ts:187-190`). Duas abas do navegador, ou troca de rota e
   volta, divergem em silêncio.
3. **Resposta que some / chega tarde.** `enviar()` não tem `AbortController`;
   `ConsultorPage` desmonta ao trocar de aba irmã e o `setState` cai em
   componente morto (`useConsultor.ts:176-203`, bug medido em 31/07 e só
   mitigado).
4. **Sem visibilidade.** Erro de rede/IA vira bolha `aviso` **nunca
   persistida** (`useConsultor.ts:247-254,270-271`); `persistir()` é
   best-effort com erro engolido (`useConsultor.ts:200`); não há estado
   `enviando/falhou` por mensagem.

### 3.4 Persistência e identidade hoje

- `conversas` e `mensagens` (0013) são chaveadas por **`usuario_id`**, não por
  espaço — decisão explícita da 0024 ("PESSOAIS por decisão da spec",
  `0024_rechave_espacos.sql:8-10`). RLS: só o próprio autor
  (`0013:64-80`). Dono **não** vê conversa de funcionário.
- `conversas.titulo` e `arquivada` já existem, reservados para "fases
  futuras"; o índice único parcial trava **uma ativa por usuário**.
- `mensagens.propostas` (jsonb) guarda `{id, tipo, dados, status}`; é a
  única trilha do que foi proposto/confirmado, **sem FK** para a linha gravada.
- Lançamento confirmado pelo chat grava `origem: 'manual'`
  (`useConsultor.ts:292`) — indistinguível de um digitado à mão.
- **Não existe tabela de auditoria** no app (grep `auditoria|log_` nas
  migrations: nada).

### 3.5 Cobertura medida — feature × (enxerga? age?)

| Feature | Enxerga | Age (propõe + grava após confirmar) |
|---|---|---|
| Lançamentos | sim | sim (criar, editar, excluir) |
| Contas (saldo) | sim | não |
| Categorias | sim | não |
| Metas / aportes | sim | sim |
| Orçamento | sim | sim |
| Memória de fatos | sim | sim |
| Investir (ativos) | **não** | não |
| Empresa: Painel, DRE, Análises | parcial (tabela crua de lançamentos, sem tool própria) | não |
| Empresa: Comercial, Vendas, Contratos, Faturamento, Suporte, Hierarquia, Fiscal, Contas/títulos | **não** | **não** |

19 tools na Edge Function (`index.ts:253-561`): 7 leituras, saúde financeira,
simulação, busca no histórico, 9 `propor_*`. O consultor parou na Fase 21; o
app ganhou oito setores depois.

### 3.6 Testes e dívidas já existentes

Testes: `app/tests/consultor-espaco.spec.ts` (tripwire de `espaco_id`),
`consultor-permissao.spec.ts`, `visual-empresa/consultor-empresa.spec.ts`,
`propostas.spec.ts`, `saude.spec.ts`, `visual/ditado-voz.spec.ts`.
Dívidas abertas que tocam o consultor: **19** (parcial), **37**, **44**, **85**.

## 4. As três fases, como ficaram desenhadas

### Fase 1 — Fundação do chat (dívida 262)

- Migration: `conversas` ganha `espaco_id` (re-chaveia as existentes para o
  espaço pessoal do autor, no molde da 0024), perde `uq_conversas_usuario_ativa`;
  `mensagens` herda a regra pela conversa. Policies: autor vê a sua; dono ou
  cargo com `auditar_consultor` vê todas do espaço. Verbo novo no enum, dado ao
  cargo Admin na mesma transação (regra do CLAUDE.md: verbo inalcançável por
  omissão é defeito). Rollback `_down.sql` escrito junto (dívida 247).
- Front: uma fonte de verdade (cache do react-query com otimista), estado por
  mensagem `enviando / enviada / falhou` visível na bolha, `AbortController` ao
  desmontar, apagar só limpa a tela depois do banco confirmar, lista/abas de
  conversas por espaço com o autor marcado (nome + iniciais, via
  `membros_do_espaco`), leitura "auditor" para dono/admin.
- Pessoal: continua uma conversa, por decisão de tela (dívida 265).
- Testes: PGlite para as policies (autor, dono, cargo com e sem
  `auditar_consultor`), unit para o redutor de estados, **um** teste de
  browser de fumaça (rede mockada) para abas + marca de autor.

### Fase 2 — Trilha de ações (dívida 263)

- Tabela `consultor_acoes` (espaço, conversa, mensagem, id da proposta, tipo,
  tabela alvo, id do registro, quem confirmou, quando), gravada na
  confirmação; `transacoes.origem = 'consultor'` (hoje `'manual'`).
- Painel recolhível na aba: lista cronológica com link para o registro.
- Apagar a conversa **não apaga** a trilha (auditoria sobrevive à conversa).

### Fase 3 — Cobertura (dívida 264)

- Tools de leitura para Comercial, Vendas, Contratos, Faturamento, Suporte,
  DRE, Hierarquia, Fiscal, Contas/títulos, Investir; tools `propor_*` onde o
  setor já tem criação simples pela tela.
- Invariante: token do usuário, RPCs/hooks existentes, nunca service role.
- Depende da Hierarquia estar consertada (é o que o dono foi fazer primeiro):
  sem verbo de leitura por setor, "ver pelo chat" segue o mesmo furo de "ver
  pela tela".
- Junto: dívida 44 (cota/custo) antes de abrir mais dados ao modelo.
