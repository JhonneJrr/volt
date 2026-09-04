# Vendas — pedido com itens, desconto por alçada e parcelas a receber (fase 1) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Abrir o setor 5 do mapa (Vendas — pedido e comissão) com uma aba nova: um pedido que nasce de uma oportunidade **ganha**, tem itens, desconto percentual **sob alçada de um verbo novo**, e que ao ser aprovado gera **uma conta a receber por parcela** em `transacoes`, com as datas certas.

**Architecture:** **Duas** migrations, nesta ordem obrigatória — `0053_verbo_aprovar_desconto.sql` (uma instrução: `alter type public.permissao_cargo add value 'aprovar_desconto'`) e `0054_vendas.sql` (enum `status_pedido`, as tabelas `pedidos`/`pedido_itens`/`pedido_parcelas`, FKs compostas por espaço, RLS, dois gatilhos de imutabilidade e as duas funções `security definer` `aprovar_pedido(uuid)` / `cancelar_pedido(uuid)`). **O pedido carrega o próprio setor** (`pedidos.setor_id`, D5), escolhido por quem cria o rascunho e travado no `WITH CHECK` — é dele que a aprovação carimba `transacoes.setor_id`. A conta vive em funções puras em `app/src/lib/vendas.ts` (centavos inteiros; o rateio com resto na primeira parcela). `lib/services/pedidos.ts` é a única porta ao backend. Na UI nasce a **11ª aba** (`/empresa/vendas`), com `VendasPage`, `PedidosDoEspaco.tsx` e `AddPedidoDialog.tsx`, mais o botão **"Gerar pedido"** na linha da oportunidade `ganho`. **Esta é a primeira fase de setor que ESCREVE em `transacoes`.**

**Tech Stack:** Postgres 17.6 (Supabase) + PGlite para provar SQL; React 19 + TypeScript strict, TanStack Query, react-router (`useSearchParams`), Tailwind (tokens do tema empresa), Playwright (`playwright/test`, projetos `unit`, `visual-empresa`, `visual`).

**Spec:** `docs/superpowers/specs/2026-09-04-vendas-fase1-design.md` (a partir do commit `8c670b7`, que traz as correções da **segunda auditoria externa**, de 04/09).

> 🔴 **O que a segunda auditoria mudou, e que este plano já incorpora** — leia antes da T2:
> 1. **A FK de `pedido_parcelas.transacao_id` é SIMPLES**, `→ transacoes (id)` `on delete set null`. A composta `(espaco_id, transacao_id) → transacoes (espaco_id, id)` que a versão anterior mandava **abortaria a migration com `42830`**: `transacoes` não tem `unique` cobrindo `(espaco_id, id)`, e **criar um lá está proibido** (spec §4.4).
> 2. **`aprovar_pedido` ganha a guarda 9a**: com `pedidos.setor_id` nulo, o gatilho de produção `trg_preencher_setor` gravaria o setor **do aprovador** e anularia a D5 em silêncio. A 9a desfaz isso com um `update` nas linhas que a própria função acabou de inserir (spec §4.5, razão 2).
> 3. **`aprovar_pedido` e `cancelar_pedido` carregam o MESMO predicado de alçada** (com autoria no caso de desconto zero) **e o mesmo de alcance de setor**. A assimetria anterior era real, e a correção foi do lado da aprovação (spec §5.2, §5.6).
> 4. **`cancelar_pedido(uuid) returns integer`** (quantas transações apagou) e **exige `status = 'aprovado'`** (guarda 3z).
> 5. **A persistência dos itens está fixada** nas assinaturas do serviço (T4) e no envio do diálogo (T6).
> 6. **Cinco** estados de recebível na ficha, não quatro — o primeiro é `recebível cancelado` (T7). **Não re-litigar** nada da §2 (D1–D5) nem da §2.1. O que o dono **não** decidiu está na §13 e continua `assumido, revisar`.

> ⚠️ **A D5 é a única decisão da §2 marcada `assumida na ausência do dono, revisar na volta`.** Ele levantou a consequência (um gerente de outro setor não veria a venda que ele mesmo puxou), mandou resolvê-la e autorizou **a opção completa**; o desenho — coluna própria de setor no pedido, trava no `WITH CHECK` e sugestão do setor do autor na tela — é da spec. **O plano executa; ele não ratifica.** A T12 é obrigada a apontar isso no `RETOMAR-AQUI.md`.

---

## Contrato de encerramento — vale para TODAS as tarefas deste plano

Cada tarefa deste plano é despachada a um subagente. **O bloco abaixo entra no despacho de cada uma**, sem exceção — não é preciso repeti-lo tarefa a tarefa, mas quem despacha é obrigado a colá-lo. Fonte:
`C:\Users\felip\.claude\scripts\moldes\contrato-de-encerramento.txt`.

```
REGRAS DE ENCERRAMENTO, valem acima de qualquer impulso de melhorar:

1. ENTREGUE E PARE. No momento em que o artefato pedido existir no caminho
   pedido e passar na conferência que eu listei, seu trabalho acabou. Escreva o
   relatório final e encerre o turno. Não volte para polir, não procure mais
   casos de borda, não faça uma segunda passada de qualidade que ninguém pediu.
2. NÃO CRIE SUBAGENTES. Você não despacha ninguém. Se a tarefa parecer grande
   demais para você sozinho, diga isso no relatório e encerre; quem decide
   dividir sou eu.
3. NÃO AMPLIE O ESCOPO. Se você encontrar algo fora do que eu pedi que pareça
   valer a pena, escreva no relatório em uma linha e NÃO faça.
4. UMA RODADA DE VERIFICAÇÃO, não duas. Conferir o que eu listei uma vez basta.
   Se a conferência passar, encerre; se falhar, conserte o que falhou e encerre.
5. NÃO ENCERRE ANUNCIANDO ESPERA, em nenhum idioma. Se você deixou algo em
   background, leia o resultado agora, em foreground, e só então encerre.

O relatório final é a última coisa que você produz. Depois dele, silêncio.
```

---

## Quem executa cada tarefa — o modelo, e por quê

Regra do `docs/HARNESS.md:9-11,30`: **o modelo da sessão só orquestra**; execução vai para `Agent` com `model` explícito, **nunca `fork`** (fork herda o modelo da sessão e o override é ignorado). `sonnet` para mecânico; `opus` para **permissão (RLS), migração de motor e dado de produção** — a classe de defeito que já escapou duas vezes neste repo (§5.4 da spec).

| Tarefa | Modelo | Por quê |
|---|---|---|
| T1 — `0053`, o verbo sozinho, e os dez valores em `permissoes.ts` | `sonnet` | **Uma** instrução idempotente, sem policy, sem função, sem `security definer`. O risco dela é de **ordem** (§4.0), e a ordem está travada pelo plano, não pelo julgamento do executor |
| **T2 — `0054`: RLS das três tabelas, os dois gatilhos, `aprovar_pedido`, `cancelar_pedido`, os `revoke`/`grant` e o teste PGlite de sete casos** | 🔴 **`opus`** | **É permissão e é dinheiro.** Duas funções `security definer` que ignoram RLS, uma delas escrevendo em `transacoes` (produção, dado real) e a outra **apagando**; oito guardas em ordem; três `revoke`/`grant`; a alçada do verbo novo nos dois sentidos. É exatamente a faixa que o `docs/HARNESS.md:30` manda tratar como cara, e a única tarefa deste plano nela |
| T3 — `app/src/lib/vendas.ts` (puras) | `sonnet` | Aritmética sem I/O, presa por teste unitário |
| T4 — tipos + `services/pedidos.ts` | `sonnet` | Tradução de schema para TS |
| T5 — `hooks/useVendas.ts` | `sonnet` | Molde existente (`criarHooksCrud`) |
| T6 — `AddPedidoDialog.tsx` | `sonnet` (+ skill `impeccable`) | UI dentro do produto (`docs/HARNESS.md:348-350`) |
| T7 — `PedidosDoEspaco.tsx` | `sonnet` (+ skill `impeccable`) | idem |
| T8 — a 11ª aba (página, rota, preview, nav) | `sonnet` | Encaixe mecânico em molde existente |
| T9 — botão "Gerar pedido" no Comercial | `sonnet` | Uma ação numa tabela que já existe |
| T10 — as 17 asserções de contagem | `sonnet` | Puramente mecânico, medido por grep |
| T11 — o smoke de browser | `sonnet` | Um arquivo de teste, sem mutação |
| T12 — fecho: portão, sonda de compilação, docs e memória | `sonnet` | `docs/HARNESS.md:29` põe a sonda explicitamente no barato |
| T13 — aplicar em produção | — | **Fora da execução.** Só com o dono mandando na hora |

---

## Global Constraints

Valem para **todas** as tarefas. Cada tarefa herda esta seção inteira.

**Banco e migrations**

- 🔴 **A ORDEM É OBRIGATÓRIA E NÃO É PREFERÊNCIA: `0053` PRIMEIRO, SOZINHA, e só depois a `0054`.** `aprovar_desconto` é `alter type ... add value` num enum **existente** (`public.permissao_cargo`, criado em `0030_setores_e_cargos.sql:46-49`), e o Postgres recusa **usar** um valor de enum na mesma transação em que ele foi acrescentado — erro **`55P04`**, *unsafe use of new value of enum type*. O precedente é literal, no cabeçalho da `0042_verbos_de_gestao.sql:4-10`: *"os `alter type` tem de ficar sozinhos, numa migration anterior. Nao acrescente NADA a este arquivo."* A `0053` recebe o mesmo aviso e **a `0054` é a única que pode mencionar o verbo**. Spec §4.0.
- **Ambos os arquivos em ASCII puro** — sem acento em comentário, em `comment on` ou em literal. Defesa contra a armadilha da `0018` (`CLAUDE.md`). **Há texto acentuado a gravar nesta fase** (as mensagens de erro das funções): vai em **escape Unicode** `U&'...\00E7...'`, no molde da `0039`.
- **NENHUMA tarefa de execução deste plano aplica migration em produção.** A aplicação é a **T13**, fora da execução, e exige autorização explícita do dono **na hora, naquela conversa**. Este plano **não** é autorização.
- Grants finos **depois** de qualquer martelo, no mesmo bloco (regra do `CLAUDE.md`; molde `0052:264-272`).
- `with check` explícito nas policies de UPDATE — blindagem, não conserto.
- `espacos_meus()`, `espacos_meus_como_dono()` e `espacos_onde_posso()` já existem (`0032:55,68,100`). **Nenhuma função de apoio nova.**
- `pgcrypto` vive em `extensions` na produção e em `public` no PGlite: função com `set search_path = ''` que gere uuid precisa schema-qualificar. **As funções desta fase não geram uuid por dentro** (os defaults de coluna fazem isso, e default de coluna não sofre do `search_path` da função). Se alguma passar a gerar, é `extensions.`.

**Código**

- `lib/` é a **única porta** ao backend. Componentes não importam `@supabase/supabase-js`.
- **Nenhuma checagem de permissão do lado do app.** Quem decide é o banco (`app/src/lib/services/hierarquia.ts:9-15`). A UI **não oferece** o que a policy recusaria — coisa diferente de autorizar.
- **Somas de dinheiro em centavos inteiros** (`Math.round(v * 100)`), como `lib/agregacao.ts:17-19` e `lib/comercial.ts:65-74`.
- `cn()` **não** usa tailwind-merge: classe da base do componente vence a que você passa.
- TypeScript strict; zero avisos novos de `jsx-a11y`.

**Testes — a política vigente, e ela é o teto, não o piso**

- **Unit nas funções puras** + **o teste de migration em PGlite** + **UM (1) teste de fumaça de browser** para a fase inteira. **Nada além disso.** Nada de simular ponteiro, arrasto, hover ou formulário inteiro no browser (`CLAUDE.md`, `docs/HARNESS.md`, memória `feedback-testes-de-fumaca-volt`).
- 🔴 **Todo `expect` negativo precisa de âncora positiva na mesma prova** (cinco verdes falsos numa noite, 29/08). "Foi recusado" só vale acompanhado de "e quem devia conseguir, conseguiu".
- 🔴 **Vermelho pré-guarda colado no relatório** (regra 1 do `docs/HARNESS.md:144`): os casos 2, 3 (a metade negativa da trava de setor), 4, 5, 6 e 7 do teste de migration **devem nascer vermelhos**, e a saída literal do vermelho vai no relatório da tarefa.
- Import é `from 'playwright/test'` — `@playwright/test` **não** está instalado.
- **Nunca rodar duas suítes ao mesmo tempo** (nem `npm test`, que roda as três juntas). Contenção pelo dev server produziu 174 e 128 falsas falhas em 27/08 e uma falha sensível a tempo em 28/08. **Uma suíte por vez, em foreground, `timeout: 600000`.**
- `| tail` mascara o exit code do Playwright. **Leia a linha `N failed`**, nunca o status.

**Commits**

- **Um commit por tarefa**, mensagem em **pt-BR sem acento** (padrão do repo), **sem `Co-Authored-By`** e **sem nenhuma menção a IA**.
- 🔴 **NENHUM `git push` neste plano.** A ordem vigente do dono é não publicar; publicar exige a palavra dele na hora.
- **Não tocar `scratchpad/`** (aparece como `??` no `git status` e assim deve ficar).
- **Índice do git é compartilhado no worktree** (`docs/HARNESS.md:254-260`): enquanto um agente commita, ninguém mais faz `git add`/`commit` aqui.

**Textos fixos (copiar literalmente)**

| Onde | Texto |
|---|---|
| Aba de navegação | `Vendas` |
| Sub-aba única | `Pedidos` |
| Rótulo de microprocesso | `codigo="5.1 · 5.3 · 5.4"` `texto="pedido de venda"` |
| Rótulo do verbo novo (`ROTULO_PERMISSAO`) | `Aprovar pedido com desconto` |
| Vazio | `Nenhum pedido registrado ainda.` |
| Vazio, complemento | `Um pedido nasce de uma oportunidade ganha, em Comercial.` |
| Erro genérico | `Não consegui carregar os pedidos agora.` |
| Erro "tabela ausente" | `A área de Vendas ainda não foi publicada nesta empresa. Fale com quem cuida do sistema.` |
| Coluna Nº, pedido sem número | `rascunho` |
| Botões | `Gerar pedido` · `Novo item` · `Remover item` · `Salvar pedido` · `Aprovar pedido` · `Cancelar pedido` · `Duplicar em novo rascunho` · `Excluir pedido` · `Cancelar` |
| Toasts | `Pedido criado` · `Pedido salvo` · `Pedido apagado` · `Pedido aprovado` · `Pedido cancelado` |
| Rótulo do campo de setor | `Setor da venda` |
| Ajuda do campo de setor (abaixo dele) | `A receita desta venda entra na DRE deste setor.` |
| Rótulo da prévia de parcelas | `Parcelas, se aprovar hoje` |
| Estados do recebível (ficha), **na ordem de avaliação** | `recebível cancelado` (pedido `cancelado`) · `pendente` · `recebido` · `recebível removido` · `lançamento fora do seu alcance` |
| Nome de aprovador que saiu da empresa | `membro removido` |
| Erros de formulário | `Descreva o item.` · `Quantidade inválida — use um número maior que zero.` · `Valor inválido — use um número maior ou igual a zero.` · `Condição inválida — use dias separados por barra, como 30/60.` · `Escolha a conta de recebimento.` · `Adicione pelo menos um item.` |
| Rodapé da lista | `N pedidos aprovados, R$ X` |
| Vazio de célula | `—` |

**Degradação enquanto as migrations não estiverem em produção**

A fila de migrations locais não aplicadas passa a **quatro** (`0051`, `0052`, `0053`, `0054`). O padrão existe e se reusa: `ehTabelaAusente(erro)` (`app/src/lib/tabelaAusente.ts`, extraída na fase Comercial) reconhece `PGRST205`/`PGRST204`/`42P01`; o painel mostra o cartão com a frase de tabela ausente, `role="alert"`; **com a query em erro, os botões de escrita não aparecem** — nunca oferecer um insert que vai falhar.

**Pisos do portão de fecho**

| Suíte | Piso hoje | Depois desta fase |
|---|---|---|
| `unit` | o número medido no início da T12 | **+ 6 das puras + 7 (ou 8, com a §8.4) da migration `0054`** |
| `visual-empresa` | idem | **+1** (o smoke novo). A asserção da costura no `comercial.spec.ts` entra **dentro** de um teste que já existe — se você preferir um `test()` próprio ali, o piso vira **+2**, e é preciso dizer qual dos dois foi feito |
| `visual` | idem | **igual** (só mudam números dentro de asserções existentes) |

⚠️ **Medir o piso ANTES de começar** (T12, Step 1) e comparar; não copiar número de plano antigo.

**Falha conhecida, pré-existente, NÃO é regressão:** `visual-empresa/eixo-saida-entrada.spec.ts:155` cai em strict-mode violation por dois links homônimos.
**Flake conhecido:** `visual/mare.spec.ts` depende de `waitForTimeout` fixo e falha sob CPU disputada. **Re-rode isolada antes de investigar.**

---

## Direção de design (skill `impeccable` — REQUIRED SUB-SKILL nas Tarefas 6 e 7)

O Volt Empresa **já tem** direção estética aprovada: dashboard de terminal financeiro, tema claro, roxo do Volt (memória `reference-estetica-volt-terminal`). Esta fase **não abre** essa decisão. `impeccable` é a skill padrão de interface do projeto (`docs/HARNESS.md:352-356`); `gate-frontend-design.sh` **não existe** — não confie no hook, escreva a skill no despacho.

- **Cor:** só tokens existentes (`bg-surface`, `bg-surface-sunken`, `border-border-glass`, `text-text-primary`/`-secondary`/`-muted`, `text-positive`, `text-negative`, `accent-strong`). **Nenhum hex novo, nenhum token novo.**
- **Sem cor categórica por status** — dívida 53, confirmada pelo dono em 02/09. Status ganha **peso tipográfico e ordem**, nunca cor. Cor semântica só sobre dinheiro de verdade.
- **Tipo:** número **sempre** em `font-dado` + `num` (tabular), à direita. Rótulo de coluna e eyebrow em `text-[9.5px] font-semibold tracking-[0.16em] uppercase text-text-muted`.
- **Layout:** `<table>` com `<caption class="sr-only">` dentro de `GlassCard padding="none" className="overflow-x-auto"`, `min-w-[720px]`, `<tfoot>` separado por hairline. Casco reusado de `OportunidadesDoEspaco.tsx`.
- **A ousadia fica em UM lugar só: a prévia ao vivo das parcelas** dentro do `AddPedidoDialog` (T6) — o usuário vê as duas linhas com data e valor **antes** de aprovar. Todo o resto é quieto de propósito.
- **Movimento:** só a transição do painel (fade curto + `translate-y-1`), com `motion-reduce:transition-none`.
- **Piso de qualidade, sem anunciar:** foco visível, alvo de toque `min-h-11`, tabela rolável no mobile, `prefers-reduced-motion` respeitado.
- ⚠️ A cor de `RotuloDeMicroprocesso` é `text-text-muted` e **não muda**: `contraste-tokens.spec.ts` mede este componente sobre `bg-base` exigindo 4,5:1 (`RotuloDeMicroprocesso.tsx:16-18`).

---

### Task 1: Migration `0053` — o verbo `aprovar_desconto`, SOZINHO, e o décimo valor em `permissoes.ts`

**Modelo: `sonnet`.**

**Files:**
- Create: `supabase/migrations/0053_verbo_aprovar_desconto.sql`
- Create: `supabase/migrations/rollback/0053_down.sql`
- Modify: `app/src/lib/permissoes.ts` (`PERMISSOES` em `:39-50`, `ROTULO_PERMISSAO` em `:63-74`)

**Interfaces:**
- Produces: o valor `'aprovar_desconto'` em `public.permissao_cargo` (décimo); `'aprovar_desconto'` em `PERMISSOES`; a entrada `aprovar_desconto: 'Aprovar pedido com desconto'` em `ROTULO_PERMISSAO`.
- Consumes: nada. **Nada nesta tarefa pode USAR o verbo** — usá-lo aqui é o `55P04`.

🔴 **Esta tarefa NÃO toca produção** e **NÃO cria policy nenhuma**.

- [ ] **Step 1: Escrever a `0053`, com uma instrução só**

Molde literal do cabeçalho de `supabase/migrations/0042_verbos_de_gestao.sql:1-14` — copie a forma e o aviso, trocando os verbos. O corpo é **uma linha**:

```sql
alter type public.permissao_cargo add value if not exists 'aprovar_desconto';
```

O cabeçalho tem de dizer, em ASCII puro: (a) que o verbo governa **só** a aprovação de pedido com desconto maior que zero (spec §5.1); (b) que a policy/função que o consome vive na `0054`, e por isso **este arquivo fica sozinho** — `55P04`; (c) **"nao acrescente NADA a este arquivo"**, a frase que a `0042` já usa.

- [ ] **Step 2: Escrever `rollback/0053_down.sql`, que é honesto sobre não desfazer**

`alter type ... drop value` **não existe no Postgres**. O arquivo existe pela convenção do diretório e diz isso em texto, no molde de `rollback/0042_down.sql`. **Sem nenhuma instrução destrutiva inventada.**

- [ ] **Step 3: Conferir que os dois arquivos são ASCII puro**

```
cd "C:/Users/felip/Documents/app financ/.claude/worktrees/empresa-polimento" && LC_ALL=C grep -n '[^ -~]' supabase/migrations/0053_verbo_aprovar_desconto.sql supabase/migrations/rollback/0053_down.sql
```
Esperado: **nenhuma linha**. Se aparecer, troque o caractere (inclusive `⚠️` → `ATENCAO:`).

- [ ] **Step 4: Rodar `permissoes.spec.ts` e VER O VERMELHO**

```
cd app && npx playwright test --project=unit tests/permissoes.spec.ts
```
Esperado: **falha** no teste que compara o enum lido das migrations com `PERMISSOES` (`tests/permissoes.spec.ts:47-60`). **Isso é a rede funcionando** (spec §8.3) — cole o vermelho no relatório.

- [ ] **Step 5: Acrescentar o décimo valor em `app/src/lib/permissoes.ts`**

`PERMISSOES` (`:39-50`) ganha `'aprovar_desconto'`; `ROTULO_PERMISSAO` (`:63-74`) ganha `aprovar_desconto: 'Aprovar pedido com desconto'` — o comentário daquele bloco manda descrever **o que a pessoa pode**, não o nome técnico. `Record<Permissao, string>` **não compila** sem a entrada: o TypeScript pega antes do teste.

⚠️ **Não mexer em `PERMISSOES_DE_LANCAMENTO` nem em `GRUPOS_DE_PERMISSAO`** (`CamposDeCargo.tsx:64-66`): o verbo cai em "Gestão e equipe" **por descarte**, e o docblock de `CamposDeCargo.tsx:46-53` diz que esse descarte é o comportamento esperado (spec §5.1, §13 item 7).

- [ ] **Step 6: Rodar e ver passar**

```
cd app && npx playwright test --project=unit tests/permissoes.spec.ts
```
Esperado: **verde**, incluindo `todo verbo tem ponto de aplicacao — ou uma excecao declarada` (`:246-257`)? **NÃO — este continua vermelho até a T2**, porque o ponto de aplicação do verbo é `aprovar_pedido()`, que nasce na `0054`. **Anote isso por escrito no relatório e NÃO acrescente o verbo a `MOTOR_PENDENTE`** (`:223-242`, hoje **vazia**, e deve continuar): reabri-la seria regressão de processo (spec §8.3, item 3). A T2 fecha o vermelho.

```
cd app && npm run build
```
Esperado: limpo.

- [ ] **Step 7: Commit**

```bash
git add supabase/migrations/0053_verbo_aprovar_desconto.sql supabase/migrations/rollback/0053_down.sql app/src/lib/permissoes.ts
git commit -m "feat(db): migration 0053 -- verbo aprovar_desconto sozinho no enum (55P04), com o decimo valor e o rotulo em permissoes.ts (fase Vendas, T1)"
```

**Critério de pronto:** a `0053` tem **uma** instrução e nenhuma menção ao verbo em policy ou função; os dois arquivos são ASCII puro; o rollback declara que não desfaz; `PERMISSOES` tem dez valores e `ROTULO_PERMISSAO` compila; o vermelho do Step 4 está colado no relatório; o teste de "ponto de aplicação" está **anotado como vermelho esperado até a T2**; `MOTOR_PENDENTE` continua vazia; **nada foi enviado a produção**.

---

### Task 2: Migration `0054` — tabelas, RLS, gatilhos, `aprovar_pedido` e `cancelar_pedido`, provadas em PGlite (7 casos)

🔴 **Modelo: `opus`.** É a única tarefa deste plano na faixa cara: **permissão (RLS + verbo novo + duas funções `security definer`)** e **escrita automática em `transacoes`**, a tabela de dinheiro que está em produção com dado real. `docs/HARNESS.md:30` reserva a passada cara exatamente para isso, e a §5.4 da spec conta as **duas brechas** que já escaparam neste repo por eixo esquecido.

**Files:**
- Create: `supabase/migrations/0054_vendas.sql`
- Create: `supabase/migrations/rollback/0054_down.sql`
- Test: `app/tests/migration-0054.spec.ts`

**Interfaces:**
- Consumes: `public.permissao_cargo` **já com** `aprovar_desconto` (T1); `espacos_meus()`, `espacos_meus_como_dono()`, `espacos_onde_posso()`, **`espacos_escopo_tudo()` e `meu_setor_no(uuid)`** (`0032:116,184`, para a trava da D5); `setores (espaco_id, id)`; `uq_clientes_espaco_id` (`0052:96-97`), `uq_oportunidades_espaco_id` (`0052:181-182`), `contas (espaco_id, id)`, **`transacoes (id)` — a primária SIMPLES, que é a única chave que existe lá para referenciar**; `ratearParcelas` de `app/src/lib/vendas.ts` (T3) **só no caso extra da §8.4**.
- Produces: enum `public.status_pedido` (`rascunho`, `aprovado`, `cancelado`, **nesta ordem**); tabelas `public.pedidos`, `public.pedido_itens`, `public.pedido_parcelas`; as FKs compostas e os índices da spec §4.3/§4.4; **as policies** de §4.6 (quatro em `pedidos`, quatro em `pedido_itens`, **uma só — o `select`** — em `pedido_parcelas`); os dois gatilhos de §4.7; `public.aprovar_pedido(uuid) returns integer` e `public.cancelar_pedido(uuid)`, ambas `security definer` `set search_path = ''`; os três `revoke`/`grant` por função e o bloco de grants de tabela.

🔴 **Esta tarefa NÃO toca produção.** Escreve arquivos e os prova em PGlite. A aplicação é a T13.

**O que a spec manda, ponto por ponto — leia antes de escrever uma linha:**

| Bloco | Spec | O que não pode faltar |
|---|---|---|
| Enum `status_pedido` | §4.2 | `create type` + uso na **mesma** migration é permitido (`0030:41,80`); a **ordem** é contrato de apresentação |
| `pedidos` | §4.3 | **`setor_id` (D5), nullable, com `fk_pedido_setor` composta `(espaco_id, setor_id) → setores (espaco_id, id)` `on delete set null (setor_id)` e índice `(espaco_id, setor_id)`**; `oportunidade_id` e `conta_id` **not null**; `numero` **nulo em rascunho**; `condicao_dias integer[]` com os **quatro** checks (cardinalidade 1–12, `0 <= all`, `3650 >= all`, `array_position(x, null) is null`); `criado_por` **NULLABLE** com `on delete set null` (o `not null` **quebra `auth.admin.deleteUser`**, `0032:451-463`); o par `check (x >= 0)` **e** `check (x <> 'NaN'::numeric)` em toda coluna de dinheiro |
| FKs | §4.3, §4.4 | **Compostas por espaço, em forma de lista** (molde `0031:97-103`): cliente/oportunidade/conta com `restrict`; itens e parcelas com `cascade`. 🔴 **A ÚNICA exceção é `pedido_parcelas.transacao_id`, que é FK SIMPLES** — `references public.transacoes (id) on delete set null`. **NÃO escreva a composta:** `transacoes` não tem `unique`/`primary key` cobrindo `(espaco_id, id)` (só a PK simples `id` e o único de dedupe sobre `(espaco_id, dedupe_key)`), e o Postgres **aborta a migration inteira com `42830`** — *there is no unique constraint matching given keys*. 🔴 **E NÃO crie índice único novo em `transacoes` para viabilizá-la**: é a maior tabela do banco, em produção, e a premissa desta fase é não tocá-la. A integridade de espaço fica por conta da **ausência de policy de escrita em `pedido_parcelas` + as duas funções `definer` + a asserção do caso 3** |
| Índices | §4.3, §4.4 | `uq_pedidos_espaco_id`; `uq_pedidos_numero` **parcial** (`where numero is not null`); `uq_pedidos_oportunidade_viva` **parcial** (`where status <> 'cancelado'`); os quatro de manutenção de FK/filtro; **e `idx_pedido_parcelas_transacao on public.pedido_parcelas (transacao_id)`**, para o `set null` não varrer a tabela a cada `delete` em `transacoes` |
| **A trava da D5** | **§4.6** | 🔴 O `WITH CHECK` de `pedidos_insert` **e** o de `pedidos_update` exigem `espaco_id in (select public.espacos_escopo_tudo()) or setor_id is not distinct from (select public.meu_setor_no(espaco_id))` — **o mesmo predicado de `transacoes_insert`, `0032:311`, palavra por palavra**. Sem ela, quem tem escopo `proprios` empurra receita para dentro de qualquer setor **pela porta do pedido**, coisa que a policy de lançamento não deixa fazer pela porta do lançamento. **Nenhuma policy de `transacoes` é tocada** — as duas brechas históricas nasceram de reescrever policy dessa tabela (achados C1 em `0032:274-284` e I1 em `0032:315-367`) |
| RLS | §4.6 | `pedidos_insert` com `status = 'rascunho'` no `WITH CHECK`; `pedidos_update`/`_delete` com `status = 'rascunho'` **nos dois lados**; `pedido_itens` com as **três** de escrita, o **mesmo predicado** nas três, **incluindo a perna `p.status = 'rascunho'` no insert e no delete**; `pedido_parcelas` **sem nenhuma policy de escrita** |
| Grants | §4.6 | **Depois** de qualquer martelo; `pedido_parcelas` recebe **só `select`**, e o cabeçalho registra que a proteção real é a **ausência de policy**, não o grant (a `0016` devolve grants sem erro) |
| Gatilhos | §4.7 | `trg_pedido_aprovado_e_imutavel` discrimina por **GUC de transação** `vendas.motor` **conjugada com a forma da transição** `aprovado → cancelado` — 🔴 **NÃO** por `pg_trigger_depth()`, que aqui abortaria a própria `cancelar_pedido` (RPC direta roda em profundidade 1); `trg_autoria_do_pedido_e_imutavel` com a exceção de `pg_trigger_depth() > 1` para o `set null` referencial |
| `aprovar_pedido` | §4.5, §5.2 | As guardas **na ordem escrita** (1 sessão → 2 linha `for update`, e **todo `espaco_id` vem DA LINHA** → 3 vínculo ativo → 4 status rascunho → 5 tem item → 6 **alçada + alcance de setor** → 6a oportunidade `ganho` **e** mesmo cliente → 7 total recalculado **no servidor** → 8 parcelas com `current_date` da aprovação, 8a recusa dia repetido (`22023`) e ordena → 9 insert das transações → **9a o `update` que desfaz o gatilho quando o pedido não tem setor** → 10 carimbo). **Parâmetro único**, de propósito |
| 🔴 **A guarda 6, palavra por palavra** | **§5.2** | **NÃO é `if v_desconto_pct > 0 then ...`** — essa forma deixava **qualquer membro aprovar pedido de terceiro sem desconto**, e quebrava a simetria com `cancelar_pedido`. São **duas** condições, e o texto das duas é **idêntico** ao da guarda 3a de `cancelar_pedido`: (a) `dono OR espacos_onde_posso('aprovar_desconto') OR (desconto_pct = 0 AND criado_por = auth.uid())` → senão `42501`; (b) `espacos_escopo_tudo() OR v_pedido.setor_id is not distinct from meu_setor_no(v_espaco)` → senão `42501`. Sem (b), quem tem o verbo com escopo `setor` gera receita dentro de setor alheio |
| 🔴 **A guarda 9a** | **§4.5 razão 2** | `if v_pedido.setor_id is null then update public.transacoes set setor_id = null where id = any (<os ids recém-inseridos>); end if;` **Sem ela a D5 é anulada em silêncio:** `trg_preencher_setor` (`0031:143-146`) é `before insert`, não faz curto-circuito com setor nulo e grava o setor **de quem inseriu** — que dentro desta função é **o aprovador**. Funciona porque o gatilho é **só de insert** (`0031:156-159`) e o único `before update` de `transacoes` (`trg_autoria_imutavel`, `0032:509-512`) só olha `criado_por` (`0032:484-497`). 🔴 **NÃO republique `preencher_setor_da_transacao()`**: por ela passa todo lançamento manual do app |
| **`setor_id` das transações** | **§2 D5, §4.5 razão 2** | 🔴 **É `pedidos.setor_id`, a coluna do próprio pedido** — carimbado **explicitamente** a partir da linha já travada na guarda 2 (o gatilho `trg_preencher_setor` respeita, `0031:123-125`). **Não** o setor de quem aprovou: assim quem clica em "Aprovar" não move a receita de lugar. **Se ninguém escolheu e o autor não tinha setor, fica NULO — estado legítimo, sem exceção, e NÃO cair para "o primeiro setor do espaço"** (`0031:135-146`); a consequência é que a linha some da visão de todo escopo `setor`, e a tela sugere o setor do autor para isso ser raro. 🔴 **E o nulo NÃO sai de graça:** com `setor_id` nulo o gatilho **não** faz curto-circuito e grava o setor do aprovador — é a **guarda 9a** (linha acima) que o desfaz |
| `cancelar_pedido` | §5.6 | **Assinatura fixada: `public.cancelar_pedido(p_pedido uuid) returns integer`** — o inteiro é **quantas transações foram apagadas** (zero é resposta legítima). Guardas 1–3 iguais, **mais a 3z de status** (`v_pedido.status <> 'aprovado'` → `42501`: rascunho se **exclui**, não se cancela, e a segunda chamada sobre um já cancelado é erro, não noop) **e a 3a de alçada, com as DUAS pernas idênticas às da guarda 6 de `aprovar_pedido`** — alçada (dono **ou** `aprovar_desconto` **ou** `desconto_pct = 0` e autor) **e alcance de setor** (`espacos_escopo_tudo()` **ou** `setor_id is not distinct from meu_setor_no(...)`). 🔴 **A perna de setor não é zelo:** sem ela, um gerente com o verbo e escopo `setor` restrito ao setor A apaga transações do **setor B** pela RPC, contornando `transacoes_delete`. Depois: recusa **fail-closed** e **atômica** se alguma parcela estiver `efetivada = true` **ou** com `valor`/`data` diferentes do que a parcela diz; só então apaga as transações, zera `transacao_id`, marca `cancelado` e **devolve a contagem** |
| Privilégio | §4.5 | **`revoke` antes do `grant`**, nas duas funções (a lição que a `0046` teve de existir para consertar, `0047:52-56`), mais a **auto-verificação no fim da migration** no molde de `0047:150-196` |

- [ ] **Step 1: Escrever `app/tests/migration-0054.spec.ts` com os SETE casos — antes de qualquer SQL**

Molde: `app/tests/migration-0052.spec.ts` (214 linhas), com `bancoComMigrationsReais`, `criarUsuario`, `comoUsuario`, `erroDe` de `app/tests/helpers/pglite-rls.ts`, **tudo sob o papel `authenticated`** — a policy é o único lugar desta fase onde um erro **não** aparece na tela.

**O cenário base** (é mais montagem que a `0052` pedia, e é o preço da D3): um espaço com **dono**, um **vendedor** com cargo **SEM** o verbo, e um **gerente** com cargo **COM** o verbo; um cliente, uma oportunidade `ganho`, uma conta.
**Para a D5, o espaço tem DOIS setores**, o vendedor e o gerente têm `espaco_membros.setor_id` preenchido (um setor cada, e o vendedor de **escopo `setor`**) e **o dono não tem setor** (escopo `tudo`) — é o que torna o caso 3 capaz de provar a invariante nos dois sentidos e a borda do nulo.

Os sete casos, literalmente como a §8.2 da spec os define:

1. **Rascunho e leitura.** O vendedor cria pedido + itens; dono e gerente **leem**; o vendedor **não** edita o rascunho do gerente (`42501`) **e** edita o próprio na mesma prova.
   🔴 **Mais a trava de setor no UPDATE**, que na versão anterior deste plano não tinha caso nenhum: o vendedor, de escopo `setor`, faz `update pedidos set setor_id = <o outro setor>` **no próprio rascunho** → **`42501`** (ou zero linhas), **e** o mesmo `update` pondo de volta o setor **dele** passa, na mesma prova. Sem este par, esquecer a perna de setor no `WITH CHECK` de `pedidos_update` **passa verde** e a porta lateral de mover a venda de setor **por edição** fica aberta.
2. 🔴 **A alçada, nos dois sentidos.** Mesmo pedido, `desconto_pct = 10`: vendedor → **`42501`**, pedido continua `rascunho` **e zero linhas novas em `transacoes`**; gerente com o verbo → **sucede**, status `aprovado`, `aprovado_por` = ele; vendedor aprova pedido de `desconto_pct = 0` **que ele mesmo criou** → **sucede** (o verbo governa desconto, não pedido). 🔴 **Mais a autoria:** o vendedor tenta aprovar um pedido de `desconto_pct = 0` **do gerente** → **`42501`**, e o pedido continua `rascunho`. É a metade que faltava para a simetria com `cancelar_pedido`; sem ela, quem afrouxar a guarda 6 de volta para `if v_desconto_pct > 0` passa verde.
3. 🔴 **As parcelas (D4) e o setor (D5), este último NOS DOIS SENTIDOS.** Pedido de R$ 30.000,00, condição 30/60: exatamente **duas** linhas em `transacoes`, `tipo = 'entrada'`, `efetivada = false`, `conta_id` = a do pedido, `data` = base+30 e base+60, **soma = 30.000,00**; mais R$ 100,00 em 3 fechando em 100,00. **E o `setor_id` das duas linhas é o de `pedidos.setor_id`**, provado assim:
   - **positivo:** o **dono** (escopo `tudo`) grava um pedido com `setor_id` **diferente do dele**, aprova, as duas transações nascem **naquele** setor, **e o gerente daquele setor LÊ** as linhas em `transacoes` — o recorte funcionando a favor, não só contra;
   - **negativo, PELA API e não pela tela:** o **vendedor**, de escopo `setor`, tenta `insert` de pedido com `setor_id` de **outro** setor → **`42501`** (a trava de §4.6); **e o mesmo insert com o setor dele passa**, na mesma prova (âncora positiva);
   - 🔴 **borda (a prova da guarda 9a):** pedido criado pelo **dono sem escolher setor** (e ele não tem setor), **aprovado pelo GERENTE, que TEM setor** → as duas transações nascem com `setor_id` **nulo**. ⚠️ **O aprovador com setor é a prova inteira:** se o teste aprovar com alguém sem setor, `trg_preencher_setor` produz nulo sozinho e o caso passa **mesmo sem a 9a** — verde falso do molde de 29/08. Âncora positiva na mesma prova: o **mesmo** gerente, num pedido **com** setor escolhido, gera transação **naquele** setor, e não no dele.
   - 🔴 **a invariante de espaço que substitui a FK composta** (§4.4): para toda parcela gravada, `transacoes.espaco_id = pedido_parcelas.espaco_id`. **Uma** asserção dentro deste caso, e é ela que segura o que a chave estrangeira simples não segura.
4. 🔴 **Imutabilidade do aprovado.** `update pedidos set desconto_pct = 40` em aprovado → **0 linhas ou `42501`**, **e** o mesmo update no rascunho **sucede**. Idem `criado_por`. Idem o insert direto com `status = 'aprovado'` recusado **e** o mesmo com `'rascunho'` aceito. **Mais o `delete` direto**: em aprovado → **0 linhas**, **e** o delete do rascunho do próprio autor **apaga 1**. **E o insert direto em `pedido_itens` de pedido aprovado** → `42501`, **e** o mesmo no rascunho passa.
5. 🔴 **Escrita direta em `pedido_parcelas` recusada** para os três (`42501`) — **e** o `select` na mesma tabela funciona para os três (âncora: a tabela existe e é legível).
6. 🔴 **Cancelamento — seis provas no mesmo caso.** (a) **alçada nos dois sentidos**: vendedor sem o verbo cancela o pedido de 10% aprovado pelo gerente → **`42501`**, status continua `aprovado` **e as duas transações continuam lá**; o gerente cancela o **mesmo** pedido → **sucede**; o vendedor cancela um pedido de desconto 0 que ele mesmo criou e aprovou → **sucede**. (b) 🔴 **alcance de setor**: o **gerente com o verbo**, de escopo `setor`, tenta cancelar um pedido de **outro** setor → **`42501`** e as transações daquele setor **continuam todas lá**; **e** o mesmo gerente cancela um pedido **do setor dele** → sucede (âncora). (c) 🔴 **status**: `cancelar_pedido` sobre um **rascunho** → **`42501`** e ele **continua `rascunho`**; a segunda chamada sobre o **já cancelado** → **`42501`**, não noop; **e** o cancelamento do aprovado sucede (âncora). (d) **caminho feliz**: duas parcelas pendentes → apaga as **duas** transações, status `cancelado`, **e a função devolve `2`**. (e) **parcela já recebida** (`efetivada = true`) → **exceção**, e **nenhuma** transação some. (f) **transação editada à mão** (`valor + 1`, ainda pendente) → **exceção nomeando a parcela**, e as duas continuam lá.
7. 🔴 **A premissa D2, pelo banco.** Pedido sobre oportunidade em `proposta` → `aprovar_pedido` devolve **`42501`** e **zero linhas novas em `transacoes`**; mover para `ganho` e chamar de novo → **sucede** (mesma linha). Com a oportunidade `ganho`, pedido cujo `cliente_id` aponta para **outro** cliente → **`42501`**. Mais a condição inválida: `condicao_dias = array[30,30]` num rascunho passa pelo `check` e é a **guarda 8a** que recusa na aprovação (**`22023`**), **e** `array[30,60]` aprova; já `array[-5]` é recusado pelo próprio **`check` (`23514`)** — os dois códigos são diferentes de propósito e o teste prende os dois.

**Mais o caso da §8.4, no mesmo arquivo:** calcular `ratearParcelas` (T3) em TypeScript e conferir **valor a valor** contra as linhas que `aprovar_pedido()` gravou, para a tabela de casos da §8.1, **passando a mesma `dataBase` explícita aos dois**. É a única defesa contra a regra do rateio existir em dois idiomas.

**No docblock, escrever o que o arquivo NÃO prova** (dívida 69, corte do dono em 03/09): isolamento entre espaços, cascade de `espacos` e os arquivos de rollback. Foi exatamente o erro que o docblock da `migration-0051.spec.ts` cometeu.

- [ ] **Step 2: Rodar e ver falhar por ausência das tabelas**

```
cd app && npx playwright test --project=unit tests/migration-0054.spec.ts
```
Esperado: **todos vermelhos** com `relation "public.pedidos" does not exist` (`42P01`). Cole a saída.

- [ ] **Step 3: Escrever a `0054` SEM as três guardas de alçada e SEM a trava de setor — o RED que interessa**

Ficam **de fora** nesta passada: as **duas pernas** da guarda **6** de `aprovar_pedido` (alçada e alcance de setor), a **6a**, **a guarda 9a** (o `update` que desfaz o gatilho de setor), as guardas **3z** e **3a** de `cancelar_pedido`, e **a perna de setor no `WITH CHECK` de `pedidos_insert`/`pedidos_update`** (a trava da D5). Tudo o mais entra: enum, tabelas, índices, o resto da RLS, grants, gatilhos, as duas funções, os `revoke`/`grant`, a auto-verificação.

```
cd app && npx playwright test --project=unit tests/migration-0054.spec.ts
```
Esperado: os casos **4 e 5** passam; **1, 2, 3, 6 e 7 falham** — porque a trava de setor não existe (metade negativa do caso 1 e do caso 3), quem não tem alçada **consegue**, o aprovador **carimba o próprio setor** na borda do nulo (a 9a ausente), e o rascunho **aceita ser cancelado** (a 3z ausente). 🔴 **Se o caso 2, a metade negativa do caso 1 ou do caso 3, a borda do setor nulo, ou as provas (b) e (c) do caso 6 passarem neste ponto, PARE: a guarda entrou sem querer e a prova está vazia.** Cole o vermelho literal no relatório (regra 1 do `docs/HARNESS.md:144`).

- [ ] **Step 4: Acrescentar as guardas e a trava — o GREEN**

Guarda **6** de `aprovar_pedido` — **as duas pernas** (spec §5.2: alçada com autoria no desconto zero, e alcance de setor; a perna redundante de dono de propósito; exceções `42501` com frase em escape Unicode) —, guarda **6a** (oportunidade `ganho` **e** mesmo cliente), **guarda 9a** (o `update` de correção do setor, spec §4.5 razão 2), guardas **3z** e **3a** de `cancelar_pedido` (spec §5.6 — o predicado da 3a é **copiado da guarda 6**, palavra por palavra) e **a perna de setor nos dois `WITH CHECK`** (spec §4.6, o predicado literal de `0032:311`).

```
cd app && npx playwright test --project=unit tests/migration-0054.spec.ts
```
Esperado: **todos verdes**.

- [ ] **Step 5: Escrever `rollback/0054_down.sql`**

Molde de `rollback/0052_down.sql`: derruba as três tabelas **na ordem certa** (as filhas antes do pai por causa das FKs), depois as duas funções, depois o type. Cabeçalho declarando que é **destrutivo**, que **não tem teste**, e ⚠️ que **ele não desfaz as transações que a fase gerou em `transacoes`** — quem rodar isto sem cancelar os pedidos antes deixa recebíveis órfãos no caixa.

- [ ] **Step 6: ASCII puro e a suíte `unit` inteira**

```
cd "C:/Users/felip/Documents/app financ/.claude/worktrees/empresa-polimento" && LC_ALL=C grep -n '[^ -~]' supabase/migrations/0054_vendas.sql supabase/migrations/rollback/0054_down.sql
```
Esperado: **nenhuma linha** (as frases acentuadas das exceções vão em `U&'...'`).

```
cd app && npx playwright test --project=unit
```
Esperado: verde, **incluindo** o `todo verbo tem ponto de aplicacao` de `permissoes.spec.ts:246-257`, que a T1 deixou vermelho — `aprovar_desconto` agora é citado dentro de `aprovar_pedido()` na `0054`. **`MOTOR_PENDENTE` continua vazia.**

- [ ] **Step 7: Commit**

```bash
git add supabase/migrations/0054_vendas.sql supabase/migrations/rollback/0054_down.sql app/tests/migration-0054.spec.ts
git commit -m "feat(db): migration 0054 -- pedidos, itens e parcelas com RLS, gatilhos de imutabilidade e as funcoes aprovar_pedido/cancelar_pedido, provadas em PGlite (fase Vendas, T2)"
```

**Critério de pronto:** os sete casos verdes, mais o caso da §8.4; **os casos 1, 2, 3, 6 e 7 foram vistos VERMELHOS no Step 3** e o vermelho literal está no relatório; **`pedido_parcelas.transacao_id` é FK SIMPLES** e **nenhum índice único novo foi criado em `transacoes`**; a **guarda 9a** existe e a borda do setor nulo foi provada **com aprovador que TEM setor**; `aprovar_pedido` e `cancelar_pedido` carregam **o mesmo texto** nas duas pernas de autorização; `cancelar_pedido` **retorna `integer`** e recusa pedido que não esteja `aprovado`; `pedido_parcelas` **não tem policy de escrita**; as duas funções têm `revoke` antes do `grant` e a auto-verificação passou; o gatilho de imutabilidade usa a **GUC `vendas.motor`** e **não** `pg_trigger_depth()`; o `setor_id` gravado vem de `pedidos.setor_id`, com a **trava** nos dois `WITH CHECK` e a invariante provada **nos dois sentidos** (positivo, negativo pela API com âncora, e a borda do nulo); **nenhuma policy de `transacoes` foi tocada**; os arquivos são ASCII puro; a suíte `unit` inteira está verde; **nada foi enviado a produção**.

---

### Task 3: `app/src/lib/vendas.ts` — as funções puras

**Modelo: `sonnet`.**

**Files:**
- Create: `app/src/lib/vendas.ts`
- Test: `app/tests/vendas.spec.ts`

**Interfaces:**
- Consumes: nada. **Sem React, sem Supabase** — é o que torna o teste barato. Molde: `app/src/lib/comercial.ts` (91 linhas).
- Produces: exatamente as sete exportações da §6 da spec, com essas assinaturas:

```ts
export const STATUS_PEDIDO = ['rascunho', 'aprovado', 'cancelado'] as const;
export type StatusPedido = (typeof STATUS_PEDIDO)[number];
export function rotuloDoStatus(status: StatusPedido): string;
export function pedidoEditavel(status: StatusPedido): boolean;
export function subtotalCent(itens: readonly { quantidade: number; valor_unitario: number }[]): number;
export function totalCent(subtotalCent: number, descontoPct: number): number;
export function ratearParcelas(
  totalCent: number,
  dias: readonly number[],
  dataBase: string,   // 'AAAA-MM-DD', SEMPRE explicita, nunca `new Date()` por dentro
): { numero: number; dias: number; vencimento: string; valorCent: number }[];
export function interpretarCondicao(texto: string): number[] | null;
```

🔴 **`ratearParcelas` é a função mais importante da fase.** Invariante: **a soma das parcelas é EXATAMENTE `totalCent`**, e o resto da divisão vai na **PRIMEIRA** parcela (quem paga a entrada absorve o centavo, e é a que o usuário confere primeiro). `dataBase` é **sempre** parâmetro: no banco é o `current_date` da aprovação; na prévia da tela é o hoje do navegador, rotulado "se aprovar hoje".

- [ ] **Step 1: Escrever `app/tests/vendas.spec.ts` que falha**

Os seis testes da §8.1, com âncora positiva em cada negativo:

- `subtotalCent`: três itens de 0,07 somam **21** (em float dá 0.21000000000000002); `1,5 × R$ 200,00 = R$ 300,00` (quantidade fracionária, três casas).
- `totalCent`: 10% sobre R$ 333,33 arredonda **uma vez**; desconto 0 devolve o subtotal **idêntico** (âncora); desconto 100 devolve 0.
- 🔴 `ratearParcelas`: tabela de casos (R$ 100,00 em 3; R$ 0,01 em 2; R$ 1.234,57 em 7; R$ 30.000,00 em 2) — **soma exata** e **resto na primeira**; e as datas batem com `dataBase + dias` (30 e 60 → duas datas certas, o caso literal da D4).
- `interpretarCondicao`: `'30/60'` → `[30, 60]`; `''` → `[0]`; `'-5'`, `'abc'`, `'30/30'` → `null` **e** `'30/60/90'` continua válido na mesma prova.
- `pedidoEditavel`: `rascunho` → `true`; `aprovado`/`cancelado` → `false` **e** `rascunho` continua `true` na mesma prova.
- `rotuloDoStatus`: os três devolvem rótulo não vazio e **distinto**.

```
cd app && npx playwright test --project=unit tests/vendas.spec.ts
```
Esperado: **FAIL** — não encontra `../src/lib/vendas`.

- [ ] **Step 2: Implementar**

`Record<StatusPedido, string>` para os rótulos — é a prova de exaustividade (acrescentar valor ao enum sem rótulo vira erro de compilação, não `undefined` na tela), como `comercial.ts:47-53` faz. Valor não-finito vira 0 em vez de contaminar a soma (`comercial.ts:65-67`).

- [ ] **Step 3: Rodar e ver passar**

```
cd app && npx playwright test --project=unit tests/vendas.spec.ts
```
Esperado: **6 passed**.

- [ ] **Step 4: Commit**

```bash
git add app/src/lib/vendas.ts app/tests/vendas.spec.ts
git commit -m "feat(empresa): funcoes puras de vendas -- subtotal, desconto e rateio de parcelas em centavos com resto na primeira (fase Vendas, T3)"
```

**Critério de pronto:** 6 testes verdes; a soma das parcelas fecha exata nos quatro casos da tabela; nenhum import de React ou Supabase; `ratearParcelas` **não** chama `new Date()` por dentro.

---

### Task 4: tipos do banco e `app/src/lib/services/pedidos.ts` — a porta ao backend

**Modelo: `sonnet`.**

**Files:**
- Modify: `app/src/types/database.ts` (acrescenta `pedidos`, `pedido_itens`, `pedido_parcelas` com `Row`/`Insert`/`Update`)
- Create: `app/src/lib/services/pedidos.ts`

**Interfaces:**
- Consumes: `StatusPedido` de `lib/vendas.ts` (T3); `ehTabelaAusente` de `lib/tabelaAusente.ts`.
- Produces: `Pedido`, `ItemDePedido`, `ParcelaDePedido`, `EntradaDePedido`, **`EntradaDeItem`**, `AlteracaoDePedido`; `listarPedidos(espacoId)`, `criarPedido`, `atualizarPedido` (spread condicional — campo omitido **não** zera coluna), `apagarPedido`, `duplicarPedido(pedido)`, `aprovarPedido(pedidoId)`, `cancelarPedido(pedidoId)`.

🔴 **As assinaturas dos itens, fixadas pela spec §7.4 — não improvise.** A versão anterior deste plano deixava a persistência de `pedido_itens` indefinida, e dois implementadores fariam duas coisas incompatíveis:

```ts
export type EntradaDeItem = { descricao: string; quantidade: number;
                              valor_unitario: number; ordem: number };

criarPedido(entrada: EntradaDePedido, itens: readonly EntradaDeItem[]): Promise<Pedido>
atualizarPedido(id: string, alteracao: AlteracaoDePedido,
                itens?: readonly EntradaDeItem[]): Promise<Pedido>
```

- **Os itens NÃO viajam dentro de `EntradaDePedido`.** Chamada própria, no mesmo serviço.
- `criarPedido` insere a linha de `pedidos`, lê o `id` e então insere os itens em **um** `insert` de lista, preenchendo `espaco_id` e `pedido_id`. **Não é atômico** — as policies de `pedido_itens` exigem o pedido-pai existindo, em rascunho e do próprio autor. Se o segundo insert falhar, sobra rascunho sem item; **escreva isso no docblock**, como já se escreve para `duplicarPedido`.
- `atualizarPedido` **com `itens` omitido não toca em item nenhum**; **com `itens` presente substitui a lista inteira** (`delete` dos itens daquele pedido + `insert` da lista nova). **Sem diff por id:** o item não tem identidade para o usuário, a `ordem` é posicional.
- `cancelarPedido(pedidoId)` devolve **`number`** — `cancelar_pedido` é `returns integer` (quantas transações foram apagadas, spec §5.6). O tipo entra em `database.ts` junto com o de `aprovar_pedido`.

**O que a spec §7.4 exige, e não é negociável:**

- `listarPedidos` faz `.order('criado_em', { ascending: false })` e o `select` **aninhado de três níveis**:
  `cliente:clientes(nome)`, `itens:pedido_itens(*)`,
  **`parcelas:pedido_parcelas(*, transacao:transacoes(id, efetivada, data, valor))`** — o terceiro nível é o que faz os **quatro** estados da ficha existirem (§7.3). Sem ele, "pendente" e "recebido" são indistinguíveis e a promessa da tela é vazia.
- `aprovarPedido`/`cancelarPedido` são `supabase.rpc(...)`. **Nenhuma checagem de permissão do lado do app.**
- ⚠️ **`aprovarPedido` retenta UMA vez em `23505`** — a numeração é carimbada sob o `unique` parcial e duas aprovações simultâneas colidem. **Uma** retentativa, não um laço. ⚠️ **O `23505` de `uq_pedidos_oportunidade_viva` NÃO se retenta**: ali a colisão é legítima ("essa oportunidade já tem pedido"). Os dois se distinguem **pelo nome da constraint em `error.details`**.
- `duplicarPedido` é **do lado do cliente**, sem função nova no banco: cria um rascunho com a mesma oportunidade, o mesmo cliente, a mesma conta, a mesma `condicao_dias` e **`desconto_pct = 0`**, depois insere os itens. **Não é atômico**, e isso está escrito no docblock: se o insert dos itens falhar, sobra um rascunho vazio que o usuário apaga.
- **`EntradaDePedido` carrega `setor_id`** (D5), e `duplicarPedido` o copia junto com a conta e a condição. ⚠️ **`atualizarPedido` não pode omitir `setor_id` do spread condicional**: quem edita o rascunho tem de conseguir corrigir o setor, e é a policy que decide se pode.
- ⚠️ Os tipos das três tabelas são **escritos à mão** (dívida 110). Molde: `LinhaOportunidade` em `services/oportunidades.ts`.

- [ ] **Step 1: Escrever os tipos e o serviço**
- [ ] **Step 2: Build**

```
cd app && npm run build
```
Esperado: limpo.

- [ ] **Step 3: Commit**

```bash
git add app/src/types/database.ts app/src/lib/services/pedidos.ts
git commit -m "feat(empresa): tipos das tres tabelas de vendas e o servico de pedidos, com o select aninhado das parcelas e as duas RPCs (fase Vendas, T4)"
```

**Critério de pronto:** `npm run build` limpo; **nenhum `if` de permissão** no arquivo; `atualizarPedido` faz UPDATE parcial **e trata `itens` como "omitido não mexe, presente substitui a lista"**; `criarPedido` aceita os itens como **segundo argumento** e não dentro de `EntradaDePedido`; `cancelarPedido` devolve `number`; a consulta traz o aninhado de **três** níveis; a retentativa do `23505` é **uma** e distingue as duas constraints pelo nome.

⚠️ **Se você precisar de um `as` para o resultado da consulta compilar, NÃO o acrescente em silêncio: anote no relatório com o erro literal do `tsc`.** A T12 vai remover cada um e conferir o que grita — e a causa raiz de 03/09 estava no arquivo de tipos, não no serviço (`docs/HARNESS.md:106-133`).

---

### Task 5: `app/src/lib/hooks/useVendas.ts` — React Query

**Modelo: `sonnet`.**

**Files:**
- Create: `app/src/lib/hooks/useVendas.ts`
- Modify: `app/src/lib/hooks/index.ts` (export)

**Interfaces:**
- Consumes: `services/pedidos.ts` (T4); `criarHooksCrud` (`app/src/lib/hooks/crud.ts:97-165`).
- Produces: `usePedidos(espacoId)`, `useCriarPedido`, `useAtualizarPedido`, `useApagarPedido`, `useDuplicarPedido`, `useAprovarPedido`, `useCancelarPedido`, e `CHAVE_PEDIDOS` **local ao módulo**.

- **CRUD de rascunho** por `criarHooksCrud(servico, { avisos })`.
- 🔴 **Os itens entram junto do pedido, num objeto só.** `criarHooksCrud` passa **um** argumento à função do serviço, então `useCriarPedido` recebe `{ entrada, itens }` e `useAtualizarPedido` recebe `{ id, alteracao, itens? }`, e o adaptador do hook desdobra isso nas assinaturas de T4. **Não existe hook de item** — nada de `useCriarItem`/`useApagarItem`: adicionar e remover linha é estado local do diálogo até o submit (spec §7.4).
- 🔴 **Aprovar e cancelar NÃO passam por `criarHooksCrud` e NÃO têm update otimista**: mostrar "aprovado" e reverter depois que o banco recusou por alçada seria **mentir sobre autorização**. São `useMutation` próprios, invalidando `[...CHAVE_PEDIDOS, espacoId]` **e** a chave de transações no `onSuccess` (o saldo mudou).
- **`montarOtimista` próprio, não `baseOtimistaEspaco`** — o helper (`crud.ts:51-59`) preenche `atualizado_em`, que estas tabelas **não têm** (§4.3, dívida 109).
- **`CHAVE_PEDIDOS` fica fora de `app/src/lib/query-keys.ts`** — mesma decisão de `CHAVE_SETORES` (`useHierarquia.ts:32`) e das chaves do Comercial.

- [ ] **Step 1: Implementar** · [ ] **Step 2: `cd app && npm run build`** (limpo) · [ ] **Step 3: Commit**

```bash
git add app/src/lib/hooks/useVendas.ts app/src/lib/hooks/index.ts
git commit -m "feat(empresa): hooks de vendas -- CRUD de rascunho com avisos, e aprovar/cancelar sem otimismo porque quem decide e o banco (fase Vendas, T5)"
```

**Critério de pronto:** build limpo; a chave **não** foi para `query-keys.ts`; `montarOtimista` **não** preenche `atualizado_em`; aprovar e cancelar **não** têm `onMutate` otimista e invalidam **as duas** chaves.

---

### Task 6: `AddPedidoDialog.tsx` — o formulário, com a prévia ao vivo das parcelas

**Modelo: `sonnet`. REQUIRED SUB-SKILL: `impeccable`** (skill padrão de interface do projeto, `docs/HARNESS.md:352-356`).

**Files:**
- Create: `app/src/features/empresa/components/AddPedidoDialog.tsx`

**Interfaces:**
- Consumes: `interpretarCondicao`, `subtotalCent`, `totalCent`, `ratearParcelas` (T3); `EntradaDePedido` (T4); hooks (T5).
- Produces: o diálogo, controlado por props, no molde de `AddOportunidadeDialog.tsx`.

**Molde literal:** `AddOportunidadeDialog.tsx` — `Dialog` + `Input` + `InputMoeda` + `useId` no form + o `useEffect` que sincroniza ao abrir + objeto `Erros` inline.

**Campos:** Cliente (travado quando vem da oportunidade), **Conta de recebimento** (`<select>`; é `NOT NULL` no banco e **não** se pega "a primeira conta da lista" — esse é exatamente o defeito que mantém `Contas` em `emDesenvolvimento`, `itensDeNavegacao.ts:40-44`), Condição (texto "30/60", validada por `interpretarCondicao`, gravada em `condicao_dias`), Desconto (%), **Setor da venda** e Observações, mais a **lista de itens** (descrição, quantidade, valor unitário, com adicionar/remover linha).

🔴 **O campo "Setor da venda" é a D5 na tela.** `<select>` dos setores do espaço, **pré-selecionado com o setor do próprio autor** — é essa sugestão que faz a borda do setor nulo (venda que some da DRE de todo escopo `setor`) ser rara em vez de ser o caminho comum. Molde do seletor de setor que o diálogo de lançamento já usa. ⚠️ **Quem não tem escopo `tudo` só consegue gravar o próprio setor** — a policy recusa o resto (§4.6): para essa pessoa o campo aparece **travado**, e não como uma escolha que o banco vai negar depois. Continua valendo que **quem decide é o banco**; travar aqui é não oferecer o que seria recusado.

🔴 **A prévia ao vivo do rateio, abaixo dos itens, é o elemento memorável da fase** — as parcelas com data e valor **antes** de aprovar. Ela é rotulada **"Parcelas, se aprovar hoje"**: a data-base real é o `current_date` da aprovação (§4.5, guarda 8), e um rascunho aprovado semana que vem terá outras datas. **Rotular é mais honesto que fingir que a prévia é promessa.**

**Validação:** `interpretarCondicao` devolvendo `null` mostra erro inline e **nada é enviado**.

🔴 **Como os itens são enviados (spec §7.4, fixado):** o formulário tem **um só** submit. Ele monta `EntradaDePedido` **e** o array de `EntradaDeItem` a partir do mesmo estado local e chama `useCriarPedido` (ou `useAtualizarPedido`) **uma vez**, passando os dois no mesmo objeto (T5). **Não há mutação por item, nem botão "salvar item"** — "Novo item" e "Remover item" mexem só em estado local, e `ordem` é o índice na lista.

- [ ] **Step 1: Implementar** · [ ] **Step 2: `cd app && npm run lint && npm run build`** (limpo, zero avisos `jsx-a11y`) · [ ] **Step 3: Commit**

```bash
git add app/src/features/empresa/components/AddPedidoDialog.tsx
git commit -m "feat(empresa): dialogo de pedido com itens, condicao comercial e a previa ao vivo das parcelas rotulada se aprovar hoje (fase Vendas, T6)"
```

**Critério de pronto:** lint e build limpos; a conta de recebimento é **escolhida**, nunca inferida; o campo de setor nasce com o setor do autor e fica **travado** para quem não tem escopo `tudo`; a prévia carrega o rótulo "se aprovar hoje"; condição inválida bloqueia o envio com erro inline; nenhum token ou hex novo.

---

### Task 7: `PedidosDoEspaco.tsx` — a lista e a ficha do pedido

**Modelo: `sonnet`. REQUIRED SUB-SKILL: `impeccable`.**

**Files:**
- Create: `app/src/features/empresa/components/PedidosDoEspaco.tsx`

**Interfaces:**
- Consumes: hooks (T5), `rotuloDoStatus`/`pedidoEditavel` (T3), `ehTabelaAusente`, `useMembros`, `AddPedidoDialog` (T6), `ConfirmDialog`.
- Produces: a tabela e a ficha; `data-testid` **cravados**: `pedidos`, `pedidos-total`, `pedido-<numero-ou-rascunho>`, `parcelas` — **exatamente os que a T11 procura**.

**Casco reusado de `OportunidadesDoEspaco.tsx`:** `GlassCard padding="none"` + `overflow-x-auto`, `<table className="w-full min-w-[720px]">` com `<caption className="sr-only">`, `<tfoot>` separado por hairline.

**Colunas (§7.3):** Nº (`numero`, ou **"rascunho"** quando nulo) · Cliente · Itens (quantidade) · Total (`formatBRL`, `font-dado`/`num`, à direita) · **Desconto, e quem aprovou** · Condição (`condicao_dias.join('/')` — **do próprio pedido**, porque rascunho não tem parcela e a coluna precisa dizer algo antes da aprovação) · Status (peso tipográfico e ordem, **não cor**).
**Rodapé:** *"N pedidos aprovados, R$ X"* — só os aprovados, porque rascunho não é venda.

⚠️ **De onde sai o nome de quem aprovou:** `aprovado_por` é UUID e **não há join que o resolva** (a RLS de `perfis` é por linha). O nome vem da RPC `membros_do_espaco` pelo hook `useMembros`, casando em memória. **Sem cair para o UUID cru** quando a pessoa saiu da empresa: o rótulo vira **"membro removido"**.

**Na ficha, uma linha por parcela**, com os **cinco** estados, **nesta ordem de avaliação**, e a origem de dado de cada um (§7.3): 🔴 `recebível cancelado` (o **pedido** está `cancelado` — a **primeira** pergunta que a tela faz, e ela existe porque cancelar zera `transacao_id` de todas as parcelas: sem esta regra a ficha diria "recebível removido" e anunciaria um incidente para o estado normal de um cancelamento) · `pendente` (`transacao.efetivada === false`) · `recebido` (`=== true`) · `recebível removido` (`transacao_id is null` num pedido **aprovado**) · `lançamento fora do seu alcance` (`transacao_id` **não** nulo **e** o objeto aninhado veio `null`). 🔴 **Os dois últimos NÃO se colapsam:** o último existe porque `transacoes_select` recorta por escopo, e um funcionário de escopo `proprios` vê o pedido e não vê o lançamento — colapsar seria a tela **inventando um incidente**.

🔴 **O botão "Duplicar em novo rascunho", que a versão anterior desta tarefa não descrevia** (spec §5.5, §13 item 6 — o plano o prometia e a T7 não o entregava): **na linha de um pedido `cancelado`** aparece a ação **"Duplicar em novo rascunho"**, que chama `useDuplicarPedido` (T5) e, ao voltar, **abre o `AddPedidoDialog` já preenchido** com o rascunho novo — mesmos itens, mesma oportunidade, mesmo cliente, mesma conta, mesma condição e **`desconto_pct` zerado** (o desconto é re-aprovado, nunca herdado). É a única forma de "editar um pedido aprovado" que o desenho oferece (§5.5), e **sem ela o usuário redigita tudo à mão**. Toast: `Pedido criado`. **Não** aparece em rascunho nem em aprovado.

**Estados**, na disciplina de `ProjetosDoEspaco.tsx:122-145`: `isPending` → skeleton `role="status" aria-live="polite"`; `isError` **com lista vazia** → `role="alert"` com **duas frases distintas** (tabela ausente × rede); vazio → frase. **Refetch que falha não apaga uma lista já carregada.**

**Gating por papel/verbo:** "Aprovar" só aparece quando a pessoa pode (`vinculo.permissoes` inclui `aprovar_desconto`, ou é dono, **ou o desconto é zero E o pedido é dela** — `criado_por === usuário atual`; a autoria entrou junto com a guarda 6 do banco, senão a tela ofereceria um botão que o banco recusa) e **enquanto o vínculo não resolveu, ninguém recebe a ação** (`const podeAprovar = !vinculoPending && ...`, molde `ProjetosDoEspaco.tsx:46-49`). ⚠️ **Isso é conveniência, não segurança** — a prova é o teste da T2, não a tela.

**Aprovar e excluir nunca são diretos no clique:** os dois abrem `ConfirmDialog` (molde `ProjetosDoEspaco.tsx:58-60,286-293`). **Aprovar merece a confirmação mais que apagar**, porque gera dinheiro.

- [ ] **Step 1: Implementar** · [ ] **Step 2: `cd app && npm run lint && npm run build`** · [ ] **Step 3: Commit**

```bash
git add app/src/features/empresa/components/PedidosDoEspaco.tsx
git commit -m "feat(empresa): lista de pedidos com quem aprovou, a ficha de parcelas com os cinco estados do recebivel e o botao de duplicar pedido cancelado (fase Vendas, T7)"
```

**Critério de pronto:** lint e build limpos; com `espacoId === null` a tela mostra **skeleton**, não vazio; os **cinco** estados do recebível existem, na ordem de avaliação certa, e **não** se colapsam; o botão **"Duplicar em novo rascunho"** aparece **só** no pedido cancelado e abre o diálogo com o rascunho novo; nenhuma cor por status; o rodapé soma **só os aprovados**; "Aprovar" some enquanto o vínculo não resolveu.

---

### Task 8: A 11ª aba nasce — `VendasPage`, rota, preview, `lazy` e o item de navegação

**Modelo: `sonnet`.**

**Files:**
- Create: `app/src/features/empresa/VendasPage.tsx`
- Modify: `app/src/features/empresa/itensDeNavegacao.ts:64-76`
- Modify: `app/src/routes/paths.ts` (`empresaVendas: '/empresa/vendas'`, molde de `empresaComercial` em `:101-106`; `previewEmpresaVendas: '/__preview/empresa-vendas'`, molde de `:147-148`)
- Modify: `app/src/features/empresa/lazy.ts`
- Modify: `app/src/routes/router.tsx` (rota real ao lado de `:607`; preview no molde de `:522-541`)

**Detalhes que a spec §7.1/§7.3 crava:**

- O item de navegação entra **ao FIM do grupo `operacao`**, logo depois de `Comercial` (`:70`) — ao fim e **não** intercalado, pelo motivo do docblock (`:59-62`): nenhum item existente muda de posição. Ícone `ShoppingCart` do lucide. **Sem `emDesenvolvimento`**: a aba nasce funcional.
- `VendasPage` no molde exato de `ComercialPage.tsx:31-56`: `ABAS` + `ehAbaId` + `?aba=` com `{ replace: true }` + `role="tablist"` + painéis `role="tabpanel"` **com só o ativo montado** — com **uma** aba, `Pedidos`. A estrutura entra agora porque `5.6` comissão é a segunda aba e reformar depois custa mais.
- ⚠️ **A rota de preview precisa do `ContextoEspacoAtivo.Provider` com `espacoId: 'usuario-mock'`** — sem ele a página fica com `espacoId: null` e nunca consulta nada.
- `RotuloDeMicroprocesso` com `codigo="5.1 · 5.3 · 5.4"` `texto="pedido de venda"`.

- [ ] **Step 1: Implementar** · [ ] **Step 2: `cd app && npm run lint && npm run build`**
- [ ] **Step 3: Rodar `visual` e `visual-empresa` e ANOTAR o vermelho esperado**

As asserções de contagem da nav ficam vermelhas agora. **Isso é esperado e é a T10.** Anote quantas falharam e em quais arquivos; **não conserte aqui**.

- [ ] **Step 4: Commit**

```bash
git add app/src/features/empresa/VendasPage.tsx app/src/features/empresa/itensDeNavegacao.ts app/src/features/empresa/lazy.ts app/src/routes/paths.ts app/src/routes/router.tsx
git commit -m "feat(empresa): aba Vendas ao fim do grupo operacao, com rota, preview e a sub-aba Pedidos (fase Vendas, T8)"
```

**Critério de pronto:** lint e build limpos; `/empresa/vendas` abre em **Pedidos**; o item está **ao fim do grupo `operacao`**, sem `emDesenvolvimento`; o preview monta com `espacoId: 'usuario-mock'`; as asserções de nav estão vermelhas **e isso está anotado para a T10**.

---

### Task 9: A costura com Comercial — o botão "Gerar pedido"

**Modelo: `sonnet`.**

**Files:**
- Modify: `app/src/features/empresa/components/OportunidadesDoEspaco.tsx`

Na linha de uma oportunidade de estágio **`ganho`**, a ação **"Gerar pedido"** navega para `/empresa/vendas?novo=<oportunidade_id>`, e a `VendasPage` abre o diálogo já com cliente e oportunidade preenchidos.

- **Botão, e não gatilho de banco** (§7.2): automático levantaria "o que acontece se a oportunidade voltar de `ganho` para `proposta`?", e aqui o automático **escreveria em `transacoes`**.
- **A tela esconde a ação quando já existe pedido não-cancelado da oportunidade** — ⚠️ **conveniência, não segurança**: quem decide é o índice parcial `uq_pedidos_oportunidade_viva`, que devolve `23505` ao segundo clique (§4.3).

- [ ] **Step 1: Implementar** · [ ] **Step 2: `cd app && npm run lint && npm run build`** · [ ] **Step 3: Commit**

```bash
git add app/src/features/empresa/components/OportunidadesDoEspaco.tsx app/src/features/empresa/VendasPage.tsx
git commit -m "feat(empresa): acao Gerar pedido na oportunidade ganha, abrindo o dialogo de Vendas ja preenchido (fase Vendas, T9)"
```

**Critério de pronto:** lint e build limpos; a ação só aparece em oportunidade `ganho` **e** sem pedido vivo; `?novo=` abre o diálogo com cliente e oportunidade travados; nenhum gatilho de banco foi criado. ⚠️ **A prova automatizada desta tarefa vive na T11** (asserção 5 do smoke de Vendas + a asserção nova no smoke do Comercial) — sem ela, a costura inteira passaria sem rede.

---

### Task 10: As 17 asserções de contagem — nav 10→11 e verbos 9→10

**Modelo: `sonnet`.** Puramente mecânico e **medido por grep, não presumido** (spec §8.6). Sem esta tarefa nomeada, a fase entrega a suíte vermelha — é o risco mais provável e o mais barato de evitar.

**Files (nav, 10 → 11; e 9 → 10 onde a Hierarquia está fora):**

| Arquivo | Linhas | Hoje |
|---|---|---|
| `app/tests/visual/empresa-shell.spec.ts` | `:46`, `:47` | `toHaveCount(10)` + `for (i < 10)` |
| `app/tests/visual-empresa/nav-retratil.spec.ts` | `:40`, `:61`, `:180`, `:252` | 4× `10` |
| `app/tests/visual-empresa/nav-gaveta.spec.ts` | `:164`, `:275` | 2× `10` |
| `app/tests/visual-empresa/nav-por-permissao.spec.ts` | `:71`, `:103` | `9` (sem Hierarquia) e `10` |
| `app/tests/visual-empresa/paleta.spec.ts` | `:183`, `:198`, `:220`, `:227` | `9`, `9`, `10`, `10` |
| `app/tests/visual-empresa/cadastro-pendente.spec.ts` | `:171`, `:281` | 2× `10` |
| `app/tests/visual-empresa/espaco-ativo-admin.spec.ts` | `:243`, `:265` | 2× `10` |
| `app/tests/visual-empresa/primeira-pessoa.spec.ts` | `:234`, `:251`, `:263` | 3× `10` |
| `app/tests/visual-empresa/topbar-durante-resolucao-nav.spec.ts` | `:98` | `10` |

🔴 **O 9 e o 10 têm significados diferentes e NÃO se ajustam com find-and-replace:** `nav-por-permissao.spec.ts:71` e `paleta.spec.ts:183,198` medem a nav **sem** Hierarquia (usuário sem `gerir_pessoas`) — esses viram **10**; os demais viram **11**.

**Files (verbos, 9 → 10):**

| Arquivo | Linha | Hoje |
|---|---|---|
| `app/tests/visual/hierarquia.spec.ts` | `:117` (nome do teste: *"o editor lista os 9 verbos"*), `:122` | `toHaveCount(9)` |
| `app/tests/visual-empresa/criar-cargo-uma-etapa.spec.ts` | `:173` (comentário `:172`) | `toHaveCount(9)` |

**Os nomes de teste e comentários também dizem "nove"/"9" e mudam junto** — número que só vive na asserção mente na próxima leitura.

- [ ] **Step 1: Conferir por grep que as linhas ainda são essas** (arquivos podem ter andado desde a spec) e corrigir a tabela no relatório se divergirem.
- [ ] **Step 2: Ajustar, uma por uma, lendo o que cada asserção mede antes de trocar o número.**
- [ ] **Step 3: Rodar as duas suítes, uma por vez, em foreground**

```
cd app && npx playwright test --project=visual-empresa
cd app && npx playwright test --project=visual
```
Esperado: verdes, **com a única exceção pré-existente** `eixo-saida-entrada.spec.ts:155`.

- [ ] **Step 4: Commit**

```bash
git commit -am "test: nav de 10 para 11 itens e editor de cargo de 9 para 10 verbos, com os nomes de teste acompanhando (fase Vendas, T10)"
```

**Critério de pronto:** as 17 asserções ajustadas; o **9** virou **10** só nos três lugares que medem a nav sem Hierarquia; os nomes de teste e comentários não dizem mais "nove"; as duas suítes verdes fora da falha pré-existente.

---

### Task 11: O teste de fumaça da fase — `visual-empresa/vendas.spec.ts`

**Modelo: `sonnet`.** **UM** teste de browser para a fase inteira. **Nada de simular ponteiro, arrasto, hover ou formulário.**

**Files:**
- Create: `app/tests/visual-empresa/vendas.spec.ts`
- Modify: `app/tests/visual-empresa/comercial.spec.ts` (**uma** asserção nova — ver o fim desta tarefa)

Rede mockada no molde de `metas-de-receita.spec.ts:67-80` (`page.clock.setFixedTime` + `page.route` por endpoint), acrescentando `**/rest/v1/pedidos*`, `**/rest/v1/pedido_itens*` e `**/rest/v1/pedido_parcelas*`. `goto` em `/__preview/empresa-vendas`.

🔴 **Nenhum clique de aprovação** — aprovar chama RPC, e a política de smoke não cobre erro nem mutação.

**As cinco asserções (§8.5):**

1. a aba monta e a tabela de pedidos aparece;
2. o pedido mockado aparece com o **número** e o **total** exatos;
3. as **duas parcelas** aparecem com as datas certas — a prova visual da D4;
4. o pedido `rascunho` mostra **"rascunho"** na coluna Nº **e** o aprovado mostra o número (âncora positiva do mesmo teste);
5. 🔴 **a costura com Comercial, que não tinha prova automatizada nenhuma:** `goto` em `/__preview/empresa-vendas?novo=<id da oportunidade mockada>` **abre o diálogo já preenchido**, com cliente e oportunidade **travados** — **e** o mesmo `goto` **sem** `?novo=` **não** abre diálogo nenhum (âncora positiva na mesma prova). É leitura de URL e render: **sem clique de mutação**, dentro da política de fumaça, **sem suíte nova**.

🔴 **E a outra ponta vai para o smoke que JÁ EXISTE**, `app/tests/visual-empresa/comercial.spec.ts` — **uma** asserção acrescentada, não um arquivo novo: na linha de uma oportunidade `ganho`, a ação **"Gerar pedido"** aparece e aponta para `/empresa/vendas?novo=<id>`; na linha de uma oportunidade que **não** está em `ganho`, ela **não** aparece (âncora positiva na mesma prova). Sem isto, quebrar a leitura de `?novo=`, o travamento dos campos ou a ação na oportunidade `ganho` **não acusa falha nenhuma no CI** — a T9 não tinha teste algum.

⚠️ **A dívida 87** registra que `__preview` nunca casa `pathname.startsWith(item.para)`: a topbar **não** é prova de nada aqui — não repetir a asserção que a fase Comercial teve de mover.

- [ ] **Step 1: Escrever e rodar**

```
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/vendas.spec.ts
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/comercial.spec.ts
```
Esperado: **1 passed** no novo, e o de Comercial verde com a asserção a mais.

- [ ] **Step 2: Commit**

```bash
git add app/tests/visual-empresa/vendas.spec.ts app/tests/visual-empresa/comercial.spec.ts
git commit -m "test(empresa): fumaca da aba Vendas -- pedido com numero, total, as duas parcelas nas datas certas e a abertura por novo= na URL; mais a acao Gerar pedido provada no smoke do Comercial (fase Vendas, T11)"
```

**Critério de pronto:** 1 passed no arquivo novo e o smoke do Comercial verde; **zero** cliques de mutação; nenhuma simulação de ponteiro; as asserções 4 e 5 têm âncora positiva na mesma prova; a costura Comercial↔Vendas tem prova automatizada nos dois lados; nenhuma asserção sobre a topbar; **nenhum arquivo de browser além destes dois**.

---

### Task 12: Fecho — portão, sonda de compilação, ROADMAP, `RETOMAR-AQUI` e memória

**Modelo: `sonnet`** (`docs/HARNESS.md:29` põe a sonda de compilação explicitamente no barato).

**Files:**
- Modify: `docs/ROADMAP-EMPRESA.md` (cabeçalho da seção das dívidas **100–116**)
- Modify: `RETOMAR-AQUI.md` (bloco no topo)
- Create: `C:\Users\felip\.claude\projects\C--Users-felip\memory\project_volt_fase_vendas.md`
- Modify: `C:\Users\felip\.claude\projects\C--Users-felip\memory\MEMORY.md` (uma linha)

- [ ] **Step 1: O portão, uma suíte por vez, em foreground, `timeout: 600000`**

Antes de cada rodada, confirmar que **nenhum Playwright residual** está no ar:

```powershell
Get-Process node -ErrorAction SilentlyContinue | Select-Object Id, StartTime
```

Na ordem, lendo a linha `N passed` / `N failed` — **nunca** o exit code, **nunca** com `| tail`:

```
cd app && npm run lint
cd app && npm run build
cd app && npx playwright test --project=unit
cd app && npx playwright test --project=visual-empresa
cd app && npx playwright test --project=visual
```

**Falha conhecida, pré-existente:** `visual-empresa/eixo-saida-entrada.spec.ts:155` (strict-mode violation por dois links homônimos). **Não é regressão desta fase**; se for a **única** falha de `visual-empresa`, o portão está passado — **anote isso por escrito**.
**Flake conhecido:** `visual/mare.spec.ts`. **Se aparecerem dezenas de falhas de uma vez, ou uma falha sensível a tempo: re-rode a suíte SOZINHA antes de investigar.**

- [ ] **Step 2: 🔴 A sonda de compilação (`docs/HARNESS.md:106-133`)**

O procedimento, sem atalho:

1. **Listar** todo `as unknown as` e todo `as X` **sobre resultado de consulta** nos arquivos tocados na fase — em especial `app/src/lib/services/pedidos.ts`, que faz `select` aninhado de **três** níveis: exatamente o formato que produziu os três casts de `oportunidades.ts` em 03/09.
2. **Remover cada um localmente.**
3. Rodar `npx tsc -b` de dentro de `app/`.
4. **Colar no relatório o que gritou — saída literal, não resumo.**
5. **Restaurar** os arquivos ao estado do commit.

**Como se lê o resultado:** cast cujo `tsc` **não grita** é ruído e sai do código; cast cujo `tsc` **grita** revela tipo mal declarado, e o conserto vai **na fonte** (`app/src/types/database.ts`), **não no sintoma** (o arquivo do serviço).
🔴 **Âncora positiva obrigatória na mesma rodada:** um `select` correto compila sem erro. Sem isso, "tsc não reclamou" pode ser "tsc nem rodou".

- [ ] **Step 3: Grep de `TODO`/`FIXME` nos arquivos tocados** (regra 5 do `docs/HARNESS.md:148`). **Zero TODO órfão:** cada um casa com um item da PARTE 6 do `ROADMAP-EMPRESA.md`, ou sai.

- [ ] **Step 4: `docs/ROADMAP-EMPRESA.md`**

Registrar as dívidas **100–116** da §12 da spec em seção nova *"Da fase Vendas — pedido, desconto e parcelas (04/09)"*, com o cabeçalho dizendo **IMPLEMENTADA, sem publicar**: as `0053`/`0054` foram escritas e provadas **só em PGlite**, a ordem entre elas é obrigatória (`55P04`), e não houve `push`.
As **114, 115 e 116** vieram da segunda auditoria (FK simples em vez de composta; a guarda 9a desfazendo o gatilho de setor; aprovar sem desconto passando a exigir autoria, com alcance de setor nas duas funções). Se a execução tiver deixado dívida nova, acrescente como **117**, no mesmo formato.

- [ ] **Step 5: `RETOMAR-AQUI.md` — bloco no topo**

Com: fase fechada, os hashes das tarefas, os três números do portão, a falha pré-existente nomeada, e — **em destaque** — que **as quatro migrations da fila (`0051`–`0054`) não estão aplicadas em produção e nada foi publicado (sem push)**.

Mais duas seções que **não são opcionais**:

1. **"O que o dono ainda não decidiu"** — apontando para a **§13 da spec** (as decisões de produto que continuam `assumidas`), com a nota de que a §2 traz **D1–D4 fechadas por ele** e a **D5 `assumida na ausência dele, revisar na volta`**: o pedido ganhou coluna própria de setor, escolhida por quem cria o rascunho e travada no `WITH CHECK`, e a receita da DRE vem dela — com a borda aceita de que venda sem setor **some da visão de todo escopo `setor`**.
2. **O roteiro manual do dono, 6 passos**, copiado da §14 da spec — incluindo o passo 4, que é a prova da alçada. ⚠️ **Copie a versão corrigida:** a tela **esconde** o botão "Aprovar" de quem não pode, então o passo 4 prova o **gating** (o botão aparece no pedido sem desconto do próprio funcionário e **funciona**; some quando o desconto vira 10% ou o pedido é de um colega; volta a aparecer para quem tem o verbo) — a recusa `42501` **pelo banco** é o caso 2 do teste da T2, não algo que se faça à mão. A frase de parada mudou: *"Se o funcionário sem o verbo vir o botão Aprovar num pedido de 10%, pare a fase."*

- [ ] **Step 6: Memória**

Criar `project_volt_fase_vendas.md` (frontmatter no molde dos outros arquivos de `memory/`) cobrindo: o que a fase abriu (setor 5, e que é **a primeira fase de setor que escreve em `transacoes`**); as decisões D1–D4 (do dono) e a **D5 assumida na ausência dele**, com a trava do `WITH CHECK` e a consequência aceita; o estado das `0053`/`0054` (provadas em PGlite, **não aplicadas**, ordem obrigatória pelo `55P04`); o achado do gatilho de imutabilidade discriminando por **GUC de transação** e não por `pg_trigger_depth()`; e o que a fase 2 herda (`5.2` teto de desconto, `5.6` comissão).
Acrescentar **uma** linha em `MEMORY.md`, no formato das outras.

- [ ] **Step 7: Commit**

```bash
git add docs/ROADMAP-EMPRESA.md RETOMAR-AQUI.md
git commit -m "docs: fecho da fase Vendas -- dividas 100 a 113, retomada e roteiro manual; 0053 e 0054 ficam sem aplicar em producao (fase Vendas, T12)"
```

- [ ] **Step 8: Relatório final ao dono**

Os três números do portão por escrito, a falha pré-existente nomeada, **a saída literal da sonda de compilação**, o estado das quatro migrations na fila, o ponteiro para a §13 da spec e o roteiro de 6 passos. Mais a seção **"divergências"** (regra 4 do `docs/HARNESS.md:147`): quem se afastou do plano registra; quem lê depois lê o registro, não adivinha. **Nada de `git push`.**

**Critério de pronto:** os três números anotados; a sonda rodada e **colada literal**, com âncora positiva; zero TODO órfão; ROADMAP, `RETOMAR-AQUI` e memória atualizados; **nenhum `git push`**; **nenhuma migration aplicada em produção**; `scratchpad/` intocado.

---

### Task 13: Aplicar a `0053` e a `0054` em produção — ⚠️ EXIGE AUTORIZAÇÃO EXPLÍCITA DO DONO NA HORA

**Esta tarefa NÃO faz parte da execução do plano.** Ela existe escrita para que, quando o dono disparar, ninguém improvise. Commit **não** implica aplicação; a ordem vigente é **não publicar**. Vale mais aqui do que valeu para `0051`/`0052`, porque estas duas mexem **no motor de permissão e na tabela de dinheiro** (spec §9).

**Pré-condições, todas obrigatórias:**

1. O dono autorizou **naquela conversa**. Autorização de fase anterior não conta, e este plano **não é** autorização.
2. As Tarefas 1–12 fechadas e o portão verde.
3. **Decidir junto o que fazer com a fila**: são **quatro** migrations locais não aplicadas (`0051`, `0052`, `0053`, `0054`).
4. Front e migrations andam juntos: aplicando, a aba Vendas vai no mesmo empurrão.

**Procedimento — não pule nenhum passo:**

- [ ] **Passo 1 — Ensaio a seco, ANTES de qualquer escrita.** Imprimir a lista de instruções que o aplicador separou e conferir **uma a uma** contra o arquivo, contando o total esperado **antes** de olhar o relatado. Foi assim que se pegou a `0019` descartando **em silêncio** todo comando precedido de comentário (14 reportadas, 24 reais) — teria criado a tabela **sem RLS, sem policies**, com o log dizendo "sucesso". A `0054` tem comentário antes de quase toda instrução **e vários blocos `do $$ … $$;`**: é exatamente o caso que aquele separador engoliria.
- [ ] **Passo 2 — 🔴 `0053` PRIMEIRO, e em transação SEPARADA da `0054`.** Não é preferência: é o `55P04`. Aplicar as duas no mesmo `BEGIN` faz a `0054` falhar ao mencionar `aprovar_desconto` — no meio da aplicação, no pior momento possível.
- [ ] **Passo 3 — Conexão.** Pooler `aws-1-sa-east-1.pooler.supabase.com:5432` (note **`aws-1`**, não `aws-0`), usuário `postgres.<ref>`, via `pg`, com o script **ao lado do `node_modules` que tem o `pg`** (`NODE_PATH` não funciona com ESM). Credenciais pelo **`tail -1`** do arquivo de credenciais — ele tem DOIS `sbp_` e o **primeiro é o revogado**. Nenhum token em arquivo versionado.
- [ ] **Passo 4 — Instrução por instrução, dentro de `BEGIN/COMMIT`** (o pooler 5432 é session mode), **conferindo o `rowCount` de cada uma**. **NUNCA o arquivo inteiro numa query só**: em 31/07 a `0018` foi enviada assim, o Postgres respondeu **COMMIT ok** e **nada mudou**.
- [ ] **Passo 5 — Prova por COMPORTAMENTO, não por log.** Reler o banco: as **três** tabelas existem; `relrowsecurity` ligado nas três; as policies contadas em `pg_policy` (e `pedido_parcelas` com **uma só**); o enum `permissao_cargo` com **dez** valores em `pg_enum`; as **duas** funções com `EXECUTE` só para `authenticated` (e **não** para `PUBLIC`/`anon`). Depois, pelo PostgREST: um `select` que devolve lista, e um `rpc('aprovar_pedido')` como **não-autorizado** devolvendo **`42501`**. As provas positivas e as negativas juntas — ou não está provado.
- [ ] **Passo 6 — Conferir a tela**, rodando o **roteiro manual de 6 passos** da §14 da spec inteiro. 🔴 **No passo 4, se o funcionário SEM o verbo vir o botão "Aprovar" num pedido de 10% — ou conseguir aprovar por qualquer caminho —, PARE A FASE.**

**Se o Passo 1 acusar divergência (menos instruções do que o arquivo tem): PARE.** Não contorne o separador. Conserte o aplicador, refaça o ensaio a seco e só então aplique.

---

## Self-review

**Cobertura da spec** — §2 D1 (escopo: T2 tabelas, T6/T7 UI) · D2 (`oportunidade_id` not null em T2; guarda 6a em T2; botão em T9) · D3 (verbo em T1; alçada em T2; gating de conveniência em T7) · D4 (guardas 8–9 em T2; rateio em T3; prévia em T6) · **D5 (coluna `pedidos.setor_id` + a trava do `WITH CHECK` em T2, o campo com sugestão em T6, o carimbo na aprovação em T2, a invariante nos dois sentidos no caso 3)** · §2.1 (T2 abre a escrita de rascunho a qualquer membro ativo) · §3 fronteira (T9) · §4.0 as duas migrations e a ordem (T1, T2, T13) · §4.1–§4.4 schema (T2) · §4.5 função de aprovação e privilégios (T2) · §4.6 RLS (T2) · §4.7 gatilhos (T2) · §5.1–§5.3 o verbo (T1, T2, T7) · §5.4 os vetores das duas brechas (T2, casos 2/4/5/6/7) · §5.5 imutabilidade e duplicar (T2, T4, T7) · §5.6 cancelamento (T2 caso 6) · §6 puras (T3) · §7.1 a 11ª aba (T8) · §7.2 costura (T9) · §7.3 lista e ficha (T7) · §7.4 diálogo, serviço e hooks (T6, T4, T5) · §8.1 unit (T3) · §8.2 os sete casos (T2) · §8.3 o enum de permissão (T1 e T2) · §8.4 rateio TS × plpgsql (T2) · §8.5 smoke (T11) · §8.6 as 17 asserções (T10) · §8.7 portão e sonda (T12) · §9 aplicação (T13) · §12 dívidas 100–113 (T12) · §13 o que o dono não decidiu (T12, seção obrigatória do `RETOMAR-AQUI`) · §14 fecho e roteiro manual (T12, T13).

**As correções da segunda auditoria, e onde cada uma caiu** — FK simples + índice em `pedido_parcelas (transacao_id)` + a invariante de espaço no caso 3 (T2) · guarda 9a e a borda provada com aprovador **com** setor (T2, caso 3) · predicado único de alçada **com autoria** e a perna de alcance de setor nas duas funções (T2, casos 2 e 6) · guarda 3z de status e `returns integer` (T2 caso 6, T4) · trava de setor no UPDATE com caso próprio (T2, caso 1) · persistência dos itens fixada (T4, T5, T6) · botão "Duplicar em novo rascunho" descrito (T7) · quinto estado `recebível cancelado` (T7, textos fixos) · prova automatizada da costura (T11, nos dois arquivos) · roteiro manual do passo 4 pelo caminho que existe (T12, T13) · dívidas **114–116** (T12). **Nenhuma tarefa nova, e o teste de migração continua com sete casos.**

**Um implementador por arquivo** — `0053` + `rollback/0053_down.sql` + `lib/permissoes.ts` (T1) · `0054` + `rollback/0054_down.sql` + `tests/migration-0054.spec.ts` (T2) · `lib/vendas.ts` + `tests/vendas.spec.ts` (T3) · `types/database.ts` + `services/pedidos.ts` (T4) · `hooks/useVendas.ts` + `hooks/index.ts` (T5) · `AddPedidoDialog.tsx` (T6) · `PedidosDoEspaco.tsx` (T7) · `VendasPage.tsx` + `paths.ts` + `lazy.ts` + `router.tsx` + `itensDeNavegacao.ts` (T8) · `OportunidadesDoEspaco.tsx` (T9) · os onze arquivos de teste de contagem (T10) · `visual-empresa/vendas.spec.ts` (T11) · docs e memória (T12). **Nenhum arquivo de produção aparece em duas tarefas**, com uma exceção declarada: `VendasPage.tsx` nasce na T8 e recebe a leitura de `?novo=` na T9 — as duas não podem rodar em paralelo.

**Consistência de tipos** — `StatusPedido` e `STATUS_PEDIDO` nascem em T3 e são consumidos em T4, T7 e no `types/database.ts` da T4. `Pedido`/`EntradaDePedido`/`AlteracaoDePedido`, `ItemDePedido` e `ParcelaDePedido` nascem em T4 e são consumidos em T5, T6 e T7. `CHAVE_PEDIDOS` nasce em T5 e não é referenciada fora dele. `ratearParcelas` nasce em T3 e é consumida em T6 (prévia) **e** no caso da §8.4 da T2 — é a única dependência da T2 para fora do banco, e por isso **a T3 roda antes da T2**. Os `data-testid` cravados em T7 (`pedidos`, `pedidos-total`, `pedido-<n>`, `parcelas`) são exatamente os que T11 procura.

**Ordem de execução:** T1 → T3 → T2 → T4 → T5 → T6 → T7 → T8 → T9 → T10 → T11 → T12. (T3 antes de T2 por causa da §8.4; T10 depois de T8 porque é ela que quebra as contagens.)
